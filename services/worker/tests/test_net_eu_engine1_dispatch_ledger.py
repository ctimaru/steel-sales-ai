import copy
from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor
import json
import os
import subprocess
from uuid import uuid4

import pytest

from app.net_eu_engine1_dispatch_ledger import decode_and_plan, make_request

NOW = datetime(2026, 12, 4, 12, tzinfo=timezone.utc)
LATER = (NOW + timedelta(hours=1)).isoformat()
BEFORE = (NOW - timedelta(minutes=1)).isoformat()


def snapshot():
    def market(country):
        return {
            "country":country, "activation_ready":True,
            "route_enabled":True,"route_expires_at":LATER,
            "handoff_enabled":True,"handoff_expires_at":LATER,
            "native_enabled":True,"native_expires_at":LATER,
            "ready_count":20,"route_remaining":20,"handoff_remaining":20,
            "shared_intake_remaining":20,"native_crawl_remaining":20,
            "native_backlog":0,"native_backlog_cap":20,
            "inflight":0,"inflight_cap":20,"weight":1,
            "readiness_verified_at":BEFORE,"readiness_verified_until":LATER,
        }
    return {
        "contract":"net-eu-dispatch-ledger-v1","observed_at":NOW.isoformat(),
        "fingerprint":"a"*32,
        "state":{"utc_day":"2026-12-04","cycle_limit":10,"next_country":"RO","revision":0,
                 "global_capacity":{"enabled":True,"expires_at":LATER,"route_remaining":10},
                 "markets":[market("RO"),market("DE")]},
    }


def test_ledger_to_e1_preserves_caps():
    s = snapshot()
    s["state"]["markets"][0]["shared_intake_remaining"]=2
    ledger=decode_and_plan(s,as_of=NOW)
    req=make_request(ledger,uuid4())
    assert req["allocations"] == {"RO":2,"DE":8}
    assert req["fingerprint"] == s["fingerprint"]
    assert req["observed_at"] == s["observed_at"]
    assert ledger.plan.execution_allowed is False


def test_stale_disabled_and_unattested_never_commit():
    s=snapshot()
    assert make_request(decode_and_plan(s,as_of=NOW+timedelta(minutes=6)),uuid4()) is None
    s["state"]["global_capacity"]["enabled"]=False
    s["state"]["global_capacity"]["expires_at"]=None
    assert make_request(decode_and_plan(s,as_of=NOW),uuid4()) is None
    s=snapshot()
    for m in s["state"]["markets"]:
        m.update(activation_ready=False,readiness_verified_at=None,readiness_verified_until=None)
    assert make_request(decode_and_plan(s,as_of=NOW),uuid4()) is None


@pytest.mark.parametrize("kind",["unknown","missing","duplicate","timestamp","fingerprint","day","canary","market_missing"])
def test_bad_contract_rejected(kind):
    s=snapshot()
    if kind=="unknown":
        s["extra"]=True
    elif kind=="missing":
        del s["state"]["markets"][0]["ready_count"]
    elif kind=="duplicate":
        s["state"]["markets"][1]=copy.deepcopy(s["state"]["markets"][0])
    elif kind=="timestamp":
        s["observed_at"]="2026-12-04T12:00:00"
    elif kind=="fingerprint":
        s["fingerprint"]="not-a-checksum"
    elif kind=="day":
        s["state"]["utc_day"]="2026-12-03"
    elif kind=="canary":
        s["state"]["markets"][0]["readiness_verified_at"]=None
    else:
        s["state"]["markets"].pop()
    with pytest.raises(ValueError):
        decode_and_plan(s,as_of=NOW)


@pytest.mark.skipif(os.environ.get("EU_E2_DISPOSABLE_BRIDGE")!="1",
                    reason="Only execute SQL against the disposable CI database")
def test_real_postgres_snapshot_e1_request_and_concurrent_commit():
    # Deliberately refuse an arbitrary target, even when the flag is set.
    assert os.environ.get("PGHOST")=="127.0.0.1"
    assert os.environ.get("PGDATABASE")=="eu_e2_test"
    assert os.environ.get("PGUSER")=="postgres"
    assert not os.environ.get("PGSERVICE") and not os.environ.get("PGHOSTADDR")
    def psql(sql,request=None):
        args=["psql","-X","-A","-t","-v","ON_ERROR_STOP=1",
              "-h","127.0.0.1","-p","5432","-U","postgres","-d","eu_e2_test"]
        if request is not None:
            args += ["-v","request="+json.dumps(request,separators=(",",":"))]
        return subprocess.run(args,input=sql,text=True,capture_output=True,timeout=60)
    s=psql("SELECT private.net_eu_engine1_dispatch_snapshot();")
    assert s.returncode==0,s.stderr
    raw=json.loads(s.stdout)
    ledger=decode_and_plan(raw,as_of=datetime.now(timezone.utc))
    assert {m.country:m.allocated for m in ledger.plan.markets}=={"RO":0,"DE":1}
    # A caller holding an old repeatable-read or serializable snapshot
    # must not be able to consume the last shared RO quota after native
    # refill committed. Reject regardless of fingerprint or allocation.
    for isolation in ("REPEATABLE READ","SERIALIZABLE"):
        req=make_request(ledger,uuid4())
        failed=psql(f"BEGIN ISOLATION LEVEL {isolation}; SELECT private.net_eu_engine1_dispatch_snapshot(); SELECT private.net_eu_engine1_dispatch_commit(:'request'::jsonb,true); COMMIT;",req)
        assert failed.returncode!=0 and "READ COMMITTED required" in failed.stderr,failed.stderr
    requests=[make_request(ledger,uuid4()),make_request(ledger,uuid4())]
    sql="SELECT private.net_eu_engine1_dispatch_commit(:'request'::jsonb,true);"
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(lambda req:psql(sql,req),requests))
    ok=[r for r in results if r.returncode==0]
    bad=[r for r in results if r.returncode!=0]
    assert len(ok)==len(bad)==1,[(r.returncode,r.stderr) for r in results]
    assert "ledger or policy drift" in bad[0].stderr
    result=json.loads(ok[0].stdout)
    assert result["delivered"]==1 and result["published"]==0
    assert result["markets"]["RO"]["delivered"]==0
    assert result["markets"]["DE"]["delivered"]==1
    final=psql("SELECT jsonb_build_object('cycles',(SELECT count(*) FROM private.net_eu_engine1_dispatch_cycles),'de',(SELECT count(*) FROM private.net_eu_engine1_de_handoffs),'ro',(SELECT count(*) FROM private.net_eu_engine1_ro_handoffs),'leases',(SELECT count(*) FROM private.net_eu_engine1_route_jobs WHERE state='leased'),'published',(SELECT count(*) FROM public.network_companies));")
    assert final.returncode==0,final.stderr
    assert json.loads(final.stdout)=={"cycles":2,"de":2,"ro":1,"leases":0,"published":0}
