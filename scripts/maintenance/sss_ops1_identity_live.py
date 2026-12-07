#!/usr/bin/env python3
"""B6.C3 hosted QA: protected owner command, exact installed candidate, staging only.

No schema writes, publication, service credentials in the application, external
verification, or AI. Durable synthetic audit rows are retired, never erased.
"""
from __future__ import annotations

import base64
import hashlib
import io
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from urllib.error import HTTPError
from urllib.request import Request, build_opener, HTTPRedirectHandler
from uuid import UUID, uuid5
from zipfile import ZipFile

import sss_ops1_runner as ops
import sss_ops1_identity_adapter as identity

REF = "lwrrrphakpbjhbzljqhn"
ORIGIN = "https://" + REF + ".supabase.co"
SOURCE = identity.IDENTITY_SHA
APPLY_RUN = 47538458668
APPLY_TOOLING = "f519a27e73541f77af73f2674d0ed70caf776f77"
APPLY_MANIFEST = "de4de645baac0a6a35e516f2b57d75ee1af4ffcc117a3540e5937b2e5d5ec1d3"
ACCEPTANCE = 7440186829
# Historical installation evidence, not a PLAN/APPLY authorization. This is
# exactly the redacted receipt emitted by the successful 2026-12-05 run
# (maintenance job 145731204226), verified against the original artifact while
# available. A new owner event and live schema/catalog checks are still required.
INSTALL_ARTIFACT_ID = 15939969436
INSTALL_ARTIFACT_DIGEST = "sha256:2027badfdf7d95c7a7e02b4c9bfb322bf18ec5201707587c2c157e8355ff5df0"
INSTALL_ARTIFACT_EXPIRES = "2026-12-12T15:51:55Z"
INSTALL_RECEIPT = {
    "acceptance": {"comment_id": 7440186829, "method": "single_founder"},
    "batch": "identity-engine-1717",
    "created_at": "2026-12-05T15:51:54.838947+00:00",
    "history_count": 487,
    "manifest": "de4de645baac0a6a35e516f2b57d75ee1af4ffcc117a3540e5937b2e5d5ec1d3",
    "mode": "apply",
    "pending": ["20261204155137", "20261204160651", "20261204161844",
                "20261204163748", "20261204165530", "20261205105950"],
    "result": "verified",
    "run_id": 47538458668,
    "schema": 1,
    "sha": "ec7c6a4123c4bb43d217748a565fba50a9c84d58",
    "target": "staging",
    "tooling": "f519a27e73541f77af73f2674d0ed70caf776f77",
    "versions": ["20261204155137", "20261204160651", "20261204161844",
                 "20261204163748", "20261204165530", "20261205105950"],
}
WORKFLOW = ".github/workflows/sss-identity-b6c3-live.yml"
VAT = "12345678903"  # existing disposable B6 fixture; never send to an external service
LEGAL_VERSION = "2026-10-04-lr5-v1"
NAMESPACE = UUID("b66c3000-0000-4000-8000-000000000001")
ROLES = ("owner", "viewer", "outsider")

def need(ok, message):
    if not ok:
        raise RuntimeError(message)

def parse(body):
    need(isinstance(body, str), "Invalid live QA command")
    for action, mode in (("SSS_IDENTITY_LIVE", "accept"), ("SSS_IDENTITY_PREFLIGHT", "preflight")):
        if body == f"{action} staging {SOURCE} {APPLY_RUN}":
            return mode, None
    match = re.fullmatch(r"SSS_IDENTITY_RETIRE staging ([1-9][0-9]{0,15})", body)
    need(match is not None, "Invalid live QA command or scope")
    return "retire", int(match.group(1))

def layout(run_id):
    need(type(run_id) is int and 0 < run_id < 10**16, "Invalid fixture run")
    marker = f"identity-b6c3-{run_id}"
    uid = lambda name: str(uuid5(NAMESPACE, marker + ":" + name))
    return dict(run_id=run_id, marker=marker, company=uid("company"),
                org=uid("owner-org"), other=uid("other-org"), claim=uid("claim"),
                link=uid("link"), legal_name=f"DEMO Identity B6C3 {run_id} S.r.l.",
                domain=marker + ".example.test",
                emails={role: f"{marker}-{role}@smartsteelsales.test" for role in ROLES})

