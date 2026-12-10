"""C.5.2.B2.A private runtime catalog preparation, NOT a registered batch.

The exact accepted SQL file/digest, CLI version, source PR and CI receipt
must be pinned by the future adapter. This module cannot install anything.
No DB connection, credentials, dispatch, migration history repair or grant.
"""
import hashlib
import re
import super_ai1_e1b2_ledger_contract as ledger

PREFIX=ledger.PREFIX
STAMP="private."+ledger.STAMP+"()"
# PostgreSQL oidvectortypes canonical spelling, including whitespace.
SIGNATURES={
 "owner_scope_at":"uuid, boolean",
 "owner_scope":"uuid",
 "producer_eligible_at":"uuid, uuid, uuid, text, boolean",
 "producer_eligible":"uuid, uuid, uuid, text",
 "delivery_allowed":"uuid, text",
 "delivery_preflight_impl":"uuid, text, text, text",
 "claim_delivery":"uuid, text, text, text, text",
 "assert_unresolved_hold":"uuid",
 "launch_confirmed_core":"uuid, timestamp with time zone, text, jsonb",
 "mark_confirmed_core":"uuid, boolean, text, text",
 "hash":"text",
 "session":"",
 "material":"uuid, boolean",
 "prepare_confirmation":"uuid, timestamp with time zone, text, jsonb",
 "confirm":"uuid, text",
 "confirmed_attempt":"uuid, uuid, text, text, text",
 "reserve_confirmed":"uuid, uuid, text, text, text",
 "authorize_post":"uuid, uuid, text, text, text",
 "record_result":"uuid, uuid, text, text, uuid, text, uuid",
 "mark_verified_core":"uuid, uuid, text",
 "review_projection":"uuid",
 "prepare_bound":"uuid, text, timestamp with time zone, text, jsonb, jsonb",
 "reduce_outcome":"text[], boolean",
 "reconcile_verified":"text, text, uuid, text, text, text, text, timestamp with time zone, text, text",
}
require=ledger.require
DIGEST=re.compile(r"^[0-9a-f]{64}$")
HASH=re.compile(r"^[0-9a-f]{32}$")
DEFINITION=re.compile(r"^create function private\.super_ai1_e1b2_(\w+)\(",re.M)
EXPECTED_KEYS={"body","definer","volatility","strict","language","returns","config"}

def signature(name):
    return "private."+PREFIX+name+"("+SIGNATURES[name]+")"

def config_map(items):
    require(isinstance(items,list),"Missing routine configuration")
    result={}
    for item in items:
        require(isinstance(item,str) and "=" in item,"Invalid routine configuration")
        k,v=item.split("=",1)
        k=k.lower()
        require(k not in result and k in {"search_path","timezone","lock_timeout"},
                "Unexpected routine setting")
        result[k]=v
    require(result.get("search_path")=='""',"Nonempty routine search path")
    return result

def expected_routines(data,digest):
    """Call only with a future immutable accepted package's exact digest."""
    require(isinstance(data,bytes) and isinstance(digest,str) and DIGEST.fullmatch(digest)
            and hashlib.sha256(data).hexdigest()==digest,"Private runtime package digest mismatch")
    s=data.decode("utf-8")
    require(not re.search(r"^\s*(grant\s|create\s+table\s|alter\s+table\s|create\s+trigger\s|create\s+or\s+replace\s+function\s|(?:begin|commit|rollback);)",s,re.M|re.I),
            "Private runtime package includes extra authority or transaction")
    require(not re.search(r"super_ai1_e1b2_\w*_qa\b",s),"QA bridge in private package")
    found=list(DEFINITION.finditer(s))
    require(len(found)==len(SIGNATURES)==24 and {m[1] for m in found}==set(SIGNATURES),
            "Private runtime function inventory drift")
    require(len(re.findall(r"^create function ",s,re.M|re.I))==24,
            "Unexpected function outside exact private package")
    result={}
    for m in found:
        opening=s.index("$$",m.end())
        closing=s.index("$$;",opening+2)
        header=s[m.start():opening].lower()
        body=s[opening+2:closing]
        require("$$" not in body and closing>opening+2,"Unexpected dollar-quoted function boundary")
        ret=re.search(r"\breturns\s+(boolean|uuid|text|jsonb|void)\s+language\s+(plpgsql|sql)\b",header)
        mode=re.search(r"\bsecurity (invoker|definer)\b",header)
        require(ret is not None and mode is not None,"Unexpected private function header")
        args=re.search(r"\((.*?)\)\s*returns\b",header,re.S)
        require(args is not None,"Missing private function arguments")
        actual_args=[]
        if args[1].strip():
            for arg in args[1].split(","):
                a=re.fullmatch(r"\s*[a-z_]\w*\s+(uuid|boolean|text\[\]|text|jsonb|timestamptz)(?:\s+default\s+null)?\s*",arg)
                require(a is not None,"Unexpected private argument declaration")
                actual_args.append("timestamp with time zone" if a[1]=="timestamptz" else a[1])
        require(", ".join(actual_args)==SIGNATURES[m[1]],"Private function signature drift")
        config={}
        for k,v in re.findall(r"\bset\s+(\w+)\s*=\s*'([^']*)'",s[m.start():opening],re.I):
            k=k.lower()
            require(k not in config and k in {"search_path","timezone","lock_timeout"},
                    "Unexpected function setting")
            config[k]='""' if k=="search_path" and v=="" else v
        require(config.get("search_path")=='""',"Missing empty search path")
        volatility=("i" if re.search(r"\bimmutable\b",header) else
                    "s" if re.search(r"\bstable\b",header) else "v")
        result[signature(m[1])]={
            "body":hashlib.md5(body.encode("utf-8")).hexdigest(),
            "definer":mode[1]=="definer","volatility":volatility,
            "strict":bool(re.search(r"\bstrict\b",header)),
            "language":ret[2],"returns":ret[1],"config":config}
    return result

