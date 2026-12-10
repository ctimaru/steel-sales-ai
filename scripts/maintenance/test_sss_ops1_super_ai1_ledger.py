"""Exact inert storage dispatch, immutable evidence and rollback contract."""
import copy
import os
import unittest
from unittest.mock import patch
from pathlib import Path
import sss_ops1_runner as m
import sss_ops1_super_ai1_ledger_adapter as a
import super_ai1_e1b2_ledger_contract as c
from test_sss_ops1_super_ai1 import ENV,event

def catalog(present=False):
    return {"target_ok":True,
            "tables":{t:{"safe":True,"columns":"c","constraints":"k","indexes":"i",
                      "triggers":["CREATE TRIGGER "+c.STAMP+" BEFORE UPDATE"] if t==c.PREFIX+"delivery_claims" else []}
                      for t in c.TABLES} if present else {},
            "routines":{"private."+c.STAMP+"()":{"safe":True,"hash":"h"}} if present else {},
            "dependencies":{t:{"owner":"postgres","rls":True,"id_type":"uuid","id_pk":True}
                 for t in ("buyer_rfq_campaigns","buyer_rfq_suppliers","buyer_rfq_dispatches")},
            "legacy_hash":"unchanged","counts":{"campaigns":0,"suppliers":0,"dispatches":0,"messages":0,"events":0,"queued":0,"queued_messages":0},
            "rows":{t:0 for t in c.TABLES} if present else {}}

