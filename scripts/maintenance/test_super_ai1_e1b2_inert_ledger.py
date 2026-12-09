"""C.5.2 exact private DDL acceptance, disposable Supabase only."""
import os
import subprocess
import unittest
from pathlib import Path
import tempfile
import copy
import super_ai1_e1b2_ledger_contract as c

class Ledger(unittest.TestCase):
    def test_exact_review_source(self):
        data=c.verify_source()
        self.assertIn(b"create trigger super_ai1_e1b2_stamp_post",data)
        self.assertNotIn(b"super_ai1_e1b2_review_qa",data)
        self.assertNotIn(b"super_ai1_e1b2_receipt_qa",data)
        self.assertNotIn(b"create or replace function",data.lower())
        self.assertNotIn(b"security definer",data.lower())
        self.assertFalse(any((c.ROOT/"supabase"/"migrations").glob("*_"+c.NAME+".sql")))

    @unittest.skipUnless(os.environ.get("SUPER_AI1_E1B2_LEDGER_LOCAL_TEST")=="1","disposable PostgreSQL only")
    def test_real_private_install_and_rollback(self):
        data=c.verify_source().decode()
        env={"PATH":os.environ["PATH"],"HOME":os.environ["HOME"],"LC_ALL":"C",
             "PGHOST":"127.0.0.1","PGPORT":"54322","PGDATABASE":"postgres",
             "PGUSER":"postgres","PGPASSWORD":"postgres","PGSSLMODE":"disable",
             "PGCONNECT_TIMEOUT":"5","PGOPTIONS":"-c lock_timeout=1500 -c statement_timeout=60000"}
        def sql(statement,ok=True):
            r=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1"],
                env=env,input=statement,text=True,capture_output=True,timeout=90)
            if ok:
                self.assertEqual(r.returncode,0,r.stderr[:700])
                return c.parse_rows(r.stdout)
            self.assertNotEqual(r.returncode,0)
            self.assertIn("permission denied",r.stderr.lower())
        history="select jsonb_build_object('history',md5(coalesce(string_agg(version||':'||coalesce(name,''),'|' order by version),''))) from supabase_migrations.schema_migrations;"
        before=c.validate(sql("BEGIN READ ONLY;"+c.catalog_sql(False)+"ROLLBACK;")[0],False)
        old_history=sql(history)
        # Rehearse exact bytes; compare existing functions, counts and FK
        # dependencies, and confirm complete rollback on the real local DB.
        rows=sql("BEGIN;\n"+data+"\n"+c.catalog_sql(True)+"\nROLLBACK;")
        self.assertEqual(len(rows),1)
        installed=c.validate(rows[0],True)
        c.preserve(before,installed)
        # Explicit column ACLs must still fail; NULL is no column grant,
        # not a zero-dimensional array passed into aclexplode.
        altered=sql("BEGIN;\n"+data+"\nGRANT SELECT (operation_id) ON private.super_ai1_e1b2_confirmations TO authenticated;\n"+c.catalog_sql(True)+"\nROLLBACK;")[0]
        self.assertFalse(altered["tables"][c.PREFIX+"confirmations"]["safe"])
        with self.assertRaises(RuntimeError):c.validate(altered,True)
        self.assertEqual(sql(c.catalog_sql(False))[0],before)
        self.assertEqual(sql(history),old_history)
        for role in ("anon","authenticated","service_role"):
            # Actual SELECT denial, not merely a structural ACL assertion.
            sql("BEGIN;\n"+data+"\nSET LOCAL ROLE "+role+"; SELECT count(*) FROM private.super_ai1_e1b2_confirmations; ROLLBACK;",False)
        # Test empty immutable ledger constraints and replay on synthetic
        # IDs, without any real RFQ, provider, session or business record.
        sql("BEGIN;\n"+data+r"""
        insert into private.super_ai1_e1b2_confirmations(
          operation_id,rfq_id,organization_id,actor_id,session_id,material_sha256,review_sha256,plan,expires_at)
        values('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002',
          '00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000004',
          '00000000-0000-4000-8000-000000000005',repeat('a',64),repeat('b',64),'[]'::jsonb,clock_timestamp()+interval '1 minute');
        insert into private.super_ai1_e1b2_verified_intents(
          operation_id,dispatch_id,correlation,payload_sha256,recipient_sha256,sender_sha256,subject_sha256)
        values('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000006',
          repeat('c',64),repeat('d',64),repeat('e',64),repeat('f',64),repeat('a',64));
        insert into private.super_ai1_e1b2_verified_events(event_id,dispatch_id,provider_id,event_sha256,occurred_at,event_kind,result)
        values('msg_synthetic','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000007',
          repeat('b',64),clock_timestamp(),'delivered','accepted');
        do $test$
        begin
          begin
            insert into private.super_ai1_e1b2_verified_events
            select * from private.super_ai1_e1b2_verified_events where event_id='msg_synthetic';
            raise exception 'expected replay denial';
          exception when unique_violation then null; end;
          begin
            update private.super_ai1_e1b2_verified_intents set delivery_outcome='forged';
            raise exception 'expected invalid outcome denial';
          exception when check_violation then null; end;
          begin
            update private.super_ai1_e1b2_verified_events set dispatch_id='00000000-0000-4000-8000-000000000099';
            raise exception 'expected unknown intent denial';
          exception when foreign_key_violation then null; end;
        end
        $test$;
        ROLLBACK;""")
        self.assertEqual(sql(c.catalog_sql(False))[0],before)
        self.assertEqual(sql(history),old_history)
        print("SUPER_AI1_E1B2_INERT_LEDGER_PASS: five empty private tables; exact source and constraints; ACL/RLS and actual read denial; legacy, data, and history preserved; rollback verified")

if __name__=="__main__":unittest.main()
