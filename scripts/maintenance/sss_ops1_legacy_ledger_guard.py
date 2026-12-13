#!/usr/bin/env python3
"""Read-only legacy OPS1 prequalification: never authorizes or installs SQL."""
import argparse
import json
from pathlib import Path
import re
import sys

import sss_ops1_runner as runner

def require(ok, message):
    if not ok:
        raise ValueError(message)

def registered():
    """Reuse exact canonical adapters and reject registry/version disagreement."""
    eu, c1, af, st, ident = (runner.eu_release, runner.eu_c1, runner.autofeed5,
                            runner.stock, runner.identity)
    groups = {
        runner.NETWORK_C1: (c1.FILE,),
        eu.BATCH: tuple(item["name"] for item in eu.REGISTRY["migrations"]),
        af.RECOVERY: (af.RECOVERY_FILE,),
        af.PHASE1: (af.PHASE1_FILE,),
        af.PHASE2: (af.PHASE2_FILE,),
        st.BATCH: st.FILES,
        ident.RECOVERY: (ident.RECOVERY_FILE,),
        ident.ENGINE: tuple(name for name, _ in ident.MIGRATIONS),
    }
    names = {}
    for batch, files in groups.items():
        require(batch in runner.REGISTRY["batches"]
                and "staging" in runner.REGISTRY["batches"][batch].get("targets", ()),
                "Legacy batch is not registered for staging")
        require(bool(files) and all(re.fullmatch(r"[0-9]{14}_[a-z0-9_]+[.]sql", f)
                                   for f in files), "Invalid canonical filenames")
        versions = tuple(f[:14] for f in files)
        require(len(set(versions)) == len(versions)
                and versions == tuple(runner.versions_for(batch)), "Canonical version drift")
        for f in files:
            version, name = f[:14], f[15:-4]
            require(version not in names or names[version] == name, "Registry name collision")
            names[version] = name
    return groups, names

def emit_sql():
    """One metadata-only SELECT. Execute through an existing read-only channel."""
    _, names = registered()
    versions = ",".join("'" + version + "'" for version in sorted(names))
    return """WITH wanted(version) AS (SELECT unnest(ARRAY[""" + versions + """]))
SELECT jsonb_build_object(
    'schema', 1,
    'history_count', (SELECT count(*) FROM supabase_migrations.schema_migrations),
    'versions', (SELECT jsonb_agg(jsonb_build_object(
        'version', version, 'entries', entries, 'name', name) ORDER BY version)
        FROM (SELECT w.version, count(h.version) AS entries, min(h.name) AS name
              FROM wanted w LEFT JOIN supabase_migrations.schema_migrations h
              ON h.version = w.version GROUP BY w.version) AS evidence));
"""

def classify(snapshot):
    groups, expected = registered()
    require(type(snapshot) is dict and set(snapshot) == {"schema", "history_count", "versions"},
            "Invalid ledger snapshot")
    require(type(snapshot["schema"]) is int and snapshot["schema"] == 1
            and type(snapshot["history_count"]) is int and snapshot["history_count"] >= 0
            and type(snapshot["versions"]) is list, "Invalid ledger metadata")
    seen = {}
    for row in snapshot["versions"]:
        require(type(row) is dict and set(row) == {"version", "entries", "name"},
                "Invalid version evidence")
        version, entries, name = row["version"], row["entries"], row["name"]
        require(type(version) is str and version in expected and version not in seen
                and type(entries) is int and 0 <= entries <= snapshot["history_count"]
                and (name is None or type(name) is str)
                and (entries != 0 or name is None), "Invalid or duplicate version")
        seen[version] = ("absent" if entries == 0 else
                         "recorded" if entries == 1 and name == expected[version] else "collision")
    require(set(seen) == set(expected), "Incomplete registered history")
    require(sum(row["entries"] for row in snapshot["versions"]) <= snapshot["history_count"],
            "Inconsistent total ledger count")
    result = {}
    for batch, files in groups.items():
        states = {f[:14]: seen[f[:14]] for f in files}
        values = set(states.values())
        if values == {"recorded"}:
            state = "installed_history_only"
        elif values == {"absent"}:
            state = "pending_catalog_review"
        else:
            state = "hold_partial_or_collision"
        result[batch] = {"state": state, "versions": states,
                         "catalog_verified": False, "apply_authorized": False}
    return {"schema": 1, "scope": "legacy_staging_ledger_prequalification",
            "target_verified": False, "history_count": snapshot["history_count"],
            "unique_versions": len(expected), "batches": result, "apply_authorized": False,
            "automatic_admission": False}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--emit-sql", action="store_true")
    mode.add_argument("--snapshot", type=Path)
    args = parser.parse_args()
    if args.emit_sql:
        print(emit_sql(), end="")
        return
    require(args.snapshot.is_file() and args.snapshot.stat().st_size <= 65536,
            "Invalid ledger snapshot file")
    print(json.dumps(classify(json.loads(args.snapshot.read_text())), indent=2, sort_keys=True))

if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, RuntimeError, TypeError, KeyError):
        print("OPS1 legacy prequalification stopped: invalid or incomplete registry/evidence",
              file=sys.stderr)
        sys.exit(1)
