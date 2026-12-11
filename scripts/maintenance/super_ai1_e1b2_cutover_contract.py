"""A4.4 immutable staging-only boundary contract.

No credentials, hosted connection, activation or registration. Called by the
isolated selective CLI rehearsal and, after qualification, a protected OPS1
adapter. Preserve existing ACLs, the private runtime and commercial data.
"""
import copy
import hashlib
import json
import re
from pathlib import Path
import super_ai1_e1b2_runtime_contract as runtime

ROOT=runtime.ledger.ROOT
HERE=Path(__file__).resolve().parent
VERSION="20261211092222"
NAME="super_ai1_e1b2c2_protected_boundary"
FILE=VERSION+"_"+NAME+".sql"
PATH="supabase/staging-only/migrations/"+FILE
BLOB="9c29bc4f9526009791d0f5f664fd2d294a01d672"
DIGEST="1ec761030f7167e7b949feaf123dd8e8e6b95e1fad5c9c7dc6299b18da64a4df"
INVENTORY_BLOB="d9ee0b07f60b45e5b98b40c5d5ddf9f8e45f2898"
CORE_PATH="supabase/staging-only/migrations/20261210153524_super_ai1_e1b2c52_private_runtime.sql"
CORE_DIGEST="1360ce1ef34c40e7adfbb3958b458fff592a8df5d3b2222c1498613d204e3044"
RECEIPTS={
 "public.super_ai1_e1b2_ingest_verified_receipt(text, text, text, uuid, text, text, text, text, timestamp with time zone, text, text)",
 "rfqh_secure.super_ai1_e1b2_ingest_verified_receipt_impl(text, text, text, uuid, text, text, text, text, timestamp with time zone, text, text)",
}
require=runtime.require
DEFINITION=re.compile(r"^create (or replace )?function ([\w.]+)\(([\s\S]*?)\)\s*returns\s+([\s\S]*?)\bas\s+(\$[a-z_0-9]*\$)",re.M|re.I)
TRIGGERS={
 "private.super_ai1_c1_admissions:super_ai1_c2_pin_guard":["private.super_ai1_c2_pin_guard",31,"O"],
 "private.super_ai1_c1_admissions:super_ai1_c2_no_truncate":["private.super_ai1_c2_pin_guard",34,"O"],
 "public.buyer_rfq_suppliers:super_ai1_c2_scoped_supplier_insert_guard":["private.super_ai1_c2_scoped_supplier_insert_guard",7,"O"],
 **{"public."+t+":super_ai1_c2_order_row_guard":["private.super_ai1_c2_order_row_guard",23,"O"] for t in (
   "buyer_procurement_approvals","buyer_purchase_order_drafts","buyer_purchase_order_lines",
   "buyer_purchase_order_supplier_responses","buyer_purchase_order_version_lines",
   "buyer_purchase_order_versions","buyer_rfq_award_allocations","buyer_rfq_awards")}
}
def inventory():
    data=(HERE/"super_ai1_e1b2_cutover_inventory.json").read_bytes()
    require(runtime.ledger.git_blob(data)==INVENTORY_BLOB,"Cutover baseline inventory drift")
    v=json.loads(data)
    require(v["schema"]==1 and v["scope"]=="staging-only" and
            v["file"]==FILE and v["git_blob"]==BLOB and v["sha256"]==DIGEST,
            "Cutover manifest mismatch")
    require(len(v["before"])==49 and sum(x is not None for x in v["before"].values())==27,
            "Cutover inventory count drift")
    return v["before"]

def frozen():
    data=(ROOT/PATH).read_bytes()
    require(not (ROOT/"supabase"/"migrations"/FILE).exists(),"Staging boundary in default migrations")
    verify_file(data)
    return data

def normalize_sig(s):
    return re.sub(r"\s*,\s*",",",s.replace("timestamp with time zone","timestamptz")).lower()

