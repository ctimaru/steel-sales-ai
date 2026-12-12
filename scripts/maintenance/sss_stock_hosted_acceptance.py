#!/usr/bin/env python3
"""C.6.2.B: exact Stock hosted acceptance, not an installer or production release."""
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from uuid import UUID, uuid5

import sss_ops1_runner as ops
import sss_ops1_stock_adapter as stock
import sss_ops1_identity_live as qa

WORKFLOW = ".github/workflows/sss-stock-hosted-acceptance.yml"
APPLY_RUN = 48773948604
APPLY_TOOLING = "7952d9ade87a77095c4b691fabb224226361b43c"
NAMESPACE = UUID("c62b0000-0000-4000-8000-000000000165")
ROLES = ("owner", "viewer", "outsider")
need = ops.require


def command(env, event):
    fixed = dict(GITHUB_REPOSITORY=ops.REPO, GITHUB_EVENT_NAME="workflow_dispatch",
                 GITHUB_REF="refs/heads/main", GITHUB_REF_PROTECTED="true",
                 GITHUB_ACTOR=ops.OWNER, GITHUB_ACTOR_ID=str(ops.OWNER_ID),
                 GITHUB_TRIGGERING_ACTOR=ops.OWNER, GITHUB_RUN_ATTEMPT="1",
                 GITHUB_WORKFLOW_REF=f"{ops.REPO}/{WORKFLOW}@refs/heads/main")
    sha, rid = env.get("GITHUB_SHA",""), env.get("GITHUB_RUN_ID","")
    need(all(env.get(k)==v for k,v in fixed.items()) and re.fullmatch(ops.SHA,sha)
         and re.fullmatch(ops.RUNID,rid) and env.get("GITHUB_WORKFLOW_SHA")==sha,
         "Protected Stock owner dispatch required")
    repo = event.get("repository",{})
    need(repo.get("full_name")==ops.REPO and repo.get("default_branch")=="main"
         and ops.dispatch_owner(repo.get("owner")) and ops.dispatch_owner(event.get("sender"))
         and event.get("ref") in ("main","refs/heads/main")
         and event.get("inputs")=={"operation":"accept"}, "Unexpected Stock dispatch")
    return sha, int(rid)


def live_command():
    sha,rid=command(os.environ,json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text()))
    r=ops.api(f"repos/{ops.REPO}/actions/runs/{rid}")
    main=ops.api(f"repos/{ops.REPO}/git/ref/heads/main")["object"]["sha"]
    need(main==sha==r.get("head_sha") and r.get("id")==rid and r.get("event")=="workflow_dispatch"
         and r.get("path","").split("@",1)[0]==WORKFLOW and r.get("head_branch")=="main"
         and r.get("run_attempt")==1 and r.get("status")=="in_progress"
         and ops.dispatch_owner(r.get("actor")) and ops.dispatch_owner(r.get("triggering_actor"))
         and (r.get("repository") or {}).get("full_name")==ops.REPO
         and (r.get("head_repository") or {}).get("full_name")==ops.REPO,"Untrusted live Stock acceptance")
    when=datetime.fromisoformat(r["created_at"].replace("Z","+00:00"))
    need(0 <= (datetime.now(timezone.utc)-when).total_seconds() <= 7200,"Expired Stock acceptance")
    return sha,rid


def verify_source(sha):
    stock.accepted_source(ops.api)
    cmp=ops.api(f"repos/{ops.REPO}/compare/{stock.SOURCE_BASE}...{sha}")
    need(cmp.get("status") in ("identical","ahead") and cmp.get("behind_by")==0,"Stock base drift")
    for run_id,gate in zip(stock.RUNS,stock.GATES):
        r=ops.api(f"repos/{ops.REPO}/actions/runs/{run_id}")
        need(r.get("id")==run_id and r.get("run_attempt")==1,"Stock CI run drift")
        ops.verify_runs([r],{**stock.REGISTRY[stock.BATCH],"gates":[gate]})
        ops.pinned_file(gate[2],stock.SOURCE_SHA,gate[3])
    apply=ops.api(f"repos/{ops.REPO}/actions/runs/{APPLY_RUN}")
    need(apply.get("id")==APPLY_RUN and apply.get("conclusion")=="success"
         and apply.get("status")=="completed" and apply.get("head_sha")==APPLY_TOOLING
         and apply.get("path","").split("@",1)[0]==stock.DISPATCH_WORKFLOW
         and apply.get("event")=="workflow_dispatch" and apply.get("head_branch")=="main"
         and apply.get("run_attempt")==1 and ops.dispatch_owner(apply.get("actor"))
         and ops.dispatch_owner(apply.get("triggering_actor")),"Stock installation evidence changed")


