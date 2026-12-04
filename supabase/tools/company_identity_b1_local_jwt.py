"""B1 signed JWT boundary, disposable loopback Supabase only.
The standard SQL fixture rolls back by default. This runner commits ONLY its
synthetic base fixture in an explicitly disposable local stack, after its
adversarial savepoints have been rolled back, to test the actual HTTP RPC.
Never log tokens, credentials or raw response payloads.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import secrets
import subprocess
import uuid

from local_jwt_tenant_acceptance import http_json, read_local_status, seed_local_tenants

CANDIDATE = "00000000-0000-0000-0000-000000018002"
FIXTURE = Path(__file__).resolve().parents[1] / "tests" / "company_identity_b1_crosswalk_local.sql"


def must(condition: bool, label: str) -> None:
    if not condition:
        raise AssertionError("B1 local JWT acceptance failed: " + label)


def sql(script: str) -> str:
    result = subprocess.run(
        ["psql", "-X", "-qAt", "-h", "127.0.0.1", "-p", "54322",
         "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-f", "-"],
        input=script, text=True, capture_output=True, timeout=90,
        env={**os.environ, "PGPASSWORD": "postgres"}, check=False,
    )
    if result.returncode:
        # Only synthetic SQL is executed; do not dump credentials or HTTP payloads.
        detail = next((line for line in result.stderr.splitlines() if "ERROR:" in line), "")
        raise AssertionError("B1 disposable SQL execution failed: " + detail[:400])
    return result.stdout.strip()


def main() -> None:
    must(os.environ.get("IDENTITY_B1_DISPOSABLE_LOCAL") == "1", "explicit local opt-in")
    conf = read_local_status()
    api = conf["API_URL"].rstrip("/")
    must(api == "http://127.0.0.1:54321", "exact loopback API")
    anon, service = conf["ANON_KEY"], conf["SERVICE_ROLE_KEY"]
    must(sql("SELECT count(*) FROM public.platform_user_roles WHERE role='platform_superadmin' AND status='active';") == "0",
         "fresh disposable owner scope")

    users, tokens = [], []
    checks = 0
    for _ in range(2):
        email = f"identity-b1-{uuid.uuid4()}@test.invalid"
        password = secrets.token_urlsafe(28)
        status, created = http_json(api+"/auth/v1/admin/users", apikey=service, bearer=service,
            method="POST", payload={"email":email,"password":password,"email_confirm":True,
                                   "user_metadata":{"role":"platform_superadmin"}})
        must(status in (200,201) and isinstance(created,dict) and isinstance(created.get("id"),str),
             "create synthetic local principal")
        uid = uuid.UUID(created["id"])
        status, login = http_json(api+"/auth/v1/token?grant_type=password", apikey=anon, bearer=anon,
            method="POST",payload={"email":email,"password":password})
        must(status==200 and isinstance(login,dict) and isinstance(login.get("access_token"),str),
             "signed local token")
        token=login["access_token"]
        status, info=http_json(api+"/auth/v1/user",apikey=anon,bearer=token)
        must(status==200 and isinstance(info,dict) and info.get("id")==str(uid),"JWT actor matches local Auth")
        users.append(uid)
        tokens.append(token)
        checks+=1
    seed_local_tenants(users)
    sql("INSERT INTO public.platform_user_roles(user_id,role,status,reason) VALUES "
        f"('{users[0]}'::uuid,'platform_superadmin','active','Disposable B1 JWT fixture');")
    source=FIXTURE.read_text(encoding="utf-8").rstrip()
    must(source.endswith("\nROLLBACK;"),"fixture must roll back by default")
    # Explicit, fixed loopback connection and fresh owner check above.
    # All negative fixture cases use ROLLBACK TO SAVEPOINT; keep only the
    # final synthetic publication to exercise PostgREST before stack cleanup.
    out=sql(source.removesuffix("ROLLBACK;")+"COMMIT;\n")
    must("COMPANY_IDENTITY_B1_LOCAL_PASS" in out,"actual publisher and SQL role acceptance")
    company_id=sql(f"SELECT company_id FROM private.net_it_auto3_publications WHERE candidate_id='{CANDIDATE}'::uuid;")
    uuid.UUID(company_id)

    def call(token: str, candidate: str = CANDIDATE, key: str = anon):
        return http_json(api+"/rest/v1/rpc/company_identity_b1_resolve",apikey=key,bearer=token,
                         method="POST",payload={"p_candidate_id":candidate})

    status, result=call(tokens[0])
    must(status==200 and isinstance(result,dict) and result.get("status")=="resolved"
         and result.get("canonical_company_id")==company_id
         and result.get("verifies_legal_identity") is False
         and result.get("grants_ownership") is False,"authorized signed JWT resolves exact receipt")
    checks+=1
    status, result=call(tokens[0],str(uuid.uuid4()))
    must(status==200 and isinstance(result,dict) and result.get("status")=="unresolved"
         and "canonical_company_id" not in result,"unknown UUID no target")
    checks+=1
    for token,key,label in [(tokens[1],anon,"different tenant admin and spoofed metadata"),
                            (anon,anon,"anonymous"),("invalid-jwt",anon,"invalid signature"),
                            (service,service,"service role")]:
        status, result=call(token,key=key)
        must(status in (401,403,404) and
             (not isinstance(result,dict) or "canonical_company_id" not in result),
             label+" denied")
        checks+=1
    # Reuse the SAME valid signed token after a database permission revocation.
    sql(f"UPDATE public.platform_user_roles SET status='revoked',revoked_at=now() WHERE user_id='{users[0]}'::uuid AND role='platform_superadmin';")
    status,result=call(tokens[0])
    must(status in (401,403) and (not isinstance(result,dict) or "canonical_company_id" not in result),
         "revoked platform authority denied without JWT refresh")
    checks+=1
    must(sql(f"SELECT count(*) FROM public.network_company_claims WHERE network_company_id='{company_id}'::uuid;")=="0",
         "no real or synthetic owner claim granted by resolver")
    checks+=1
    print(json.dumps({"contract":"company-identity-b1-real-local-jwt-v1","assertions_passed":checks,
                      "signed_jwt":"local_gotrue","actual_publisher_fixture":"passed",
                      "production_touched":False,"hosted_staging_tested":False},sort_keys=True))


if __name__=="__main__":
    main()
