import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from datetime import datetime,timezone

import sss_ops1_runner as m

SHA=m.REGISTRY["batches"]["commercial-1676"]["accepted_sha"]
PLAN="SSS_OPS1_PLAN staging commercial-1676 "+SHA
B=m.REGISTRY["batches"]["commercial-1676"]
class Contract(unittest.TestCase):
    def test_strict_commands(self):
        self.assertEqual(m.parse_command(PLAN)["target"],"staging")
        self.assertEqual(m.parse_command("SSS_OPS1_PLAN production commercial-1676 "+SHA+" 123")["staging_run"],123)
        self.assertEqual(m.parse_command("SSS_OPS1_APPLY staging commercial-1676 "+SHA+" 123 "+"a"*64)["mode"],"apply")
        for bad in [PLAN+" ",PLAN+"\n",PLAN+" 1",PLAN.replace("staging","production"),
                    PLAN.replace(SHA,"0"*40),PLAN.replace("commercial-1676","arbitrary"),
                    PLAN.replace("staging","other"),"SSS_OPS1_APPLY staging commercial-1676 "+SHA,
                    "SSS_OPS1_PLAN staging commercial-1676 "+SHA+"; echo x"]:
            with self.subTest(bad=bad), self.assertRaises(RuntimeError):m.parse_command(bad)

    def test_original_owner_only(self):
        env=dict(GITHUB_EVENT_NAME="issue_comment",GITHUB_REF="refs/heads/main",
                 GITHUB_REF_PROTECTED="true",GITHUB_REPOSITORY=m.REPO,GITHUB_ACTOR=m.OWNER,
                 GITHUB_ACTOR_ID=str(m.OWNER_ID),GITHUB_TRIGGERING_ACTOR=m.OWNER,GITHUB_RUN_ATTEMPT="1")
        owner=dict(login=m.OWNER,id=m.OWNER_ID);now=datetime.now(timezone.utc)
        e=dict(action="created",repository=dict(full_name=m.REPO,owner=owner),sender=owner,
            issue=dict(number=1676,state="open",pull_request={"url":"synthetic"}),
            comment=dict(body=PLAN,id=1,user=owner,author_association="OWNER",
                         created_at=now.isoformat(),updated_at=now.isoformat()))
        self.assertEqual(m.owner_event(env,e,now)[0]["mode"],"plan")
        for key,bad in [("GITHUB_REF_PROTECTED","false"),("GITHUB_RUN_ATTEMPT","2"),("GITHUB_TRIGGERING_ACTOR","other")]:
            with self.assertRaises(RuntimeError):m.owner_event({**env,key:bad},e,now)
        with self.assertRaises(RuntimeError):m.owner_event(env,{**e,"comment":{**e["comment"],"updated_at":"edited"}},now)
        with self.assertRaises(RuntimeError):m.owner_event(env,{**e,"issue":{**e["issue"],"number":1677}},now)

    def test_v1_readback_only(self):
        cmd="SSS_OPS1_READBACK staging "+m.V1_READBACK+" "+m.V1_QUALIFICATION_SHA
        parsed=m.parse_command(cmd)
        self.assertEqual(parsed["mode"],"readback")
        self.assertEqual(len(m.versions_for(m.V1_READBACK)),6)
        for bad in (cmd.replace("READBACK","PLAN"),cmd.replace("READBACK","APPLY"),
                    cmd.replace("staging","production"),cmd+" 123",
                    cmd.replace(m.V1_QUALIFICATION_SHA,"0"*40),
                    PLAN.replace("PLAN","READBACK")):
            with self.assertRaises(RuntimeError):m.parse_command(bad)
        env=dict(GITHUB_EVENT_NAME="issue_comment",GITHUB_REF="refs/heads/main",
                 GITHUB_REF_PROTECTED="true",GITHUB_REPOSITORY=m.REPO,GITHUB_ACTOR=m.OWNER,
                 GITHUB_ACTOR_ID=str(m.OWNER_ID),GITHUB_TRIGGERING_ACTOR=m.OWNER,GITHUB_RUN_ATTEMPT="1")
        owner=dict(login=m.OWNER,id=m.OWNER_ID);now=datetime.now(timezone.utc)
        event=dict(action="created",repository=dict(full_name=m.REPO,owner=owner),sender=owner,
            issue=dict(number=1779,state="closed",pull_request={"url":"synthetic"}),
            comment=dict(body=cmd,id=2,user=owner,author_association="OWNER",
                         created_at=now.isoformat(),updated_at=now.isoformat()))
        self.assertEqual(m.owner_event(env,event,now)[0],parsed)
        for state,number in [("open",1779),("closed",1676)]:
            with self.assertRaises(RuntimeError):
                m.owner_event(env,{**event,"issue":{**event["issue"],"state":state,"number":number}},now)

    def test_v1_plan_and_separate_apply(self):
        b = m.v1_batch
        body = f"SSS_OPS1_PLAN production {b.BATCH} {b.QUALIFIED} 123"
        cmd = m.parse_command(body)
        self.assertEqual(cmd["staging_run"], 123)
        b.require_command(cmd)
        for bad in (body.rsplit(" ",1)[0], body.replace("production ", "staging ",1),
                    body.replace("PLAN","APPLY").replace(" 123"," 123 "+"a"*64+" 123"),
                    body.replace("PLAN","READBACK"),body.replace(b.QUALIFIED,"0"*40)):
            with self.assertRaises(RuntimeError):
                m.parse_command(bad)
        for change in (dict(mode="apply"), dict(target="staging"), dict(staging_run=None)):
            with self.assertRaises(RuntimeError):
                b.require_command({**cmd,**change})
        with patch.object(m,"receipt_from",return_value={"verified":True}) as receipt, \
             patch.object(b,"plan_sources",return_value={"sources":1}), \
             patch.object(b,"check_readback") as check, patch.object(b,"materialize",return_value={"files":1}):
            root=Path("fixture")
            self.assertEqual(m.v1_plan_evidence(cmd,"a"*40,{"files":1},root),m.digest({"verified":True}))
            receipt.assert_called_once_with(123,"a"*40,"readback","staging",b.staging_scope(),root)
            check.assert_called_once_with({"verified":True},"a"*40,123,{"sources":1})
            with self.assertRaises(RuntimeError):
                m.v1_plan_evidence(cmd,"a"*40,{"changed":1},root)

    def test_v1_apply_requires_exact_plan_and_readback(self):
        b = m.v1_batch
        manifest = "a"*64
        body = f"SSS_OPS1_APPLY production {b.BATCH} {b.QUALIFIED} 987 {manifest} 123"
        cmd = m.parse_command(body)
        self.assertEqual(cmd["mode"],"apply")
        plan = dict(run_id=987, mode="plan", result="planned", staging_run=123,
                    manifest=manifest, staging_digest="b"*64, apply_authorized=False,
                    versions=[], pending=list(m.versions_for(b.BATCH)))
        b.check_plan(cmd,plan,"b"*64)
        for change in (dict(staging_run=124),dict(manifest="c"*64),dict(run_id=123),
                       dict(staging_digest="d"*64),dict(mode="apply"),dict(result="verified"),
                       dict(versions=["unexpected"]),dict(apply_authorized=True),
                       dict(pending=plan["pending"][:-1]),dict(pending=plan["pending"][::-1])):
            with self.assertRaises(RuntimeError):
                b.check_plan(cmd,{**plan,**change},"b"*64)
        for bad in (body+" ",body.replace("production ","staging ",1),body.replace(manifest,"x"*64),
                    body.replace(" 987 "," 123 "),body.rsplit(" ",1)[0],body.replace("APPLY","PLAN")):
            with self.assertRaises(RuntimeError):
                m.parse_command(bad)
        with self.assertRaises(RuntimeError):
            b.installed({}, {b.FILES[0][0][:14]:b.FILES[0][0][15:-4]}, {})

    def test_network_c1_staging_only_merged_owner_event(self):
        batch=m.REGISTRY["batches"][m.NETWORK_C1]
        sha=batch["accepted_sha"]
        cmd="SSS_OPS1_PLAN staging "+m.NETWORK_C1+" "+sha
        self.assertEqual(m.parse_command(cmd)["batch"],m.NETWORK_C1)
        self.assertEqual(m.versions_for(m.NETWORK_C1),(m.eu_c1.VERSION,))
        with self.assertRaises(RuntimeError):
            m.parse_command("SSS_OPS1_PLAN production "+m.NETWORK_C1+" "+sha+" 123")
        env=dict(GITHUB_EVENT_NAME="issue_comment",GITHUB_REF="refs/heads/main",
                 GITHUB_REF_PROTECTED="true",GITHUB_REPOSITORY=m.REPO,GITHUB_ACTOR=m.OWNER,
                 GITHUB_ACTOR_ID=str(m.OWNER_ID),GITHUB_TRIGGERING_ACTOR=m.OWNER,GITHUB_RUN_ATTEMPT="1")
        owner=dict(login=m.OWNER,id=m.OWNER_ID);now=datetime.now(timezone.utc)
        event=dict(action="created",repository=dict(full_name=m.REPO,owner=owner),sender=owner,
            issue=dict(number=1690,state="closed",pull_request={"url":"synthetic"}),
            comment=dict(body=cmd,id=2,user=owner,author_association="OWNER",
                         created_at=now.isoformat(),updated_at=now.isoformat()))
        self.assertEqual(m.owner_event(env,event,now)[0]["batch"],m.NETWORK_C1)
        for state,number in [("open",1690),("closed",1676)]:
            with self.assertRaises(RuntimeError):
                m.owner_event(env,{**event,"issue":{**event["issue"],"state":state,"number":number}},now)

    def test_network_c1_exact_merged_candidate_and_ancestry(self):
        batch=m.REGISTRY["batches"][m.NETWORK_C1]
        sha=batch["accepted_sha"]
        cmd={"batch":m.NETWORK_C1,"target":"staging","sha":sha}
        main="a"*40
        pr=dict(state="closed",draft=False,merged=True,merge_commit_sha=batch["merged_sha"],
            base={"ref":"main","repo":{"full_name":m.REPO}},
            head={"sha":sha,"ref":batch["branch"],"repo":{"full_name":m.REPO}})
        rows=[dict(id=i,workflow_id=g[0],name=g[1],path=g[2],head_sha=sha,head_branch=batch["branch"],
             event="pull_request",repository={"full_name":m.REPO},head_repository={"full_name":m.REPO},
             status="completed",conclusion="success",run_attempt=1) for i,g in enumerate(batch["gates"],1)]
        def api(path):
            if "/git/ref/heads/main" in path:return {"object":{"sha":main}}
            if "/pulls/" in path:return pr
            if "/compare/" in path:return {"status":"ahead"}
            if "/actions/runs?" in path:return {"total_count":len(rows),"workflow_runs":rows}
            raise AssertionError(path)
        exact=m.eu_c1.MIGRATION.read_bytes()
        def pinned(path,ref,blob):
            if path.endswith(m.eu_c1.FILE):
                return exact
            return b"fixture workflow"
        with patch.dict(os.environ,{"GITHUB_SHA":main}),patch.object(m,"api",side_effect=api),patch.object(m,"pinned_file",side_effect=pinned):
            self.assertEqual(m.candidate(cmd),{m.eu_c1.FILE:exact})
            with self.assertRaises(RuntimeError):m.candidate({**cmd,"target":"production"})
            pr["merged"]=False
            with self.assertRaises(RuntimeError):m.candidate(cmd)
            pr["merged"]=True
            pr["merge_commit_sha"]="0"*40
            with self.assertRaises(RuntimeError):m.candidate(cmd)
            pr["merge_commit_sha"]=batch["merged_sha"]
            rows[0]["conclusion"]="failure"
            with self.assertRaises(RuntimeError):m.candidate(cmd)

    def test_network_c1_exact_independent_later_history(self):
        history={"20261202140313":"net_de_auto1_private_intake",
                 "20261204100919":"rfqh6_assisted_delivery"}
        self.assertEqual(m.c1_pending(history),[m.eu_c1.FILE])
        self.assertEqual(m.c1_pending({**history,m.eu_c1.VERSION:m.eu_c1.NAME}),[])
        for bad in [{**history,"20261204100919":"wrong"},
                    {**history,"20261204100920":"unknown_later"},
                    {**history,m.eu_c1.VERSION:"wrong"}]:
            with self.assertRaises(RuntimeError):m.c1_pending(bad)

    def test_network_c1_readback_and_rehearsal(self):
        cmd={"batch":m.NETWORK_C1,"target":"staging"}
        history={"20261202140313":"net_de_auto1_private_intake"}
        with patch.object(m,"read_json",return_value=True),patch.object(m.eu_c1,"installed_state",return_value="missing"),patch.object(m,"query") as q,patch.object(m,"ledger",return_value=history):
            self.assertEqual(m.batch_state({},history,cmd)["c1"],"missing")
            m.c1_rehearsal({},history,{m.eu_c1.FILE:b"select 1;"},cmd)
            self.assertTrue(any("ROLLBACK;" in x.args[1] and "select 1;" in x.args[1] for x in q.call_args_list))
            with self.assertRaises(RuntimeError):m.batch_state({},history,{**cmd,"target":"production"})
            with self.assertRaises(RuntimeError):m.batch_state({}, {},cmd)
            with self.assertRaises(RuntimeError):m.batch_state({}, {**history,m.eu_c1.VERSION:m.eu_c1.NAME},cmd)
        installed={**history,m.eu_c1.VERSION:m.eu_c1.NAME}
        with patch.object(m,"read_json",return_value=True),patch.object(m.eu_c1,"installed_state",return_value="installed"),patch.object(m,"query") as q:
            self.assertTrue(m.batch_state({},installed,cmd)["disabled_empty"])
            self.assertTrue(any(m.eu_c1.VERIFY in x.args[1] for x in q.call_args_list))

    def test_target_tls_no_fallback(self):
        def url(target):return "postgresql://postgres."+m.TARGETS[target]+":fixture%40pwd@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"
        for target in m.TARGETS:
            u,e=m.connection(target,url(target),Path("/tmp/ca.pem"))
            self.assertIn("sslmode=verify-full",u);self.assertEqual(e["PGPASSWORD"],"fixture@pwd")
            self.assertNotIn("GH_TOKEN",e)
        for bad in [url("staging"),url("production").replace(":5432",":6543"),
                    url("production")+"?sslmode=disable",url("production").replace("pooler.supabase.com","example.org")]:
            with self.assertRaises(RuntimeError):m.connection("production",bad,Path("/tmp/ca.pem"))

    def test_staging_legacy_reserved_password_normalization(self):
        ref=m.TARGETS["staging"]
        prefix="postgresql://postgres."+ref+":"
        suffix="@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"
        # Synthetic password only: raw reserved chars used by the legacy guard.
        raw=prefix+"fixture@:/#[]" + suffix
        url,env=m.connection("staging",raw,Path("/tmp/ca.pem"))
        self.assertIn("sslmode=verify-full",url)
        self.assertIn("fixture%40%3A%2F%23%5B%5D",url)
        self.assertEqual(env["PGPASSWORD"],"fixture@:/#[]")
        self.assertEqual(env["PGAPPNAME"],"sss_ops1_maintenance")
        for bad in [raw.replace(ref,m.TARGETS["production"]),raw.replace(":5432",":6543"),
                    raw+"?sslmode=disable",raw.replace("pooler.supabase.com","example.org")]:
            with self.assertRaises(RuntimeError):m.connection("staging",bad,Path("/tmp/ca.pem"))
        with self.assertRaises(RuntimeError):m.connection("production",raw,Path("/tmp/ca.pem"))

    def test_exact_gate_latest_attempt(self):
        rows=[dict(id=i,workflow_id=g[0],name=g[1],path=g[2],head_sha=SHA,head_branch=B["branch"],
             event="pull_request",repository={"full_name":m.REPO},head_repository={"full_name":m.REPO},
             status="completed",conclusion="success",run_attempt=1) for i,g in enumerate(B["gates"],1)]
        m.verify_runs(rows,B)
        for bad in [rows[:-1],rows+[{**rows[0],"id":999,"run_attempt":2,"conclusion":"failure"}],
                    [{**r,"head_sha":"0"*40} for r in rows]]:
            with self.assertRaises(RuntimeError):m.verify_runs(bad,B)

    def test_exact_pending_and_manifest(self):
        files={v["name"]:b"x" for v in B["migrations"]}
        names=list(files);history={names[0][:14]:names[0][15:-4]}
        self.assertEqual(m.pending_files(files,history),names[1:])
        with self.assertRaises(RuntimeError):m.pending_files(files,{names[0][:14]:"wrong"})
        with tempfile.TemporaryDirectory() as d:
            ca=Path(d)/"ca";ca.write_bytes(b"synthetic")
            cmd=m.parse_command(PLAN)
            a=m.manifest(cmd,SHA,ca,history,{"ok":True},files,names[1:],None)
            self.assertNotEqual(a,m.manifest(cmd,SHA,ca,history,{"ok":False},files,names[1:],None))
            self.assertNotEqual(a,m.manifest(cmd,SHA,ca,history,{"ok":True},files,names[1:],"different"))

    def test_selective_workspace_rejects_extra_history_and_pending(self):
        name="20261204100919_rfqh6_assisted_delivery.sql"
        history={"20261202124930":"historic"}
        for extra in (False,True):
            with tempfile.TemporaryDirectory() as d:
                w=Path(d);md=w/"supabase"/"migrations"
                def mock_run(args,env,**kwargs):
                    if args[1:3]==["migration","fetch"] and "--help" not in args:
                        md.mkdir(parents=True)
                        (md/"20261202124930_historic.sql").write_text("old")
                        if extra:(md/"20261202124931_wrong.sql").write_text("extra")
                    if "--dry-run" in args:return name,""
                    return "--db-url --dry-run --include-all",""
                with patch.object(m,"run",side_effect=mock_run),patch.object(m,"ledger",return_value=history):
                    if extra:
                        with self.assertRaises(RuntimeError):m.selective_workspace("synthetic",{},history,{name:b"exact"},[name],w)
                    else:
                        m.selective_workspace("synthetic",{},history,{name:b"exact"},[name],w)
                        self.assertEqual((md/name).read_bytes(),b"exact")

    def test_catalog_partial_and_closed(self):
        v=m.VERSIONS;history={v[0]:"first"}
        base=dict(target_ok=True,c3_schema=False,d4_schema=False,constraint=True,trigger=True,
                  marker="79ea4b5458f86a0516881035d8f5cda8",webhook="f29b7781dd76f04d9aee0bfd64fbdfae",
                  queued=0,unsafe_legacy=0,marker_guard=False,webhook_guard=False)
        with patch.object(m,"read_json",return_value=base):
            self.assertEqual(m.state({},{}),base)
            with self.assertRaises(RuntimeError):m.state({},history)
        with patch.object(m,"read_json",return_value={**base,"queued":1}):
            with self.assertRaises(RuntimeError):m.state({},{})

