"""TCI.E.1 candidate only: disposable PostgreSQL, exact source and relational denial tests."""
import json
import os
import re
import subprocess
import unittest
from pathlib import Path
import test_super_ai1_tci_rehearsal as tci

ROOT = Path(__file__).resolve().parents[2]
SOURCE = tci.DOC / "admission-candidate.sql"
HELPER = "private.super_ai1_tci_auto_company_contact(uuid,uuid,text)"
TARGETS = dict(tci.FROZEN)
OLD_PREDICATE = re.compile(
    r"and c\.verification_status='verified'\s+and c\.privacy_reviewed_at is not null and c\.privacy_reviewed_by is not null"
)
NEW_PREDICATE = (
    "and ((c.verification_status='verified' and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is not null)\n"
    "        or private.super_ai1_tci_auto_company_contact({args}))"
)
def updated_definition(sig, text):
    args = ("p_company_id,b.network_contact_id,b.email"
            if ".super_ai1_e1b2_producer_eligible_at(" in sig
            else "nc.id,best.network_contact_id,best.email")
    result, count = OLD_PREDICATE.subn(NEW_PREDICATE.format(args=args), text)
    if count != 1:
        raise AssertionError("Unexpected original contact predicate: " + sig)
    return result

def literal(text):
    return "'" + text.replace("'", "''") + "'"

def catalog():
    targets = ",".join(literal(s) for s in sorted([*TARGETS,HELPER]))
    return """select jsonb_build_object(
      'targets',(select jsonb_object_agg(v.sig,case when p.oid is null then null else jsonb_build_object(
        'definition',pg_get_functiondef(p.oid),'body',md5(p.prosrc),
        'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
        'acl',p.proacl::text,'volatility',p.provolatile::text,'config',p.proconfig,
        'anon',has_function_privilege('anon',p.oid,'execute'),
        'authenticated',has_function_privilege('authenticated',p.oid,'execute'),
        'service',has_function_privilege('service_role',p.oid,'execute')) end)
        from unnest(array["""+targets+"""]) v(sig) left join pg_proc p on p.oid=to_regprocedure(v.sig)),
      'unaffected',(select md5(coalesce(string_agg(n.nspname||'.'||p.proname||':'||pg_get_functiondef(p.oid)||':'||coalesce(p.proacl::text,''),'|' order by n.nspname,p.proname,oidvectortypes(p.proargtypes)),'')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where p.prokind='f' and n.nspname in ('private','public','rfqh_secure','rfqh_assisted_private')
        and p.oid not in(select to_regprocedure(s) from unnest(array["""+targets+"""]) s where to_regprocedure(s) is not null)),
      'triggers',(select md5(coalesce(string_agg(pg_get_triggerdef(t.oid)||':'||t.tgenabled::text,'|' order by t.oid),'')) from pg_trigger t where not t.tgisinternal),
      'policies',(select md5(coalesce(string_agg(to_jsonb(p)::text,'|' order by p.schemaname,p.tablename,p.policyname),'')) from pg_policies p),
      'history',(select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations),
      'auth_users',(select count(*) from auth.users),
      'counts',jsonb_build_array(
        (select count(*) from public.network_companies),
        (select count(*) from public.network_contacts),
        (select count(*) from public.network_data_assertions),
        (select count(*) from public.network_data_governance_events),
        (select count(*) from private.netcontact1_verified_company_mailboxes),
        (select count(*) from public.buyer_rfq_campaigns),
        (select count(*) from public.buyer_rfq_suppliers),
        (select count(*) from private.super_ai1_c1_admissions),
        (select count(*) from industrial_service_private.pilot_admissions),
        (select count(*) from rfqh_assisted_private.transport_intents),
        (select count(*) from public.buyer_rfq_dispatches where status='queued'),
        (select count(*) from public.buyer_rfq_dispatch_messages where status='queued'))
    );"""

