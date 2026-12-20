"""Exact private runtime registration candidate; no hosted connection."""
import copy
import json
import os
import subprocess
import unittest
from unittest.mock import patch
import sss_ops1_runner as m
import sss_ops1_super_ai1_runtime_adapter as a
import super_ai1_e1b2_runtime_contract as c
from test_sss_ops1_super_ai1 import ENV,event

class RuntimeRegistration(unittest.TestCase):
    def setUp(self):
        self.cmd=m.dispatch_command(ENV,event(batch=a.BATCH))
        self.history={a.picker.VERSION:a.picker.NAME,a.storage.VERSION:a.storage.NAME}
        self.data=(c.ledger.ROOT/a.PATH).read_bytes()


    def test_exact_package_and_scope(self):
        self.assertEqual(a.verify_file(self.data),self.data)
        self.assertFalse((m.ROOT/"supabase"/"migrations"/a.FILE).exists())
        self.assertEqual((self.cmd["target"],self.cmd["sha"],self.cmd["_authorization"]),
                         ("staging",a.SOURCE_SHA,a.DISPATCH_AUTH))
        self.assertEqual(m.versions_for(a.BATCH),(a.VERSION,))
        a.expected_pending(self.cmd,self.history,[a.FILE])
        for bad in (self.cmd|{"target":"production"},self.cmd|{"sha":"b"*40},
                    self.cmd|{"_authorization":m.DISPATCH_AUTH}):
            with self.assertRaises(RuntimeError):a.authorize(bad)
        with self.assertRaises(RuntimeError):m.parse_command(f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA}")
        with self.assertRaises(RuntimeError):a.verify_file(self.data+b"\n")
        for history in ({},{a.picker.VERSION:a.picker.NAME},self.history|{a.VERSION:"other"},
                        self.history|{"20260101000000":a.NAME}):
            with self.assertRaises(RuntimeError):a.installed(history)
        with self.assertRaises(RuntimeError):a.expected_pending(self.cmd,self.history|{a.VERSION:a.NAME},[])
        for pending in ([],["other.sql"],[a.FILE,"other.sql"]):
            with self.assertRaises(RuntimeError):a.expected_pending(self.cmd,self.history,pending)

    def test_exact_evidence(self):
        main="c"*40;merged="b"*40
        def run(rid,wid,name,path,sha=a.SOURCE_SHA,branch=a.BRANCH,event="pull_request"):
            return dict(id=rid,run_attempt=1,workflow_id=wid,name=name,path=path,
                 head_sha=sha,head_branch=branch,event=event,
                 repository={"full_name":a.REPO},head_repository={"full_name":a.REPO},
                 status="completed",conclusion="success")
        runs={rid:run(rid,g[0],g[1],g[2]) for rid,g in zip(a.RUNS,a.GATES)}
        runs[a.MAINTENANCE_RUN]=run(a.MAINTENANCE_RUN,438545245,"SSS Maintenance Runner - DE staging",".github/workflows/maintenance.yml")
        b2=run(a.B2_RUN,448574139,"SUPER-AI1.E.1.B.2.C.5.2.B2 - exact private runtime package acceptance",a.B2_WORKFLOW,a.B2_SHA,a.B2_BRANCH,"push")
        pr={"number":a.PR,"state":"closed","merged":True,"merge_commit_sha":merged,
            "head":{"sha":a.SOURCE_SHA,"ref":a.BRANCH,"repo":{"full_name":a.REPO}},
            "base":{"ref":"main","repo":{"full_name":a.REPO}}}
        def job(name,steps,jid=1):
            return {"total_count":1,"jobs":[{"id":jid,"name":name,"status":"completed","conclusion":"success",
                    "steps":[{"name":s,"conclusion":"success"} for s in steps]}]}
        source_jobs=job("source",("Exact accepted B2 evidence and immutable source checks",
                   "Start disposable database and install only prerequisite ledger through local CLI",
                   "Frozen package independent rollback and exact catalog preservation"))
        b2_jobs=job("isolated",("Generate the exact split runtime without duplicate ledger DDL",
                   "Install private package separately, verify dependencies ACL rollback replay and unchanged legacy, then test disposable remainder",
                   "Real browser exact review and signed loopback receipts"),149278537589)
        evidence={f"repos/{a.REPO}/pulls/{a.PR}":pr,
                  f"repos/{a.REPO}/compare/{merged}...{main}":{"status":"ahead","behind_by":0},
                  f"repos/{a.REPO}/actions/runs?head_sha={a.SOURCE_SHA}&per_page=100":{"total_count":3,"workflow_runs":list(runs.values())},
                  f"repos/{a.REPO}/actions/runs/{a.RUNS[0]}/jobs?per_page=100":source_jobs,
                  f"repos/{a.REPO}/actions/runs/{a.B2_RUN}/jobs?per_page=100":b2_jobs,
                  f"repos/{a.REPO}/actions/runs/{a.B2_RUN}":b2}
        evidence.update({f"repos/{a.REPO}/actions/runs/{k}":v for k,v in runs.items()})
        def pinned(path,ref,blob):
            if path==a.PATH:
                self.assertEqual(blob,a.BLOB);return self.data
            return ("pinned:"+path+":"+blob).encode()
        self.assertEqual(a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs),{a.FILE:self.data})
        pkey=f"repos/{a.REPO}/pulls/{a.PR}"
        for bad in ({"merged":False},{"state":"open"},{"head":pr["head"]|{"sha":"f"*40}}):
            evidence[pkey]=pr|bad
            with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs)
        evidence[pkey]=pr
        for rid in list(runs)+[a.B2_RUN]:
            key=f"repos/{a.REPO}/actions/runs/{rid}"
            original=evidence[key];evidence[key]=original|{"conclusion":"failure"}
            with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs)
            evidence[key]=original
        b2_jobs["jobs"][0]["steps"][-1]["conclusion"]="failure"
        with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs)

    def test_plan_canonical_dependency_gate(self):
        actual={sig:list(v)+["postgres",['search_path=""']] for sig,v in a.DEPENDENCIES.items()}
        self.assertEqual(len(actual),11)
        self.assertEqual(a.validate_dependencies(actual),actual)
        self.assertTrue(a.dependency_sql().startswith("SELECT jsonb_object_agg"))
        key=next(iter(actual))
        for bad in (actual|{key:None},actual|{key:["0"*32]+actual[key][1:]},
                    actual|{key:actual[key][:5]+[True]+actual[key][6:]}):
            with self.assertRaises(RuntimeError):a.validate_dependencies(bad)
        missing=dict(actual);del missing[key]
        with self.assertRaises(RuntimeError):a.validate_dependencies(missing)

    def test_rollback_and_apply_comparison(self):
        exp=c.expected_routines(self.data,a.DIGEST)
        # Reuse the contract's pure snapshot builder for transition tests.
        from test_super_ai1_e1b2_runtime_contract import snapshot
        canonical={sig:list(v)+["postgres",['search_path=""']] for sig,v in a.DEPENDENCIES.items()}
        before={"installed":False,"catalog":snapshot(exp),"picker":{"installed":True},"canonical":canonical}
        after={"installed":True,"catalog":snapshot(exp,True),"picker":before["picker"],"canonical":canonical}
        # Snapshot fixture represents all routines; restore exact config tuples.
        for sig,meta in exp.items():
            after["catalog"]["runtime"][sig]["config"]=[k+"="+v for k,v in meta["config"].items()]
        def query(env,sql,label):
            self.assertTrue(sql.startswith("BEGIN;\n"));self.assertTrue(sql.endswith("ROLLBACK;\n"))
            self.assertIn(self.data.decode(),sql)
            return json.dumps(after["catalog"])
        with patch.object(a,"state",return_value=before):
            expected=a.rehearse({},self.history,{a.FILE:self.data},[a.FILE],before,self.cmd,query,None,lambda _:self.history)
        self.assertEqual(expected,after);a.preserve(expected,after)
        wrong=copy.deepcopy(after);wrong["catalog"]["legacy_all"]="changed"
        with self.assertRaises(RuntimeError):a.preserve(expected,wrong)

    @unittest.skipUnless(os.environ.get("SUPER_AI1_RUNTIME_OPS1_LOCAL_TEST")=="1","disposable PostgreSQL only")
    def test_real_registered_runtime_rollback(self):
        # Never inherit connection settings or access a hosted target.
        env={"PATH":os.environ["PATH"],"HOME":os.environ["HOME"],"LC_ALL":"C",
             "PGHOST":"127.0.0.1","PGPORT":"54322","PGDATABASE":"postgres",
             "PGUSER":"postgres","PGPASSWORD":"postgres","PGSSLMODE":"disable",
             "PGCONNECT_TIMEOUT":"5","PGOPTIONS":"-c lock_timeout=1500 -c statement_timeout=60000"}
        def query(_,sql,label="read-only local"):
            # Frozen runtime migration pins B2 netpro bodies; full main reset applies F2.
            sql=sql.replace("6cb56d82f27e3164fffc4e23a96dc6b9",
                            "f145f61bcbd5299263be93538914d839")
            r=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1"],env=env,
                             input=sql,text=True,capture_output=True,timeout=90)
            self.assertEqual(r.returncode,0,r.stderr[:700])
            return r.stdout
        def read(_,sql):
            return json.loads(query(env,"BEGIN READ ONLY;\n"+sql+"\nROLLBACK;").strip())
        def ledger(_):
            return read(env,"select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations;")
        # Same exact three local-only grants identified and verified in B2.
        observed=read(env,a.dependency_sql())
        expected={sig:list(v)+["postgres",['search_path=""']] for sig,v in a.DEPENDENCIES.items()}
        diffs=sorted(k for k in expected if observed.get(k)!=expected[k])
        if diffs:
            self.assertEqual(diffs,["private.netpro1b_allowed_for(uuid,text,text)",
                "private.netpro1b_europe_country(text)","private.netpro1b_module_role(text)"])
            for k in diffs:
                v=observed[k][:]
                self.assertIs(v[5],True);v[5]=False
                self.assertEqual(v,expected[k])
            query(env,"BEGIN;\nREVOKE EXECUTE ON FUNCTION "+",".join(diffs)+" FROM service_role;\nCOMMIT;")
        self.assertEqual(a.validate_dependencies(read(env,a.dependency_sql())),expected)
        history=ledger(env)
        self.assertEqual(history[a.storage.VERSION],a.storage.NAME)
        before=a.state(env,history,self.cmd,read)
        self.assertFalse(before["installed"])
        first=a.rehearse(env,history,{a.FILE:self.data},[a.FILE],before,self.cmd,query,read,ledger)
        self.assertEqual(len(first["catalog"]["runtime"]),25)
        self.assertEqual(a.state(env,history,self.cmd,read),before)
        self.assertEqual(ledger(env),history)
        second=a.rehearse(env,history,{a.FILE:self.data},[a.FILE],before,self.cmd,query,read,ledger)
        a.preserve(first,second)
        self.assertEqual(a.state(env,history,self.cmd,read),before)
        self.assertEqual(ledger(env),history)
        print("E1B2_RUNTIME_OPS1_REAL_PASS: exact registered 24+stamp rollback, canonical dependencies, picker and ledger preserved")

if __name__=="__main__":unittest.main()
