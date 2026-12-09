"""C.5.2 private storage contract; no hosted connection or activation.

Used by isolated acceptance and the future registered staging adapter.
A catalog match is not permission to execute a commercial action.
"""
from pathlib import Path
import hashlib
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[2]
SOURCE_SHA = "d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f"
REVIEW = "supabase/review/super_ai1_e1b2c52_inert_ledger.sql"
NAME = "super_ai1_e1b2c52_inert_ledger"
PREFIX = "super_ai1_e1b2_"
TABLES = {
    PREFIX+"delivery_claims", PREFIX+"confirmations", PREFIX+"result_receipts",
    PREFIX+"verified_intents", PREFIX+"verified_events",
}
STAMP = PREFIX+"stamp_post"
SOURCES = (
 ("supabase/tests/super_ai1_e1b2_durable_claim_candidate.sql",
  "7203344b4630467ae5b5fe75e4e50d00a57d3bff",
  "create table private.super_ai1_e1b2_delivery_claims (","\ncreate function private.super_ai1_e1b2_claim_delivery("),
 ("supabase/tests/super_ai1_e1b2_trusted_confirmation_candidate.sql",
  "4cd8094943ded001913fdd44f09700439b4d0f4b",
  "create table private.super_ai1_e1b2_confirmations (","\ncreate function private.super_ai1_e1b2_hash("),
 ("supabase/tests/super_ai1_e1b2_bound_review_candidate.sql",
  "c395ffd9653eec8114b622a7db4486f2ea525d9b",
  "create table private.super_ai1_e1b2_verified_intents (","\n-- The same transaction"),
)
HEADER = """-- SUPER-AI1 E.1.B.2.C.5.2: STAGING ONLY, inert private storage.
-- Exact DDL subset of accepted d1fffe3c4df8a6f46f63dc2673fe41c07d8d715f.
-- Sources: 7203344b4630467ae5b5fe75e4e50d00a57d3bff,
-- 4cd8094943ded001913fdd44f09700439b4d0f4b, c395ffd9653eec8114b622a7db4486f2ea525d9b.
-- No data, public RPC, worker, grant, admission or provider call.
-- Empty private ledgers do not activate RFQ execution.
"""

def require(ok, message):
    if not ok:
        raise RuntimeError(message)

def git_blob(data):
    return hashlib.sha1(b"blob "+str(len(data)).encode()+b"\0"+data).hexdigest()

def extract(read_source):
    sections=[]
    for path,blob,start,end in SOURCES:
        data=read_source(path)
        require(git_blob(data)==blob,"Accepted storage source changed")
        s=data.decode("utf-8")
        require(s.count(start)==1 and s.count(end)==1,"Exact DDL boundaries changed")
        i=s.index(start);j=s.index(end,i)
        require(j>i,"Invalid DDL boundaries")
        sections.append(s[i:j].strip()+"\n")
    return (HEADER+"\n".join(sections)).encode()

def verify_source():
    expected=extract(lambda path:subprocess.check_output(
        ["git","show",SOURCE_SHA+":"+path],cwd=ROOT))
    actual=(ROOT/REVIEW).read_bytes()
    require(actual==expected,"Review DDL differs from accepted exact slices")
    require(len(re.findall(rb"^create table private\.super_ai1_e1b2_",actual,re.M))==5 and
            len(re.findall(rb"^create function ",actual,re.M))==1 and
            not re.search(rb"^\s*(grant |insert |create or replace function |create policy |create schema )",actual,re.M|re.I),
            "Storage package is not inert")
    return actual