@unittest.skipUnless(os.environ.get("OPS1_LOCAL_TEST")=="1","Disposable CLI test only")
class LocalCLI(unittest.TestCase):
    def test_selective_real_ledger(self):
        # Hardcoded disposable localhost target, no hosted connection or secret.
        local="postgresql://postgres:local_test_only@127.0.0.1:5432/postgres?sslmode=disable"
        cli={k:os.environ[k] for k in m.BASE_ENV if k in os.environ}
        cli["SUPABASE_TELEMETRY_DISABLED"]="1"
        env={**cli,"PGHOST":"127.0.0.1","PGPORT":"5432","PGUSER":"postgres",
             "PGPASSWORD":"local_test_only","PGDATABASE":"postgres","PGSSLMODE":"disable"}
        ver,_=m.run(["supabase","--version"],cli,label="Local CLI version")
        self.assertEqual(ver.strip(),m.CLI_VERSION)
        self.assertEqual(m.query(env,"select (to_regnamespace('supabase_migrations') is null)::text;"),"true")
        with tempfile.TemporaryDirectory(prefix="ops1-local-fixture-") as d:
            root=Path(d);src=root/"source";src.mkdir();work=root/"workspace";work.mkdir()
            m.run(["supabase","init"],cli,cwd=src,label="Local init")
            m.run(["supabase","migration","new","ops1_base"],cli,cwd=src,label="Local baseline migration")
            md=src/"supabase"/"migrations"
            base=next(md.glob("*_ops1_base.sql"))
            base.write_text("create table public.ops1_fixture(id integer primary key);")
            m.run(["supabase","db","push","--db-url",local,"--yes"],cli,cwd=src,label="Local baseline push")
            old=m.ledger(env)
            self.assertEqual(old,{base.name[:14]:"ops1_base"})
            # Generate a distinct version through the pinned CLI.
            import time
            time.sleep(1.1)
            m.run(["supabase","migration","new","ops1_pending"],cli,cwd=src,label="Local candidate migration")
            pending=next(md.glob("*_ops1_pending.sql"))
            pending.write_text("alter table public.ops1_fixture add column verified boolean not null default false;")
            self.assertNotEqual(base.name[:14],pending.name[:14])
            files={pending.name:pending.read_bytes()}
            planned=m.selective_workspace(local,env,old,files,[pending.name],work)
            self.assertEqual(m.ledger(env),old)
            self.assertEqual(m.query(env,"select count(*) from information_schema.columns where table_name='ops1_fixture' and column_name='verified';"),"0")
            m.run(["supabase","db","push","--db-url",local,"--include-all","--yes"],planned,cwd=work,label="Local exact apply")
            self.assertEqual(m.ledger(env),{**old,pending.name[:14]:"ops1_pending"})
            self.assertEqual(m.query(env,"select count(*) from information_schema.columns where table_name='ops1_fixture' and column_name='verified';"),"1")
            # No history repair or replay: a second plan has nothing pending.
            second=root/"second";second.mkdir()
            final=m.ledger(env)
            m.selective_workspace(local,env,final,files,[],second)
            self.assertEqual(m.ledger(env),final)
            # Reproduce staging's independent later migration without editing
            # history: create two CLI-generated versions, apply the later
            # first, then PLAN/APPLY the exact older missing file.
            time.sleep(1.1)
            m.run(["supabase","migration","new","ops1_older_missing"],cli,cwd=src,label="Local older version")
            older=next(md.glob("*_ops1_older_missing.sql"))
            older.write_text("alter table public.ops1_fixture add column older_verified boolean not null default false;")
            older_name=older.name
            older_bytes=older.read_bytes()
            older.unlink()
            time.sleep(1.1)
            m.run(["supabase","migration","new","ops1_independent_later"],cli,cwd=src,label="Local later version")
            later=next(md.glob("*_ops1_independent_later.sql"))
            later.write_text("alter table public.ops1_fixture add column later_verified boolean not null default false;")
            self.assertLess(older_name[:14],later.name[:14])
            m.run(["supabase","db","push","--db-url",local,"--yes"],cli,cwd=src,label="Local later apply")
            newer_history=m.ledger(env)
            self.assertEqual(newer_history,{**final,later.name[:14]:"ops1_independent_later"})
            third=root/"third";third.mkdir()
            out_of_order=m.selective_workspace(local,env,newer_history,{older_name:older_bytes},[older_name],third)
            self.assertEqual(m.ledger(env),newer_history)
            self.assertEqual(m.query(env,"select count(*) from information_schema.columns where table_name='ops1_fixture' and column_name='older_verified';"),"0")
            m.run(["supabase","db","push","--db-url",local,"--include-all","--yes"],out_of_order,cwd=third,label="Local exact older apply")
            self.assertEqual(m.ledger(env),{**newer_history,older_name[:14]:"ops1_older_missing"})
            self.assertEqual(m.query(env,"select count(*) from information_schema.columns where table_name='ops1_fixture' and column_name in ('older_verified','later_verified');"),"2")
            print("SSS_OPS1 LOCAL CLI PASS: real ledger, exact pending file, dry-run unchanged, apply once, independent later history preserved")

if __name__=="__main__":unittest.main()

