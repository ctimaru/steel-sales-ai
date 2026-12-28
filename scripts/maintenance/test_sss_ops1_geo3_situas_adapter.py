import copy
import hashlib
import json
import unittest
from unittest.mock import patch

import sss_ops1_geo3_situas_adapter as a
import test_sss_ops1_geo3_situas_contract as f


class Geo3Adapter(unittest.TestCase):
    def command(self):
        return dict(batch=a.BATCH,sha=a.SOURCE_SHA,target='production',mode='plan',staging_run=5)

    def test_owner_scope_and_only_version(self):
        cmd=self.command();a.authorize(cmd)
        for k,v in [('target','staging'),('mode','readback'),('sha','a'*40),('staging_run',True)]:
            with self.subTest(k=k),self.assertRaises(RuntimeError):a.authorize(cmd|{k:v})
        with self.assertRaises(RuntimeError):a.authorize(cmd|{'mode':'apply'})
        a.authorize(cmd|{'mode':'apply','plan_run':6,'manifest':'f'*64})
        a.expected_pending(cmd,{'20261221134000':'previous'},[a.FILE])
        for hist,pending in [({a.VERSION:'wrong'},[a.FILE]),({a.VERSION:a.NAME},[]),({},[a.FILE,'other.sql'])]:
            with self.subTest(hist=hist), self.assertRaises(RuntimeError):a.expected_pending(cmd,hist,pending)

    def test_draft_base_exact_only(self):
        main='b'*40
        pr=dict(number=a.PR,state='open',draft=True,merged=False,mergeable=True,
                head=dict(sha=a.SOURCE_SHA,ref=a.BRANCH,repo=dict(full_name=a.REPO)),
                base=dict(sha=main,ref='main',repo=dict(full_name=a.REPO)))
        compare=dict(status='ahead',behind_by=0,files=[dict(filename=x) for x in a.TOOLING])
        def api(path):
            return pr if '/pulls/' in path else compare
        a.source_pr(api,main)
        pr["draft"]=False
        with self.assertRaises(RuntimeError):a.source_pr(api,main)
        pr["draft"]=True
        compare["files"].append(dict(filename="unrelated"))
        with self.assertRaises(RuntimeError):a.source_pr(api,main)

    def test_exact_byte_pin(self):
        content=b'SELECT 1;\n';blob=hashlib.sha1(("blob "+str(len(content))+"\0").encode()+content).hexdigest()
        with patch.object(a,'PINS',{'x':(blob,hashlib.sha256(content).hexdigest())}):
            self.assertEqual(a.verify_file('x',content),content)
            with self.assertRaises(RuntimeError):a.verify_file('x',content+b' ')

    def test_production_receipt_must_bind_required_run(self):
        cmd=self.command();rows=[]
        for i,(gid,name,path,_) in enumerate(a.GATES):
            rows.append(dict(workflow_id=gid,name=name,path=path,head_sha=a.SOURCE_SHA,
               head_branch=a.BRANCH,event='pull_request',repository=dict(full_name=a.REPO),
               head_repository=dict(full_name=a.REPO),id=5+i,run_attempt=1,created_at='2026-12-28T08:50Z',
               status='completed',conclusion='success'))
        def api(path):
            if '/jobs?' in path:return dict(total_count=1,jobs=[dict(name='required',conclusion='success')])
            return dict(total_count=len(rows),workflow_runs=rows)
        def verify(r,b):
            self.assertEqual(len(r),len(b['gates']))
            self.assertTrue(all(x['conclusion']=='success' for x in r))
        self.assertEqual(len(a.qualified_evidence(cmd,api,'tooling',verify)),64)
        with self.assertRaises(RuntimeError):a.qualified_evidence(cmd|{'staging_run':6},api,'tooling',verify)
        rows[0]['head_sha']='a'*40
        with self.assertRaises(RuntimeError):a.qualified_evidence(cmd,api,'tooling',verify)

    def test_state_and_actual_rollback_receipt(self):
        before=f.before()
        init=dict(installed=False,state=before)
        hist={'20261221134000':'previous'}
        tuples=(before,f.after(),f.post(),f.after(restored=True),f.post(restored=True))
        def read(env,sql):
            if sql=='preflight;':return f.preflight()
            return before
        def execute(env,sql,*,label):
            self.assertTrue(sql.endswith('ROLLBACK;\n'))
            return '\n'.join(map(json.dumps,tuples))
        def pin(path,raw):
            return raw
        with patch.object(a,'sql',side_effect=lambda n:(n+';').encode()),patch.object(a,'verify_file',side_effect=pin):
            self.assertEqual(a.state({},hist,self.command(),read),init)
            got=a.rehearse({},hist,{a.FILE:b'migration;'},[a.FILE],init,self.command(),execute,read,lambda env:hist)
            self.assertEqual(got,dict(installed=True,state=f.after(),post=f.post()))
            a.preserve(got,got)
            with self.assertRaises(RuntimeError):a.preserve(got,got|{'state':f.after(restored=True)})


if __name__=="__main__":
    unittest.main()
