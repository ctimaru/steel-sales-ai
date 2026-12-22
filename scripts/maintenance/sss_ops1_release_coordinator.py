#!/usr/bin/env python3
"""OPS1.F.3.A: read-only queue admission for registered autonomous releases.

A recommendation is NOT a merge authorization or a distributed lock. Consume a
fresh snapshot immediately before the existing owner-authenticated merge. The
canonical autonomous admission/PLAN/APPLY guards remain the write authority.
"""
from datetime import datetime, timezone
import json
import re
from urllib.parse import urlencode

from net_de_maintenance_candidate import api as github_api
from net_geo4_staging_runner import pinned_file as github_file
import sss_ops1_autonomous_admission as a
from sss_ops1_runner import verify_runs

REPO = a.REPO
WF_ID = 452287750
STATUSES = ("queued", "in_progress", "waiting", "requested", "pending")
SHA = a.SHA
require = a.require

def endpoint(path, **params):
    return "repos/" + REPO + "/" + path + ("?" + urlencode(params) if params else "")

def main_sha(api):
    m = api(endpoint("branches/main"))
    sha = m.get("commit", {}).get("sha", "")
    require(m.get("protected") is True and re.fullmatch(SHA, sha), "Protected main unavailable")
    return sha

def complete(result, key):
    values = result.get(key)
    require(isinstance(values, list) and result.get("total_count") == len(values)
            and len(values) < 100, "Incomplete or ambiguous GitHub evidence")
    return values

def exact_list(values):
    require(isinstance(values, list) and len(values) < 100, "Incomplete GitHub list")
    return values

def release_path(path):
    path = path.split("@", 1)[0]
    return (path.startswith(".github/workflows/sss-ops1-") or
            path.startswith(".github/workflows/staging-ready") or
            path in (".github/workflows/sss-maintenance-staging.yml",
                     ".github/workflows/net-de-staging-first-cycle.yml",
                     ".github/workflows/net-geo4-staging-maintenance.yml",
                     ".github/workflows/net-it-autofeed5-staging-baseline.yml",
                     ".github/workflows/crawl-it68-approved-source-staging.yml",
                     ".github/workflows/sec-p0-staging-global-search-jwt.yml",
                     ".github/workflows/sec-p0-staging-worker-health.yml"))

def workflow_inventory(api, main):
    rows=api(endpoint("contents/.github/workflows",ref=main))
    # GitHub contents directory API returns up to 1000 entries. Refuse an
    # ambiguous inventory, and require the canonical autonomous workflow.
    require(isinstance(rows,list) and 0<len(rows)<1000,"Incomplete workflow inventory")
    paths=[r["path"] for r in rows if r.get("type")=="file" and release_path(r.get("path",""))]
    require(a.WORKFLOW in paths and len(paths)==len(set(paths)) and
            all(re.fullmatch(r"\.github/workflows/[a-zA-Z0-9._-]+\.ya?ml",p) for p in paths),
            "Invalid release workflow inventory")
    return sorted(paths)

def active_releases(api, main):
    active = {}
    inventory=None
    for status in STATUSES:
        try:
            runs=complete(api(endpoint("actions/runs",branch="main",status=status,per_page=100)),"workflow_runs")
        except RuntimeError:
            # GitHub's aggregate endpoint can include dynamic/prebuild records
            # in total_count without returning them in workflow_runs. Never
            # treat a partial list as empty: obtain complete scoped results.
            inventory=inventory if inventory is not None else workflow_inventory(api,main)
            runs=[]
            for path in inventory:
                filename=path.rsplit("/",1)[1]
                scoped=complete(api(endpoint("actions/workflows/"+filename+"/runs",branch="main",status=status,per_page=100)),"workflow_runs")
                require(all(r.get("path","").split("@",1)[0]==path for r in scoped),
                        "Scoped workflow run differs from inventory")
                runs.extend(scoped)
        for r in runs:
            if r.get("head_branch") == "main" and r.get("event") != "pull_request" and release_path(r.get("path", "")):
                require(type(r.get("id")) is int and r["id"] > 0, "Invalid release run")
                active[r["id"]] = dict(id=r["id"], status=r.get("status"), path=r["path"], sha=r.get("head_sha"))
    return sorted(active.values(), key=lambda r:r["id"])

