"""Offline guards and real PostgreSQL rehearsal; never connect to hosted DB."""
import base64
import hashlib
from datetime import datetime, timezone, timedelta
import os
import subprocess
import unittest
from unittest.mock import patch

import net_geo4_staging_runner as geo

SHA = "a" * 40
MANIFEST = "b" * 64
SOURCE = "4c253ad4934f6963ea4587c01379a890468fd060"


def event_fixture():
    owner = {"id": geo.OWNER_ID, "login": geo.OWNER}
    now = datetime.now(timezone.utc)
    stamp = now.isoformat()
    env = {"GITHUB_EVENT_NAME": "issue_comment", "GITHUB_REF": "refs/heads/main",
           "GITHUB_REF_PROTECTED": "true", "GITHUB_REPOSITORY": geo.REPO,
           "GITHUB_ACTOR": geo.OWNER, "GITHUB_ACTOR_ID": str(geo.OWNER_ID),
           "GITHUB_TRIGGERING_ACTOR": geo.OWNER, "GITHUB_RUN_ATTEMPT": "1"}
    event = {"action": "created", "repository": {"full_name": geo.REPO, "owner": owner},
             "sender": owner, "issue": {"number": geo.PR, "state": "open", "pull_request": {"url": "synthetic"}},
             "comment": {"id": 123, "user": owner, "author_association": "OWNER",
                         "body": geo.PLAN + " " + SHA, "created_at": stamp, "updated_at": stamp}}
    return env, event, now


class Guards(unittest.TestCase):
    def test_exact_owner_commands(self):
        self.assertEqual(geo.parse_command(geo.PLAN + " " + SHA), ("plan", SHA, ""))
        self.assertEqual(geo.parse_command(geo.APPLY + " " + SHA + " " + MANIFEST),
                         ("apply", SHA, MANIFEST))
        for bad in [geo.PLAN, geo.PLAN + " " + SHA + "\n", geo.PLAN + " " + SHA + "; sql",
                    geo.APPLY + " " + SHA, geo.PLAN + " " + SHA.upper(),
                    "SSS_STAGING_PLAN " + SHA, geo.PLAN + " " + SHA + " prod"]:
            with self.subTest(bad=bad), self.assertRaises(RuntimeError):
                geo.parse_command(bad)

    def test_owner_event_rejects_replay_and_wrong_scope(self):
        env, event, now = event_fixture()
        self.assertEqual(geo.owner_event(env, event, now)[0], ("plan", SHA, ""))
        for key, value in [("GITHUB_RUN_ATTEMPT", "2"), ("GITHUB_REF_PROTECTED", "false"),
                           ("GITHUB_REF", "refs/heads/another"), ("GITHUB_ACTOR", "bot"),
                           ("GITHUB_TRIGGERING_ACTOR", "bot"), ("GITHUB_REPOSITORY", "other/repo")]:
            with self.subTest(key=key), self.assertRaises(RuntimeError):
                geo.owner_event(dict(env, **{key: value}), event, now)
        with self.assertRaises(RuntimeError):
            geo.owner_event(env, event, now + timedelta(hours=3))
        event["issue"]["number"] = 1672
        with self.assertRaises(RuntimeError):
            geo.owner_event(env, event, now)

    def test_pinned_file_rejects_changed_bytes(self):
        raw = b"reviewed SQL\n"
        blob = hashlib.sha1(("blob " + str(len(raw)) + "\0").encode() + raw).hexdigest()
        value = {"type": "file", "sha": blob, "encoding": "base64",
                 "content": base64.b64encode(raw).decode()}
        with patch.object(geo, "api", return_value=value):
            self.assertEqual(geo.pinned_file("review.sql", SHA, blob), raw)
        value["content"] = base64.b64encode(b"changed").decode()
        with patch.object(geo, "api", return_value=value), self.assertRaises(RuntimeError):
            geo.pinned_file("review.sql", SHA, blob)

    def test_exact_gate_latest_attempt(self):
        runs = [{"id": n, "workflow_id": n, "head_sha": SHA, "head_branch": geo.BRANCH,
                 "event": "pull_request", "name": g[0], "path": g[1],
                 "repository": {"full_name": geo.REPO}, "head_repository": {"full_name": geo.REPO},
                 "created_at": "2026-12-03T12:00:00Z", "run_attempt": 1,
                 "status": "completed", "conclusion": "success"}
                for n, g in geo.GATES.items()]
        geo.verify_runs(runs, SHA)
        failed = dict(runs[0], run_attempt=2, conclusion="failure")
        with self.assertRaises(RuntimeError):
            geo.verify_runs(runs + [failed], SHA)
        with self.assertRaises(RuntimeError):
            geo.verify_runs(runs[:-1], SHA)
        with self.assertRaises(RuntimeError):
            geo.verify_runs(runs, "c" * 40)
        runs[-1]["path"] = ".github/workflows/untrusted.yml"
        with self.assertRaises(RuntimeError):
            geo.verify_runs(runs, SHA)

    def test_states_reject_partial_or_history_collision(self):
        for result, history, expected in [
            ([0, 0, False], {}, "missing"),
            ([8, 4, False], {}, "restored"),
            ([8, 4, True], {geo.VERSION: geo.NAME}, "installed"),
        ]:
            with patch.object(geo, "read_json", return_value=result):
                self.assertEqual(geo.state({}, history), expected)
        for result, history in [([1, 0, False], {}), ([8, 4, True], {}),
                                ([0, 0, False], {geo.VERSION: geo.NAME}),
                                ([8, 4, True], {geo.VERSION: "other"})]:
            with patch.object(geo, "read_json", return_value=result), self.assertRaises(RuntimeError):
                geo.state({}, history)

    def test_manifest_binds_candidate_history_target_and_files(self):
        args = (SHA, "d" * 40, "2.118.0", b"ca", {"20261202142311": "history"},
                "missing", {"x.sql": b"SQL"})
        baseline = geo.manifest(*args)
        for idx, replacement in [(0, "e" * 40), (1, "f" * 40), (2, "2.119.0"),
                                 (3, b"other CA"), (4, {"20261202142312": "other"}),
                                 (5, "restored"), (6, {"x.sql": b"different"})]:
            x = list(args)
            x[idx] = replacement
            self.assertNotEqual(baseline, geo.manifest(*x))
        with patch.object(geo, "REF", "different-target"):
            self.assertNotEqual(baseline, geo.manifest(*args))

    def test_transaction_defaults_to_rollback(self):
        self.assertTrue(geo.transaction("SELECT 1;").endswith("ROLLBACK;\n"))
        self.assertTrue(geo.transaction("SELECT 1;", commit=True).endswith("COMMIT;\n"))
        self.assertIn("IS DISTINCT FROM TRUE", geo.guard("NULL", "must reject null"))
        self.assertIn("LOCK TABLE auth.users", geo.transaction(""))
        self.assertIn("geo4", geo.CRON)
        self.assertIn("service_role", geo.parent_guard())
        with self.assertRaises(RuntimeError):
            geo.migration_body(b"BEGIN; COMMIT;")
        with self.assertRaises(RuntimeError):
            geo.restore_body(b"unreviewed arbitrary SQL")