class Ledger(unittest.TestCase):
    def setUp(self):
        self.cmd=m.dispatch_command(ENV,event(batch=a.BATCH))
        self.history={a.picker.VERSION:a.picker.NAME}

    def test_exact_package_and_protected_scope(self):
        data=(m.ROOT/a.PATH).read_bytes()
        self.assertEqual(a.verify_file(data),data)
        self.assertEqual(data,(m.ROOT/c.REVIEW).read_bytes())
        self.assertFalse((m.ROOT/"supabase"/"migrations"/a.FILE).exists())
        self.assertEqual((self.cmd["target"],self.cmd["sha"],self.cmd["_authorization"]),
                         ("staging",a.SOURCE_SHA,a.DISPATCH_AUTH))
        self.assertEqual(m.versions_for(a.BATCH),(a.VERSION,))
        a.expected_pending(self.cmd,self.history,[a.FILE])
        for bad in (self.cmd|{"target":"production"},self.cmd|{"sha":"b"*40},self.cmd|{"_authorization":m.DISPATCH_AUTH}):
            with self.assertRaises(RuntimeError):a.authorize(bad)
        with self.assertRaises(RuntimeError):m.parse_command(f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA}")
        with self.assertRaises(RuntimeError):a.verify_file(data+b"\n")
        for history in ({},{a.picker.HISTORICAL:a.picker.NAME},self.history|{a.VERSION:"other"},self.history|{"20260101000000":a.NAME}):
            with self.assertRaises(RuntimeError):a.installed(history)
        with self.assertRaises(RuntimeError):a.expected_pending(self.cmd,self.history|{a.VERSION:a.NAME},[])
        for pending in ([],["other.sql"],[a.FILE,"other.sql"]):
            with self.assertRaises(RuntimeError):a.expected_pending(self.cmd,self.history,pending)

    def test_exact_evidence(self):
        main="c"*40;merged="b"*40
        def run(run_id,wid,name,path):
            return dict(id=run_id,run_attempt=1,workflow_id=wid,name=name,path=path,
                head_sha=a.SOURCE_SHA,head_branch=a.BRANCH,event="pull_request",
                repository={"full_name":a.REPO},head_repository={"full_name":a.REPO},
                status="completed",conclusion="success")
        runs={rid:run(rid,g[0],g[1],g[2]) for rid,g in zip(a.RUNS,a.GATES)}
        runs[a.MAINTENANCE_RUN]=run(a.MAINTENANCE_RUN,438545245,"SSS Maintenance Runner - DE staging",".github/workflows/maintenance.yml")
        pr={"number":a.PR,"state":"closed","merged":True,"merge_commit_sha":merged,
            "head":{"sha":a.SOURCE_SHA,"ref":a.BRANCH,"repo":{"full_name":a.REPO}},
            "base":{"ref":"main","repo":{"full_name":a.REPO}}}
        steps=[{"name":step,"conclusion":"success"} for step in
               ("Fetch exact accepted source without running it","Generate or verify exact staging-only migration filename",
                "Start disposable database with canonical history","Exact storage, access denial, replay constraints and rollback")]
        jobs={"total_count":1,"jobs":[{"name":"inert-ledger","status":"completed","conclusion":"success","steps":steps}]}
        evidence={f"repos/{a.REPO}/pulls/{a.PR}":pr,
                  f"repos/{a.REPO}/compare/{merged}...{main}":{"status":"ahead","behind_by":0},
                  f"repos/{a.REPO}/actions/runs?head_sha={a.SOURCE_SHA}&per_page=100":{"total_count":3,"workflow_runs":list(runs.values())},
                  f"repos/{a.REPO}/actions/runs/{a.RUNS[0]}/jobs?per_page=100":jobs}
        evidence.update({f"repos/{a.REPO}/actions/runs/{k}":v for k,v in runs.items()})
        # Exact byte verification for the reviewed package. The accepted
        # historical source is checked independently by the #1754 source test.
        data=(m.ROOT/a.PATH).read_bytes()
        def pinned(path,ref,blob):
            if path in (a.PATH,c.REVIEW):
                self.assertEqual(blob,a.BLOB);return data
            return ("pinned:"+path+":"+blob).encode()
        with patch.object(c,"extract",return_value=data):
            self.assertEqual(a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs),{a.FILE:data})
            for bad in ({"merged":False},{"state":"open"},{"head":pr["head"]|{"sha":"f"*40}}):
                original=evidence[f"repos/{a.REPO}/pulls/{a.PR}"]
                evidence[f"repos/{a.REPO}/pulls/{a.PR}"]=original|bad
                with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs)
                evidence[f"repos/{a.REPO}/pulls/{a.PR}"]=original
            for rid in runs:
                key=f"repos/{a.REPO}/actions/runs/{rid}"
                original=evidence[key];evidence[key]=original|{"conclusion":"failure"}
                with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs)
                evidence[key]=original
            steps[3]["conclusion"]="failure"
            with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs)

    def test_catalog_partial_unsafe_and_preservation(self):
        before=c.validate(catalog(),False);after=c.validate(catalog(True),True)
        c.preserve(before,after)
        for t in c.TABLES:
            broken=copy.deepcopy(after);broken["tables"][t]["safe"]=False
            with self.assertRaises(RuntimeError):c.validate(broken,True)
            broken=copy.deepcopy(after);broken["rows"][t]=1
            with self.assertRaises(RuntimeError):c.validate(broken,True)
            broken=copy.deepcopy(after);del broken["tables"][t]
            with self.assertRaises(RuntimeError):c.validate(broken,True)
        bad=copy.deepcopy(after);bad["routines"]["public.unauthorized()"]={"safe":False}
        with self.assertRaises(RuntimeError):c.validate(bad,True)
        bad=copy.deepcopy(after);bad["counts"]["queued"]=1
        with self.assertRaises(RuntimeError):c.validate(bad,True)
        for key in ("dependencies","legacy_hash","counts"):
            bad=copy.deepcopy(after);bad[key]=None
            with self.assertRaises(RuntimeError):c.preserve(before,bad)

    def test_rollback_and_post_apply_exact(self):
        data=(m.ROOT/a.PATH).read_bytes()
        before={"installed":False,"catalog":catalog(),"picker":{"installed":True}}
        after={"installed":True,"catalog":catalog(True),"picker":before["picker"]}
        def query(env,sql,label):
            self.assertTrue(sql.startswith("BEGIN;\n"));self.assertTrue(sql.endswith("ROLLBACK;\n"))
            self.assertIn(data.decode(),sql)
            import json
            return json.dumps(after["catalog"])
        with patch.object(a,"state",return_value=before):
            expected=a.rehearse({},self.history,{a.FILE:data},[a.FILE],before,self.cmd,query,None,lambda _:self.history)
        self.assertEqual(expected,after);a.preserve(expected,after)
        wrong=copy.deepcopy(after);wrong["catalog"]["tables"][next(iter(c.TABLES))]["constraints"]="changed"
        with self.assertRaises(RuntimeError):a.preserve(expected,wrong)

    @unittest.skipUnless(os.environ.get("SUPER_AI1_LEDGER_OPS1_LOCAL_TEST")=="1","disposable PostgreSQL only")
    def test_real_registered_rollback(self):
        import json
        import subprocess
        env={"PATH":os.environ["PATH"],"HOME":os.environ["HOME"],"LC_ALL":"C",
             "PGHOST":"127.0.0.1","PGPORT":"54322","PGDATABASE":"postgres",
             "PGUSER":"postgres","PGPASSWORD":"postgres","PGSSLMODE":"disable",
             "PGCONNECT_TIMEOUT":"5","PGOPTIONS":"-c lock_timeout=1500 -c statement_timeout=60000"}
        def query(_,sql,label="read-only local"):
            r=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1"],env=env,
                             input=sql,text=True,capture_output=True,timeout=90)
            self.assertEqual(r.returncode,0,r.stderr[:700])
            return r.stdout
        def read(_,sql):
            rows=c.parse_rows(query(env,"BEGIN READ ONLY;\n"+sql+"\nROLLBACK;"))
            self.assertEqual(len(rows),1)
            return rows[0]
        def ledger(_):
            return read(env,"select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations;")
        history=ledger(env)
        self.assertEqual(history[a.picker.VERSION],a.picker.NAME)
        before=a.state(env,history,self.cmd,read)
        self.assertFalse(before["installed"])
        data=(m.ROOT/a.PATH).read_bytes()
        expected=a.rehearse(env,history,{a.FILE:data},[a.FILE],before,self.cmd,query,read,ledger)
        self.assertTrue(expected["installed"])
        self.assertEqual(len(expected["catalog"]["tables"]),5)
        self.assertEqual(a.state(env,history,self.cmd,read),before)
        self.assertEqual(ledger(env),history)
        # Compare actual postconditions under a second independent local
        # transaction without writing migration history or hosted data.
        out=query(env,"BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode()
                  +"\n"+c.catalog_sql(True)+"\n"+a.picker.catalog_sql()+"\nROLLBACK;")
        rows=c.parse_rows(out);self.assertEqual(len(rows),2)
        after={"installed":True,"catalog":c.validate(rows[0],True),
               "picker":a.picker.snapshot(history,rows[1])}
        a.preserve(expected,after)
        self.assertEqual(a.state(env,history,self.cmd,read),before)
        self.assertEqual(ledger(env),history)
        print("SUPER_AI1_LEDGER_OPS1_REAL_PASS: exact batch rollback, picker and legacy catalog preserved; five-table postcondition matched")

if __name__=="__main__":unittest.main()