def expected(data):
    require(isinstance(data,bytes) and runtime.ledger.git_blob(data)==BLOB and
            hashlib.sha256(data).hexdigest()==DIGEST,"Cutover exact bytes changed")
    source=data.decode("utf-8")
    require(source.startswith("-- CLI-generated A4.3 STAGING-ONLY REVIEW package.") and
            len(re.findall(r"^-- SOURCE ",source,re.M))==8 and
            not re.search(r"^\s*(?:create|alter|drop|grant|revoke)\b[^\n]*\b[a-z0-9_]*_qa(?:_|\b)",source,re.M|re.I) and
            not re.search(r"^\s*(?:commit|rollback|begin);",source,re.M|re.I),
            "Cutover includes unexpected transaction or QA authority")
    before=inventory()
    found={}
    created=set()
    grants={}
    for m in re.finditer(r"^grant execute on function (.*?) to ([a-z_, ]+);",source,re.M|re.I):
        roles=set(m[2].replace(" ","").split(","))
        require(roles<= {"anon","authenticated"} and roles,"Unexpected cutover grant")
        for sig in re.findall(r"[\w.]+\([^)]*\)",m[1]):
            sig=normalize_sig(sig)
            require(sig not in grants,"Duplicate grant: "+sig)
            grants[sig]=roles
    matches=list(DEFINITION.finditer(source))
    require(len(matches)==51,"Cutover DDL function count")
    for m in matches:
        args=[]
        for a in m[3].strip().split(",") if m[3].strip() else []:
            t=re.fullmatch(r"\s*\w+\s+(uuid|boolean|text|jsonb|timestamptz|timestamp with time zone|date|integer)(?:\s+default\s+.*)?\s*",a,re.I|re.S)
            require(t is not None,"Unexpected cutover argument")
            args.append(t[1].lower().replace("timestamp with time zone","timestamptz"))
        sig=m[2].lower()+"("+",".join(args)+")"
        require(sig in before,"Unlisted cutover function: "+sig)
        if not m[1]:
            require(before[sig] is None and sig not in found,"Unexpected new function")
            created.add(sig)
        else:
            require(before[sig] is not None or sig in created,"Replacement of missing function")
        end=source.index(m[5],m.end())
        require(source[end+len(m[5]):].lstrip().startswith(";"),"Missing function terminator")
        header=m[4].lower()
        config=[]
        for k,v in re.findall(r"\bset\s+(\w+)(?:\s*=\s*|\s+to\s+)'([^']*)'",header,re.I):
            require(k in ("search_path","timezone","lock_timeout"),"Unexpected function config")
            config.append(("TimeZone" if k=="timezone" else k)+"="+('""' if k=="search_path" and not v else "UTC" if k=="timezone" and v=="utc" else v))
        require('search_path=""' in config,"Nonempty search path")
        item={"body":hashlib.md5(source[m.end():end].encode()).hexdigest(),
              "owner":"postgres","definer":bool(re.search(r"\bsecurity\s+definer\b",header)),
              "volatility":"s" if re.search(r"\bstable\b",header) else "i" if re.search(r"\bimmutable\b",header) else "v",
              "config":config}
        if before[sig] is not None:
            b=before[sig]
            require(all(item[k]==b[k] for k in ("owner","definer","volatility","config")),
                    "Existing function owner/security/config changes: "+sig)
            require(item["body"]!=b["body"],"Expected source change absent: "+sig)
            item.update({k:b[k] for k in ("acl","anon","authenticated","service_role")})
        else:
            roles=grants.get(sig,set())
            item["acl"]=[[role,"postgres","EXECUTE",False] for role in sorted(roles|{"postgres"})]
            item.update(anon="anon" in roles,authenticated="authenticated" in roles,service_role=False)
            require(not (sig.startswith("public.") and item["definer"]),"Public security definer")
        found[sig]=item
    require(set(found)==set(before) and len(created)==22 and set(grants)<=created,
            "Cutover final inventory/authority drift")
    return found

def verify_file(data):
    expected(data)
    return data

def lit(s):
    return "'"+s.replace("'","''")+"'"

