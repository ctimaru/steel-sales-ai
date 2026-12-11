#!/usr/bin/env python3
"""Exercise real GEO4 claim RPC in two isolated PostgreSQL sessions; no hosted I/O."""
import json
import os
import pathlib
import subprocess
import time

ROOT = pathlib.Path(__file__).resolve().parents[3]
CAND = ROOT / "supabase/ci/candidates"
# Explicit loopback, disposable DB and fixture credentials only.
os.environ["PGPASSWORD"] = "postgres"
ARGS = ["psql", "-X", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1",
        "-p", "5432", "-U", "postgres", "-d", "geo4_ci", "-qAt"]
SOURCE = ROOT / "supabase/migrations/20261201152225_net_geo3b_claim_lease_recovery.sql"
MIGRATION = ROOT / "supabase/migrations/20261203124402_net_geo4_c1_attempt_budget.sql"

# Reject drift between the rollback-tested SQL and the exact migration applied
# by the committed synthetic acceptance below. Only the local-only marker
# and explicit transaction wrapper may differ.
candidate = (CAND / "network_geo4_c1_attempt_budget.sql").read_text()
marker = (" IF current_setting('sss.geo4_candidate_only',true) IS DISTINCT FROM 'local-review'\n"
          " THEN RAISE EXCEPTION 'GEO4.C1 requires an explicit local rollback review'; END IF;\n")
body = candidate[candidate.index("DO $geo4_guard$"):].replace(marker, "")
migration = MIGRATION.read_text()
assert marker in candidate
assert migration[migration.index("DO $geo4_guard$"):migration.rindex("COMMIT;")].strip() == body.strip()


def sql(statement):
    return subprocess.check_output(ARGS, input=statement, text=True, timeout=30)

def file(path):
    subprocess.run(ARGS + ["-f", str(path)], check=True, timeout=60)

# Load the exact prior function definition and ACL statements, not a fake RPC.
# The historical migration guard expects the previous generation; its function
# body is independently matched by the candidate's production-source digest.
original = SOURCE.read_text()
start = original.index("CREATE OR REPLACE FUNCTION public.net_geo3b_contact_claim(")
end = original.rindex("COMMIT;")
assert start < end
file(CAND / "network_geo4_c1_fixture.sql")
sql(original[start:end])
file(CAND / "network_geo4_c1_attempt_budget_test.sql")

# The actual migration must reject a fresh leased synthetic company and
# roll back completely. This is separate from the historical cutover test.
sql("""INSERT INTO private.net_geo3b_contact_research(company_id,attempt_count,status,claimed_at)
SELECT id,1,'claimed',clock_timestamp() FROM public.network_companies
WHERE website_domain='geo4-fixture-1.example.test';""")
guard = subprocess.run(ARGS + ["-f", str(MIGRATION)], text=True,
                       capture_output=True, timeout=60)
assert guard.returncode != 0 and "drain fresh geographic leases" in guard.stderr
assert sql("SELECT to_regclass('private.net_geo4_claim_attempts') IS NULL;").strip() == "t"
assert sql("SELECT daily_claim_cap FROM private.net_geo3b_backfill_policy WHERE singleton;").strip() == "360"
sql("DELETE FROM private.net_geo3b_contact_research WHERE status='claimed';")
file(CAND / "network_geo4_c1_attempt_budget_live_test.sql")

# Each process opens a distinct real database transaction. Hold the first lock
# until commit, while the second session competes for the same final charge.
prefix = """BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims = '{"role":"service_role"}';
SELECT public.net_geo3b_contact_claim(5);
"""
p1 = subprocess.Popen(ARGS, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                      stderr=subprocess.PIPE, text=True)
p1.stdin.write(prefix + "SELECT pg_sleep(2);\nCOMMIT;\n")
p1.stdin.close()
p1.stdin = None
try:
    time.sleep(0.2)
    result2 = sql(prefix + "COMMIT;\n")
    result1, errors = p1.communicate(timeout=20)
    if p1.returncode:
        raise RuntimeError("First synthetic concurrent transaction failed: " + errors)
finally:
    if p1.poll() is None:
        p1.kill()
        p1.wait()
outcomes = [json.loads(next(line for line in result.splitlines() if line.startswith("{")))
            for result in (result1, result2)]
assert sorted(r["status"] for r in outcomes) == ["claimed", "daily_limit_reached"], outcomes
assert sum(len(r["items"]) for r in outcomes) == 1
assert all(r["published"] == 0 for r in outcomes)
assert sql("""SELECT sum(charged_attempts) FROM private.net_geo4_claim_attempts
WHERE claim_day=(clock_timestamp() AT TIME ZONE 'Europe/Rome')::date;""").strip() == "5"
assert sql("""SELECT count(*) FROM private.net_geo3b_contact_research r
JOIN public.network_companies c ON c.id=r.company_id
WHERE c.website_domain IN ('geo4-fixture-5.example.test','geo4-fixture-6.example.test',
'geo4-fixture-7.example.test','geo4-fixture-8.example.test');""").strip() == "0"

sql("""BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims='{"role":"service_role"}';
DO $$ BEGIN
 PERFORM public.net_geo3b_contact_claim(1);
 RAISE EXCEPTION 'Stale snapshot allowed';
 EXCEPTION WHEN SQLSTATE '25001' THEN NULL;
END $$;
ROLLBACK;
BEGIN;
SET LOCAL ROLE service_role;
SET LOCAL request.jwt.claims='{"role":"service_role","sub":"00000000-0000-0000-0000-000000000001"}';
DO $$ BEGIN
 PERFORM public.net_geo3b_contact_claim(1);
 RAISE EXCEPTION 'User JWT allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
END $$;
ROLLBACK;""")
print("GEO4.C1 acceptance PASS: prior-source digest, cutover, actual lease/retry, concurrent final charge, ACL, kill switch, hard cap and stale-snapshot rejection.")
