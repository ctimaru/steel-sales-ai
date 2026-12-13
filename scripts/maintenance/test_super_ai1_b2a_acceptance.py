import base64
import json
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import super_ai1_b2a_acceptance as m


def uid(n):
    return f"00000000-0000-4000-8000-{n:012d}"


def jwt(claims):
    return "e30." + base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=") + ".test"


MANIFEST = {a: {"user_id": uid(i + 1), "organization_id": uid(i + 11)} for i, a in enumerate(m.ACTORS)}
TOKENS = {a: a for a in m.ACTORS}


def config():
    env = {"SUPER_AI1_STAGING_PUBLISHABLE_KEY": "sb_publishable_test_only_1234567890", "SUPER_AI1_STAGING_FIXTURES": json.dumps(MANIFEST)}
    for a in m.ACTORS:
        env[f"SUPER_AI1_STAGING_{a}_TOKEN"] = jwt({"iss": m.ISSUER, "role": "authenticated", "aud": "authenticated", "sub": MANIFEST[a]["user_id"], "exp": 1000})
    return env


class FakeClient:
    def __init__(self):
        self.calls = []
        self.modify = lambda path, token, body, result: result

    def call(self, path, token=None, body=None):
        self.calls.append((path, token, body))
        actor = MANIFEST.get(token)
        org = actor["organization_id"] if actor else None
        grants = {"IT": (True, False), "EU": (True, True), "FREE": (False, False)}
        if path == "/auth/v1/user":
            result = (200, {"id": actor["user_id"], "is_anonymous": False})
        elif path.startswith("/rest/v1/organization_memberships?"):
            result = (200, [{"organization_id": org, "is_default": True, "status": "active"}])
        elif path.startswith("/rest/v1/organizations?"):
            result = (200, [{"id": org, "onboarding_status": "active"}])
        else:
            name = path.split("/")[-1]
            target = body.get("p_organization_id")
            if name == "lr5_account_lifecycle_state":
                result = (200, {"authenticated": True, "access_suspended": False})
            elif name == "lr5_current_legal_acceptance_state":
                result = (200, {"authenticated": True, "accepted": True})
            elif not actor or target != org or (name != "netpro1b_access_state" and token == "FREE") or (token == "IT" and body.get("p_country") == "RO"):
                result = (403, {"code": "42501", "message": "denied"})
            elif name == "netpro1b_access_state":
                it, eu = grants[token]
                result = (200, {"contract": "netpro1b-access-v1", "organization_id": org, "legacy_full_network": False, "modules": [{"module": "producers", "italy": it, "europe": eu}]})
            elif name in ("netproducers2_directory", "netpro1b_scoped_directory"):
                country = body["p_country"]
                result = (200, {"contract": "netproducers2-directory-v1" if country == "IT" else "netpro1b-scoped-directory-v1", "country": country, "module": "producers", "page": 1, "limit": 18, "total": 1, "items": [{"id": uid(101 if country == "IT" else 102), "country_code": country}], "manufacturer_confirmed": False, "exact_combination_confirmed": False})
            else:
                catalog = name == "netproducers1_catalog_index"
                row = {"id": uid(201), "company_id": body["p_company_ids"][0], "rights_status": "link_only", "source_url": "https://example.test/source", "source_status": "official_link_observed", "evidence_status": "first_party_observed", "document_type": "official_pdf", "title": "Fixture", "claim_kind": "technical_standard", "claim_value": "EN 10219", "product_scope": "tubes", "source_title": "Fixture", "observed_at": "2020-01-01T00:00:00Z"}
                result = (200, {"contract": "netproducers1-catalog-index-v1" if catalog else "netproducers1-technical-claims-v1", "total": 1, "items": [row]})
        return self.modify(path, token, body, result)


