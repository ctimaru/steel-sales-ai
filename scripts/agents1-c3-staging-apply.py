#!/usr/bin/env python3
"""AGENTS1.C3.B5.2: explicitly authorized selective staging application.
Requires verified backup/maintenance freeze and the unchanged successful plan.
Run in the authorized maintenance clone after fetching the pinned commits.
The existing STAGING_READY1_DB_URL must be supplied privately by that runner.
Never paste credentials in chat. Do not run with shell tracing.
"""
import hashlib
import os
import pathlib
import re
import runpy
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import parse_qs, unquote, urlsplit

STAGING = 'lwrrrphakpbjhbzljqhn'
PLAN_RUN = '46904270108'
BASELINE_COUNT = 455
BASELINE_MD5 = '323e92a18019de65251744bc9bf14710'
CANDIDATE = '0d19ee45c4c74c69f02fef2d94e380cc949b326c'
MANIFEST = (
    ('b89c462682a91f5a08846fd6bcdf2d0b7a16caa3', '20261018210526_netlaunch5e_fix_authenticated_browse_rpc_permissions.sql', '0721d7479784361aabf4cf05945bc395d147c0e6'),
    ('939d3c0828231c230d6f9ee85d1766f41f5c732e', '20261029165849_calc_dist4_saved_bill_management.sql', '9692dc6b61220b9b756b71b368bc1397714ea629'),
    (CANDIDATE, '20261202124930_agents1_c3b2_service_persistence.sql', '30d152dc2c2039d589d17df442a6e9e1c10d184f'),
    (CANDIDATE, '20261202130838_agents1_c3b3_service_workspace.sql', 'd2cec801d77c6152fe5852e83a583cd18afd129c'),
)
EXPECTED = [name for _, name, _ in MANIFEST]
VERSIONS = {name.split('_', 1)[0] for name in EXPECTED}
FILENAME = re.compile(r'(?<![A-Za-z0-9_])\d{14}_[A-Za-z0-9_.-]+\.sql\b')


def require(condition, label):
    if not condition:
        raise RuntimeError(label)


def run(args, label, cwd=None, env=None):
    # Capture output; never print raw CLI logs, SQL, connection strings or exceptions.
    try:
        p = subprocess.run(args, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                           timeout=600, check=False)
    except (OSError, subprocess.TimeoutExpired):
        raise RuntimeError(label + ': execution unavailable or timeout') from None
    require(p.returncode == 0, label + ': command failed (raw output withheld)')
    return p.stdout, p.stderr


def blob_id(data):
    return hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()


def validate_plan(output):
    found = FILENAME.findall(output)
    require(found == EXPECTED, 'Unexpected CLI migration plan (must list exactly four canonical files, in order)')
    return found


