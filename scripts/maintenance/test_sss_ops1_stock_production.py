"""Fixed production scope plus real disposable PostgreSQL selective CLI."""
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import sss_ops1_runner as m
import sss_ops1_stock_production_adapter as a
import sss_ops1_stock_adapter as stock
from test_sss_ops1_stock_registration import BASELINE

OWNER={"login":m.OWNER,"id":m.OWNER_ID}
REPO={"full_name":m.REPO,"default_branch":"main","owner":OWNER}
SHA="a"*40
ENV=dict(GITHUB_EVENT_NAME="workflow_dispatch",GITHUB_REF="refs/heads/main",GITHUB_REF_PROTECTED="true",
    GITHUB_REPOSITORY=m.REPO,GITHUB_ACTOR=m.OWNER,GITHUB_ACTOR_ID=str(m.OWNER_ID),
    GITHUB_TRIGGERING_ACTOR=m.OWNER,GITHUB_RUN_ATTEMPT="1",GITHUB_SHA=SHA,GITHUB_WORKFLOW_SHA=SHA,
    GITHUB_RUN_ID="42",GITHUB_WORKFLOW_REF=f"{m.REPO}/{a.DISPATCH_WORKFLOW}@refs/heads/main")
def event(mode="plan",**inputs):
    return dict(repository=REPO,sender=OWNER,ref="main",inputs={"operation":mode,"batch":a.BATCH,**inputs})
CMD=m.dispatch_command(ENV,event())
HISTORY={v:n[15:-4] for v,n in zip(stock.VERSIONS[:2],stock.FILES[:2])}

def sample_receipt():
    return dict(apply_run=48773948604,archived=6,catalog_status_aborted=0,cleanup_verified=True,
        contract="stock-c62b-hosted-v1",csv=4,denials=6,deployment="dpl_3hnfhCtHwssLfmehUj9bbpV9jZXv",
        direct_profile_logins=4,notification_status_aborted=0,replays=4,run_id=a.HOSTED_RUN,
        source=a.SOURCE_SHA,status="pass",target="staging",tooling=a.HOSTED_TOOLING,
        viewports=[1440,768,390,320],xlsx=2,
        hashes=["f83b84e31c4da1d8e6c81af4737e1cb1c3d14e94a92ca47c5910120030b4ec1b",
                "fca87fd4eada502c101a43b98064b4dbaa963afb2d6b5d4523d56496eeaf9f27",
                "8d7e2915150dd6da1e5f3b2c919813d09de7087e026f075f23fb269b2b9fe16c",
                "525e341dc6b530ad5f2e6e1ae6361988d6ceb937ddb23ffdf2869d288cc777a1",
                "91ce692865fd415edad8b3ea06a8fd1b76eb0224feec52b87ca35f0f6f641d59",
                "c0e7984709a64a5c6b6afe6e2774e2b1eb3575ebca15083fe09ec0d874af3b6e"])

