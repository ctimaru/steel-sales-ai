#!/usr/bin/env python3
"""MAINT-ACCESS1: fixed DE staging release; no production connection.

Trusted main workflow only. Historical files are fetched into an ephemeral
workspace and never executed; only two hash-pinned, reviewed DE migrations
may be pending. No migration repair, global push or copied company rows.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import ssl
import subprocess
import tempfile
from urllib.parse import unquote, urlencode, urlsplit
from net_de_owner_command import owner_command

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
REF = "lwrrrphakpbjhbzljqhn"
FILES = {
    "20261202140313_net_de_auto1_private_intake.sql":
        "3de9c5909e5a7b81fca30e06274a3b281343f1b63e9307e7617d3e355542cc15",
    "20261202142311_net_de_auto1_cycle.sql":
        "e9b0b3d49a79af09e065f67d3c16a8b65c75931930e08b41cbd375a1218e0eb4",
}
RESTORE = HERE / "net_de_staging_catalog_restore.sql"
EXPECTED = HERE / "net_de_staging_catalog_expected.json"
META = json.loads(EXPECTED.read_text(encoding="utf-8"))
BASE_ENV = ("PATH", "HOME", "LANG", "LC_ALL", "SSL_CERT_FILE", "SSL_CERT_DIR")
DE_TABLES = ("net_de_overture_leads", "net_de_cycle_policy",
             "net_de_review_jobs", "net_de_review_attempts")
DE_FUNCTIONS = ("net_de_overture1_reconcile(text[])",
                "net_de_overture1_intake(jsonb,boolean)",
                "net_de_cycle_backoff(integer)", "net_de_cycle_official_url(text,text)",
                "net_de_cycle_claim(integer)", "net_de_cycle_record(text,uuid,jsonb)")


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


SYSTEM_CA = Path("/etc/ssl/certs/ca-certificates.crt")
BUNDLED_CA = HERE / "supabase-hosted-ca.pem"


def configured_ca(directory, pem):
    """Use the operator CA or the checked-in official hosted Supabase roots.

    No endpoint trust-on-first-use, dynamic download or verification downgrade.
    A nonempty invalid operator override fails closed.
    """
    if not pem:
        pem = BUNDLED_CA.read_text(encoding="ascii")
    normalized = pem.strip().replace("\r\n","\n") + "\n"
    block = r"-----BEGIN CERTIFICATE-----\n(?:[A-Za-z0-9+/=]+\n)+-----END CERTIFICATE-----\n"
    require(len(normalized)<=65536 and re.fullmatch("(?:"+block+r"\n*)+",normalized),
            "Invalid staging CA PEM; use the official Supabase CA certificate")
    try:
        ctx=ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        ctx.load_verify_locations(cadata=normalized)
    except (ssl.SSLError, ValueError):
        raise RuntimeError("Invalid staging CA certificate") from None
    target=directory/"staging-ca.pem"
    with target.open("x",encoding="ascii") as handle:
        handle.write(normalized)
    target.chmod(0o600)
    return target


def connection(raw, ca=SYSTEM_CA):
    guard = runpy.run_path(str(ROOT / "scripts/staging-ready1-target-guard.py"))
    url = guard["verify_target"](REF, "plan", raw)
    parsed = urlsplit(url)
    require(parsed.port == 5432, "Use staging session pooler or direct port 5432")
    # Never downgrade TLS. Do not pass an inherited libpq host override.
    url = url.split("?", 1)[0] + "?" + urlencode({"sslmode":"verify-full","sslrootcert":str(ca)})
    env = {k: os.environ[k] for k in BASE_ENV if k in os.environ}
    env.update(PGHOST=parsed.hostname, PGPORT="5432", PGDATABASE="postgres",
               PGUSER=parsed.username, PGPASSWORD=unquote(parsed.password),
               PGSSLMODE="verify-full",
               PGSSLROOTCERT=str(ca),
               PGCONNECT_TIMEOUT="12", PGAPPNAME="sss_maint_access1", LC_ALL="C")
    return url, env


def failure_category(stderr):
    """Fixed labels only. Never return raw stderr, host, user, URL or SQL."""
    s=stderr.casefold()
    checks=(
        ("TLS_HOSTNAME",r"server certificate.*does not match|hostname mismatch|certificate.*not valid for"),
        ("TLS_CERTIFICATE",r"certificate verify failed|certificate verification failed|certificate signed by unknown authority|self.signed certificate|unable to get local issuer|root certificate file|certificate has expired"),
        ("TLS_HANDSHAKE",r"ssl error|tls error|ssl handshake|tls handshake|server does not support ssl"),
        ("AUTHENTICATION",r"password authentication failed|no password supplied|authentication failed|tenant or user not found|invalid password|sqlstate[\s:=]+28p01"),
        ("DNS",r"could not translate host name|name or service not known|temporary failure in name resolution|no such host"),
        ("NETWORK_TIMEOUT",r"connection timed out|timeout expired|i/o timeout|context deadline exceeded"),
        ("NETWORK",r"network is unreachable|no route to host|connection refused|connection reset|server closed the connection"),
        ("SQL_PERMISSION",r"permission denied|sqlstate[\s:=]+42501"),
        ("SQL_SCHEMA",r"relation .* does not exist|column .* does not exist|schema .* does not exist|function .* does not exist"),
        ("SQL_ERROR",r"(^|\n)(?:psql:.*)?error:|sqlstate"),
    )
    for code, pattern in checks:
        if re.search(pattern,s):
            return code
    return "UNKNOWN"


def run(cmd, env, *, sql=None, cwd=None, timeout=180, label="command"):
    # Never print command lines, environment, SQL or raw CLI output.
    try:
        p = subprocess.run(cmd, input=sql, text=True, capture_output=True,
                           env=env, cwd=cwd, timeout=timeout, check=False)
    except subprocess.TimeoutExpired:
        raise RuntimeError(label + " failed [PROCESS_TIMEOUT]") from None
    except (OSError, subprocess.SubprocessError):
        raise RuntimeError(label + " failed [PROCESS_ERROR]") from None
    if p.returncode != 0:
        raise RuntimeError(label + " failed [" + failure_category(p.stderr) + "]")
    return p.stdout, p.stderr


def query(env, sql, *, label="Staging SQL"):
    return run(["psql", "-X", "-qAt", "-w", "-v", "ON_ERROR_STOP=1"],
               env, sql=sql, label=label)[0].strip()


def read_json(env, sql, *, label="Staging SQL read-only"):
    return json.loads(query(env, "BEGIN READ ONLY;\nSET LOCAL search_path=public,pg_catalog;\n"
                            + sql + "\nROLLBACK;\n", label=label))


def ledger(env):
    rows = read_json(env, "SELECT coalesce(jsonb_agg(jsonb_build_object('version',version,"
                     "'name',name) ORDER BY version),'[]'::jsonb) "
                     "FROM supabase_migrations.schema_migrations;", label="Staging migration ledger")
    require(rows and all(re.fullmatch(r"\d{14}", x["version"]) for x in rows),
            "Unexpected or empty staging migration history")
    result = {x["version"]: x["name"] for x in rows}
    require(len(result) == len(rows), "Duplicate migration history")
    return result


def candidate_files(directory):
    actual = {}
    for name, digest in FILES.items():
        path = directory / name
        require(path.is_file() and not path.is_symlink(), "Candidate SQL missing")
        data = path.read_bytes()
        require(hashlib.sha256(data).hexdigest() == digest, "Candidate SQL hash mismatch")
        actual[name] = data
    require({p.name for p in directory.iterdir()} == set(FILES),
            "Unexpected candidate file")
    return actual


CLI_VERSION = "2.118.0"


def trusted_tooling():
    # Bind approval to the actual checked-out main revision and CLI binary
    # version, not just the release candidate's SQL. Any change requires PLAN.
    env = {k: os.environ[k] for k in BASE_ENV if k in os.environ}
    sha = os.environ.get("GITHUB_SHA","")
    workflow_sha = os.environ.get("GITHUB_WORKFLOW_SHA","")
    require(re.fullmatch(r"[a-f0-9]{40}",sha) and workflow_sha==sha,
            "Unexpected trusted workflow revision")
    actual, _ = run(["git","rev-parse","HEAD"],env,cwd=ROOT,label="Tooling revision")
    require(actual.strip()==sha,"Tooling checkout differs from workflow revision")
    changed, _ = run(["git","status","--porcelain","--untracked-files=no"],env,
                     cwd=ROOT,label="Tooling worktree")
    require(not changed.strip(),"Tracked tooling changed during execution")
    out, _ = run(["supabase","--version"],env,label="CLI version")
    require(out.strip()==CLI_VERSION,"Unexpected Supabase CLI version")
    return sha, CLI_VERSION


def manifest(files, sha, tooling_sha, cli_version, ca_sha256):
    require(bool(re.fullmatch(r"[a-f0-9]{40}",sha)),"Invalid candidate commit")
    require(bool(re.fullmatch(r"[a-f0-9]{40}",tooling_sha))
            and cli_version==CLI_VERSION,"Invalid tooling revision or CLI version")
    require(re.fullmatch(r"[a-f0-9]{64}",ca_sha256),"Invalid CA fingerprint")
    h = hashlib.sha256()
    for name, data in [("candidate_sha",sha.encode()),
                       ("ca_sha256",ca_sha256.encode()),("tooling_sha",tooling_sha.encode()),
                       ("cli_version",cli_version.encode()),
                       (RESTORE.name,RESTORE.read_bytes()),
                       (EXPECTED.name,EXPECTED.read_bytes()),*files.items()]:
        h.update(name.encode()+b"\0"+hashlib.sha256(data).digest())
    return h.hexdigest()


def pending_files(history):
    pending = []
    for filename in FILES:
        version, name = filename[:-4].split("_", 1)
        if version not in history:
            pending.append(filename)
        else:
            require(history[version] == name, "DE version/name history collision")
    require(pending != [next(iter(FILES))], "C2 installed without B")
    return pending


def normalize_catalog(rows):
    for x in rows:
        if x.get("indexes") is not None:
            x["indexes"] = sorted(x["indexes"])
        if x.get("acl") is not None:
            x["acl"] = sorted(x["acl"].strip("{}").split(","))
    return rows


def catalog(env):
    return read_json(env, "SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.relname),"
                     "'[]'::jsonb) FROM (" + META["query"].rstrip(";") + ") t;", label="Staging prerequisite catalog")


def catalog_state(env):
    current = catalog(env)
    if not current:
        return "missing"
    require(normalize_catalog(current) == normalize_catalog(json.loads(json.dumps(META["relations"]))),
            "Partial or differing prerequisite catalog; operator reconciliation required")
    return "restored"


def catalog_guard_sql():
    # Compare complete reconstructed metadata before any schema transaction commits.
    # Normalize only the ordering of ACL entries and non-constraint indexes.
    expected = json.dumps(META["relations"], ensure_ascii=False, separators=(",", ":"))
    require("$maint_expected$" not in expected, "Invalid catalog manifest")
    return """
