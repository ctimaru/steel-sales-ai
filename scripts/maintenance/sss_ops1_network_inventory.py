#!/usr/bin/env python3
"""Read-only Network structural inventory. Not a PLAN/APPLY authorization."""
from __future__ import annotations
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SQL = HERE / "sss_ops1_network_inventory.sql"
MIGRATIONS = {
    "20261202140313": ("net_de_auto1_private_intake", "05684a6315e42ee597dc549817d8f2a8b7a38ea7"),
    "20261202142311": ("net_de_auto1_cycle", "90eee0095d6e95e46bc3c1407cf9a3f887510bec"),
    "20261203124402": ("net_geo4_c1_attempt_budget", "c7dd4304c1e009deb2c12c5866fac854947631ab"),
    "20261204091029": ("net_eu_engine1_c1_private_queue", "1f3b3e4a55342bcc2549fd6d770ae255895f19ca"),
}
GEO_LEDGER = "private.net_geo4_claim_attempts"
GEO_CLAIM = "public.net_geo3b_contact_claim(integer)"
GEO_OLD = "bad44427487ede51054d345885ee0e0b"
GEO_NEW = "3c9fb10ad8a1a66be0385cf35164acd8"
GEO_OLD_CHECK = "CHECK (((daily_claim_cap >= 0) AND (daily_claim_cap <= 480)))"
GEO_NEW_CHECK = "CHECK (((daily_claim_cap >= 0) AND (daily_claim_cap <= 1000)))"
DE_TABLES = tuple("private."+s for s in ("net_de_overture_leads","net_de_cycle_policy",
    "net_de_review_jobs","net_de_review_attempts"))
DE_ROUTINES = tuple("private."+s for s in ("net_de_overture1_reconcile(text[])",
    "net_de_overture1_intake(jsonb,boolean)","net_de_cycle_backoff(integer)",
    "net_de_cycle_official_url(text,text)","net_de_cycle_claim(integer)",
    "net_de_cycle_record(text,uuid,jsonb)"))
EU_TABLES = tuple("private."+s for s in ("net_eu_engine1_policy",
    "net_eu_engine1_windows","net_eu_engine1_queue"))
EU_ROUTINES = ("private.net_eu_engine1_stage_window(jsonb,boolean)",)

def require(ok, message):
    if not ok:
        raise ValueError(message)

def git_blob(data):
    return hashlib.sha1(("blob "+str(len(data))+"\0").encode()+data).hexdigest()

def verify_checkout(root=ROOT):
    for version,(name,expected) in MIGRATIONS.items():
        path=root/"supabase"/"migrations"/(version+"_"+name+".sql")
        require(path.is_file() and not path.is_symlink() and
                git_blob(path.read_bytes())==expected,"Pinned migration missing or changed: "+version)

def keys(obj, expected, message):
    require(type(obj) is dict and set(obj)==set(expected),message)

def validate(s):
    keys(s,("schema","history_count","versions","relations","routines","geo_policy_constraint"),"Invalid snapshot fields")
    require(type(s["schema"]) is int and s["schema"]==1 and
            type(s["history_count"]) is int and s["history_count"]>=0,"Invalid history metadata")
    keys(s["versions"],MIGRATIONS,"Incomplete registered history")
    keys(s["relations"],(GEO_LEDGER,*DE_TABLES,*EU_TABLES),"Incomplete relation snapshot")
    keys(s["routines"],(GEO_CLAIM,*DE_ROUTINES,*EU_ROUTINES),"Incomplete routine snapshot")
    for item in s["versions"].values():
        keys(item,("entries","name"),"Invalid version evidence")
        require(type(item["entries"]) is int and 0<=item["entries"]<=s["history_count"]
                and (item["name"] is None or type(item["name"]) is str)
                and (item["entries"]!=0 or item["name"] is None),"Invalid version values")
    for kind in ("relations","routines"):
        for item in s[kind].values():
            fields=("present","acl_ok","body_md5") if kind=="routines" else ("present","acl_ok")
            keys(item,fields,"Invalid object evidence")
            require(type(item["present"]) is bool and type(item["acl_ok"]) is bool
                    and (item["present"] or not item["acl_ok"]),"Invalid catalog flags")
            if kind=="routines":
                h=item["body_md5"]
                require((item["present"] and type(h) is str and re.fullmatch(r"[a-f0-9]{32}",h))
                        or (not item["present"] and h is None),"Invalid routine digest")
    require(s["geo_policy_constraint"] is None or type(s["geo_policy_constraint"]) is str,
            "Invalid GEO constraint evidence")