def exact_identity(p, branch):
    h, b = p.get("head", {}), p.get("base", {})
    return (type(p.get("number")) is int and p["number"] > 0 and
            a.owner(p.get("user")) and not p.get("draft") and h.get("ref")==branch and
            re.fullmatch(SHA, h.get("sha", "")) and h.get("repo",{}).get("full_name")==REPO and
            b.get("ref")=="main" and b.get("repo",{}).get("full_name")==REPO)

def gate_runs(api, p, branch):
    sha=p["head"]["sha"]
    runs=complete(api(endpoint("actions/runs",head_sha=sha,per_page=100)), "workflow_runs")
    latest={}
    for r in runs:
        if (r.get("head_sha")==sha and r.get("head_branch")==branch and r.get("event")=="pull_request"
            and r.get("repository",{}).get("full_name")==REPO and r.get("head_repository",{}).get("full_name")==REPO):
            key=r.get("workflow_id")
            require(type(key) is int and type(r.get("id")) is int,"Invalid CI identity")
            order=(r.get("created_at",""),r.get("run_attempt",0),r["id"])
            if key not in latest or order>latest[key][0]:
                latest[key]=(order,r)
    gates=[a.b.GATES[0],[WF_ID,a.WORKFLOW_NAME,a.WORKFLOW,None]]
    try:
        verify_runs(runs,dict(accepted_sha=sha,branch=branch,gates=gates))
    except RuntimeError:
        return False
    return all(r.get("status")=="completed" and r.get("conclusion")=="success"
               for _,r in latest.values())

def prior_result(api, p):
    sha=p.get("merge_commit_sha","")
    require(a.owner(p.get("merged_by")) and re.fullmatch(SHA,sha), "Untrusted permit merge")
    result=complete(api(endpoint("actions/runs",head_sha=sha,per_page=100)), "workflow_runs")
    matches=[r for r in result if r.get("workflow_id")==WF_ID and r.get("head_sha")==sha
        and r.get("head_branch")=="main" and r.get("event")=="push"
        and r.get("path","").split("@",1)[0]==a.WORKFLOW and r.get("name")==a.WORKFLOW_NAME
        and r.get("repository",{}).get("full_name")==REPO and r.get("head_repository",{}).get("full_name")==REPO]
    if len(matches)!=1:
        return "reconcile",None
    r=matches[0]
    rid=r.get("id")
    require(type(rid) is int and rid>0,"Invalid prior run ID")
    if r.get("status")!="completed":
        return "running",rid
    if r.get("conclusion")!="success" or r.get("run_attempt")!=1 or not a.owner(r.get("actor")) or not a.owner(r.get("triggering_actor")):
        return "reconcile",rid
    try:
        a.one_job(api,rid,"preflight",sha,"completed","success")
        a.one_job(api,rid,"plan",sha,"completed","success")
        a.one_job(api,rid,"apply",sha,"completed","success")
    except RuntimeError:
        return "reconcile",rid
    return "verified_by_runner",rid

