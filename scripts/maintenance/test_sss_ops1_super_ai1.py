"""Independent SUPER-AI1 installation contract, including real local CLI."""
import json
import os
from datetime import datetime, timezone
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import sss_ops1_runner as m
import sss_ops1_super_ai1_adapter as a

TOOLING="a"*40
OWNER={"login":m.OWNER,"id":m.OWNER_ID}
REPO={"full_name":m.REPO,"default_branch":"main","owner":OWNER}
ENV=dict(GITHUB_EVENT_NAME="workflow_dispatch",GITHUB_REF="refs/heads/main",
         GITHUB_REF_PROTECTED="true",GITHUB_REPOSITORY=m.REPO,GITHUB_ACTOR=m.OWNER,
         GITHUB_ACTOR_ID=str(m.OWNER_ID),GITHUB_TRIGGERING_ACTOR=m.OWNER,
         GITHUB_RUN_ATTEMPT="1",GITHUB_SHA=TOOLING,GITHUB_WORKFLOW_SHA=TOOLING,
         GITHUB_RUN_ID="456",GITHUB_WORKFLOW_REF=f"{m.REPO}/{a.DISPATCH_WORKFLOW}@refs/heads/main")
def event(mode="plan",batch=a.BATCH,**inputs):
    return {"ref":"main","sender":OWNER,"repository":REPO,
            "inputs":{"operation":mode,"batch":batch,**inputs}}

