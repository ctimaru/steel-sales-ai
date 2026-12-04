"""Integrated release guard and disposable CLI test. No hosted credentials."""
import os
from pathlib import Path
import tempfile
import unittest
import hashlib
import sss_ops1_runner as m
import net_eu_engine1_integrated_stage as e

class Contract(unittest.TestCase):
    def test_exact_pins_and_history(self):
        batch=m.REGISTRY["batches"][e.BATCH]
        self.assertEqual(len(batch["gates"]),24)
        self.assertEqual(batch["targets"],["staging"])
        self.assertEqual(tuple(x["name"][:14] for x in batch["migrations"]),e.VERSIONS)
        for x in batch["migrations"]:
            data=(m.ROOT/"supabase"/"migrations"/x["name"]).read_bytes()
            self.assertEqual(hashlib.sha1(("blob "+str(len(data))+"\0").encode()+data).hexdigest(),x["blob"])
        h={**e.BASELINE,**e.LATER}
        self.assertEqual(e.history_state(h),"missing")
        self.assertEqual(e.history_state({**h,**e.NAMES}),"installed")
        for bad in [{**h,"20261204152647":e.NAMES["20261204152647"]},
                    {**h,"20261202140313":"wrong"},
                    {**h,"20261204153000":"unknown"},
                    {k:v for k,v in h.items() if k!="20260925143133"}]:
            with self.assertRaises(RuntimeError):e.history_state(bad)
        self.assertEqual(m.parse_command("SSS_OPS1_PLAN staging "+e.BATCH+" "+batch["accepted_sha"])["batch"],e.BATCH)
        with self.assertRaises(RuntimeError):
            m.parse_command("SSS_OPS1_PLAN production "+e.BATCH+" "+batch["accepted_sha"]+" 123")

    @unittest.skipUnless(os.environ.get("EU_RELEASE_LOCAL_TEST")=="1","Disposable PostgreSQL only")
    def test_integrated_cli_rehearsal(self):
        local="postgresql://postgres:local_test_only@127.0.0.1:5432/postgres?sslmode=disable"
        cli={k:os.environ[k] for k in m.BASE_ENV if k in os.environ}
        cli["SUPABASE_TELEMETRY_DISABLED"]="1"
        env={**cli,"PGHOST":"127.0.0.1","PGPORT":"5432","PGUSER":"postgres",
             "PGPASSWORD":"local_test_only","PGDATABASE":"postgres","PGSSLMODE":"disable"}
        self.assertEqual(m.run(["supabase","--version"],cli,label="Local CLI")[0].strip(),m.CLI_VERSION)
        self.assertEqual(m.query(env,"select (to_regnamespace('private') is null)::text;"),"true")
        fixture=m.ROOT/"services/worker/tests/sql"
        m.query(env,(fixture/"net_ro_auto1_fixture.sql").read_text()+"\n"+(fixture/"net_eu_engine1_d2b_ro_fixture.sql").read_text(),label="Local native schema fixture")
        # Replace fixture ledger with the actual historical RO14c migration in
        # the pending batch. Nothing in this test connects to hosted databases.
        m.query(env,"DROP TABLE private.network_ro14c_publication_links; CREATE TABLE auth.users(id uuid PRIMARY KEY); CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; GRANT USAGE ON SCHEMA public,private,auth TO authenticated;",label="Local owner baseline fixture")
        batch=m.REGISTRY["batches"][e.BATCH]
        files={x["name"]:(m.ROOT/"supabase"/"migrations"/x["name"]).read_bytes() for x in batch["migrations"]}
        with tempfile.TemporaryDirectory(prefix="eu-integrated-local-") as d:
            root=Path(d); src=root/"baseline";src.mkdir();work=root/"workspace";work.mkdir()
            m.run(["supabase","init"],cli,cwd=src,label="Local baseline init")
            md=src/"supabase/migrations"
            for name,data in files.items():
                if name[:14] in e.BASELINE:(md/name).write_bytes(data)
            # Synthetic local-only unrelated later history sentinel: exercises
            # out-of-order selective CLI; not a copy or test of the D4 migration.
            (md/"20261204100919_rfqh6_assisted_delivery.sql").write_text("CREATE TABLE public.local_independent_sentinel(id int PRIMARY KEY);")
            m.run(["supabase","db","push","--db-url",local,"--yes"],cli,cwd=src,label="Local exact baseline push")
            history=m.ledger(env);before=e.state(env,history,require_cron=False)
            pending=m.pending_files(files,history)
            self.assertEqual(len(pending),17)
            ce=m.selective_workspace(local,env,history,files,pending,work)
            self.assertEqual(e.state(env,history,require_cron=False),before)
            e.rehearse(env,history,files,pending,before,require_cron=False)
            m.run(["supabase","db","push","--db-url",local,"--include-all","--yes"],ce,cwd=work,label="Local integrated exact apply",timeout=600)
            final=m.ledger(env);after=e.state(env,final,require_cron=False)
            self.assertEqual(final,{**history,**e.NAMES})
            self.assertEqual(after["state"],"installed")
            self.assertEqual(after["native"],before["native"])
            self.assertEqual(m.pending_files(files,final),[])
            self.assertEqual(m.query(env,"SELECT to_regclass('public.local_independent_sentinel') IS NOT NULL;"),"t")
            print("EU_INTEGRATED_CLI_PASS: actual 17 pending SQL files, rollback, selective out-of-order apply, closed catalog and unchanged native counts")

if __name__=="__main__":unittest.main()