class AcceptanceTests(unittest.TestCase):
    def test_valid_config(self):
        key, manifest, tokens = m.load_config(config(), 100)
        self.assertEqual(manifest, MANIFEST)
        self.assertEqual(set(tokens), set(m.ACTORS))
        self.assertTrue(key.startswith("sb_publishable_"))

    def test_reject_service_key(self):
        env = config(); env["SUPER_AI1_STAGING_PUBLISHABLE_KEY"] = jwt({"role": "service_role", "ref": m.REF})
        with self.assertRaises(m.Blocked): m.load_config(env, 100)

    def test_reject_wrong_issuer_and_expired_and_anonymous(self):
        for extra in ({"iss": "https://ecrafjdummcdfycznitx.supabase.co/auth/v1"}, {"exp": 110}, {"is_anonymous": True}, {"role": "service_role"}):
            env = config(); env["SUPER_AI1_STAGING_IT_TOKEN"] = jwt({"iss": m.ISSUER, "role": "authenticated", "aud": "authenticated", "sub": MANIFEST["IT"]["user_id"], "exp": 1000} | extra)
            with self.assertRaises(m.Blocked): m.load_config(env, 100)

    def test_duplicate_fixture_rejected(self):
        env = config(); fixture = json.loads(env["SUPER_AI1_STAGING_FIXTURES"]); fixture["FREE"]["organization_id"] = fixture["IT"]["organization_id"]
        env["SUPER_AI1_STAGING_FIXTURES"] = json.dumps(fixture)
        with self.assertRaisesRegex(m.Blocked, "fixtures_not_isolated"): m.load_config(env, 100)

    def test_network_allowlist_blocks_writes_and_wrong_endpoint(self):
        client = m.Client("fake")
        for path, body in [("/rest/v1/organizations?x=1", {}), ("/rest/v1/rpc/netpro1b_module_event", {}), ("/auth/v1/user", {}), ("https://example.test", None)]:
            with self.assertRaisesRegex(m.Blocked, "endpoint_denied"): client.call(path, body=body)

    def test_pass_redacted_receipt(self):
        f = FakeClient(); result = m.accept(f, MANIFEST, TOKENS)
        self.assertEqual(result["status"], "pass"); self.assertEqual(result["negative_checks"], 8)
        self.assertFalse(result["application_acceptance"]); self.assertFalse(result["revocation_tested"])
        self.assertNotIn(uid(101), json.dumps(result))

    def test_denial_requires_permission_error_and_not_empty_success(self):
        for response in [(200, {"items": []}), (403, {"code": "bad_token"}), (500, {})]:
            with self.assertRaises(m.Blocked): m.denied(response, True)

    def test_cross_tenant_permission_leak_fails(self):
        f = FakeClient()
        f.modify = lambda path, token, body, result: (200, {}) if token == "FREE" and body and body.get("p_organization_id") == MANIFEST["IT"]["organization_id"] else result
        with self.assertRaisesRegex(m.Blocked, "denial_not_verified"): m.accept(f, MANIFEST, TOKENS)

    def test_invalid_claim_scope_fails(self):
        f = FakeClient()
        def modify(path, token, body, result):
            if path.endswith("netproducers1_technical_claims") and result[0] == 200: result[1]["items"][0]["company_id"] = uid(999)
            return result
        f.modify = modify
        with self.assertRaisesRegex(m.Blocked, "evidence_scope_invalid"): m.accept(f, MANIFEST, TOKENS)

    def test_empty_positive_evidence_blocks(self):
        f = FakeClient()
        f.modify = lambda path, token, body, result: (200, {"contract":"netproducers1-technical-claims-v1","total":0,"items":[]}) if path.endswith("netproducers1_technical_claims") and result[0] == 200 else result
        with self.assertRaisesRegex(m.Blocked, "fixture_evidence_missing"): m.accept(f, MANIFEST, TOKENS)

    def test_false_exact_claim_blocks(self):
        f = FakeClient()
        def modify(path, token, body, result):
            if path.endswith("netproducers2_directory") and result[0] == 200: result[1]["exact_combination_confirmed"] = True
            return result
        f.modify = modify
        with self.assertRaisesRegex(m.Blocked, "unsupported_combination_claim"): m.accept(f, MANIFEST, TOKENS)

    def test_membership_revoked_during_receipt_blocks(self):
        f = FakeClient(); count = 0
        def modify(path, token, body, result):
            nonlocal count
            if path.startswith("/rest/v1/organization_memberships?") and token == "IT":
                count += 1
                if count > 1: return 200, []
            return result
        f.modify = modify
        with self.assertRaisesRegex(m.Blocked, "fixture_membership_not_isolated"): m.accept(f, MANIFEST, TOKENS)


if __name__ == "__main__":
    unittest.main()
