"""Integrated EU release acceptance: real pinned CLI, disposable PG17 only."""
from __future__ import annotations
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import net_eu_engine1_integrated_stage as e
import sss_ops1_runner as ops
from net_de_staging_runner import ROOT, BASE_ENV, CLI_VERSION, catalog_state, ledger, query, read_json, run

class Guards(unittest.TestCase):
    def test_exact_scope(self):
        files=e.load_files()
        self.assertEqual(len(files),17)
        self.assertEqual(tuple(n[:14] for n in files),e.VERSIONS)
        self.assertEqual(len(e.TABLES),24)
        self.assertEqual(len(e.VIEWS),2)
        self.assertEqual(len(e.REGISTRY["gates"]),24)
        self.assertEqual(ops.versions_for(e.BATCH),e.VERSIONS)
        cmd=ops.parse_command("SSS_OPS1_PLAN staging "+e.BATCH+" "+e.SHA)
        self.assertEqual(cmd["target"],"staging")
        for bad in ("SSS_OPS1_PLAN production "+e.BATCH+" "+e.SHA+" 123",
                    "SSS_OPS1_PLAN staging "+e.BATCH+" "+"0"*40):
            with self.assertRaises(RuntimeError):ops.parse_command(bad)

    def test_partial_history_stops_and_independent_later_preserved(self):
        before={**e.REGISTRY["prerequisites"],"20261204100919":"rfqh6_assisted_delivery"}
        self.assertEqual(e.phase(before),"missing")
        full={**before,**{m["name"][:14]:m["name"][15:-4] for m in e.REGISTRY["migrations"]}}
        self.assertEqual(e.phase(full),"installed")
        for bad in ({}, {**before,e.VERSIONS[0]:"wrong"}, {**before,e.VERSIONS[0]:full[e.VERSIONS[0]]}):
            with self.assertRaises(RuntimeError):e.phase(bad)

    def test_exact_latest_workflow_gate(self):
        gates=e.REGISTRY["gates"]
        paths={g["workflow_id"]:".github/workflows/fixture-"+str(g["workflow_id"])+".yml" for g in gates}
        runs=[dict(id=i,workflow_id=g["workflow_id"],name=g["name"],path=paths[g["workflow_id"]],
          head_sha=e.SHA,head_branch=e.REGISTRY["branch"],event="pull_request",
          repository={"full_name":e.REPO},head_repository={"full_name":e.REPO},
          status="completed",conclusion="success",run_attempt=1) for i,g in enumerate(gates,1)]
        e.verify_runs(runs,paths)
        for bad in (runs[:-1],runs+[{**runs[0],"id":999,"run_attempt":2,"conclusion":"failure"}],
                    [{**r,"head_sha":"0"*40} for r in runs]):
            with self.assertRaises(RuntimeError):e.verify_runs(bad,paths)

    def test_untracked_objects_and_native_drift_stop(self):
        s=dict(target_ok=True,de_closed=True,de_leased=0,ro_leads=0,eu_objects=0,
               eu_functions=0,ro_objects=0,ro_functions=0)
        history=e.REGISTRY["prerequisites"]
        with patch.object(e,"catalog_state",return_value="restored"):
            def reads(env,sql,**kw):
                if sql==e.BASE_SQL:return s
                if sql==e.CRON_SQL:return 0
                if sql==e.HASH_SQL:return e.NATIVE_HASHES
                return True
            with patch.object(e,"read_json",side_effect=reads):
                self.assertEqual(e.state({},history)["phase"],"missing")
                s["ro_objects"]=1
                with self.assertRaises(RuntimeError):e.state({},history)
                s["ro_objects"]=0
                s["de_leased"]=1
                with self.assertRaises(RuntimeError):e.state({},history)
        with patch.object(e,"catalog_state",return_value="missing"):
            with self.assertRaises(RuntimeError):e.state({},history)

