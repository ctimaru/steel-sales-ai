"""One disposable OPS1 selective CLI qualification. No hosted target option."""

import os
from pathlib import Path
import subprocess
import tempfile

import sss_ops1_runner as ops
import sss_ops1_tci_production_apply_review as review
import sss_ops1_tci_production_plan as plan
import sss_ops1_tci_protected_apply as protected

URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres?sslmode=disable"
BASELINE = "d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f"
ROOT = Path(__file__).resolve().parents[2]


def disposable_env():
    ops.require(os.environ.get("CI") == "true" and os.environ.get("TCI_DISPOSABLE_ONLY") == "1",
                "Dedicated disposable workflow required")
    commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT / "candidate",
                                     text=True).strip()
    ops.require(commit == BASELINE, "Unexpected local Supabase baseline")
    env = {k:v for k,v in os.environ.items() if k in ops.BASE_ENV}
    env.update(PGHOST="127.0.0.1", PGPORT="54322", PGDATABASE="postgres", PGUSER="postgres",
               PGPASSWORD="postgres", PGSSLMODE="disable", PGCONNECT_TIMEOUT="5",
               PGOPTIONS="-c lock_timeout=1500ms -c statement_timeout=90000")
    shape = ops.read_json(env, plan.CATALOG)
    mismatches = sorted(k for k in plan.CHECKS if shape.get(k) is not True)
    ops.require(plan.catalog_ok(shape), "Disposable baseline mismatch: " + ",".join(mismatches))
    # Quiesce inherited jobs only on this fixed loopback baseline. Never turn
    # a failed disposable-identity check into permission to change a database.
    ops.require(ops.query(env, "SELECT (SELECT count(*) FROM auth.users)=0;") == "t",
                "Fixture must have no users")
    ops.query(env, """BEGIN;
      DO $guard$ BEGIN
        IF inet_server_port() IS DISTINCT FROM 5432
          OR session_user <> 'postgres'
          OR current_database() <> 'postgres'
          OR EXISTS(SELECT FROM auth.users)
        THEN RAISE EXCEPTION 'Not the disposable empty TCI fixture'; END IF;
      END $guard$;
      SELECT cron.alter_job(job_id := jobid, active := false) FROM cron.job WHERE active;
      COMMIT;""", label="Quiesce inherited schedules in the disposable fixture")
    ops.require(ops.query(env, """SELECT (SELECT count(*) FROM auth.users)=0
                   AND NOT EXISTS(SELECT FROM cron.job WHERE active);""") == "t",
                "Fixture must have no users and no active jobs")
    return env


