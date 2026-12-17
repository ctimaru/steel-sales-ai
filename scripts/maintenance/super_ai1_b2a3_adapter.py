"""B.2.A.3: proposed closed OPS1 catalog adapter (no I/O to hosted DB).
Runtime must still authenticate the owner event, exact gates and project/TLS,
serialize through existing maintenance concurrency, and bind PLAN receipt.
Not imported by shared runner and not executable authorization.
"""
import hashlib
from pathlib import Path

import super_ai1_b2a2_release as release

HERE = Path(__file__).resolve().parent
FILENAME = "20261208141703_super_ai1_b2a1_staging_reader_baseline.sql"
VERSION = "20261208141703"
NAME = FILENAME[15:-4]
BATCH = "super-ai1-reader-recovery-1733"
BLOB = "987f001e9707e7a82d84e5263bed34e59424f597"
SHA256 = "5fd301c4cb6559d52aac90bd03819fb53065ddb870d5f8349c50978a0cb21e0b"
PATH = "supabase/staging-only/migrations/" + FILENAME
COUNTS = ("tables_present", "tables_bad", "routines_present", "routines_bad", "base_bad", "helpers_bad")
FLAGS = ("sequence_present", "sequence_ok", "private_usage")


def require(ok, message):
    if not ok:
        raise ValueError(message)


def verify_file(data):
    require(isinstance(data, bytes) and release.blob(data) == BLOB and hashlib.sha256(data).hexdigest() == SHA256, "recovery payload drift")


def catalog_sql():
    return (HERE / "super_ai1_b2a3_catalog.sql").read_text()


def empty_sql():
    return (HERE / "super_ai1_b2a3_empty.sql").read_text()


def validate_catalog(state, installed):
    require(isinstance(state, dict) and set(state) == {"contract", *COUNTS, *FLAGS}
            and state["contract"] == "super-ai1-b2a3-catalog-v1", "unexpected catalog contract")
    require(all(type(state[k]) is int and state[k] >= 0 for k in COUNTS)
            and all(type(state[k]) is bool for k in FLAGS), "invalid catalog fields")
    require(state["base_bad"] == state["helpers_bad"] == 0 and state["private_usage"], "base authorization drift")
    require(state["tables_bad"] == state["routines_bad"] == 0, "catalog metadata drift")
    require((state["tables_present"],state["routines_present"],state["sequence_present"],state["sequence_ok"])
            == ((12,23,True,True) if installed else (0,0,False,False)), "partial or unexpected recovery")


def validate_plan(target, history, pending, state, data):
    verify_file(data)
    release.validate_pending(target, history, FILENAME, pending)
    validate_catalog(state, False)
    return {"phase": "missing", "tables": 0, "routines": 0}


def validate_apply(target, before_history, after_history, before, after, emptiness, data):
    validate_plan(target, before_history, [FILENAME], before, data)
    require(after_history == (before_history | {VERSION: NAME}), "unexpected migration history")
    validate_catalog(after, True)
    require(emptiness == {"contract": "super-ai1-b2a3-empty-v1", "empty": True}
            and type(emptiness["empty"]) is bool, "new private stores not empty")
    return {"phase": "installed", "tables": 12, "routines": 23, "empty": True}
