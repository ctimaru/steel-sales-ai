import json
import os
import subprocess
import unittest
import sss_ops1_network_inventory as m

def snapshot():
    return dict(schema=1,history_count=5,
        versions={v:dict(entries=0,name=None) for v in m.MIGRATIONS},
        relations={t:dict(present=False,acl_ok=False) for t in (m.GEO_LEDGER,*m.DE_TABLES,*m.EU_TABLES)},
        routines={f:dict(present=False,acl_ok=False,body_md5=None) for f in (m.GEO_CLAIM,*m.DE_ROUTINES,*m.EU_ROUTINES)},
        geo_policy_constraint=m.GEO_OLD_CHECK)

def set_geo(s,installed=False):
    s["routines"][m.GEO_CLAIM]=dict(present=True,acl_ok=True,body_md5=m.GEO_NEW if installed else m.GEO_OLD)
    s["geo_policy_constraint"]=m.GEO_NEW_CHECK if installed else m.GEO_OLD_CHECK
    if installed:install(s,["20261203124402"],[m.GEO_LEDGER],[])

def install(s,versions,tables,routines):
    for v in versions:s["versions"][v]=dict(entries=1,name=m.MIGRATIONS[v][0])
    for t in tables:s["relations"][t]=dict(present=True,acl_ok=True)
    for f in routines:s["routines"][f]=dict(present=True,acl_ok=True,body_md5="a"*32)

class Inventory(unittest.TestCase):
    def test_exact_pins(self):
        m.verify_checkout()

    def test_missing_and_dependency(self):
        s=snapshot();set_geo(s)
        a=m.report(s,"production")
        self.assertFalse(a["apply_authorized"])
        self.assertEqual(a["batches"]["geo4-c1"]["state"],"missing")
        self.assertEqual(a["batches"]["de-auto1-b-c2"]["state"],"missing")
        self.assertEqual(a["batches"]["eu-engine1-c1"]["state"],"blocked_dependency")

    def test_already_installed(self):
        s=snapshot();set_geo(s,True)
        install(s,["20261202140313","20261202142311"],m.DE_TABLES,m.DE_ROUTINES)
        a=m.report(s,"staging")["batches"]
        self.assertEqual(a["geo4-c1"]["state"],"installed_structure")
        self.assertEqual(a["de-auto1-b-c2"]["state"],"installed_structure")
        self.assertEqual(a["eu-engine1-c1"]["state"],"missing")
        install(s,["20261204091029"],m.EU_TABLES,m.EU_ROUTINES)
        self.assertEqual(m.report(s,"staging")["batches"]["eu-engine1-c1"]["state"],"installed_structure")

    def test_partial_history_acl_and_geo_drift(self):
        s=snapshot();set_geo(s,True)
        install(s,["20261202140313"],m.DE_TABLES,m.DE_ROUTINES)
        self.assertEqual(m.report(s,"staging")["batches"]["de-auto1-b-c2"]["state"],"drift")
        s["versions"]["20261202140313"]["name"]="wrong_name"
        self.assertEqual(m.report(s,"staging")["batches"]["de-auto1-b-c2"]["versions"]["20261202140313"],"collision")
        s["relations"][m.GEO_LEDGER]["acl_ok"]=False
        self.assertEqual(m.report(s,"staging")["batches"]["geo4-c1"]["state"],"drift")
        s["relations"][m.GEO_LEDGER]["acl_ok"]=True
        s["routines"][m.GEO_CLAIM]["body_md5"]="b"*32
        self.assertEqual(m.report(s,"staging")["batches"]["geo4-c1"]["state"],"drift")
        install(s,["20261204091029"],m.EU_TABLES,m.EU_ROUTINES)
        self.assertEqual(m.report(s,"staging")["batches"]["eu-engine1-c1"]["state"],"drift")

    def test_reject_incomplete_or_unexpected_data(self):
        s=snapshot()
        for bad in [{**s,"sql":"select 1"}, {**s,"versions":{}}, {**s,"history_count":-1}, {**s,"schema":True}]:
            with self.assertRaises(ValueError):m.report(bad,"staging")
        with self.assertRaises(ValueError):m.report(s,"other")

@unittest.skipUnless(os.environ.get("OPS1_NETWORK_LOCAL_TEST")=="1","Disposable PostgreSQL test only")
class LocalCatalog(unittest.TestCase):
    def test_real_metadata_query_read_only(self):
        env={k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL") if k in os.environ}
        env.update(PGHOST="127.0.0.1",PGPORT="5432",PGUSER="postgres",PGPASSWORD="local_test_only",PGDATABASE="postgres",PGSSLMODE="disable")
        def psql(sql):
            return subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1"],input=sql,text=True,
                stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env,check=True,timeout=25).stdout.strip()
        psql("""create schema private; create schema supabase_migrations;
        create role anon; create role authenticated; create role service_role;
        create table supabase_migrations.schema_migrations(version text primary key,name text);
        create table private.net_de_overture_leads(id int primary key);
        alter table private.net_de_overture_leads enable row level security;
        create function private.net_de_overture1_reconcile(text[]) returns int
          language sql security invoker set search_path='' as 'select 1';
        revoke all on function private.net_de_overture1_reconcile(text[]) from public,anon,authenticated,service_role;
        insert into supabase_migrations.schema_migrations values ('20261202140313','net_de_auto1_private_intake');
        """)
        before=psql("select count(*) from supabase_migrations.schema_migrations;")
        s=json.loads(psql("BEGIN READ ONLY;\n"+m.SQL.read_text()+"\nROLLBACK;"))
        self.assertEqual(before,psql("select count(*) from supabase_migrations.schema_migrations;"))
        self.assertTrue(s["relations"][m.DE_TABLES[0]]["acl_ok"])
        self.assertTrue(s["routines"][m.DE_ROUTINES[0]]["acl_ok"])
        self.assertEqual(m.report(s,"staging")["batches"]["de-auto1-b-c2"]["state"],"drift")
        psql("grant select on private.net_de_overture_leads to anon;")
        s=json.loads(psql("BEGIN READ ONLY;\n"+m.SQL.read_text()+"\nROLLBACK;"))
        self.assertFalse(s["relations"][m.DE_TABLES[0]]["acl_ok"])
        self.assertEqual(m.report(s,"staging")["batches"]["eu-engine1-c1"]["state"],"blocked_dependency")
        print("OPS1.E1 LOCAL INVENTORY PASS: actual catalog, read-only transaction, partial history and unsafe ACL detected")

if __name__=="__main__":unittest.main()
