"""Independent A4.4 frozen-source acceptance; local-only CLI, no hosted keys."""
import copy
import hashlib
import json
import os
from pathlib import Path
import subprocess
import unittest
import super_ai1_e1b2_cutover_contract as c

PREREQUISITES={
 "20261209195316":"super_ai1_e1b2c52_inert_ledger",
 "20261210153524":"super_ai1_e1b2c52_private_runtime"
}
LOCAL_BASE="d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f"
class SourceAcceptance(unittest.TestCase):
    def test_exact_frozen_inventory(self):
        data=c.frozen()
        before,after=c.inventory(),c.expected(data)
        self.assertEqual(len(before),49);self.assertEqual(len(after),49)
        self.assertEqual(sum(v is None for v in before.values()),22)
        self.assertEqual(len(c.TRIGGERS),11)
        for sig,v in before.items():
            if v is not None:
                self.assertEqual({k:v[k] for k in v if k!="body"},{k:after[sig][k] for k in v if k!="body"})
                self.assertNotEqual(v["body"],after[sig]["body"])
        self.assertEqual(sum(v["service_role"] for sig,v in after.items() if before[sig] is None),0)
        self.assertTrue(all(not v["definer"] for sig,v in after.items() if sig.startswith("public.") and before[sig] is None))
        with self.assertRaises(RuntimeError):c.verify_file(data+b"\n")

    @unittest.skipUnless(os.environ.get("SUPER_AI1_CUTOVER_SOURCE_LOCAL_TEST")=="1",
                         "explicit disposable local database only")
    def test_selective_cli_and_rollback(self):
        self.assertEqual(os.environ.get("CI"),"true")
        root=c.ROOT
        candidate=root/"candidate"
        self.assertEqual(candidate.name,"candidate")
        self.assertEqual(subprocess.check_output(["git","rev-parse","HEAD"],cwd=candidate,text=True).strip(),LOCAL_BASE)
        env={"PATH":os.environ["PATH"],"HOME":os.environ["HOME"],"LC_ALL":"C",
             "PGHOST":"127.0.0.1","PGPORT":"54322","PGDATABASE":"postgres",
             "PGUSER":"postgres","PGPASSWORD":"postgres","PGSSLMODE":"disable",
             "PGCONNECT_TIMEOUT":"5","PGOPTIONS":"-c lock_timeout=1500 -c statement_timeout=90000"}
        def query(sql,ok=True):
            r=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1",
                              "-v","VERBOSITY=sqlstate"],env=env,input=sql,text=True,
                              capture_output=True,timeout=120)
            if ok:self.assertEqual(r.returncode,0,r.stderr[:700])
            else:self.assertNotEqual(r.returncode,0)
            return r.stdout if ok else r.stderr
        def read(sql):
            return json.loads(query("BEGIN READ ONLY;\n"+sql+"\nROLLBACK;").strip())
        history_sql="select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations;"
        def history():return read(history_sql)
        # The CLI requires already-applied versions to remain represented by
        # their actual local files. Keep exact prerequisites until all pushes
        # finish; do not repair history or create synthetic placeholders here.
        retained=[]
        self.addCleanup(lambda: [p.unlink(missing_ok=True) for p in retained])
        def local_install(files):
            before=history()
            paths=[]
            try:
                for name,data in files.items():
                    dest=candidate/"supabase"/"migrations"/name
                    self.assertFalse(dest.exists())
                    self.assertNotIn(name[:14],before)
                    dest.write_bytes(data);paths.append(dest);retained.append(dest)
                run=subprocess.run(["supabase","db","push","--local","--include-all","--yes"],
                        cwd=candidate,env={"PATH":env["PATH"],"HOME":env["HOME"],"LC_ALL":"C"},
                        text=True,capture_output=True,timeout=180)
                self.assertEqual(run.returncode,0,run.stderr[-1200:])
                self.assertEqual(history(),{**before,**{n[:14]:n[15:-4] for n in files}})
            except Exception:
                for p in paths:p.unlink(missing_ok=True)
                raise
        self.assertEqual(read("select to_jsonb(current_database()='postgres' and current_user='postgres' and session_user='postgres' and (select count(*) from auth.users)=0 and to_regclass('private.super_ai1_c1_admissions') is null);"),True)
        h=history()
        self.assertEqual(h.get("20261204100919"),"rfqh6_assisted_delivery")
        self.assertEqual(h.get("20261118091500"),"distinta2_supplier_picker")
        # Same three known disposable-only grant discrepancies as the accepted
        # B2 and A4.4 fixtures. Never run this normalization against hosting.
        dep=["private.netpro1b_allowed_for(uuid,text,text)","private.netpro1b_europe_country(text)","private.netpro1b_module_role(text)"]
        q="select jsonb_agg(has_function_privilege('service_role',to_regprocedure(s),'execute') order by s) from unnest(array["+(",".join(c.lit(s) for s in dep))+"]) s;"
        actual=read(q);self.assertIn(actual,([True]*3,[False]*3))
        if actual==[True]*3:query("BEGIN;\nREVOKE EXECUTE ON FUNCTION "+",".join(dep)+" FROM service_role;\nCOMMIT;")
        self.assertEqual(read(q),[False]*3)
        prerequisites={}
        for version,name in PREREQUISITES.items():
            filename=version+"_"+name+".sql"
            prerequisites[filename]=(root/"supabase"/"staging-only"/"migrations"/filename).read_bytes()
        self.assertEqual(hashlib.sha256(prerequisites["20261209195316_super_ai1_e1b2c52_inert_ledger.sql"]).hexdigest(),"5e0951a172c493a1e2456d8dd6821c76ead20fc526195af69b95fd4840eba11e")
        self.assertEqual(hashlib.sha256(prerequisites["20261210153524_super_ai1_e1b2c52_private_runtime.sql"]).hexdigest(),c.CORE_DIGEST)
        local_install(prerequisites)
        data=c.frozen();baseline_history=history()
        before=c.validate(read(c.catalog_sql(False)),data,False)
        def rehearse():
            out=query("BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+data.decode()+"\n"+c.catalog_sql(True)+"\nROLLBACK;\n")
            rows=c.runtime.ledger.parse_rows(out);self.assertEqual(len(rows),1)
            after=c.validate(rows[0],data,True);c.preserve(before,after)
            self.assertEqual(read(c.catalog_sql(False)),before)
            self.assertEqual(history(),baseline_history)
            return after
        first=rehearse();self.assertEqual(first,rehearse())
        print("E1B2_A44_FROZEN_ROLLBACK_PASS: two exact rehearsals, 49 routines, 11 triggers, closed state and 25 core unchanged")
        local_install({c.FILE:data})
        actual=c.validate(read(c.catalog_sql(True)),data,True);c.preserve(before,actual)
        self.assertEqual(actual,first)
        self.assertEqual(history(),{**baseline_history,c.VERSION:c.NAME})
        self.assertIn("55000",query("BEGIN;\n"+data.decode()+"\nROLLBACK;",ok=False))
        self.assertEqual(read(c.catalog_sql(True)),actual)
        print("E1B2_A44_SELECTIVE_CLI_PASS: one immutable migration recorded, exact catalog equals rehearsal, replay denied, no commercial delta")

if __name__=="__main__":unittest.main()
