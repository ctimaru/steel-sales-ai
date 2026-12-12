"""TCI.D.1 selective dependency rehearsal. Disposable loopback DB only.
Never an OPS1 APPLY, a hosted migration, or a commercial admission change.
"""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[2]
DOC = ROOT / "docs/operations/super-ai1-trusted-contact"
BASELINE = "d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f"
HASHES = {
    "20261102101744": "c45d5f9f2ed0bbbabc6e0134e7f4e1d0115b44b0ed75f799eb34c58543cc525d",
    "20261120145125": "ae5ecb71fa1c21c373ba21808b1fd8ba1b4228d7f80b54fcb1d199ec14711d06",
    "20261121183006": "08ce6222c502507ecf874f54d098205c27001bd85de17499eb677ea20bf82a81",
    "20261123094122": "d4bdf67553fa11e108afc05cbf66f77acfb9be0d68a8c91425c46343e23f41ba",
    "20261123094332": "b29ae8e2e8290ed55bfbdca0e3c1a1721717a843a293f93522b9f39fa852228a",
    "20261123094630": "8ee2741bf4f8bf76dfb7574cdb47961f0691687a7c5241828fe8bc5bd839476d",
}
BODY_HASHES = {
    "private.netcontact1_domain_matches(text,text)": "9f604313b765eddafb754830d06d116a",
    "private.lr4_review_contact_privacy_impl(uuid,text,text,timestamptz,text,boolean)": "55eb55caba9dec4e1637b05ec0870075",
    "private.netcontact1_verify_company_mailbox(uuid,text,text)": "faf0bf19600bb7f1ce48406232cc98f4",
    "private.netcontact1_stage_verified_company_mailbox(uuid,text)": "b97482b11a15efe4cbcb8fbd040a6cb6",
    "private.netcontact1_auto_review_verified_company_mailboxes(integer,text,boolean)": "08a2b43b31375178194afe3aeaf8eded",
    "private.netcontact1_revoke_company_mailbox(uuid,text,text)": "1d70cafb7636c904c288a51f8e5b3c30",
}
SOURCES = {
    "netcontact1_domain_matches": "20261102101744",
    "lr4_review_contact_privacy_impl": "20261120145125",
    "netcontact1_verify_company_mailbox": "20261123094122",
    "netcontact1_stage_verified_company_mailbox": "20261123094332",
    "netcontact1_auto_review_verified_company_mailboxes": "20261123094332",
    "netcontact1_revoke_company_mailbox": "1554",
}
FROZEN = {
    "private.distinta2_supplier_picker_impl(uuid)": "8bac3047f2bede139e6dca2f8afee3b3",
    "private.rfqh2_supplier_candidates_impl(uuid,text,integer)": "435a0782bc521f2eb6d034823d718c71",
    "private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)": "bde8ea6266d03cd4dae86279924731a9",
}
OLD_LR4 = "4163b3b17434db3b400efc36416d95dc"

def require(ok, message):
    if not ok:
        raise RuntimeError(message)

def sources():
    p = json.loads((DOC / "recovered-network-prerequisites.json").read_text())
    q = json.loads((DOC / "recovered-network-ledger.json").read_text())
    rows = p["production_prerequisite_statements"] + q["statements"]
    require(len(rows) == len(HASHES), "unexpected source count")
    result = {}
    for row in rows:
        v, sql = row["version"], row["sql"]
        require(v not in result and row["statement_sha256"] == HASHES.get(v)
                and hashlib.sha256(sql.encode()).hexdigest() == HASHES[v], "ledger source drift")
        result[v] = sql
    s = p["historical_candidate"]["sql"].encode()
    blob = hashlib.sha1(b"blob " + str(len(s)).encode() + b"\0" + s).hexdigest()
    require(blob == "96d38c058051bd885433b256ebdcaf9876017c27", "historical source drift")
    result["1554"] = s.decode()
    return result

def function_from(sql, name):
    matches = list(re.finditer(
        r"create or replace function\s+private\." + re.escape(name)
        + r"\s*\([\s\S]*?\bas\s+(\$[a-z_]*\$)([\s\S]*?)\1;",
        sql, re.I))
    require(len(matches) == 1, "ambiguous function: " + name)
    return matches[0].group(0), matches[0].group(2)

