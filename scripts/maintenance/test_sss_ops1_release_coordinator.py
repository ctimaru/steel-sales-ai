"""Deterministic release queue negative and concurrency evidence contracts."""
import copy
from datetime import datetime,timezone,timedelta
import json
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit,parse_qs
import sss_ops1_release_coordinator as c
import sss_ops1_autonomous_admission as a

NOW=datetime(2026,12,13,13,0,tzinfo=timezone.utc)
MAIN="a"*40; HEAD="b"*40; MERGED="c"*40; BLOB="d"*40
OWNER=dict(login=a.OWNER,id=a.OWNER_ID)
REPO=dict(full_name=a.REPO)
BATCH=a.b.BATCH
E1=a.e1.BATCH

class Fixture:
    def __init__(self):
        self.main=MAIN;self.protected=True;self.active=[];self.drift=False
        self.prs={};self.gates={};self.changes={};self.permits={};self.prior={};self.jobs={}
        self.behind=False;self.calls=0
        self.add(BATCH,1)
    def add(self,batch,n):
        adapter,path,branch=a.SCOPES[batch]
        sha=("%040x"%n)
        p=dict(number=n,state="open",draft=False,merged=False,mergeable_state="clean",
             user=OWNER,head=dict(sha=sha,ref=branch,repo=REPO),
             base=dict(sha=MAIN,ref="main",repo=REPO),changed_files=1,created_at=NOW.isoformat())
        self.prs[branch]=[p]
        self.changes[n]=[dict(filename=path,status="added",sha=BLOB)]
        self.permits[path]=json.dumps(a.exact_permit((NOW+timedelta(days=2)).isoformat(),batch)).encode()
        self.gates[sha]=[dict(id=100+i,workflow_id=g[0],name=g[1],path=g[2],head_sha=sha,
            head_branch=branch,event="pull_request",repository=REPO,head_repository=REPO,
            status="completed",conclusion="success",run_attempt=1,created_at=NOW.isoformat())
            for i,g in enumerate([a.b.GATES[0],[c.WF_ID,a.WORKFLOW_NAME,a.WORKFLOW,None]])]
        return p
    def merge(self,batch):
        p=self.prs[a.SCOPES[batch][2]][0];p.update(state="closed",merged=True,merge_commit_sha=MERGED,merged_by=OWNER)
        self.prior[MERGED]=[dict(id=300,workflow_id=c.WF_ID,name=a.WORKFLOW_NAME,path=a.WORKFLOW,head_sha=MERGED,
            head_branch="main",event="push",repository=REPO,head_repository=REPO,status="completed",conclusion="success",
            run_attempt=1,actor=OWNER,triggering_actor=OWNER)]
        self.jobs[300]=[dict(id=301+i,name=n,run_id=300,head_sha=MERGED,run_attempt=1,status="completed",conclusion="success")
                       for i,n in enumerate(("preflight","plan","apply"))]
    def api(self,path):
        u=urlsplit(path);p=u.path.removeprefix("repos/"+a.REPO+"/");q=parse_qs(u.query)
        if p=="branches/main":
            self.calls+=1
            return dict(protected=self.protected,commit=dict(sha=HEAD if self.drift and self.calls>1 else self.main))
        if p=="contents/.github/workflows":
            return [dict(path=a.WORKFLOW,type="file"),dict(path=".github/workflows/sss-ops1-stock-staging.yml",type="file")]
        if p.startswith("actions/workflows/") and p.endswith("/runs"):
            path=".github/workflows/"+p.split("/")[2]
            values=[r for r in self.active if r.get("status")==q["status"][0] and r.get("path")==path]
            return dict(total_count=len(values),workflow_runs=values)
        if p=="actions/runs":
            if "status" in q:
                values=[r for r in self.active if r.get("status")==q["status"][0]]
            else:
                sha=q["head_sha"][0];values=self.gates.get(sha,self.prior.get(sha,[]))
            return dict(total_count=len(values),workflow_runs=values)
        if p=="pulls":
            branch=q["head"][0].split(":",1)[1]
            return self.prs.get(branch,[])
        if p.startswith("pulls/"):
            parts=p.split("/");n=int(parts[1])
            if len(parts)==3:return self.changes[n]
            return next(p for pp in self.prs.values() for p in pp if p["number"]==n)
        if p.startswith("compare/"):return dict(status="diverged" if self.behind else "ahead",behind_by=1 if self.behind else 0)
        if p.startswith("actions/runs/") and p.endswith("/jobs"):
            jobs=self.jobs[int(p.split("/")[2])];return dict(total_count=len(jobs),jobs=jobs)
        raise AssertionError(path)
    def pinned(self,path,sha,blob):
        return self.permits[path]
    def snapshot(self):return c.snapshot(self.api,self.pinned,NOW)