def owner_event(env=None, event=None, now=None):
    e = os.environ if env is None else env
    required = dict(GITHUB_EVENT_NAME="issue_comment", GITHUB_REF="refs/heads/main",
                    GITHUB_REF_PROTECTED="true", GITHUB_REPOSITORY=ops.REPO,
                    GITHUB_ACTOR=ops.OWNER, GITHUB_ACTOR_ID=str(ops.OWNER_ID),
                    GITHUB_TRIGGERING_ACTOR=ops.OWNER, GITHUB_RUN_ATTEMPT="1")
    need(all(e.get(k) == v for k,v in required.items()), "Protected owner event required")
    event = json.loads(Path(e["GITHUB_EVENT_PATH"]).read_text()) if event is None else event
    c, issue, repo = event["comment"], event["issue"], event["repository"]
    def owner(x):
        return x.get("login") == ops.OWNER and x.get("id") == ops.OWNER_ID
    mode, original = parse(c["body"])
    need(event["action"] == "created" and repo["full_name"] == ops.REPO
         and owner(repo["owner"]) and owner(event["sender"]) and owner(c["user"])
         and c["author_association"] == "OWNER" and c["created_at"] == c["updated_at"]
         and type(c["id"]) is int and c["id"] > 0 and issue["number"] == 1717
         and bool(issue.get("pull_request")) and (mode == "retire" or issue["state"] == "open"),
         "Unexpected or edited live QA command")
    created = datetime.fromisoformat(c["created_at"].replace("Z","+00:00"))
    need(0 <= ((now or datetime.now(timezone.utc))-created).total_seconds() <= 7200,
         "Live QA command expired")
    run_id = int(e["GITHUB_RUN_ID"]) if original is None else original
    return mode, layout(run_id), c

def command_live(*, cleanup=False):
    mode, fixture, c = owner_event()
    # Automatic retirement must still be possible if main advances or the
    # original owner removes a comment after fixture creation. It is confined
    # to this actual run and the exact marked synthetic scope. Manual retirement
    # always needs a new genuine owner command.
    if not (cleanup and mode=="accept"):
        live = ops.api(f"repos/{ops.REPO}/issues/comments/{c['id']}")
        need(live.get("issue_url") == f"https://api.github.com/repos/{ops.REPO}/issues/1717"
             and all(live.get(k)==c[k] for k in ("id","body","created_at","updated_at","author_association"))
             and live.get("user",{}).get("id")==ops.OWNER_ID
             and live.get("user",{}).get("login")==ops.OWNER,
             "Live owner command changed or deleted")
    sha = os.environ.get("GITHUB_SHA","")
    need(re.fullmatch(ops.SHA, sha) and os.environ.get("GITHUB_WORKFLOW_SHA")==sha,
         "Unexpected trusted workflow revision")
    actual,_=ops.run(["git","rev-parse","HEAD"],{k:os.environ[k] for k in ops.BASE_ENV if k in os.environ},
                    cwd=ops.ROOT,label="Live QA tooling revision")
    need(actual.strip()==sha,"Live QA tooling checkout drift")
    if mode != "retire" and not cleanup:
        need(ops.api(f"repos/{ops.REPO}/git/ref/heads/main")["object"]["sha"]==sha,
             "Protected main changed before live QA")
    elif mode=="retire":
        r=ops.api(f"repos/{ops.REPO}/actions/runs/{fixture['run_id']}")
        need(r.get("path","").split("@",1)[0]==WORKFLOW and r.get("event")=="issue_comment"
             and r.get("head_branch")=="main" and r.get("actor",{}).get("id")==ops.OWNER_ID
             and r.get("repository",{}).get("full_name")==ops.REPO
             and r.get("run_attempt")==1 and r.get("status")=="completed",
             "Retirement requires an actual completed live QA run")
    return mode, fixture

def validate_installation_receipt(receipt):
    """Only the registered already-completed staging installation is evidence."""
    need(receipt==INSTALL_RECEIPT
         and receipt["run_id"]==APPLY_RUN and receipt["tooling"]==APPLY_TOOLING
         and receipt["manifest"]==APPLY_MANIFEST and receipt["sha"]==SOURCE
         and receipt["acceptance"]=={"comment_id":ACCEPTANCE,"method":"single_founder"}
         and receipt["versions"]==list(identity.versions_for(identity.ENGINE))
         and receipt["pending"]==receipt["versions"],
         "Historical Identity installation record mismatch")

def validate_installation_run(run):
    need(run.get("id")==APPLY_RUN and run.get("status")=="completed"
         and run.get("conclusion")=="success"
         and run.get("path","").split("@",1)[0]==ops.WORKFLOW
         and run.get("event")=="issue_comment" and run.get("head_branch")=="main"
         and run.get("head_sha")==APPLY_TOOLING and run.get("run_attempt")==1
         and run.get("actor",{}).get("id")==ops.OWNER_ID
         and run.get("actor",{}).get("login")==ops.OWNER
         and run.get("repository",{}).get("full_name")==ops.REPO,
         "Historical installation run is not trusted")

