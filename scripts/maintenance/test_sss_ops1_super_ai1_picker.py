"""Exact historical picker recovery: no hosted connection from this test."""
import copy
import json
import os
import subprocess
import unittest
from pathlib import Path
import sss_ops1_runner as m
import sss_ops1_super_ai1_picker_adapter as a
from test_sss_ops1_super_ai1 import ENV,event

def fixture(present=False):
    return {"routines":{k:({"body":h,"owner":"postgres","definer":d,"volatility":v,
               "config":['search_path=""'],"auth":True,"anon":False,"public":False,
               "service":k.startswith("public."),
               "acl":"{postgres=X/postgres,authenticated=X/postgres"+(",service_role=X/postgres" if k.startswith("public.") else "")+"}"}
              if present else None) for k,(h,d,v) in a.ROUTINES.items()},
            "deps":{k:{"body":h,"owner":"postgres","definer":True,"acl":"fixture"} for k,h in a.DEPENDENCIES.items()},
            "relations":{k:{"owner":"postgres","rls":True,"acl":"fixture"} for k in a.TABLES},
            "counts":{"campaigns":0,"suppliers":0,"dispatches":0,"messages":0,"events":0,"queued":0,"queued_messages":0}}

class Picker(unittest.TestCase):
    def test_exact_source_and_scope(self):
        data=(m.ROOT/a.PATH).read_bytes()
        self.assertEqual(a.verify_file(data),data)
        with self.assertRaises(RuntimeError):a.verify_file(data+b"\n")
        cmd=m.dispatch_command(ENV,event(batch=a.BATCH))
        self.assertEqual((cmd["target"],cmd["sha"],cmd["_authorization"]),("staging",a.SOURCE_SHA,a.DISPATCH_AUTH))
        self.assertEqual(m.versions_for(a.BATCH),(a.VERSION,))
        a.expected_pending(cmd,{},[a.FILE])
        a.expected_pending(cmd,{a.VERSION:a.NAME},[])
        for bad in (cmd|{"target":"production"},cmd|{"sha":"b"*40},cmd|{"_authorization":m.DISPATCH_AUTH}):
            with self.assertRaises(RuntimeError):a.authorize(bad)
        with self.assertRaises(RuntimeError):m.parse_command(f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA}")
        with self.assertRaises(RuntimeError):a.expected_pending(cmd,{},["unexpected.sql"])
        for bad in ({"20261118093720":a.NAME},{a.VERSION:"other"},{"20260101000000":a.NAME}):
            with self.assertRaises(RuntimeError):a.installed(bad)

    def test_partial_drift_and_exact_postconditions(self):
        absent=fixture();present=fixture(True)
        self.assertFalse(a.snapshot({},absent)["installed"])
        expected=a.snapshot({a.VERSION:a.NAME},present)
        a.preserve(expected,expected)
        for key in a.ROUTINES:
            wrong=copy.deepcopy(absent);wrong["routines"][key]=present["routines"][key]
            with self.assertRaises(RuntimeError):a.snapshot({},wrong)
            for field,value in (("body","bad"),("anon",True),("public",True),("owner","other"),("config",None)):
                wrong=copy.deepcopy(present);wrong["routines"][key][field]=value
                with self.assertRaises(RuntimeError):a.snapshot({a.VERSION:a.NAME},wrong)
        for category,key,value in (("counts","queued",1),("relations",a.TABLES[0],None),("deps",next(iter(a.DEPENDENCIES)),None)):
            wrong=copy.deepcopy(absent);wrong[category][key]=value
            with self.assertRaises(RuntimeError):a.snapshot({},wrong)
        wrong=copy.deepcopy(expected);wrong["catalog"]["counts"]["events"]=1
        with self.assertRaises(RuntimeError):a.preserve(expected,wrong)

    @unittest.skipUnless(os.environ.get("SUPER_AI1_PICKER_LOCAL_TEST")=="1","disposable PostgreSQL only")
    def test_real_exact_restore_rollback(self):
        # The separate CI job starts and resets a disposable local Supabase.
        # Hardcode all connection parameters; ignore hosted env/credentials.
        env={"PATH":os.environ["PATH"],"HOME":os.environ["HOME"],"LC_ALL":"C","PGHOST":"127.0.0.1",
             "PGPORT":"54322","PGDATABASE":"postgres","PGUSER":"postgres","PGPASSWORD":"postgres",
             "PGSSLMODE":"disable","PGCONNECT_TIMEOUT":"5","PGOPTIONS":"-c statement_timeout=30000"}
        def sql(s):
            r=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1"],env=env,input=s,text=True,capture_output=True,timeout=50)
            self.assertEqual(r.returncode,0,"Disposable SQL failed")
            return [json.loads(l) for l in r.stdout.splitlines() if l.startswith("{")]
        before=sql(a.catalog_sql())[0]
        a.validate_catalog(before,True)
        history=sql("select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations;")[0]
        self.assertTrue(a.installed(history))
        # Simulate the missing five functions only inside a rolled-back local
        # transaction. The REAL migration ledger is not modified at all.
        drops=";\n".join("DROP FUNCTION "+k for k in
            sorted(a.ROUTINES,key=lambda n:0 if n.startswith("public.") else 1))+";\n"
        data=a.verify_file((m.ROOT/a.PATH).read_bytes()).decode("utf-8")
        rows=sql("BEGIN;\n"+drops+a.catalog_sql()+"\n"+data+"\n"+a.catalog_sql()+"\nROLLBACK;")
        self.assertEqual(len(rows),2)
        a.validate_catalog(rows[0],False);a.validate_catalog(rows[1],True)
        self.assertEqual(rows[1],before)
        self.assertEqual(sql(a.catalog_sql())[0],before)
        self.assertEqual(sql("select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations;")[0],history)
        print("SUPER_AI1_PICKER_RECOVERY_LOCAL_PASS: five functions, exact body/ACL, dependencies, rollback and unchanged history")

if __name__=="__main__":unittest.main()