def catalog_sql(present):
    # No customer contents. Include stable fingerprints of the existing
    # canonical RFQ functions and schema, not their data.
    data_counts=("jsonb_build_object("+",".join(
        "'"+t+"',(select count(*) from private."+t+")" for t in sorted(TABLES))+")"
        if present else "'{}'::jsonb")
    return r"""SELECT jsonb_build_object(
      'target_ok',current_database()='postgres' and session_user='postgres'
                  and current_user='postgres' and not pg_is_in_recovery(),
      'tables',(SELECT coalesce(jsonb_object_agg(c.relname,jsonb_build_object(
         'safe',c.relkind='r' and n.nspname='private' and c.relrowsecurity
           and pg_get_userbyid(c.relowner)='postgres'
           and not exists(select 1 from pg_policy x where x.polrelid=c.oid)
           and not exists(select 1 from aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x where x.grantee<>c.relowner)
           and not exists(select 1 from pg_attribute a cross join lateral aclexplode(coalesce(a.attacl,'{}'::aclitem[])) x
             where a.attrelid=c.oid and a.attnum>0 and x.grantee<>c.relowner)
           and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r
             where has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
             or has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')),
         'columns',(select md5(string_agg(format('%s:%s:%s:%s',a.attname,format_type(a.atttypid,a.atttypmod),
               a.attnotnull,coalesce(pg_get_expr(d.adbin,d.adrelid),'')),'|' order by a.attnum))
             from pg_attribute a left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum
             where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
         'constraints',(select md5(coalesce(string_agg(conname||':'||pg_get_constraintdef(oid),'|' order by conname),'')) from pg_constraint where conrelid=c.oid),
         'indexes',(select md5(coalesce(string_agg(pg_get_indexdef(indexrelid),'|' order by pg_get_indexdef(indexrelid)),'')) from pg_index where indrelid=c.oid),
         'triggers',(select coalesce(jsonb_agg(pg_get_triggerdef(t.oid) order by t.tgname),'[]'::jsonb) from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal)
      )), '{}'::jsonb) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where c.relname like 'super\_ai1\_e1b2\_%' escape '\' and c.relkind not in ('i','I')),
      'routines',(select coalesce(jsonb_object_agg(n.nspname||'.'||p.proname||'('||oidvectortypes(p.proargtypes)||')',jsonb_build_object(
        'safe',n.nspname='private' and pg_get_userbyid(p.proowner)='postgres' and not p.prosecdef
            and p.proconfig=array['search_path=""']
            and not has_function_privilege('anon',p.oid,'execute')
            and not has_function_privilege('authenticated',p.oid,'execute')
            and not has_function_privilege('service_role',p.oid,'execute')
            and not exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner),
        'hash',md5(pg_get_functiondef(p.oid))
      )), '{}'::jsonb) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
         where p.proname like 'super\_ai1\_e1b2\_%' escape '\'),
      'dependencies',(select coalesce(jsonb_object_agg(c.relname,jsonb_build_object(
        'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,
        'id_type',format_type(a.atttypid,a.atttypmod),'id_pk',exists(
           select 1 from pg_constraint p where p.conrelid=c.oid and p.contype='p' and p.conkey=array[a.attnum]::smallint[])
      )), '{}'::jsonb) from pg_class c join pg_namespace n on n.oid=c.relnamespace
       join pg_attribute a on a.attrelid=c.oid and a.attname='id'
       where n.nspname='public' and c.relname in ('buyer_rfq_campaigns','buyer_rfq_suppliers','buyer_rfq_dispatches')),
      'legacy_hash',(select md5(coalesce(string_agg(n.nspname||'.'||p.proname||':'||pg_get_functiondef(p.oid)||':'||coalesce(p.proacl::text,''),'|' order by n.nspname,p.proname,oidvectortypes(p.proargtypes)),'')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
       where n.nspname in ('private','public','rfqh_secure','rfqh_assisted_private') and p.prokind='f' and
        (p.proname like 'rfqh3\_%' escape '\' or p.proname like 'rfqh2\_%' escape '\' or p.proname like 'distinta2\_%' escape '\' or p.proname like 'rfqh6\_%' escape '\')),
      'counts',jsonb_build_object(
        'campaigns',(select count(*) from public.buyer_rfq_campaigns),
        'suppliers',(select count(*) from public.buyer_rfq_suppliers),
        'dispatches',(select count(*) from public.buyer_rfq_dispatches),
        'messages',(select count(*) from public.buyer_rfq_dispatch_messages),
        'events',(select count(*) from public.buyer_rfq_events),
        'queued',(select count(*) from public.buyer_rfq_dispatches where status='queued'),
        'queued_messages',(select count(*) from public.buyer_rfq_dispatch_messages where status='queued')),
      'rows',"""+data_counts+");"

def validate(c,present):
    require(c.get("target_ok") is True,"Ledger target role/database mismatch")
    require(set(c.get("dependencies",{}))=={"buyer_rfq_campaigns","buyer_rfq_suppliers","buyer_rfq_dispatches"} and
            all(d=={"owner":"postgres","rls":True,"id_type":"uuid","id_pk":True} for d in c["dependencies"].values()),
            "Canonical FK prerequisite mismatch")
    require(c["counts"]["queued"]==0 and c["counts"]["queued_messages"]==0,"Ledger install requires empty queues")
    require(bool(c.get("legacy_hash")),"Missing legacy function fingerprint")
    require(set(c["tables"])==(TABLES if present else set()),"Ledger absent/partial/extra relation state")
    require(set(c["routines"])==({"private."+STAMP+"()"} if present else set()),"Unexpected callable or missing stamp")
    require(set(c["rows"])==(TABLES if present else set()) and all(x==0 for x in c["rows"].values()),"Inert ledger is not empty")
    if present:
        require(all(t["safe"] is True and t["columns"] and t["constraints"] and t["indexes"] for t in c["tables"].values()),
                "Ledger table ACL/RLS or structure mismatch")
        require(c["routines"]["private."+STAMP+"()"]["safe"] is True,"Stamp routine has external authority")
        triggers=c["tables"][PREFIX+"delivery_claims"]["triggers"]
        require(len(triggers)==1 and STAMP in triggers[0] and "BEFORE UPDATE" in triggers[0],"Missing exact post timestamp trigger")
        require(all(not t["triggers"] for k,t in c["tables"].items() if k!=PREFIX+"delivery_claims"),"Unexpected ledger trigger")
    return c

def preserve(before,after):
    require(all(before[k]==after[k] for k in ("dependencies","legacy_hash","counts")),
            "Inert ledger changes legacy routines or commercial data")

def parse_rows(output):
    return [json.loads(l) for l in output.splitlines() if l.startswith("{")]
