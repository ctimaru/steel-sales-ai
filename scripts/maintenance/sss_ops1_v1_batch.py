"""Reproducible V1 production package. Registration conveys no live execution authority."""
import hashlib
import re
from datetime import datetime, timezone, timedelta

BATCH = "super-ai1-v1-production"
QUALIFIED = "c2c3711ad729f7a4895e9829f1b5344255ea7297"
PACKAGE_RUN = 48986856650
PACKAGE_HEAD = "046ca7038231f9c16ba68f8db760674cb08c4e57"
PACKAGE_SHA256 = "c311a5730de74eaa8b6c1559ec105db1c5f59f35525d25951fea22a68c69220e"
FILES = (
    ("20261202124930_agents1_c3b2_service_persistence.sql", "dd3e7ed5a2589df6b5a6fea2fa9e0971c05af5cdc1746394246c32c1a28144c1"),
    ("20261202130838_agents1_c3b3_service_workspace.sql", "39bbdfb5c5ad7ed3d698c63d19b8ef95b3213773d54e7a419e5a5492255f9f94"),
    ("20261204100919_rfqh6_assisted_delivery.sql", "a5fb44167f8f1b04256a17b4de00ca079700db43f93451ee2434d5034e061242"),
    ("20261212144338_v1_production_inert_ledger.sql", "5e0951a172c493a1e2456d8dd6821c76ead20fc526195af69b95fd4840eba11e"),
    ("20261212144340_v1_production_private_runtime.sql", "5ce251324b380927b22c7dfe585d8038edb80212558728a092278e6daa29f7ff"),
    ("20261212144343_v1_production_protected_boundary.sql", "40b932645506600f477714ae12998cafa6baf07a39270d24722e88db4e678752"),
)
# No write without a separate original owner command and both protected receipts.
ENTRY = dict(accepted_sha=QUALIFIED, pr=1784, targets=("production",), modes=("plan","apply"), files=FILES,
             package_run=PACKAGE_RUN, package_head=PACKAGE_HEAD, archive_sha256=PACKAGE_SHA256)


def materialize(sources, history):
    import sss_ops1_v1_production_adapter as a
    a.require(a.QUALIFIED == QUALIFIED and set(sources) == {n for n, _ in a.SOURCES},
              "Unexpected V1 source set")
    data = [a.verify(sources[n], blob) for n, blob in a.SOURCES]
    data[4] = a.production_variant("runtime", data[4])
    data[5] = a.production_variant("boundary", data[5])
    result = {}
    for (name, digest), sql in zip(FILES, data, strict=True):
        a.require(hashlib.sha256(sql).hexdigest() == digest, "V1 package digest mismatch")
        a.require(name[:14] not in history and name[15:-4] not in history.values(),
                  "V1 version or name already installed")
        result[name] = sql
    return result


def check_readback(receipt, tooling, run_id, sources):
    """Additional content checks after OPS1 authenticates the run and its artifact."""
    import sss_ops1_v1_production_adapter as a
    materialize(sources, {})
    e = receipt["evidence"]
    age = datetime.now(timezone.utc) - datetime.fromisoformat(receipt["created_at"])
    a.require(timedelta(0) <= age <= timedelta(days=1)
              and receipt["schema"] == 1 and receipt["run_id"] == run_id
              and receipt["tooling"] == tooling and receipt["mode"] == "readback"
              and receipt["target"] == "staging" and receipt["batch"] == a.ops.V1_READBACK
              and receipt["sha"] == a.QUALIFICATION_HEAD
              and receipt["authorization"] == "v1-staging-installed-readback-v1"
              and receipt["pending"] == [] and receipt["result"] == "installed_verified"
              and receipt["apply_authorized"] is False and e["apply_authorized"] is False
              and receipt["versions"] == [n[:14] for n, _ in a.SOURCES]
              and e["source"] == receipt["source"] == QUALIFIED
              and e["source_digests"] == {n:hashlib.sha256(b).hexdigest() for n,b in sources.items()}
              and e["history_count"] == receipt["history_count"] >= 6
              and (e["exact_functions"], e["core"], e["triggers"]) == (49,25,11)
              and e["catalog_digest"] == "a8e9b15f7d98be387c4a67f73020c88b3beed42e303e4dc4fe7d51892ed77520",
              "V1 readback mismatch")


def staging_scope():
    import sss_ops1_v1_production_adapter as a
    return dict(batch=a.ops.V1_READBACK, mode="readback", target="staging", sha=a.QUALIFICATION_HEAD)


def require_command(cmd):
    from net_de_staging_runner import require
    stage = cmd["staging_run"]
    plan = cmd["plan_run"]
    require(cmd["batch"] == BATCH and cmd["target"] == "production"
            and cmd["sha"] == QUALIFIED and type(stage) is int and stage > 0
            and ((cmd["mode"] == "plan" and plan is None and cmd["manifest"] is None)
                 or (cmd["mode"] == "apply" and type(plan) is int and plan > 0 and plan != stage
                     and re.fullmatch(r"[a-f0-9]{64}", cmd["manifest"] or ""))),
            "Invalid V1 production command")


