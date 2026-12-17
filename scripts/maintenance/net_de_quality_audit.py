#!/usr/bin/env python3
"""One-time read-only quality audit of 24 distinct original Overture candidates.

The cohort contains only original public audit rows selected from the pending
staging queue after cross-catalog reconciliation; earlier attempts and canary
domains were excluded at selection. Indices avoid duplicating domain lists.
No database credential, persistence, raw findings, or publication.
"""
import argparse
from collections import Counter
import concurrent.futures
import hashlib
import json
from pathlib import Path
import zipfile

from app import net_de_auto1_reviewer as de

ARTIFACT_SHA256="5459e09e7fcbea51a65311de7857e91c7db03757f324b57b4b324a17488d9fee"
COHORT={"machine_shop":[243,225,56,98],"metal_fabricator":[166,118,138,74,110,81,85,199,233,90,218,63],"metal_supplier":[38,75,17,29,212,13],"sheet_metal_fabricator":[64,245]}
OUTCOMES={"supported","insufficient_evidence","source_unreachable"}
ROLES={"producer","trader_distributor","processor_service_provider","end_user"}


def require(ok):
    if not ok:
        raise RuntimeError("Quality audit contract mismatch")


def read_cohort(path):
    require(path.is_file() and path.stat().st_size==20498)
    require(hashlib.sha256(path.read_bytes()).hexdigest()==ARTIFACT_SHA256)
    with zipfile.ZipFile(path) as archive:
        require(archive.namelist()==["germany-audit.json"])
        require(archive.getinfo("germany-audit.json").file_size<=2_000_000)
        source=json.loads(archive.read("germany-audit.json"))
    require(source["contract"]=="net-de-auto1-discovery-audit-v1"
            and source["country"]=="DE" and source["release"]=="2026-11-18.0"
            and source["returned_candidates"]==250 and source["published"]==0
            and source["staged"]==0)
    rows=source["candidates"]
    require(len(rows)==250 and len({r["domain"] for r in rows})==250)
    selected=[]
    for category,indices in COHORT.items():
        for i in indices:
            require(type(i) is int and 0<=i<len(rows))
            row=rows[i]
            require(row["category_hint"]==category and de.valid_domain(row["domain"])
                    and row["country_hint"]=="DE"
                    and row["source_license"]=="CDLA-Permissive-2.0"
                    and row["status"]=="research_only")
            selected.append((category,row["domain"]))
    require(len(selected)==24 and len({d for _,d in selected})==24)
    return selected


def attempt(item):
    category,domain=item
    trace={}
    finding=de.inspect({"domain":domain},diagnostics=trace)
    outcome=finding["outcome"]
    require(outcome in OUTCOMES and trace["reason"] in de.DIAGNOSTIC_REASONS)
    require(type(trace["pages_attempted"]) is int and type(trace["pages_reached"]) is int
            and 0<=trace["pages_reached"]<=trace["pages_attempted"]<=de.MAX_PAGES
            and type(trace["notice_reached"]) is bool
            and set(trace["fetch_errors"])<=de.FETCH_REASONS
            and all(type(v) is int and 1<=v<=de.MAX_PAGES for v in trace["fetch_errors"].values()))
    role=None
    if outcome=="supported":
        role=finding["role"]
        require(role in ROLES and finding["country_code"]=="DE"
                and finding["publication_eligible"] is False and finding["rights_attested"] is False)
    return category,outcome,trace,role


def audit(path):
    items=read_cohort(path)
    by_category={c:Counter() for c in COHORT}
    reasons=Counter()
    outcomes=Counter()
    errors=Counter()
    roles=Counter()
    pages_attempted=pages_reached=notice_reached=restricted=0
    # Only finite aggregate keys are returned from workers, never domain or HTML.
    with concurrent.futures.ThreadPoolExecutor(max_workers=de.MAX_CONCURRENCY) as executor:
        for category,outcome,trace,role in executor.map(attempt,items):
            by_category[category][outcome]+=1
            outcomes[outcome]+=1
            reasons[trace["reason"]]+=1
            errors.update(trace["fetch_errors"])
            pages_attempted+=trace["pages_attempted"]
            pages_reached+=trace["pages_reached"]
            notice_reached+=int(trace["notice_reached"])
            if role:
                roles[role]+=1
    require(sum(outcomes.values())==sum(reasons.values())==24)
    return {"contract":"net-de-quality-audit-v1","attempted":24,
            "cohort":{k:len(v) for k,v in COHORT.items()},
            "outcomes":dict(outcomes),"reasons":dict(reasons),"fetch_errors":dict(errors),
            "pages_attempted":pages_attempted,"pages_reached":pages_reached,
            "notice_reached":notice_reached,"roles":dict(roles),
            "by_category":{k:dict(v) for k,v in by_category.items()},
            "published":0,"staged":0,"db_writes":0}


if __name__=="__main__":
    try:
        parser=argparse.ArgumentParser(description=__doc__)
        parser.add_argument("--archive",required=True,type=Path)
        result=audit(parser.parse_args().archive)
        print("DE_QUALITY_AUDIT="+json.dumps(result,sort_keys=True),flush=True)
    except Exception:
        # This repository is public; no raw exception/site/URL/HTML is logged.
        print("DE_QUALITY_AUDIT_STOP=inspect_contract",flush=True)
        raise SystemExit(1) from None
