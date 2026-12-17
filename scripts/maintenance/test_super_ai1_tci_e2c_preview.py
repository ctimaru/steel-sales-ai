"""TCI.E.2.C.1: owner-only preview projection, isolated database only.

Positive reducer uses synthetic canonical-shaped data. No claim of authenticated
real-recipient browser acceptance; the core's public exposure is not part of C.1.
"""
import json
import os
import subprocess
import unittest
from pathlib import Path
import test_super_ai1_tci_rehearsal as tci
import test_super_ai1_tci_e1_admission as e1

ROOT=Path(__file__).resolve().parents[2]
SOURCE=tci.DOC/"commercial-preview-candidate.sql"
READER="private.super_ai1_tci_commercial_preview(uuid,uuid[])"
PAYLOAD="private.super_ai1_tci_preview_payload(uuid,uuid[],jsonb)"
SIGS=[READER,PAYLOAD]
FIXTURE=r"""
do $tci_preview_test$
declare
  rfq uuid:='00000000-0000-4000-8000-000000000001';
  a uuid:='00000000-0000-4000-8000-000000000002';
  b uuid:='00000000-0000-4000-8000-000000000003';
  c uuid:='00000000-0000-4000-8000-000000000004';
  p jsonb;
  out jsonb;
  bad jsonb;
  ids uuid[];
  n integer:=0;
begin
  p:=jsonb_build_object('rfqId',rfq,'title','Synthetic RFQ','buyerOrganizationName','Synthetic buyer',
    'materialSha256',repeat('a',64),'operationId',c,'revision',repeat('b',64),
    'recipients',jsonb_build_array(
       jsonb_build_object('id',b,'name','Synthetic B','email','sales@producer-b.invalid','token','forbidden'),
       jsonb_build_object('id',a,'name','Synthetic A','email','sales@producer-a.invalid')),
    'lines',jsonb_build_array(jsonb_build_object('position',1,'description','RHS 100x100x5',
      'standardCode','EN 10219','gradeCode','S355J2H','finishCode',null,'quantityMode','bars','quantity',40,
      'barLengthM',6,'weightKgM',28.82,'lineMeters',240,'lineTonnes',6.9168,'note',null,'target_eur_t',1234)));
  out:=private.super_ai1_tci_preview_payload(rfq,array[a,b],p);
  if out->>'contract'<>'tci-commercial-preview-v1' or out->>'mode'<>'read_only_preview'
    or out->'sendAllowed' is distinct from 'false'::jsonb or out->'confirmationAllowed' is distinct from 'false'::jsonb
    or out#>>'{recipients,0,email}'<>'sales@producer-a.invalid' or out#>>'{recipients,1,email}'<>'sales@producer-b.invalid'
    or out#>>'{lines,0,gradeCode}'<>'S355J2H'
    or out#>'{lines,0,quantity}' is distinct from '40'::jsonb
    or out#>'{lines,0,lineTonnes}' is distinct from '6.9168'::jsonb
    or out ?| array['operationId','revision','materialSha256']
    or (out#>'{recipients,1}') ? 'token'
    or (out#>'{lines,0}') ? 'target_eur_t'
  then raise exception 'invalid preview payload'; end if;
  if private.super_ai1_tci_preview_payload(rfq,array[b,a],p) is distinct from out
  then raise exception 'recipient order changed payload'; end if;
  for ids in select v from (values (array[a]),(array[a,c]),(array[a,a]),(array[a,null::uuid]),(array[]::uuid[])) q(v)
  loop
    begin
      perform private.super_ai1_tci_preview_payload(rfq,ids,p);
      raise exception 'invalid selection admitted';
    exception when insufficient_privilege or invalid_parameter_value then n:=n+1; end;
  end loop;
  for bad in select v from (values (p-'lines'),(jsonb_set(p,'{rfqId}',to_jsonb(c))),
    (jsonb_set(p,'{recipients,0,email}','"not-an-address"'::jsonb)),
    (jsonb_set(p,'{lines,0,quantity}','"forty"'::jsonb)),
    (jsonb_set(p,'{recipients,0,id}',to_jsonb(a))),
    (jsonb_set(p,'{lines,0,quantityMode}','"unknown"'::jsonb))) q(v)
  loop
    begin
      perform private.super_ai1_tci_preview_payload(rfq,array[a,b],bad);
      raise exception 'invalid projection admitted';
    exception when insufficient_privilege or invalid_parameter_value then n:=n+1; end;
  end loop;
  if n<>11 then raise exception 'negative case count mismatch'; end if;
  begin
    perform private.super_ai1_tci_commercial_preview(rfq,array[a,b]);
    raise exception 'sessionless reader admitted';
  exception when insufficient_privilege then null; end;
end
$tci_preview_test$;
"""
class Preview(unittest.TestCase):
    def test_exact_owner_only_candidate(self):
        s=SOURCE.read_text().lower()
        self.assertEqual(s.count("create function "),2)
        self.assertEqual(s.count("security invoker set search_path = ''"),2)
        self.assertEqual(s.count("from public,anon,authenticated,service_role;"),2)
        self.assertNotIn("create or replace",s)
        self.assertNotIn("grant execute",s)
        self.assertIn("projection := private.super_ai1_e1b2_review_projection(p_rfq)",s)
        self.assertIn("actual is distinct from expected",s)
        self.assertIn("'sendallowed',false,'confirmationallowed',false",s)
        for word in ("insert into","update public.","delete from","super_ai1_c1_prepare(","super_ai1_c1_confirm(","netcontact1_auto_review"):
            self.assertNotIn(word,s)

    @unittest.skipUnless(os.environ.get("SUPER_AI1_TCI_E2C_LOCAL_REHEARSAL")=="1","disposable CI only")
    def test_transactional_reader_contract(self):
        self.assertEqual(os.environ.get("CI"),"true")
        self.assertEqual(subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT/"candidate",text=True).strip(),tci.BASELINE)
        env={"PATH":os.environ["PATH"],"HOME":os.environ["HOME"],"LC_ALL":"C",
             "PGHOST":"127.0.0.1","PGPORT":"54322","PGDATABASE":"postgres","PGUSER":"postgres",
             "PGPASSWORD":"postgres","PGSSLMODE":"disable","PGCONNECT_TIMEOUT":"5",
             "PGOPTIONS":"-c lock_timeout=1500 -c statement_timeout=90000 -c timezone=UTC"}
        def query(sql):
            p=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1"],
                env=env,input=sql,text=True,capture_output=True,timeout=120)
            self.assertEqual(p.returncode,0,p.stderr[-1800:])
            return p.stdout.strip()
        def snapshot():
            return json.loads(query("BEGIN READ ONLY;\n"+e1.catalog()+"\nROLLBACK;"))
        before=snapshot()
        self.assertEqual(before["auth_users"],0)
        self.assertEqual(query("select to_regprocedure('private.super_ai1_e1b2_review_projection(uuid)') is not null and to_regprocedure('private.super_ai1_c1_require_admission(uuid,text,boolean)') is not null;"),"t")
        for sig in SIGS:self.assertEqual(query("select to_regprocedure('"+sig+"') is null;"),"t")
        acl="select bool_and(not p.prosecdef and pg_get_userbyid(p.proowner)='postgres' and p.proconfig=array['search_path=\"\"'] and p.proacl::text='{postgres=X/postgres}' and not has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute')) and count(*)=2 from pg_proc p where p.oid in ("+",".join("to_regprocedure('"+s+"')" for s in SIGS)+");"
        out=query("BEGIN;\n"+SOURCE.read_text()+"\n"+acl+"\n"+FIXTURE+"\nROLLBACK;")
        self.assertEqual(out,"t")
        self.assertEqual(snapshot(),before)
        for sig in SIGS:self.assertEqual(query("select to_regprocedure('"+sig+"') is null;"),"t")
        print("TCI_E2C_READER_PASS: synthetic preview payload; 11 invalid input/projection cases, sessionless denial, owner-only ACL, full rollback. Authenticated integration remains a separate gate.")

if __name__=="__main__":unittest.main()
