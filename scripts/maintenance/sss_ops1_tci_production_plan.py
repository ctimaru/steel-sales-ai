"""Offline intake for the exact #1830 production package.

Offline intake and protected read-only PLAN. No migration or APPLY path.
The protected entry checks the exact packaged source and production catalog.
Neither receipt authorizes APPLY.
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


CATALOG = """
SELECT jsonb_build_object(
 'read_only', current_setting('transaction_read_only')='on',
 'identity', current_database()='postgres' and session_user='postgres' and not pg_is_in_recovery(),
 'registry_present', to_regclass('private.netcontact1_verified_company_mailboxes') is not null,
 'actor_column_present', exists(select from pg_attribute where attrelid='public.network_contacts'::regclass
    and attname='privacy_review_actor_type' and not attisdropped),
 'new_objects_absent', to_regprocedure('private.super_ai1_tci_auto_company_contact(uuid,uuid,text)') is null
    and to_regprocedure('private.super_ai1_tci_review_company_contacts(uuid[],boolean)') is null
    and to_regprocedure('private.super_ai1_tci_existing_reviewed_company_contact(uuid,uuid,text)') is null
    and to_regprocedure('private.super_ai1_tci_company_contact_current(uuid,uuid,text)') is null
    and to_regprocedure('private.super_ai1_tci_preview_payload(uuid,uuid[],jsonb)') is null
    and to_regprocedure('private.super_ai1_tci_commercial_preview(uuid,uuid[])') is null
    and to_regprocedure('private.super_ai1_tci_commercial_preview_impl(text,uuid,uuid[])') is null
    and to_regprocedure('public.super_ai1_tci_commercial_preview(text,uuid,uuid[])') is null,
 'ledger_clear', not exists(select from supabase_migrations.schema_migrations
    where version in ('20261217150358','20261213103236','20261213120804','20261213135605','20261213145946')
       or name like 'super_ai1_tci_%'),
 'baseline_matches', not exists(
    select from (values
        ('private.distinta2_supplier_picker_impl(uuid)', '8bac3047f2bede139e6dca2f8afee3b3'),
        ('private.rfqh2_supplier_candidates_impl(uuid,text,integer)', '435a0782bc521f2eb6d034823d718c71'),
        ('private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)', 'bde8ea6266d03cd4dae86279924731a9'),
        ('private.lr4_review_contact_privacy_impl(uuid,text,text,timestamptz,text,boolean)', '55eb55caba9dec4e1637b05ec0870075'),
        ('private.netcontact1_verify_company_mailbox(uuid,text,text)', 'faf0bf19600bb7f1ce48406232cc98f4'),
        ('private.netcontact1_domain_matches(text,text)', '9f604313b765eddafb754830d06d116a'),
        ('private.netcontact1_stage_verified_company_mailbox(uuid,text)', 'b97482b11a15efe4cbcb8fbd040a6cb6'),
        ('private.netcontact1_auto_review_verified_company_mailboxes(integer,text,boolean)', '08a2b43b31375178194afe3aeaf8eded')
    ) expected(signature, hash)
    left join pg_proc p on p.oid=to_regprocedure(expected.signature)
    where md5(p.prosrc) is distinct from expected.hash
 ));