def layout(rid):
    need(type(rid) is int and 0<rid<10**16,"Invalid Stock run")
    marker=f"stock-c62b-{rid}"
    uid=lambda name:str(uuid5(NAMESPACE,marker+":"+name))
    return dict(run_id=rid,marker=marker,company=uid("company"),org=uid("owner-org"),other=uid("other-org"),
                claim=uid("claim"),link=uid("link"),legal_name=f"DEMO Stock C62B {rid} S.r.l.",
                domain=marker+".example.test",emails={r:f"{marker}-{r}@smartsteelsales.test" for r in ROLES})


def seed_sql(f,users):
    s=qa.scope(f); owner=qa.sql_uuid(users["owner"]["id"]); viewer=qa.sql_uuid(users["viewer"]["id"])
    other=qa.sql_uuid(users["outsider"]["id"]); mark=qa.sql_text(f["marker"])
    legal=qa.sql_text(f["legal_name"]); domain=qa.sql_text(f["domain"])
    checks=" OR ".join(f"(id={qa.sql_uuid(users[r]['id'])} AND email={qa.sql_text(f['emails'][r])} AND raw_app_meta_data->>'qa_marker'={mark})" for r in ROLES)
    return f"""BEGIN;
      SET LOCAL search_path=public,pg_catalog;
      DO $qa$ BEGIN
        IF (SELECT count(*) FROM auth.users WHERE {checks})<>3
          OR EXISTS(SELECT 1 FROM public.organizations WHERE id IN ({s['org']},{s['other']}) OR slug IN ({mark}||'-owner',{mark}||'-other'))
          OR EXISTS(SELECT 1 FROM public.organization_memberships WHERE user_id IN ({owner},{viewer},{other}))
          OR EXISTS(SELECT 1 FROM public.network_companies WHERE id={s['company']} OR website_domain={domain} OR legal_name={legal})
          OR EXISTS(SELECT 1 FROM public.network_company_claims WHERE id={s['claim']} OR network_company_id={s['company']})
          OR EXISTS(SELECT 1 FROM public.organization_network_company_links WHERE id={s['link']} OR network_company_id={s['company']})
          OR EXISTS(SELECT 1 FROM public.user_legal_acceptances WHERE subject_user_ref IN ({owner},{viewer},{other}))
        THEN RAISE EXCEPTION 'Stock synthetic scope collision'; END IF;
      END $qa$;
      INSERT INTO public.organizations(id,name,slug,created_by,industry,country_code,onboarding_status,guided_setup_completed_at,onboarding_completed_at)
      VALUES ({s['org']},'DEMO '||{mark},{mark}||'-owner',{owner},'steel','IT','completed',now(),now()),
             ({s['other']},'DEMO outsider '||{mark},{mark}||'-other',{other},'steel','IT','completed',now(),now());
      INSERT INTO public.organization_memberships(organization_id,user_id,role,business_role,status,is_default)
      VALUES ({s['org']},{owner},'admin','sales_director','active',true),({s['org']},{viewer},'viewer',NULL,'active',true),
             ({s['other']},{other},'admin','sales_director','active',true);
      -- Reserved synthetic QA acknowledgements only; no natural-person consent.
      INSERT INTO public.user_legal_acceptances(user_id,subject_user_ref,privacy_notice_version,privacy_acknowledged_at,terms_version,terms_accepted_at,acceptance_source)
      SELECT u,u,'{qa.LEGAL_VERSION}',now(),'{qa.LEGAL_VERSION}',now(),'account' FROM unnest(ARRAY[{owner},{viewer},{other}]) u;
      INSERT INTO public.network_companies(id,legal_name,country_code,website_url,website_domain,description,publication_status,claimed_status,verification_status)
      VALUES ({s['company']},{legal},'IT','https://'||{domain},{domain},'SYNTHETIC QA ONLY '||{mark},'pending_review','claimed','unverified');
      INSERT INTO public.network_company_claims(id,network_company_id,organization_id,requested_by,status,reviewed_by,reviewed_at,proof_method,proof_status,proof_verified_by,proof_verified_at,proof_reference)
      VALUES ({s['claim']},{s['company']},{s['org']},{owner},'approved',{owner},now(),'manual_review','verified',{owner},now(),{mark});
      INSERT INTO public.organization_network_company_links(id,organization_id,network_company_id,claim_id,linked_by,link_status)
      VALUES ({s['link']},{s['org']},{s['company']},{s['claim']},{owner},'active');
      COMMIT;"""