@unittest.skipUnless(os.environ.get("EU_INTEGRATED_LOCAL_TEST")=="1","Disposable CLI test only")
class LocalIntegrated(unittest.TestCase):
    def test_full_chain(self):
        # Hardcoded disposable localhost target, no hosted DB or secret.
        url="postgresql://postgres:local_test_only@127.0.0.1:5432/postgres?sslmode=disable"
        cli={k:os.environ[k] for k in BASE_ENV if k in os.environ}
        cli["SUPABASE_TELEMETRY_DISABLED"]="1"
        env={**cli,"PGHOST":"127.0.0.1","PGPORT":"5432","PGUSER":"postgres",
             "PGPASSWORD":"local_test_only","PGDATABASE":"postgres","PGSSLMODE":"disable"}
        self.assertEqual(run(["supabase","--version"],cli,label="Local CLI version")[0].strip(),CLI_VERSION)
        self.assertEqual(query(env,"SELECT to_regnamespace('supabase_migrations') IS NULL;"),"t")
        fixtures=ROOT/"services/worker/tests/sql"
        query(env,(fixtures/"net_ro_auto1_fixture.sql").read_text())
        query(env,(fixtures/"net_eu_engine1_d2b_ro_fixture.sql").read_text())
        # Replace fixture-only simplified tables with the exact nine already
        # restored, verified hosted prerequisite definitions. No copied rows.
        query(env,"""
DROP TABLE private.network_ro14c_publication_links,private.network_web_research_seeds,
 private.net_it_seed1_domains,private.net_it_overture_provenance,private.net_pipeline1b2k_bulk_intake_queue,
 private.net_pipeline1b2l_source_rights,private.net_pipeline1b2l_bulk_qualification,private.netfast_public_visible_records;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA public,private,auth TO authenticated;
ALTER TABLE public.network_core_target_leads ADD COLUMN id uuid,ADD COLUMN company_name text,ADD COLUMN evidence_url text,ADD COLUMN status text;
ALTER TABLE private.netfast_discovered_records ADD COLUMN id uuid,ADD COLUMN company_name text,ADD COLUMN website_url text,
 ADD COLUMN source_url text,ADD COLUMN role_key text,ADD COLUMN created_at timestamptz,ADD COLUMN origin text,ADD COLUMN finished_only boolean;
CREATE TABLE public.network_company_discovery_runs(id uuid PRIMARY KEY,country_code text,status text,candidate_count integer,
 skipped_count integer,error_count integer,exact_match_count integer,started_at timestamptz,completed_at timestamptz,
 source_type text,source_reference text);
CREATE TABLE public.network_product_families(id uuid PRIMARY KEY,canonical_key text,status text);
CREATE TABLE public.network_company_products(company_id uuid,product_family_id uuid,relationship_type text,source_assertion_id uuid);
CREATE TABLE private.net_it_auto2_evidence(reviewed_at timestamptz,verdict text);
""")
        query(env,"BEGIN;\n"+(ROOT/"scripts/maintenance/net_de_staging_catalog_restore.sql").read_text()+"\nCOMMIT;",
              label="Exact restored staging catalog fixture")
        self.assertEqual(catalog_state(env),"restored")
        files=e.load_files()
        with tempfile.TemporaryDirectory(prefix="sss-integrated-local-") as directory:
            root=Path(directory);src=root/"source";src.mkdir();work=root/"workspace";work.mkdir()
            run(["supabase","init"],cli,cwd=src,label="Local baseline init")
            md=src/"supabase"/"migrations";md.mkdir(parents=True,exist_ok=True)
            for version,name in e.REGISTRY["prerequisites"].items():
                file=version+"_"+name+".sql"
                (md/file).write_bytes((ROOT/"supabase/migrations"/file).read_bytes())
            run(["supabase","db","push","--db-url",url,"--include-all","--yes"],cli,cwd=src,label="Actual native baseline")
            self.assertEqual(ledger(env),e.REGISTRY["prerequisites"])
            # Independent later migration generated and applied through CLI,
            # not a forged history row and not an unrelated commercial DDL.
            run(["supabase","migration","new","eu_integrated_independent_fixture"],cli,cwd=src,label="Later fixture migration")
            later=next(md.glob("*_eu_integrated_independent_fixture.sql"))
            self.assertGreater(later.name[:14],e.VERSIONS[0])
            later.write_text("CREATE TABLE public.eu_integrated_independent_fixture(id integer PRIMARY KEY);")
            run(["supabase","db","push","--db-url",url,"--include-all","--yes"],cli,cwd=src,label="Independent later fixture apply")
            query(env,"""
INSERT INTO auth.users VALUES('00000000-0000-4000-8000-000000000101'),('00000000-0000-4000-8000-000000000102');
INSERT INTO public.platform_user_roles(user_id,role,status)
 VALUES('00000000-0000-4000-8000-000000000101','platform_superadmin','active');
INSERT INTO public.network_companies(legal_name,country_code,website_domain,publication_status)
 VALUES('Synthetic Existing Italian Company','IT','integrated-fixture.example','published');
INSERT INTO private.network_web_research_seeds(country_code,canonical_domain,display_name,proposed_role,source_url,source_summary,research_id,batch_key)
 VALUES('RO','existing-ro.example','Synthetic Existing RO','processor_service_provider','https://existing-ro.example/',
 'Synthetic source for the isolated migration fixture only.','INTEGRATED-FIXTURE-RO','INTEGRATED-FIXTURE');
INSERT INTO private.net_de_overture_leads(canonical_domain,gers_id,dataset_release,source_dataset,source_license,category_hint,discovery_longitude,discovery_latitude,confidence)
 VALUES('existing-de.example',gen_random_uuid(),'2026-11-18.0','fixture','CDLA-Permissive-2.0','metal_fabricator',10,51,0.9);
""")
            old=ledger(env)
            self.assertEqual(old,{**e.REGISTRY["prerequisites"],later.name[:14]:"eu_integrated_independent_fixture"})
            before=e.state(env,old,local_fixture=True)
            self.assertEqual(before["catalog"]["company_rows"],1)
            self.assertEqual(before["catalog"]["ro_seeds"],1)
            self.assertEqual(before["catalog"]["de_leads"],1)
            pending=ops.pending_files(files,old)
            self.assertEqual(pending,list(files))
            planned=ops.selective_workspace(url,env,old,files,pending,work)
            self.assertEqual(ledger(env),old)
            self.assertEqual(e.state(env,old,local_fixture=True),before)
            e.rehearse(env,old,files,pending,before,local_fixture=True)
            self.assertEqual(ledger(env),old)
            self.assertEqual(e.state(env,old,local_fixture=True),before)
            print("EU_INTEGRATED_REHEARSAL_PASS: 17 exact migrations, actual restored catalog, full rollback, unchanged history and existing counts")
            run(["supabase","db","push","--db-url",url,"--include-all","--yes"],planned,cwd=work,label="Local integrated exact apply",timeout=600)
            final=ledger(env)
            self.assertEqual(final,{**old,**{n[:14]:n[15:-4] for n in pending}})
            after=e.state(env,final,local_fixture=True)
            e.preserve(before,after)
            self.assertEqual(after["catalog"]["eu_objects"],26)
            self.assertEqual(after["catalog"]["ro_objects"],7)
            self.assertEqual(query(env,"SELECT to_regclass('public.eu_integrated_independent_fixture') IS NOT NULL;"),"t")
            print("EU_INTEGRATED_APPLY_PASS: exact CLI ledger 17 new versions, preserved independent later version, 24 RLS tables + 2 private views, default closed")
            owner=read_json(env,"""
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000101';
SELECT jsonb_build_object('monitor',public.net_eu_engine1_owner_monitor(),
 'operations',public.net_eu_engine1_owner_operations(),
 'intelligence',public.net_eu_engine1_owner_intelligence(),'budget',public.net_eu_engine1_owner_ai_budget());
""",label="Local owner readback")
            self.assertEqual(owner["monitor"]["contract"],"net-eu-owner-monitor-v1")
            self.assertEqual(owner["monitor"]["periodic"]["state"],"disabled")
            self.assertEqual(owner["operations"]["contract"],"net-eu-owner-operations-v1")
            self.assertEqual(owner["intelligence"]["contract"],"net-eu-owner-intelligence-v1")
            self.assertIsNone(owner["intelligence"]["italy"]["queue"])
            self.assertIsNone(owner["intelligence"]["italy"]["publications"])
            self.assertEqual(owner["budget"]["state"],"unconfigured")
            query(env,"""
BEGIN READ ONLY;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub='00000000-0000-4000-8000-000000000102';
DO $$ BEGIN
 BEGIN PERFORM public.net_eu_engine1_owner_monitor(); RAISE EXCEPTION 'Nonowner monitor allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.net_eu_engine1_owner_operations(); RAISE EXCEPTION 'Nonowner operations allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.net_eu_engine1_owner_intelligence(); RAISE EXCEPTION 'Nonowner intelligence allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.net_eu_engine1_owner_ai_budget(); RAISE EXCEPTION 'Nonowner budget allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK;
""",label="Local nonowner denial")
            second=root/"second";second.mkdir()
            self.assertEqual(ops.pending_files(files,final),[])
            ops.selective_workspace(url,env,final,files,[],second)
            self.assertEqual(ledger(env),final)
            print("EU_INTEGRATED_READBACK_PASS: four actual owner RPCs, nonowner denied, optional IT unknown, no replay")
if __name__=="__main__":unittest.main()