class Queue(unittest.TestCase):
    def test_exact_ready_is_advisory_only(self):
        x=Fixture();s=x.snapshot()
        self.assertEqual(s["next"]["batch"],BATCH)
        self.assertEqual(s["state"],"recommendation")
        self.assertFalse(s["release_authorized"]);self.assertFalse(s["mutation_allowed"])
        self.assertFalse(s["distributed_lock"])
    def test_fifo_between_exact_permits(self):
        x=Fixture();x.add(E1,2)
        self.assertEqual(x.snapshot()["next"]["pr"],1)
    def test_active_hold(self):
        for status in c.STATUSES:
            x=Fixture();x.active=[dict(id=4,status=status,event="push",head_branch="main",path=a.WORKFLOW,head_sha=MAIN)]
            s=x.snapshot();self.assertEqual(s["state"],"hold");self.assertIsNone(s["next"])
    def test_irrelevant_pr_ci_does_not_hold(self):
        x=Fixture();x.active=[dict(id=4,status="in_progress",event="pull_request",head_branch="main",path=a.WORKFLOW,head_sha=MAIN)]
        self.assertEqual(x.snapshot()["state"],"recommendation")
    def test_consumed_permit_never_recommended(self):
        x=Fixture();x.merge(BATCH);x.add(E1,2);s=x.snapshot()
        self.assertEqual(s["queue"][0]["state"],"verified_by_runner")
        self.assertEqual(s["next"]["batch"],E1)
    def test_uncertain_previous_apply_holds_entire_queue(self):
        x=Fixture();x.merge(BATCH);x.add(E1,2);x.jobs[300][2]["conclusion"]="failure"
        s=x.snapshot();self.assertEqual(s["state"],"hold");self.assertIsNone(s["next"])
        x=Fixture();x.merge(BATCH);x.add(E1,2);x.prior[MERGED][0]["conclusion"]="cancelled"
        self.assertEqual(x.snapshot()["state"],"hold")
    def test_pending_ci_and_base_drift(self):
        x=Fixture();x.gates[next(iter(x.gates))][0]["conclusion"]=None
        self.assertEqual(x.snapshot()["queue"][0]["state"],"ci_pending")
        x=Fixture();x.behind=True
        self.assertEqual(x.snapshot()["queue"][0]["state"],"base_drift")
    def test_scope_and_expiry(self):
        x=Fixture();path=a.SCOPES[BATCH][1]
        x.permits[path]=json.dumps({**json.loads(x.permits[path]),"target":"production"}).encode()
        self.assertEqual(x.snapshot()["queue"][0]["state"],"invalid_permit")
        x=Fixture();x.changes[1].append(dict(filename="other"))
        self.assertEqual(x.snapshot()["queue"][0]["state"],"invalid_permit")
    def test_moving_main_and_unprotected_fail_closed(self):
        for flag in ("drift","unprotected"):
            x=Fixture()
            if flag=="drift":x.drift=True
            else:x.protected=False
            s=x.snapshot();self.assertTrue(s["snapshot_error"]);self.assertIsNone(s["next"])
    def test_incomplete_aggregate_uses_complete_scoped_inventory(self):
        x=Fixture()
        x.active=[dict(id=4,status="pending",event="push",head_branch="main",path=a.WORKFLOW,head_sha=MAIN)]
        api=x.api
        def incomplete(path):
            result=api(path)
            if "/actions/runs?" in path and "status=pending" in path:
                return dict(total_count=2,workflow_runs=[])
            return result
        s=c.snapshot(incomplete,x.pinned,NOW)
        self.assertEqual(s["state"],"hold");self.assertIsNone(s["next"])
        self.assertEqual([r["id"] for r in s["active"]],[4])
        self.assertFalse(s.get("snapshot_error",False))
    def test_ambiguous_evidence(self):
        x=Fixture();x.prs[a.SCOPES[BATCH][2]].append(copy.deepcopy(x.prs[a.SCOPES[BATCH][2]][0]))
        self.assertEqual(x.snapshot()["state"],"hold")
        x=Fixture();api=x.api
        def incomplete(path):
            result=api(path)
            if "status=" in path:result["total_count"]=1000
            return result
        self.assertTrue(c.snapshot(incomplete,x.pinned,NOW)["snapshot_error"])

