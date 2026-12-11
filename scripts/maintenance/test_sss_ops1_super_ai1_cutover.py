"""Protected A4.4 registration contract. No hosted database or credentials."""
import copy
import unittest
from unittest.mock import patch
import sss_ops1_runner as m
import sss_ops1_super_ai1_cutover_adapter as a
from test_sss_ops1_super_ai1 import ENV,event

class CutoverRegistration(unittest.TestCase):
    def setUp(self):
        self.cmd=m.dispatch_command(ENV,event(batch=a.BATCH))
        self.data=a.contract.frozen()
        self.history={
           "20261118091500":"distinta2_supplier_picker",
           "20261204100919":"rfqh6_assisted_delivery",
           "20261209195316":"super_ai1_e1b2c52_inert_ledger",
           "20261210153524":"super_ai1_e1b2c52_private_runtime"
        }

    def test_exact_package_and_staging_scope(self):
        self.assertEqual(a.verify_file(self.data),self.data)
        self.assertEqual((self.cmd["target"],self.cmd["sha"],self.cmd["_authorization"]),
                         ("staging",a.SOURCE_SHA,a.DISPATCH_AUTH))
        self.assertEqual(m.versions_for(a.BATCH),(a.VERSION,))
        self.assertFalse(a.installed(self.history))
        a.expected_pending(self.cmd,self.history,[a.FILE])
        for bad in (self.cmd|{"target":"production"},self.cmd|{"sha":"b"*40},
                    self.cmd|{"_authorization":m.DISPATCH_AUTH}):
            with self.assertRaises(RuntimeError):a.authorize(bad)
        with self.assertRaises(RuntimeError):m.parse_command(f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA}")
        with self.assertRaises(RuntimeError):a.verify_file(self.data+b"\n")
        for key in self.history:
            missing=dict(self.history);del missing[key]
            with self.assertRaises(RuntimeError):a.installed(missing)
        for h in (self.history|{a.VERSION:"other"},self.history|{"20260101000000":a.NAME}):
            with self.assertRaises(RuntimeError):a.installed(h)
        with self.assertRaises(RuntimeError):a.expected_pending(self.cmd,self.history|{a.VERSION:a.NAME},[])
        for pending in ([],["other.sql"],[a.FILE,"other.sql"]):
            with self.assertRaises(RuntimeError):a.expected_pending(self.cmd,self.history,pending)

    def test_exact_merged_source_and_ci(self):
        main,merged="c"*40,"b"*40
        def run(rid,wid,name,path,sha=a.SOURCE_SHA,branch=a.BRANCH,event="pull_request"):
            return dict(id=rid,run_attempt=1,workflow_id=wid,name=name,path=path,
                 head_sha=sha,head_branch=branch,event=event,
                 repository={"full_name":a.REPO},head_repository={"full_name":a.REPO},
                 status="completed",conclusion="success")
        runs={rid:run(rid,g[0],g[1],g[2]) for rid,g in zip(a.RUNS,a.GATES)}
        runs[a.MAINTENANCE_RUN]=run(a.MAINTENANCE_RUN,438545245,"SSS Maintenance Runner - DE staging",".github/workflows/maintenance.yml")
        qualified=run(a.QUAL_RUN,449589635,"SUPER-AI1.B2.C2.A4.4 - protected staging cutover qualification",a.QUAL_WORKFLOW,a.QUAL_SHA,a.QUAL_BRANCH,"push")
        pr={"number":a.PR,"state":"closed","merged":True,"draft":False,"merge_commit_sha":merged,
            "head":{"sha":a.SOURCE_SHA,"ref":a.BRANCH,"repo":{"full_name":a.REPO}},
            "base":{"ref":"main","repo":{"full_name":a.REPO}}}
        def job(name,steps,jid):
            return {"id":jid,"name":name,"status":"completed","conclusion":"success",
                    "steps":[{"name":s,"conclusion":"success"} for s in steps]}
        source_jobs={"total_count":1,"jobs":[job("source",(
            "Exact A4.4 successful qualification and frozen source contract",
            "Start exact disposable accepted historical baseline",
            "Exact two rollbacks then selective CLI apply and independent readback",
            "Destroy disposable database"),149878904397)]}
        qual_jobs={"total_count":3,"jobs":[job("isolated",(
            "Generate the review package with pinned Supabase CLI and exact source gates",
            "Scoped canonical readers plus full RFQ regressions and ordinary PO isolation over loopback",
            "Real browser positive confirmation, claim and signed synthetic receipts",
            "Retain only the tested review SQL and source manifest, never credentials",
            "Destroy disposable database including synthetic audit records"),149873376175),
            job("policy",(),149873376716),job("application",(),149873376852)]}
        evidence={f"repos/{a.REPO}/pulls/{a.PR}":pr,
                  f"repos/{a.REPO}/compare/{merged}...{main}":{"status":"ahead","behind_by":0},
                  f"repos/{a.REPO}/actions/runs?head_sha={a.SOURCE_SHA}&per_page=100":{"total_count":3,"workflow_runs":list(runs.values())},
                  f"repos/{a.REPO}/actions/runs/{a.RUNS[0]}/jobs?per_page=100":source_jobs,
                  f"repos/{a.REPO}/actions/runs/{a.QUAL_RUN}/jobs?per_page=100":qual_jobs,
                  f"repos/{a.REPO}/actions/runs/{a.QUAL_RUN}":qualified}
        evidence.update({f"repos/{a.REPO}/actions/runs/{k}":v for k,v in runs.items()})
        def pinned(path,ref,blob):
            if path==a.PATH:
                self.assertEqual(blob,a.BLOB);return self.data
            if (a.contract.ROOT/path).exists():
                data=(a.contract.ROOT/path).read_bytes()
                self.assertEqual(a.contract.runtime.ledger.git_blob(data),blob)
                return data
            self.assertEqual((path,ref,blob),(a.QUAL_WORKFLOW,a.QUAL_SHA,a.QUAL_BLOB))
            return b"pinned prior workflow"
        self.assertEqual(a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs),{a.FILE:self.data})
        pkey=f"repos/{a.REPO}/pulls/{a.PR}"
        for bad in ({"merged":False},{"state":"open"},{"head":pr["head"]|{"sha":"f"*40}}):
            evidence[pkey]=pr|bad
            with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs)
        evidence[pkey]=pr
        for rid in list(runs)+[a.QUAL_RUN]:
            key=f"repos/{a.REPO}/actions/runs/{rid}"
            original=evidence[key];evidence[key]=original|{"conclusion":"failure"}
            with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs)
            evidence[key]=original
        qual_jobs["jobs"][0]["steps"][-1]["conclusion"]="failure"
        with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,evidence.__getitem__,pinned,m.verify_runs)

    def test_rehearsal_comparison_denies_drift(self):
        before={"installed":False,"catalog":{"baseline":"verified"}}
        after={"installed":True,"catalog":{"expected":"verified"}}
        # Test adapter sequencing; source acceptance separately executes actual
        # exact catalog SQL, rollback and selective CLI.
        def query(env,sql,label):
            self.assertTrue(sql.startswith("BEGIN;\n"));self.assertTrue(sql.endswith("ROLLBACK;\n"))
            self.assertIn(self.data.decode(),sql)
            import json
            return json.dumps(after["catalog"])
        with patch.object(a,"state",return_value=before), \
             patch.object(a.contract,"validate",return_value=after["catalog"]), \
             patch.object(a.contract,"preserve") as check:
            expected=a.rehearse({},self.history,{a.FILE:self.data},[a.FILE],before,self.cmd,query,None,lambda _:self.history)
            check.assert_called_once_with(before["catalog"],after["catalog"])
        self.assertEqual(expected,after);a.preserve(expected,after)
        wrong=copy.deepcopy(after);wrong["catalog"]["expected"]="drift"
        with self.assertRaises(RuntimeError):a.preserve(expected,wrong)

if __name__=="__main__":unittest.main()
