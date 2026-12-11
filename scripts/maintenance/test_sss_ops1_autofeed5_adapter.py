import copy
import hashlib
import json
import os
from pathlib import Path
import tempfile
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

import sss_ops1_runner as ops
import sss_ops1_autofeed5_adapter as a

ROOT=Path(__file__).resolve().parents[2]


def cmd(batch,target="staging"):
    return {"batch":batch,"target":target,"sha":a.REGISTRY[batch]["accepted_sha"],"mode":"apply"}


def catalog(*,recovered=False,installed=False,production=False):
    present=recovered or production
    r={n:None for n in (a.POLICY,a.STAGE,a.PUBLIC)}
    if present:
        for name,h,d,s in ((a.POLICY,"8e854eceb6a6b340a9d0d17b678e5884",True,False),
            (a.STAGE,a.INSTALLED_HASH if installed else a.LEGACY_HASH,True,True),
            (a.PUBLIC,"8ea1e7f6a60c928efc5a24fe971950b6",False,True)):
            r[name]=dict(hash=h,acl=a.ACL_SERVICE if s else a.ACL_PRIV,owner="postgres",
                         definer=d,fixed_path=True,anon=False,authenticated=False,service=s)
    return dict(target_ok=True,schema_safe=True,dependencies=4,
      relations={n:dict(cols=t[0],constraints=t[1],acl=t[2],safe=True) for n,t in a.TABLES.items()},
      policy_present=present,policy=dict(safe=True,rows=1,active=production,inert=not production,
        digest="fixture",crawl_cap=5000 if production else 1000) if present else None,
      routine_count=18 if production else (3 if present else 0),routines=r,
      claim_hash="6302ab87d273e2d5d16c21d18cff0753" if production else None,
      source=dict(ready=True,digest="fixture") if production else None,
      queue=[0] if production else [0,0,0])


