"""Pure validation for the exact GEO3 SITUAS production migration.

Not a runner or authorization. The future registered OPS1 adapter must pin all
SQL blobs, confirm exact PR and CI, use its existing production connection and
ownership checks, and bind these aggregate states to PLAN/APPLY receipts.
Fresh replay is a legitimate schema install, but never a production admission.
"""
from __future__ import annotations

import json
import re

BEFORE_REF = "bde03e759770e8dd9cf2fd226efd153d"
AFTER_REF = "cd6bb60bd6af5cea97327fb22ab245ea"
BEFORE_READERS = "41786aca3992bc75c23811eed4008ad4"
AFTER_READERS = "fdf25a0d411bd240f3d1378f30c6cf93"
STATE_FIXED = dict(target_ok=True, reference_count=7894, current_count=7894,
                   regions=20, reader_count=21, activation_acl=True,
                   historic_batch=1, historic_observations=1,
                   historic_ledger=1, historic_chain=1)
STATE_VARIABLE = {"reference_digest","full_digest","legacy_rows","situas_rows",
                  "reader_digest","archive_table","restore_table",
                  "private_owner_rls_count","batches","staging","historic_stage_digest",
                  "situas_batch"}
POST_FIXED = dict(archive_count=27, archive_for_batch=27,
                  new_stage_count=7894, new_stage_digest=AFTER_REF,
                  archive_created_at_mismatches=0)
PREFLIGHT_CHECKS = dict(current_count=7894,total_count=7894,regions=20,
                        delta_count=27,before_exact=27,wrong_baseline_provenance=0,
                        current_digest=BEFORE_REF,prospective_digest=AFTER_REF,
                        rollback_differences=0,cross_code_key_collisions=0,
                        normalized_mismatches=0,reader_count=21,
                        reader_name_differences=0,reader_digest=BEFORE_READERS,
                        discovery_candidates_old_pair=0,discovery_candidates_new_pair=0)
PREFLIGHT_RELATED = dict(historical_observations=1,historical_ledger_rows=1,
                         linked_active_facility_chains=1,facility_reviews=0,
                         evidence_candidates=0,provisional_evidence=0,
                         active_facility_old_names=0)


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def strict_dict_match(actual, expected):
    return (type(actual) is dict and actual.keys()==expected.keys()
            and all(type(actual[k]) is type(v) and actual[k]==v for k,v in expected.items()))


def digest_ok(value):
    return isinstance(value,str) and re.fullmatch(r"[a-f0-9]{32}", value) is not None


def common(state):
    require(type(state) is dict and state.keys()==(set(STATE_FIXED)|STATE_VARIABLE),
            "GEO3 incomplete production state")
    require(strict_dict_match({k:state[k] for k in STATE_FIXED},STATE_FIXED),
            "GEO3 exact production target, reader or historical chain drift")
    require(digest_ok(state["full_digest"]) and digest_ok(state["historic_stage_digest"]),
            "GEO3 full or historical-staging digest absent")


def validate_before(preflight, state):
    common(state)
    expected=dict(reference_digest=BEFORE_REF,legacy_rows=7894,situas_rows=0,
                  reader_digest=BEFORE_READERS,archive_table=False,restore_table=False,
                  private_owner_rls_count=0,batches=1,staging=7894,situas_batch=0)
    require(strict_dict_match({k:state[k] for k in expected},expected),
            "GEO3 populated production baseline required; empty replay is not admission")
    require(type(preflight) is dict and preflight.get("contract")=="geo3-situas-reference-preview-v1"
            and preflight.get("apply") is False
            and preflight.get("reference_comparison_pass") is True
            and preflight.get("historical_review_required") is True
            and preflight.get("unlinked_or_renamed_scope_present") is False
            and strict_dict_match(preflight.get("checks"),PREFLIGHT_CHECKS)
            and strict_dict_match(preflight.get("related_counts"),PREFLIGHT_RELATED),
            "GEO3 exact read-only preflight not qualified")
    return state


def validate_after(before, current, post, *, restored=False):
    common(current)
    expected=dict(reference_digest=BEFORE_REF if restored else AFTER_REF,
                  legacy_rows=7894 if restored else 0,situas_rows=0 if restored else 7894,
                  reader_digest=AFTER_READERS,archive_table=True,restore_table=True,
                  private_owner_rls_count=2,batches=2,staging=15788,situas_batch=1,
                  historic_stage_digest=before["historic_stage_digest"])
    require(strict_dict_match({k:current[k] for k in expected},expected),
            "GEO3 post-cutover state or historical staging changed")
    expected_post=POST_FIXED|dict(restore_receipts=1 if restored else 0,
                                  valid_restore_receipts=1 if restored else 0)
    require(strict_dict_match(post,expected_post),
            "GEO3 historical image, staging or recovery receipt mismatch")
    require((current["full_digest"]==before["full_digest"]) is restored,
            "GEO3 actual full-reference restore did not match baseline")
    return dict(state=current,post=post)


def rehearsal_sql(state_sql, migration_sql, post_sql, recovery_sql):
    """Compose the pinned inputs in a *noncommitting* rehearsal.

    Inputs must first be verified against exact Git blob IDs and SHA-256 by
    the registered OPS1 adapter. No user/dispatch-supplied SQL is accepted
    by this contract, and this function does not execute anything.
    """
    require(all(isinstance(x,bytes) and x for x in (state_sql,migration_sql,post_sql,recovery_sql)),
            "GEO3 pinned SQL bytes required")
    state,migration,post,recovery=(x.decode("utf-8").strip() for x in
                                   (state_sql,migration_sql,post_sql,recovery_sql))
    require(all(x.endswith(";") for x in (state,migration,post,recovery)),
            "GEO3 incomplete SQL input")
    return ("BEGIN; SET LOCAL lock_timeout='3s';\n"+state+"\n"+migration+"\n"
            +state+"\n"+post+"\n"+recovery+"\n"+state+"\n"+post+"\nROLLBACK;\n")


def validate_rehearsal(before, output, unchanged):
    """Return deterministic installed aggregate expected after protected APPLY."""
    try:
        rows=[json.loads(line) for line in output.splitlines() if line.strip()]
    except (ValueError,TypeError):
        raise RuntimeError("GEO3 invalid rehearsal receipt") from None
    require(len(rows)==5 and rows[0]==before and unchanged==before,
            "GEO3 transaction rollback changed production baseline")
    installed=validate_after(before,rows[1],rows[2])
    validate_after(before,rows[3],rows[4],restored=True)
    return installed
