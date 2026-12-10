"""Frozen source acceptance. Uses only the disposable local Supabase CLI."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import unittest
import super_ai1_e1b2_runtime_contract as c

VERSION="20261210153524"
NAME="super_ai1_e1b2c52_private_runtime"
FILE=VERSION+"_"+NAME+".sql"
PATH="supabase/staging-only/migrations/"+FILE
BLOB="6d3def54c55cd6a2a541bda1d01c21882d1c5ad2"
DIGEST="1360ce1ef34c40e7adfbb3958b458fff592a8df5d3b2222c1498613d204e3044"
ROOT=c.ledger.ROOT

def frozen():
    data=(ROOT/PATH).read_bytes()
    c.require(c.ledger.git_blob(data)==BLOB and hashlib.sha256(data).hexdigest()==DIGEST,
              "Frozen source package changed")
    c.require(not (ROOT/"supabase"/"migrations"/FILE).exists(),
              "Private runtime must never be in default production migrations")
    return data

class SourceAcceptance(unittest.TestCase):
    def test_exact_frozen_source(self):
        data=frozen()
        self.assertEqual(len(data),82981)
        self.assertEqual(len(c.expected_routines(data,DIGEST)),24)

    @unittest.skipUnless(os.environ.get("SUPER_AI1_RUNTIME_SOURCE_LOCAL_TEST")=="1",
                         "explicit disposable local database only")
    def test_disposable_catalog_rollback(self):
        env={"PATH":os.environ["PATH"],"HOME":os.environ["HOME"],"LC_ALL":"C",
             "PGHOST":"127.0.0.1","PGPORT":"54322","PGDATABASE":"postgres",
             "PGUSER":"postgres","PGPASSWORD":"postgres","PGSSLMODE":"disable",
             "PGCONNECT_TIMEOUT":"5","PGOPTIONS":"-c lock_timeout=1500 -c statement_timeout=60000"}
        def query(sql,ok=True):
            r=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1",
                              "-v","VERBOSITY=sqlstate"],env=env,input=sql,text=True,
                             capture_output=True,timeout=90)
            if ok:self.assertEqual(r.returncode,0,r.stderr[:700])
            else:self.assertNotEqual(r.returncode,0)
            return r.stdout
        def read(sql):
            return json.loads(query("BEGIN READ ONLY;\n"+sql+"\nROLLBACK;").strip())
        # Match only the three known, already verified local/staging ACL
        # discrepancies. No fixture, user data or history write here.
        dep=["private.netpro1b_allowed_for(uuid,text,text)",
             "private.netpro1b_europe_country(text)",
             "private.netpro1b_module_role(text)"]
        q="select jsonb_agg(has_function_privilege('service_role',to_regprocedure(s),'execute') order by s) from unnest(array["+(",".join("'"+s+"'" for s in dep))+"]) s;"
        actual=read(q)
        self.assertIn(actual,([True]*3,[False]*3))
        if actual==[True]*3:
            query("BEGIN;\nREVOKE EXECUTE ON FUNCTION "+",".join(dep)+" FROM service_role;\nCOMMIT;")
        self.assertEqual(read(q),[False]*3)
        data=frozen()
        exp=c.expected_routines(data,DIGEST)
        history_sql="select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations;"
        history=read(history_sql)
        self.assertEqual(history.get("20261209195316"),"super_ai1_e1b2c52_inert_ledger")
        self.assertNotIn(VERSION,history)
        before=c.validate(read(c.catalog_sql()),exp,False)
        def rehearsal():
            out=query("BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode()+
                      "\n"+c.catalog_sql()+"\nROLLBACK;\n")
            rows=c.ledger.parse_rows(out)
            self.assertEqual(len(rows),1)
            result=c.validate(rows[0],exp,True)
            c.preserve(before,result)
            self.assertEqual(read(c.catalog_sql()),before)
            self.assertEqual(read(history_sql),history)
            return result
        first=rehearsal()
        self.assertEqual(first,rehearsal())
        print("E1B2_RUNTIME_FROZEN_ROLLBACK_PASS: exact 24+stamp routines, owner-only ACL, catalog and CLI history preserved across two independent rehearsals")
if __name__=="__main__":unittest.main()
