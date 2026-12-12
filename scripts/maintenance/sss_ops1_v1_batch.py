"""Reproducible V1 production package. Registration conveys no live execution authority."""
import hashlib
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
# Deliberately no hosted targets. parse_command rejects every live command.
ENTRY = dict(accepted_sha=QUALIFIED, targets=(), modes=(), files=FILES,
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