class Window(unittest.TestCase):
    def evaluate(self, first, second=None, expected=None, seconds=10, ordinary_main=None):
        snapshots=iter([first,copy.deepcopy(first) if second is None else second])
        times=iter([NOW,NOW+timedelta(seconds=seconds)])
        return c.window(lambda:next(snapshots),lambda:next(times),expected,ordinary_main)
    def test_exact_permit_reserved_and_bound(self):
        s=Fixture().snapshot()
        self.assertEqual(self.evaluate(s)["state"],"reserved_for_permit")
        self.assertFalse(self.evaluate(s,ordinary_main=MAIN)["merge_window_clear"])
        expected={"main":s["main"],**s["next"]}
        result=self.evaluate(s,expected=expected)
        self.assertEqual(result["state"],"permit_window_clear")
        self.assertTrue(result["merge_window_clear"])
        for flag in ("release_authorized","mutation_allowed","distributed_lock"):
            self.assertFalse(result[flag])
        for key,value in (("main","e"*40),("pr",77),("head","e"*40),("permit_digest","e"*64),("batch","unknown")):
            self.assertEqual(self.evaluate(s,expected={**expected,key:value})["state"],"hold")
    def test_no_permit_ordinary_window(self):
        f=Fixture();f.prs.clear()
        s=f.snapshot()
        self.assertEqual(self.evaluate(s,ordinary_main=MAIN)["state"],"ordinary_window_clear")
        self.assertEqual(self.evaluate(s,ordinary_main=HEAD)["state"],"hold")
    def test_pending_permit_holds_ordinary_window(self):
        f=Fixture();f.behind=True
        s=f.snapshot()
        self.assertEqual(s["state"],"idle")
        self.assertEqual(self.evaluate(s)["state"],"hold")
    def test_changed_main_queue_or_active_hold(self):
        s=Fixture().snapshot()
        for key,value in (("main","e"*40),("queue",[]),("next",None),
                          ("active",[dict(id=12)]),("snapshot_error",True)):
            self.assertEqual(self.evaluate(s,{**copy.deepcopy(s),key:value})["state"],"hold")
    def test_stale_and_slow_evidence_holds(self):
        s=Fixture().snapshot()
        stale={**s,"observed_at":(NOW-timedelta(seconds=1)).isoformat()}
        self.assertEqual(self.evaluate(stale)["state"],"hold")
        self.assertEqual(self.evaluate(s,seconds=121)["state"],"hold")
    def test_active_release_seen_before_only_still_holds(self):
        f=Fixture()
        f.active=[dict(id=9,status="in_progress",event="push",head_branch="main",path=a.WORKFLOW,head_sha=MAIN)]
        old=f.api
        def api(path):
            result=old(path)
            if "/pulls?" in path:
                f.active=[]
            return result
        s=c.snapshot(api,f.pinned,NOW)
        self.assertEqual(s["state"],"hold")
        self.assertEqual([x["id"] for x in s["active"]],[9])

if __name__=="__main__":unittest.main()