def validate_installation_artifacts(result,now=None,require_archive=False):
    """Fail closed for missing evidence before the observed retention deadline.
    After actual retention expiry the reviewed, exact record is historical proof,
    never a reusable authorization to install or modify a schema.
    """
    now=now or datetime.now(timezone.utc)
    expiry=datetime.fromisoformat(INSTALL_ARTIFACT_EXPIRES.replace("Z","+00:00"))
    items=result.get("artifacts")
    need(isinstance(items,list) and result.get("total_count")==len(items) and len(items)<=1,
         "Ambiguous historical installation artifact")
    if not items:
        need(not require_archive and now>=expiry,"Original installation artifact missing")
        return False
    a=items[0]
    need(a.get("id")==INSTALL_ARTIFACT_ID and a.get("name")==ops.ARTIFACT
         and a.get("digest")==INSTALL_ARTIFACT_DIGEST and a.get("size_in_bytes")==511
         and a.get("expires_at")==INSTALL_ARTIFACT_EXPIRES
         and a.get("workflow_run",{}).get("id")==APPLY_RUN
         and a.get("workflow_run",{}).get("head_sha")==APPLY_TOOLING
         and type(a.get("expired")) is bool,
         "Historical installation artifact metadata changed")
    if a["expired"]:
        need(not require_archive and now>=expiry,"Original installation artifact expired unexpectedly")
        return False
    return True