# Synthetic .invalid names only. The canonical verifier is a trusted service
# attestation writer, not a crawler. This exercises the relational contract
# without asserting that any real mailbox is reachable or sending any email.
FIXTURE = r"""
do $tci_e1$
declare
  x record;
  v jsonb; s jsonb; a jsonb; contact_id uuid; good uuid; cgood constant uuid:='b0000000-0000-4000-8000-0000000000e1';
  good_email constant text:='sales@tci-e1-official.invalid';
  good_source constant text:='https://tci-e1-official.invalid/contact';
  old_verified timestamptz;
  old_reviewed timestamptz;
  old_expires timestamptz;
  passed integer:=0;
begin
  if (select count(*) from auth.users)<>0
     or (select count(*) from private.netcontact1_verified_company_mailboxes)<>0
     or (select count(*) from private.super_ai1_c1_admissions)<>0
     or (select count(*) from industrial_service_private.pilot_admissions)<>0
  then raise exception 'not an empty disposable TCI fixture'; end if;
  for x in select * from (values
    (cgood,'tci-e1-official.invalid',good_email,good_source,true),
    ('b0000000-0000-4000-8000-0000000000e2'::uuid,'tci-e1-third.invalid','sales@tci-e1-third.invalid','https://association.invalid/contact',false),
    ('b0000000-0000-4000-8000-0000000000e3'::uuid,'tci-e1-person.invalid','mario.rossi@tci-e1-person.invalid','https://tci-e1-person.invalid/contact',false),
    ('b0000000-0000-4000-8000-0000000000e4'::uuid,'tci-e1-privacy.invalid','info@tci-e1-privacy.invalid','https://tci-e1-privacy.invalid/privacy',false),
    ('b0000000-0000-4000-8000-0000000000e5'::uuid,'tci-e1-query.invalid','sales@tci-e1-query.invalid','https://tci-e1-query.invalid/about?next=/contact',false),
    ('b0000000-0000-4000-8000-0000000000e6'::uuid,'tci-e1-tubes.invalid','tubi@tci-e1-tubes.invalid','https://tci-e1-tubes.invalid/it/contatti/',true)
  ) as t(cid,domain,email,source,expected)
  loop
    insert into public.network_companies(id,legal_name,country_code,website_domain,website_url,publication_status)
      values(x.cid,'Synthetic TCI E1 '||x.domain,'IT',x.domain,'https://'||x.domain,'published');
    v:=private.netcontact1_verify_company_mailbox(x.cid,x.email,x.source);
    s:=private.netcontact1_stage_verified_company_mailbox(x.cid,x.email);
    if v->>'status' is distinct from 'verified' or s->>'status' is distinct from 'staged'
      then raise exception 'fixture staging mismatch'; end if;
    contact_id:=(s->>'contact_id')::uuid;
    if private.super_ai1_tci_auto_company_contact(x.cid,contact_id,x.email) is distinct from false
      then raise exception 'pending review unexpectedly admitted'; end if;
    if x.cid=cgood then good:=contact_id; end if;
  end loop;
  a:=private.netcontact1_auto_review_verified_company_mailboxes(6,'IT',false);
  if (a->>'eligible_total')::integer is distinct from 6 then raise exception 'unexpected review scope'; end if;
  a:=private.netcontact1_auto_review_verified_company_mailboxes(6,'IT',true);
  if (a->>'published')::integer is distinct from 6 then raise exception 'fixture review incomplete'; end if;
  for x in
    select nc.id,nc.company_id,nc.email,nc.company_id in (cgood,'b0000000-0000-4000-8000-0000000000e6'::uuid) expected
    from public.network_contacts nc where nc.company_id in
      (cgood,'b0000000-0000-4000-8000-0000000000e2','b0000000-0000-4000-8000-0000000000e3',
       'b0000000-0000-4000-8000-0000000000e4','b0000000-0000-4000-8000-0000000000e5','b0000000-0000-4000-8000-0000000000e6')
  loop
    if private.super_ai1_tci_auto_company_contact(x.company_id,x.id,x.email) is distinct from x.expected
      then raise exception 'first-party/third-party/personal/privacy/path qualification mismatch: %',x.company_id; end if;
    passed:=passed+1;
  end loop;
  if passed<>6 then raise exception 'fixture cardinality'; end if;
  if private.super_ai1_tci_auto_company_contact(cgood,good,'other@tci-e1-official.invalid')
     or private.super_ai1_tci_auto_company_contact('b0000000-0000-4000-8000-0000000000e2',good,good_email)
     or private.super_ai1_tci_auto_company_contact(cgood,null,good_email)
     or private.super_ai1_tci_auto_company_contact(cgood,good,null)
    then raise exception 'wrong recipient or company admitted'; end if;
  insert into public.buyer_rfq_email_suppressions(email_normalized,reason) values(good_email,'hard_bounce');
  if private.super_ai1_tci_auto_company_contact(cgood,good,good_email) then raise exception 'suppressed mailbox admitted'; end if;
  delete from public.buyer_rfq_email_suppressions where email_normalized=good_email;
  select verified_at into old_verified from private.netcontact1_verified_company_mailboxes where company_id=cgood and email=good_email;
  update private.netcontact1_verified_company_mailboxes set verified_at=now()-interval '13 months' where company_id=cgood and email=good_email;
  if private.super_ai1_tci_auto_company_contact(cgood,good,good_email) then raise exception 'stale evidence admitted'; end if;
  update private.netcontact1_verified_company_mailboxes set verified_at=old_verified where company_id=cgood and email=good_email;
  select privacy_reviewed_at,privacy_review_expires_at into old_reviewed,old_expires from public.network_contacts where id=good;
  update public.network_contacts set privacy_reviewed_at=now()-interval '2 days',privacy_review_expires_at=now()-interval '1 day' where id=good;
  if private.super_ai1_tci_auto_company_contact(cgood,good,good_email) then raise exception 'expired review admitted'; end if;
  update public.network_contacts set privacy_reviewed_at=old_reviewed,privacy_review_expires_at=old_expires where id=good;
  update public.network_contacts set privacy_review_expires_at=old_expires-interval '1 day' where id=good;
  if private.super_ai1_tci_auto_company_contact(cgood,good,good_email) then raise exception 'mismatched governance event admitted'; end if;
  update public.network_contacts set privacy_review_expires_at=old_expires where id=good;
  if private.super_ai1_tci_auto_company_contact(cgood,good,good_email) is distinct from true
    then raise exception 'positive contact not restored'; end if;
  -- A fresh evidence assertion does not silently transfer an older approval.
  v:=private.netcontact1_verify_company_mailbox(cgood,good_email,good_source);
  if private.super_ai1_tci_auto_company_contact(cgood,good,good_email) then raise exception 'changed assertion admitted'; end if;
  a:=private.netcontact1_revoke_company_mailbox(cgood,good_email,'disposable test');
  if a->>'status' is distinct from 'revoked'
     or private.super_ai1_tci_auto_company_contact(cgood,good,good_email)
    then raise exception 'revoked mailbox admitted'; end if;
  if exists(select 1 from public.network_contacts where id=good and
            (verification_status='verified' or privacy_reviewed_by is not null))
    then raise exception 'fabricated human/verification state'; end if;
  if exists(select 1 from public.buyer_rfq_dispatches where status='queued')
     or exists(select 1 from public.buyer_rfq_dispatch_messages where status='queued')
     or exists(select 1 from rfqh_assisted_private.transport_intents)
    then raise exception 'unexpected transport'; end if;
end
$tci_e1$;
"""

