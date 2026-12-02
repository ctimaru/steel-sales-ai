#!/usr/bin/env python3
"""AGENTS1.C3.B5.2: selective staging DRY RUN only, no apply.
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
    with tempfile.TemporaryDirectory(prefix='ags-staging-plan-') as name:
        work = pathlib.Path(name)
        guard_path = work / 'target_guard.py'
        guard_path.write_bytes(guard)
        try:
            verified_url = runpy.run_path(str(guard_path))['verify_target'](STAGING, 'plan', os.environ['STAGING_READY1_DB_URL'])
        except Exception:
            raise RuntimeError('Staging target guard rejected the connection') from None
        # No auth tokens or unrelated service secrets are forwarded to tools.
        env = {k: v for k, v in os.environ.items() if k in ('PATH', 'HOME', 'USER', 'TMPDIR', 'LANG', 'LC_ALL', 'SYSTEMROOT', 'SSL_CERT_FILE', 'SSL_CERT_DIR')}
        env['NO_COLOR'] = '1'
        # Fail closed if installed CLI does not support the exact documented options.
        ver, _ = run(['supabase', '--version'], 'CLI version', work, env)
        require(re.search(rb'\b2\.122\.0\b', ver), 'Expected reviewed CLI version 2.122.0')
        for args, flags in ((['supabase', 'migration', 'fetch', '--help'], ('--db-url',)),
                            (['supabase', 'db', 'push', '--help'], ('--db-url', '--dry-run', '--include-all'))):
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
        require(not (before & VERSIONS), 'At least one target already exists; reconcile instead of applying again')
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
        print(f'STAGING PLAN PASS: {len(before)} existing versions; exactly {len(names)} pending:')
        for item in names:
            print('  ' + item)
        print('DRY RUN ONLY. No migration application, no ledger repair, no deploy.')
    return 0


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except RuntimeError as err:
        print('STAGING PLAN BLOCKED: ' + str(err), file=sys.stderr)
        raise SystemExit(1) from None
    except Exception:
        print('STAGING PLAN BLOCKED: unexpected failure (details withheld)', file=sys.stderr)
        raise SystemExit(1) from None