def read_installation_archive():
    # Binary GitHub artifact download; check the actual archive digest before
    # decoding exactly one small receipt. No DB credentials inherited by gh.
    env={k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","GH_TOKEN") if k in os.environ}
    need(bool(env.get("GH_TOKEN")),"Read-only GitHub credential missing")
    try:
        p=subprocess.run(["gh","api",f"repos/{ops.REPO}/actions/artifacts/{INSTALL_ARTIFACT_ID}/zip"],
                         capture_output=True,check=False,timeout=60,env=env)
        raw=p.stdout
        need(p.returncode==0 and len(raw)==511 and
             "sha256:"+hashlib.sha256(raw).hexdigest()==INSTALL_ARTIFACT_DIGEST,
             "Original installation archive digest mismatch")
        with ZipFile(io.BytesIO(raw)) as archive:
            members=archive.infolist()
            need(len(members)==1 and members[0].filename=="receipt.json"
                 and not members[0].is_dir() and members[0].file_size<=32768,
                 "Unexpected historical receipt archive members")
            receipt=json.loads(archive.read(members[0]))
    except RuntimeError:
        raise
    except Exception:
        raise RuntimeError("Historical installation archive read failed") from None
    validate_installation_receipt(receipt)

def verify_historical_installation(*,require_archive=False):
    validate_installation_receipt(INSTALL_RECEIPT)
    validate_installation_run(ops.api(f"repos/{ops.REPO}/actions/runs/{APPLY_RUN}"))
    artifacts=ops.api(f"repos/{ops.REPO}/actions/runs/{APPLY_RUN}/artifacts?name={ops.ARTIFACT}&per_page=100")
    if validate_installation_artifacts(artifacts,require_archive=require_archive):
        read_installation_archive()
        print("IDENTITY_B6C3_INSTALLATION_ARCHIVE_PASS exact historical receipt and original archive digest")
    else:
        print("IDENTITY_B6C3_INSTALLATION_RECORD_PASS registered historical evidence after artifact retention")
    # No call to receipt_from: its 24h authorization semantics remain intact.

def verify_installed_source(directory):
    p=ops.api(f"repos/{ops.REPO}/pulls/1717")
    number, branch, sha=identity.RELEASES[identity.ENGINE]
    need(p["number"]==number and p["state"]=="open" and not p["draft"] and not p["merged"]
         and p["head"]["sha"]==sha and p["head"]["ref"]==branch
         and p["head"]["repo"]["full_name"]==ops.REPO and p["base"]["ref"]=="main"
         and p["base"]["repo"]["full_name"]==ops.REPO,"Identity candidate changed")
    reviews=ops.api(f"repos/{ops.REPO}/pulls/1717/reviews?per_page=100")
    need(isinstance(reviews,list) and len(reviews)<100,"Ambiguous review history")
    latest={}
    for review in sorted(reviews,key=lambda r:(r.get("submitted_at") or "",r.get("id",0))):
        who=review.get("user",{}).get("login")
        if who and review.get("state") in ("APPROVED","CHANGES_REQUESTED","DISMISSED"):
            latest[who]=review["state"]
    need("CHANGES_REQUESTED" not in latest.values(),"Outstanding review finding")
    graph=ops.api("graphql","-f","query=query { repository(owner:\"ctimaru\",name:\"steel-sales-ai\") { pullRequest(number:1717) { reviewThreads(first:100) { pageInfo { hasNextPage } nodes { isResolved } } } } }")
    threads=graph["data"]["repository"]["pullRequest"]["reviewThreads"]
    need(threads["pageInfo"]["hasNextPage"] is False and
         all(t["isResolved"] is True for t in threads["nodes"]),"Unresolved review threads")
    runs=ops.api(f"repos/{ops.REPO}/actions/runs?head_sha={sha}&per_page=100")
    need(runs["total_count"]<=100,"Ambiguous exact-head CI")
    expected=dict(identity.GATES[identity.ENGINE]); found={}
    for run in sorted(runs["workflow_runs"],key=lambda r:(r.get("created_at",""),r.get("run_attempt",0),r.get("id",0))):
        if run.get("workflow_id") in expected:
            found[run["workflow_id"]]=run
    identity.verify_evidence(identity.ENGINE,found.values())
    for name, blob in identity.MIGRATIONS:
        ops.pinned_file("supabase/migrations/"+name,sha,blob)
    verify_historical_installation()

def sql_text(value):
    need(isinstance(value,str) and not any(ord(c)<32 for c in value),"Invalid SQL fixture literal")
    return "'" + value.replace("'","''") + "'"

def sql_uuid(value):
    need(str(UUID(value))==value,"Invalid fixture UUID")
    return sql_text(value)+"::uuid"

def tuple_sql(values):
    return "(" + ",".join(sql_text(v) for v in values) + ")"

def fixture_users(env,f):
    emails=tuple_sql(f["emails"].values())
    rows=ops.read_json(env,f"""SELECT coalesce(jsonb_agg(jsonb_build_object(
       'id',id,'email',email,'marker',raw_app_meta_data->>'qa_marker',
       'banned',coalesce(banned_until>clock_timestamp(),false))), '[]'::jsonb)
       FROM auth.users WHERE lower(email) IN {emails}
          OR raw_app_meta_data->>'qa_marker'={sql_text(f['marker'])};""")
    users={}
    for row in rows:
        role=next((k for k,v in f["emails"].items() if v==row["email"]),None)
        need(role in ROLES and role not in users and row["marker"]==f["marker"],
             "Reserved QA identity provenance mismatch")
        sql_uuid(row["id"]); users[role]=row
    return users

def scope(f):
    return {k:sql_uuid(f[k]) for k in ("company","org","other","claim","link")}

def inventory(env,f):
    s=scope(f); marker=sql_text(f["marker"]); domain=sql_text(f["domain"])
    return ops.read_json(env,f"""SELECT jsonb_build_object(
      'organizations',(SELECT count(*) FROM public.organizations WHERE id IN ({s['org']},{s['other']}) OR slug IN ({marker}||'-owner',{marker}||'-other')),
      'companies',(SELECT count(*) FROM public.network_companies WHERE id={s['company']} OR website_domain={domain} OR legal_name={sql_text(f['legal_name'])}),
      'claims',(SELECT count(*) FROM public.network_company_claims WHERE id={s['claim']} OR organization_id IN ({s['org']},{s['other']}) OR network_company_id={s['company']}),
      'links',(SELECT count(*) FROM public.organization_network_company_links WHERE id={s['link']} OR organization_id IN ({s['org']},{s['other']}) OR network_company_id={s['company']}),
      'vat_conflicts',(SELECT count(*) FROM public.network_companies WHERE regexp_replace(coalesce(vat_id,''),'[^0-9]','','g')='{VAT}'));""")

def clean_start(env,f):
    need(not fixture_users(env,f) and all(v==0 for v in inventory(env,f).values()),
         "Reserved fixture or synthetic VAT already exists; no setup")

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def auth_request(key,path,method="GET",payload=None,expected=(200,)):
    need(isinstance(key,str) and len(key)>20,"Dedicated staging Auth key missing")
    need(re.fullmatch(r"/auth/v1/(?:settings|admin/users(?:\?page=1&per_page=1|/[a-f0-9-]{36})?)",path) is not None,
         "Unexpected Auth admin path")
    data=None if payload is None else json.dumps(payload).encode()
    headers={"apikey":key,"Content-Type":"application/json"}
    if key.startswith("eyJ"):
        headers["Authorization"]="Bearer "+key
    request=Request(ORIGIN+path,data=data,method=method,headers=headers)
    try:
        with build_opener(NoRedirect()).open(request,timeout=20) as res:
            status=res.status; value=json.loads(res.read(2*1024*1024) or b"{}")
    except HTTPError as exc:
        status=exc.code; value={}
    except Exception:
        raise RuntimeError("Staging Auth request failed") from None
    need(status in expected,"Staging Auth rejected the restricted operation")
    return value

def public_key():
    key=os.environ.get("STAGING_IDENTITY_PUBLISHABLE_KEY","")
    # Use the modern public key only; a secret or another key type fails closed.
    need(key.startswith("sb_publishable_") and len(key)>25,"Set staging publishable key variable")
    auth_request(key,"/auth/v1/settings")
    auth_request(key,"/auth/v1/admin/users?page=1&per_page=1",expected=(401,403))
    return key

def admin_key():
    key=os.environ.get("STAGING_READY2B_AUTH_SECRET_KEY","")
    need(key.startswith("sb_secret_") or key.startswith("eyJ"),"Dedicated staging Auth admin key missing")
    if key.startswith("eyJ"):
        # Check scope before sending a legacy credential to any endpoint.
        # This is not JWT authentication; the staging Auth server validates it.
        try:
            payload=key.split(".")[1]
            claims=json.loads(base64.urlsafe_b64decode(payload+"="*(-len(payload)%4)))
        except Exception:
            raise RuntimeError("Invalid legacy staging Auth key") from None
        need(claims.get("ref")==REF and claims.get("role")=="service_role",
             "Legacy Auth key is not staging service role")
    auth_request(key,"/auth/v1/admin/users?page=1&per_page=1")
    return key

def connect(directory):
    ca=ops.configured_ca(directory,os.environ.get("STAGING_READY1_DB_CA_PEM"))
    _,env=ops.connection("staging",os.environ.get("STAGING_READY1_DB_URL"),ca)
    return env

def reconcile_previous_browser_fixture(env):
    # First hosted attempt succeeded through signed Auth, failed before any
    # Identity proposal, and was actually retired (run 47843004404).
    # Preserve its immutable evidence and fail closed on any residual access.
    previous=layout(47843004404)
    users=fixture_users(env,previous)
    need(set(users)==set(ROLES) and all(u["banned"] for u in users.values()),
         "Previous browser fixture users are not fully retired")
    p=scope(previous)
    u=",".join(sql_uuid(x["id"]) for x in users.values())
    marker=sql_text(previous["marker"])
    state=ops.read_json(env,f"""SELECT jsonb_build_object(
      'retired_company',(SELECT count(*) FROM public.network_companies
         WHERE id={p['company']} AND description='SYNTHETIC QA ONLY '||{marker}
           AND publication_status='archived' AND archived_at IS NOT NULL AND claimed_status='revoked' AND vat_id IS NULL),
      'revoked_claim',(SELECT count(*) FROM public.network_company_claims
         WHERE id={p['claim']} AND network_company_id={p['company']} AND organization_id={p['org']}
           AND status='revoked' AND revoked_at IS NOT NULL AND proof_reference={marker}),
      'revoked_link',(SELECT count(*) FROM public.organization_network_company_links
         WHERE id={p['link']} AND network_company_id={p['company']} AND organization_id={p['org']} AND link_status='revoked'),
      'active_memberships',(SELECT count(*) FROM public.organization_memberships
         WHERE (organization_id IN ({p['org']},{p['other']}) OR user_id IN ({u})) AND status='active'),
      'active_sessions',(SELECT count(*) FROM auth.sessions WHERE user_id IN ({u})),
      'prior_corrections',(SELECT count(*) FROM private.company_identity_owner_corrections WHERE network_company_id={p['company']}),
      'active_qa_users',(SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'qa_marker' LIKE 'identity-b6c3-%'
          AND (banned_until IS NULL OR banned_until<=clock_timestamp())));""")
    need(state==dict(retired_company=1,revoked_claim=1,revoked_link=1,
                     active_memberships=0,active_sessions=0,prior_corrections=0,active_qa_users=0),
         "Previous browser retirement reconciliation failed")
    print("IDENTITY_B6C3_PREVIOUS_RETIREMENT_PASS prior fixture retained, zero active access")

def db_preflight(env,f):
    history=ops.ledger(env)
    state=identity.state(env,history,dict(batch=identity.ENGINE,target="staging",mode="plan"),ops.read_json)
    need(state["identity"]=="installed" and state["recovery"]=="present",
         "Staging Identity is not installed")
    reconcile_previous_browser_fixture(env)
    clean_start(env,f)
    names=[f["legal_name"]]+[f"DEMO Identity B6C3 {f['run_id']} R{w} S.r.l." for w in (1440,390,320)]
    quality=ops.read_json(env,"SELECT jsonb_build_object('names',"
        +" AND ".join("private.net_it_legal_name_quality_ok("+sql_text(n)+")" for n in names)
        +",'vat',private.net_vat1_it_vat_ok('"+VAT+"'));")
    need(quality=={"names":True,"vat":True},"Synthetic name or VAT checksum guard failed")
    public_key(); admin_key()
    return history,state

def seed_sql(f,users):
    s=scope(f); owner=sql_uuid(users["owner"]["id"]); viewer=sql_uuid(users["viewer"]["id"])
    other=sql_uuid(users["outsider"]["id"]); mark=sql_text(f["marker"])
    legal=sql_text(f["legal_name"]); domain=sql_text(f["domain"])
    email_checks=" OR ".join(f"(id={sql_uuid(users[role]['id'])} AND email={sql_text(f['emails'][role])} AND raw_app_meta_data->>'qa_marker'={mark})" for role in ROLES)
    return f"""BEGIN;
      SET LOCAL search_path=public,pg_catalog;
      DO $qa$ BEGIN
       IF (SELECT count(*) FROM auth.users WHERE {email_checks})<>3
        OR EXISTS(SELECT 1 FROM public.organizations WHERE id IN ({s['org']},{s['other']}) OR slug IN ({mark}||'-owner',{mark}||'-other'))
        OR EXISTS(SELECT 1 FROM public.organization_memberships WHERE user_id IN ({owner},{viewer},{other}))
        OR EXISTS(SELECT 1 FROM public.network_companies WHERE id={s['company']} OR website_domain={domain}
           OR legal_name={legal} OR regexp_replace(coalesce(vat_id,''),'[^0-9]','','g')='{VAT}')
        OR EXISTS(SELECT 1 FROM public.network_company_claims WHERE id={s['claim']} OR network_company_id={s['company']})
        OR EXISTS(SELECT 1 FROM public.organization_network_company_links WHERE id={s['link']} OR network_company_id={s['company']})
       THEN RAISE EXCEPTION 'synthetic scope conflict'; END IF;
      END $qa$;
      INSERT INTO public.organizations(id,name,slug,created_by,industry,country_code,onboarding_status,guided_setup_completed_at,onboarding_completed_at)
      VALUES ({s['org']},'DEMO '||{mark},{mark}||'-owner',{owner},'steel','IT','completed',now(),now()),
             ({s['other']},'DEMO outsider '||{mark},{mark}||'-other',{other},'steel','IT','completed',now(),now());
      INSERT INTO public.organization_memberships(organization_id,user_id,role,business_role,status,is_default)
      VALUES ({s['org']},{owner},'admin','sales_director','active',true),
             ({s['org']},{viewer},'viewer',NULL,'active',true),
             ({s['other']},{other},'admin','sales_director','active',true);
      -- Legal rows are synthetic QA acknowledgements, never natural-person consent.
      INSERT INTO public.user_legal_acceptances(user_id,subject_user_ref,privacy_notice_version,privacy_acknowledged_at,terms_version,terms_accepted_at,acceptance_source)
      SELECT u,u,'{LEGAL_VERSION}',now(),'{LEGAL_VERSION}',now(),'account' FROM unnest(ARRAY[{owner},{viewer},{other}]) u;
      INSERT INTO public.network_companies(id,legal_name,country_code,website_url,website_domain,description,vat_id,publication_status,claimed_status,verification_status)
      VALUES ({s['company']},{legal},'IT','https://'||{domain},{domain},'SYNTHETIC QA ONLY '||{mark},'{VAT}','draft','claimed','unverified');
      INSERT INTO public.network_company_claims(id,network_company_id,organization_id,requested_by,status,reviewed_by,reviewed_at,proof_method,proof_status,proof_verified_by,proof_verified_at,proof_reference)
      VALUES ({s['claim']},{s['company']},{s['org']},{owner},'approved',{owner},now(),'manual_review','verified',{owner},now(),{mark});
      INSERT INTO public.organization_network_company_links(id,organization_id,network_company_id,claim_id,linked_by,link_status)
      VALUES ({s['link']},{s['org']},{s['company']},{s['claim']},{owner},'active');
      COMMIT;"""

def business_state(env,f):
    s=scope(f)
    return ops.read_json(env,f"""SELECT jsonb_build_object(
      'canonical_hash',(SELECT md5(to_jsonb(n)::text) FROM public.network_companies n WHERE id={s['company']}),
      'draft',(SELECT publication_status='draft' AND archived_at IS NULL AND claimed_status='claimed' FROM public.network_companies WHERE id={s['company']}),
      'corrections',(SELECT count(*) FROM private.company_identity_owner_corrections WHERE network_company_id={s['company']}),
      'decisions',(SELECT count(*) FROM private.company_identity_owner_decisions d JOIN private.company_identity_owner_corrections c ON c.id=d.correction_id WHERE c.network_company_id={s['company']}),
      'requests',(SELECT count(*) FROM private.company_identity_b5b_refresh_requests r JOIN private.company_identity_owner_corrections c ON c.id=r.correction_id WHERE c.network_company_id={s['company']}),
      'dispatches',(SELECT count(*) FROM private.company_identity_b5b_refresh_dispatches),
      'results',(SELECT count(*) FROM private.company_identity_b5b_refresh_results),
      'assessments',(SELECT count(*) FROM private.company_identity_b4_assessments),
      'transitions',(SELECT count(*) FROM private.company_identity_b5a_transitions),
      'ai_requests',(SELECT count(*) FROM private.company_identity_b4b_requests),
      'ai_advisories',(SELECT count(*) FROM private.company_identity_b4b_advisories));""")

def write_private(path,value):
    with path.open("x",encoding="utf-8") as handle:
        os.chmod(path,0o600); json.dump(value,handle)

def create_fixture(env,f,directory):
    history,state=db_preflight(env,f)
    key=admin_key(); users={}
    for role in ROLES:
        password=secrets.token_urlsafe(32)+"Aa1!"
        data=auth_request(key,"/auth/v1/admin/users","POST",dict(
            email=f["emails"][role],password=password,email_confirm=True,
            app_metadata={"qa_marker":f["marker"]}),expected=(200,201))
        user=data.get("user",data)
        need(user.get("email")==f["emails"][role] and user.get("app_metadata",{}).get("qa_marker")==f["marker"],
             "Staging Auth returned unexpected identity")
        sql_uuid(user["id"])
        users[role]=dict(id=user["id"],email=user["email"],password=password)
        # Prevent any accidental echo of generated credentials in Actions logs.
        print("::add-mask::"+password)
    need({k:v["id"] for k,v in fixture_users(env,f).items()}=={k:v["id"] for k,v in users.items()},
         "Synthetic Auth identities not reconciled")
    ops.query(env,seed_sql(f,users),label="Synthetic staging tenant seed")
    before=business_state(env,f)
    need(before["draft"] is True and before["canonical_hash"] and
         all(before[k]==0 for k in ("corrections","decisions","requests","dispatches","results","assessments","transitions","ai_requests","ai_advisories")),
         "Synthetic fixture baseline not isolated")
    need(ops.ledger(env)==history,"Migration history drift during fixture creation")
    write_private(directory/"personas.json",dict(fixture=f,users=users))
    write_private(directory/"baseline.json",dict(history=history,catalog=state["catalog"],business=before))
    print("IDENTITY_B6C3_FIXTURE_PASS 3 users, 2 organizations, 1 draft company")

def verify_live(env,f,directory):
    before=json.loads((directory/"baseline.json").read_text())
    after=business_state(env,f)
    need(after["draft"] is True and after["canonical_hash"]==before["business"]["canonical_hash"],
         "Owner journey changed canonical company")
    need((after["corrections"],after["decisions"],after["requests"])==(3,6,3)
         and all(after[k]==0 for k in ("dispatches","results","assessments","transitions","ai_requests","ai_advisories")),
         "Unexpected live Identity event counts")
    catalog=ops.read_json(env,identity.catalog_sql(recovered=True,installed=True))
    original=before["catalog"]
    need(all(catalog[k]==original[k] for k in original if k!="empty_new_ledgers")
         and catalog["empty_new_ledgers"] is False and ops.ledger(env)==before["history"],
         "Hosted catalog or budget changed during QA")
    print("IDENTITY_B6C3_HOSTED_READBACK_PASS 3 proposals, 6 events, 3 requests; zero dispatch, AI or canonical write")

def retire_sql(f,users):
    s=scope(f); mark=sql_text(f["marker"]); legal=sql_text(f["legal_name"])
    u=",".join(sql_uuid(x["id"]) for x in users.values()) or "NULL::uuid"
    unexpected_user = f"user_id NOT IN ({u})" if users else "true"
    return f"""BEGIN;
      SET LOCAL search_path=public,pg_catalog;
      DO $qa$ BEGIN
        IF EXISTS(SELECT 1 FROM public.organizations WHERE id={s['org']} AND (slug<>{mark}||'-owner' OR name<>'DEMO '||{mark}))
          OR EXISTS(SELECT 1 FROM public.organizations WHERE id={s['other']} AND (slug<>{mark}||'-other' OR name<>'DEMO outsider '||{mark}))
          OR EXISTS(SELECT 1 FROM public.network_companies WHERE id={s['company']} AND (legal_name<>{legal} OR description IS DISTINCT FROM 'SYNTHETIC QA ONLY '||{mark}))
          OR EXISTS(SELECT 1 FROM public.network_company_claims WHERE (id={s['claim']} OR network_company_id={s['company']} OR organization_id IN ({s['org']},{s['other']})) AND
             (id<>{s['claim']} OR network_company_id<>{s['company']} OR organization_id<>{s['org']} OR proof_reference IS DISTINCT FROM {mark}))
          OR EXISTS(SELECT 1 FROM public.organization_network_company_links WHERE (id={s['link']} OR network_company_id={s['company']} OR organization_id IN ({s['org']},{s['other']})) AND
             (id<>{s['link']} OR network_company_id<>{s['company']} OR organization_id<>{s['org']} OR claim_id IS DISTINCT FROM {s['claim']}))
          OR EXISTS(SELECT 1 FROM public.organization_memberships WHERE (organization_id IN ({s['org']},{s['other']}) OR user_id IN ({u})) AND
             (organization_id NOT IN ({s['org']},{s['other']}) OR {unexpected_user} OR user_id IS NULL))
          OR EXISTS(SELECT 1 FROM auth.users WHERE id IN ({u}) AND raw_app_meta_data->>'qa_marker' IS DISTINCT FROM {mark})
        THEN RAISE EXCEPTION 'retirement provenance mismatch'; END IF;
      END $qa$;
      UPDATE public.organization_memberships SET status='suspended' WHERE organization_id IN ({s['org']},{s['other']}) AND user_id IN ({u}) AND status<>'suspended';
      UPDATE public.organization_network_company_links SET link_status='revoked' WHERE id={s['link']} AND network_company_id={s['company']} AND organization_id={s['org']} AND link_status<>'revoked';
      UPDATE public.network_company_claims SET status='revoked',revoked_at=coalesce(revoked_at,now()) WHERE id={s['claim']} AND proof_reference={mark} AND status<>'revoked';
      UPDATE public.network_companies SET publication_status='archived',claimed_status='revoked',archived_at=coalesce(archived_at,now()),vat_id=NULL
        WHERE id={s['company']} AND description='SYNTHETIC QA ONLY '||{mark} AND publication_status<>'archived';
      DELETE FROM auth.sessions WHERE user_id IN ({u});
      COMMIT;"""

def retire(env,f):
    users=fixture_users(env,f)
    # Ban all exact marked Auth identities before revoking their links; never
    # delete auth.users or immutable business history. Attempt scoped DB
    # retirement even if an individual GoTrue request fails.
    failed=False
    try:
        key=admin_key()
        for row in users.values():
            try:
                auth_request(key,"/auth/v1/admin/users/"+row["id"],"PUT",{"ban_duration":"87600h"})
            except RuntimeError:
                failed=True
    except RuntimeError:
        failed=True
    ops.query(env,retire_sql(f,users),label="Synthetic staging retirement")
    s=scope(f); u=",".join(sql_uuid(x["id"]) for x in users.values()) or "NULL::uuid"
    state=ops.read_json(env,f"""SELECT jsonb_build_object(
        'sessions',(SELECT count(*) FROM auth.sessions WHERE user_id IN ({u})),
        'active_memberships',(SELECT count(*) FROM public.organization_memberships WHERE organization_id IN ({s['org']},{s['other']}) AND status='active'),
        'active_links',(SELECT count(*) FROM public.organization_network_company_links WHERE id={s['link']} AND link_status='active'),
        'approved_claims',(SELECT count(*) FROM public.network_company_claims WHERE id={s['claim']} AND status='approved'),
        'unretired_company',(SELECT count(*) FROM public.network_companies WHERE id={s['company']} AND (publication_status<>'archived' OR archived_at IS NULL OR claimed_status<>'revoked')));""")
    remaining=fixture_users(env,f)
    need(not failed and all(x==0 for x in state.values()) and all(x["banned"] for x in remaining.values()),
         "Synthetic retirement incomplete; use exact manual retire command")
    print("IDENTITY_B6C3_RETIRE_PASS zero active fixture access; audit rows retained")

def main():
    step=sys.argv[1] if len(sys.argv)==2 else ""
    if step=="attest-installation-record":
        # Read-only CI registration check, never reaches staging or credentials.
        need(os.environ.get("GITHUB_EVENT_NAME")=="pull_request"
             and os.environ.get("GITHUB_REPOSITORY")==ops.REPO,"Installation attestation requires PR CI")
        verify_historical_installation(require_archive=True)
        return
    need(step in ("gate","preflight","seed","verify","retire"),"Invalid QA step")
    mode,f=command_live(cleanup=step=="retire")
    with tempfile.TemporaryDirectory(prefix="identity-b6c3-") as temp:
        root=Path(temp)
        if step=="gate":
            if mode!="retire": verify_installed_source(root)
            with Path(os.environ["GITHUB_OUTPUT"]).open("a") as out:
                out.write("mode="+mode+"\n")
            print("IDENTITY_B6C3_GATE_PASS "+mode)
            return
        need(os.environ.get("IDENTITY_LIVE_TARGET")=="staging","Staging environment required")
        directory=Path(os.environ["RUNNER_TEMP"])/"identity-b6c3-private"
        directory.mkdir(mode=0o700,exist_ok=True)
        env=connect(root)
        if step=="retire":
            need(mode in ("accept","retire"),"Retirement scope mismatch")
            retire(env,f)
        elif step=="preflight":
            need(mode in ("accept","preflight"),"Preflight scope mismatch")
            verify_installed_source(root)
            db_preflight(env,f)
            print("IDENTITY_B6C3_PREFLIGHT_PASS staging schema, Auth and reserved fixture")
        elif step=="seed":
            need(mode=="accept","Seed not authorized")
            verify_installed_source(root)
            create_fixture(env,f,directory)
        elif step=="verify":
            need(mode=="accept","Verification scope mismatch")
            verify_live(env,f,directory)

if __name__=="__main__":
    try:
        main()
    except RuntimeError as error:
        # All locally raised RuntimeError messages are fixed categories; never
        # print Auth responses, passwords, SQL, connection strings or tracebacks.
        print("IDENTITY_B6C3_STOP: "+str(error),file=sys.stderr)
        sys.exit(1)
    except Exception:
        print("IDENTITY_B6C3_STOP: validation or runtime failure",file=sys.stderr)
        sys.exit(1)
