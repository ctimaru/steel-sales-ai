#!/usr/bin/env python3
"""Staging-only RPC acceptance; no DB writes, account creation or token minting.
Run only with existing owner-approved synthetic fixture sessions. Never publish
credentials or raw responses. A passing receipt is not application/UI acceptance.
"""
from __future__ import annotations

import base64
import json
import os
import re
import sys
import time
from datetime import datetime, timezone
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

REF = "lwrrrphakpbjhbzljqhn"
ORIGIN = f"https://{REF}.supabase.co"
ISSUER = ORIGIN + "/auth/v1"
UUID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", re.I)
ACTORS = ("IT", "EU", "FREE")
RPCS = frozenset(("lr5_account_lifecycle_state", "lr5_current_legal_acceptance_state",
    "netpro1b_access_state", "netpro1b_scoped_directory", "netproducers2_directory",
    "netproducers1_technical_claims", "net_eu_tubifici1_d5d_technical_claims", "netproducers1_catalog_index"))
MAX_BODY = 2_000_000


class Blocked(Exception):
    pass


def require(condition, code):
    if not condition:
        raise Blocked(code)


def jwt_payload(token):
    try:
        parts = token.split(".")
        require(len(parts) == 3 and all(parts), "credential_format")
        encoded = parts[1] + "=" * (-len(parts[1]) % 4)
        claims = json.loads(base64.urlsafe_b64decode(encoded))
        require(isinstance(claims, dict), "credential_format")
        return claims
    except Exception:
        raise Blocked("credential_format") from None


