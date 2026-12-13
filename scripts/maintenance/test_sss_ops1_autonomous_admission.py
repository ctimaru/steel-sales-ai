"""Offline admission, same-run receipt and wiring contract; no hosted calls."""
import copy
from datetime import datetime,timezone,timedelta
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import sss_ops1_autonomous_admission as a
import sss_ops1_b2c1_adapter as b
import sss_ops1_super_ai1_tci_e1_adapter as e1
import sss_ops1_super_ai1_tci_e2_adapter as e2
import sss_ops1_super_ai1_tci_e2c_adapter as e2c
import sss_ops1_runner as r

ROOT=Path(__file__).resolve().parents[2]
NOW=datetime(2026,12,13,13,0,tzinfo=timezone.utc)
MAIN="a"*40; BEFORE="b"*40; HEAD="c"*40; BLOB="d"*40; WFBLOB="e"*40
RID=101; PLAN=102; APPLY=103; PR=900; WF=901; CI=902; P0=903
OWNER=dict(login=a.OWNER,id=a.OWNER_ID)
REPO=dict(full_name=a.REPO,default_branch="main",owner=OWNER)
def stamp(dt=NOW):return dt.isoformat()
def job(id,name,run,head,status,conclusion):
    return dict(id=id,name=name,run_id=run,head_sha=head,run_attempt=1,status=status,conclusion=conclusion)

class Fixture:
    def __init__(self, batch=b.BATCH):
        self.adapter,self.permit,self.branch=a.scope(batch)
        self.env=dict(GITHUB_EVENT_NAME="push",GITHUB_REPOSITORY=a.REPO,GITHUB_REF="refs/heads/main",
            GITHUB_REF_PROTECTED="true",GITHUB_ACTOR=a.OWNER,GITHUB_ACTOR_ID=str(a.OWNER_ID),
            GITHUB_TRIGGERING_ACTOR=a.OWNER,GITHUB_RUN_ATTEMPT="1",GITHUB_SHA=MAIN,
            GITHUB_WORKFLOW_SHA=MAIN,GITHUB_RUN_ID=str(RID),GITHUB_JOB="plan",
            GITHUB_WORKFLOW_REF=f"{a.REPO}/{a.WORKFLOW}@refs/heads/main")
        self.event=dict(repository=REPO,sender=OWNER,ref="refs/heads/main",after=MAIN,before=BEFORE,
                        forced=False,deleted=False,created=False)
        self.data=json.dumps(a.exact_permit(stamp(NOW+timedelta(days=2)),batch)).encode()
        self.pr=dict(number=PR,state="closed",draft=False,merged=True,merge_commit_sha=MAIN,
            merged_at=stamp(NOW-timedelta(minutes=2)),merged_by=OWNER,user=OWNER,changed_files=1,
            head=dict(sha=HEAD,ref=self.branch,repo=dict(full_name=a.REPO)),
            base=dict(ref="main",repo=dict(full_name=a.REPO)))
        self.run=dict(id=RID,event="push",head_branch="main",head_sha=MAIN,run_attempt=1,
            path=a.WORKFLOW,name=a.WORKFLOW_NAME,workflow_id=WF,status="in_progress",
            actor=OWNER,triggering_actor=OWNER,repository=REPO,head_repository=REPO,created_at=stamp())
        self.jobs=[job(PLAN,"plan",RID,MAIN,"in_progress",None),job(APPLY,"apply",RID,MAIN,"queued",None)]
        self.gates=[dict(id=id,event="pull_request",head_branch=self.branch,head_sha=HEAD,
            run_attempt=1,path=g[2],name=g[1],workflow_id=g[0],status="completed",conclusion="success",
            repository=REPO,head_repository=REPO,created_at=stamp(NOW-timedelta(minutes=5)))
            for id,g in ((P0,b.GATES[0]),(CI,[WF,a.WORKFLOW_NAME,a.WORKFLOW,None]))]
        self.files=[dict(filename=self.permit,status="added",sha=BLOB)]
        self.main=dict(protected=True,commit=dict(sha=MAIN))
        self.parents=[dict(sha=BEFORE),dict(sha=HEAD)]
        self.assoc=[dict(number=PR,merge_commit_sha=MAIN)]
        self.artifacts=[dict(name=a.ARTIFACT,expired=False,size_in_bytes=512,workflow_run=dict(id=RID,head_sha=MAIN))]
    def api(self,path):
        suffix=path.removeprefix("repos/"+a.REPO+"/")
        if suffix=="branches/main":return self.main
        if suffix==f"actions/runs/{RID}":return self.run
        if suffix==f"commits/{MAIN}/pulls?per_page=100":return self.assoc
        if suffix==f"pulls/{PR}":return self.pr
        if suffix==f"git/commits/{MAIN}":return dict(sha=MAIN,parents=self.parents)
        if suffix==f"pulls/{PR}/files?per_page=100":return self.files
        if suffix==f"actions/runs?head_sha={HEAD}&per_page=100":return dict(total_count=len(self.gates),workflow_runs=self.gates)
        if suffix==f"contents/{a.WORKFLOW}?ref={MAIN}":return dict(sha=WFBLOB)
        if suffix==f"actions/runs/{CI}/jobs?per_page=100":return dict(total_count=1,jobs=[job(999,"offline",CI,HEAD,"completed","success")])
        if suffix==f"actions/runs/{RID}/jobs?per_page=100":return dict(total_count=len(self.jobs),jobs=self.jobs)
        if suffix==f"actions/runs/{RID}/artifacts?per_page=100":return dict(total_count=len(self.artifacts),artifacts=self.artifacts)
        raise AssertionError(suffix)
    def pinned(self,path,sha,blob):
        if path==self.permit:
            assert sha in (MAIN,HEAD) and blob==BLOB
            return self.data
        return b"pinned"
    def command(self):
        return a.command(self.env,self.event,self.api,self.pinned,r.verify_runs,NOW)
    def apply(self):
        self.env["GITHUB_JOB"]="apply";self.jobs[0].update(status="completed",conclusion="success")
        self.jobs[1].update(status="in_progress",conclusion=None)
        return self.command()
    def receipt(self,cmd):
        return dict(schema=1,run_id=RID,tooling=MAIN,mode="plan",target="staging",batch=self.adapter.BATCH,
            sha=self.adapter.SOURCE_SHA,result="planned",pending=[self.adapter.VERSION],versions=[],history_count=501,
            manifest="f"*64,created_at=stamp(),**a.receipt_fields(cmd))

