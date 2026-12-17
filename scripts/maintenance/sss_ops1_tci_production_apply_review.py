"""Generate offline review SQL for the NET contact production cutover.

No database client, environment access, workflow dispatch or live APPLY.
The rehearsals always roll back. The compensation SQL is a candidate for a
separate protected forward migration, never a migration-ledger repair.
"""
import json
import re
from hashlib import md5
from io import BytesIO
from zipfile import ZipFile

import sss_ops1_tci_production_plan as plan

PLAN_RUN = 50089774781
PLAN_ARTIFACT = 17133957138
PLAN_ZIP = "0e840f93a7f914d01def6b9bc6907995f84daad162762cfe67c3100b70132322"
PLAN_TOOLING = "19cec13721c6c0c8dd372ea4adfabb582529fc9f"
CONSUMERS = {
    "private.distinta2_supplier_picker_impl(uuid)": "8bac3047f2bede139e6dca2f8afee3b3",
    "private.rfqh2_supplier_candidates_impl(uuid,text,integer)": "435a0782bc521f2eb6d034823d718c71",
    "private.super_ai1_e1b2_producer_eligible_at(uuid,uuid,uuid,text,boolean)": "bde8ea6266d03cd4dae86279924731a9",
}
REMOVE = (
    "public.super_ai1_tci_commercial_preview(text,uuid,uuid[])",
    "private.super_ai1_tci_commercial_preview_impl(text,uuid,uuid[])",
    "private.super_ai1_tci_commercial_preview(uuid,uuid[])",
    "private.super_ai1_tci_preview_payload(uuid,uuid[],jsonb)",
    "private.super_ai1_tci_company_contact_current(uuid,uuid,text)",
    "private.super_ai1_tci_existing_reviewed_company_contact(uuid,uuid,text)",
    "private.super_ai1_tci_review_company_contacts(uuid[],boolean)",
    "private.super_ai1_tci_auto_company_contact(uuid,uuid,text)",
)
OWNER = "postgres"
AUTH = set(REMOVE[:2])
BODY = re.compile(r"(?ims)^create(?: or replace)? function ([\w.]+)\s*\(.*?\).*?\bas\s+(\$\w*\$)(.*?)\2")


def valid_plan(archive):
    plan.require(len(archive) == 657 and plan.sha256(archive) == PLAN_ZIP, "Wrong protected PLAN artifact")
    with ZipFile(BytesIO(archive)) as z:
        plan.require(z.namelist() == ["receipt.json"] and z.testzip() is None, "Invalid PLAN ZIP")
        r = json.loads(z.read("receipt.json"))
    for k, v in dict(batch=plan.BATCH, target="production", mode="plan_read_only", tooling_sha=PLAN_TOOLING,
                     run_id=PLAN_RUN, source_head=plan.HEAD, production_base=plan.BASE,
                     archive_sha256=plan.ZIP_SHA256, sql_sha256=plan.SQL_SHA256,
                     artifact_id=plan.ARTIFACT, version=plan.VERSION, ops1_plan_registered=True,
                     ops1_registered=False, apply_allowed=False).items():
        plan.require(type(r.get(k)) is type(v) and r[k] == v, "Wrong PLAN " + k)
    plan.require(plan.catalog_ok(r.get("catalog", {})), "PLAN catalog is not green")
    return r


def body_hash(body):
    return md5(body.encode(), usedforsecurity=False).hexdigest()


def literal(s):
    return "'" + s.replace("'", "''") + "'"


def tag(s, base):
    t = "$" + base + "$"
    plan.require(t not in s, "Unexpected SQL delimiter")
    return t + s + t


def fenced(expression, description):
    return ("DO $tci_guard$ BEGIN IF NOT coalesce((" + expression
            + "),false) THEN RAISE EXCEPTION " + literal(description) + "; END IF; END $tci_guard$;\n")


def matches(hashes):
    return " AND ".join(
        "(SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure(" + literal(sig)
        + ")) = " + literal(h) for sig, h in hashes.items()
    )


def capture_sql(signature):
    plan.require(signature in CONSUMERS, "Capture is limited to the exact replaced consumers")
    return ("SELECT pg_get_functiondef(to_regprocedure(" + literal(signature)
            + ")) AS definition;")


def render(package, receipt, prior):
    plan.verify(package, plan.BASE)
    valid_plan(receipt)
    with ZipFile(BytesIO(package)) as z:
        sql = z.read(plan.NAME).decode()
    plan.require(set(prior) == set(CONSUMERS), "Capture exactly the three pre-APPLY consumers")
    restored = []
    for sig, original in prior.items():
        parsed = list(BODY.finditer(original))
        plan.require(len(parsed) == 1 and parsed[0][1].lower() == sig.split("(")[0]
                     and body_hash(parsed[0][3]) == CONSUMERS[sig], "Prior definition drift: " + sig)
        # Production target must re-capture in the protected session; never reuse an old output blindly.
        restored.append("EXECUTE " + tag(original, "tci_original") + ";")
    # Final consumer names are redefined twice; only the last exact body is allowed.
    bodies = {name.lower(): body_hash(body) for name, _, body in BODY.findall(sql)}
    target = {sig: bodies[sig.split("(")[0]] for sig in (*CONSUMERS, *REMOVE)}
    plan.require(len(target) == len(bodies) == 11, "Unexpected DDL scope")
    removed = " AND ".join("to_regprocedure(" + literal(sig) + ") IS NULL" for sig in REMOVE)
    before = fenced(matches(CONSUMERS) + " AND " + removed, "TCI pre-install routine drift")
    check = fenced(matches(target), "TCI installed definitions drift")
    permissions = ""
    for sig in REMOVE:
        oid = "to_regprocedure(" + literal(sig) + ")"
        acl = "(SELECT coalesce(proacl,acldefault('f',proowner)) FROM pg_proc WHERE oid=" + oid + ")"
        expected = "ARRAY['authenticated','postgres']::text[]" if sig in AUTH else "ARRAY['postgres']::text[]"
        expr = ("(SELECT pg_get_userbyid(proowner) FROM pg_proc WHERE oid=" + oid + ")='postgres' "
                "AND (SELECT array_agg(CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END "
                "ORDER BY CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END) "
                "FROM aclexplode(" + acl + ") a WHERE a.privilege_type='EXECUTE')=" + expected)
        permissions += fenced(expr, "TCI unexpected execution grants: " + sig)
    compensation = ("-- REVIEW ONLY: separate protected forward migration, never remove a ledger row.\n"
                    + check + permissions
                    + "DO $tci_restore$ BEGIN\n" + "\n".join(restored) + "\nEND $tci_restore$;\n"
                    + "\n".join("DROP FUNCTION " + s + " RESTRICT;" for s in REMOVE)
                    + "\n" + before)
    rehearsal = ("BEGIN;\n" + before + sql + "\n" + check + permissions
                 + "ROLLBACK;\n" + before)
    return dict(precheck=before, postcheck=check + permissions,
                install_rehearsal=rehearsal, compensation=compensation)
