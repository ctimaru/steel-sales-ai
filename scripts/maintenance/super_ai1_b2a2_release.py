#!/usr/bin/env python3
"""Offline staging-only migration packaging. Not OPS1 registration or APPLY."""
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "supabase/review/super_ai1_b2a1_read_baseline.sql"
MANIFEST = ROOT / "scripts/maintenance/super_ai1_b2a1_manifest.json"
SOURCE_BLOB = "7ab06e63476bce187d783c2fb5e7d9c063fda01d"
MANIFEST_BLOB = "c150508aa6023fd020b2f4b95f16e51195071d8f"
NAME = "super_ai1_b2a1_staging_reader_baseline"
CLI_VERSION = "2.118.0"
REHEARSAL_GUARD = "  IF current_database() <> 'super_ai1_rehearsal' OR current_setting('super_ai1.rehearsal',true) IS DISTINCT FROM '1' THEN RAISE EXCEPTION 'disposable rehearsal required'; END IF;"
ANCHORS = {
    "20261205133136": "company_identity_b6b1_staging_baseline",
    "20261205160618": "net_it_autofeed5_staging_baseline",
    "20261205114850": "net_it_autofeed5_phase1",
}
# Known overlapping Git and historical production versions. Not an install list.
LEGACY = (
    ("20261113104500", "20261113132436", "net_pro_catalog1b_scoped_access_coverage", "8d68f63e110d5ac6634f9cad4df4b30de83cdd02"),
    ("20261116112000", "20261116101319", "net_pro_producers1_catalog_links", "39dd93e7bb3dfaf9b789306809f5029d2bcbb833"),
    ("20261116123000", "20261116112156", "net_pro_producers1_firstparty_technical_claims", "df29d0f3b1d1f62812d47b9c205d075ef6a36056"),
    ("20261116145000", "20261116123551", "net_pro_producers1_auto1_source_queue", "cf44587243caeed7207e3f4004b67859b1943c6f"),
    ("20261116174500", "20261116143221", "net_pro_producers1_auto1a3_pages_queue", "e02d86eec9bb62d13274d2aa095d838e009bb3d6"),
    ("20261118190000", "20261118125631", "net_producers_structured_autopublish_owner_moderation", "8ee67711081534ea370e0bb1ea4719d14ef6b9cd"),
    ("20261118193000", "20261118133147", "net_producers_c3_pdf_real_size_rows", "924a94ed49d0b2a9e7e7813ba5c26fe484ddb776"),
    ("20261119013000", "20261118141751", "net_eu_tubifici1_c1_factory_proofs_and_guarded_release", "a892aa59f439a0f04af843c1c8583d6077abbc0c"),
    ("20261119030000", "20261118153435", "net_eu_tubifici1_c2_factory_evidence_pro", "c0443a982297a20c0671b6b2fac1ff228f6f173b"),
    ("20261119093000", "20261119084145", "net_eu_tubifici1_d5_automatic_source_operators", "2b315f9ad738c00a35b9e8dad9ab79b8dc9cd872"),
    ("20261119115904", "20261119115904", "net_eu_tubifici1_d5d_technical_pro_claims", "17e1b7ffce71e9b48c2ff0aa47ba6200e758e55c"),
    ("20261123180000", "20261123164126", "net_producers_filters1_directory", "ec2deeace7578ac286afe98a82d4c18f01c8b095"),
    ("20261123190000", "20261123171014", "net_producers_filters2_step1_removals_pdf_rows", "0792fa724e0531db81e132c3cd508f0b68224352"),
)
FORBIDDEN = frozenset(v for r in LEGACY for v in r[:2])
FILENAME = re.compile(r"(\d{14})_" + NAME + r"\.sql")


def need(ok, message):
    if not ok:
        raise ValueError(message)


def blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()


def validate_history(history):
    need(isinstance(history, dict), "history required")
    need(all(history.get(v) == n for v, n in ANCHORS.items()), "staging anchors missing or drifted")
    need(not FORBIDDEN.intersection(history), "historical writer overlap; reconcile")


def validate_pending(target, history, filename, pending):
    """Proposed hook only; actual OPS1 target/TLS and receipt still required."""
    need(target == "staging", "staging only")
    m = FILENAME.fullmatch(filename)
    need(m is not None, "invalid CLI filename")
    validate_history(history)
    need(m[1] not in history, "migration version already occupied")
    need(list(pending) == [filename], "only exact recovery may be pending")


def legacy_evidence(root=ROOT):
    collisions = []
    for git_version, _, suffix, expected_blob in LEGACY:
        path = root / "supabase/migrations" / (git_version + "_" + suffix + ".sql")
        data = path.read_bytes()
        need(blob(data) == expected_blob, "historical source drift")
        if re.search(r"(?im)^\s*create\s+table\s+private\.(?:network_producer_structured_facts|network_producer_pdf_size_rows)\s*\(", data.decode()):
            collisions.append(path.name)
    need(len(collisions) == 2, "expected legacy table collisions changed")
    return collisions


