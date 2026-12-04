"""Disposable PostgreSQL parity test: SQL scheduled kernel vs accepted Python E1."""
import copy
from datetime import datetime, timedelta, timezone
import itertools
import json
import os
import subprocess

import pytest

from app.net_eu_engine1_dispatch_ledger import decode_and_plan

pytestmark=pytest.mark.skipif(os.environ.get("EU_E3_DISPOSABLE_BRIDGE")!="1",
    reason="Only execute SQL in the disposable E3 CI database")


def psql(sql, data=None):
    assert os.environ.get("PGHOST")=="127.0.0.1"
    assert os.environ.get("PGDATABASE")=="eu_e3_test"
    assert os.environ.get("PGUSER")=="postgres"
    assert not os.environ.get("PGSERVICE") and not os.environ.get("PGHOSTADDR")
    args=["psql","-X","-A","-t","-q","-v","ON_ERROR_STOP=1",
          "-h","127.0.0.1","-p","5432","-U","postgres","-d","eu_e3_test"]
    if data is not None:
        args += ["-v","data="+json.dumps(data,separators=(",",":"))]
    return subprocess.run(args,input=sql,text=True,capture_output=True,timeout=60)


def test_sql_scheduled_kernel_matches_python_e1():
    r=psql("SELECT private.net_eu_engine1_dispatch_snapshot();")
    assert r.returncode==0,r.stderr
    baseline=json.loads(r.stdout)
    now=datetime.fromisoformat(baseline["observed_at"])
    later=(now+timedelta(hours=1)).isoformat()
    before=(now-timedelta(minutes=1)).isoformat()
    cases=[]
    # Vary market imbalance, caps, weight and cursor. Only synthetic
    # snapshots in the pure allocator, never used to commit a dispatch.
    for ro,de,budget,cursor,weight in itertools.product(
        (0,1,7,50),(0,3,50),(1,17,100),("RO","DE"),(1,3)
    ):
        s=copy.deepcopy(baseline)
        s["state"].update(cycle_limit=100,next_country=cursor)
        s["state"]["global_capacity"].update(enabled=True,expires_at=later,route_remaining=budget)
        for m in s["state"]["markets"]:
            m.update(activation_ready=True,readiness_verified_at=before,readiness_verified_until=later,
                route_enabled=True,route_expires_at=later,handoff_enabled=True,handoff_expires_at=later,
                native_enabled=True,native_expires_at=later,ready_count=ro if m["country"]=="RO" else de,
                route_remaining=100,handoff_remaining=100,shared_intake_remaining=100,
                native_crawl_remaining=100,native_backlog=0,native_backlog_cap=100,
                inflight=0,inflight_cap=100,weight=weight if m["country"]=="RO" else 1)
        cases.append({"snapshot":s,"cap":100,"as_of":now.isoformat()})
    for key in ("route_enabled","handoff_enabled","native_enabled","activation_ready"):
        s=copy.deepcopy(cases[-1]["snapshot"])
        for m in s["state"]["markets"]:
            m[key]=False
            if key=="activation_ready":
                m["readiness_verified_at"]=None
                m["readiness_verified_until"]=None
        cases.append({"snapshot":s,"cap":100,"as_of":now.isoformat()})
    for field in ("shared_intake_remaining","native_crawl_remaining","route_remaining","handoff_remaining"):
        s=copy.deepcopy(cases[100]["snapshot"])
        for m in s["state"]["markets"]:
            m[field]=0
        cases.append({"snapshot":s,"cap":6,"as_of":now.isoformat()})
    # Add stale and future snapshots and independent E3 per-cycle cap.
    for at in (now+timedelta(minutes=6),now-timedelta(seconds=1)):
        cases.append({"snapshot":copy.deepcopy(cases[100]["snapshot"]),"cap":6,"as_of":at.isoformat()})
    cases.append({"snapshot":copy.deepcopy(cases[100]["snapshot"]),"cap":6,"as_of":now.isoformat()})
    expected=[]
    for case in cases:
        snap=copy.deepcopy(case["snapshot"])
        snap["state"]["cycle_limit"]=min(snap["state"]["cycle_limit"],case["cap"])
        plan=decode_and_plan(snap,as_of=datetime.fromisoformat(case["as_of"])).plan
        expected.append({"allocations":{m.country:m.allocated for m in plan.markets},
                         "next_country":plan.next_country,"total":plan.total,"execution_allowed":False})
    # Use one input file/psql variable rather than hundreds of connections.
    # Split into small batches to stay well below OS argv limits.
    actual=[]
    for i in range(0,len(cases),12):
        batch=cases[i:i+12]
        r=psql("""SELECT jsonb_agg(private.net_eu_engine1_periodic_plan(
          value->'snapshot',(value->>'cap')::integer,(value->>'as_of')::timestamptz)
          ORDER BY ord) FROM jsonb_array_elements(:'data'::jsonb) WITH ORDINALITY AS x(value,ord);""",batch)
        assert r.returncode==0,r.stderr
        actual.extend(json.loads(r.stdout))
    assert actual==expected
    print(f"E3 parity: {len(expected)} synthetic allocations matched Python E1")


def test_periodic_lock_nonblocking_in_second_session():
    # Keep the existing scheduler lock in another transaction and verify
    # tick returns BUSY without waiting or mutating the ledger.
    p=subprocess.Popen(["psql","-X","-A","-t","-q","-v","ON_ERROR_STOP=1",
        "-h","127.0.0.1","-p","5432","-U","postgres","-d","eu_e3_test"],
        stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    try:
        p.stdin.write("BEGIN; SELECT pg_advisory_xact_lock(hashtextextended('net-eu-engine1-periodic',0)); SELECT 'locked';\n")
        p.stdin.flush()
        import select
        # The first result is a void row. Bound each read and the subprocess.
        for _ in range(3):
            assert select.select([p.stdout],[],[],5)[0],"scheduler lock not acquired"
            if p.stdout.readline().strip()=="locked":
                break
        else:
            pytest.fail("scheduler lock not acquired")
        r=psql("SELECT private.net_eu_engine1_periodic_tick();")
        assert r.returncode==0,r.stderr
        assert json.loads(r.stdout)=={"status":"busy","published":0}
    finally:
        p.kill()
        p.communicate(timeout=5)