class AdmissionRehearsal(unittest.TestCase):
    def test_candidate_scope(self):
        source=SOURCE.read_text()
        self.assertEqual(len(re.findall(r"create or replace function\s+private\.",source,re.I)),3)
        self.assertEqual(len(re.findall(r"create function\s+private\.super_ai1_tci_auto_company_contact\(",source,re.I)),1)
        self.assertNotRegex(source.lower(),r"create (or replace )?function public\.")
        self.assertIn("from public,anon,authenticated,service_role;",source)
        self.assertNotRegex(source.lower(),r"\bgrant execute\b")
        self.assertNotIn("update public.network_contacts",source.lower())

    @unittest.skipUnless(os.environ.get("SUPER_AI1_TCI_E1_LOCAL_REHEARSAL")=="1","disposable CI only")
    def test_relational_contract_and_exact_consumer_delta(self):
        self.assertEqual(os.environ.get("CI"),"true")
        self.assertEqual(subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT/"candidate",text=True).strip(),tci.BASELINE)
        env={"PATH":os.environ["PATH"],"HOME":os.environ["HOME"],"LC_ALL":"C",
             "PGHOST":"127.0.0.1","PGPORT":"54322","PGDATABASE":"postgres","PGUSER":"postgres",
             "PGPASSWORD":"postgres","PGSSLMODE":"disable","PGCONNECT_TIMEOUT":"5",
             "PGOPTIONS":"-c lock_timeout=1500 -c statement_timeout=90000 -c timezone=UTC"}
        def query(sql):
            p=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1","-v","VERBOSITY=default"],
                env=env,input=sql,text=True,capture_output=True,timeout=120)
            self.assertEqual(p.returncode,0,p.stderr[-1500:])
            return p.stdout.strip()
        def read():
            return json.loads(query("BEGIN READ ONLY;\n"+catalog()+"\nROLLBACK;"))
        before=read()
        self.assertEqual(before["auth_users"],0)
        self.assertIsNone(before["targets"][HELPER])
        for sig,h in TARGETS.items():
            self.assertEqual(before["targets"][sig]["body"],h)
        self.assertEqual(before["counts"][-5:],[0]*5)
        revoker_present=query("select to_regprocedure('private.netcontact1_revoke_company_mailbox(uuid,text,text)') is not null;")=="t"
        prerequisite="" if revoker_present else tci.revoke_source()
        # Catalog snapshots straddle only the DDL; the synthetic lifecycle then
        # runs in the same transaction. No fixture or schema survives rollback.
        result=query("BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+prerequisite+"\n"+catalog()+"\n"
                     +SOURCE.read_text()+"\n"+catalog()+"\n"+FIXTURE+"\nROLLBACK;")
        prior,after=map(json.loads,result.splitlines())
        for k in ("unaffected","triggers","policies","history","auth_users","counts"):
            self.assertEqual(prior[k],after[k],k)
        for sig in TARGETS:
            p,a=prior["targets"][sig],after["targets"][sig]
            self.assertEqual(a["definition"],updated_definition(sig,p["definition"]),sig)
            self.assertEqual({k:v for k,v in p.items() if k not in ("body","definition")},
                             {k:v for k,v in a.items() if k not in ("body","definition")},sig)
        h=after["targets"][HELPER]
        self.assertEqual(h["owner"],"postgres")
        self.assertFalse(h["definer"] or h["anon"] or h["authenticated"] or h["service"])
        self.assertEqual(h["acl"],"{postgres=X/postgres}")
        self.assertEqual(h["volatility"],"s")
        self.assertEqual(read(),before)
        print("TCI_E1_RELATIONAL_PASS: two official role contacts, third-party/personal/privacy/path/pending/stale/suppressed/revoked/changed recipient denials, exact 3 consumer deltas, no hosted effects")

if __name__=="__main__":
    unittest.main()