def snapshot(env,f):
    s=qa.scope(f)
    catalog=ops.read_json(env,stock.catalog_sql(True),label="Stock hosted catalog")
    # Installation validator requires initially empty tables. Reuse its exact
    # structural checks on a copy, while attesting actual rows separately.
    structure={**catalog,"rows":[0,0]}
    stock.validate(structure,True)
    history=ops.ledger(env);need(stock.installed(history),"Stock not installed")
    outside=ops.read_json(env,f"""SELECT jsonb_build_object(
      'inventory',(SELECT md5(coalesce(jsonb_agg(to_jsonb(i) ORDER BY i.id)::text,'[]')) FROM private.netprofile_ux1b_inventory i WHERE i.company_id<>{s['company']}),
      'events',(SELECT md5(coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.id)::text,'[]')) FROM private.netprofile_ux1b_events e WHERE e.company_id<>{s['company']}));""")
    return dict(structure=structure,history=history,outside=outside)


def fixture_state(env,f):
    s=qa.scope(f); mark=qa.sql_text(f["marker"])
    return ops.read_json(env,f"""SELECT jsonb_build_object(
      'company',(SELECT publication_status FROM public.network_companies WHERE id={s['company']}),
      'inventory',(SELECT count(*) FROM private.netprofile_ux1b_inventory WHERE company_id={s['company']}),
      'archived',(SELECT count(*) FROM private.netprofile_ux1b_inventory WHERE company_id={s['company']} AND organization_id={s['org']} AND publication_status='archived' AND product_name LIKE 'QA Stock {f['run_id']} %'),
      'published',(SELECT count(*) FROM private.netprofile_ux1b_inventory WHERE company_id={s['company']} AND publication_status='published'),
      'created',(SELECT count(*) FROM private.netprofile_ux1b_events WHERE company_id={s['company']} AND action='create'),
      'retired',(SELECT count(*) FROM private.netprofile_ux1b_events WHERE company_id={s['company']} AND action='archive'),
      'events',(SELECT count(*) FROM private.netprofile_ux1b_events WHERE company_id={s['company']}));""")


def make_users(env,f,key):
    users={}
    for role in ROLES:
        password=secrets.token_urlsafe(32)+"Aa1!"
        data=qa.auth_request(key,"/auth/v1/admin/users","POST",dict(
            email=f["emails"][role],password=password,email_confirm=True,
            app_metadata={"qa_marker":f["marker"]}),expected=(200,201))
        user=data.get("user",data)
        need(user.get("email")==f["emails"][role] and user.get("app_metadata",{}).get("qa_marker")==f["marker"],
             "Unexpected synthetic Auth identity")
        qa.sql_uuid(user["id"])
        users[role]=dict(id=user["id"],email=user["email"],password=password)
    need({k:v["id"] for k,v in qa.fixture_users(env,f).items()}=={k:v["id"] for k,v in users.items()},
         "Stock fixture identities not reconciled")
    return users