def load_config(env, now=None):
    now = time.time() if now is None else now
    key = env.get("SUPER_AI1_STAGING_PUBLISHABLE_KEY", "")
    require(isinstance(key, str) and 20 <= len(key) <= 8192, "publishable_key_missing")
    if not re.fullmatch(r"sb_publishable_[A-Za-z0-9_-]+", key):
        claims = jwt_payload(key)
        require(claims.get("role") == "anon" and claims.get("ref") == REF, "publishable_key_denied")
    try:
        manifest = json.loads(env.get("SUPER_AI1_STAGING_FIXTURES", ""))
    except Exception:
        raise Blocked("fixture_manifest_missing") from None
    require(isinstance(manifest, dict) and set(manifest) == set(ACTORS), "fixture_manifest_invalid")
    tokens = {}
    for actor in ACTORS:
        item = manifest[actor]
        require(isinstance(item, dict) and set(item) == {"user_id", "organization_id"}
                and all(isinstance(v, str) and UUID.fullmatch(v) for v in item.values()), "fixture_manifest_invalid")
        token = env.get(f"SUPER_AI1_STAGING_{actor}_TOKEN", "")
        require(isinstance(token, str) and 20 <= len(token) <= 16384, "session_missing")
        claims = jwt_payload(token)
        require(claims.get("iss") == ISSUER and claims.get("role") == "authenticated"
                and claims.get("aud") == "authenticated" and claims.get("sub") == item["user_id"]
                and claims.get("is_anonymous") is not True and type(claims.get("exp")) is int
                and claims["exp"] > now + 60, "session_denied")
        tokens[actor] = token
    require(all(len({manifest[a][field] for a in ACTORS}) == len(ACTORS)
                for field in ("user_id", "organization_id")), "fixtures_not_isolated")
    return key, manifest, tokens


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class Client:
    def __init__(self, key):
        self.key = key
        self.opener = build_opener(NoRedirect())

    def call(self, path, token=None, body=None):
        # Only known read endpoints on the fixed staging project.
        valid = body is None and (path == "/auth/v1/user" or path.startswith(("/rest/v1/organization_memberships?", "/rest/v1/organizations?")))
        if path.startswith("/rest/v1/rpc/"):
            valid = path.removeprefix("/rest/v1/rpc/") in RPCS and isinstance(body, dict)
        require(valid, "endpoint_denied")
        headers = {"apikey": self.key, "Accept": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        payload = None if body is None else json.dumps(body).encode()
        if payload is not None:
            headers["Content-Type"] = "application/json"
        req = Request(ORIGIN + path, headers=headers, data=payload, method="GET" if payload is None else "POST")
        try:
            with self.opener.open(req, timeout=20) as response:
                status, raw = response.status, response.read(MAX_BODY + 1)
        except HTTPError as exc:
            status, raw = exc.code, exc.read(MAX_BODY + 1)
        except Exception:
            raise Blocked("transport_unavailable") from None
        require(len(raw) <= MAX_BODY, "response_limit")
        try:
            return status, json.loads(raw)
        except Exception:
            raise Blocked("response_invalid") from None


def ok(response):
    status, data = response
    require(status == 200 and isinstance(data, (dict, list)), "read_failed")
    return data


def rpc(client, name, token, body):
    require(name in RPCS, "endpoint_denied")
    return client.call("/rest/v1/rpc/" + name, token, body)


def denied(response, authenticated):
    status, body = response
    require(status in (401, 403) and isinstance(body, dict)
            and (not authenticated or body.get("code") == "42501"), "denial_not_verified")


def context(client, token, fixture):
    user = ok(client.call("/auth/v1/user", token))
    require(isinstance(user, dict) and user.get("id") == fixture["user_id"]
            and user.get("is_anonymous") is not True, "auth_identity_mismatch")
    life = ok(rpc(client, "lr5_account_lifecycle_state", token, {}))
    legal = ok(rpc(client, "lr5_current_legal_acceptance_state", token, {}))
    require(isinstance(life, dict) and life.get("authenticated") is True and life.get("access_suspended") is False
            and isinstance(legal, dict) and legal.get("authenticated") is True and legal.get("accepted") is True, "fixture_ineligible")
    params = urlencode(dict(select="organization_id,is_default,status", user_id="eq." + fixture["user_id"], status="eq.active"))
    rows = ok(client.call("/rest/v1/organization_memberships?" + params, token))
    require(isinstance(rows, list) and all(isinstance(x, dict) and x.get("status") == "active" for x in rows), "membership_invalid")
    # Deliberately stronger than normal app selection: fixture users must have one membership only.
    require(len(rows) == 1 and rows[0].get("organization_id") == fixture["organization_id"], "fixture_membership_not_isolated")
    org = fixture["organization_id"]
    rows = ok(client.call("/rest/v1/organizations?" + urlencode(dict(select="id,onboarding_status", id="eq." + org)), token))
    require(isinstance(rows, list) and len(rows) == 1 and isinstance(rows[0], dict) and rows[0].get("id") == org
            and isinstance(rows[0].get("onboarding_status"), str) and rows[0]["onboarding_status"] != "suspended", "fixture_organization_invalid")
    return org


def access(client, token, org, expected):
    data = ok(rpc(client, "netpro1b_access_state", token, {"p_organization_id": org}))
    require(isinstance(data, dict) and data.get("contract") == "netpro1b-access-v1" and data.get("organization_id") == org
            and data.get("legacy_full_network") is False and isinstance(data.get("modules"), list), "access_contract_invalid")
    rows = [r for r in data["modules"] if isinstance(r, dict) and r.get("module") == "producers"]
    require(len(rows) == 1 and rows[0].get("italy") is expected[0] and rows[0].get("europe") is expected[1], "fixture_entitlement_mismatch")


def directory_args(org, country):
    return dict(p_organization_id=org, p_module="producers", p_country=country, p_query=None, p_page=1, p_limit=18)


def italy_args(org):
    return dict(p_organization_id=org, p_country="IT", p_query=None, p_products=None,
                p_standards=["EN 10219"], p_grades=["S355J2H"], p_region=None,
                p_documented_only=True, p_include_mentions=False, p_sort="documented", p_page=1, p_limit=18)


def page(data, country):
    contract = "netproducers2-directory-v1" if country == "IT" else "netpro1b-scoped-directory-v1"
    require(isinstance(data, dict) and data.get("contract") == contract and data.get("country") == country
            and data.get("page") == 1 and data.get("limit") == 18 and type(data.get("total")) is int
            and data["total"] >= 0 and isinstance(data.get("items"), list)
            and len(data["items"]) == min(18, data["total"]), "directory_contract_invalid")
    if country == "IT":
        require(data.get("manufacturer_confirmed") is False and data.get("exact_combination_confirmed") is False, "unsupported_combination_claim")
    else:
        require(data.get("module") == "producers", "directory_module_invalid")
    ids = set()
    for item in data["items"]:
        require(isinstance(item, dict) and item.get("country_code") == country and isinstance(item.get("id"), str)
                and UUID.fullmatch(item["id"]) and item["id"] not in ids, "directory_scope_invalid")
        ids.add(item["id"])
    require(ids, "fixture_data_missing")
    return sorted(ids)


def evidence(data, ids, catalog=False):
    contract = "netproducers1-catalog-index-v1" if catalog else "netproducers1-technical-claims-v1"
    cap = 60 if catalog else 160
    require(isinstance(data, dict) and data.get("contract") == contract and isinstance(data.get("items"), list)
            and type(data.get("total")) is int and data["total"] == len(data["items"]) <= cap, "evidence_contract_invalid")
    require(data["items"], "fixture_evidence_missing")
    seen = set()
    for item in data["items"]:
        require(isinstance(item, dict) and item.get("company_id") in ids and item.get("rights_status") == "link_only"
                and isinstance(item.get("id"), str) and UUID.fullmatch(item["id"]) and item["id"] not in seen, "evidence_scope_invalid")
        seen.add(item["id"])
        require(item.get("source_status" if catalog else "evidence_status") == ("official_link_observed" if catalog else "first_party_observed"), "evidence_provenance_invalid")
        if not catalog:
            require(item.get("claim_kind") in ("manufacturing_process", "technical_standard", "steel_grade", "section_shape", "dimension_range")
                    and all(isinstance(item.get(k), str) and item[k].strip() for k in ("product_scope", "claim_value", "source_title")), "claim_fields_invalid")
            try:
                observed = datetime.fromisoformat(item["observed_at"].replace("Z", "+00:00"))
                require(observed.tzinfo is not None and observed <= datetime.now(timezone.utc), "observation_date_invalid")
            except Exception:
                raise Blocked("observation_date_invalid") from None
        else:
            require(item.get("document_type") in ("official_pdf", "official_catalog_page") and isinstance(item.get("title"), str) and item["title"].strip(), "catalog_fields_invalid")
        try:
            u = urlsplit(item["source_url"])
            require(u.scheme == "https" and u.hostname and not u.username and not u.password, "evidence_url_invalid")
        except Exception:
            raise Blocked("evidence_url_invalid") from None
    return len(data["items"])


def accept(client, manifest, tokens):
    orgs = {a: context(client, tokens[a], manifest[a]) for a in ACTORS}
    for actor, expected in (("IT", (True, False)), ("EU", (True, True)), ("FREE", (False, False))):
        access(client, tokens[actor], orgs[actor], expected)
    it = page(ok(rpc(client, "netproducers2_directory", tokens["IT"], italy_args(orgs["IT"]))), "IT")
    ro = page(ok(rpc(client, "netpro1b_scoped_directory", tokens["EU"], directory_args(orgs["EU"], "RO"))), "RO")
    it_args = dict(p_organization_id=orgs["IT"], p_company_ids=it)
    ro_args = dict(p_organization_id=orgs["EU"], p_country="RO", p_company_ids=ro)
    counts = dict(it_candidates=len(it), ro_candidates=len(ro),
        it_claims=evidence(ok(rpc(client,"netproducers1_technical_claims",tokens["IT"],it_args)),it),
        it_catalogs=evidence(ok(rpc(client,"netproducers1_catalog_index",tokens["IT"],it_args)),it,True),
        ro_claims=evidence(ok(rpc(client,"net_eu_tubifici1_d5d_technical_claims",tokens["EU"],ro_args)),ro))
    # Actual denials, not an empty success. Use only the three reserved fixture tenants.
    negative = [("netpro1b_scoped_directory",tokens["IT"],directory_args(orgs["IT"],"RO")),
        ("net_eu_tubifici1_d5d_technical_claims",tokens["IT"],dict(p_organization_id=orgs["IT"],p_country="RO",p_company_ids=ro)),
        ("netpro1b_scoped_directory",tokens["FREE"],directory_args(orgs["FREE"],"IT")),
        ("netproducers1_technical_claims",tokens["FREE"],dict(p_organization_id=orgs["FREE"],p_company_ids=it)),
        ("netpro1b_access_state",tokens["FREE"],dict(p_organization_id=orgs["IT"])),
        ("netproducers2_directory",tokens["FREE"],italy_args(orgs["IT"])),
        ("netproducers1_catalog_index",tokens["FREE"],it_args),
        ("netpro1b_scoped_directory",None,directory_args(orgs["IT"],"IT"))]
    for name, token, args in negative:
        denied(rpc(client, name, token, args), token is not None)
    # Re-check all three sessions and grants before releasing the redacted receipt.
    for actor, expected in (("IT", (True, False)), ("EU", (True, True)), ("FREE", (False, False))):
        require(context(client,tokens[actor],manifest[actor]) == orgs[actor], "scope_changed")
        access(client,tokens[actor],orgs[actor],expected)
    return {"contract":"super-ai1-b2a-rpc-acceptance-v1", "status":"pass", "target":"staging",
            "counts":counts, "negative_checks":len(negative), "real_session_readback":True,
            "application_acceptance":False, "revocation_tested":False, "joint_combination_confirmed":False}


def main():
    try:
        require(sys.argv[1:] == ["--run-staging"], "explicit_run_required")
        key, manifest, tokens = load_config(os.environ)
        result = accept(Client(key), manifest, tokens)
        print(json.dumps(result, sort_keys=True))
        return 0
    except Blocked as exc:
        print(json.dumps({"contract":"super-ai1-b2a-rpc-acceptance-v1", "status":"blocked", "reason":str(exc)}))
        return 1
    except Exception:
        print(json.dumps({"contract":"super-ai1-b2a-rpc-acceptance-v1", "status":"blocked", "reason":"unexpected_response"}))
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