def payload(source, manifest):
    need(blob(source) == SOURCE_BLOB and blob(manifest) == MANIFEST_BLOB, "rehearsed source drift")
    m = json.loads(manifest)
    need(m.get("scope") == "disposable_rehearsal_only"
         and len(m["tables"]) == 12 and len(m["routines"]) == 23
         and len(m["base_columns"]) == 50, "review manifest drift")
    original = source.decode("utf-8")
    need(original.count(REHEARSAL_GUARD) == 1, "unexpected source guard")
    need("undefined" not in original, "invalid source")
    # New staging candidate; original disposable file remains unchanged.
    # Anchors corroborate state, not target authentication. OPS1 must bind
    # actual project ref and TLS before any execution.
    expected = ",".join("('%s','%s')" % item for item in sorted(ANCHORS.items()))
    forbidden = ",".join("'%s'" % x for x in sorted(FORBIDDEN))
    guard = f"""  IF current_database() <> 'postgres' OR session_user <> 'postgres'
     OR current_user <> 'postgres' OR pg_is_in_recovery()
     OR to_regclass('supabase_migrations.schema_migrations') IS NULL
  THEN RAISE EXCEPTION 'staging recovery target precondition failed'; END IF;
  IF EXISTS (SELECT 1 FROM (VALUES {expected}) a(version,name)
     LEFT JOIN supabase_migrations.schema_migrations h ON h.version=a.version
     WHERE h.name IS DISTINCT FROM a.name)
  THEN RAISE EXCEPTION 'staging recovery anchors missing'; END IF;
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version IN ({forbidden}))
  THEN RAISE EXCEPTION 'historical writer overlap; reconcile'; END IF;"""
    text = original.replace(REHEARSAL_GUARD, guard)
    text = text.replace(
        "-- SUPER-AI1.B.2.A.1: recovery candidate for disposable PostgreSQL rehearsal.\n-- NOT in supabase/migrations. NOT registered in OPS1. No hosted execution authorized.",
        "-- SUPER-AI1.B.2.A.2: staging-only reader baseline candidate.\n-- NOT registered in OPS1. Never run through ordinary db push or outside protected target/PLAN checks.", 1)
    need(text.count("staging recovery anchors missing") == 1
         and text.count("historical writer overlap; reconcile") == 1
         and REHEARSAL_GUARD not in text, "guard generation failed")
    need(not re.search(r"(?im)^(INSERT INTO|UPDATE |DELETE FROM|TRUNCATE|DROP |ALTER ROLE|CREATE ROLE|CREATE EXTENSION|SELECT cron)", text), "unexpected top-level writer")
    return text.encode("utf-8")


def fixture_ledger():
    return ("CREATE SCHEMA supabase_migrations;\n"
            "CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY, name text);\n"
            "INSERT INTO supabase_migrations.schema_migrations(version,name) VALUES\n"
            + ",\n".join("('%s','%s')" % item for item in sorted(ANCHORS.items())) + ";\n")


def generate(output):
    need(not output.exists(), "output directory already exists")
    collisions = legacy_evidence()
    data = payload(SOURCE.read_bytes(), MANIFEST.read_bytes())
    version = subprocess.run(["supabase", "--version"], check=True, capture_output=True, text=True).stdout.strip()
    need(version == CLI_VERSION, "unexpected CLI version")
    with tempfile.TemporaryDirectory(prefix="sss-b2a2-cli-") as work:
        subprocess.run(["supabase", "migration", "new", "--help"], cwd=work, check=True, capture_output=True)
        subprocess.run(["supabase", "init"], cwd=work, check=True, capture_output=True)
        subprocess.run(["supabase", "migration", "new", NAME], cwd=work, check=True, capture_output=True)
        paths = list((Path(work) / "supabase/migrations").glob("*.sql"))
        need(len(paths) == 1 and not paths[0].is_symlink() and FILENAME.fullmatch(paths[0].name), "unexpected CLI output")
        filename = paths[0].name
        validate_pending("staging", ANCHORS, filename, [filename])
        output.mkdir()
        (output / filename).write_bytes(data)
        (output / "fixture_ledger.sql").write_text(fixture_ledger())
        receipt = {"contract": "super-ai1-b2a2-offline-package-v1", "target": "staging",
                   "filename": filename, "source_blob": SOURCE_BLOB, "manifest_blob": MANIFEST_BLOB,
                   "blob": blob(data), "sha256": hashlib.sha256(data).hexdigest(),
                   "cli_version": version, "legacy_files_checked": len(LEGACY),
                   "known_non_idempotent_collisions": collisions, "registered": False,
                   "hosted_plan": False, "hosted_apply": False}
        (output / "receipt.json").write_text(json.dumps(receipt, sort_keys=True) + "\n")
        print("SUPER_AI1_B2A2_PACKAGE " + json.dumps(receipt, sort_keys=True))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("output path required")
    generate(Path(sys.argv[1]).resolve())