def public_browser_diagnostic(receipt):
    phases={"configuration","preview-preflight","signed-sessions","role-denial","profile-prerequisites","preview-login","stock-workspace","csv-import","duplicate-replay","xlsx-import"}
    reasons={"browser-dashboard-detour","browser-dashboard-post","browser-profile-action-unarmed","browser-profile-post-unexpected","browser-login-post-unexpected","browser-analytics-post","browser-notification-status-request-invalid","browser-notification-status-limit","browser-direct-login-target","browser-catalog-status-request-invalid","browser-catalog-status-limit","browser-cdp-intercept-failed","browser-document-limit","browser-unexpected-write","browser-foreign-origin-document","browser-foreign-origin-write","browser-same-origin-document-denied","browser-document-navigation","browser-document-401","browser-document-403","browser-document-404","browser-document-5xx","browser-profile-fragment-blocked","browser-network-document-blocked","browser-onboarding-document-blocked","browser-profile-rpc-state","browser-profile-rpc-identity","browser-profile-rpc-scope","browser-workspace-navigation","browser-stock-panel","browser-stock-import-open","browser-launch","edge-request","edge-401","edge-403","edge-status","edge-redirect","edge-cookie","edge-document","browser-login","browser-unauthenticated","browser-acceptance","browser-document-status","browser-document-origin","browser-document-marker","browser-document-language","browser-request-policy","browser-form","browser-visual","browser-login-submit","browser-legal-denial","browser-unexpected"}
    phase,reason=receipt.get("phase"),receipt.get("reason")
    return (phase if isinstance(phase,str) and phase in phases else "unknown")+" "+(reason if isinstance(reason,str) and reason in reasons else "unknown")


