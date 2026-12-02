#!/usr/bin/env python3
"""Normalize exact staging URI inside the current secret-bearing step only."""
import os
import runpy
import sys
from pathlib import Path
from urllib.parse import urlsplit
root = Path(__file__).resolve().parents[1]
try:
    uri = runpy.run_path(str(root / "scripts/staging-ready1-target-guard.py"))["verify_target"](
        os.environ.get("REQUESTED_PROJECT_REF", ""), "apply", os.environ.get("STAGING_READY1_DB_URL", ""))
    if urlsplit(uri).port != 5432:
        raise ValueError("Expected direct/session-pooler connection")
except Exception:
    print("B53 target guard rejected staging connection", file=sys.stderr)
    raise SystemExit(1) from None
os.environ["STAGING_READY1_DB_URL"] = uri
os.execvp("node", ["node", str(root / "apps/web/tests/ags-b53-hosted-fixtures.mjs"), *sys.argv[1:]])