class Contract(unittest.TestCase):
    def test_exact_package(self):
        data=(m.ROOT/a.PATH).read_bytes()
        self.assertEqual(a.sha(data),a.DIGEST)
        self.assertEqual(a.exact_package(data),data)
        self.assertIn("CREATE ROLE sss_super_ai1_runtime NOLOGIN",a.body(data))
        with self.assertRaises(RuntimeError):a.exact_package(data+b"\n")
        self.assertFalse((m.ROOT/"supabase"/"migrations"/a.FILE).exists())

    def test_separate_protected_dispatch(self):
        cmd=m.dispatch_command(ENV,event())
        self.assertEqual((cmd["batch"],cmd["target"],cmd["sha"],cmd["_authorization"]),
                         (a.BATCH,"staging",a.SOURCE_SHA,a.DISPATCH_AUTH))
        self.assertEqual(m.versions_for(a.BATCH),(a.VERSION,))
        self.assertEqual(m.dispatch_command(ENV,event("apply",plan_run_id="123"))["plan_run"],123)
        for bad in (event(batch=m.autofeed5.RECOVERY),event(target="production"),
                    event("apply"),event("apply",plan_run_id="456"),event(sha="b"*40),event(sql="SELECT 1")):
            with self.assertRaises(RuntimeError):m.dispatch_command(ENV,bad)
        for bad in ({"GITHUB_ACTOR_ID":"999"},{"GITHUB_REF_PROTECTED":"false"},{"GITHUB_RUN_ATTEMPT":"2"},
                    {"GITHUB_WORKFLOW_REF":f"{m.REPO}/{m.DISPATCH_WORKFLOW}@refs/heads/main"}):
            with self.assertRaises(RuntimeError):m.dispatch_command(ENV|bad,event())
        with self.assertRaises(RuntimeError):
            m.parse_command(f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA}")
        with self.assertRaises(RuntimeError):a.authorize(cmd|{"target":"production"})
        with self.assertRaises(RuntimeError):a.authorize(cmd|{"_authorization":m.DISPATCH_AUTH})

    def test_receipt_not_reusable_between_workflows(self):
        cmd=m.dispatch_command(ENV,event("apply",plan_run_id="123"))
        run=dict(id=123,path=a.DISPATCH_WORKFLOW,head_branch="main",head_sha=TOOLING,event="workflow_dispatch",
                 run_attempt=1,actor=OWNER,triggering_actor=OWNER,repository=REPO,head_repository=REPO,
                 status="completed",conclusion="success",created_at=datetime.now(timezone.utc).isoformat())
        receipt=dict(schema=1,run_id=123,tooling=TOOLING,mode="plan",target="staging",batch=a.BATCH,
                     sha=a.SOURCE_SHA,manifest="b"*64,result="planned",authorization=a.DISPATCH_AUTH,
                     created_at=datetime.now(timezone.utc).isoformat())
        def read(r,p):
            def fetch(args,env,**kw):
                (Path(args[args.index("--dir")+1])/"receipt.json").write_text(json.dumps(p))
            with tempfile.TemporaryDirectory() as d,patch.object(m,"api",return_value=r),patch.object(m,"run",side_effect=fetch):
                return m.receipt_from(123,TOOLING,"plan","staging",cmd,Path(d))
        self.assertEqual(read(run,receipt),receipt)
        for change in ({"path":m.DISPATCH_WORKFLOW},{"head_sha":"c"*40},{"conclusion":"failure"},{"run_attempt":2}):
            with self.assertRaises(RuntimeError):read(run|change,receipt)
        for change in ({"authorization":m.DISPATCH_AUTH},{"batch":m.autofeed5.RECOVERY},
                       {"target":"production"},{"sha":"c"*40}):
            with self.assertRaises(RuntimeError):read(run,receipt|change)

    def test_catalog_partial_drift_and_scope(self):
        absent=dict(target_ok=True,schema_present=False,role_present=False)
        self.assertFalse(a.validate_catalog({},absent)["installed"])
        for bad in (absent|{"role_present":True},absent|{"schema_present":True},absent|{"target_ok":False}):
            with self.assertRaises(RuntimeError):a.validate_catalog({},bad)
        with self.assertRaises(RuntimeError):a.validate_catalog({a.VERSION:a.NAME},absent)
        with self.assertRaises(RuntimeError):a.installed({a.VERSION:"wrong"})
        cmd=m.dispatch_command(ENV,event())
        a.expected_pending(cmd,{},[a.FILE])
        a.expected_pending(cmd,{a.VERSION:a.NAME},[])
        with self.assertRaises(RuntimeError):a.expected_pending(cmd,{},[a.FILE,"unexpected.sql"])
        cat=dict(target_ok=True,schema_present=True,role_present=True,schema_safe=True,role_safe=True,
                 external_acl_safe=True,inert=True,trials=0,attempts=0,
                 tables={n:{"safe":True} for n in a.TABLES},function_count=len(a.ALL_FUNCTIONS),
                 functions={n:dict(safe=True,runtime=n in a.RUNTIME_FUNCTIONS,definer=n in a.DEFINER_FUNCTIONS) for n in a.ALL_FUNCTIONS})
        expected=a.validate_catalog({a.VERSION:a.NAME},cat)
        a.preserve(expected,expected)
        for bad in (cat|{"inert":False},cat|{"attempts":1},cat|{"role_safe":False},cat|{"external_acl_safe":False},
                    cat|{"function_count":10},cat|{"functions":cat["functions"]|{"reconcile":dict(safe=True,runtime=True,definer=False)}}):
            with self.assertRaises(RuntimeError):a.validate_catalog({a.VERSION:a.NAME},bad)
        with self.assertRaises(RuntimeError):a.preserve(expected,expected|{"catalog":cat|{"extra":"changed"}})

    def test_apply_requires_same_manifest_and_rehearsed_catalog(self):
        cmd=m.dispatch_command(ENV,event("apply",plan_run_id="123"))
        data=(m.ROOT/a.PATH).read_bytes()
        old={"20261201000000":"fixture"};final=old|{a.VERSION:a.NAME}
        before={"installed":False};after={"installed":True,"catalog":{"safe":True}}
        for same in (False,True):
            db={"history":old}
            def push(*args,**kw):db["history"]=final
            with tempfile.TemporaryDirectory() as d,patch.dict(os.environ,{"OPS1_ENABLED":"1","OPS1_TARGET":"staging",
                    "RUNNER_TEMP":d,"GITHUB_RUN_ID":"456"}),patch.object(m,"command_live",return_value=cmd), \
                    patch.object(m,"trusted_tooling",return_value=(TOOLING,m.CLI_VERSION)), \
                    patch.object(m,"candidate",return_value={a.FILE:data}), \
                    patch.object(m,"receipt_from",return_value={"manifest":"b"*64,"result":"planned"}), \
                    patch.object(m,"configured_ca",return_value=Path(d)/"ca.pem"),patch.object(m,"connection",return_value=("fixture",{})), \
                    patch.object(m,"ledger",side_effect=lambda _:db["history"]), \
                    patch.object(m,"batch_state",side_effect=lambda *args:before if db["history"]==old else after), \
                    patch.object(m,"selective_workspace",return_value={}),patch.object(m,"manifest",return_value=("b" if same else "c")*64), \
                    patch.object(a,"rehearse",return_value=after) as rehearsal,patch.object(m,"run",side_effect=push) as apply:
                if same:
                    m.execute()
                    rehearsal.assert_called_once();apply.assert_called_once()
                    receipt=json.loads((Path(d)/"sss-ops1-receipt"/"receipt.json").read_text())
                    self.assertEqual((receipt["authorization"],receipt["versions"],receipt["result"]),
                                     (a.DISPATCH_AUTH,[a.VERSION],"verified"))
                else:
                    with self.assertRaisesRegex(RuntimeError,"PLAN changed"):m.execute()
                    rehearsal.assert_not_called();apply.assert_not_called()

