"""Offline guards and local PostgreSQL acceptance; never connect to hosted DB."""
import hashlib
import json
import os
from pathlib import Path
import unittest
from unittest.mock import patch

import net_geo4_production_cutover as geo
from net_geo4_staging_runner import restore_body

STATE = {
    "target_ok": True, "claim_secure": True, "claim_hash": geo.OLD_HASH,
    "acl": geo.ACL, "claim_owner":"postgres", "policy_catalog":dict(geo.POLICY_CATALOG),
    "constraint": geo.OLD_CHECK, "ledger": False,
    "policy_count": 1, "policy": {"singleton": True, "enabled": True,
        "daily_claim_cap":360, "owner_decision":"synthetic"},
    "fresh":0, "future":0, "day":"2026-12-03", "rows":1,"charge":2,
}


class Guards(unittest.TestCase):
    def test_exact_target_and_tls(self):
        for url in [
            "postgresql://postgres:a%40b%23c@db."+geo.REF+".supabase.co:5432/postgres",
            "postgresql://postgres."+geo.REF+":test@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require",
        ]:
            normalized,env=geo.connection(url,Path("/local/test-ca.pem"))
            self.assertIn("sslmode=verify-full",normalized)
            self.assertEqual(env["PGSSLMODE"],"verify-full")
        for url in [
            "postgresql://postgres:test@db.lwrrrphakpbjhbzljqhn.supabase.co:5432/postgres",
            "postgresql://postgres.lwrrrphakpbjhbzljqhn:test@aws-0-eu-central-1.pooler.supabase.com:5432/postgres",
            "postgresql://postgres:test@db."+geo.REF+".supabase.co:6543/postgres",
            "postgresql://postgres:test@db."+geo.REF+".supabase.co:5432/other",
            "postgresql://postgres:test@db."+geo.REF+".supabase.co:5432/postgres?sslmode=disable",
            "postgresql://postgres:test@db."+geo.REF+".supabase.co.evil.example:5432/postgres",
            "postgresql://postgres:raw@pass@db."+geo.REF+".supabase.co:5432/postgres",
            "",
        ]:
            with self.subTest(url=url),self.assertRaises((RuntimeError,ValueError)):
                geo.connection(url,Path("/local/test-ca.pem"))

    def test_preflight_refuses_drift_and_fresh_leases(self):
        geo.check_before(STATE)
        for key,value in [("target_ok",False),("claim_secure",False),("acl","{PUBLIC=X}"),
                          ("ledger",True),("fresh",1),("future",1),
                          ("claim_hash","other"),("constraint",geo.NEW_CHECK),
                          ("policy_count",2),("claim_owner","unexpected"),("claim_owner",None),
                          ("policy_catalog",None)]:
            with self.subTest(key=key),self.assertRaises(RuntimeError):
                geo.check_before(dict(STATE,**{key:value}))
        for key,value in [("owner","unexpected"),("rls",False),("force_rls",True),
                          ("acl","{postgres=arwdDxtm/postgres,anon=r/postgres}"),
                          ("policies",1),("custom_triggers",1)]:
            with self.subTest(catalog=key),self.assertRaises(RuntimeError):
                geo.check_before(dict(STATE,policy_catalog=dict(geo.POLICY_CATALOG,**{key:value})))
        for key,value in [("daily_claim_cap",480),("enabled",False)]:
            with self.assertRaises(RuntimeError):
                geo.check_before(dict(STATE,policy=dict(STATE["policy"],**{key:value})))

    def test_manifest_binds_exact_state(self):
        args=("a"*40,b"migration",b"ca",{"20261201153632":"previous"},STATE)
        digest=geo.manifest(*args)
        for i,v in enumerate(("b"*40,b"other",b"other-ca",{"20261201153633":"previous"},dict(STATE,charge=3))):
            a=list(args)
            a[i]=v
            self.assertNotEqual(digest,geo.manifest(*a))
        self.assertEqual(geo.expected(STATE,migrated=True,paused=True)["policy"]["daily_claim_cap"],360)
        self.assertTrue(STATE["policy"]["enabled"])

    def test_rollback_default_and_no_interpolated_snapshot_delimiter(self):
        self.assertTrue(geo.tx("SELECT 1;").endswith("ROLLBACK;\n"))
        self.assertIn("pg_advisory_xact_lock(810021,20267)",geo.tx(""))
        with self.assertRaises(RuntimeError):
            geo.json_guard("SELECT 1",{"bad":"$geo4_snapshot$"},"stop")
        self.assertIn("IS NOT DISTINCT FROM",geo.state_guard(STATE))

    def test_active_worker_fails_closed(self):
        with patch.object(geo,"gh",return_value={"total_count":0}):
            geo.idle_worker()
        with patch.object(geo,"gh",return_value={"total_count":1}),self.assertRaises(RuntimeError):
            geo.idle_worker()