def candidate():
    src = sources()
    defs = {}
    for sig, expected in BODY_HASHES.items():
        name = sig.split(".", 1)[1].split("(", 1)[0]
        sql, body = function_from(src[SOURCES[name]], name)
        require(hashlib.md5(body.encode()).hexdigest() == expected, "body drift: " + name)
        defs[sig] = sql
    privacy = src["20261120145125"].split("create or replace function private.lr4_review_contact_privacy_impl(", 1)[0]
    require("add column privacy_review_actor_type text" in privacy
            and "drop constraint network_contacts_lr4_review_timing_check" in privacy,
            "privacy prefix drift")
    registry = src["1554"].split("create or replace function private.netcontact1_verify_company_mailbox(", 1)[0]
    require(registry.startswith("create table if not exists private.netcontact1_verified_company_mailboxes")
            and "enable row level security" in registry, "registry prefix drift")
    # Keep only the exact current mailbox path. Do not replay generic/qualified
    # channel publishing, crawlers, or historical verifier bodies.
    restricted = [sig for sig in defs if ".lr4_" not in sig]
    acl = "\n".join(
        "revoke all on function " + sig + " from public,anon,authenticated,service_role;\n"
        "grant execute on function " + sig + " to service_role;"
        for sig in restricted)
    return "\n".join([privacy, registry, *defs.values(), acl, src["20261123094630"]])

def literal(v):
    return "'" + v.replace("'", "''") + "'"

def catalog():
    sigs = ",".join(literal(s) for s in (*BODY_HASHES, *FROZEN))
    return """select jsonb_build_object(
      'functions',(select jsonb_object_agg(v.sig,case when p.oid is null then null else
        jsonb_build_object('body',md5(p.prosrc),'owner',pg_get_userbyid(p.proowner),
        'definer',p.prosecdef,'config',p.proconfig,'acl',p.proacl::text,
        'anon',has_function_privilege('anon',p.oid,'execute'),
        'authenticated',has_function_privilege('authenticated',p.oid,'execute'),
        'service',has_function_privilege('service_role',p.oid,'execute')) end)
        from unnest(array[""" + sigs + """]) v(sig)
        left join pg_proc p on p.oid=to_regprocedure(v.sig)),
      'registry',to_regclass('private.netcontact1_verified_company_mailboxes') is not null,
      'registry_safe',exists(select 1 from pg_class c
        where c.oid=to_regclass('private.netcontact1_verified_company_mailboxes')
        and c.relrowsecurity and not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE')
        and not has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE')),
      'actor_column',exists(select 1 from information_schema.columns where table_schema='public'
        and table_name='network_contacts' and column_name='privacy_review_actor_type'),
      'history',(select jsonb_object_agg(version,name) from supabase_migrations.schema_migrations),
      'auth_users',(select count(*) from auth.users),
      'company_rows',(select count(*) from public.network_companies),
      'contact_rows',(select count(*) from public.network_contacts),
      'assertion_rows',(select count(*) from public.network_data_assertions),
      'governance_rows',(select count(*) from public.network_data_governance_events),
      'supplier_rows',(select count(*) from public.buyer_rfq_suppliers));"""

FIXTURE = r"""
do $tci$
declare
  cid constant uuid := 'b0000000-0000-4000-8000-0000000000c1';
  addr constant text := 'sales@tci-fixture.invalid';
  src constant text := 'https://tci-fixture.invalid/contact';
  v jsonb; s jsonb; d jsonb; a jsonb; r jsonb; contact_id uuid;
begin
  insert into public.network_companies(id,legal_name,country_code,website_domain,website_url,publication_status)
    values(cid,'TCI synthetic fixture only','IT','tci-fixture.invalid','https://tci-fixture.invalid','published');
  v:=private.netcontact1_verify_company_mailbox(cid,addr,src);
  if v->>'status' is distinct from 'verified' or v->>'evidence_scope' is distinct from 'first_party_exact'
    then raise exception 'TCI verifier mismatch'; end if;
  s:=private.netcontact1_stage_verified_company_mailbox(cid,addr);
  if s->>'status' is distinct from 'staged' then raise exception 'TCI stage mismatch'; end if;
  contact_id:=(s->>'contact_id')::uuid;
  d:=private.netcontact1_auto_review_verified_company_mailboxes(1,'IT',false);
  if (d->>'eligible_total')::integer is distinct from 1 then raise exception 'TCI dry run mismatch'; end if;
  a:=private.netcontact1_auto_review_verified_company_mailboxes(1,'IT',true);
  if (a->>'published')::integer is distinct from 1 then raise exception 'TCI review mismatch'; end if;
  if not exists(select 1 from public.network_contacts c
      where c.id=contact_id and c.company_id=cid and c.email=addr and c.publication_status='published'
        and c.privacy_classification='company_channel' and c.privacy_review_actor_type='system'
        and c.privacy_reviewed_at is not null and c.privacy_reviewed_by is null
        and c.privacy_review_expires_at>now())
    then raise exception 'TCI system review binding mismatch'; end if;
  if not exists(select 1 from public.network_data_governance_events g
      where g.subject_type='network_contact' and g.subject_id=contact_id
        and g.action='contact_privacy_reviewed' and g.actor_type='system' and g.actor_user_id is null)
    then raise exception 'TCI audit event missing'; end if;
  if (private.netcontact1_auto_review_verified_company_mailboxes(1,'IT',false)->>'eligible_total')::integer is distinct from 0
    then raise exception 'TCI review replay mismatch'; end if;
  r:=private.netcontact1_revoke_company_mailbox(cid,addr,'disposable test');
  if r->>'status' is distinct from 'revoked' then raise exception 'TCI revoke mismatch'; end if;
  if not exists(select 1 from private.netcontact1_verified_company_mailboxes m
      where m.company_id=cid and m.email=addr and m.revoked_at is not null)
    or exists(select 1 from public.network_contacts c where c.id=contact_id and c.publication_status='published')
    then raise exception 'TCI revoked channel remains active'; end if;
  if private.netcontact1_stage_verified_company_mailbox(cid,addr)->>'status' is distinct from 'not_verified'
    then raise exception 'TCI revoked channel replay accepted'; end if;
end
$tci$;
"""

