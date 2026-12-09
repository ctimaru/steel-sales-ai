"""D1.B.1 offline inventory checker; never connects, provisions or authorizes APPLY.

Input is redacted metadata captured by an operator from authenticated provider
APIs. A matching inventory is not proof of isolation, freshness or authority.
Keep the accepted application head and existing OPS1 target registry untouched.
"""
from __future__ import annotations

import json
import sys

REPO = "ctimaru/steel-sales-ai"
HEAD = "4fd8dc3d8de1434bd45aadecc535cb972a1eac29"
PR = 1750
PROJECT = "prj_APnQ9rFMsFsU506v2YJ4EqXV3PVC"
EXCLUDED_REFS = frozenset(("ecrafjdummcdfycznitx", "lwrrrphakpbjhbzljqhn", "nhioknfognhlqdosvimc"))
# Deliberately empty until separate cost approval and target-specific review.
ISOLATED_REF = None
RUNS = {358887567: 48325633904, 445871101: 48325633918,
        446932831: 48325634280, 445666549: 48325634035,
        438545245: 48325634243, 445624632: 48325633925,
        445737390: 48325633901, 446537251: 48325633914,
        388781003: 48325633906, 445611658: 48325634129,
        445594995: 48325633909, 445776970: 48325633883,
        379598113: 48325634178, 396102467: 48325634121,
        379501427: 48325634014}
SOURCES = {
    ".github/workflows/super-ai1-disposable-entitlement-evidence.yml": "83beaa17d8ba541ea1990798db5e3a8793e1bd16",
    "supabase/ci/p0_pre_worker_baseline.sql": "8428bb1e68edeea58892bbf24d604c9934b2f0bd",
    "supabase/ci/p0_staging_baseline.sql": "68521a59a40a293d42650274816c526183fd78c0",
    "supabase/config.toml": "2b5c89ab7bc629752dbabf3442d2ca834f305194",
    "supabase/tests/demotest2_3_chrome_seed.sql": "77e78503ec5b701de01b1acc8cbe53aa4badff62",
    "apps/web/tests/demotest23-seed-auth.mjs": "5abd668a17a9c79a8e0fce181b053bdfcd0b6fd2",
    "apps/web/tests/fixtures/super-ai1-disposable-evidence.json": "490bd38f9f12a756df55cff02d59bdff049d8e31",
    "apps/web/tests/super-ai1-entitlement-evidence-local.mjs": "b3dc1a284c88435522fac43b88dbef0ef73e7eac",
    "apps/web/tests/super-ai1-entitlement-chrome-local.mjs": "458cc96b140fd5e670103e49e4aa6152492f60f1",
    "apps/web/lib/super-ai1-industrial-chat-pilot.ts": "231195319095cc8cfbf8a7ef44bc7ae45074ed5b",
    "scripts/maintenance/super_ai1_hosted_identity.py": "0f4f14d108709a80a28942ec0b3b4aab4e443457",
    "scripts/maintenance/sss_ops1_runner.py": "a0f01c92274693db605988c39ab35ae47d469542",
}


def assess(data):
    """Return fixed, redacted diagnostic categories only. No credential input."""
    problems = []
    if not isinstance(data, dict):
        data = {}
    if (data.get("contract") != "super-ai1-d1b-inventory-v1"
            or data.get("repository") != REPO or data.get("pr") != PR
            or data.get("head") != HEAD or type(data.get("behind_main")) is not int
            or data.get("behind_main") != 0
            or data.get("draft") is not True):
        problems.append("candidate_mismatch")
    runs = data.get("runs")
    ci_ok = (isinstance(runs, list) and len(runs) == len(RUNS)
             and all(isinstance(r, dict) and type(r.get("workflow_id")) is int
                     and r["workflow_id"] in RUNS and type(r.get("id")) is int
                     and RUNS[r["workflow_id"]] == r["id"]
                     and r.get("status") == "completed" and r.get("conclusion") == "success"
                     for r in runs)
             and len({r["workflow_id"] for r in runs}) == len(RUNS))
    if not ci_ok:
        problems.append("exact_ci_missing_or_changed")
    if data.get("source_blobs") != SOURCES:
        problems.append("source_manifest_mismatch")
    if data.get("visual") != {"id": 16296012739, "head": HEAD,
                               "digest": "sha256:dc5a3ba7c003741cf87e9e699ae0284f91a69ea4446d1b783371b002ead6d412"}:
        problems.append("visual_artifact_mismatch")
    ref = data.get("target_ref")
    if not isinstance(ref, str) or not ref:
        problems.append("isolated_target_missing")
    elif ref in EXCLUDED_REFS:
        problems.append("protected_or_unrelated_target")
    elif ref != ISOLATED_REF:
        problems.append("target_not_registered")
    preview = data.get("preview")
    if (not isinstance(preview, dict) or preview.get("project") != PROJECT
            or preview.get("head") != HEAD or preview.get("state") != "READY"
            or preview.get("target") != "preview" or preview.get("protected") is not True):
        problems.append("exact_protected_preview_missing")
    # Even matching metadata cannot authorize a remote operation. A later
    # protected-main adapter must independently verify provider identity,
    # approved cost/expiry, schema/ACL/cron and a fresh owner PLAN receipt.
    return {"contract": "super-ai1-d1b-preflight-v1", "candidate": HEAD,
            "status": "blocked" if problems else "inventory_matches_only",
            "blockers": problems, "execution_authorized": False,
            "protected_owner_preflight_required": True}


def main():
    try:
        result = assess(json.load(sys.stdin))
    except (ValueError, TypeError, RecursionError):
        result = assess({})
    print(json.dumps(result, sort_keys=True))
    return 2 if result["status"] == "blocked" else 0


if __name__ == "__main__":
    raise SystemExit(main())
