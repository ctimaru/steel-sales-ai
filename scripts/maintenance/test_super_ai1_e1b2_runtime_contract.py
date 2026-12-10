"""Pure contract regressions; no credentials, no database, no release."""
import copy
import hashlib
import unittest
import super_ai1_e1b2_runtime_contract as c

def source():
    statements=[]
    for name,args in c.SIGNATURES.items():
        args=", ".join("p"+str(i)+" "+t.replace("timestamp with time zone","timestamptz")
                       for i,t in enumerate(args.split(", ")) if t)
        statements.append(f"create function private.{c.PREFIX}{name}({args}) returns text language sql stable security invoker set search_path='' as $$ select 'fixture'::text; $$;")
    return ("\n".join(statements)+"\n").encode()

def expected(data):
    return c.expected_routines(data,hashlib.sha256(data).hexdigest())

def snapshot(e,present=False):
    routine=dict(body="a"*32,definition="b"*32,owner="postgres",kind="f",
                 set_returning=False,external_acl=False,external_execute=False,
                 definer=False,returns="trigger",config=['search_path=""'],
                 volatility="v",strict=False,language="plpgsql")
    runtime={c.STAMP:routine}
    if present:
        for sig,meta in e.items():
            r=dict(routine,**meta)
            r["config"]=['search_path=""']
            runtime[sig]=r
    storage=dict(target_ok=True,tables={n:dict(safe=True,columns="a",constraints="b",indexes="c",
                    triggers=["CREATE TRIGGER "+c.ledger.STAMP+" BEFORE UPDATE"] if n.endswith("delivery_claims") else []) for n in c.ledger.TABLES},
                 routines={k:dict(safe=True,hash="a"*32) for k in runtime},
                 dependencies={n:dict(owner="postgres",rls=True,id_type="uuid",id_pk=True) for n in
                               ["buyer_rfq_campaigns","buyer_rfq_suppliers","buyer_rfq_dispatches"]},
                 counts=dict(queued=0,queued_messages=0,campaigns=0,suppliers=0,dispatches=0,messages=0,events=0),
                 legacy_hash="c"*32,rows={n:0 for n in c.ledger.TABLES})
    return dict(storage_version=1,runtime=runtime,storage=storage,legacy_all="a"*32,buyer_triggers="b"*32)

class RuntimeContract(unittest.TestCase):
    def setUp(self):
        self.data=source()
        self.exp=expected(self.data)
        self.before=snapshot(self.exp)
        self.after=snapshot(self.exp,True)
    def test_exact_package(self):
        self.assertEqual(len(self.exp),24)
        with self.assertRaises(RuntimeError): c.expected_routines(self.data,"0"*64)
        with self.assertRaises(RuntimeError): expected(self.data.replace(b"p0 uuid",b"p0 text",1))
        with self.assertRaises(RuntimeError): expected(self.data+b"grant execute on function private.f() to authenticated;")
        with self.assertRaises(RuntimeError): expected(self.data+b"create table public.f(i int);")
        with self.assertRaises(RuntimeError): expected(self.data+b"create function public.super_ai1_e1b2_other() returns int language sql as $$ select 1; $$;")
    def test_transition(self):
        self.assertIs(c.validate(self.before,self.exp,False),self.before)
        self.assertIs(c.validate(self.after,self.exp,True),self.after)
        c.preserve(self.before,self.after)
    def test_partial_and_acl(self):
        r=copy.deepcopy(self.after);key=next(iter(self.exp))
        del r["runtime"][key]
        with self.assertRaises(RuntimeError):c.validate(r,self.exp,True)
        for k,v in [("external_execute",True),("external_acl",True),("body","d"*32),("definer",True),("config",["search_path=public"])]:
            r=copy.deepcopy(self.after);r["runtime"][key][k]=v
            with self.assertRaises(RuntimeError):c.validate(r,self.exp,True)
    def test_preservation(self):
        for k,v in [("legacy_all","e"*32),("buyer_triggers","e"*32),("storage_version",0)]:
            r=copy.deepcopy(self.after);r[k]=v
            with self.assertRaises(RuntimeError):c.preserve(self.before,r)
        r=copy.deepcopy(self.after);r["storage"]["counts"]["events"]=1
        with self.assertRaises(RuntimeError):c.preserve(self.before,r)
        r=copy.deepcopy(self.after);r["runtime"][c.STAMP]["definition"]="d"*32
        with self.assertRaises(RuntimeError):c.preserve(self.before,r)
    def test_catalog_is_read_only(self):
        q=c.catalog_sql()
        self.assertTrue(q.startswith("SELECT jsonb_build_object"))
        self.assertIn("pg_proc",q);self.assertIn("20261209195316",q)
        self.assertNotIn("CREATE FUNCTION",q)
if __name__=="__main__":unittest.main()