def version_state(s,v):
    x=s["versions"][v]
    if x["entries"]==0:return "missing"
    if x["entries"]==1 and x["name"]==MIGRATIONS[v][0]:return "recorded"
    return "collision"

def object_state(s,tables,routines):
    objects=[s["relations"][t] for t in tables]+[s["routines"][f] for f in routines]
    if all(not x["present"] for x in objects):return "absent"
    if all(x["present"] and x["acl_ok"] for x in objects):return "present_acl_ok"
    return "partial_or_acl_drift"

def pack(s,versions,tables,routines):
    history=[version_state(s,v) for v in versions]
    catalog=object_state(s,tables,routines)
    if all(x=="missing" for x in history) and catalog=="absent":
        state="missing"
    elif all(x=="recorded" for x in history) and catalog=="present_acl_ok":
        state="installed_structure"
    else:
        state="drift"
    return {"state":state,"versions":dict(zip(versions,history)),"catalog":catalog}

def report(s, target):
    require(target in ("staging","production"),"Unknown inventory label")
    validate(s)
    geo=pack(s,("20261203124402",),(GEO_LEDGER,),())
    claim=s["routines"][GEO_CLAIM]
    old=claim["present"] and claim["acl_ok"] and claim["body_md5"]==GEO_OLD and s["geo_policy_constraint"]==GEO_OLD_CHECK
    new=claim["present"] and claim["acl_ok"] and claim["body_md5"]==GEO_NEW and s["geo_policy_constraint"]==GEO_NEW_CHECK
    geo["claim_contract"]="old" if old else "new" if new else "unverified"
    if not ((geo["state"]=="missing" and old) or (geo["state"]=="installed_structure" and new)):
        geo["state"]="drift"
    de=pack(s,("20261202140313","20261202142311"),DE_TABLES,DE_ROUTINES)
    eu=pack(s,("20261204091029",),EU_TABLES,EU_ROUTINES)
    eu["de_dependency"]=de["state"]
    if de["state"]!="installed_structure":
        if eu["state"]=="missing":eu["state"]="blocked_dependency"
        elif eu["state"]=="installed_structure":eu["state"]="drift"
    return {"schema":1,"target_label":target,"history_count":s["history_count"],
            "scope":"read_only_structural_inventory","apply_authorized":False,
            "batches":{"geo4-c1":geo,"de-auto1-b-c2":de,"eu-engine1-c1":eu}}

def main():
    p=argparse.ArgumentParser(description=__doc__)
    group=p.add_mutually_exclusive_group(required=True)
    group.add_argument("--emit-sql",action="store_true")
    group.add_argument("--snapshot",type=Path)
    p.add_argument("--target-label",choices=("staging","production"))
    args=p.parse_args()
    verify_checkout()
    if args.emit_sql:
        require(args.target_label is None,"SQL contains no target credentials")
        print(SQL.read_text(),end="")
        return
    require(args.target_label is not None,"Target label required (operator evidence, not authentication)")
    require(args.snapshot.is_file() and args.snapshot.stat().st_size<=65536,"Invalid snapshot size")
    # JSON returned by psql -X -qAt, or extracted inventory column.
    s=json.loads(args.snapshot.read_text())
    print(json.dumps(report(s,args.target_label),sort_keys=True,indent=2))

if __name__=="__main__":
    try:main()
    except (ValueError,OSError,json.JSONDecodeError):
        print("OPS1 NETWORK INVENTORY STOP: invalid evidence or pinned checkout",file=sys.stderr)
        sys.exit(1)
