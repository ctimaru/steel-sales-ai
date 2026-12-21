import copy
import unittest

import sss_ops1_comm_archive1_adapter as a
import sss_ops1_runner as runner


def command(**extra):
    return dict(batch=a.BATCH, sha=a.SOURCE_SHA, target="production", mode="plan", staging_run=9) | extra


def catalog(present=False):
    return dict(core_invoker=True, immutable_audit=True, table=present, rls=present, isolated_acl=present,
                active_policies=14 if present else 0, write_policies=3 if present else 0)


def pr():
    return dict(number=a.PR, state="open", draft=True, merged=False, mergeable=True,
                head=dict(sha=a.SOURCE_SHA, ref=a.BRANCH, repo=dict(full_name=a.REPO)),
                base=dict(sha="main-tooling", ref="main", repo=dict(full_name=a.REPO)))


def change():
    return dict(status="ahead", behind_by=0, files=[dict(filename=p) for p in a.TOOLING])


class CommercialArchive(unittest.TestCase):
    def test_exact_owner_commands(self):
        plan = runner.parse_command(f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA} 9")
        self.assertEqual(plan["staging_run"], 9)
        self.assertEqual(runner.versions_for(a.BATCH),(a.VERSION,))
        for kwargs in ({"sha":"bad"},{"target":"staging"},{"mode":"readback"}):
            with self.assertRaises(RuntimeError):
                a.authorize(command(**kwargs))
        with self.assertRaises(RuntimeError):
            runner.parse_command(f"SSS_OPS1_APPLY production {a.BATCH} {a.SOURCE_SHA} 9")

    def test_draft_and_only_tooling_allowed(self):
        cases=[
            (pr(),change(),True),
            (pr()|{"draft":False},change(),False),
            (pr()|{"merged":True},change(),False),
            (pr(),change()|{"files":change()["files"]+[{"filename":"apps/web/anything"}]},False),
        ]
        for data,compare,allowed in cases:
            def api(path):
                return data if f"/pulls/{a.PR}" in path else compare
            if allowed: a.source_pr(api,"main-tooling")
            else:
                with self.assertRaises(RuntimeError): a.source_pr(api,"main-tooling")

    def test_production_shape_and_exact_version(self):
        a.expected_pending(command(),{},[a.FILE])
        a.validate_catalog(catalog(True),True)
        a.validate_catalog(catalog(),False)
        for actual, present in [(catalog(True)|{"immutable_audit":False},True),
                                (catalog(True)|{"isolated_acl":False},True),
                                (catalog()|{"active_policies":1},False)]:
            with self.assertRaises(RuntimeError): a.validate_catalog(actual,present)
        with self.assertRaises(RuntimeError): a.expected_pending(command(),{a.VERSION:a.NAME},[])
        with self.assertRaises(RuntimeError): a.expected_pending(command(),{},[a.FILE,"other.sql"])
        with self.assertRaises(RuntimeError): a.verify_file(b"not the registered file")
        self.assertNotIn("CASCADE",a.ROLLBACK.upper())
        self.assertNotIn("rfqh7_link_commercial_order_impl",a.ROLLBACK)

    def test_binds_latest_exact_successful_p0_and_required_job(self):
        runs=[]
        for i,(gid,name,path,_) in enumerate(a.GATES,9):
            runs.append(dict(id=i,workflow_id=gid,name=name,path=path,head_sha=a.SOURCE_SHA,
              head_branch=a.BRANCH,event="pull_request",repository=dict(full_name=a.REPO),
              head_repository=dict(full_name=a.REPO),status="completed",conclusion="success",run_attempt=1))
        def api(path):
            if "/jobs?" in path: return dict(total_count=1,jobs=[dict(name="required",conclusion="success")])
            return dict(total_count=len(runs),workflow_runs=copy.deepcopy(runs))
        self.assertEqual(len(a.qualified_evidence(command(),api,"tooling",runner.verify_runs)),64)
        with self.assertRaises(RuntimeError): a.qualified_evidence(command(staging_run=10),api,"tooling",runner.verify_runs)
        runs[-1]["conclusion"]="failure"
        with self.assertRaises(RuntimeError): a.qualified_evidence(command(),api,"tooling",runner.verify_runs)


if __name__ == "__main__":
    unittest.main()