def run():
    env = disposable_env()
    tmp = Path(os.environ["RUNNER_TEMP"])
    archive = (tmp / "tci-package.zip").read_bytes()
    receipt = (tmp / "tci-plan.zip").read_bytes()
    plan.verify(archive, plan.BASE)

    def state():
        sigs = ",".join(review.literal(s) for s in (*review.CONSUMERS, *review.REMOVE))
        return ops.read_json(env, f"""SELECT jsonb_object_agg(v.sig, CASE WHEN p.oid IS NOT NULL THEN
          jsonb_build_object('def',pg_get_functiondef(p.oid),'owner',pg_get_userbyid(p.proowner),
            'acl',coalesce(p.proacl,acldefault('f',p.proowner))::text,'oid',p.oid) END)
          FROM unnest(array[{sigs}]) AS v(sig) LEFT JOIN pg_proc p ON p.oid=to_regprocedure(v.sig);""")

    def business_counts():
        return ops.read_json(env, """SELECT jsonb_build_array(
          (SELECT count(*) FROM public.network_contacts),
          (SELECT count(*) FROM public.network_data_assertions),
          (SELECT count(*) FROM public.network_data_governance_events),
          (SELECT count(*) FROM public.buyer_rfq_campaigns),
          (SELECT count(*) FROM public.buyer_rfq_dispatches),
          (SELECT count(*) FROM public.buyer_rfq_dispatch_messages));""")

    before, initial, counts = state(), ops.ledger(env), business_counts()
    guarded, recovery_sql, guarded_postcheck = protected.compile_migration(
        archive, receipt, {s: before[s] for s in review.CONSUMERS})
    ops.require(recovery_sql and guarded_postcheck, "Guarded candidate has no restorable output")
    files = {plan.NAME: guarded}
    with tempfile.TemporaryDirectory(prefix="tci-selective-") as work:
        work = Path(work)
        cli = ops.selective_workspace(URL, env, initial, files, [plan.NAME], work)
        push = ["supabase", "db", "push", "--db-url", URL, "--include-all", "--yes"]
        # The exact SQL is not modified: the disposable database rejects the CLI's ledger write.
        fail_trigger = """
        CREATE FUNCTION pg_temp.tci_inject_abort() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.version = '20261217150358' THEN RAISE EXCEPTION 'TCI_DISPOSABLE_LEDGER_ABORT'; END IF;
          RETURN NEW;
        END $$;
        """
        # A trigger must outlive the psql session to exercise a separate CLI connection.
        fail_trigger = fail_trigger.replace("pg_temp.", "private.")
        ops.query(env, fail_trigger + """
          CREATE TRIGGER tci_disposable_ledger_abort BEFORE INSERT
          ON supabase_migrations.schema_migrations FOR EACH ROW EXECUTE FUNCTION private.tci_inject_abort();""")
        failed = subprocess.run(push, cwd=work, env=cli, capture_output=True, text=True, timeout=180)
        ops.require(failed.returncode != 0 and "TCI_DISPOSABLE_LEDGER_ABORT" in failed.stderr + failed.stdout,
                    "Expected the disposable ledger trigger, no other CLI failure")
        ops.require(ops.ledger(env) == initial and state() == before and business_counts() == counts,
                    "CLI failure left DDL, history or business data behind")
        ops.query(env, """DROP TRIGGER tci_disposable_ledger_abort ON supabase_migrations.schema_migrations;
                          DROP FUNCTION private.tci_inject_abort() RESTRICT;""")
        ops.run(push, cli, cwd=work, label="TCI disposable exact selective APPLY")
        after_history = ops.ledger(env)
        ops.require(after_history == {**initial, plan.VERSION: plan.NAME[15:-4]},
                    "Exact single migration was not recorded")
        ops.query(env, "BEGIN READ ONLY;\nSET LOCAL search_path=public,pg_catalog;\n" + guarded_postcheck + "\nROLLBACK;", label="TCI disposable post-install catalog")
        after = state()
        for s in review.CONSUMERS:
            ops.require(all(before[s][k] == after[s][k] for k in ("oid","owner","acl")),
                        "Replacing a consumer changed identity or EXECUTE ACL")
        ops.require(business_counts() == counts, "Unexpected business row mutation")
        # A forward, separately versioned compensation; never delete from migration history.
        recovery_version = "20261217150359"
        recovery_name = recovery_version + "_tci_disposable_compensation.sql"
        recovery = {recovery_name: recovery_sql}
        with tempfile.TemporaryDirectory(prefix="tci-compensate-") as rollback:
            rollback = Path(rollback)
            rc = ops.selective_workspace(URL, env, after_history, recovery, [recovery_name], rollback)
            ops.run(push, rc, cwd=rollback, label="TCI disposable selective compensation")
        ops.require(state() == before and business_counts() == counts
                    and ops.ledger(env) == {**after_history, recovery_version: recovery_name[15:-4]},
                    "Compensation did not restore the catalog and retain both ledger entries")
    print("TCI_OPS1_DISPOSABLE_GUARDED_PASS: one file with pre-commit guards, forced ledger abort atomic, restore exact, no hosted data")


if __name__ == "__main__":
    run()