class SelectiveRehearsal(unittest.TestCase):
    def test_pinned_sources(self):
        sql = candidate()
        self.assertIn("privacy_review_actor_type", sql)
        self.assertNotIn("create or replace function public.netcontact1_", sql.lower())
        self.assertNotIn("create or replace function private.super_ai1_", sql.lower())
        self.assertNotIn("create or replace function private.rfqh", sql.lower())
        self.assertNotIn("netcontact1_auto_review_qualified_role_channels", sql)
        self.assertNotIn("netcontact1_generic_local_part(", sql)
        self.assertEqual(len(re.findall(r"create or replace function", sql, re.I)), 6)

    @unittest.skipUnless(os.environ.get("SUPER_AI1_TCI_LOCAL_REHEARSAL")=="1",
                         "explicit disposable local database only")
    def test_transactional_rehearsal(self):
        self.assertEqual(os.environ.get("CI"),"true")
        base = ROOT / "candidate"
        self.assertEqual(subprocess.check_output(["git","rev-parse","HEAD"],cwd=base,text=True).strip(),BASELINE)
        env = {"PATH":os.environ["PATH"],"HOME":os.environ["HOME"],"LC_ALL":"C",
               "PGHOST":"127.0.0.1","PGPORT":"54322","PGDATABASE":"postgres","PGUSER":"postgres",
               "PGPASSWORD":"postgres","PGSSLMODE":"disable","PGCONNECT_TIMEOUT":"5",
               "PGOPTIONS":"-c lock_timeout=1500 -c statement_timeout=90000"}
        def query(sql):
            r=subprocess.run(["psql","-X","-qAt","-w","-v","ON_ERROR_STOP=1","-v","VERBOSITY=sqlstate"],
                             env=env,input=sql,text=True,capture_output=True,timeout=120)
            self.assertEqual(r.returncode,0,r.stderr[:700])
            return r.stdout.strip()
        def read():
            return json.loads(query("BEGIN READ ONLY;\n"+catalog()+"\nROLLBACK;"))
        before=read()
        self.assertEqual(before["auth_users"],0)
        self.assertFalse(before["registry"])
        self.assertFalse(before["actor_column"])
        lr4=next(s for s in BODY_HASHES if ".lr4_" in s)
        self.assertEqual(before["functions"][lr4]["body"],OLD_LR4)
        self.assertTrue(all(before["functions"][s] is None for s in BODY_HASHES if s!=lr4))
        for sig, expected in FROZEN.items():
            self.assertEqual(before["functions"][sig]["body"],expected)
        for _ in range(2):
            after=json.loads(query("BEGIN;\nSET LOCAL search_path=public,pg_catalog;\n"+candidate()+"\n"+FIXTURE+"\n"+catalog()+"\nROLLBACK;"))
            self.assertTrue(after["registry_safe"] and after["actor_column"])
            self.assertEqual(after["history"],before["history"])
            self.assertEqual(after["auth_users"],0)
            self.assertEqual(after["supplier_rows"],before["supplier_rows"])
            for sig, expected in BODY_HASHES.items():
                a=after["functions"][sig]
                self.assertEqual(a["body"],expected)
                self.assertEqual(a["owner"],"postgres")
                if sig!=lr4:
                    self.assertFalse(a["definer"] or a["anon"] or a["authenticated"])
                    self.assertTrue(a["service"])
                else:
                    self.assertEqual(a["acl"],before["functions"][sig]["acl"])
            for sig in FROZEN:
                self.assertEqual(after["functions"][sig],before["functions"][sig])
            self.assertEqual(read(),before)
        print("TCI_D1_DISPOSABLE_PASS: six canonical routines, review/revoke, frozen consumers and two full rollbacks")

if __name__=="__main__":
    unittest.main()