class Admission(unittest.TestCase):
    def test_exact_plan_apply_and_manual_unchanged(self):
        x=Fixture();plan=x.command();apply=x.apply()
        self.assertEqual(plan["mode"],"plan");self.assertEqual(apply["mode"],"apply")
        self.assertEqual(apply["plan_run"],RID);self.assertEqual(plan["plan_job_id"],PLAN)
        self.assertEqual(plan["permit_digest"],apply["permit_digest"])
        b.authorize(plan);b.authorize(apply)
        b.authorize(dict(batch=b.BATCH,sha=b.SOURCE_SHA,target="staging",mode="plan",_authorization=b.DISPATCH_AUTH))
        for bad in (dict(target="production"),dict(batch="other"),dict(permit_digest="bad"),dict(admission_pr=None)):
            with self.assertRaises(RuntimeError):b.authorize({**apply,**bad})
    def test_event_fail_closed(self):
        for key,value in (("GITHUB_ACTOR","bot"),("GITHUB_ACTOR_ID","0"),("GITHUB_TRIGGERING_ACTOR","other"),
            ("GITHUB_RUN_ATTEMPT","2"),("GITHUB_REF_PROTECTED","false"),("GITHUB_EVENT_NAME","workflow_dispatch"),
            ("GITHUB_WORKFLOW_SHA",HEAD),("GITHUB_JOB","maintenance"),("GITHUB_REF","refs/heads/other")):
            x=Fixture();x.env[key]=value
            with self.subTest(key=key),self.assertRaises(RuntimeError):x.command()
        for key,value in (("forced",True),("deleted",True),("created",True),("after",HEAD),("sender",{})):
            x=Fixture();x.event[key]=value
            with self.subTest(key=key),self.assertRaises(RuntimeError):x.command()
    def test_pr_merge_and_main_fail_closed(self):
        for key,value in (("merged",False),("draft",True),("state","open"),("merged_by",{}),
            ("user",{}),("merge_commit_sha",HEAD),("changed_files",2),("merged_at",stamp(NOW+timedelta(seconds=1)))):
            x=Fixture();x.pr[key]=value
            with self.subTest(key=key),self.assertRaises(RuntimeError):x.command()
        for mutate in (lambda x:x.main["commit"].update(sha=HEAD),
            lambda x:x.main.update(protected=False),lambda x:x.parents.reverse(),lambda x:x.assoc.clear(),
            lambda x:x.files[0].update(status="modified"),lambda x:x.files.append(dict(filename="other")),
            lambda x:x.pr["head"].update(ref="untrusted")):
            x=Fixture();mutate(x)
            with self.assertRaises(RuntimeError):x.command()
    def test_permit_and_ci_fail_closed(self):
        for change in (dict(target="production"),dict(max_apply=2),dict(extra_budget_eur=1),
            dict(operations=["apply"]),dict(migration_sha256="0"*64),dict(expires_at=stamp(NOW)),
            dict(expires_at=stamp(NOW+timedelta(days=8))),dict(schema=True),dict(extra_budget_eur=False)):
            x=Fixture();x.data=json.dumps({**json.loads(x.data),**change}).encode()
            with self.subTest(change=change),self.assertRaises(RuntimeError):x.command()
        x=Fixture();x.data=b'{"schema":1,"schema":1}'
        with self.assertRaises(RuntimeError):x.command()
        for i in (0,1):
            x=Fixture();x.gates[i]["conclusion"]="failure"
            with self.assertRaises(RuntimeError):x.command()
        x=Fixture();x.run["run_attempt"]=2
        with self.assertRaises(RuntimeError):x.command()
    def test_apply_requires_successful_plan_job(self):
        x=Fixture();x.env["GITHUB_JOB"]="apply"
        with self.assertRaises(RuntimeError):x.command()
        x.jobs[0].update(status="completed",conclusion="failure")
        with self.assertRaises(RuntimeError):x.command()
        x=Fixture();x.apply();x.jobs.append(copy.copy(x.jobs[0]))
        with self.assertRaises(RuntimeError):x.command()
    def test_receipt_digest_and_same_run_binding(self):
        x=Fixture();cmd=x.apply();p=x.receipt(cmd)
        def verify(v,d=None):
            data=json.dumps(v).encode()
            return a.verify_plan(data,d or hashlib.sha256(data).hexdigest(),cmd,MAIN,RID,NOW)
        self.assertEqual(verify(p),p)
        for change in (dict(run_id=RID+1),dict(plan_job_id=APPLY),dict(admission_pr=PR+1),
            dict(permit_digest="0"*64),dict(target="production"),dict(mode="apply"),dict(result="verified"),
            dict(tooling=HEAD),dict(versions=[b.VERSION]),dict(pending=[]),
            dict(created_at=stamp(NOW-timedelta(hours=3)))):
            with self.subTest(change=change),self.assertRaises(RuntimeError):verify({**p,**change})
        with self.assertRaises(RuntimeError):verify(p,"0"*64)
    def test_artifact_readback_and_no_db_credentials(self):
        x=Fixture();cmd=x.apply();p=x.receipt(cmd);data=json.dumps(p).encode()
        x.env.update(OPS1_AUTO_PLAN_DIGEST=hashlib.sha256(data).hexdigest(),OPS1_DB_URL="synthetic",GH_TOKEN="synthetic")
        def download(argv,env,**kwargs):
            self.assertNotIn("OPS1_DB_URL",env)
            self.assertIn(str(RID),argv)
            Path(argv[-1],"receipt.json").write_bytes(data)
        with tempfile.TemporaryDirectory() as t:
            self.assertEqual(a.load_plan(cmd,MAIN,Path(t),x.api,download,("PATH",),x.env,NOW),p)
        x.artifacts.append(copy.copy(x.artifacts[0]))
        with tempfile.TemporaryDirectory() as t,self.assertRaises(RuntimeError):
            a.load_plan(cmd,MAIN,Path(t),x.api,download,("PATH",),x.env,NOW)
    def test_manifest_binds_permit_and_plan_job(self):
        x=Fixture();plan=x.command();apply=x.apply()
        with tempfile.TemporaryDirectory() as t:
            ca=Path(t,"ca");ca.write_bytes(b"synthetic")
            def m(cmd):return r.manifest(cmd,MAIN,ca,{"version":"name"},{},{b.FILE:b"x"},[b.FILE],None)
            self.assertEqual(m(plan),m(apply))
            self.assertNotEqual(m(plan),m({**plan,"permit_digest":"0"*64}))
            self.assertNotEqual(m(plan),m({**plan,"plan_job_id":APPLY}))
    def test_tci_closed_scope_and_exact_pending(self):
        x=Fixture(e1.BATCH);plan=x.command();apply=x.apply()
        self.assertEqual(plan["batch"],e1.BATCH)
        self.assertEqual(plan["sha"],e1.SOURCE_SHA)
        self.assertEqual(apply["plan_run"],RID)
        self.assertEqual(plan["permit_digest"],apply["permit_digest"])
        self.assertEqual(apply["_authorization"],e1.AUTONOMOUS_AUTH)
        self.assertTrue(a.is_autonomous(apply))
        e1.authorize(plan);e1.authorize(apply)
        e1.verify_file((ROOT/e1.PATH).read_bytes())
        with patch.object(e1.tci,"installed",return_value=True):
            e1.expected_pending(apply,{},[e1.FILE])
            with self.assertRaises(RuntimeError):
                e1.expected_pending(apply,{e1.VERSION:e1.NAME},[e1.FILE])
        with tempfile.TemporaryDirectory() as t:
            ca=Path(t,"ca");ca.write_bytes(b"synthetic")
            def m(cmd):
                return r.manifest(cmd,MAIN,ca,{}, {},{e1.FILE:b"x"},[e1.FILE],None)
            self.assertEqual(m(plan),m(apply))
        for bad in (dict(_authorization=b.AUTONOMOUS_AUTH),dict(batch=b.BATCH),
                    dict(target="production"),dict(sha=b.SOURCE_SHA),
                    dict(plan_job_id=None),dict(admission_pr=None),dict(permit_digest="bad")):
            with self.subTest(bad=bad),self.assertRaises(RuntimeError):
                e1.authorize({**apply,**bad})
        e1.authorize(dict(batch=e1.BATCH,sha=e1.SOURCE_SHA,target="staging",
                          mode="plan",_authorization=e1.DISPATCH_AUTH))
    def test_permit_and_receipt_cross_batch_denied(self):
        x=Fixture(e1.BATCH);cmd=x.apply()
        y=Fixture()
        with self.assertRaises(RuntimeError):
            a.parse_permit(y.data,stamp(NOW-timedelta(minutes=2)),NOW,e1.BATCH)
        x.data=y.data
        with self.assertRaises(RuntimeError):x.command()
        x=Fixture(e1.BATCH);x.files[0]["filename"]=a.PERMIT
        with self.assertRaises(RuntimeError):x.command()
        x=Fixture(e1.BATCH);x.pr["head"]["ref"]=a.PERMIT_BRANCH
        with self.assertRaises(RuntimeError):x.command()
        with self.assertRaises(RuntimeError):a.exact_permit(stamp(),"stock-1656-production")
        x=Fixture(e1.BATCH);cmd=x.apply();p=x.receipt(cmd)
        def verify(v,command=cmd):
            data=json.dumps(v).encode()
            return a.verify_plan(data,hashlib.sha256(data).hexdigest(),command,MAIN,RID,NOW)
        self.assertEqual(verify(p),p)
        for change in (dict(batch=b.BATCH),dict(sha=b.SOURCE_SHA),dict(pending=[b.VERSION]),
                       dict(authorization=b.AUTONOMOUS_AUTH),dict(admission_pr=PR+1),
                       dict(plan_job_id=APPLY),dict(target="production")):
            with self.subTest(change=change),self.assertRaises(RuntimeError):verify({**p,**change})
        with self.assertRaises(RuntimeError):verify(p,{**cmd,"_authorization":b.AUTONOMOUS_AUTH})
        with self.assertRaises(RuntimeError):verify(p,{**cmd,"batch":b.BATCH})
    def test_workflow_and_legacy_boundary(self):
        w=(ROOT/a.WORKFLOW).read_text()
        self.assertIn("push:\n    branches: [main]",w)
        self.assertIn("needs: [preflight, plan]",w)
        self.assertIn("needs.plan.result == 'success'",w)
        self.assertIn("needs.plan.outputs.receipt_sha256",w)
        self.assertEqual(w.count("environment: staging"),2)
        self.assertEqual(w.count("sss-maintenance-staging"),1)
        self.assertNotIn("production",w)
        self.assertNotIn("workflow_dispatch:",w)
        self.assertNotIn("actions: write",w)
        self.assertEqual(set(a.SCOPES),{b.BATCH,e1.BATCH,e2.BATCH,e2c.BATCH})
        for adapter,permit,branch in a.SCOPES.values():
            self.assertEqual(w.count(permit),2)
            self.assertNotIn(adapter.AUTONOMOUS_AUTH,r.DISPATCH_SCOPES)

if __name__=="__main__":unittest.main()