@unittest.skipUnless(os.getenv("GEO4_OFFLINE_SQL_TEST") == "1", "local CI postgres only")
class LocalSQL(unittest.TestCase):
    def test_real_restore_and_versioned_migration(self):
        # Hardcoded disposable local container; no inherited database settings.
        env = {k: os.environ[k] for k in ("PATH", "HOME") if k in os.environ}
        env.update(PGHOST="127.0.0.1", PGPORT="5432", PGDATABASE="postgres",
                   PGUSER="postgres", PGPASSWORD="local_test_only", PGSSLMODE="disable")
        def sql(statement, success=True):
            p = subprocess.run(["psql", "-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1"],
                               env=env, input=statement, text=True, capture_output=True, timeout=60)
            if success:
                self.assertEqual(p.returncode, 0, p.stderr)
            else:
                self.assertNotEqual(p.returncode, 0, "expected local guard to fail")
            return p.stdout.strip()
        fixture = geo.pinned_file("supabase/ci/candidates/network_geo4_c1_staging_schema_test.sql",
                                  SOURCE, "b9a1f633d769a4d3ad63083aa6ef6caeddad7168").decode()
        marker = "BEGIN;\nSET LOCAL sss.geo4_stage_repair='local-review';"
        self.assertEqual(fixture.count(marker), 1)
        prefix = fixture.split(marker, 1)[0].replace(
            "current_database() <> 'geo4_stage_ci'", "current_database() <> 'postgres'")
        sql("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; "
            "CREATE ROLE service_role NOLOGIN;\n" + prefix +
            "\nGRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;"
            "\nCREATE SCHEMA cron; CREATE TABLE cron.job(jobname text);")
        restore = geo.restore_body(geo.pinned_file(geo.RESTORE, SOURCE, geo.BLOBS[geo.RESTORE]))
        migration = geo.pinned_file(geo.MIGRATION_PATH, SOURCE, geo.BLOBS[geo.MIGRATION_PATH])
        self.assertEqual(geo.state(env, {}), "missing")
        # Actual parent fingerprints must reject this simplified fixture.
        sql(geo.transaction(restore), success=False)
        self.assertEqual(geo.state(env, {}), "missing")
        # Mock only the hosted parent fingerprint comparison, never the restored
        # table metadata, ACL, exact RPC bodies, or actual migration SQL.
        with patch.object(geo, "parent_guard", return_value=""):
            sql(geo.transaction(restore + geo.verify_schema(False, migration)
                                + geo.migration_body(migration) + "\n" + geo.verify_schema(True, migration)))
            self.assertEqual(geo.state(env, {}), "missing")
            sql(geo.transaction(restore + geo.verify_schema(False, migration), commit=True))
            self.assertEqual(geo.state(env, {}), "restored")
            sql(migration.decode())
            self.assertEqual(geo.state(env, {geo.VERSION: geo.NAME}), "installed")
            sql(geo.transaction(geo.verify_schema(True, migration)))
            sql("UPDATE private.net_geo3b_backfill_policy SET enabled=true;")
            sql(geo.transaction(geo.verify_schema(True, migration)), success=False)
            sql("UPDATE private.net_geo3b_backfill_policy SET enabled=false;")
        print("GEO4 maintenance local SQL: rollback, exact restored schema, migration, disabled policy and drift rejection PASS.")


if __name__ == "__main__":
    unittest.main()