class ProductionContract(unittest.TestCase):
    def test_owner_dispatch_target_is_fixed(self):
        a.authorize(CMD)
        self.assertEqual((CMD["target"],CMD["staging_run"],m.versions_for(a.BATCH)),("production",a.HOSTED_RUN,a.VERSIONS))
        applied=m.dispatch_command(ENV,event("apply",plan_run_id="41"))
        self.assertEqual(applied["plan_run"],41)
        for key,bad in [("GITHUB_RUN_ATTEMPT","2"),("GITHUB_REF_PROTECTED","false"),("GITHUB_ACTOR","other"),
                        ("GITHUB_WORKFLOW_REF",f"{m.REPO}/{stock.DISPATCH_WORKFLOW}@refs/heads/main")]:
            with self.assertRaises(RuntimeError):m.dispatch_command({**ENV,key:bad},event())
        for bad in [event(batch=stock.BATCH),event(target="staging"),event(sha="b"*40),event(staging_run_id="9"),
                    event("apply"),event("apply",plan_run_id="42"),event(plan_run_id="41")]:
            with self.assertRaises(RuntimeError):m.dispatch_command(ENV,bad)
        with self.assertRaises(RuntimeError):m.parse_command(f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA} {a.HOSTED_RUN}")
        with self.assertRaises(RuntimeError):a.authorize({**CMD,"target":"staging"})
        with self.assertRaises(RuntimeError):stock.authorize(CMD)

    def test_exact_one_pending_and_no_replay(self):
        a.expected_pending(CMD,HISTORY,[a.FILE])
        self.assertEqual(m.pending_files({a.FILE:b"source"},HISTORY),[a.FILE])
        for h in ({},{**HISTORY,stock.SOURCES[0][1][:14]:"alias"},{**HISTORY,stock.VERSIONS[0]:"wrong"},
                  {**HISTORY,a.VERSIONS[0]:a.FILE[15:-4]}):
            with self.assertRaises(RuntimeError):a.expected_pending(CMD,h,[a.FILE])
        for pending in ([],list(stock.FILES),[a.FILE,"other.sql"]):
            with self.assertRaises(RuntimeError):a.expected_pending(CMD,HISTORY,pending)

    def test_redacted_receipt_must_be_exact_complete(self):
        r=sample_receipt()
        encode=lambda obj:"2026-12-12T14:41:10Z STOCK_HOSTED_ACCEPTANCE "+json.dumps(obj)
        self.assertEqual(a.hosted_receipt(encode(r)),r)
        for bad in [{**r,"cleanup_verified":False},{**r,"direct_profile_logins":3},{**r,"replays":3},
                    {**r,"target":"production"},{**r,"source":"b"*40},{**r,"run_id":42},{**r,"hashes":[]},{**r,"extra":"x"}]:
            with self.assertRaises(RuntimeError):a.hosted_receipt(encode(bad))
        for bad in ["missing",encode(r)+"\n"+encode(r)]:
            with self.assertRaises(RuntimeError):a.hosted_receipt(bad)

    def test_reviewed_receipt_is_exact_and_no_log_download_required(self):
        actual=a.archived_hosted_receipt()
        self.assertEqual(actual,sample_receipt())
        # Preserve the live run/job verification even though historical log
        # download is not required. Never substitute a PLAN or APPLY result.
        with patch.object(a,"hosted_run") as live,patch.object(m,"run") as process:
            self.assertEqual(m.stock_production_evidence(CMD),m.digest(actual))
            live.assert_called_once_with(m.api)
            process.assert_not_called()
        with patch.object(a,"hosted_run",side_effect=RuntimeError("untrusted live run")):
            with self.assertRaises(RuntimeError):m.stock_production_evidence(CMD)
        original=a.HOSTED_RECEIPT_PATH.read_text()
        with tempfile.TemporaryDirectory() as tmp:
            path=Path(tmp)/"receipt.log"
            with patch.object(a,"HOSTED_RECEIPT_PATH",path):
                with self.assertRaises(RuntimeError):a.archived_hosted_receipt()
                for bad in [original.replace('"cleanup_verified": true','"cleanup_verified": false'),
                            original.replace('"denials": 6','"denials": 5'),
                            original.replace("RETIRE_PASS","RETIRE_FAIL"),
                            original.replace(a.HOSTED_TOOLING,"b"*40), original+"\nextra",
                            "x"*4097]:
                    self.assertNotEqual(bad,original)
                    path.write_text(bad)
                    with self.assertRaises(RuntimeError):a.archived_hosted_receipt()
                path.write_text(original)
                self.assertEqual(a.archived_hosted_receipt(),actual)

    def test_historical_live_run_and_job(self):
        r=dict(id=a.HOSTED_RUN,workflow_id=449902470,event="workflow_dispatch",run_attempt=1,
            head_branch="main",head_sha=a.HOSTED_TOOLING,path=a.HOSTED_WORKFLOW,status="completed",conclusion="success",
            actor=OWNER,triggering_actor=OWNER,repository=REPO,head_repository=REPO)
        j=dict(id=a.HOSTED_JOB,name="hosted",status="completed",conclusion="success",
            steps=[dict(name="Exact protected preview, genuine synthetic Auth, Stock import and retirement",status="completed",conclusion="success")])
        def verify(run,job):
            return a.hosted_run(lambda path:{"total_count":1,"jobs":[job]} if "/jobs?" in path else run)
        verify(r,j)
        for bad in [{**r,"conclusion":"failure"},{**r,"run_attempt":2},{**r,"actor":{"login":"other","id":9}},
                    {**r,"head_sha":"b"*40},{**r,"path":"other.yml"}]:
            with self.assertRaises(RuntimeError):verify(bad,j)
        with self.assertRaises(RuntimeError):verify(r,{**j,"conclusion":"skipped"})

    def test_production_receipt_uses_same_scope_fresh_plan(self):
        import test_sss_ops1_autofeed5_dispatch as old
        run=old.run_info(41,path=a.DISPATCH_WORKFLOW,head_sha=SHA)
        receipt=dict(schema=1,run_id=41,tooling=SHA,mode="plan",target="production",batch=a.BATCH,
                     sha=a.SOURCE_SHA,manifest="b"*64,result="planned",authorization=a.DISPATCH_AUTH,
                     created_at=old.datetime.now(old.timezone.utc).isoformat())
        def load(run,payload,target="production"):
            def download(args,env,**kwargs):
                (Path(args[args.index("--dir")+1])/"receipt.json").write_text(json.dumps(payload))
            with tempfile.TemporaryDirectory() as tmp,patch.object(m,"api",return_value=run),patch.object(m,"run",side_effect=download):
                return m.receipt_from(41,SHA,"plan",target,CMD,Path(tmp))
        self.assertEqual(load(run,receipt),receipt)
        for bad in [{**run,"path":stock.DISPATCH_WORKFLOW},{**run,"run_attempt":2},{**run,"head_sha":"c"*40}]:
            with self.assertRaises(RuntimeError):load(bad,receipt)
        with self.assertRaises(RuntimeError):load(run,{**receipt,"target":"staging"},"staging")
        with self.assertRaises(RuntimeError):load(run,{**receipt,"authorization":stock.DISPATCH_AUTH})