DO $maint_catalog$
DECLARE actual jsonb; want jsonb; a jsonb; w jsonb;
BEGIN
  SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.relname),'[]'::jsonb)
    INTO actual FROM (""" + META["query"].rstrip(";") + """) t;
  want := $maint_expected$""" + expected + """$maint_expected$::jsonb;
  IF jsonb_array_length(actual) <> 9 THEN RAISE EXCEPTION 'catalog count'; END IF;
  FOR a IN SELECT value FROM jsonb_array_elements(actual) LOOP
    SELECT value INTO STRICT w FROM jsonb_array_elements(want)
      WHERE value->>'relname'=a->>'relname';
    IF a - 'acl' - 'indexes' IS DISTINCT FROM w - 'acl' - 'indexes'
      OR ARRAY(SELECT unnest(string_to_array(trim(both '{}' from a->>'acl'),',')) ORDER BY 1)
         IS DISTINCT FROM ARRAY(SELECT unnest(string_to_array(trim(both '{}' from w->>'acl'),',')) ORDER BY 1)
      OR ARRAY(SELECT value FROM jsonb_array_elements_text(coalesce(nullif(a->'indexes','null'::jsonb),'[]'::jsonb)) ORDER BY 1)
         IS DISTINCT FROM ARRAY(SELECT value FROM jsonb_array_elements_text(coalesce(nullif(w->'indexes','null'::jsonb),'[]'::jsonb)) ORDER BY 1)
      THEN RAISE EXCEPTION 'catalog signature mismatch: %', a->>'relname'; END IF;
  END LOOP;
  IF EXISTS(SELECT 1 FROM private.netfast_public_visible_records) THEN
    RAISE EXCEPTION 'legacy visible view must remain empty';
  END IF;
