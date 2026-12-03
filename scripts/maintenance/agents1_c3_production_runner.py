#!/usr/bin/env python3
"""B5.6 operator-only selective Supabase migration plan/apply. No CI or pilot grants."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import quote, unquote, urlsplit

REF = 'ecrafjdummcdfycznitx'
RELEASE = '0ae24823c28f0bb9dc2c9f8bbffd3ec908f321d6'
BASELINE = (698, '1996b7c911842c205aaa7ee34a569a85')
CLI = '2.122.0'
FILES = {
    '20261202124930_agents1_c3b2_service_persistence.sql': ('30d152dc2c2039d589d17df442a6e9c1c10d184f', 'dd3e7ed5a2589df6b5a6fea2fa9e0971c05af5cdc1746394246c32c1a28144c1'),
    '20261202130838_agents1_c3b3_service_workspace.sql': ('d2cec801d77c6152fe5852e83a583cd18afd129c', '39bbdfb5c5ad7ed3d698c63d19b8ef95b3213773d54e7a419e5a5492255f9f94'),
}
TARGETS = {f[:14] for f in FILES}
HISTORICAL = {'20261018210526', '20261029165849'}
NAME = re.compile(r'\d{14}_[A-Za-z0-9_.-]+\.sql')
PLAN_NAME = re.compile(r'(?<![A-Za-z0-9_])\d{14}_[A-Za-z0-9_.-]+\.sql\b')
DEPS = ('organizations', 'buyer_distintas', 'buyer_distinta_lines', 'network_companies',
        'organization_memberships', 'organization_network_company_links', 'network_capabilities',
        'network_company_role_assignments', 'network_company_roles', 'network_facilities',
        'network_facility_capabilities', 'network_saved_companies')
GUARDS = {
    'private.office_write_denied(uuid,text)': 'd5851518531764661916f92dcf713a94',
    'private.pa1_3_require_network_access(uuid)': '0765f51bf7fbd2dadb966a083d9a19aa',
    'public.lr5_account_lifecycle_state()': '57a44c1967180cf87db9b353a4f1c4e8',
}
SHAPE = 'aca3371e6ad04f515af84c1d454c9bea'


def require(ok, message):
    if not ok:
        raise RuntimeError(message)


def target(raw):
    require(raw and raw == raw.strip() and not any(c in raw for c in '\r\n\x00'), 'Invalid production connection')
    try:
        u = urlsplit(raw)
        direct = u.hostname == 'db.' + REF + '.supabase.co' and u.username == 'postgres'
        pool = bool(re.fullmatch(r'[a-z0-9-]+\.pooler\.supabase\.com', u.hostname or '')) and u.username == 'postgres.' + REF
        require(u.scheme in ('postgresql', 'postgres') and (direct or pool) and u.port == 5432 and u.path == '/postgres', 'Wrong target; production direct/session port 5432 required')
        require(u.password and not u.fragment and u.query in ('', 'sslmode=verify-full'), 'Percent-encoded password and verify-full TLS required')
        password = unquote(u.password)
        require(password and not any(c in password for c in '\r\n\x00') and not re.search(r'\[.*password.*\]|<.*password.*>|your_database_password', password, re.I), 'Invalid password placeholder')
        return u.hostname, u.username, password
    except (ValueError, UnicodeError):
        raise RuntimeError('Invalid production connection') from None


def versions(raw):
    vals = raw.splitlines()
    require(vals and len(vals) == len(set(vals)) and all(re.fullmatch(r'\d{14}', x) for x in vals), 'Invalid ledger')
    return set(vals)


def baseline(v):
    require((len(v), hashlib.md5(','.join(sorted(v)).encode()).hexdigest()) == BASELINE, 'Production ledger changed: obtain a fresh reviewed plan')
    require(HISTORICAL <= v and not (v & TARGETS), 'Historical versions or target state changed')


def validate_plan(output):
    require(PLAN_NAME.findall(output) == list(FILES), 'CLI dry-run did not list exactly the two approved files in order')


def validate_bytes(name, data):
    git_blob = hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()
    require((git_blob, hashlib.sha256(data).hexdigest()) == FILES[name], 'Approved migration bytes changed')


def operator(args, env):
    require(not any(env.get(k) for k in ('CI', 'GITHUB_ACTIONS')), 'Production maintenance is operator-only; CI forbidden')
    require(env.get('AGS_PRODUCTION_OPERATOR_ACK') == 'production-maintenance-approved', 'Authorized maintenance operator required')
    require(env.get('AGS_ENCRYPTED_SCRATCH_ACK') == 'encrypted-scratch-confirmed', 'Operator must verify encrypted scratch storage')
    if args.mode == 'apply':
        require(env.get('AGS_PRODUCTION_BACKUP_VERIFIED') == 'verified-restorable-backup' and env.get('AGS_PRODUCTION_WINDOW_ACK') == 'exclusive-migration-window', 'Verified recoverable backup and exclusive migration window required')
        require(bool(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._:/+ TZ-]{5,120}', env.get('AGS_PRODUCTION_BACKUP_REF', ''))), 'Protected backup evidence reference required')
        require(bool(re.fullmatch(r'[0-9a-f]{64}', args.approved_manifest or '')), 'Exact successful plan manifest approval required')


def run(cmd, label, *, cwd=None, env=None, sql=None):
    try:
        p = subprocess.run(cmd, cwd=cwd, env=env, input=sql, stdout=subprocess.PIPE,
                           stderr=subprocess.PIPE, timeout=600, check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise RuntimeError(label + ': execution unavailable or timeout') from None
    require(p.returncode == 0, label + ': failed; raw output withheld')
    return p.stdout, p.stderr


def manifest(v, data):
    payload = {'project': REF, 'release': RELEASE, 'cli': CLI, 'versions': sorted(v),
               'files': [(name, hashlib.sha256(content).hexdigest()) for name, content in data.items()],
               'runner_sha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
    return hashlib.sha256(json.dumps(payload, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


DEPENDENCY_GUARD = (
    "(SELECT md5(string_agg(table_name||':'||column_name||':'||udt_schema||':'||udt_name||':'||is_nullable,',' ORDER BY table_name,column_name)) "
    "FROM information_schema.columns WHERE table_schema='public' AND table_name IN ("
    + ','.join("'" + t + "'" for t in DEPS) + "))='" + SHAPE + "'"
    + ' AND ' + ' AND '.join("md5(pg_get_functiondef(to_regprocedure('" + name + "')))='" + digest + "'" for name,digest in GUARDS.items())
)

PREFLIGHT = """
SELECT to_regnamespace('industrial_service_private') IS NULL
 AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'ags_service_%')
 AND to_regprocedure('private.office_write_denied(uuid,text)') IS NOT NULL
 AND to_regprocedure('private.pa1_3_require_network_access(uuid)') IS NOT NULL
 AND to_regprocedure('public.lr5_account_lifecycle_state()') IS NOT NULL
 AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='buyer_distintas' AND column_name='archived_at')
 AND """ + ' AND '.join("to_regclass('public." + t + "') IS NOT NULL" for t in DEPS) + ' AND ' + DEPENDENCY_GUARD + ';'

POSTCHECK = """
WITH t AS (SELECT c.* FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='industrial_service_private' AND c.relkind='r'),
 f AS (SELECT p.* FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'ags_service_%'),
 priv AS (SELECT p.* FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='industrial_service_private')
