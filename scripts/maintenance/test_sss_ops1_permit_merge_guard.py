from datetime import timedelta
import copy
import unittest
from unittest.mock import Mock, patch
import sss_ops1_permit_merge_guard as g
import sss_ops1_release_coordinator as c
from test_sss_ops1_release_coordinator import Fixture, NOW, MAIN, HEAD, MERGED, OWNER, BATCH, E1

class Interlock(unittest.TestCase):
    def setUp(self):
        self.f=Fixture()
        s=self.f.snapshot()
        self.expected={"main":s["main"],**s["next"]}
        self.p=self.f.prs[g.a.SCOPES[BATCH][2]][0]
        self.response=dict(schema=1,repository=g.REPO,target="staging",
                           state="permit_window_clear",merge_window_clear=True,
                           mutation_allowed=False,release_authorized=False,distributed_lock=False,
                           main=MAIN,next=s["next"],observed_at=NOW.isoformat())
        self.user=OWNER
        self.reviews=[]
        self.comments=[]
        self.active_after=False
        self.writer=Mock(return_value={"merged":True,"sha":MERGED})
    def api(self,path):
        if path=="user":return self.user
        if "/reviews?" in path:return self.reviews
        if "/comments?" in path:return self.comments
        if "/git/commits/" in path:
            return dict(sha=MERGED,parents=[dict(sha=MAIN),dict(sha=self.expected["head"])])
        return self.f.api(path)
    def observe(self,expected):
        self.assertEqual(expected,self.expected)
        return copy.deepcopy(self.response)
    def run_guard(self,merge=False,clock=None):
        return g.execute(self.expected,merge=merge,api=self.api,observe=self.observe,
                         pinned=self.f.pinned,clock=clock or (lambda:NOW),writer=self.writer)
    def test_check_default_never_merges(self):
        self.assertEqual(self.run_guard()["state"],"checked_not_merged")
        self.writer.assert_not_called()
    def test_exact_merge_once_and_readback(self):
        def write(pr,head):
            self.assertEqual((pr,head),(self.expected["pr"],self.expected["head"]))
            self.f.merge(BATCH)
            return dict(merged=True,sha=MERGED)
        self.writer.side_effect=write
        result=self.run_guard(merge=True)
        self.writer.assert_called_once_with(self.expected["pr"],self.expected["head"])
        self.assertEqual(result["state"],"merged_not_applied")
        self.assertFalse(result["migration_applied"])
    def test_nonowner_and_window_denials(self):
        self.user=dict(login="other",id=2)
        with self.assertRaises(RuntimeError): self.run_guard(merge=True)
        self.user=OWNER
        for key,value in (("state","hold"),("main",HEAD),("next",None),
                          ("merge_window_clear",False),("release_authorized",True)):
            old=self.response[key]; self.response[key]=value
            with self.assertRaises(RuntimeError): self.run_guard(merge=True)
            self.response[key]=old
        self.writer.assert_not_called()
    def test_changed_permit_and_reviews_hold(self):
        self.p["head"]["sha"]=HEAD
        with self.assertRaises(RuntimeError):self.run_guard(merge=True)
        self.p["head"]["sha"]=self.expected["head"]
        self.reviews=[{"state":"CHANGES_REQUESTED"}]
        with self.assertRaises(RuntimeError):self.run_guard(merge=True)
        self.reviews=[]
        self.comments=[{"id":1}]
        with self.assertRaises(RuntimeError):self.run_guard(merge=True)
        self.writer.assert_not_called()
    def test_active_drift_expiry_hold(self):
        self.f.active=[dict(id=99,status="in_progress",event="push",head_branch="main",
                            path=g.a.WORKFLOW,head_sha=MAIN)]
        with self.assertRaises(RuntimeError):self.run_guard(merge=True)
        self.f.active=[]
        self.f.behind=True
        with self.assertRaises(RuntimeError):self.run_guard(merge=True)
        self.f.behind=False
        with self.assertRaises(RuntimeError):self.run_guard(merge=True,clock=lambda:NOW+timedelta(seconds=61))
        self.writer.assert_not_called()
    def test_uncertain_write_never_retried(self):
        self.writer.return_value={"merged":False}
        with self.assertRaises(RuntimeError):self.run_guard(merge=True)
        self.writer.assert_called_once()
    def test_live_writer_forbidden_in_ci(self):
        with patch.dict(g.os.environ,{"GITHUB_ACTIONS":"true"}),patch.object(g.subprocess,"run") as run:
            with self.assertRaises(RuntimeError):g.owner_merge(1,HEAD)
            run.assert_not_called()
    def test_unregistered_never_admitted(self):
        with self.assertRaises(RuntimeError):g.expected_permit(MAIN,"unknown",1,HEAD,"f"*64)

if __name__=="__main__":unittest.main()
