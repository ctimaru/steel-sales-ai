"""F2 real two-session acceptance. Never use a hosted DB or a supplied DSN."""
import concurrent.futures
import json
import os
import select
import subprocess
from uuid import uuid4

assert os.environ.get("EU_F2_DISPOSABLE") == "1"
assert os.environ.get("PGHOST") == "127.0.0.1"
assert os.environ.get("PGDATABASE") == "eu_f2_test"
assert os.environ.get("PGUSER") == "postgres"
assert not os.environ.get("PGSERVICE") and not os.environ.get("PGHOSTADDR")
args = ["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
        "-h", "127.0.0.1", "-p", "5432", "-U", "postgres", "-d", "eu_f2_test"]
auth = "SET ROLE authenticated; SET request.jwt.claim.sub='00000000-0000-4000-8000-000000000101';\n"
def run(sql, req=None):
    cmd = args + (["-v", "request=" + json.dumps(req, separators=(",", ":"))] if req else [])
    return subprocess.run(cmd, input=sql, text=True, capture_output=True, timeout=30)
def state():
    res = run(auth + "SELECT public.net_eu_engine1_owner_operations();")
    assert res.returncode == 0, res.stderr
    return json.loads(res.stdout)
def request(s):
    return {"contract":"net-eu-owner-operation-v1","request_id":str(uuid4()),
            "observed_at":s["observed_at"],"token":s["token"],"action":"lower_cap",
            "country":None,"value":2,"reason":"capacity","confirmed":True}
sql = auth + "SELECT public.net_eu_engine1_owner_operation(:'request'::jsonb);"
s = state()
assert s["revision"] == 3 and s["cycle_cap"] == 3 and s["periodic_enabled"] is False
req = request(s)
# The periodic advisory lock is also held by an in-progress dispatch tick.
# Confirm the owner action returns busy without affecting either transaction.
p = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
try:
    p.stdin.write("BEGIN; DO $$ BEGIN PERFORM pg_advisory_xact_lock(hashtextextended('net-eu-engine1-periodic',0)); END $$; SELECT 'locked';\n")
    p.stdin.flush()
    assert select.select([p.stdout], [], [], 5)[0], "scheduler lock not acquired"
    assert p.stdout.readline().strip() == "locked"
    busy = run(sql, req)
    assert busy.returncode != 0 and "cycle busy" in busy.stderr, busy.stderr
    assert state()["revision"] == 3
finally:
    p.kill()
    p.communicate(timeout=5)
for isolation in ("REPEATABLE READ","SERIALIZABLE"):
    blocked = run(auth + f"BEGIN ISOLATION LEVEL {isolation}; SELECT public.net_eu_engine1_owner_operation(:'request'::jsonb); COMMIT;",req)
    assert blocked.returncode != 0 and "READ COMMITTED required" in blocked.stderr, blocked.stderr

requests=[req,request(s)]
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
    results=list(pool.map(lambda r: run(sql,r),requests))
winners=[i for i,r in enumerate(results) if r.returncode==0]
losers=[r for r in results if r.returncode!=0]
assert len(winners)==len(losers)==1,[(r.returncode,r.stderr) for r in results]
assert "policy drift" in losers[0].stderr or "cycle busy" in losers[0].stderr,losers[0].stderr
winner=winners[0]
receipt=json.loads(results[winner].stdout)
assert receipt["status"]=="applied" and receipt["revision"]==4 and receipt["before"]==3 and receipt["after"]==2
replayed=run(sql,requests[winner])
assert replayed.returncode==0 and json.loads(replayed.stdout)["status"]=="replayed",replayed.stderr
s=state()
assert s["revision"]==4 and s["cycle_cap"]==2 and len(s["history"])==4
assert s["periodic_enabled"] is False
final=run("SELECT jsonb_build_object('audit',(SELECT count(*) FROM private.net_eu_engine1_ops_audit),'cycles',(SELECT count(*) FROM private.net_eu_engine1_dispatch_cycles),'runs',(SELECT count(*) FROM private.net_eu_engine1_periodic_runs),'companies',(SELECT count(*) FROM public.network_companies));")
assert final.returncode==0, final.stderr
assert json.loads(final.stdout)=={"audit":4,"cycles":2,"runs":6,"companies":6}
print("EU_F2_CONCURRENCY_PASS: periodic lock busy, non-read-committed denied, exactly one concurrent command settled, replay idempotent, no dispatch or publication")
