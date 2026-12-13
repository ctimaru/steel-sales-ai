"""B2C1 adapter regression and disposable PostgreSQL catalog rehearsal."""
import json
import os
from pathlib import Path
import subprocess
import unittest
from unittest.mock import patch
import sss_ops1_b2c1_adapter as b
import sss_ops1_runner as runner

ROOT=Path(__file__).resolve().parents[2]
CMD=dict(batch=b.BATCH,target="staging",sha=b.SOURCE_SHA,_authorization=b.DISPATCH_AUTH,mode="plan")
EMPTY_HISTORY={"20261213103236":"super_ai1_tci_staging_dependencies"}

class Contract(unittest.TestCase):
    def test_exact_bytes_and_scope(self):
        data=(ROOT/b.PATH).read_bytes()
        self.assertEqual(b.verify_file(data),data)
        with self.assertRaises(RuntimeError): b.verify_file(data+b"\n")
        b.authorize(CMD)
        for override in (dict(target="production"),dict(mode="readback"),dict(sha="0"*40),dict(_authorization="untrusted")):
            with self.assertRaises(RuntimeError): b.authorize({**CMD,**override})
        self.assertEqual(runner.versions_for(b.BATCH),(b.VERSION,))
        self.assertIn(b.BATCH,runner.CATALOG_ADAPTERS)
        self.assertEqual(runner.DISPATCH_SCOPES[b.DISPATCH_AUTH],(b.DISPATCH_WORKFLOW,frozenset({b.BATCH})))
        with self.assertRaises(RuntimeError): runner.parse_command("SSS_OPS1_PLAN staging "+b.BATCH+" "+b.SOURCE_SHA)
    def test_collision_and_pending(self):
        b.expected_pending(CMD,EMPTY_HISTORY,[b.FILE])
        for h,p in (({b.VERSION:"wrong"},[b.FILE]),({"20261201000000":b.NAME},[b.FILE]),({b.VERSION:b.NAME},[]),(EMPTY_HISTORY,["wrong.sql"])):
            with self.assertRaises(RuntimeError): b.expected_pending(CMD,h,p)
    def test_candidate_exact_gate_and_source(self):
        data=(ROOT/b.PATH).read_bytes()
        p=dict(number=b.PR,state="open",merged=False,draft=True,head=dict(sha=b.SOURCE_SHA,ref=b.BRANCH,repo=dict(full_name=b.REPO)),base=dict(ref="main",repo=dict(full_name=b.REPO)))
        runs=[dict(id=i,run_attempt=1,workflow_id=g[0],name=g[1],path=g[2],head_sha=b.SOURCE_SHA,head_branch=b.BRANCH,event="pull_request",repository=dict(full_name=b.REPO),head_repository=dict(full_name=b.REPO),status="completed",conclusion="success") for i,g in zip(b.RUNS,b.GATES)]
        jobs=[dict(name=n,status="completed",conclusion="success",steps=[dict(name=s,conclusion="success") for s in ("Run Foundation + P1 acceptance suite","Real local JWT / PostgREST two-tenant authorization acceptance","Verify tenant helper and lint")]) for n in ("frontend","supabase foundation","required")]
        def api(path):
            if "/pulls/" in path:return p
            if "/compare/" in path:return dict(status="ahead",behind_by=0)
            if "/runs?" in path:return dict(total_count=len(runs),workflow_runs=runs)
            if path.endswith("/jobs?per_page=100"):return dict(total_count=len(jobs),jobs=jobs)
            return next(r for r in runs if path.endswith("/"+str(r["id"])))
        def pinned(path,sha,blob):
            return data if path in (b.SOURCE,b.PATH) else b"pinned"
        self.assertEqual(b.candidate(CMD,"1"*40,api,pinned,runner.verify_runs),{b.FILE:data})
        runs[3]["conclusion"]="failure"
        with self.assertRaises(RuntimeError): b.candidate(CMD,"1"*40,api,pinned,runner.verify_runs)
        runs[3]["conclusion"]="success"
        p["head"]["sha"]="2"*40
        with self.assertRaises(RuntimeError): b.candidate(CMD,"1"*40,api,pinned,runner.verify_runs)
    def test_preserve_fail_closed(self):
        with self.assertRaises(RuntimeError): b.preserve({"installed":True,"catalog":{"rows":0}},{"installed":True,"catalog":{"rows":1}})
        with self.assertRaises(RuntimeError): b.validate({"target_ok":True},False)


@unittest.skipUnless(os.environ.get("B2C1_OPS1_DISPOSABLE")=="1","only in disposable CI PostgreSQL")
class Disposable(unittest.TestCase):
    def sql(self,s):
        return subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1","-h","127.0.0.1","-p","5432","-U","postgres","-d","postgres"],
            input=s,text=True,capture_output=True,check=True,env={**os.environ,"PGPASSWORD":"local_test_only"}).stdout.strip()

    def test_rollback_and_catalog(self):
        # Minimal dependency fixtures test the adapter, not actual Auth or LR5.
        # Full source SQL role/claim tests ran separately in the P0 Foundation suite.
        self.sql("""
          create role anon nologin;
          create role authenticated nologin;
          create schema auth;
          create table auth.users(id uuid primary key);
          create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
          create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
          create function public.lr5_account_lifecycle_state() returns jsonb language sql stable set search_path='' as $$ select '{}'::jsonb $$;
          create function public.lr5_current_legal_acceptance_state() returns jsonb language sql stable set search_path='' as $$ select '{}'::jsonb $$;
        """)
        src=(ROOT/".b2c1-source"/b.SOURCE).read_bytes()
        data=(ROOT/b.PATH).read_bytes()
        self.assertEqual(b.verify_file(src),data)
        def read_json(env,s):return json.loads(self.sql("begin read only; set local search_path=public,pg_catalog; "+s+" rollback;"))
        def query(env,s,**kwargs):return self.sql(s)
        def ledger(env):return EMPTY_HISTORY
        actual=json.loads(self.sql(b.catalog_sql(False)))
        fixture_hashes={k:v["body"] for k,v in actual["dependencies"].items()}
        with patch.object(b,"DEP_HASHES",fixture_hashes):
            before=b.state({},EMPTY_HISTORY,CMD,read_json)
            expected=b.rehearse({},EMPTY_HISTORY,{b.FILE:data},[b.FILE],before,CMD,query,read_json,ledger)
            self.assertEqual(b.state({},EMPTY_HISTORY,CMD,read_json),before)
            self.sql(data.decode())
            after=b.state({},dict(EMPTY_HISTORY,**{b.VERSION:b.NAME}),CMD,read_json)
            b.preserve(expected,after)
            self.assertTrue(after["installed"])
            self.assertEqual(after["catalog"]["rows"],{n:0 for n in b.TABLES})