def catalog_sql():
    # Reuse canonical ledger checks; separately inspect all candidate routines
    # because the inert-ledger validator intentionally permits stamp only.
    storage=ledger.catalog_sql(True).rstrip(";")
    return "SELECT jsonb_build_object('storage',("+storage+"),"+r"""
      'runtime',(select coalesce(jsonb_object_agg(n.nspname||'.'||p.proname||'('||oidvectortypes(p.proargtypes)||')',
       jsonb_build_object('body',md5(p.prosrc),'definition',md5(pg_get_functiondef(p.oid)),
        'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,'volatility',p.provolatile::text,
        'strict',p.proisstrict,'language',l.lanname,'returns',format_type(p.prorettype,null),
        'set_returning',p.proretset,'kind',p.prokind::text,'config',p.proconfig,
        'external_acl',exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee<>p.proowner),
        'external_execute',exists(select 1 from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'execute')))),
        '{}'::jsonb) from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_language l on l.oid=p.prolang
        where left(p.proname,15)='super_ai1_e1b2_'),
      'legacy_all',(select md5(coalesce(string_agg(n.nspname||'.'||p.proname||':'||pg_get_functiondef(p.oid)||':'||coalesce(p.proacl::text,''),'|' order by n.nspname,p.proname,oidvectortypes(p.proargtypes)),'')) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind='f' and n.nspname in ('private','public','rfqh_secure','rfqh_assisted_private') and left(p.proname,15)<>'super_ai1_e1b2_'),
      'buyer_triggers',(select md5(coalesce(string_agg(pg_get_triggerdef(t.oid)||':'||t.tgenabled::text,'|' order by t.oid),'')) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and left(c.relname,6)='buyer_' and not t.tgisinternal),
      'storage_version',(select count(*) from supabase_migrations.schema_migrations where version='20261209195316' and name='super_ai1_e1b2c52_inert_ledger'));"""

def validate(c,expected,present):
    require(isinstance(c,dict) and c.get("storage_version")==1,"Exact ledger migration prerequisite missing")
    require(isinstance(expected,dict) and set(expected)=={signature(n) for n in SIGNATURES}
            and all(set(e)==EXPECTED_KEYS and HASH.fullmatch(e["body"]) for e in expected.values()),
            "Expected private runtime contract missing")
    runtime=c["runtime"]
    require(set(runtime)==({STAMP}|set(expected) if present else {STAMP}),
            "Private runtime absent/partial/extra state")
    storage=c["storage"]
    require(set(storage["routines"])==set(runtime),"Inconsistent routine catalog")
    projected=dict(storage,routines={STAMP:storage["routines"][STAMP]})
    ledger.validate(projected,True)
    require(all(HASH.fullmatch(c[k]) for k in ("legacy_all","buyer_triggers")),
            "Missing legacy catalog fingerprint")
    for sig,r in runtime.items():
        require(r["owner"]=="postgres" and r["kind"]=="f" and r["set_returning"] is False
                and r["external_acl"] is False and r["external_execute"] is False
                and HASH.fullmatch(r["definition"]) and HASH.fullmatch(r["body"]),
                "Private runtime ACL or definition drift: "+sig)
        if sig==STAMP:
            require(r["definer"] is False and r["returns"]=="trigger"
                    and config_map(r["config"])=={"search_path":'""'},"Stamp routine drift")
        else:
            actual={k:r[k] for k in EXPECTED_KEYS if k!="config"}
            actual["config"]=config_map(r["config"])
            require(actual==expected[sig],"Private runtime exact function drift: "+sig)
    return c

def preserve(before,after):
    """Compare rehearsal/pre-state; actual APPLY must also equal rehearsal."""
    require(set(before["runtime"])=={STAMP} and len(after["runtime"])==25,
            "Unexpected runtime transition")
    require(before["runtime"][STAMP]==after["runtime"][STAMP],
            "Stamp routine changed")
    a=dict(before["storage"]);b=dict(after["storage"])
    a["routines"]={STAMP:a["routines"][STAMP]};b["routines"]={STAMP:b["routines"][STAMP]}
    require(a==b,"Private runtime altered ledger storage or commercial counts")
    require(all(before[k]==after[k] for k in ("legacy_all","buyer_triggers","storage_version")),
            "Private runtime altered canonical commercial boundary")