def browser(mode,rid,payload=None):
    child={k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","TMPDIR","DISPLAY","XDG_RUNTIME_DIR") if k in os.environ}
    child.update(CI="true",QA_TARGET="staging",QA_RUN_ID=str(rid),
                 STAGING_IDENTITY_PUBLISHABLE_KEY=os.environ["STAGING_IDENTITY_PUBLISHABLE_KEY"],
                 QA_PREVIEW_BYPASS=os.environ["QA_PREVIEW_BYPASS"])
    try:
        p=subprocess.run(["node","tests/stock-c62b-hosted-browser.mjs",mode],cwd=ops.ROOT/"apps/web",
            input=json.dumps(payload) if payload is not None else "",env=child,text=True,capture_output=True,timeout=600)
        receipt=json.loads(p.stdout)
    except (OSError,ValueError,subprocess.TimeoutExpired):
        raise RuntimeError("Stock browser interrupted or receipt unavailable") from None
    if p.returncode!=0 or receipt.get("status")!="pass":
        print("STOCK_HOSTED_BROWSER_BLOCKED "+public_browser_diagnostic(receipt))
        raise RuntimeError("Stock protected browser blocked")
    return receipt


def verify_receipt(r):
    need(r.get("contract")=="stock-c62b-hosted-v1" and r.get("status")=="pass"
         and r.get("viewports")==[1440,768,390,320] and r.get("csv")==4 and r.get("xlsx")==2
         and r.get("replays")==4 and r.get("denials")==6 and r.get("archived")==6
         and isinstance(r.get("hashes"),list) and len(r["hashes"])==6
         and all(isinstance(h,str) and re.fullmatch(r"[a-f0-9]{64}",h) for h in r["hashes"])
         and type(r.get("catalog_status_aborted")) is int and 0<=r["catalog_status_aborted"]<=32
         and type(r.get("notification_status_aborted")) is int and 0<=r["notification_status_aborted"]<=32
         and type(r.get("direct_profile_logins")) is int and r["direct_profile_logins"]==4
         and set(r)=={"contract","status","viewports","csv","xlsx","replays","denials","archived","hashes","catalog_status_aborted","notification_status_aborted","direct_profile_logins"},
         "Stock browser receipt incomplete")


def execute(sha,rid):
    f=layout(rid)
    with tempfile.TemporaryDirectory(prefix="sss-stock-qa-") as directory:
        ca=ops.configured_ca(Path(directory),os.environ.get("STAGING_READY1_DB_CA_PEM",""))
        _,env=ops.connection("staging",os.environ.get("STAGING_READY1_DB_URL",""),ca)
        before=snapshot(env,f)
        prior=ops.read_json(env,"""SELECT jsonb_build_object(
          'users',(SELECT count(*) FROM auth.users WHERE raw_app_meta_data->>'qa_marker' LIKE 'stock-c62b-%' AND (banned_until IS NULL OR banned_until<=now())),
          'memberships',(SELECT count(*) FROM public.organization_memberships m JOIN public.organizations o ON o.id=m.organization_id WHERE o.slug LIKE 'stock-c62b-%' AND m.status='active'),
          'companies',(SELECT count(*) FROM public.network_companies WHERE description LIKE 'SYNTHETIC QA ONLY stock-c62b-%' AND publication_status<>'archived'));""")
        need(prior=={"users":0,"memberships":0,"companies":0},"Previous Stock fixture still active")
        need(not qa.fixture_users(env,f) and all(v==0 for k,v in qa.inventory(env,f).items() if k!="vat_conflicts"),
             "Stock fixture scope collision")
        need(fixture_state(env,f)==dict(company=None,inventory=0,archived=0,published=0,created=0,retired=0,events=0),"Existing Stock fixture data")
        # A separate mounted catalogue component makes a status read; it is
        # not part of Stock. Permit local cancellation only while its exact
        # public RPC is absent. Any changed catalogue installation fails closed
        # rather than silently skipping a now-available unrelated feature.
        catalog=ops.read_json(env,"""SELECT jsonb_build_object(
          'missing',NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
           WHERE n.nspname='public' AND p.proname='netproducers1_b3c2_catalog_submission'));""")
        need(catalog=={"missing":True},"Catalogue status dependency changed; reconcile Stock isolation")
        qa.public_key();key=qa.admin_key()
        need(browser("preflight",rid)=={"contract":"stock-c62b-preview-v1","status":"pass"},"Stock preview preflight failed")
        receipt=None
        try:
            users=make_users(env,f,key)
            ops.query(env,seed_sql(f,users),label="Stock isolated staging fixture")
            need(fixture_state(env,f)["company"]=="pending_review","Stock fixture not private")
            receipt=browser("accept",rid,dict(fixture=f,users=users,catalog_status_missing=True))
            verify_receipt(receipt)
            need(fixture_state(env,f)==dict(company="pending_review",inventory=6,archived=6,published=0,created=6,retired=6,events=12),
                 "Stock hosted persistence/audit mismatch")
        finally:
            # Existing reviewed retirement checks every exact marker, membership,
            # claim and company; ban and revoke, archive, retain immutable audit.
            qa.retire(env,f)
            need(snapshot(env,f)==before,"Stock acceptance changed non-fixture data or schema")
            need(fixture_state(env,f)["published"]==0,"Stock fixture publication detected")
        need(receipt is not None and fixture_state(env,f)["company"]=="archived","Stock retirement incomplete")
        receipt.update(run_id=rid,tooling=sha,source=stock.SOURCE_SHA,target="staging",apply_run=APPLY_RUN,
                       deployment="dpl_3hnfhCtHwssLfmehUj9bbpV9jZXv",cleanup_verified=True)
        print("STOCK_HOSTED_ACCEPTANCE "+json.dumps(receipt,sort_keys=True))


if __name__=="__main__":
    try:
        sha,rid=live_command()
        verify_source(sha)
        if sys.argv[1:]==["--guard"]: print("STOCK_HOSTED_OWNER_PREFLIGHT_PASS")
        elif not sys.argv[1:]: execute(sha,rid)
        else: raise RuntimeError("Unknown Stock entrypoint")
    except Exception:
        # Never output SDK errors, SQL payloads, subprocess stdout or credentials.
        print("STOCK_HOSTED_ACCEPTANCE STOP: guarded acceptance failed; inspect run and reserved fixture scope",file=sys.stderr)
        sys.exit(1)