SELECT (SELECT array_agg(relname::text ORDER BY relname)=ARRAY['offer_revisions','pilot_admissions','recipients','request_lines','requests','source_links'] FROM t)
 AND NOT EXISTS(SELECT 1 FROM t WHERE NOT relrowsecurity OR EXISTS(SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r WHERE has_table_privilege(r,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(r,t.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
 AND (SELECT count(*)=10 FROM f)
 AND NOT EXISTS(SELECT 1 FROM f WHERE prosecdef OR NOT coalesce(proconfig @> ARRAY['search_path=""'],false) OR NOT has_function_privilege('authenticated',oid,'EXECUTE') OR has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('service_role',oid,'EXECUTE'))
 AND NOT EXISTS(SELECT 1 FROM priv WHERE NOT coalesce(proconfig @> ARRAY['search_path=""'],false) OR has_function_privilege('anon',oid,'EXECUTE') OR has_function_privilege('service_role',oid,'EXECUTE') OR (has_function_privilege('authenticated',oid,'EXECUTE') AND proname NOT IN ('create_request','release_request','buyer_read','processor_read','save_offer','submit_offer','revoke_recipient','buyer_index','candidates','processor_index')))
""" + ' AND ' + ' AND '.join('NOT EXISTS(SELECT 1 FROM industrial_service_private.' + t + ')' for t in ('offer_revisions','pilot_admissions','recipients','request_lines','requests','source_links')) + ' AND ' + DEPENDENCY_GUARD + ';'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=('plan', 'apply'))
    parser.add_argument('--approved-manifest')
    args = parser.parse_args()
    os.umask(0o077)
    operator(args, os.environ)
    host, user, password = target(os.getenv('AGS_PRODUCTION_DB_URL', ''))
    root = Path(os.getenv('AGS_PRODUCTION_WORKDIR', '/nonexistent'))
    require(root.is_absolute() and root.is_dir() and not root.is_symlink() and root.stat().st_uid == os.getuid() and root.stat().st_mode & 0o077 == 0, 'Private encrypted operator directory (0700) required')
    ca = Path(os.getenv('AGS_PRODUCTION_CA_FILE', '/nonexistent'))
    require(ca.is_absolute() and ca.is_file(), 'Approved Supabase CA file required for verify-full')
    require(all(shutil.which(x) for x in ('git','psql','supabase')), 'Use approved operator runner with Git, psql and Supabase CLI')
    base_env = {k: v for k,v in os.environ.items() if k in ('PATH','HOME','USER','LANG','LC_ALL','SSL_CERT_FILE','SSL_CERT_DIR')}
    env = dict(base_env)
    env.update(NO_COLOR='1', PGPASSWORD=password, PGSSLROOTCERT=str(ca), PGSSLMODE='verify-full', PGCONNECT_TIMEOUT='15')
    pg = dict(env, PGHOST=host, PGPORT='5432', PGUSER=user, PGDATABASE='postgres', PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=60000 -c lock_timeout=3000')
    # pgx reads PGPASSWORD; do not put the password into process arguments. Fail closed if CLI cannot connect.
    url = ('postgresql://' + user + '@' + host + ':5432/postgres?sslmode=verify-full&sslrootcert='
           + quote(str(ca), safe='') + '&options=' + quote('-c lock_timeout=3000 -c statement_timeout=120000', safe=''))
    repo = Path(run(['git','rev-parse','--show-toplevel'],'Repository root',env=base_env)[0].decode().strip())
    origin = run(['git','remote','get-url','origin'],'Repository origin',cwd=repo,env=base_env)[0].decode().strip().removesuffix('.git')
    require(origin in ('https://github.com/ctimaru/steel-sales-ai','git@github.com:ctimaru/steel-sales-ai','ssh://git@github.com/ctimaru/steel-sales-ai'), 'Wrong repository')
    data = {}
    for name in FILES:
        content = run(['git','show',RELEASE+':supabase/migrations/'+name],'Read pinned migration',cwd=repo,env=base_env)[0]
        validate_bytes(name, content)
        data[name] = content
    with tempfile.TemporaryDirectory(prefix='ags-b56-',dir=root) as tmp:
        work = Path(tmp)
        def cli(args, label):
            out, err = run(['supabase',*args],label,cwd=work,env=env)
            return (out+b'\n'+err).decode(errors='replace')
        def query(sql):
            return run(['psql','-XAt','-v','ON_ERROR_STOP=1','-c',sql],'Read-only production catalog',cwd=work,env=pg)[0].decode().strip()
        def ledger():
            return versions(query('SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;'))
        require(re.search(r'\b'+re.escape(CLI)+r'\b',cli(['--version'],'CLI version')), 'Unexpected CLI version')
        for command, flags in ((['migration','fetch','--help'],('--db-url',)),(['db','push','--help'],('--db-url','--dry-run','--include-all','--yes'))):
            help_text = cli(command,'CLI capabilities')
            require(all(f in help_text for f in flags),'Missing reviewed CLI option')
        before = ledger()
        baseline(before)
        require(query(PREFLIGHT)=='t','Unexpected production schema drift')
        cli(['init'],'Initialize isolated workspace')
        cli(['migration','fetch','--db-url',url],'Fetch history into encrypted scratch')
        folder = work/'supabase'/'migrations'
        require(folder.is_dir() and not folder.is_symlink(),'Missing history directory')
        history = list(folder.iterdir())
        require(all(p.is_file() and not p.is_symlink() and NAME.fullmatch(p.name) for p in history),'Unexpected history filename')
        require(len(history)==len(before) and {p.name[:14] for p in history}==before,'Fetched history differs from live ledger')
        for name, content in data.items():
            with (folder/name).open('xb') as f:
                f.write(content)
        require(ledger()==before,'Ledger changed during preparation')
        validate_plan(cli(['db','push','--db-url',url,'--include-all','--dry-run'],'Selective CLI dry-run'))
        require(ledger()==before and query(PREFLIGHT)=='t','Production changed during dry-run')
        approved = manifest(before,data)
        print('PLAN PASS: 698 existing versions; exactly two approved pending files; manifest='+approved)
        if args.mode=='plan':
            print('PLAN ONLY: no migrations applied; service remains disabled.')
            return
        require(args.approved_manifest==approved,'Approved manifest does not match the fresh dry-run')
        require(ledger()==before and query(PREFLIGHT)=='t','Production changed before apply')
        try:
            cli(['db','push','--db-url',url,'--include-all','--yes'],'Apply exact two migrations')
        except RuntimeError:
            try:
                after=ledger()
                print('APPLY FAILED: approved versions present='+str(len(after&TARGETS))+'/2; unexpected delta='+str(bool((after-before)-TARGETS or before-after)))
            except RuntimeError:
                print('APPLY FAILED: ledger readback unavailable')
            raise
        require(ledger()==before|TARGETS,'Unexpected post-apply ledger; stop and reconcile')
        require(query(POSTCHECK)=='t','Post-apply RLS/ACL or empty service schema check failed; keep service disabled')
        print('APPLY PASS: 698 -> 700 versions; 6 empty RLS tables; 10 guarded invoker facades; no admissions. B5.7 independent checks still required.')


if __name__ == '__main__':
    try:
        main()
    except RuntimeError as err:
        print('B5.6 BLOCKED: '+str(err),file=sys.stderr)
        raise SystemExit(1) from None
    except Exception:
        print('B5.6 BLOCKED: unexpected failure (details withheld)',file=sys.stderr)
        raise SystemExit(1) from None
