#!/usr/bin/env python3
"""Read only GitHub candidate selection. No DB secret present in this process."""
from __future__ import annotations

import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

from net_de_staging_runner import FILES, require, hosted_intent
from net_de_owner_command import owner_command, verify_live_comment

REPO = "ctimaru/steel-sales-ai"
PR = 1672
BASE = "main"
BRANCH = "feat/net-de-auto1-integrated-release"
# IDs from the actual successful GitHub runs, not mutable display names.
# The workflow definitions are additionally frozen to the previously examined
# immutable reference. Changes to trusted CI require a new reviewed tooling PR.
GATE_REFERENCE = "9adc88df8dd8e24c837fa60f2f9bfb021f7dfe96"
# Main's P0 changed only to add the industrial-service SQL acceptance.
# Retain the immutable DE reference for the other five definitions.
GATE_REFERENCE_OVERRIDES = {358887567: "0ae24823c28f0bb9dc2c9f8bbffd3ec908f321d6"}
GATES = {
    358887567: "P0 Required Gate",
    431857632: "COMPANY-UX2 Chrome Responsive Acceptance",
    438407588: "NET-DE-AUTO1.B database acceptance",
    438410392: "NET-DE-AUTO1.C first-party verifier acceptance",
    438428218: "NET-DE-AUTO1.C2 cycle acceptance",
    438399906: "NET-DE-AUTO1 - Germany discovery audit",
}
REVIEW_BOT = "chatgpt-codex-connector[bot]"
OFFLINE_SHA = "d30e652bfef2aac15fd054a92be87630169ebcff"


