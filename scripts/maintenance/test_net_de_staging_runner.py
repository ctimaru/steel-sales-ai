"""Offline guards and the real reconstruction contract on disposable PostgreSQL."""
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import net_de_staging_runner as runner
import net_de_maintenance_candidate as candidate


class Guards(unittest.TestCase):
    def test_only_staging_session_endpoint(self):
        ref=runner.REF
        good=f"postgresql://postgres.{ref}:test%40only@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require"
        with patch.dict(os.environ, {"PGHOSTADDR":"127.0.0.1","PGOPTIONS":"-c role=anon","PGSERVICE":"wrong"},clear=False):
            url,env=runner.connection(good)
        self.assertTrue(url.endswith("?sslmode=verify-full"))
        self.assertEqual(env["PGPASSWORD"],"test@only")
        self.assertEqual(env["PGSSLMODE"],"verify-full")
        for key in ("PGHOSTADDR","PGOPTIONS","PGSERVICE"):
            self.assertNotIn(key,env)
        for bad in (good.replace(ref,"ecrafjdummcdfycznitx"),good.replace(":5432",":6543"),
                    good.replace("sslmode=require","host=evil.example"),""):
            with self.assertRaises((ValueError,RuntimeError)):
                runner.connection(bad)

    def test_pending_exact_versions_only(self):
        names=list(runner.FILES)
        v,n=names[0][:-4].split("_",1)
        self.assertEqual(runner.pending_files({"20261020000000":"prior"}),names)
        self.assertEqual(runner.pending_files({v:n}),names[1:])
        with self.assertRaises(RuntimeError):
            runner.pending_files({v:"wrong"})
        v2,n2=names[1][:-4].split("_",1)
        with self.assertRaises(RuntimeError):
            runner.pending_files({v2:n2})
        runner.plan_names("Would push these migrations:\n • " + "\n • ".join(names),names)
        for output in (names[0],"\n".join(names+["20261202150000_unrelated.sql"]),
                       "\n".join(reversed(names))):
            with self.assertRaises(RuntimeError):
                runner.plan_names(output,names)

    def test_migration_envelope(self):
        self.assertEqual(runner.migration_body(b"-- tested\nBEGIN;\nSELECT 1;\nCOMMIT;\n").count("SELECT 1;"),1)
        for bad in (b"SELECT 1;", b"BEGIN;\nCOMMIT;\nSELECT 1;",
                    b"BEGIN;\nROLLBACK;\nCOMMIT;",b"BEGIN;\n\\i other.sql\nCOMMIT;"):
            with self.assertRaises(RuntimeError):
                runner.migration_body(bad)

    def test_review_is_independent_and_exact(self):
        sha="a"*40
        summary={"code_review":{"commit_sha":sha,"status":"completed","has_unresolved_findings":False}}
        comments=[{"user":{"login":candidate.REVIEW_BOT},
                   "body":"<!-- codex-review-state:v1 "+json.dumps(summary)+" -->"}]
        threads={"nodes":[{"isResolved":True}],"pageInfo":{"hasNextPage":False}}
        candidate.verify_review(comments,sha,threads)
        for bad,head,ts in ((comments,"b"*40,threads),
                           (comments,sha,{"nodes":[{"isResolved":False}],"pageInfo":{"hasNextPage":False}}),
                           ([{"user":{"login":"founder"},"body":comments[0]["body"]}],sha,threads)):
            with self.assertRaises(RuntimeError):
                candidate.verify_review(bad,head,ts)
        runs=[{"head_sha":sha,"name":g,"status":"completed","conclusion":"success"} for g in candidate.GATES]
        candidate.verify_runs(runs,sha)
        with self.assertRaises(RuntimeError):
            candidate.verify_runs(runs[:-1],sha)

    def test_no_arbitrary_sql_or_duplicate_catalogs(self):
        self.assertEqual(len(runner.META["restore_order"]),9)
        self.assertEqual(len(runner.FILES),2)
        with tempfile.TemporaryDirectory() as tmp:
            directory=Path(tmp)
            for name in runner.FILES:
                (directory/name).write_text("SELECT 1;")
            with self.assertRaises(RuntimeError):
                runner.candidate_files(directory)


@unittest.skipUnless(os.environ.get("MAINT_OFFLINE_SQL_TEST")=="1","Disposable DB only")
class RestoreAcceptance(unittest.TestCase):
    def test_real_rehearsal_and_schema_restore(self):
        # The test runner supplies only local synthetic postgres parameters.
        env={k:os.environ[k] for k in ("PATH","HOME","PGHOST","PGPORT","PGUSER","PGPASSWORD","PGDATABASE") if k in os.environ}
        self.assertEqual(env["PGHOST"],"127.0.0.1")
        self.assertEqual(env["PGDATABASE"],"maint_test")
        files=runner.candidate_files(Path(os.environ["MAINT_CANDIDATE_DIR"]))
        self.assertEqual(runner.catalog_state(env),"missing")
        runner.rehearse(env,"missing",files,list(files))
        self.assertEqual(runner.catalog_state(env),"missing")
        self.assertEqual(runner.query(env,"SELECT to_regclass('private.net_de_overture_leads') IS NULL;"),"t")
        # Commit schema-only in this disposable database, not hosted.
        runner.query(env,runner.transaction(runner.RESTORE.read_text(encoding="utf-8")+
                    "\n"+runner.catalog_guard_sql(),commit=True))
        self.assertEqual(runner.catalog_state(env),"restored")
        runner.rehearse(env,"restored",files,list(files))
        self.assertEqual(runner.query(env,"SELECT to_regclass('private.net_de_overture_leads') IS NULL;"),"t")
        self.assertEqual(runner.query(env,"SELECT count(*) FROM supabase_migrations.schema_migrations;"),"0")
        self.assertEqual(runner.query(env,"SELECT count(*) FROM private.net_it_seed1_domains;"),"0")
        self.assertEqual(runner.query(env,"SELECT count(*) FROM private.network_web_research_seeds;"),"0")
        print("MAINT_OFFLINE_REHEARSAL=PASS")


if __name__=="__main__":
    unittest.main()
