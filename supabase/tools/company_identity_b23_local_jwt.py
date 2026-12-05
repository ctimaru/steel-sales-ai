"""B2/B3 real local JWT and transactional ledger acceptance.

Only the disposable CI loopback Supabase stack is used. All users, claims,
applications, companies and corrections are synthetic and destroyed with the
stack. No provider, external crawl, hosted database or deployment.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
import json
import os
import secrets
import subprocess
import uuid

from local_jwt_tenant_acceptance import http_json, read_local_status, seed_local_tenants

checks = 0


def must(condition: bool, label: str) -> None:
    global checks
    if not condition:
        raise AssertionError("B23 local acceptance failed: " + label)
    checks += 1


def sql(script: str) -> str:
    result = subprocess.run(
        ["psql", "-X", "-qAt", "-h", "127.0.0.1", "-p", "54322",
         "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-f", "-"],
        input=script, text=True, capture_output=True, timeout=90,
        env={**os.environ, "PGPASSWORD": "postgres"}, check=False,
    )
    if result.returncode:
        # All SQL literals are synthetic. Do not log full queries or auth payloads.
        detail = next((line for line in result.stderr.splitlines() if "ERROR:" in line), "")
        raise AssertionError("B23 local SQL failed: " + detail[:400])
    return result.stdout.strip()


def main() -> None:
    must(os.environ.get("IDENTITY_B23_DISPOSABLE_LOCAL") == "1", "explicit disposable scope")
    conf = read_local_status()
    api = conf["API_URL"].rstrip("/")
    must(api == "http://127.0.0.1:54321", "exact loopback API")
    anon, service = conf["ANON_KEY"], conf["SERVICE_ROLE_KEY"]
    must(sql("SELECT count(*) FROM public.platform_user_roles WHERE role='platform_superadmin' AND status='active';") == "0",
         "fresh owner scope")
    users, tokens, emails = [], [], []
    for _ in range(4):
        email = f"identity-b23-{uuid.uuid4()}@test.invalid"
        password = secrets.token_urlsafe(28)
        status, created = http_json(api+"/auth/v1/admin/users", apikey=service, bearer=service,
            method="POST", payload={"email":email,"password":password,"email_confirm":True,
                                   "user_metadata":{"role":"platform_superadmin"}})
        must(status in (200,201) and isinstance(created,dict) and isinstance(created.get("id"),str),
             "create synthetic Auth principal")
        uid = uuid.UUID(created["id"])
        status, login = http_json(api+"/auth/v1/token?grant_type=password", apikey=anon, bearer=anon,
            method="POST", payload={"email":email,"password":password})
        must(status==200 and isinstance(login,dict) and isinstance(login.get("access_token"),str),
             "real signed local password token")
        token=login["access_token"]
        status, info=http_json(api+"/auth/v1/user",apikey=anon,bearer=token)
        must(status==200 and isinstance(info,dict) and info.get("id")==str(uid),"JWT actor matches Auth")
        users.append(uid); tokens.append(token); emails.append(email)

    org_a, org_b = seed_local_tenants(users[:2])
    ca, cb, cla, clb, la, lb, app = [uuid.uuid4() for _ in range(7)]
    a, b, viewer, platform = users
    old_name = "B23 Synthetic Steel S.r.l."
    bridge_name = "B23 Synthetic Bridge S.r.l."
    # Actual production schema; direct claim + registration-backed link.
    sql(f"""
    INSERT INTO public.organization_memberships(organization_id,user_id,role,status,is_default)
    VALUES ('{org_a}','{viewer}','viewer','active',true);
    INSERT INTO public.platform_user_roles(user_id,role,status,reason)
    VALUES ('{platform}','platform_superadmin','active','Disposable B23 negative auth fixture');
    INSERT INTO public.network_companies(id,legal_name,country_code,website_url,publication_status,claimed_status,verification_status)
    VALUES ('{ca}','{old_name}','IT','https://identity-b23-a.example.test/','pending_review','claimed','unverified'),
           ('{cb}','{bridge_name}','IT','https://identity-b23-b.example.test/','published','claimed','unverified');
    INSERT INTO public.network_company_claims(id,network_company_id,organization_id,requested_by,status,
       reviewed_by,reviewed_at,proof_method,proof_status,proof_verified_by,proof_verified_at)
    VALUES ('{cla}','{ca}','{org_a}','{a}','approved','{platform}',now(),'manual_review','verified','{platform}',now()),
           ('{clb}','{cb}','{org_b}','{b}','approved','{platform}',now(),'registration_bridge','verified','{platform}',now());
    -- Registration INSERT always creates a draft from auth.uid; exercise the
    -- real lifecycle guard rather than injecting an activated row.
    SELECT set_config('request.jwt.claim.sub','{b}',false);
    INSERT INTO public.company_registration_applications(id,legal_name,country_code,primary_company_type,contact_name)
    VALUES ('{app}','{bridge_name}','IT','producer','Synthetic contact');
    UPDATE public.company_registration_applications SET application_status='pending_review',
       submitted_at=now(),email_verified_at=now() WHERE id='{app}';
    UPDATE public.company_registration_applications SET application_status='approved',
       reviewed_at=now(),reviewed_by='{platform}' WHERE id='{app}';
    UPDATE public.company_registration_applications SET application_status='activated',
       activated_organization_id='{org_b}',matched_network_company_id='{cb}' WHERE id='{app}';
    SELECT set_config('request.jwt.claim.sub','',false);
    INSERT INTO public.organization_network_company_links(id,organization_id,network_company_id,claim_id,linked_by,link_status)
    VALUES ('{la}','{org_a}','{ca}','{cla}','{platform}','active');
    INSERT INTO public.organization_network_company_links(id,organization_id,network_company_id,application_id,linked_by,link_status)
    VALUES ('{lb}','{org_b}','{cb}','{app}','{platform}','active');
    """)
    scoped={"p_org":str(org_a),"p_company":str(ca)}
    other={"p_org":str(org_b),"p_company":str(cb)}
    def rpc(name, payload, token=tokens[0], key=anon):
        return http_json(api+"/rest/v1/rpc/company_identity_b23_"+name,apikey=key,bearer=token,
                         method="POST",payload=payload)
    def ok(name,payload,token=tokens[0]):
        status,data=rpc(name,payload,token)
        must(status==200 and isinstance(data,dict) and data.get("contract")=="company-identity-b23-v1",
             "successful "+name+" contract")
        return data
    def denied(name,payload,token,key=anon):
        status,data=rpc(name,payload,token,key)
        must(status in (401,403,404) and
             (not isinstance(data,dict) or not any(k in data for k in ("correction_id","corrections","current_identity"))),
             "authorization denied "+name)
    def invalid(name,payload,code,token=tokens[0]):
        status,data=rpc(name,payload,token)
        must(status>=400 and isinstance(data,dict) and data.get("code")==code,
             "expected SQLSTATE "+code+" for "+name)
    def proposal(scope,field,expected,new,**changes):
        return {**scope,"p_request_key":str(uuid.uuid4()),"p_field":field,"p_expected_old":expected,
                "p_new":new,"p_source_kind":"owner_declaration","p_source_url":None,"p_note":"Synthetic owner declaration",**changes}
    def decision(scope,correction,kind,**changes):
        return {**scope,"p_correction":correction,"p_event_key":str(uuid.uuid4()),
                "p_decision":kind,"p_note":"Synthetic owner attestation",**changes}
    def snapshot():
        return sql(f"""SELECT md5(jsonb_build_object(
            'companies',(SELECT jsonb_agg(to_jsonb(n) ORDER BY id) FROM public.network_companies n WHERE id IN ('{ca}','{cb}')),
            'claims',(SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.network_company_claims c WHERE id IN ('{cla}','{clb}')),
            'links',(SELECT jsonb_agg(to_jsonb(l) ORDER BY id) FROM public.organization_network_company_links l WHERE id IN ('{la}','{lb}')),
            'assertions',(SELECT count(*) FROM public.network_data_assertions WHERE entity_id IN ('{ca}','{cb}')),
            'management_events',(SELECT count(*) FROM public.network_profile_management_events WHERE network_company_id IN ('{ca}','{cb}'))
          )::text);""")
    baseline=snapshot()
    empty=ok("list",scoped)
    must(empty["corrections"]==[] and empty["current_identity"]["legal_name"]==old_name
         and empty["applies_corrections"] is False,"empty private list and canonical snapshot")
    bridge=ok("list",other,tokens[1])
    must(bridge["current_identity"]["legal_name"]==bridge_name,"registration bridge owner recognized")
    for token,key in [(tokens[1],anon),(tokens[2],anon),(tokens[3],anon),
                      (anon,anon),(service,service),("invalid-jwt",anon)]:
        denied("list",scoped,token,key)
        denied("submit",proposal(scoped,"legal_name",old_name,"Unauthorized S.r.l."),token,key)
    denied("list",{**scoped,"p_org":str(org_b)},tokens[0])
    denied("list",{**scoped,"p_company":str(cb)},tokens[0])
    invalid("submit",proposal(scoped,"legal_name","Wrong previous name","B23 Revised S.r.l."),"40001")
    invalid("submit",proposal(scoped,"description",None,"No duplicate profile writer"),"22023")
    invalid("submit",proposal(scoped,"legal_name",old_name,old_name),"22023")
    invalid("submit",proposal(scoped,"legal_name",old_name,"B23 Revised S.r.l.",
            p_source_kind="first_party_reference",p_source_url="https://unrelated.example.test/legal"),"22023")
    invalid("submit",proposal(scoped,"legal_name",old_name,"B23 Revised S.r.l.",
            p_source_kind="first_party_reference",p_source_url="https://identity-b23-a.example.test/legal?token=synthetic"),"22023")

    # Two real HTTP requests concurrently use the same idempotency key.
    p=proposal(scoped,"legal_name",old_name,"B23 Revised S.r.l.",
               p_source_kind="first_party_reference",p_source_url="https://identity-b23-a.example.test/legal")
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(lambda _:rpc("submit",p),range(2)))
    must(all(status==200 and isinstance(data,dict) for status,data in results),"concurrent idempotent submissions")
    rows=[data for _,data in results]
    cid=rows[0]["correction_id"]
    must(rows[1]["correction_id"]==cid and rows[0]["event_id"]==rows[1]["event_id"]
         and sorted(row["replayed"] for row in rows)==[False,True],"exactly one proposal and submitted event")
    must(all(row["status"]=="pending_verification" and row["applied"] is False
             and row["grants_ownership"] is False for row in rows),"submission is not verification or publication")
    invalid("submit",{**p,"p_new":"Changed retry payload S.r.l."},"22023")
    invalid("submit",proposal(scoped,"legal_name",old_name,"Another proposal S.r.l."),"22023")
    current=ok("list",scoped)["corrections"][0]
    must(current["previous_value"]==old_name and current["proposed_value"]==p["p_new"]
         and current["source_url"]==p["p_source_url"] and current["actor_user_id"]==str(a)
         and current["events"][0]["kind"]=="submitted" and current["events"][0]["event_no"]==1,
         "exact before/after, source, actor and initial event")
    # Cross-tenant ID substitution denied even when the caller owns another company.
    denied("decide",decision(other,cid,"owner_withdrawn"),tokens[1])
    denied("decide",decision(scoped,cid,"owner_withdrawn"),tokens[2])
    support=decision(scoped,cid,"owner_supported")
    r=ok("decide",support)
    must(r["status"]=="pending_verification" and r["last_event_no"]==2,"support remains unverified")
    retry=ok("decide",support)
    must(retry["replayed"] is True and retry["event_id"]==r["event_id"],"decision idempotent retry")
    invalid("decide",{**support,"p_decision":"owner_disputed"},"22023")
    invalid("decide",decision(scoped,cid,"owner_supported"),"22023")
    invalid("decide",decision(scoped,cid,"verified"),"22023")
    dispute=ok("decide",decision(scoped,cid,"owner_disputed"))
    must(dispute["status"]=="disputed" and dispute["last_event_no"]==3,"dispute is a new event")
    withdrawal=decision(scoped,cid,"owner_withdrawn")
    withdrawn=ok("decide",withdrawal)
    must(withdrawn["status"]=="withdrawn" and withdrawn["last_event_no"]==4,"terminal withdrawal")
    invalid("decide",decision(scoped,cid,"owner_supported"),"22023")
    must(ok("submit",p)["status"]=="withdrawn","original receipt replay never resurrects withdrawn proposal")
    history=ok("list",scoped)["corrections"][0]
    must([e["kind"] for e in history["events"]]==["submitted","owner_supported","owner_disputed","owner_withdrawn"],
         "ordered append-only history retained")

    # Independent requests for the same field: exactly one open proposal.
    vat_a=proposal(scoped,"vat_id",None,"ITB23TEST001")
    vat_b=proposal(scoped,"vat_id",None,"ITB23TEST002")
    with ThreadPoolExecutor(max_workers=2) as pool:
        contenders=list(pool.map(lambda item:rpc("submit",item),[vat_a,vat_b]))
    must(sum(status==200 for status,_ in contenders)==1 and
         sum(status>=400 and isinstance(data,dict) and data.get("code")=="22023" for status,data in contenders)==1,
         "company lock serializes conflicting field proposals")
    replacement=ok("submit",proposal(scoped,"legal_name",old_name,"B23 Replacement S.r.l."))
    must(replacement["correction_id"]!=cid,"replacement requires a new immutable correction")
    bridge_result=ok("submit",proposal(other,"registration_id",None,"B23-REG-1"),tokens[1])
    must(bridge_result["status"]=="pending_verification","registration-backed owner submits")
    bridge_id=bridge_result["correction_id"]
    invalid("list",{**scoped,"p_before_id":bridge_id},"22023")
    first=ok("list",{**scoped,"p_limit":1})
    second=ok("list",{**scoped,"p_limit":1,"p_before_id":first["next_cursor"]})
    must(len(first["corrections"])==1 and len(second["corrections"])==1 and
         first["corrections"][0]["correction_id"]!=second["corrections"][0]["correction_id"],
         "keyset pagination is scoped and stable")
    must(len(ok("list",other,tokens[1])["corrections"])==1,"other tenant only sees own proposals")

    # RLS/ACL and append-only trigger protect both tables, not only UI controls.
    must(sql("""SELECT CASE WHEN
      (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN
        ('private.company_identity_owner_corrections'::regclass,'private.company_identity_owner_decisions'::regclass))
      AND NOT EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
        CROSS JOIN unnest(ARRAY['private.company_identity_owner_corrections','private.company_identity_owner_decisions']) t
        WHERE has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
      AND NOT has_function_privilege('authenticated','private.company_identity_b23_authorize(uuid,uuid,boolean)','EXECUTE')
      AND NOT EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname='public' AND p.proname LIKE 'company_identity_b23_%' AND p.prosecdef)
      THEN 'ok' ELSE 'bad' END;""")=="ok","RLS, no table grants, no exposed definer, helper denied")
    sql(f"""
    DO $check$ BEGIN
      BEGIN UPDATE private.company_identity_owner_corrections SET proposed_value='Tampered' WHERE id='{cid}';
        RAISE EXCEPTION 'correction updated'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
      BEGIN DELETE FROM private.company_identity_owner_corrections WHERE id='{cid}';
        RAISE EXCEPTION 'correction deleted'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
      BEGIN UPDATE private.company_identity_owner_decisions SET decision_note='Tampered history' WHERE correction_id='{cid}';
        RAISE EXCEPTION 'event updated'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
      BEGIN DELETE FROM private.company_identity_owner_decisions WHERE correction_id='{cid}';
        RAISE EXCEPTION 'event deleted'; EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
    END $check$;
    """)
    must(snapshot()==baseline,"canonical companies, claims, links, assertions and profile events unchanged")
    must(sql(f"SELECT count(*) FROM private.company_identity_owner_corrections WHERE network_company_id IN ('{ca}','{cb}');")=="4",
         "only four accepted proposals, no duplicate writes")
    must(sql(f"SELECT count(*) FROM private.company_identity_owner_decisions WHERE correction_id='{cid}';")=="4",
         "all initial decision events immutable")

    # Every call including retry revalidates current authorization; same JWT.
    for off,on,label in [
        (f"UPDATE public.organization_memberships SET status='suspended' WHERE organization_id='{org_a}' AND user_id='{a}';",
         f"UPDATE public.organization_memberships SET status='active' WHERE organization_id='{org_a}' AND user_id='{a}';","membership"),
        (f"UPDATE public.organization_network_company_links SET link_status='revoked' WHERE id='{la}';",
         f"UPDATE public.organization_network_company_links SET link_status='active' WHERE id='{la}';","link"),
        (f"UPDATE public.network_company_claims SET status='revoked',revoked_at=now() WHERE id='{cla}';",
         f"UPDATE public.network_company_claims SET status='approved',revoked_at=NULL WHERE id='{cla}';","claim"),
        (f"UPDATE public.network_companies SET publication_status='suspended' WHERE id='{ca}';",
         f"UPDATE public.network_companies SET publication_status='pending_review' WHERE id='{ca}';","profile"),
    ]:
        sql(off)
        denied("list",scoped,tokens[0])
        denied("submit",p,tokens[0])
        denied("decide",withdrawal,tokens[0])
        sql(on)
    # Live session required even while the signed token has not expired.
    sql(f"DELETE FROM auth.sessions WHERE user_id='{a}';")
    denied("list",scoped,tokens[0]); denied("submit",p,tokens[0]); denied("decide",withdrawal,tokens[0])
    print(json.dumps({"contract":"company-identity-b23-real-local-jwt-v1","assertions_passed":checks,
        "signed_jwt":"local_gotrue","synthetic_users":4,"accepted_proposals":4,
        "concurrent_idempotency":"passed","concurrent_field_conflict":"passed",
        "canonical_changes":0,"production_touched":False,"hosted_staging_tested":False},sort_keys=True))


    # B6 extends the already signed B23 fixture AFTER its original checks.
    # B remains a real local signed registration-bridge owner. A has a
    # deleted session. All changes remain in the disposable loopback stack.
    prior_checks=checks
    sql(f"UPDATE public.network_companies SET vat_id='98765432103' WHERE id='{cb}';")
    b6_baseline=snapshot()
    def b5rpc(name,payload,token=tokens[1],key=anon):
        return http_json(api+"/rest/v1/rpc/company_identity_b5b_"+name,apikey=key,bearer=token,
                         method="POST",payload=payload)
    def b5ok(name,payload):
        status,data=b5rpc(name,payload)
        expected="company-identity-b5b-owner-v1" if name=="list" else "company-identity-b5b-request-v1"
        must(status==200 and isinstance(data,dict) and data.get("contract")==expected,
             "B6 successful signed "+name)
        return data
    def b5denied(name,payload,token,key=anon):
        status,data=b5rpc(name,payload,token,key)
        must(status in (401,403,404) and
             (not isinstance(data,dict) or not any(k in data for k in ("correction_id","corrections","current_identity","request_id"))),
             "B6 no unauthorized private response "+name)
    direct=ok("submit",proposal(other,"legal_name",bridge_name,"B6 Revised Bridge S.r.l."),tokens[1])
    direct_id=direct["correction_id"]
    request={**other,"p_correction":direct_id,"p_request":str(uuid.uuid4())}
    for token,key in [(tokens[0],anon),(tokens[2],anon),(tokens[3],anon),
                      (anon,anon),(service,service),("invalid-jwt",anon)]:
        b5denied("list",other,token,key)
        b5denied("request",request,token,key)
    b5denied("request",{**request,"p_correction":cid},tokens[1])
    b5denied("list",{**other,"p_org":str(org_a)},tokens[1])
    b5denied("list",{**other,"p_company":str(ca)},tokens[1])
    status,data=b5rpc("list",{**other,"p_before_id":cid})
    must(status>=400 and isinstance(data,dict) and data.get("code")=="22023","B6 tenant-scoped cursor")
    with ThreadPoolExecutor(max_workers=2) as pool:
        refreshes=list(pool.map(lambda _:b5rpc("request",request),range(2)))
    must(all(status==200 and isinstance(data,dict) for status,data in refreshes),"B6 concurrent real HTTP requests")
    received=[data for _,data in refreshes]
    must({row["status"] for row in received}=={"requested","historical_receipt"} and
         all(row["request_id"]==request["p_request"] for row in received),"B6 exactly one queued request")
    replay=b5ok("request",{**request,"p_request":str(uuid.uuid4())})
    must(replay["status"]=="historical_receipt" and replay["request_id"]==request["p_request"],"B6 same snapshot dedup")
    state=b5ok("list",other)
    row=next(r for r in state["corrections"] if r["correction_id"]==direct_id)
    must(row["application_state"]=="not_applied" and row["applied"] is False
         and row["refresh"]["status"]=="requested" and row["refresh"]["historical"] is False
         and row["assessment"] is None and row["application_history"]==[],
         "B6 queued does not mean verified or applied")
    must("approval_note" not in json.dumps(state) and "registered_name" not in json.dumps(state),
         "B6 no raw registry or operator detail")
    must(sql(f"SELECT count(*) FROM private.company_identity_b5b_refresh_dispatches d JOIN private.company_identity_b5b_refresh_requests r ON r.id=d.request_id WHERE r.correction_id='{direct_id}';")=="0",
         "B6 owner request does not dispatch")
    ok("decide",decision(other,direct_id,"owner_withdrawn"),tokens[1])
    row=next(r for r in b5ok("list",other)["corrections"] if r["correction_id"]==direct_id)
    must(row["status"]=="withdrawn" and row["refresh"]["historical"] is True and row["applied"] is False,
         "B6 withdrawal makes refresh historical")
    held=b5ok("request",{**request,"p_request":str(uuid.uuid4())})
    must(held["status"]=="held" and held["reason"]=="stale_correction","B6 withdrawn proposal cannot request new observation")
    must(snapshot()==b6_baseline,"B6 unchanged canonical company, claim, link and public ledger")
    must(sql(f"SELECT count(*) FROM private.net_it_auto3_publications WHERE company_id='{cb}';")=="0",
         "B6 direct registration no fabricated discovery receipt")
    for off,on in [
        (f"UPDATE public.organization_memberships SET status='suspended' WHERE organization_id='{org_b}' AND user_id='{b}';",
         f"UPDATE public.organization_memberships SET status='active' WHERE organization_id='{org_b}' AND user_id='{b}';"),
        (f"UPDATE public.organization_network_company_links SET link_status='revoked' WHERE id='{lb}';",
         f"UPDATE public.organization_network_company_links SET link_status='active' WHERE id='{lb}';"),
        (f"UPDATE public.network_company_claims SET status='revoked',revoked_at=now() WHERE id='{clb}';",
         f"UPDATE public.network_company_claims SET status='approved',revoked_at=NULL WHERE id='{clb}';")]:
        sql(off)
        b5denied("list",other,tokens[1])
        b5denied("request",request,tokens[1])
        sql(on)
    sql(f"DELETE FROM auth.sessions WHERE user_id='{b}';")
    b5denied("list",other,tokens[1]); b5denied("request",request,tokens[1])
    print(json.dumps({"contract":"company-identity-b6-real-local-jwt-v1","assertions_passed":checks-prior_checks,
        "signed_jwt":"local_gotrue","registration_bridge":True,"concurrent_refresh_dedup":True,
        "canonical_changes":0,"external_calls":0,"production_touched":False},sort_keys=True))


if __name__=="__main__":
    main()
