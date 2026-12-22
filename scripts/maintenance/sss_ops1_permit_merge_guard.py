#!/usr/bin/env python3
"""OPS1.F.3.C: exact staging-permit merge interlock for the existing owner.

No new authorization, general PR merge, auto-merge setting, credential or
workflow trigger. The existing protected merge and downstream OPS1 remain
authoritative. The write path is explicit, never invoked from CI.
"""
import argparse
from datetime import datetime, timezone
import json
import os
import re
import subprocess
import sys

import sss_ops1_autonomous_admission as a
import sss_ops1_release_coordinator as c

REPO = a.REPO
require = a.require

def expected_permit(main, batch, pr, head, permit_digest):
    require(batch in a.SCOPES and type(pr) is int and pr > 0
            and isinstance(main, str) and re.fullmatch(a.SHA, main)
            and isinstance(head, str) and re.fullmatch(a.SHA, head)
            and isinstance(permit_digest, str) and re.fullmatch(a.DIGEST, permit_digest),
            "Exact registered staging permit required")
    return dict(main=main, batch=batch, pr=pr, head=head, permit_digest=permit_digest)

def guard(expected, api=c.github_api, observe=c.window, pinned=c.github_file, clock=None):
    """Call immediately before an already authorized merge; never cache clearance."""
    clock = clock or (lambda: datetime.now(timezone.utc))
    require(expected == expected_permit(**expected), "Invalid exact permit request")
    require(a.owner(api("user")), "Existing authenticated owner required")
    window = observe(expected=expected)
    require(window.get("schema")==1 and window.get("repository")==REPO
            and window.get("target")=="staging"
            and window.get("state")=="permit_window_clear"
            and window.get("merge_window_clear") is True
            and window.get("mutation_allowed") is False
            and window.get("release_authorized") is False
            and window.get("distributed_lock") is False
            and window.get("main")==expected["main"]
            and window.get("next")=={k:v for k,v in expected.items() if k!="main"},
            "Release window not clear")
    _, path, branch = a.scope(expected["batch"])
    number = expected["pr"]
    p = api(c.endpoint("pulls/"+str(number)))
    require(p.get("number")==number and p.get("state")=="open" and p.get("merged") is False
            and p.get("draft") is False and p.get("mergeable_state")=="clean"
            and c.exact_identity(p,branch)
            and p["head"]["sha"]==expected["head"] and p["base"]["sha"]==expected["main"],
            "Permit or base changed after observation")
    files = c.exact_list(api(c.endpoint("pulls/"+str(number)+"/files",per_page=100)))
    require(p.get("changed_files")==1 and len(files)==1 and files[0].get("filename")==path
            and files[0].get("status")=="added" and re.fullmatch(a.SHA,files[0].get("sha","")),
            "Permit changed after observation")
    now = clock()
    require(a.parse_permit(pinned(path,expected["head"],files[0]["sha"]),
                           now.isoformat(),now,expected["batch"])==expected["permit_digest"],
            "Permit digest or validity changed")
    reviews=c.exact_list(api(c.endpoint("pulls/"+str(number)+"/reviews",per_page=100)))
    comments=c.exact_list(api(c.endpoint("pulls/"+str(number)+"/comments",per_page=100)))
    # Conservative: review findings/comments require separate reconciliation.
    require(not comments and all(r.get("state") in ("APPROVED","COMMENTED","DISMISSED")
                                 for r in reviews), "Review evidence requires reconciliation")
    require(c.gate_runs(api,p,branch), "Exact-head CI changed")
    cmp=api(c.endpoint("compare/"+expected["main"]+"..."+expected["head"]))
    require(cmp.get("status")=="ahead" and cmp.get("behind_by")==0,"Permit base drift")
    require(not c.active_releases(api,expected["main"]), "A release became active")
    require(c.main_sha(api)==expected["main"],"Protected main changed")
    require(0<=(clock()-a.utc(window.get("observed_at"))).total_seconds()<=60,
            "Release window expired during merge check")
    return True

def owner_merge(number, head):
    # This is the existing GitHub protected merge endpoint, with exact head.
    # No --admin, auto-merge, branch push, token creation or retries.
    require(os.environ.get("GITHUB_ACTIONS")!="true","Write path forbidden from Actions")
    env={k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","GH_TOKEN") if k in os.environ}
    require(bool(env.get("GH_TOKEN")),"Existing owner token required")
    try:
        proc=subprocess.run(["gh","api","--method","PUT",c.endpoint("pulls/"+str(number)+"/merge"),
                             "-f","sha="+head,"-f","merge_method=merge"],
                            env=env,capture_output=True,text=True,timeout=60,check=False)
        require(proc.returncode==0,"Merge response uncertain; reconcile, do not retry")
        return json.loads(proc.stdout)
    except (OSError,ValueError,subprocess.SubprocessError):
        raise RuntimeError("Merge response uncertain; reconcile, do not retry") from None

def execute(expected, *, merge=False, api=c.github_api, observe=c.window,
            pinned=c.github_file, clock=None, writer=owner_merge):
    require(type(merge) is bool,"Explicit execution mode required")
    guard(expected,api,observe,pinned,clock)
    if not merge:
        return {"state":"checked_not_merged","pr":expected["pr"],"head":expected["head"],
                "release_authorized":False,"migration_applied":False}
    result=writer(expected["pr"],expected["head"])
    sha=result.get("sha","")
    require(result.get("merged") is True and re.fullmatch(a.SHA,sha),
            "Merge response uncertain; reconcile, do not retry")
    # Read back the exact merge parents. Never retry even if readback fails.
    commit=api(c.endpoint("git/commits/"+sha))
    p=api(c.endpoint("pulls/"+str(expected["pr"])))
    require(commit.get("sha")==sha and [x.get("sha") for x in commit.get("parents",[])]
            ==[expected["main"],expected["head"]] and p.get("merged") is True
            and p.get("merge_commit_sha")==sha and a.owner(p.get("merged_by")),
            "Merge requires reconciliation; do not retry")
    return {"state":"merged_not_applied","pr":expected["pr"],"merge_sha":sha,
            "release_authorized":False,"migration_applied":False}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--main",required=True)
    parser.add_argument("--batch",required=True)
    parser.add_argument("--pr",type=int,required=True)
    parser.add_argument("--head",required=True)
    parser.add_argument("--permit-digest",required=True)
    parser.add_argument("--merge",action="store_true",help="Existing owner-approved exact permit only")
    args=parser.parse_args()
    expected=expected_permit(args.main,args.batch,args.pr,args.head,args.permit_digest)
    # Require a clean, exact protected-main checkout before using the live CLI.
    for cmd,wanted in ((["git","rev-parse","HEAD"],args.main),
                       (["git","status","--porcelain","--untracked-files=all"],"")):
        proc=subprocess.run(cmd,capture_output=True,text=True,timeout=15,check=False)
        require(proc.returncode==0 and proc.stdout.strip()==wanted,"Trusted clean checkout required")
    print(json.dumps(execute(expected,merge=args.merge),sort_keys=True,indent=2))

if __name__=="__main__":
    try:
        main()
    except (RuntimeError,ValueError,KeyError,TypeError,AttributeError,OSError,subprocess.SubprocessError):
        print("OPS1 permit merge stopped or uncertain; reconcile before another operation",file=sys.stderr)
        sys.exit(1)