def slot(api, pinned, batch, entry, main, now):
    adapter,path,branch=entry
    rows=exact_list(api(endpoint("pulls",state="all",head=a.OWNER+":"+branch,base="main",per_page=100)))
    row=dict(batch=batch, target="staging", source_pr=adapter.PR, source_sha=adapter.SOURCE_SHA,
             migration=adapter.FILE, permit_path=path, state="not_requested", pr=None, head=None, run=None)
    if not rows:return row
    if len(rows)!=1:return {**row,"state":"reconcile"}
    p=api(endpoint("pulls/"+str(rows[0]["number"])))
    row.update(pr=p.get("number"),head=p.get("head",{}).get("sha"),created=p.get("created_at",""))
    if not exact_identity(p,branch):return {**row,"state":"reconcile"}
    if p.get("merged") is True:
        state,run=prior_result(api,p)
        return {**row,"state":state,"run":run}
    if p.get("state")!="open":return {**row,"state":"closed_without_release"}
    changes=exact_list(api(endpoint("pulls/"+str(p["number"])+"/files",per_page=100)))
    if (p.get("changed_files")!=1 or len(changes)!=1 or changes[0].get("filename")!=path
        or changes[0].get("status")!="added" or not re.fullmatch(SHA,changes[0].get("sha",""))):
        return {**row,"state":"invalid_permit"}
    try:
        data=pinned(path,p["head"]["sha"],changes[0]["sha"])
        # A proposed merge must be within its own bounded validity window.
        row["permit_digest"]=a.parse_permit(data,now.isoformat(),now,batch)
    except RuntimeError:
        return {**row,"state":"invalid_permit"}
    compare=api(endpoint("compare/"+main+"..."+p["head"]["sha"]))
    if p.get("base",{}).get("sha")!=main or compare.get("status")!="ahead" or compare.get("behind_by")!=0:
        return {**row,"state":"base_drift"}
    if not gate_runs(api,p,branch):return {**row,"state":"ci_pending"}
    if p.get("mergeable_state")!="clean":return {**row,"state":"merge_blocked"}
    return {**row,"state":"ready"}

def snapshot(api=github_api,pinned=github_file,now=None):
    now=now or datetime.now(timezone.utc)
    result=dict(schema=1,repository=REPO,target="staging",observed_at=now.isoformat(),
                main=None,queue=[],active=[],next=None,state="hold",reason=None,
                release_authorized=False,mutation_allowed=False,distributed_lock=False,
                extra_budget_eur=0,actual_billed_cost=None)
    stage="main"
    try:
        main=main_sha(api);result["main"]=main
        stage="active_before";result["active"]=active_releases(api,main)
        stage="registered_permits";result["queue"]=[slot(api,pinned,batch,entry,main,now) for batch,entry in a.SCOPES.items()]
        stage="active_after";result["active"]=sorted({r["id"]:r for r in result["active"]+active_releases(api,main)}.values(), key=lambda r:r["id"])
        stage="main_readback";require(main_sha(api)==main,"Main moved during queue inspection")
        states={x["state"] for x in result["queue"]}
        if "reconcile" in states:
            result["reason"]="Uncertain prior permit/run; reconcile ledger and catalog before next release"
        elif result["active"] or "running" in states:
            result["reason"]="A protected release is active; keep main stable"
        else:
            ready=sorted((x for x in result["queue"] if x["state"]=="ready"),
                         key=lambda x:(x.get("created",""),x["pr"]))
            if ready:
                result["state"]="recommendation"
                result["next"]={k:ready[0][k] for k in ("batch","pr","head","permit_digest")}
                result["reason"]="Recheck immediately before the existing authorized merge"
            else:
                result["state"]="idle";result["reason"]="No qualified open permit"
    except (RuntimeError, ValueError, KeyError, TypeError, AttributeError) as error:
        # Never publish API responses, credentials or arbitrary exception strings.
        result.update(state="hold",next=None,reason="Incomplete, changed or invalid release evidence",snapshot_error=True,error_stage=stage)
    return result

SAFE_IDLE_STATES = frozenset(("verified_by_runner","not_requested","closed_without_release"))
MAX_WINDOW_SECONDS = 120

