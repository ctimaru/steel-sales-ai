#!/usr/bin/env python3
"""Exercise the hosted fixture and browser driver on disposable PR localhost.

No hosted project, credential, or mutation path exists here. The exact candidate
runs against a real local GoTrue/PostgREST stack without visual-fixture flags.
"""
import base64
import json
import os
from pathlib import Path
import re
import secrets
import sys
from urllib.request import Request, build_opener

import sss_ops1_identity_live as live

ORIGIN = "http://127.0.0.1:54321"

def local_guard():
    live.need(os.environ.get("GITHUB_ACTIONS")=="true"
              and os.environ.get("GITHUB_REPOSITORY")==live.ops.REPO
              and os.environ.get("GITHUB_EVENT_NAME")=="pull_request"
              and os.environ.get("GITHUB_RUN_ATTEMPT")=="1"
              and os.environ.get("IDENTITY_B6C3_DISPOSABLE_BROWSER")=="1"
              and re.fullmatch(r"refs/pull/[1-9][0-9]*/merge",os.environ.get("GITHUB_REF","")),
              "Disposable browser job required")
    live.need(all(not os.environ.get(k) for k in ("STAGING_READY1_DB_URL",
        "STAGING_READY2B_AUTH_SECRET_KEY","SSS_OPS1_PRODUCTION_DB_URL")),
        "Hosted credential forbidden in local browser job")
    env={k:os.environ[k] for k in live.ops.BASE_ENV if k in os.environ}
    env.update(PGHOST="127.0.0.1",PGPORT="54322",PGDATABASE="postgres",
               PGUSER="postgres",PGPASSWORD="postgres",PGSSLMODE="disable",
               PGCONNECT_TIMEOUT="5",PGOPTIONS="-c statement_timeout=60000")
    fixture=live.layout(int(os.environ["GITHUB_RUN_ID"]))
    directory=Path(os.environ["RUNNER_TEMP"])/"identity-b6c3-private"
    return env,fixture,directory

def request(path,method,payload):
    # Local GoTrue only. No redirects, no response bodies in logs.
    key=os.environ.get("IDENTITY_LOCAL_SERVICE_ROLE_KEY","")
    try:
        part=key.split(".")[1]
        claims=json.loads(base64.urlsafe_b64decode(part+"="*(-len(part)%4)))
        live.need(claims.get("role")=="service_role","Local admin role required")
        live.need(re.fullmatch(r"/auth/v1/admin/users(?:/[a-f0-9-]{36})?",path),"Local Auth path invalid")
        req=Request(ORIGIN+path,data=json.dumps(payload).encode(),method=method,
                    headers={"apikey":key,"Authorization":"Bearer "+key,"Content-Type":"application/json"})
        with build_opener(live.NoRedirect()).open(req,timeout=20) as res:
            live.need(res.status in (200,201),"Local Auth status invalid")
            return json.loads(res.read(2*1024*1024))
    except RuntimeError:
        raise
    except Exception:
        raise RuntimeError("Disposable Auth operation failed") from None

def seed(env,f,directory):
    live.clean_start(env,f)
    users={}
    for role in live.ROLES:
        password=secrets.token_urlsafe(32)+"Aa1!"
        data=request("/auth/v1/admin/users","POST",dict(
            email=f["emails"][role],password=password,email_confirm=True,
            app_metadata={"qa_marker":f["marker"]}))
        user=data.get("user",data)
        live.need(user.get("email")==f["emails"][role] and user.get("app_metadata",{}).get("qa_marker")==f["marker"],
                  "Disposable identity mismatch")
        live.sql_uuid(user["id"])
        users[role]=dict(id=user["id"],email=user["email"],password=password)
        print("::add-mask::"+password)
    live.need({k:v["id"] for k,v in live.fixture_users(env,f).items()}=={k:v["id"] for k,v in users.items()},
              "Disposable Auth fixture mismatch")
    live.ops.query(env,live.seed_sql(f,users),label="Disposable browser tenant seed")
    state=live.business_state(env,f)
    live.need(state["draft"] is True and state["canonical_hash"] and
              all(state[k]==0 for k in ("corrections","decisions","requests","dispatches","results","assessments","transitions","ai_requests","ai_advisories")),
              "Disposable browser fixture baseline mismatch")
    directory.mkdir(mode=0o700,exist_ok=False)
    live.write_private(directory/"personas.json",dict(fixture=f,users=users))
    live.write_private(directory/"baseline.json",dict(history=live.ops.ledger(env),business=state))
    print("IDENTITY_B6C3_DISPOSABLE_BROWSER_SEED_PASS")

def verify(env,f,directory):
    before=json.loads((directory/"baseline.json").read_text())
    after=live.business_state(env,f)
    live.need(after["draft"] is True and after["canonical_hash"]==before["business"]["canonical_hash"]
              and live.ops.ledger(env)==before["history"],"Disposable canonical or migration drift")
    live.need((after["corrections"],after["decisions"],after["requests"])==(3,6,3)
              and all(after[k]==0 for k in ("dispatches","results","assessments","transitions","ai_requests","ai_advisories")),
              "Disposable browser event counts mismatch")
    print("IDENTITY_B6C3_DISPOSABLE_BROWSER_READBACK_PASS")

def retire(env,f):
    users=live.fixture_users(env,f)
    for row in users.values():
        request("/auth/v1/admin/users/"+row["id"],"PUT",{"ban_duration":"87600h"})
    live.ops.query(env,live.retire_sql(f,users),label="Disposable browser retirement")
    live.need(all(x["banned"] for x in live.fixture_users(env,f).values()),"Disposable users not banned")
    u=",".join(live.sql_uuid(x["id"]) for x in users.values()) or "NULL::uuid"
    s=live.scope(f)
    state=live.ops.read_json(env,f"""SELECT jsonb_build_object(
        'sessions',(SELECT count(*) FROM auth.sessions WHERE user_id IN ({u})),
        'memberships',(SELECT count(*) FROM public.organization_memberships WHERE organization_id IN ({s['org']},{s['other']}) AND status='active'),
        'links',(SELECT count(*) FROM public.organization_network_company_links WHERE id={s['link']} AND link_status='active'),
        'claims',(SELECT count(*) FROM public.network_company_claims WHERE id={s['claim']} AND status='approved'),
        'unretired',(SELECT count(*) FROM public.network_companies WHERE id={s['company']} AND (publication_status<>'archived' OR archived_at IS NULL OR claimed_status<>'revoked')));""")
    live.need(all(x==0 for x in state.values()),"Disposable fixture access remains")
    print("IDENTITY_B6C3_DISPOSABLE_BROWSER_RETIRE_PASS")

def main():
    step=sys.argv[1] if len(sys.argv)==2 else ""
    live.need(step in ("seed","verify","retire"),"Unexpected disposable step")
    env,f,directory=local_guard()
    if step=="seed":seed(env,f,directory)
    elif step=="verify":verify(env,f,directory)
    else:retire(env,f)

if __name__=="__main__":
    try:main()
    except Exception:
        # Never output local admin keys, passwords, SQL or traceback.
        print("IDENTITY_B6C3_DISPOSABLE_STOP",file=sys.stderr)
        sys.exit(1)