def main():
    os.umask(0o077)
    require(os.environ.get('STAGING_APPLY_CONFIRM') == 'true', 'Owner must confirm backup and exclusive maintenance window')
    require(os.environ.get('STAGING_APPLY_PLAN_RUN') == PLAN_RUN, 'Expected successful dry-run identifier')
    backup = os.environ.get('STAGING_APPLY_BACKUP_REF', '')
    require(re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._:/ +TZ-]{5,100}', backup), 'Record the verified staging backup timestamp or ID')
    print('Owner confirmed staging backup and exclusive maintenance window; backup reference withheld.')
    for exe in ('git', 'supabase', 'psql'):
        require(shutil.which(exe), f'Missing {exe}; use the authorized maintenance runner')
    require(os.environ.get('STAGING_READY1_DB_URL'), 'Staging runner credential unavailable')
    repo = pathlib.Path(run(['git', 'rev-parse', '--show-toplevel'], 'Git worktree')[0].decode().strip())
    require(repo.is_dir(), 'Invalid repository')
    url = run(['git', 'remote', 'get-url', 'origin'], 'Repository origin', repo)[0].decode().strip()
    require(url.rstrip('/').removesuffix('.git') in ('https://github.com/ctimaru/steel-sales-ai', 'git@github.com:ctimaru/steel-sales-ai', 'ssh://git@github.com/ctimaru/steel-sales-ai'), 'Wrong repository')
    # Retrieve only exact candidate blobs, without checking out or modifying a branch.
    data = {}
    for commit, filename, expected_blob in MANIFEST:
        content, _ = run(['git', 'show', commit + ':supabase/migrations/' + filename], 'Read pinned migration ' + filename, repo)
        require(blob_id(content) == expected_blob, 'Blob mismatch: ' + filename)
        data[filename] = content
    # The guard is from the exact candidate, not an arbitrary local branch.
    guard, _ = run(['git', 'show', CANDIDATE + ':scripts/staging-ready1-target-guard.py'], 'Read target guard', repo)
    with tempfile.TemporaryDirectory(prefix='ags-staging-apply-') as name:
        work = pathlib.Path(name)
        guard_path = work / 'target_guard.py'
        guard_path.write_bytes(guard)
        try:
            verified_url = runpy.run_path(str(guard_path))['verify_target'](STAGING, 'apply', os.environ['STAGING_READY1_DB_URL'])
        except Exception:
            raise RuntimeError('Staging target guard rejected the connection') from None
        # No auth tokens or unrelated service secrets are forwarded to tools.
        env = {k: v for k, v in os.environ.items() if k in ('PATH', 'HOME', 'USER', 'TMPDIR', 'LANG', 'LC_ALL', 'SYSTEMROOT', 'SSL_CERT_FILE', 'SSL_CERT_DIR')}
        env['NO_COLOR'] = '1'
        # Fail closed if installed CLI does not support the exact documented options.
        ver, _ = run(['supabase', '--version'], 'CLI version', work, env)
        require(re.search(rb'\b2\.122\.0\b', ver), 'Expected reviewed CLI version 2.122.0')
        for args, flags in ((['supabase', 'migration', 'fetch', '--help'], ('--db-url',)),
                            (['supabase', 'db', 'push', '--help'], ('--db-url', '--dry-run', '--include-all', '--yes'))):
            a, b = run(args, 'CLI help', work, env)
            require(all(flag.encode() in a+b for flag in flags), 'Required CLI flag missing')
        # Require encrypted direct/session-pooler access, not transaction pooling.
        parsed = urlsplit(verified_url)
        require(parsed.port == 5432, 'Use the authorized direct/session pooler connection on port 5432')
        sslmode = parse_qs(parsed.query).get('sslmode', ['require'])[0]
        require(sslmode in ('require', 'verify-ca', 'verify-full'), 'TLS is required')
        if not parsed.query:
            verified_url += '?sslmode=require'
        # Read the ledger via a read-only session; credentials stay in the private runner environment.
        pg_env = dict(env, PGHOST=parsed.hostname, PGPORT=str(parsed.port),
                      PGUSER=unquote(parsed.username), PGPASSWORD=unquote(parsed.password),
                      PGDATABASE='postgres', PGSSLMODE=sslmode,
                      PGOPTIONS='-c default_transaction_read_only=on')
        def read_versions():
            output, _ = run(['psql', '-XAt', '-v', 'ON_ERROR_STOP=1', '-c',
                'SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;'], 'Read staging ledger', work, pg_env)
            versions = output.decode().splitlines()
            require(versions and len(versions) == len(set(versions)) and all(re.fullmatch(r'\d{14}', x) for x in versions), 'Invalid staging ledger')
            return set(versions)
        before = read_versions()
        require(len(before) == BASELINE_COUNT and hashlib.md5(','.join(sorted(before)).encode()).hexdigest() == BASELINE_MD5, 'Staging ledger differs from successful dry-run; reconcile first')
        require(not (before & VERSIONS), 'At least one target already exists; reconcile instead of applying again')
        def query(sql, label):
            out, _ = run(['psql', '-XAt', '-v', 'ON_ERROR_STOP=1', '-c', sql], label, work, pg_env)
            return out.decode().strip()

        require(query("""
          SELECT to_regnamespace('industrial_service_private') IS NULL
            AND NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
              WHERE n.nspname='public' AND p.proname LIKE 'ags_service_%')
            AND to_regclass('public.buyer_distintas') IS NOT NULL
            AND to_regclass('public.buyer_distinta_lines') IS NOT NULL
            AND to_regclass('public.organizations') IS NOT NULL
            AND to_regclass('public.network_companies') IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
              AND table_name='buyer_distintas' AND column_name='archived_at')
            AND to_regprocedure('private.netlaunch4b_browse_page_impl(uuid,text,text,text,text,text,text,integer,integer)') IS NOT NULL;
        """, 'Staging schema preflight') == 't', 'Unexpected staging schema drift')
        run(['supabase', 'init'], 'Initialize temporary local workspace', work, env)
        run(['supabase', 'migration', 'fetch', '--db-url', verified_url], 'Fetch staging migration history', work, env)
        folder = work / 'supabase' / 'migrations'
        require(folder.is_dir(), 'Fetched migration directory missing')
        files = list(folder.iterdir())
        require(all(p.is_file() and not p.is_symlink() and re.fullmatch(r'\d{14}_[A-Za-z0-9_.-]+\.sql', p.name) for p in files), 'Unexpected fetched migration entries')
        fetched = [p.name.split('_', 1)[0] for p in files]
        require(len(fetched) == len(before) and set(fetched) == before, 'Fetched history does not exactly match the staging ledger')
        for filename, content in data.items():
            target = folder / filename
            require(not target.exists(), 'Target filename unexpectedly present')
            target.write_bytes(content)
        require(read_versions() == before, 'Staging ledger changed during planning; stop')
        stdout, stderr = run(['supabase', 'db', 'push', '--db-url', verified_url, '--include-all', '--dry-run'], 'Selective Supabase dry-run', work, env)
        names = validate_plan((stdout + b'\n' + stderr).decode(errors='replace'))
        require(read_versions() == before, 'Staging ledger changed during dry-run; stop')
        print('Revalidated exact four-file dry-run on unchanged staging ledger.')
        require(read_versions() == before, 'Staging ledger changed immediately before application')
        try:
            run(['supabase', 'db', 'push', '--db-url', verified_url, '--include-all', '--yes'], 'Apply exact staging migration set', work, env)
        except RuntimeError:
            try:
                after = read_versions()
                print('APPLY ERROR: target versions recorded: ' + str(len(after & VERSIONS)) + '/4; no automatic retry.')
                print('Unexpected version delta: ' + str(bool((after - before) - VERSIONS or before - after)))
            except RuntimeError:
                print('APPLY ERROR: ledger readback unavailable; reconcile before retry.')
            raise
        after = read_versions()
        require(after == before | VERSIONS, 'Post-apply ledger delta is not exactly four canonical versions; stop')
        print('LEDGER PASS: ' + str(len(before)) + ' -> ' + str(len(after)) + '; exactly four approved versions added.')
        # Read-only structural checks only; no fixture creation, grants or admissions.
        result = query("""
          WITH tables AS (
            SELECT c.oid,c.relname,c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname='industrial_service_private' AND c.relkind='r'
          ), facades AS (
            SELECT p.* FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='public' AND p.proname LIKE 'ags_service_%'
          ), private_functions AS (
            SELECT p.* FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname='industrial_service_private'
          )
          SELECT
            (SELECT count(*)=6 AND array_agg(relname::text ORDER BY relname)=
              ARRAY['offer_revisions','pilot_admissions','recipients','request_lines','requests','source_links'] FROM tables),
            NOT EXISTS (SELECT 1 FROM tables t WHERE NOT t.relrowsecurity OR EXISTS (
              SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) r
              WHERE has_table_privilege(r,t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
                 OR has_any_column_privilege(r,t.oid,'SELECT,INSERT,UPDATE,REFERENCES')
            )),
            NOT EXISTS (SELECT 1 FROM industrial_service_private.pilot_admissions),
            (SELECT count(*)=10 FROM facades),
            NOT EXISTS (SELECT 1 FROM facades p WHERE p.prosecdef OR
              NOT coalesce(p.proconfig @> ARRAY['search_path=""'],false) OR
              NOT has_function_privilege('authenticated',p.oid,'EXECUTE') OR
              has_function_privilege('anon',p.oid,'EXECUTE') OR
              has_function_privilege('service_role',p.oid,'EXECUTE')),
            NOT EXISTS (SELECT 1 FROM private_functions p WHERE
              NOT coalesce(p.proconfig @> ARRAY['search_path=""'],false) OR
              has_function_privilege('anon',p.oid,'EXECUTE') OR
              has_function_privilege('service_role',p.oid,'EXECUTE') OR
              (has_function_privilege('authenticated',p.oid,'EXECUTE') AND p.proname NOT IN
              ('create_request','release_request','buyer_read','processor_read','save_offer','submit_offer',
               'revoke_recipient','buyer_index','candidates','processor_index'))),
            EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(
              'public.netlaunch4b_browse_page(uuid,text,text,text,text,text,text,integer,integer)')
              AND p.prosecdef AND has_function_privilege('authenticated',p.oid,'EXECUTE')
              AND NOT has_function_privilege('anon',p.oid,'EXECUTE')),
            NOT has_function_privilege('authenticated',
              'private.netlaunch4b_browse_page_impl(uuid,text,text,text,text,text,text,integer,integer)','EXECUTE'),
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
              AND table_name='buyer_distintas' AND column_name='archived_at')
            AND EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='buyer_distintas'
              AND policyname='buyer_distintas_owner_metadata_update')
            AND has_column_privilege('authenticated','public.buyer_distintas','title','UPDATE')
            AND has_column_privilege('authenticated','public.buyer_distintas','archived_at','UPDATE')
            AND NOT has_table_privilege('authenticated','public.buyer_distintas','UPDATE,DELETE')
            AND NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema='public'
              AND c.table_name='buyer_distintas' AND c.column_name NOT IN ('title','archived_at')
              AND has_column_privilege('authenticated','public.buyer_distintas',c.column_name,'UPDATE'));
        """, 'Read-only staging ACL and schema verification')
        labels = ('six_tables','rls_no_direct_grants','pilot_empty','ten_facades','facade_acl',
                  'private_function_acl','browse_facade','browse_private_impl','distinta_metadata_only')
        values = result.split('|')
        require(len(values) == len(labels) and all(v in ('t','f','') for v in values), 'Unexpected readback format')
        for label, value in zip(labels, values):
            print(label + ': ' + ('PASS' if value == 't' else 'FAIL'))
        require(all(v == 't' for v in values), 'Post-apply ACL verification failed; leave pilot closed')
        print('STAGING APPLY PASS: 459 versions, six RLS tables, ten invoker facades, zero pilot admissions.')
        print('No application deployment, production migration, admission or external dispatch. Advisors and synthetic acceptance remain required.')
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except RuntimeError as err:
        print('STAGING APPLY BLOCKED: ' + str(err), file=sys.stderr)
        raise SystemExit(1) from None
    except Exception:
        print('STAGING APPLY BLOCKED: unexpected failure (details withheld)', file=sys.stderr)
        raise SystemExit(1) from None