@unittest.skipUnless(os.environ.get("STOCK_PRODUCTION_LOCAL_TEST")=="1","Disposable PostgreSQL only")
class LocalSelectiveProduction(unittest.TestCase):
    def test_production_shaped_one_migration(self):
        url="postgresql://postgres:local_test_only@127.0.0.1:5432/postgres?sslmode=disable"
        cli={k:os.environ[k] for k in m.BASE_ENV if k in os.environ}
        cli["SUPABASE_TELEMETRY_DISABLED"]="1"
        env={**cli,"PGHOST":"127.0.0.1","PGPORT":"5432","PGUSER":"postgres","PGPASSWORD":"local_test_only","PGDATABASE":"postgres","PGSSLMODE":"disable"}
        ver,_=m.run(["supabase","--version"],cli,label="Stock local CLI version")
        self.assertEqual(ver.strip(),m.CLI_VERSION)
        self.assertEqual(m.query(env,"select (to_regnamespace('supabase_migrations') is null and to_regnamespace('private') is null)::text;"),"true")
        src=m.ROOT/".stock-source"
        commit,_=m.run(["git","rev-parse","HEAD"],cli,cwd=src,label="Stock source")
        self.assertEqual(commit.strip(),a.SOURCE_SHA)
        files={}
        for canonical,source,blob in stock.SOURCES:
            data=(src/"supabase"/"migrations"/source).read_bytes()
            self.assertEqual(hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest(),blob)
            files[canonical]=data
        with tempfile.TemporaryDirectory(prefix="ops1-stock-prod-local-") as tmp:
            root=Path(tmp);base=root/"baseline";base.mkdir();work=root/"workspace";work.mkdir()
            m.run(["supabase","init"],cli,cwd=base,label="Local production fixture init")
            m.run(["supabase","migration","new","stock_fixture"],cli,cwd=base,label="Local fixture migration")
            b=next((base/"supabase"/"migrations").glob("*_stock_fixture.sql"))
            # Local synthetic ledger only: baseline must sort before history.
            baseline=b.with_name("20260101000000_stock_fixture.sql");b.rename(baseline)
            baseline.write_text(BASELINE+"\nALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO postgres,anon,authenticated,service_role;\nALTER DEFAULT PRIVILEGES IN SCHEMA private GRANT EXECUTE ON FUNCTIONS TO service_role;\n")
            for name in stock.FILES[:2]:(baseline.parent/name).write_bytes(files[name])
            m.run(["supabase","db","push","--db-url",url,"--include-all","--yes"],cli,cwd=base,label="Local two-version baseline push")
            # Existing legacy service grants remain; future private import has no service grant.
            m.query(env,"ALTER DEFAULT PRIVILEGES IN SCHEMA private REVOKE EXECUTE ON FUNCTIONS FROM service_role;")
            history=m.ledger(env)
            self.assertEqual(history,{"20260101000000":"stock_fixture",**HISTORY})
            deps=m.read_json(env,stock.catalog_sql(True))["dependencies"]
            with patch.object(a,"DEPS",deps):
                before=a.state(env,history,CMD,m.read_json)
                pending=[a.FILE];selected={a.FILE:files[a.FILE]}
                a.expected_pending(CMD,history,pending)
                planned=m.selective_workspace(url,env,history,selected,pending,work)
                expected=a.rehearse(env,history,selected,pending,before,CMD,m.query,m.read_json,m.ledger)
                self.assertEqual(m.ledger(env),history)
                m.run(["supabase","db","push","--db-url",url,"--include-all","--yes"],planned,cwd=work,label="Local selective one-file APPLY")
                final=m.ledger(env)
                self.assertEqual(final,{**history,a.VERSIONS[0]:a.FILE[15:-4]})
                a.preserve(expected,a.state(env,final,CMD,m.read_json))
                self.assertEqual(m.pending_files(selected,final),[])
                with self.assertRaises(RuntimeError):a.expected_pending(CMD,final,[])
        print("STOCK PRODUCTION LOCAL PASS: two prerequisite migrations preserved, one import migration applied, rollback and ACL verified")

if __name__=="__main__":unittest.main()
