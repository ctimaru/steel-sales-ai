"""Offline intake for the exact #1830 production package.

This module has no database connection, dispatch, migration or APPLY path.
The protected OPS1 runtime must independently check the live catalog and
authorize its own PLAN. This review receipt is never an OPS1 permit.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import zipfile

BATCH = "super-ai1-tci-1830-production"
ARTIFACT = 17130064529
RUN = 50082874359
HEAD = "56fd7e6cb54874303273021e4b132d85636d99e1"
BASE = "22db00963c58629007a9bf3a99f86acfde1338e1"
VERSION = "20261217150358"
NAME = VERSION + "_super_ai1_tci_production_review.sql"
ZIP_SHA256 = "931607d296db89ef64b59b6833b193a9ba67878039e9db702506cf0dbff678d3"
SQL_SHA256 = "bd5a5ccb4c05dde6661285a6f3f971e58c227a1139c72e52f099b0da15fc7705"
INPUTS = [
    ("supabase/staging-only/migrations/20261213120804_super_ai1_tci_e1_trusted_contact.sql",
     "0e3e89e11096a7f6107bdfc8370f04d05294a64da49eaf522480a60e53e2f154"),
    ("supabase/staging-only/migrations/20261213135605_super_ai1_tci_e2_scoped_review.sql",
     "6634b18da98a37a5c7c20d0902ee214b57fa7ef5b2cacb7b4ee2bd0d54622809"),
    ("docs/operations/super-ai1-trusted-contact/existing-reviewed-contact-candidate.sql",
     "4c79e9f02c1dd7ae99d8521e1c0be82087f71a050457805e21c0953596226d37"),
    ("supabase/staging-only/migrations/20261213145946_super_ai1_tci_commercial_preview.sql",
     "70d259697f433829a242423a6b16065b53e8de21aea54fee9f4d6b15839fa849"),
]


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def verify(archive, main):
    require(main == BASE, "Production main must match the qualified base")
    require(len(archive) == 17633 and sha256(archive) == ZIP_SHA256, "Unexpected artifact")
    with zipfile.ZipFile(io.BytesIO(archive)) as package:
        require(sorted(package.namelist()) == sorted(["manifest.json", NAME]), "Unexpected ZIP entries")
        require(package.testzip() is None, "Damaged ZIP")
        manifest = json.loads(package.read("manifest.json"))
        sql = package.read(NAME)
    for key, value in {
        "contract": "tci-production-review-v1",
        "target": "production",
        "status": "review_only_not_registered_not_applied",
        "source_pr": 1830,
        "source_run": RUN,
        "run_attempt": 1,
        "source_sha": HEAD,
        "base_sha": BASE,
        "version": VERSION,
        "filename": NAME,
        "bytes": 91758,
        "sha256": SQL_SHA256,
        "ordered_inputs": [dict(path=p, sha256=h) for p, h in INPUTS],
        "bootstrap_excluded": True,
        "local_auth_acceptance": True,
        "live_acceptance": False,
        "ops1_registered": False,
        "admission_authorized": False,
        "automatic_delivery_authorized": False,
    }.items():
        actual = manifest.get(key)
        require(type(actual) is type(value) and actual == value, f"Unexpected manifest: {key}")
    require(len(sql) == 91758 and sha256(sql) == SQL_SHA256, "Unexpected SQL")
    return dict(batch=BATCH, target="production", mode="review_only", artifact_id=ARTIFACT,
                source_pr=1830, source_run=RUN, source_head=HEAD, production_base=main,
                version=VERSION, archive_sha256=ZIP_SHA256, sql_sha256=SQL_SHA256,
                requires_protected_plan=True, apply_allowed=False, ops1_registered=False)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--production-main", required=True)
    args = parser.parse_args()
    with args.archive.open("rb") as stream:
        archive = stream.read(17634)
    print(json.dumps(verify(archive, args.production_main), indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