def window(observe=snapshot, clock=None, expected=None, ordinary_main=None):
    """Double-read gate for cooperating callers, not a merge grant or lock."""
    clock=clock or (lambda:datetime.now(timezone.utc))
    out=dict(schema=1,repository=REPO,target="staging",state="hold",main=None,
             next=None,merge_window_clear=False,release_authorized=False,
             mutation_allowed=False,distributed_lock=False,reason=None)
    try:
        require(expected is None or ordinary_main is None,"Choose one mode")
        started=clock()
        first=observe()
        second=observe()
        finished=clock()
        require(0<=(finished-started).total_seconds()<=MAX_WINDOW_SECONDS,
                "Observation exceeded the time limit")
        for s in (first,second):
            require(s.get("schema")==1 and s.get("repository")==REPO and s.get("target")=="staging"
                    and s.get("mutation_allowed") is False and s.get("release_authorized") is False
                    and s.get("distributed_lock") is False and not s.get("snapshot_error")
                    and s.get("active")==[] and isinstance(s.get("queue"),list)
                    and re.fullmatch(SHA,s.get("main") or "")
                    and started<=a.utc(s["observed_at"])<=finished,
                    "Uncertain or stale release observation")
        require(first["main"]==second["main"] and first["state"]==second["state"]
                and first["next"]==second["next"] and first["queue"]==second["queue"],
                "Release queue changed during observation")
        out["main"]=second["main"]
        out["observed_at"]=finished.isoformat()
        require(ordinary_main is None or ordinary_main==second["main"],"Ordinary base differs")
        if second["state"]=="recommendation":
            pick=second["next"]
            require(isinstance(pick,dict) and set(pick)=={"batch","pr","head","permit_digest"}
                    and pick["batch"] in a.SCOPES and type(pick["pr"]) is int and pick["pr"]>0
                    and re.fullmatch(SHA,pick["head"]) and re.fullmatch(a.DIGEST,pick["permit_digest"]),
                    "Invalid recommendation")
            out.update(state="reserved_for_permit",next=pick,
                       reason="Only the exact first queued permit can be considered")
            if expected is not None:
                require(expected=={"main":second["main"],**pick},"Requested permit or base differs")
                out.update(state="permit_window_clear",merge_window_clear=True,
                           reason="Fresh exact recommendation; existing authorized merge only")
        elif second["state"]=="idle":
            require(expected is None,"Requested permit no longer ready")
            require(len(second["queue"])==len(a.SCOPES)
                    and {row.get("batch") for row in second["queue"]}==set(a.SCOPES)
                    and all(row.get("state") in SAFE_IDLE_STATES for row in second["queue"]),
                    "Registered permit is pending or uncertain")
            out.update(state="ordinary_window_clear",merge_window_clear=True,
                       reason="No registered release reserved; independent merge gates still required")
        else:
            out["reason"]="Protected release is active or uncertain"
    except (RuntimeError, ValueError, KeyError, TypeError, AttributeError):
        out.update(state="hold",next=None,merge_window_clear=False,
                   reason="Incomplete, stale, changed or ineligible window evidence")
    return out

if __name__=="__main__":
    import argparse
    parser=argparse.ArgumentParser(description="Read-only OPS1 release coordination")
    modes=parser.add_mutually_exclusive_group()
    modes.add_argument("--window",action="store_true",help="Observe current release window")
    modes.add_argument("--check-permit",action="store_true",help="Check exact reserved permit")
    modes.add_argument("--check-ordinary",action="store_true",help="Check unreserved window on exact main")
    parser.add_argument("--main")
    parser.add_argument("--batch")
    parser.add_argument("--pr",type=int)
    parser.add_argument("--head")
    parser.add_argument("--digest")
    args=parser.parse_args()
    fields=(args.batch,args.pr,args.head,args.digest)
    if args.check_permit:
        if args.main is None or not all(x is not None for x in fields):
            parser.error("--check-permit requires --main --batch --pr --head --digest")
        data=window(expected=dict(main=args.main,batch=args.batch,pr=args.pr,
                                  head=args.head,permit_digest=args.digest))
    elif args.check_ordinary:
        if args.main is None or any(x is not None for x in fields):
            parser.error("--check-ordinary requires only --main")
        data=window(ordinary_main=args.main)
    elif args.main is not None or any(x is not None for x in fields):
        parser.error("Exact arguments require a check mode")
    else:
        data=window() if args.window else snapshot()
    print(json.dumps(data,sort_keys=True,indent=2))
    raise SystemExit(1 if data.get("snapshot_error") or
                     ((args.check_permit or args.check_ordinary) and not data["merge_window_clear"]) else 0)