def check_plan(cmd, plan, staging_digest):
    # receipt_from already authenticates the workflow, owner, run, tooling and age.
    from net_de_staging_runner import require
    require_command(cmd)
    require(cmd["mode"] == "apply" and plan.get("mode") == "plan"
            and plan.get("result") == "planned" and plan.get("apply_authorized") is False
            and plan.get("manifest") == cmd["manifest"] and plan.get("run_id") == cmd["plan_run"]
            and plan.get("staging_run") == cmd["staging_run"]
            and plan.get("staging_digest") == staging_digest
            and plan.get("versions") == [] and plan.get("pending") == [n[:14] for n,_ in FILES],
            "V1 PLAN and staging evidence mismatch")


def plan_sources(cmd, main, api, pinned_file):
    import sss_ops1_v1_production_adapter as a
    require_command(cmd)
    repo = a.ops.REPO
    p = api(f"repos/{repo}/pulls/1784")
    merge = "f58cb62aeaccd5b979447e24b755bc7a944cc6e7"
    head = "371031c6de0c45c728d1a9a6308e94382da6b7f7"
    a.require(p["state"] == "closed" and p["merged"] is True and p["merge_commit_sha"] == merge
              and p["base"]["ref"] == "main" and p["head"]["sha"] == head
              and p["head"]["repo"]["full_name"] == repo
              and api(f"repos/{repo}/compare/{merge}...{main}")["status"] in ("ahead","identical"),
              "V1 package registration changed")
    run = api(f"repos/{repo}/actions/runs/48988284007")
    a.require(run["id"] == 48988284007 and run["head_sha"] == head and run["event"] == "pull_request"
              and run["path"].split("@")[0] == a.ops.WORKFLOW and run["repository"]["full_name"] == repo
              and run["status"] == "completed" and run["conclusion"] == "success",
              "V1 locked RFQ/PO acceptance missing")
    return a.readback_candidate(staging_scope(), main, api, pinned_file)


def production_state(cmd, env, history):
    import json
    import sss_ops1_v1_production_adapter as a
    require_command(cmd)
    a.picker_history(history, "production")
    a.require(all(n[:14] not in history and n[15:-4] not in history.values() for n,_ in FILES),
              "V1 package already present or conflicting")
    data = (a.DOC / "production-before.sql").read_bytes()
    a.verify(data, "369cdddb7768c42f4523174ec71d7137322a5f42")
    probe = a.validate_production_probe(json.loads(a.ops.query(env, data.decode(), label="V1 production catalog")))
    readers = a.validate_readers(a.ops.read_json(env, a.reader_sql(), label="V1 reader permissions"))
    return dict(catalog=a.ops.digest(probe), readers=a.ops.digest(readers), package=PACKAGE_SHA256)

def verify_workspace(directory, files):
    from net_de_staging_runner import require
    require(list(files) == [n for n,_ in FILES], "Unexpected V1 SQL order")
    for name, digest in FILES:
        path = directory / name
        require(not path.is_symlink() and path.is_file() and path.read_bytes() == files[name]
                and hashlib.sha256(files[name]).hexdigest() == digest, "V1 workspace SQL changed")


def installed(env, history, before):
    """Read-only final verification after the runner has matched the entire history delta."""
    import sss_ops1_v1_production_adapter as a
    a.picker_history(history, "production")
    for name, _ in FILES:
        version, logical = name[:14], name[15:-4]
        a.require(history.get(version) == logical and list(history.values()).count(logical) == 1,
                  "Partial or conflicting V1 installation")
    readers = a.validate_readers(a.ops.read_json(env, a.reader_sql(), label="V1 final reader permissions"))
    a.require(a.ops.digest(readers) == before["readers"], "V1 reader permissions changed")
    # Use the frozen cutover contract, binding only the ledger identity to this package.
    probe = a.cut.catalog_sql(True)
    original, locked = a.SOURCES[3][0], FILES[3][0]
    def predicate(name):
        return f"version='{name[:14]}' and name='{name[15:-4]}'"
    a.require(probe.count(predicate(original)) == 1, "V1 ledger predicate drift")
    probe = probe.replace(predicate(original), predicate(locked))
    catalog = a.ops.read_json(env, probe, label="V1 final runtime, boundary and closed admissions")
    a.cut.validate(catalog, a.cut.frozen(), True)
    a.require(a.ops.query(env, "SELECT count(*) FROM industrial_service_private.pilot_admissions;",
                          label="V1 final service admissions") == "0", "Active V1 service admissions")
    a.require(a.ops.ledger(env) == history, "V1 history changed during final readback")
    return dict(catalog=a.ops.digest(catalog), readers=before["readers"], package=PACKAGE_SHA256,
                exact_functions=49, core=25, triggers=11)