class Contract(unittest.TestCase):
    def test_registered_commands_and_recovery_only(self):
        r=a.REGISTRY[a.RECOVERY]["accepted_sha"];p=a.REGISTRY[a.PHASE1]["accepted_sha"]
        self.assertEqual(ops.parse_command("SSS_OPS1_PLAN staging "+a.RECOVERY+" "+r)["batch"],a.RECOVERY)
        self.assertEqual(ops.parse_command("SSS_OPS1_PLAN production "+a.PHASE1+" "+p+" 123")["staging_run"],123)
        for bad in ["SSS_OPS1_PLAN production "+a.RECOVERY+" "+r+" 123",
          "SSS_OPS1_PLAN production "+a.PHASE1+" "+p,
          "SSS_OPS1_PLAN staging "+a.PHASE1+" "+"a"*40,
          "SSS_OPS1_PLAN staging "+a.PHASE1+" "+p+" OWNER_ACCEPT 123"]:
            with self.assertRaises(RuntimeError):ops.parse_command(bad)

    def test_owner_event_closed_recovery_and_open_feed(self):
        env=dict(GITHUB_EVENT_NAME="issue_comment",GITHUB_REF="refs/heads/main",GITHUB_REF_PROTECTED="true",
            GITHUB_REPOSITORY=ops.REPO,GITHUB_ACTOR=ops.OWNER,GITHUB_ACTOR_ID=str(ops.OWNER_ID),
            GITHUB_TRIGGERING_ACTOR=ops.OWNER,GITHUB_RUN_ATTEMPT="1")
        owner=dict(login=ops.OWNER,id=ops.OWNER_ID);now=datetime.now(timezone.utc)
        for batch,st in ((a.RECOVERY,"closed"),(a.PHASE1,"open")):
            b=a.REGISTRY[batch]
            event=dict(action="created",repository=dict(full_name=ops.REPO,owner=owner),sender=owner,
               issue=dict(number=b["pr"],state=st,pull_request={"url":"fixture"}),
               comment=dict(body="SSS_OPS1_PLAN staging "+batch+" "+b["accepted_sha"],id=3,user=owner,
                  author_association="OWNER",created_at=now.isoformat(),updated_at=now.isoformat()))
            self.assertEqual(ops.owner_event(env,event,now)[0]["batch"],batch)
            with self.assertRaises(RuntimeError):ops.owner_event(env,{**event,"issue":{**event["issue"],"state":"open" if st=="closed" else "closed"}},now)
            with self.assertRaises(RuntimeError):ops.owner_event({**env,"GITHUB_RUN_ATTEMPT":"2"},event,now)

    def test_exact_review_provenance(self):
        b=a.REGISTRY[a.PHASE1]
        review=dict(commit_sha=b["accepted_sha"],status="completed",has_any_findings=False,has_unresolved_findings=False)
        comment=dict(id=b["review_comment"],issue_url=f"https://api.github.com/repos/{a.REPO}/issues/{b['pr']}",
           user=dict(login=a.REVIEW_BOT,id=a.REVIEW_BOT_ID),
           body="<!-- codex-review-state:v1 "+json.dumps(dict(code_review=review))+" -->")
        threads={"data":{"repository":{"pullRequest":{"reviewThreads":{"pageInfo":{"hasNextPage":False},"nodes":[]}}}}}
        reviews=[]
        def api(path,*args):
            if "/issues/comments/" in path:return comment
            if "/reviews?" in path:return reviews
            if path=="graphql":return threads
            raise AssertionError(path)
        a.verify_review(a.PHASE1,api)
        for field,value in (("commit_sha","0"*40),("status","running"),("has_unresolved_findings",True),("has_any_findings",True)):
            old=comment["body"]
            comment["body"]="<!-- codex-review-state:v1 "+json.dumps(dict(code_review={**review,field:value}))+" -->"
            with self.assertRaises(RuntimeError):a.verify_review(a.PHASE1,api)
            comment["body"]=old
        comment["user"]["id"]=1
        with self.assertRaises(RuntimeError):a.verify_review(a.PHASE1,api)
        comment["user"]["id"]=a.REVIEW_BOT_ID
        reviews.append(dict(state="CHANGES_REQUESTED",user={"login":"reviewer"}))
        with self.assertRaises(RuntimeError):a.verify_review(a.PHASE1,api)
        reviews.clear()
        threads["data"]["repository"]["pullRequest"]["reviewThreads"]["nodes"]=[{"isResolved":False}]
        with self.assertRaises(RuntimeError):a.verify_review(a.PHASE1,api)

    def test_environment_fence(self):
        e=dict(name="sss-production-maintenance",deployment_branch_policy=dict(custom_branch_policies=True,protected_branches=False))
        p=dict(total_count=1,branch_policies=[dict(name="main",type="branch")])
        def api(path):return p if "deployment-branch-policies" in path else e
        a.validate_environment(api)
        p["branch_policies"][0]["name"]="*"
        with self.assertRaises(RuntimeError):a.validate_environment(api)

    def test_phase_and_catalog_fail_closed(self):
        r={a.RECOVERY_VERSION:a.RECOVERY_NAME}
        p={**r,a.PHASE1_VERSION:a.PHASE1_NAME}
        rec=cmd(a.RECOVERY);feed=cmd(a.PHASE1)
        before=a.validate_catalog(rec,{},catalog())
        recovered=a.validate_catalog(rec,r,catalog(recovered=True))
        a.preserve(before,recovered,rec)
        f0=a.validate_catalog(feed,r,catalog(recovered=True))
        f1=a.validate_catalog(feed,p,catalog(recovered=True,installed=True))
        a.preserve(f0,f1,feed)
        for mut in ({"dependencies":3},{"queue":[1,0,0]},{"schema_safe":False},{"routine_count":4}):
            with self.assertRaises(RuntimeError):a.validate_catalog(feed,r,{**catalog(recovered=True),**mut})
        bad=catalog(recovered=True);bad["routines"][a.STAGE]["authenticated"]=True
        with self.assertRaises(RuntimeError):a.validate_catalog(feed,r,bad)
        bad=catalog(recovered=True);bad["policy"]["active"]=True
        with self.assertRaises(RuntimeError):a.validate_catalog(feed,r,bad)
        with self.assertRaises(RuntimeError):a.validate_catalog(feed,{},catalog())
        with self.assertRaises(RuntimeError):a.phase(r,cmd(a.PHASE1,"production"))
        with self.assertRaises(RuntimeError):a.phase({a.RECOVERY_VERSION:"other"},feed)

    def test_production_exact_transition_and_policy_preservation(self):
        c=cmd(a.PHASE1,"production");h={a.PHASE1_VERSION:a.PHASE1_NAME}
        before=a.validate_catalog(c,{},catalog(production=True))
        after=a.validate_catalog(c,h,catalog(production=True,installed=True))
        a.preserve(before,after,c)
        changed=copy.deepcopy(after);changed["catalog"]["source"]["digest"]="changed"
        with self.assertRaises(RuntimeError):a.preserve(before,changed,c)
        bad=catalog(production=True);bad["queue"]=[1]
        with self.assertRaises(RuntimeError):a.validate_catalog(c,{},bad)
        bad=catalog(production=True);bad["routines"][a.STAGE]["hash"]="a74b05c47d8333b212e3fe9fc3fa5b8f"
        with self.assertRaises(RuntimeError):a.validate_catalog(c,{},bad)

    def test_pending_and_no_replay(self):
        r={a.RECOVERY_VERSION:a.RECOVERY_NAME};p={**r,a.PHASE1_VERSION:a.PHASE1_NAME}
        a.expected_pending(cmd(a.RECOVERY),{},[a.RECOVERY_FILE])
        a.expected_pending(cmd(a.PHASE1),r,[a.PHASE1_FILE])
        a.expected_pending(cmd(a.PHASE1),p,[])
        verified=a.validate_catalog(cmd(a.PHASE1),p,catalog(recovered=True,installed=True))
        a.preserve(verified,verified,cmd(a.PHASE1))
        for c,h,files in ((cmd(a.RECOVERY),r,[a.RECOVERY_FILE]),(cmd(a.PHASE1),r,[]),
          (cmd(a.PHASE1,"production"),{a.PHASE1_VERSION:a.PHASE1_NAME},[])):
            with self.assertRaises(RuntimeError):a.expected_pending(c,h,files)
        with self.assertRaises(RuntimeError):a.rehearsal_sql(b"BEGIN; DROP TABLE x; COMMIT;",a.RECOVERY)

    def test_phase2_exact_history_catalog_and_no_replay(self):
        r={a.RECOVERY_VERSION:a.RECOVERY_NAME}
        p={**r,a.PHASE1_VERSION:a.PHASE1_NAME}
        p2={**p,a.PHASE2_VERSION:a.PHASE2_NAME}
        c=cmd(a.PHASE2)
        baseline=catalog(recovered=True,installed=True)
        before=a.validate_catalog(c,p,baseline)
        new=copy.deepcopy(baseline)
        new["routines"][a.STAGE]["hash"]=a.PHASE2_INSTALLED_HASH
        after=a.validate_catalog(c,p2,new)
        a.preserve(before,after,c)
        a.preserve(after,after,c)
        a.expected_pending(c,p,[a.PHASE2_FILE])
        a.expected_pending(c,p2,[])
        self.assertEqual(a.versions_for(a.PHASE2),(a.PHASE2_VERSION,))
        with self.assertRaises(RuntimeError):a.phase(r,c)
        with self.assertRaises(RuntimeError):a.phase({**p,a.PHASE2_VERSION:"wrong"},c)
        with self.assertRaises(RuntimeError):a.validate_catalog(c,p2,baseline)
        with self.assertRaises(RuntimeError):a.validate_catalog(c,p,new)
        with self.assertRaises(RuntimeError):a.expected_pending(c,p2,[a.PHASE2_FILE])
        changed=copy.deepcopy(after);changed["catalog"]["policy"]["digest"]="changed"
        with self.assertRaises(RuntimeError):a.preserve(before,changed,c)
        prod=cmd(a.PHASE2,"production")
        ph={a.PHASE1_VERSION:a.PHASE1_NAME}
        self.assertIn(a.PHASE1_AUDIT,a.catalog_sql(prod,ph))
        self.assertIn("zpm.it",a.catalog_sql(prod,ph))
        with self.assertRaises(RuntimeError):a.phase(p,prod)
        with self.assertRaises(RuntimeError):a.expected_pending(prod,{**ph,a.PHASE2_VERSION:a.PHASE2_NAME},[])
        sha=a.REGISTRY[a.PHASE2]["accepted_sha"]
        self.assertEqual(ops.parse_command("SSS_OPS1_PLAN staging "+a.PHASE2+" "+sha)["batch"],a.PHASE2)
        self.assertEqual(ops.parse_command("SSS_OPS1_PLAN production "+a.PHASE2+" "+sha+" 123")["staging_run"],123)
        with self.assertRaises(RuntimeError):ops.parse_command("SSS_OPS1_PLAN staging "+a.PHASE2+" "+"0"*40)

    def test_phase2_unique_trusted_review_exact_head(self):
        b=a.REGISTRY[a.PHASE2]
        review=dict(commit_sha=b["accepted_sha"],status="completed",has_any_findings=False,has_unresolved_findings=False)
        comment=dict(id=999,issue_url=f"https://api.github.com/repos/{a.REPO}/issues/{b['pr']}",
            user=dict(login=a.REVIEW_BOT,id=a.REVIEW_BOT_ID),
            body="<!-- codex-review-state:v1 "+json.dumps(dict(code_review=review))+" -->")
        comments=[comment]
        def api(path,*args):
            if "/comments?" in path:return comments
            if "/issues/comments/" in path:return comment
            if "/reviews?" in path:return []
            if path=="graphql":return {"data":{"repository":{"pullRequest":{"reviewThreads":{"pageInfo":{"hasNextPage":False},"nodes":[]}}}}}
            raise AssertionError(path)
        a.verify_review(a.PHASE2,api)
        for replacement in ([],[comment,comment],[{**comment,"user":{"login":a.REVIEW_BOT,"id":1}}],
                            [{**comment,"body":comment["body"].replace(b["accepted_sha"],"a"*40)}]):
            comments[:]=replacement
            with self.assertRaises(RuntimeError):a.verify_review(a.PHASE2,api)

    def test_official_recovery_bytes(self):
        data=(ROOT/a.RECOVERY_PATH).read_bytes()
        self.assertEqual(hashlib.sha256(data).hexdigest(),a.RECOVERY_DIGEST)
        self.assertEqual(data,(ROOT/a.RECOVERY_SOURCE).read_bytes())
        self.assertIn("AUTOFEED5_STAGING_BASELINE_DEFINITIONS_PASS",a.rehearsal_sql(data,a.RECOVERY))


