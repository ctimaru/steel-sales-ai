"""Narrow owner-authorized command ingress for DE staging only.

No commands from PR code, bots, collaborators, edits, reruns or arbitrary
comment text. Never evaluate comment text as shell or Python.
"""
import json
import os
from pathlib import Path
import re
from datetime import datetime, timezone

REPO = "ctimaru/steel-sales-ai"
PR = 1672
OWNER = "ctimaru"
OWNER_ID = 22219219
PLAN = "SSS_STAGING_PLAN"
APPLY = "SSS_STAGING_APPLY_REVIEWED"


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def parse_command(body):
    require(isinstance(body,str),"Invalid maintenance command")
    plan = re.fullmatch(PLAN+r" ([a-f0-9]{40})",body)
    if plan:
        return ("plan",PLAN,plan.group(1),"")
    apply = re.fullmatch(APPLY+r" ([a-f0-9]{40}) ([a-f0-9]{64})",body)
    if apply:
        return ("apply",APPLY,apply.group(1),apply.group(2))
    raise RuntimeError("Maintenance command must be an exact PLAN or APPLY")


def owner_command(environ=None, event=None, now=None):
    e=os.environ if environ is None else environ
    require(e.get("GITHUB_EVENT_NAME")=="issue_comment"
            and e.get("GITHUB_REF")=="refs/heads/main"
            and e.get("GITHUB_REF_PROTECTED")=="true"
            and e.get("GITHUB_REPOSITORY")==REPO
            and e.get("GITHUB_ACTOR")==OWNER
            and e.get("GITHUB_ACTOR_ID")==str(OWNER_ID)
            and e.get("GITHUB_TRIGGERING_ACTOR")==OWNER
            and e.get("GITHUB_RUN_ATTEMPT")=="1",
            "Owner command requires original owner event on protected main")
    event=json.loads(Path(e["GITHUB_EVENT_PATH"]).read_text(encoding="utf-8")) if event is None else event
    repo=event["repository"]; owner=repo["owner"]; issue=event["issue"]; comment=event["comment"]
    require(event["action"]=="created" and repo["full_name"]==REPO
            and owner["id"]==OWNER_ID and owner["login"]==OWNER
            and event["sender"]["id"]==OWNER_ID and event["sender"]["login"]==OWNER
            and issue["number"]==PR and issue["state"]=="open" and bool(issue.get("pull_request"))
            and type(comment["id"]) is int and comment["id"]>0
            and comment["user"]["id"]==OWNER_ID and comment["user"]["login"]==OWNER
            and comment["author_association"]=="OWNER"
            and comment["created_at"]==comment["updated_at"],
            "Unexpected owner command identity")
    created=datetime.fromisoformat(comment["created_at"].replace("Z","+00:00"))
    age=((now or datetime.now(timezone.utc))-created).total_seconds()
    require(0<=age<=7200,"Owner command expired; issue a fresh command")
    return parse_command(comment["body"]),comment


def verify_live_comment(event_comment, live):
    require(live["id"]==event_comment["id"]
            and live["user"]["id"]==OWNER_ID and live["user"]["login"]==OWNER
            and live["author_association"]=="OWNER"
            and live["issue_url"]=="https://api.github.com/repos/"+REPO+"/issues/"+str(PR)
            and live["created_at"]==event_comment["created_at"]
            and live["updated_at"]==event_comment["updated_at"]
            and live["body"]==event_comment["body"],
            "Owner command was changed, deleted or belongs to another issue")