@unittest.skipUnless(os.environ.get("SUPER_AI1_OPS1_LOCAL_TEST")=="1","Disposable PostgreSQL only")
class LocalCLI(unittest.TestCase):
    def test_exact_rollback_and_apply(self):
        # Hardcoded disposable localhost only, no staging secrets.
        url="postgresql://postgres:local_test_only@127.0.0.1:5432/postgres?sslmode=disable"
        cli={k:os.environ[k] for k in m.BASE_ENV if k in os.environ}
        cli["SUPABASE_TELEMETRY_DISABLED"]="1"
        env={**cli,"PGHOST":"127.0.0.1","PGPORT":"5432","PGUSER":"postgres",
             "PGPASSWORD":"local_test_only","PGDATABASE":"postgres","PGSSLMODE":"disable"}
        ver,_=m.run(["supabase","--version"],cli,label="Local CLI version")
        self.assertEqual(ver.strip(),m.CLI_VERSION)
        self.assertEqual(m.query(env,"select (to_regnamespace('supabase_migrations') is null)::text;"),"true")
        m.query(env,"CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;")
        cmd=m.dispatch_command(ENV,event())
        files={a.FILE:(m.ROOT/a.PATH).read_bytes()}
        with tempfile.TemporaryDirectory(prefix="super-ai1-ops1-local-") as d:
            root=Path(d);src=root/"src";src.mkdir();work=root/"workspace";work.mkdir()
            m.run(["supabase","init"],cli,cwd=src,label="Local init")
            m.run(["supabase","migration","new","ops1_super_ai1_fixture"],cli,cwd=src,label="Local fixture migration")
            base=next((src/"supabase"/"migrations").glob("*_ops1_super_ai1_fixture.sql"))
            base.write_text("create table public.ops1_super_ai1_fixture(id integer primary key);")
            m.run(["supabase","db","push","--db-url",url,"--yes"],cli,cwd=src,label="Local fixture baseline")
            history=m.ledger(env)
            before=a.state(env,history,cmd,m.read_json)
            self.assertFalse(before["installed"])
            plan=m.selective_workspace(url,env,history,files,[a.FILE],work)
            self.assertEqual(a.state(env,history,cmd,m.read_json),before)
            expected=a.rehearse(env,history,files,[a.FILE],before,cmd,m.query,m.read_json,m.ledger)
            self.assertEqual(a.state(env,history,cmd,m.read_json),before)
            m.run(["supabase","db","push","--db-url",url,"--include-all","--yes"],plan,cwd=work,label="Local exact SUPER-AI1 apply")
            final=m.ledger(env)
            self.assertEqual(final,history|{a.VERSION:a.NAME})
            after=a.state(env,final,cmd,m.read_json)
            a.preserve(expected,after)
            a.expected_pending(cmd,final,[])
            second=root/"second";second.mkdir()
            m.selective_workspace(url,env,final,files,[],second)
            self.assertEqual(m.ledger(env),final)
            self.assertEqual(a.state(env,final,cmd,m.read_json),after)
            # Guard detects an unexpected grant, rather than altering unrelated ACLs.
            m.query(env,"GRANT SELECT ON public.ops1_super_ai1_fixture TO sss_super_ai1_runtime;")
            with self.assertRaises(RuntimeError):a.state(env,final,cmd,m.read_json)
            m.query(env,"REVOKE SELECT ON public.ops1_super_ai1_fixture FROM sss_super_ai1_runtime;")
            self.assertEqual(a.state(env,final,cmd,m.read_json),after)
            print("SUPER_AI1_OPS1_LOCAL_CLI_PASS")
if __name__=="__main__":unittest.main()