def api(path, *args):
    # The runner can also call this after its credential-bearing step starts.
    # Do not let GitHub CLI inherit database URLs, passwords or libpq variables.
    env={k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","GH_TOKEN") if k in os.environ}
    require(bool(env.get("GH_TOKEN")),"Missing read-only GitHub credential")
    p = subprocess.run(["gh","api",path,*args], text=True, capture_output=True,
                       check=False, timeout=60,env=env)
    require(p.returncode == 0, "GitHub API read failed")
    return json.loads(p.stdout)


def verify_pr(pr):
    require(pr["head"]["repo"]["full_name"] == REPO
            and pr["head"]["ref"] == BRANCH
            and pr["base"]["ref"] == BASE
            and pr["state"] == "open", "Unexpected DE pull request identity")
    sha = pr["head"]["sha"]
    require(re.fullmatch(r"[a-f0-9]{40}", sha), "Invalid PR SHA")
    return sha


def workflow_paths(sha):
    paths = {}
    for workflow_id, name in GATES.items():
        wf = api("repos/"+REPO+"/actions/workflows/"+str(workflow_id))
        path = wf.get("path","")
        require(wf.get("id")==workflow_id and wf.get("name")==name
                and re.fullmatch(r"[.]github/workflows/[A-Za-z0-9_.-]+[.]ya?ml",path),
                "Trusted workflow identity differs")
        reference = GATE_REFERENCE_OVERRIDES.get(workflow_id,GATE_REFERENCE)
        old = api("repos/"+REPO+"/contents/"+path+"?ref="+reference)
        current = api("repos/"+REPO+"/contents/"+path+"?ref="+sha)
        require(old.get("type")=="file" and current.get("type")=="file"
                and re.fullmatch(r"[a-f0-9]{40}",old.get("sha",""))
                and current.get("sha")==old["sha"],
                "Trusted workflow definition changed; review tooling allowlist")
        paths[workflow_id]=path
    require(len(set(paths.values()))==len(GATES),"Duplicate trusted workflow paths")
    return paths


def verify_runs(runs, sha, paths):
    require(set(paths)==set(GATES),"Incomplete trusted workflow identities")
    latest = {}
    for run in sorted(runs, key=lambda x: (x.get("created_at",""),
                                          x.get("run_attempt",0),x.get("id",0))):
        workflow_id=run.get("workflow_id")
        if (workflow_id in GATES and run.get("head_sha")==sha
                and run.get("event")=="pull_request"
                and run.get("head_branch")==BRANCH
                and run.get("head_repository",{}).get("full_name")==REPO
                and run.get("repository",{}).get("full_name")==REPO
                and run.get("path","").split("@",1)[0]==paths[workflow_id]
                and run.get("name")==GATES[workflow_id]):
            latest[workflow_id]=run
    require(set(latest)==set(GATES)
            and all(x.get("status")=="completed" and x.get("conclusion")=="success"
                    for x in latest.values()), "Required exact-head trusted CI not green")


def verify_review(comments, sha, threads):
    states = []
    for comment in comments:
        if comment.get("user",{}).get("login") != REVIEW_BOT:
            continue
        for line in comment.get("body","").splitlines():
            match = re.fullmatch(r"<!-- codex-review-state:v1 (.+) -->",line.strip())
            if match:
                states.append(json.loads(match.group(1)).get("code_review") or {})
    require(states and states[-1].get("commit_sha") == sha
            and states[-1].get("status") == "completed"
            and states[-1].get("has_unresolved_findings") is False,
            "Independent exact-head review not clean")
    require(not threads.get("pageInfo",{}).get("hasNextPage")
            and all(t.get("isResolved") is True for t in threads["nodes"]),
            "Unresolved or uninspected review threads")


def apply_gate(pr, sha):
    require(not pr["draft"] and pr.get("mergeable") is True,
            "DE PR must be ready and mergeable")
    main = api("repos/"+REPO+"/git/ref/heads/main")["object"]["sha"]
    comparison = api("repos/"+REPO+"/compare/"+main+"..."+sha)
    require(comparison.get("behind_by") == 0, "DE candidate is behind protected main")
    runs = api("repos/"+REPO+"/actions/runs?head_sha="+sha+"&event=pull_request&per_page=100")
    require(runs.get("total_count",0) <= 100, "Incomplete CI inspection")
    verify_runs(runs["workflow_runs"], sha, workflow_paths(sha))
    pages = api("repos/"+REPO+"/issues/"+str(PR)+"/comments?per_page=100",
                "--paginate","--slurp")
    comments = sorted([c for page in pages for c in page],
                      key=lambda x: (x.get("updated_at",""),x.get("id",0)))
    graphql = api("graphql","-f",
        "query=query { repository(owner: \"ctimaru\", name: \"steel-sales-ai\") "
        "{ pullRequest(number: 1672) { reviewThreads(first: 100) "
        "{ nodes { isResolved } pageInfo { hasNextPage } } } } }")
    verify_review(comments,sha,graphql["data"]["repository"]["pullRequest"]["reviewThreads"])


def current_owner_command(sha, mode, *, full_gate=False):
    """Live revalidation, including after setup-cli and immediately before writes."""
    (command_mode,approval,requested,digest),comment=owner_command()
    require(command_mode==mode and requested==sha
            and os.environ.get("MAINT_APPROVAL")==approval
            and os.environ.get("MAINT_REQUESTED_SHA")==requested
            and os.environ.get("MAINT_APPROVED_MANIFEST","")==digest,
            "Owner authorization no longer matches operation")
    def check_live():
        require(api("repos/"+REPO+"/git/ref/heads/main")["object"]["sha"]==os.environ.get("GITHUB_SHA"),
                "Owner command tooling is not current main")
        verify_live_comment(comment,api("repos/"+REPO+"/issues/comments/"+str(comment["id"])))
        pr=api("repos/"+REPO+"/pulls/"+str(PR))
        require(verify_pr(pr)==sha,"Owner command candidate changed")
        return pr
    pr=check_live()
    if mode=="apply" and full_gate:
        apply_gate(pr,sha)
        # Recheck after the potentially slow CI and review API calls.
        check_live()
    return True


def fetch_files(sha, out):
    out.mkdir(mode=0o700,parents=True,exist_ok=False)
    for name,digest in FILES.items():
        result = api("repos/"+REPO+"/contents/supabase/migrations/"+name+"?ref="+sha)
        require(result.get("encoding")=="base64" and result.get("type")=="file",
                "Unexpected candidate SQL source")
        data = base64.b64decode(result["content"])
        require(hashlib.sha256(data).hexdigest()==digest,"Pinned candidate SQL differs")
        (out/name).write_bytes(data)


def main():
    mode = os.environ.get("MAINT_MODE","")
    requested = os.environ.get("MAINT_REQUESTED_SHA","")
    output = Path(os.environ["MAINT_CANDIDATE_DIR"])
    require("STAGING_READY1_DB_URL" not in os.environ,
            "Candidate inspection must not receive database secret")
    if mode == "offline":
        fetch_files(OFFLINE_SHA,output)
        print("OFFLINE_PINNED_FILES=PASS")
        return
    approval=os.environ.get("MAINT_APPROVAL","")
    manifest=os.environ.get("MAINT_APPROVED_MANIFEST","")
    comment=None
    if os.environ.get("GITHUB_EVENT_NAME")=="issue_comment":
        (mode,approval,requested,manifest),comment=owner_command()
        verify_live_comment(comment,api("repos/"+REPO+"/issues/comments/"+str(comment["id"])))
        os.environ["MAINT_REQUESTED_SHA"]=requested
        os.environ["MAINT_APPROVED_MANIFEST"]=manifest
        require(api("repos/"+REPO+"/git/ref/heads/main")["object"]["sha"]==os.environ.get("GITHUB_SHA"),
                "Owner command tooling is not current main")
    hosted_intent(mode,approval)
    pr = api("repos/"+REPO+"/pulls/"+str(PR))
    sha = verify_pr(pr)
    require(not requested or requested==sha,"Requested candidate no longer current")
    if mode=="apply":
        require(requested==sha,"Apply requires exact approved current candidate")
        apply_gate(pr,sha)
    fetch_files(sha,output)
    # Recheck after fetch; never run code from the candidate checkout.
    require(verify_pr(api("repos/"+REPO+"/pulls/"+str(PR)))==sha,"Candidate changed")
    if comment is not None:
        verify_live_comment(comment,api("repos/"+REPO+"/issues/comments/"+str(comment["id"])))
        require(api("repos/"+REPO+"/git/ref/heads/main")["object"]["sha"]==os.environ.get("GITHUB_SHA"),
                "Main changed during owner command validation")
    # All outputs are validated enum/hex strings, never arbitrary comment text.
    require(re.fullmatch(r"[a-f0-9]{40}",requested) or not requested,"Invalid requested SHA")
    require(re.fullmatch(r"[a-f0-9]{64}",manifest) or not manifest,"Invalid approved manifest")
    with open(os.environ["GITHUB_OUTPUT"],"a",encoding="utf-8") as handle:
        handle.write("mode="+mode+"\n")
        handle.write("approval="+approval+"\n")
        handle.write("requested_sha="+requested+"\n")
        handle.write("manifest="+manifest+"\n")
        handle.write("candidate_sha="+sha+"\n")
        handle.write("review_gate="+("passed" if mode=="apply" else "not_required")+"\n")
    print("CANDIDATE_FILES=PASS")


if __name__=="__main__":
    try:
        main()
    except (RuntimeError, ValueError, KeyError, OSError, subprocess.SubprocessError) as err:
        print("CANDIDATE_STOP="+(str(err) if isinstance(err,RuntimeError) else "invalid API result"))
        raise SystemExit(1) from None
