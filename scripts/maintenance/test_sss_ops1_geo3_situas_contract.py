import copy
import json
import unittest

import sss_ops1_geo3_situas_contract as c


def before():
    return c.STATE_FIXED | dict(reference_digest=c.BEFORE_REF,full_digest='1'*32,
       legacy_rows=7894,situas_rows=0,reader_digest=c.BEFORE_READERS,archive_table=False,
       restore_table=False,private_owner_rls_count=0,batches=1,staging=7894,
       historic_stage_digest='2'*32,situas_batch=0)


def preflight():
    return dict(contract="geo3-situas-reference-preview-v1",apply=False,
       reference_comparison_pass=True,historical_review_required=True,
       unlinked_or_renamed_scope_present=False,checks=c.PREFLIGHT_CHECKS.copy(),
       related_counts=c.PREFLIGHT_RELATED.copy())


def after(*,restored=False):
    return before() | dict(reference_digest=c.BEFORE_REF if restored else c.AFTER_REF,
       full_digest='1'*32 if restored else '3'*32,legacy_rows=7894 if restored else 0,
       situas_rows=0 if restored else 7894,reader_digest=c.AFTER_READERS,
       archive_table=True,restore_table=True,private_owner_rls_count=2,batches=2,
       staging=15788,situas_batch=1)


def post(*,restored=False):
    return c.POST_FIXED|dict(restore_receipts=int(restored),valid_restore_receipts=int(restored))


class TestGeo3Contract(unittest.TestCase):
    def test_exact_before_and_empty_not_admitted(self):
        b=before()
        self.assertEqual(c.validate_before(preflight(),b),b)
        for k,v in [('reference_count',0),('target_ok',False),('reader_digest','0'*32),
                    ('archive_table',True),('historic_observations',2),('batches',2)]:
            with self.subTest(k=k), self.assertRaises(RuntimeError):
                c.validate_before(preflight(),b|{k:v})

    def test_preflight_holds_drift_and_type(self):
        for k,v in [('apply',True),('historical_review_required',False),('unlinked_or_renamed_scope_present',True)]:
            with self.subTest(k=k), self.assertRaises(RuntimeError):
                c.validate_before(preflight()|{k:v},before())
        p=preflight();p["checks"]["rollback_differences"]=False
        with self.assertRaises(RuntimeError):c.validate_before(p,before())

    def test_aggregate_rehearsal(self):
        b=before()
        rows=(b,after(),post(),after(restored=True),post(restored=True))
        self.assertEqual(c.validate_rehearsal(b,"\n".join(map(json.dumps,rows)),b),
                         dict(state=after(),post=post()))
        for i,k,v in [(1,'full_digest',b['full_digest']),(1,'historic_stage_digest','4'*32),
                      (2,'archive_count',26),(3,'full_digest','4'*32),(4,'valid_restore_receipts',0)]:
            changed=copy.deepcopy(rows);changed[i][k]=v
            with self.subTest(i=i,k=k), self.assertRaises(RuntimeError):
                c.validate_rehearsal(b,"\n".join(map(json.dumps,changed)),b)
        with self.assertRaises(RuntimeError):
            c.validate_rehearsal(b,"\n".join(map(json.dumps,rows)),b|{'batches':2})

    def test_sql_rehearsal_never_commits(self):
        sql=c.rehearsal_sql(b'SELECT 1;',b'DO $$ BEGIN NULL; END $$;',
                            b'SELECT 2;',b'DO $$ BEGIN NULL; END $$;')
        self.assertTrue(sql.startswith('BEGIN;'))
        self.assertTrue(sql.endswith('ROLLBACK;\n'))
        self.assertNotIn('COMMIT;',sql)
        with self.assertRaises(RuntimeError):c.rehearsal_sql(b'SELECT 1',b'x;',b'x;',b'x;')


if __name__=="__main__":
    unittest.main()
