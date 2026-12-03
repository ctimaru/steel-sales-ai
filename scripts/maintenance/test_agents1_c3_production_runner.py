"""Offline guard checks. No connection, credentials or customer data."""
from argparse import Namespace
import hashlib
import unittest
from unittest.mock import patch
import agents1_c3_production_runner as r


class Guards(unittest.TestCase):
    def setUp(self):
        self.direct = 'postgresql://postgres:dummy%40%3A%23@db.' + r.REF + '.supabase.co:5432/postgres'
        self.pool = 'postgresql://postgres.' + r.REF + ':dummy@aws-0-eu-west-3.pooler.supabase.com:5432/postgres?sslmode=verify-full'
        self.operator = {'AGS_PRODUCTION_OPERATOR_ACK':'production-maintenance-approved',
                         'AGS_ENCRYPTED_SCRATCH_ACK':'encrypted-scratch-confirmed'}

    def test_exact_target(self):
        self.assertEqual(r.target(self.direct)[2], 'dummy@:#')
        self.assertEqual(r.target(self.pool)[1], 'postgres.'+r.REF)

    def test_wrong_targets_rejected(self):
        for url in ('', self.direct.replace(r.REF,'lwrrrphakpbjhbzljqhn'), self.pool.replace(r.REF,'other'),
                    self.direct.replace(':5432',':6543'), self.direct+'/other', self.direct+'?sslmode=require',
                    self.direct.replace('.supabase.co','.supabase.co.example.test'), self.direct+'#fragment',
                    self.direct.replace('dummy%40%3A%23','%5BYOUR-PASSWORD%5D')):
            with self.subTest(url_type=url[:12]), self.assertRaises(RuntimeError):
                r.target(url)

    def test_ci_and_unapproved_operator_denied(self):
        a=Namespace(mode='plan',approved_manifest=None)
        for env in ({}, dict(self.operator,CI='true'), dict(self.operator,GITHUB_ACTIONS='true')):
            with self.assertRaises(RuntimeError): r.operator(a,env)
        r.operator(a,self.operator)

    def test_backup_window_and_manifest_required(self):
        a=Namespace(mode='apply',approved_manifest='a'*64)
        with self.assertRaises(RuntimeError): r.operator(a,self.operator)
        env=dict(self.operator, AGS_PRODUCTION_BACKUP_VERIFIED='verified-restorable-backup',
                 AGS_PRODUCTION_WINDOW_ACK='exclusive-migration-window', AGS_PRODUCTION_BACKUP_REF='synthetic-proof-01')
        r.operator(a,env)
        for missing in ('AGS_PRODUCTION_BACKUP_VERIFIED','AGS_PRODUCTION_WINDOW_ACK','AGS_PRODUCTION_BACKUP_REF'):
            with self.assertRaises(RuntimeError): r.operator(a,{k:v for k,v in env.items() if k!=missing})
        with self.assertRaises(RuntimeError): r.operator(Namespace(mode='apply',approved_manifest=None),env)

    def test_exact_ledger(self):
        v=set(r.HISTORICAL)|{'20261201153632'}
        with patch.object(r,'BASELINE',(len(v),hashlib.md5(','.join(sorted(v)).encode()).hexdigest())):
            r.baseline(v)
            with self.assertRaises(RuntimeError): r.baseline(v|r.TARGETS)
            with self.assertRaises(RuntimeError): r.baseline(v-{'20261201153632'}|{'20261201153633'})
        for s in ('','x','20261201153632\n20261201153632'):
            with self.assertRaises(RuntimeError): r.versions(s)

    def test_exact_dry_run(self):
        names=list(r.FILES)
        r.validate_plan('DRY RUN\n'+'\n'.join(' - '+n for n in names))
        for items in (names[::-1],names[:1],names+['20261203123456_unrelated.sql'],names+names):
            with self.assertRaises(RuntimeError): r.validate_plan('\n'.join(items))

    def test_blob_and_manifest_binding(self):
        name=next(iter(r.FILES)); raw=b'-- synthetic only\n'
        pins=(hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest(),hashlib.sha256(raw).hexdigest())
        with patch.dict(r.FILES,{name:pins}):
            r.validate_bytes(name,raw)
            with self.assertRaises(RuntimeError): r.validate_bytes(name,raw+b'x')
        a=r.manifest(r.HISTORICAL,{name:raw})
        self.assertEqual(a,r.manifest(set(r.HISTORICAL),{name:raw}))
        self.assertNotEqual(a,r.manifest(r.HISTORICAL,{name:raw+b'x'}))
        self.assertNotEqual(a,r.manifest(r.HISTORICAL|r.TARGETS,{name:raw}))


if __name__=='__main__': unittest.main()