@unittest.skipUnless(os.environ.get("OPS1_AUTOFEED5_LOCAL_TEST")=="1","Disposable PostgreSQL only")
class LocalCLI(unittest.TestCase):
    def test_real_recovery_phase1_and_receipt_refresh(self):
        # No hosted URI, secrets, environment or network crawler.
        url="postgresql://postgres:local_test_only@127.0.0.1:5432/postgres?sslmode=disable"
        cli={k:os.environ[k] for k in ops.BASE_ENV if k in os.environ}
        cli["SUPABASE_TELEMETRY_DISABLED"]="1"
        env={**cli,"PGHOST":"127.0.0.1","PGPORT":"5432","PGUSER":"postgres",
             "PGPASSWORD":"local_test_only","PGDATABASE":"postgres","PGSSLMODE":"disable"}
        phase=Path(os.environ["AUTOFEED5_PHASE1_FILE"]).read_bytes()
        self.assertEqual(hashlib.sha256(phase).hexdigest(),a.PHASE1_DIGEST)
        recovery=(ROOT/a.RECOVERY_PATH).read_bytes()
        fixture=ROOT/"scripts/maintenance/tests/net_it_autofeed5_staging_fixture.sql"
        acceptance=ROOT/"scripts/maintenance/tests/net_it_autofeed5_staging_acceptance.sql"
        ver,_=ops.run(["supabase","--version"],cli,label="Local CLI version")
        self.assertEqual(ver.strip(),ops.CLI_VERSION)
        self.assertEqual(ops.query(env,"select (to_regnamespace('supabase_migrations') is null)::text;"),"true")
        with tempfile.TemporaryDirectory(prefix="ops1-autofeed5-local-") as d:
            root=Path(d);src=root/"source";src.mkdir()
            ops.run(["supabase","init"],cli,cwd=src,label="Local init")
            ops.run(["supabase","migration","new","autofeed5_fixture"],cli,cwd=src,label="Local baseline migration")
            base=next((src/"supabase"/"migrations").glob("*_autofeed5_fixture.sql"))
            base.write_bytes(fixture.read_bytes())
            ops.run(["supabase","db","push","--db-url",url,"--yes"],cli,cwd=src,label="Local fixture apply")
            history=ops.ledger(env)
            initial=dict(history)
            for batch,data,flag in ((a.RECOVERY,recovery,"false"),(a.PHASE1,phase,"true")):
                c=cmd(batch);name=a.filename(batch);files={name:data}
                before=ops.batch_state(env,history,c)
                pending=ops.pending_files(files,history)
                a.expected_pending(c,history,pending)
                work=root/batch;work.mkdir()
                planned=ops.selective_workspace(url,env,history,files,pending,work)
                self.assertEqual(ops.ledger(env),history)
                a.rehearse(env,history,files,pending,before,c,ops.query,ops.read_json,ops.ledger)
                self.assertEqual(ops.batch_state(env,history,c),before)
                ops.run(["supabase","db","push","--db-url",url,"--include-all","--yes"],planned,cwd=work,label="Local exact AUTOFEED5 apply")
                expected={**history,name[:14]:name[15:-4]}
                history=ops.ledger(env)
                self.assertEqual(history,expected)
                after=ops.batch_state(env,history,c)
                a.preserve(before,after,c)
                ops.run(["psql","-X","-v","ON_ERROR_STOP=1","-v","phase1="+flag,"-f",str(acceptance)],env,label="Local synthetic RPC and rollback")
                self.assertEqual(ops.batch_state(env,history,c),after)
            self.assertEqual(history,{**initial,a.RECOVERY_VERSION:a.RECOVERY_NAME,a.PHASE1_VERSION:a.PHASE1_NAME})
            c=cmd(a.PHASE1);files={a.PHASE1_FILE:phase};before=ops.batch_state(env,history,c)
            second=root/"receipt-refresh";second.mkdir()
            pending=ops.pending_files(files,history)
            a.expected_pending(c,history,pending)
            ops.selective_workspace(url,env,history,files,pending,second)
            a.rehearse(env,history,files,pending,before,c,ops.query,ops.read_json,ops.ledger)
            self.assertEqual(ops.ledger(env),history)
            a.preserve(before,ops.batch_state(env,history,c),c)
            print("AUTOFEED5_OPS1_LOCAL_PASS exact CLI recovery+phase1, rollback, actual ledger, no replay")


if __name__=="__main__":unittest.main()