END;
$maint_catalog$;
"""


def migration_body(data):
    text = data.decode("utf-8")
    require(len(re.findall(r"(?m)^BEGIN;[ \t]*$", text)) == 1
            and len(re.findall(r"(?m)^COMMIT;[ \t]*$", text)) == 1
            and text.rstrip().endswith("COMMIT;")
            and not re.search(r"(?mi)^\s*\\[!a-z]", text)
            and not re.search(r"(?mi)^ROLLBACK\s*;", text),
            "Unexpected migration transaction envelope")
    return re.sub(r"(?m)^(?:BEGIN|COMMIT);[ \t]*$", "", text)


def verify_de_sql():
    table_list = ",".join("'private." + t + "'" for t in DE_TABLES)
    func_list = ",".join("'private." + f + "'" for f in DE_FUNCTIONS)
    return """
DO $maint_de$
DECLARE obj text; role_name text;
BEGIN
  FOREACH obj IN ARRAY ARRAY[""" + table_list + """] LOOP
    IF to_regclass(obj) IS NULL OR NOT
       (SELECT relrowsecurity FROM pg_class WHERE oid=to_regclass(obj)) THEN
      RAISE EXCEPTION 'DE table or RLS missing';
    END IF;
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF has_table_privilege(role_name,obj,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') THEN
        RAISE EXCEPTION 'unexpected DE table privilege';
      END IF;
    END LOOP;
  END LOOP;
  FOREACH obj IN ARRAY ARRAY[""" + func_list + """] LOOP
    IF to_regprocedure(obj) IS NULL THEN RAISE EXCEPTION 'missing DE function'; END IF;
    IF (SELECT prosecdef FROM pg_proc WHERE oid=to_regprocedure(obj)) THEN
      RAISE EXCEPTION 'unexpected definer function';
    END IF;
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
      IF has_function_privilege(role_name,obj,'EXECUTE') THEN
        RAISE EXCEPTION 'unexpected DE execute privilege';
      END IF;
    END LOOP;
  END LOOP;
  IF NOT EXISTS(SELECT 1 FROM private.net_de_cycle_policy
       WHERE singleton AND NOT enabled AND authorized_until IS NULL) THEN
    RAISE EXCEPTION 'DE policy must remain disabled';
  END IF;
  IF (SELECT count(*) FROM private.net_de_overture1_reconcile(ARRAY['maint-access1-control.example']))<>1
     OR private.net_de_cycle_claim(6)->>'status'<>'disabled' THEN
    RAISE EXCEPTION 'DE reconciliation or disabled cycle contract failed';
  END IF;
END;
$maint_de$;
"""


def transaction(contents, *, commit=False):
    return ("BEGIN;\nSET LOCAL lock_timeout='5s';\nSET LOCAL statement_timeout='90s';\n"
            "SET LOCAL search_path=public,pg_catalog;\n"
            "SELECT pg_advisory_xact_lock(hashtextextended('sss-maint-access1-staging',0));\n"
            + contents + ("\nCOMMIT;\n" if commit else "\nROLLBACK;\n"))


def rehearse(env, state, files, pending):
    restore = RESTORE.read_text(encoding="utf-8") if state == "missing" else ""
    contents = (restore + "\n" + catalog_guard_sql() + "\n" +
                "\n".join(migration_body(files[x]) for x in pending) + "\n" +
                verify_de_sql())
    query(env, transaction(contents))


def plan_names(output, expected):
    found = re.findall(r"(?<![A-Za-z0-9_])\d{14}_[A-Za-z0-9_-]+\.sql\b", output)
    require(found == expected, "CLI dry run did not list exactly the pending DE files")


def workspace_plan(url, env, history, files, pending, workspace):
    # The only local historical files are fetched from the SAME staging ledger.
    # They are not exported or copied to the repository; no fake placeholders.
    cli_env = {k: v for k, v in env.items() if k in BASE_ENV}
    cli_env.update(SUPABASE_TELEMETRY_DISABLED="1")
    for args, flag in [(["migration","fetch","--help"], "--db-url"),
                       (["db","push","--help"], "--dry-run")]:
        out, err = run(["supabase", *args], cli_env, cwd=workspace, label="CLI help")
        require(flag in out + err, "Pinned CLI missing required flag")
    run(["supabase","init"], cli_env, cwd=workspace, label="CLI init")
    run(["supabase","migration","fetch","--db-url",url], cli_env,
        cwd=workspace, label="Fetch staging migration history")
    directory = workspace / "supabase" / "migrations"
    fetched = list(directory.iterdir())
    versions = []
    for file in fetched:
        match = re.fullmatch(r"(\d{14})(?:_[A-Za-z0-9_-]+)?\.sql", file.name)
        require(file.is_file() and not file.is_symlink() and match is not None,
                "Unexpected file in fetched history")
        versions.append(match.group(1))
    require(len(versions) == len(set(versions)) and set(versions) == set(history),
            "Fetched migration versions differ from staging ledger")
    for name in pending:
        path = directory / name
        require(not path.exists(), "Candidate version already in fetched workspace")
        path.write_bytes(files[name])
    require(ledger(env) == history, "Staging history changed during plan")
    if pending:
        out, err = run(["supabase","db","push","--db-url",url,"--dry-run"],
                       cli_env, cwd=workspace, label="Selective CLI dry run")
        plan_names(out + "\n" + err, pending)
    require(ledger(env) == history, "Dry run or concurrent activity changed ledger")
    return cli_env


def hosted_intent(mode, approval):
    """Manual APPLY and explicit owner commands only. Push is PLAN only."""
    require(os.environ.get("GITHUB_REF") == "refs/heads/main"
            and os.environ.get("GITHUB_REPOSITORY") == "ctimaru/steel-sales-ai",
            "Hosted runner must use trusted main")
    event = os.environ.get("GITHUB_EVENT_NAME")
    if event == "issue_comment":
        (command_mode, command_approval, requested, digest), _ = owner_command()
        require((mode,approval)==(command_mode,command_approval)
                and os.environ.get("MAINT_REQUESTED_SHA")==requested
                and os.environ.get("MAINT_APPROVED_MANIFEST","")==digest,
                "Validated owner command differs from runner inputs")
        return
    if event == "workflow_dispatch":
        require((mode, approval) in {("plan","SSS_STAGING_PLAN"),
                                     ("apply","SSS_STAGING_APPLY_REVIEWED")},
                "Mode-specific approval required")
        return
    require(event == "push" and os.environ.get("GITHUB_REF_PROTECTED") == "true"
            and mode == "plan" and approval == "SSS_STAGING_PLAN_ON_PROTECTED_MAIN"
            and not os.environ.get("MAINT_APPROVED_MANIFEST")
            and not os.environ.get("MAINT_REQUESTED_SHA"),
            "Automatic execution is restricted to read-only PLAN on protected main")


def revalidate_owner_command(sha,mode,*,full_gate=False):
    if os.environ.get("GITHUB_EVENT_NAME")=="issue_comment":
        # Import only at execution time; candidate imports this module for the
        # shared file and intent contract. GitHub API uses a separate filtered env.
        from net_de_maintenance_candidate import current_owner_command
        current_owner_command(sha,mode,full_gate=full_gate)


def main(ca_directory):
    mode = os.environ.get("MAINT_MODE", "")
    approval = os.environ.get("MAINT_APPROVAL", "")
    sha = os.environ.get("MAINT_CANDIDATE_SHA", "")
    hosted_intent(mode, approval)
    if os.environ.get("GITHUB_EVENT_NAME")=="issue_comment":
        require(sha==os.environ.get("MAINT_REQUESTED_SHA"),
                "Owner command candidate differs")
    files = candidate_files(Path(os.environ["MAINT_CANDIDATE_DIR"]))
    tooling_sha, cli_version = trusted_tooling()
    operator_ca=os.environ.get("STAGING_READY1_DB_CA_PEM","")
    ca=configured_ca(ca_directory,operator_ca)
    digest = manifest(files, sha, tooling_sha, cli_version, hashlib.sha256(ca.read_bytes()).hexdigest())
    if mode == "apply":
        require(os.environ.get("MAINT_APPROVED_MANIFEST") == digest
                and os.environ.get("MAINT_REVIEW_GATE") == "passed",
                "Apply requires exact reviewed candidate and approved plan hash")
    revalidate_owner_command(sha,mode,full_gate=True)
    url, env = connection(os.environ.get("STAGING_READY1_DB_URL", ""),ca)
    print("STAGING_CA_SOURCE="+("configured" if operator_ca else "supabase-bundled"),flush=True)
    require(read_json(env, "SELECT to_jsonb(current_database()='postgres' AND session_user='postgres' "
                      "AND NOT pg_is_in_recovery());", label="Staging identity/TLS connection") is True,
            "Unexpected staging database role/identity")
    print("STAGING_IDENTITY=PASS",flush=True)
    history = ledger(env)
    print("STAGING_LEDGER=PASS",flush=True)
    pending = pending_files(history)
    state = catalog_state(env)
    require(state != "missing" or len(pending) == 2,
            "Installed DE migration with missing prerequisites")
    print("STAGING_ACCESS=PASS")
    print("CATALOG_STATE=" + state)
    print("MANIFEST_SHA256=" + digest)
    print("CANDIDATE_SHA=" + sha)
    print("TOOLING_SHA=" + tooling_sha)
    print("CLI_VERSION=" + cli_version)
    print("PENDING_MIGRATIONS=" + json.dumps(pending))
    with tempfile.TemporaryDirectory(prefix="sss-stage-maint-") as tmp:
        workspace = Path(tmp)
        cli_env = workspace_plan(url, env, history, files, pending, workspace)
        print("SELECTIVE_PLAN=PASS")
        if mode == "plan":
            print("READ_ONLY_COMPLETE=1")
            return
        # Apply is always preceded by a transactional rehearsal and readback.
        require(ledger(env) == history and catalog_state(env) == state,
                "Staging changed before rehearsal")
        revalidate_owner_command(sha,mode)
        rehearse(env, state, files, pending)
        require(ledger(env) == history and catalog_state(env) == state,
                "Rehearsal did not roll back cleanly")
        print("ROLLBACK_REHEARSAL=PASS")
        if state == "missing":
            revalidate_owner_command(sha,mode,full_gate=True)
            query(env, transaction(RESTORE.read_text(encoding="utf-8") +
                                   "\n" + catalog_guard_sql(), commit=True))
            require(catalog_state(env) == "restored", "Staging repair readback failed")
        require(ledger(env) == history, "Staging history changed before migration apply")
        if pending:
            out, err = run(["supabase","db","push","--db-url",url,"--dry-run"],
                           cli_env, cwd=workspace, label="Final selective CLI dry run")
            plan_names(out + "\n" + err, pending)
            require(ledger(env) == history, "Staging ledger drift; stop")
            revalidate_owner_command(sha,mode,full_gate=True)
            run(["supabase","db","push","--db-url",url,"--yes"], cli_env,
                cwd=workspace, timeout=240, label="Selective DE migration apply")
        expected = dict(history)
        for f in pending:
            version, name = f[:-4].split("_", 1)
            expected[version] = name
        require(ledger(env) == expected, "Unexpected migration ledger change; inspect before retry")
        require(catalog_state(env) == "restored", "Staging catalog drift")
        query(env, transaction(verify_de_sql()))
        print("STAGING_DE_MIGRATIONS=VERIFIED")
        print("PUBLISHER=DISABLED; PROD_WRITES=0")


if __name__ == "__main__":
    try:
        with tempfile.TemporaryDirectory(prefix="sss-stage-ca-") as directory:
            main(Path(directory))
    except (RuntimeError, ValueError, OSError, KeyError) as err:
        # Only messages authored here; never dump traceback or CLI outputs.
        print("MAINT_ACCESS1_STOP=" + (str(err) if isinstance(err, RuntimeError) else
                                      "invalid input, connection or file; no raw details"))
        raise SystemExit(1) from None
