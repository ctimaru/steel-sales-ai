"""Closed reader recovery and real selective CLI acceptance in disposable PG."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import sss_ops1_runner as m
import sss_ops1_super_ai1_reader_adapter as a
import sss_ops1_super_ai1_adapter as pilot
import super_ai1_b2a2_release as release
import super_ai1_b2a3_adapter as reviewed
from test_sss_ops1_super_ai1 import ENV,event

def command(mode="plan",**inputs):
    return m.dispatch_command(ENV,event(mode,a.BATCH,**inputs))

class ReaderContract(unittest.TestCase):
    def test_exact_pinned_sources(self):
        for path,blob in a.PINNED.items():
            self.assertEqual(release.blob((m.ROOT/path).read_bytes()),blob,path)
        reviewed.verify_file((m.ROOT/a.PATH).read_bytes())
        self.assertFalse((m.ROOT/"supabase/migrations"/a.FILE).exists())

    def test_closed_dispatch_and_receipt_batch(self):
        cmd=command()
        self.assertEqual((cmd["batch"],cmd["target"],cmd["sha"],cmd["_authorization"]),
                         (a.BATCH,"staging",a.SOURCE_SHA,pilot.DISPATCH_AUTH))
        self.assertEqual(m.versions_for(a.BATCH),(a.VERSION,))
        self.assertEqual(command("apply",plan_run_id="123")["plan_run"],123)
        for bad in ({"target":"production"},{"batch":pilot.BATCH},{"sha":"b"*40},
                    {"_authorization":m.DISPATCH_AUTH}):
            with self.assertRaises(RuntimeError):a.authorize(cmd|bad)
        with self.assertRaises(RuntimeError):
            m.parse_command(f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA}")
        with self.assertRaises(RuntimeError):
            m.dispatch_command(ENV|{"GITHUB_WORKFLOW_REF":f"{m.REPO}/{m.DISPATCH_WORKFLOW}@refs/heads/main"},event(batch=a.BATCH))
        # Same workflow does not mean the same receipt: generic receipt_from
        # binds both the specific batch and the immutable source SHA.
        import test_sss_ops1_super_ai1 as common
        from datetime import datetime,timezone
        run=dict(id=123,path=a.DISPATCH_WORKFLOW,head_branch="main",head_sha=common.TOOLING,event="workflow_dispatch",
                 run_attempt=1,actor=common.OWNER,triggering_actor=common.OWNER,repository=common.REPO,head_repository=common.REPO,
                 status="completed",conclusion="success",created_at=datetime.now(timezone.utc).isoformat())
        receipt=dict(schema=1,run_id=123,tooling=common.TOOLING,mode="plan",target="staging",batch=pilot.BATCH,
                     sha=pilot.SOURCE_SHA,manifest="b"*64,result="planned",authorization=a.DISPATCH_AUTH,
                     created_at=datetime.now(timezone.utc).isoformat())
        def fetch(args,env,**kw):
            (Path(args[args.index("--dir")+1])/"receipt.json").write_text(json.dumps(receipt))
        with tempfile.TemporaryDirectory() as d,patch.object(m,"api",return_value=run),patch.object(m,"run",side_effect=fetch):
            with self.assertRaises(RuntimeError):
                m.receipt_from(123,common.TOOLING,"plan","staging",command("apply",plan_run_id="123"),Path(d))

    def test_history_and_pending_guards(self):
        history=release.ANCHORS|{pilot.VERSION:pilot.NAME}
        a.expected_pending(command(),history,[a.FILE])
        a.expected_pending(command(),history|{a.VERSION:a.NAME},[])
        for bad in (release.ANCHORS,history|{a.VERSION:"wrong"},
                    history|{next(iter(release.FORBIDDEN)):"legacy"}):
            with self.assertRaises((ValueError,RuntimeError)):a.installed(bad)
        with self.assertRaises(RuntimeError):a.expected_pending(command(),history,[a.FILE,"extra.sql"])

    def test_catalog_and_pilot_state(self):
        history=release.ANCHORS|{pilot.VERSION:pilot.NAME}
        def cat(installed=False):
            return dict(contract="super-ai1-b2a3-catalog-v1",tables_present=12 if installed else 0,
                        tables_bad=0,routines_present=23 if installed else 0,routines_bad=0,
                        base_bad=0,helpers_bad=0,sequence_present=installed,sequence_ok=installed,private_usage=True)
        pc=dict(target_ok=True,schema_present=True,role_present=True,schema_safe=True,role_safe=True,
                external_acl_safe=True,inert=True,trials=0,attempts=0,
                tables={n:{"safe":True} for n in pilot.TABLES},function_count=len(pilot.ALL_FUNCTIONS),
                functions={n:dict(safe=True,runtime=n in pilot.RUNTIME_FUNCTIONS,definer=n in pilot.DEFINER_FUNCTIONS) for n in pilot.ALL_FUNCTIONS})
        self.assertFalse(a.snapshot(history,cat(),None,pc)["installed"])
        final=history|{a.VERSION:a.NAME}
        expected=a.snapshot(final,cat(True),a.EMPTY,pc)
        a.preserve(expected,expected)
        for bad in (cat()|{"tables_present":1},cat()|{"helpers_bad":1},cat()|{"base_bad":1}):
            with self.assertRaises(ValueError):a.snapshot(history,bad,None,pc)
        for bad in (pc|{"inert":False},pc|{"external_acl_safe":False},pc|{"attempts":1}):
            with self.assertRaises(RuntimeError):a.snapshot(final,cat(True),a.EMPTY,bad)
        with self.assertRaises(RuntimeError):a.snapshot(final,cat(True),{"contract":a.EMPTY["contract"],"empty":False},pc)
        with self.assertRaises(RuntimeError):a.preserve(expected,expected|{"empty":None})

@unittest.skipUnless(os.environ.get("SUPER_AI1_READER_LOCAL_TEST")=="1","Disposable PostgreSQL only")
class LocalCLI(unittest.TestCase):
    def test_exact_reader_recovery_and_pilot_unchanged(self):
        url="postgresql://postgres:local_test_only@127.0.0.1:5432/postgres?sslmode=disable"
        cli={k:os.environ[k] for k in m.BASE_ENV if k in os.environ}
        cli["SUPABASE_TELEMETRY_DISABLED"]="1"
        env={**cli,"PGHOST":"127.0.0.1","PGPORT":"5432","PGUSER":"postgres",
             "PGPASSWORD":"local_test_only","PGDATABASE":"postgres","PGSSLMODE":"disable"}
        ver,_=m.run(["supabase","--version"],cli,label="Local CLI version")
        self.assertEqual(ver.strip(),m.CLI_VERSION)
        self.assertEqual(m.query(env,"select (to_regnamespace('supabase_migrations') is null)::text;"),"true")
        fixture=m.ROOT/"scripts/maintenance/fixtures"
        m.query(env,(fixture/"super_ai1_b2a1_base.sql").read_text()+"\n"+
                    (fixture/"super_ai1_b2a1_lifecycle.sql").read_text(),label="Synthetic reader fixture")
        files={a.FILE:(m.ROOT/a.PATH).read_bytes()}
        cmd=command()
        with tempfile.TemporaryDirectory(prefix="super-ai1-reader-ops1-local-") as d:
            root=Path(d);src=root/"src";src.mkdir();work=root/"workspace";work.mkdir()
            m.run(["supabase","init"],cli,cwd=src,label="Local CLI init")
            migrations=src/"supabase/migrations"
            migrations.mkdir(parents=True,exist_ok=True)
            # Disposable synthetic anchors are real CLI-installed fixture
            # migrations. Never repair or insert hosted history.
            for version,name in release.ANCHORS.items():
                (migrations/(version+"_"+name+".sql")).write_text("SELECT 1;\n")
            (migrations/pilot.FILE).write_bytes((m.ROOT/pilot.PATH).read_bytes())
            m.run(["supabase","db","push","--db-url",url,"--include-all","--yes"],cli,cwd=src,label="Local fixture anchors and cost ledger")
            history=m.ledger(env)
            self.assertEqual(history,release.ANCHORS|{pilot.VERSION:pilot.NAME})
            before=a.state(env,history,cmd,m.read_json)
            self.assertFalse(before["installed"])
            plan=m.selective_workspace(url,env,history,files,[a.FILE],work)
            self.assertEqual(a.state(env,history,cmd,m.read_json),before)
            expected=a.rehearse(env,history,files,[a.FILE],before,cmd,m.query,m.read_json,m.ledger)
            self.assertEqual(a.state(env,history,cmd,m.read_json),before)
            m.run(["supabase","db","push","--db-url",url,"--include-all","--yes"],plan,cwd=work,label="Local exact reader recovery APPLY")
            final=m.ledger(env)
            self.assertEqual(final,history|{a.VERSION:a.NAME})
            after=a.state(env,final,cmd,m.read_json)
            a.preserve(expected,after)
            self.assertEqual(after["pilot"],before["pilot"])
            self.assertEqual((after["catalog"]["tables_present"],after["catalog"]["routines_present"]),(12,23))
            a.expected_pending(cmd,final,[])
            second=root/"second";second.mkdir()
            m.selective_workspace(url,env,final,files,[],second)
            self.assertEqual(m.ledger(env),final)
            self.assertEqual(a.state(env,final,cmd,m.read_json),after)
            m.query(env,"GRANT SELECT ON private.network_producer_catalog_links TO authenticated;")
            with self.assertRaises(ValueError):a.state(env,final,cmd,m.read_json)
            m.query(env,"REVOKE SELECT ON private.network_producer_catalog_links FROM authenticated;")
            self.assertEqual(a.state(env,final,cmd,m.read_json),after)
            print("SUPER_AI1_B2A4_READER_LOCAL_CLI_PASS")
if __name__=="__main__":unittest.main()
