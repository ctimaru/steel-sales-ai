"""TCI.E2 scoped review: offline source checks and disposable local DB only."""
import hashlib
import json
import os
import subprocess
import unittest
from pathlib import Path
import test_super_ai1_tci_e1_admission as e1
import test_super_ai1_tci_rehearsal as tci

ROOT = Path(__file__).resolve().parents[2]
SOURCE = tci.DOC / "scoped-review-candidate.sql"
SIG = "private.super_ai1_tci_review_company_contacts(uuid[],boolean)"

# Reuse only the six staged synthetic contacts from the previously qualified
# E1 fixture. In particular, do NOT call the broad national auto-review.
PREFIX = e1.FIXTURE.split("  a:=private.netcontact1_auto_review_verified_company_mailboxes(6,'IT',false);", 1)[0]
FIXTURE = PREFIX + r"""
  -- This fixture is in the declaration/BEGIN scope of E1's disposable DO.
  declare
    ids uuid[];
    other_ids uuid[];
    bad uuid;
    outcome jsonb;
    before_rows bigint;
    before_events bigint;
  begin
    select array_agg(nc.id order by nc.id) into ids from public.network_contacts nc
      where nc.company_id in (cgood,'b0000000-0000-4000-8000-0000000000e6'::uuid);
    select array_agg(nc.id order by nc.id) into other_ids from public.network_contacts nc
      where nc.company_id in ('b0000000-0000-4000-8000-0000000000e2'::uuid,
        'b0000000-0000-4000-8000-0000000000e3'::uuid,
        'b0000000-0000-4000-8000-0000000000e4'::uuid,
        'b0000000-0000-4000-8000-0000000000e5'::uuid);
    if cardinality(ids)<>2 or cardinality(other_ids)<>4 then raise exception 'fixture scope mismatch'; end if;
    select count(*) into before_rows from public.network_contacts where publication_status='published';
    select count(*) into before_events from public.network_data_governance_events;
    outcome:=private.super_ai1_tci_review_company_contacts(ids,false);
    if outcome is distinct from jsonb_build_object('contract','tci-e2-scoped-company-review-v1',
        'mode','dry_run','eligible',2,'published',0) then raise exception 'scoped dry run mismatch'; end if;
    if (select count(*) from public.network_contacts where publication_status='published')<>before_rows
       or (select count(*) from public.network_data_governance_events)<>before_events
    then raise exception 'dry run wrote data'; end if;
    foreach bad in array other_ids loop
      -- A batch containing one valid and one invalid contact must be atomic.
      begin
        perform private.super_ai1_tci_review_company_contacts(array[good,bad],true);
        raise exception 'invalid mixed scope admitted';
      exception when invalid_parameter_value then null;
      end;
    end loop;
    begin
      perform private.super_ai1_tci_review_company_contacts(array[good,good],true);
      raise exception 'duplicate scope admitted';
    exception when invalid_parameter_value then null;
    end;
    begin
      perform private.super_ai1_tci_review_company_contacts(array[good,null::uuid],true);
      raise exception 'null scope admitted';
    exception when invalid_parameter_value then null;
    end;
    begin
      perform private.super_ai1_tci_review_company_contacts(array[good,ids[2],other_ids[1]],true);
      raise exception 'oversize scope admitted';
    exception when invalid_parameter_value then null;
    end;
    insert into public.buyer_rfq_email_suppressions(email_normalized,reason) values(good_email,'hard_bounce');
    begin
      perform private.super_ai1_tci_review_company_contacts(ids,true);
      raise exception 'suppressed scope admitted';
    exception when invalid_parameter_value then null;
    end;
    delete from public.buyer_rfq_email_suppressions where email_normalized=good_email;
    if (select count(*) from public.network_contacts where publication_status='published')<>before_rows
       or (select count(*) from public.network_data_governance_events)<>before_events
    then raise exception 'denied batch changed data'; end if;
    outcome:=private.super_ai1_tci_review_company_contacts(ids,true);
    if outcome is distinct from jsonb_build_object('contract','tci-e2-scoped-company-review-v1',
        'mode','apply','eligible',2,'published',2) then raise exception 'scoped apply mismatch'; end if;
    if (select count(*) from public.network_contacts where publication_status='published')<>before_rows+2
       or (select count(*) from public.network_data_governance_events)<>before_events+2
    then raise exception 'wrong number of reviews or audit events'; end if;
    if (select count(*) from public.network_contacts nc where nc.id=any(ids)
        and private.super_ai1_tci_auto_company_contact(nc.company_id,nc.id,nc.email)
        and exists(select 1 from private.rfqh2_best_network_contact(nc.company_id) b
          where b.network_contact_id=nc.id and b.email=nc.email))<>2
    then raise exception 'two approved contacts did not reach actual canonical resolver'; end if;
    if (select count(*) from public.network_contacts nc where nc.id=any(other_ids)
        and nc.publication_status='pending_review' and nc.privacy_reviewed_at is null
        and not private.super_ai1_tci_auto_company_contact(nc.company_id,nc.id,nc.email))<>4
    then raise exception 'unapproved contacts changed'; end if;
    if exists(select 1 from public.network_contacts nc where nc.id=any(ids)
      and (nc.verification_status<>'unverified' or nc.privacy_reviewed_by is not null
           or nc.privacy_review_actor_type<>'system'))
    then raise exception 'synthetic human verification created'; end if;
    begin
      perform private.super_ai1_tci_review_company_contacts(ids,true);
      raise exception 'repeat review admitted';
    exception when invalid_parameter_value then null;
    end;
    if (select count(*) from public.network_data_governance_events)<>before_events+2
       or exists(select 1 from public.buyer_rfq_dispatches where status='queued')
       or exists(select 1 from public.buyer_rfq_dispatch_messages where status='queued')
       or exists(select 1 from rfqh_assisted_private.transport_intents)
    then raise exception 'unexpected review replay or commercial transport'; end if;
  end;
end
$tci_e1$;
"""