def catalog_sql(present):
    signatures=",".join(map(lit,sorted(inventory())))
    runtime_sql=runtime.catalog_sql().rstrip(";")
    admission_rows="(select count(*) from private.super_ai1_c1_admissions)" if present else "null::bigint"
    return """SELECT jsonb_build_object(
      'core',("""+runtime_sql+"""),
      'functions',(select jsonb_object_agg(v.sig,case when p.oid is null then null else jsonb_build_object(
        'body',md5(p.prosrc),'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
        'volatility',p.provolatile::text,'config',p.proconfig,
        'acl',(select coalesce(jsonb_agg(jsonb_build_array(case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
             order by case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable),'[]'::jsonb) from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a),
        'anon',has_function_privilege('anon',p.oid,'execute'),
        'authenticated',has_function_privilege('authenticated',p.oid,'execute'),
        'service_role',has_function_privilege('service_role',p.oid,'execute')) end)
        from unnest(array["""+signatures+"""]) v(sig) left join pg_proc p on p.oid=to_regprocedure(v.sig)),
      'existing_oids',(select jsonb_object_agg(v.sig,p.oid::text) from unnest(array["""+signatures+"""]) v(sig)
        join pg_proc p on p.oid=to_regprocedure(v.sig)
        where v.sig=any(array["""+",".join(map(lit,sorted(k for k,v in inventory().items() if v is not None)))+"""])),
      'unaffected',(select md5(coalesce(string_agg(n.nspname||'.'||p.proname||':'||pg_get_functiondef(p.oid)||':'||coalesce(p.proacl::text,''),'|' order by n.nspname,p.proname,oidvectortypes(p.proargtypes)),'')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
        where p.prokind='f' and n.nspname in ('private','public','rfqh_secure','rfqh_assisted_private')
        and p.oid not in (select to_regprocedure(s) from unnest(array["""+signatures+"""]) s where to_regprocedure(s) is not null)),
      'triggers',(select coalesce(jsonb_object_agg(n.nspname||'.'||c.relname||':'||t.tgname,jsonb_build_array(fn.nspname||'.'||p.proname,t.tgtype,t.tgenabled::text)),'{}'::jsonb)
        from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
        join pg_proc p on p.oid=t.tgfoid join pg_namespace fn on fn.oid=p.pronamespace
        where not t.tgisinternal and left(t.tgname,13)='super_ai1_c2_'),
      'other_triggers',(select md5(coalesce(string_agg(pg_get_triggerdef(t.oid)||':'||t.tgenabled::text,'|' order by n.nspname,c.relname,t.tgname),'')) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
        where n.nspname in ('public','private','rfqh_secure','rfqh_assisted_private') and not t.tgisinternal and left(t.tgname,13)<>'super_ai1_c2_'),
      'policies',(select md5(coalesce(string_agg(to_jsonb(p)::text,'|' order by schemaname,tablename,policyname),'')) from pg_policies p where schemaname in ('public','private','rfqh_secure','rfqh_assisted_private')),
      'admission',(select jsonb_build_object('safe',c.relkind='r' and c.relrowsecurity and pg_get_userbyid(c.relowner)='postgres'
        and not exists(select 1 from pg_policy x where x.polrelid=c.oid)
        and not exists(select 1 from aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) x where x.grantee<>c.relowner)
        and not exists(select 1 from pg_attribute a cross join lateral aclexplode(a.attacl) x where a.attrelid=c.oid and a.attnum>0 and x.grantee<>c.relowner)
        and not exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_table_privilege(r,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')),
        'columns',(select jsonb_agg(a.attname order by a.attnum) from pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
        'constraints',(select count(*) from pg_constraint x where x.conrelid=c.oid),
        'rows',"""+admission_rows+""") from pg_class c where c.oid=to_regclass('private.super_ai1_c1_admissions')),
      'closed',(select jsonb_build_array(
        (select count(*) from public.buyer_rfq_negotiation_messages where notification_status='queued'),
        (select count(*) from rfqh_assisted_private.admissions),
        (select count(*) from rfqh_assisted_private.confirmations),
        (select count(*) from rfqh_assisted_private.transport_intents),
        (select count(*) from rfqh_assisted_private.settings where singleton and transport_secret_sha256 is null),
        (select count(*) from pg_proc where proname ~ '^super_ai1_.*_qa(_impl)?$'))),
      'private_schema_usage',(select jsonb_object_agg(r,has_schema_privilege(r,'private','USAGE')) from unnest(array['anon','authenticated','service_role']) r)
    );"""

def validate(c,data,present):
    before=inventory()
    want=expected(data) if present else before
    require(isinstance(c,dict) and set(c.get("functions",{}))==set(want),"Missing cutover catalog")
    for sig,v in want.items():
        require(c["functions"][sig]==v,"Cutover exact body/ACL/config drift: "+sig)
    require(set(c["existing_oids"])=={k for k,v in before.items() if v is not None},
            "Existing routine identity missing")
    require(c["triggers"]==(TRIGGERS if present else {}),"Cutover trigger inventory mismatch")
    require(c["admission"]==({"safe":True,"columns":["rfq_id","organization_id","actor_id","secret_sha256","granted_at","expires_at","revoked_at"],"constraints":7,"rows":0} if present else None),"Cutover admission safety/state mismatch")
    require(c["closed"]==[0,0,0,0,1,0],"Active queue, admission, assisted transport or QA authority")
    require(c["private_schema_usage"]=={"anon":False,"authenticated":True,"service_role":True},
            "Private schema access drift")
    for k in ("unaffected","other_triggers","policies"):
        require(isinstance(c[k],str) and re.fullmatch(r"[a-f0-9]{32}",c[k]),"Missing preservation fingerprint")
    core=copy.deepcopy(c["core"])
    if present:
        # Receipt ingress is intentionally outside the 25 owner-only private
        # routines. It is independently verified in functions above.
        for sig in RECEIPTS:
            require(sig in core["runtime"] and sig in core["storage"]["routines"],"Missing typed receipt")
            del core["runtime"][sig];del core["storage"]["routines"][sig]
    runtime.validate(core,runtime.expected_routines((ROOT/CORE_PATH).read_bytes(),CORE_DIGEST),True)
    return c

def preserve(before,after):
    require(all(before[k]==after[k] for k in ("existing_oids","unaffected","other_triggers","policies","closed","private_schema_usage")),
            "Cutover changed unrelated catalog, privileges or closed state")
    a,b=copy.deepcopy(before["core"]),copy.deepcopy(after["core"])
    for sig in RECEIPTS:
        del b["runtime"][sig];del b["storage"]["routines"][sig]
    for v in (a,b):
        for k in ("legacy_all","buyer_triggers"):
            del v[k]
        del v["storage"]["legacy_hash"]
    require(a==b,"Cutover changed frozen 25 routines, private storage or commercial rows")