"""
CHECKS = frozenset(("read_only", "identity", "registry_present", "actor_column_present",
                    "new_objects_absent", "ledger_clear", "baseline_matches"))


def catalog_ok(data):
    return set(data) == CHECKS and all(v is True for v in data.values())


def preflight():
    import os
    import sss_ops1_runner as ops
    import sss_ops1_production_readiness as readiness

    e = os.environ
    expected = dict(GITHUB_EVENT_NAME="workflow_dispatch", GITHUB_REF="refs/heads/main",
                    GITHUB_REF_PROTECTED="true", GITHUB_REPOSITORY=ops.REPO,
                    GITHUB_ACTOR=ops.OWNER, GITHUB_ACTOR_ID=str(ops.OWNER_ID),
                    GITHUB_TRIGGERING_ACTOR=ops.OWNER, GITHUB_RUN_ATTEMPT="1")
    require(all(e.get(k) == v for k,v in expected.items()), "Protected owner dispatch required")
    root = f"repos/{ops.REPO}"
    main_sha = ops.api(root + "/git/ref/heads/main")["object"]["sha"]
    require(e.get("GITHUB_SHA") == main_sha == e.get("GITHUB_WORKFLOW_SHA"), "Protected main drift")
    pr = ops.api(root + "/pulls/1830")
    merged = pr.get("merge_commit_sha")
    require(pr.get("merged") is True and pr.get("base", {}).get("ref") == "main" and merged,
            "Source PR must be integrated")
    for sha in (BASE, HEAD, merged):
        c = ops.api(root + f"/compare/{sha}...{main_sha}")
        require(c.get("merge_base_commit", {}).get("sha") == sha and c.get("behind_by") == 0,
                "Qualification ancestry not present in current main")
    a = ops.api(root + f"/actions/artifacts/{ARTIFACT}")
    require(a.get("id") == ARTIFACT and a.get("name") == "tci-production-review"
            and a.get("digest") == "sha256:" + ZIP_SHA256 and a.get("expired") is False
            and a.get("workflow_run", {}).get("id") == RUN
            and a.get("workflow_run", {}).get("head_sha") == HEAD, "Unexpected artifact metadata")
    readiness.validate_environment(ops.api(readiness.ENV_PATH),
                          ops.api(readiness.ENV_PATH + "/deployment-branch-policies?per_page=100"))
    return main_sha


def hosted_plan(archive_path):
    import os
    import tempfile
    from datetime import datetime, timezone
    import sss_ops1_runner as ops

    main_sha = preflight()
    with archive_path.open("rb") as stream:
        receipt = verify(stream.read(17634), BASE)
    with tempfile.TemporaryDirectory(prefix="ops1-tci-plan-") as tmp:
        ca = ops.configured_ca(Path(tmp), os.environ.get("OPS1_DB_CA_PEM"))
        _, e = ops.connection("production", os.environ.get("OPS1_DB_URL"), ca)
        e["PGOPTIONS"] += " -c default_transaction_read_only=on"
        catalog = ops.read_json(e, CATALOG, label="TCI production read-only PLAN")
        require(catalog_ok(catalog), "Unexpected production catalog, ledger or read-only identity")
    require(preflight() == main_sha, "Protected main changed during PLAN")
    receipt.update(mode="plan_read_only", tooling_sha=main_sha, catalog=catalog, ops1_plan_registered=True,
                   run_id=int(os.environ["GITHUB_RUN_ID"]), ops1_registered=False,
                   requires_protected_plan=False, apply_allowed=False,
                   created_at=datetime.now(timezone.utc).isoformat())
    dest = Path(os.environ["RUNNER_TEMP"]) / "ops1-tci-production-plan"
    dest.mkdir(mode=0o700)
    (dest / "receipt.json").write_text(json.dumps(receipt, sort_keys=True) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--production-main", required=True)
    args = parser.parse_args()
    with args.archive.open("rb") as stream:
        archive = stream.read(17634)
    print(json.dumps(verify(archive, args.production_main), indent=2, sort_keys=True))


if __name__ == "__main__":
    import sys
    if len(sys.argv) > 1 and sys.argv[1] in ("--protected-preflight", "--protected-plan"):
        try:
            if sys.argv[1:] == ["--protected-preflight"]:
                preflight()
            elif len(sys.argv) == 3 and sys.argv[1] == "--protected-plan":
                hosted_plan(Path(sys.argv[2]))
            else:
                raise ValueError("Invalid invocation")
        except Exception:
            # No exception must reveal connection details, SQL or row data.
            sys.exit("Protected TCI PLAN stopped: verify owner, exact source, environment and read-only catalog.")
    else:
        main()