class ScopedReview(unittest.TestCase):
    def test_candidate_scope(self):
        s = SOURCE.read_text()
        self.assertIn("create function "+SIG.split("(")[0],s)
        self.assertEqual(s.lower().count("create function"),1)
        self.assertNotIn("create or replace function",s.lower())
        self.assertIn("security invoker",s.lower())
        self.assertIn("from public,anon,authenticated,service_role;",s.lower())
        self.assertIn("nc.id=any(p_contact_ids)",s)
        self.assertIn("first_party_exact",s)
        self.assertIn("private.super_ai1_tci_auto_company_contact(v_after.company_id,v_after.id,v_after.email)",s)
        self.assertNotIn("netcontact1_auto_review_verified_company_mailboxes(",s)
        self.assertIn("cardinality(p_contact_ids) not between 1 and 2",s)
        self.assertIn("privacy_reviewed_by=null",s)
        self.assertIn("for update of nc for share of c,v,a,src",s)
        self.assertNotIn("grant execute",s.lower())
        self.assertIn("do $tci_e1$",PREFIX)
        self.assertNotIn("auto_review_verified_company_mailboxes(",PREFIX)
        self.assertEqual(hashlib.sha256(e1.SOURCE.read_bytes()).hexdigest(),
                         "0e3e89e11096a7f6107bdfc8370f04d05294a64da49eaf522480a60e53e2f154")

    @unittest.skipUnless(os.environ.get("SUPER_AI1_TCI_E2_LOCAL_REHEARSAL")=="1","disposable CI only")
    def test_scoped_transaction_and_canonical_resolver(self):
        self.assertEqual(os.environ.get("CI"),"true")
        self.assertEqual(subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT/"candidate",text=True).strip(),tci.BASELINE)
        env={"PATH":os.environ["PATH"],"HOME":os.environ["HOME"],"LC_ALL":"C",
             "PGHOST":"127.0.0.1","PGPORT":"54322","PGDATABASE":"postgres","PGUSER":"postgres",
             "PGPASSWORD":"postgres","PGSSLMODE":"disable","PGCONNECT_TIMEOUT":"5",
             "PGOPTIONS":"-c lock_timeout=1500 -c statement_timeout=90000 -c timezone=UTC"}
        def query(sql):
            p=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1","-v","VERBOSITY=default"],
                             env=env,input=sql,text=True,capture_output=True,timeout=120)
            self.assertEqual(p.returncode,0,p.stderr[-1800:])
            return p.stdout.strip()
        def read():
            return json.loads(query("BEGIN READ ONLY;\n"+e1.catalog()+"\nROLLBACK;"))
        before=read()
        self.assertEqual(before["auth_users"],0)
        self.assertIsNone(before["targets"][e1.HELPER])
        self.assertEqual(query("select to_regprocedure('"+SIG+"') is null;"),"t")
        for sig,h in e1.TARGETS.items():
            self.assertEqual(before["targets"][sig]["body"],h)
        prerequisite="" if query("select to_regprocedure('private.netcontact1_revoke_company_mailbox(uuid,text,text)') is not null;")=="t" else tci.revoke_source()
        scope_check="""select (p.proowner=(select oid from pg_roles where rolname='postgres')
          and not p.prosecdef and p.proconfig=array['search_path=""']
          and not has_function_privilege('anon',p.oid,'execute')
          and not has_function_privilege('authenticated',p.oid,'execute')
          and not has_function_privilege('service_role',p.oid,'execute')
          and p.proacl::text='{postgres=X/postgres}')
          from pg_proc p where p.oid=to_regprocedure('"""+SIG+"');"
        out=query("BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+prerequisite+"\n"
                  +e1.SOURCE.read_text()+"\n"+SOURCE.read_text()+"\n"+scope_check+"\n"
                  +FIXTURE+"\nROLLBACK;")
        self.assertEqual(out,"t")
        self.assertEqual(read(),before)
        self.assertEqual(query("select to_regprocedure('"+SIG+"') is null;"),"t")
        print("TCI_E2_SCOPED_PASS: exact two official contacts resolved, four excluded, denied mixed sets atomic, no transport, complete rollback")

if __name__=="__main__":
    unittest.main()
