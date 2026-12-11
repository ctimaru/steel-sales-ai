import copy
import json
import unittest
import sss_ops1_stock_adapter as a


class StockContract(unittest.TestCase):
    def setUp(self):
        self.cmd = dict(batch=a.BATCH, target="staging", sha=a.SOURCE_SHA, _authorization=a.DISPATCH_AUTH, mode="plan")
        self.history = {"20261211092222": "unrelated"}
        self.before = dict(target_ok=True, base_ok=True, dependencies=a.DEPS.copy(), routines=[], tables=[], guard=0, rows=[])
        self.after = dict(self.before, guard=1, rows=[0, 0],
            routines=[dict(name=n, signature=s, hash=h, definer=d, authenticated=x, owner="postgres", settings=['search_path=""'], anon=False) for n,(s,h,d,x) in a.FUNCTIONS.items()],
            tables=[dict(name=n, kind="r", rls=True, owner="postgres", anon=False, authenticated=False) for n in a.RELATIONS])

    def test_exact_scope(self):
        a.authorize(self.cmd)
        for k,v in (("target","production"),("sha","a"*40),("_authorization","other"),("batch","other"),("mode","other")):
            with self.subTest(k=k), self.assertRaises(RuntimeError): a.authorize({**self.cmd,k:v})

    def test_ledger_collision_partial_and_alias(self):
        self.assertFalse(a.installed(self.history))
        full = {**self.history, **{n[:14]:n[15:-4] for n in a.FILES}}
        self.assertTrue(a.installed(full))
        for h in ({**self.history,a.VERSIONS[0]:"wrong"},{**self.history,"20260101000000":a.FILES[0][15:-4]},
                  {**self.history,a.SOURCES[0][1][:14]:"anything"},{**self.history,a.VERSIONS[0]:a.FILES[0][15:-4]}):
            with self.subTest(h=h), self.assertRaises(RuntimeError): a.installed(h)
        with self.assertRaises(RuntimeError): a.expected_pending(self.cmd,full,[])

    def test_pending_scope_order(self):
        a.expected_pending(self.cmd,self.history,a.FILES)
        for p in ([],a.FILES[:2],a.FILES[::-1],(*a.FILES,"other.sql")):
            with self.subTest(p=p), self.assertRaises(RuntimeError): a.expected_pending(self.cmd,self.history,p)

    def test_catalog_absent_and_installed(self):
        self.assertEqual(a.validate(self.before,False),self.before)
        self.assertEqual(a.validate(self.after,True),self.after)
        for k,v in (("target_ok",False),("base_ok",False),("dependencies",{}),("guard",1),("routines",[{}]),("tables",[{}])):
            with self.subTest(k=k), self.assertRaises(RuntimeError): a.validate({**self.before,k:v},False)

    def test_post_install_fail_closed(self):
        for k,v in (("signature","text"),("hash","wrong"),("definer",False),("authenticated",False),("owner","other"),("settings",[]),("anon",True)):
            c=copy.deepcopy(self.after);c["routines"][0][k]=v
            with self.subTest(k=k), self.assertRaises(RuntimeError): a.validate(c,True)
        for k,v in (("kind","v"),("rls",False),("owner","other"),("anon",True),("authenticated",True)):
            c=copy.deepcopy(self.after);c["tables"][0][k]=v
            with self.subTest(k=k), self.assertRaises(RuntimeError): a.validate(c,True)
        for k,v in (("rows",[1,0]),("guard",0),("routines",self.after["routines"][:-1]),("tables",[])):
            with self.subTest(k=k), self.assertRaises(RuntimeError): a.validate({**self.after,k:v},True)

    def test_rehearsal_and_preservation(self):
        baseline={"installed":False,"catalog":self.before}
        files={n: ("-- " + n).encode() for n in a.FILES}
        calls=[]
        def query(env,sql,label):
            calls.append(sql)
            self.assertTrue(sql.startswith("BEGIN;\n"));self.assertTrue(sql.endswith("ROLLBACK;\n"))
            self.assertTrue(all(n in sql for n in a.FILES))
            return json.dumps(self.after)
        expected=a.rehearse({},self.history,files,a.FILES,baseline,self.cmd,query,lambda e,s:self.before,lambda e:self.history)
        self.assertEqual(len(calls),1);a.preserve(expected,expected)
        with self.assertRaises(RuntimeError): a.preserve(expected,{**expected,"installed":False})
        with self.assertRaises(RuntimeError): a.rehearse({},self.history,files,a.FILES,baseline,self.cmd,query,lambda e,s:self.before,lambda e:{})

    def test_catalog_sql_scope(self):
        self.assertNotIn("select count(*) from private.netprofile_ux1b_inventory",a.catalog_sql(False))
        self.assertIn("select count(*) from private.netprofile_ux1b_inventory",a.catalog_sql(True))
        self.assertIn("tgtype=23",a.catalog_sql(True))
        self.assertNotIn("INSERT INTO",a.catalog_sql(True).upper())

    def test_pinned_candidate(self):
        pr=dict(number=a.PR,state="open",draft=False,merged=False,mergeable=True,head=dict(sha=a.SOURCE_SHA,ref=a.BRANCH,repo={"full_name":a.REPO}),base=dict(ref="main",repo={"full_name":a.REPO}))
        main="a"*40
        def run(rid,g):return dict(id=rid,run_attempt=1,workflow_id=g[0],name=g[1],path=g[2],head_sha=a.SOURCE_SHA,head_branch=a.BRANCH,status="completed",conclusion="success",event="pull_request")
        runs=[run(i,g) for i,g in zip(a.RUNS,a.GATES)]
        ev={f"repos/{a.REPO}/pulls/{a.PR}":pr,f"repos/{a.REPO}/compare/{a.SOURCE_BASE}...{main}":{"status":"ahead","behind_by":0},f"repos/{a.REPO}/actions/runs?head_sha={a.SOURCE_SHA}&per_page=100":{"total_count":5,"workflow_runs":runs}}
        ev.update({f"repos/{a.REPO}/actions/runs/{r['id']}":r for r in runs})
        calls=[]
        def pin(path,sha,blob):calls.append((path,sha,blob));return blob.encode()
        def verify(rows,batch):
            self.assertEqual({x[0] for x in batch["gates"]},{r["workflow_id"] for r in rows})
            a.require(all(r["conclusion"]=="success" for r in rows),"CI failed")
        files=a.candidate(self.cmd,main,ev.__getitem__,pin,verify)
        self.assertEqual(tuple(files),a.FILES);self.assertEqual(len(calls),13)
        self.assertNotIn("carp1",str(calls));self.assertNotIn("catalog_status",str(calls))
        pr["mergeable"]=False
        with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,ev.__getitem__,pin,verify)
        pr["mergeable"]=True;runs[0]["conclusion"]="failure"
        with self.assertRaises(RuntimeError):a.candidate(self.cmd,main,ev.__getitem__,pin,verify)


if __name__ == "__main__": unittest.main()