@unittest.skipUnless(os.getenv("GEO4_PRODUCTION_LOCAL_TEST")=="1","isolated local PostgreSQL only")
class LocalSQL(unittest.TestCase):
    def test_actual_migration_rollback_pause_and_resume(self):
        # Only a freshly provisioned local CI postgres container. No production
        # connection is ever passed to this test.
        env={k:os.environ[k] for k in ("PATH","HOME") if k in os.environ}
        env.update(PGHOST="127.0.0.1",PGPORT="5432",PGDATABASE="postgres",
                   PGUSER="postgres",PGPASSWORD="local_test_only",PGSSLMODE="disable")
        def sql(statement):
            return geo.query(env,statement,label="Local synthetic SQL acceptance")
        fixture=geo.ROOT/"supabase/ci/candidates/network_geo4_c1_staging_schema_test.sql"
        prefix=fixture.read_text().split("BEGIN;\nSET LOCAL sss.geo4_stage_repair='local-review';",1)[0]
        prefix=prefix.replace("current_database() <> 'geo4_stage_ci'","current_database() <> 'postgres'")
        sql("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;\n"+prefix)
        restore=(geo.ROOT/"supabase/ci/candidates/network_geo4_c1_staging_schema_rehearsal.sql").read_bytes()
        sql("BEGIN;\n"+restore_body(restore)+"\nCOMMIT;")
        sql("""UPDATE private.net_geo3b_backfill_policy SET enabled=true;
INSERT INTO public.network_companies(id,legal_name,country_code,website_domain,website_url)
VALUES('10000000-0000-0000-0000-000000000003','Synthetic','IT','geo4.example.test','https://geo4.example.test/');
INSERT INTO private.net_geo3b_contact_research(company_id,attempt_count,status,claimed_at)
VALUES('10000000-0000-0000-0000-000000000003',2,'no_evidence',clock_timestamp());""")
        raw=(geo.ROOT/"supabase/migrations"/geo.FILE).read_bytes()
        self.assertEqual(hashlib.sha1(("blob "+str(len(raw))+"\0").encode()+raw).hexdigest(),geo.BLOB)
        before=geo.read_json(env,geo.STATE+";")
        geo.check_before(before)
        self.assertEqual((before["rows"],before["charge"]),(1,2))
        # Actual catalog drift in the disposable database, not just mocked JSON.
        for change in [
            "ALTER FUNCTION public.net_geo3b_contact_claim(integer) OWNER TO service_role;",
            "ALTER TABLE private.net_geo3b_backfill_policy DISABLE ROW LEVEL SECURITY;",
            "ALTER TABLE private.net_geo3b_backfill_policy FORCE ROW LEVEL SECURITY;",
            "GRANT SELECT ON private.net_geo3b_backfill_policy TO anon;",
            "CREATE POLICY unexpected ON private.net_geo3b_backfill_policy FOR SELECT TO anon USING (true);",
        ]:
            with self.subTest(change=change):
                drift = geo.read_json(env,"SELECT to_jsonb(1);")  # local connectivity only
                self.assertEqual(drift,1)
                # Read guarded state inside the same transaction, then rollback.
                actual = json.loads(sql("BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+change+"\n"+geo.STATE+";\nROLLBACK;"))
                with self.assertRaises(RuntimeError):
                    geo.check_before(actual)
                self.assertEqual(geo.read_json(env,geo.STATE+";"),before)
        sql(geo.tx(geo.state_guard(before)+geo.migration_body(raw)+"\n"+
                   geo.state_guard(geo.expected(before,migrated=True))+geo.ledger_guard(before)))
        self.assertEqual(geo.read_json(env,geo.STATE+";"),before)
        paused=geo.expected(before,paused=True)
        sql(geo.tx(geo.state_guard(before)+"UPDATE private.net_geo3b_backfill_policy SET enabled=false WHERE singleton;\n"+
                   geo.state_guard(paused),commit=True))
        sql(raw.decode())
        installed=geo.expected(before,migrated=True,paused=True)
        sql(geo.tx(geo.state_guard(installed)+geo.ledger_guard(before)))
        sql(geo.tx(geo.state_guard(installed)+geo.ledger_guard(before)+
                   "UPDATE private.net_geo3b_backfill_policy SET enabled=true WHERE singleton;\n"+
                   geo.state_guard(geo.expected(before,migrated=True)),commit=True))
        self.assertEqual(geo.read_json(env,geo.STATE+";"),geo.expected(before,migrated=True))
        print("GEO4 production synthetic rollback/pause/exact migration/ledger/resume PASS")


if __name__=="__main__":
    unittest.main()
