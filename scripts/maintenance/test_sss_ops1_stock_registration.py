"""Disposable PostgreSQL 17 + pinned CLI qualification. Never accepts hosted input."""
import hashlib
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import sss_ops1_runner as m
import sss_ops1_stock_adapter as a


class StockRegistration(unittest.TestCase):
    def test_dispatch_isolated(self):
        self.assertEqual(m.versions_for(a.BATCH), a.VERSIONS)
        owner = dict(login=m.OWNER, id=m.OWNER_ID)
        sha = "a"*40
        env = dict(GITHUB_EVENT_NAME="workflow_dispatch", GITHUB_REF="refs/heads/main",
                   GITHUB_REF_PROTECTED="true", GITHUB_REPOSITORY=m.REPO,
                   GITHUB_ACTOR=m.OWNER, GITHUB_ACTOR_ID=str(m.OWNER_ID),
                   GITHUB_TRIGGERING_ACTOR=m.OWNER, GITHUB_RUN_ATTEMPT="1",
                   GITHUB_WORKFLOW_REF=f"{m.REPO}/{a.DISPATCH_WORKFLOW}@refs/heads/main",
                   GITHUB_SHA=sha, GITHUB_WORKFLOW_SHA=sha, GITHUB_RUN_ID="42")
        event = dict(repository=dict(full_name=m.REPO,default_branch="main",owner=owner),
                     sender=owner,ref="main",inputs=dict(operation="plan",batch=a.BATCH,plan_run_id=""))
        cmd = m.dispatch_command(env,event)
        self.assertEqual((cmd["target"],cmd["sha"],cmd["_authorization"]),("staging",a.SOURCE_SHA,a.DISPATCH_AUTH))
        a.authorize(cmd)
        for k,v in (("GITHUB_REF","refs/heads/other"),("GITHUB_RUN_ATTEMPT","2"),("GITHUB_ACTOR","other"),
                    ("GITHUB_WORKFLOW_REF",f"{m.REPO}/{m.DISPATCH_WORKFLOW}@refs/heads/main")):
            with self.assertRaises(RuntimeError):m.dispatch_command({**env,k:v},event)
        for inputs in ({**event["inputs"],"target":"production"},{**event["inputs"],"batch":"commercial-1676"},
                       {**event["inputs"],"operation":"apply","plan_run_id":"42"}):
            with self.assertRaises(RuntimeError):m.dispatch_command(env,{**event,"inputs":inputs})
        with self.assertRaises(RuntimeError):m.parse_command(f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA}")
        with self.assertRaises(RuntimeError):m.parse_command(f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA} 43")
        applied=m.dispatch_command(env,{**event,"inputs":dict(operation="apply",batch=a.BATCH,plan_run_id="41")})
        self.assertEqual(applied["plan_run"],41)


# A deliberately minimal synthetic dependency fixture; source CI, not this
# fixture, proves actual Company Auth and browser behavior.
BASELINE = """
create role anon nologin;
create role authenticated nologin;
create role service_role nologin;
create schema auth;
create schema private;
create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table public.organizations(id uuid primary key);
create table public.network_companies(id uuid primary key,publication_status text,archived_at timestamptz);
create table public.organization_memberships(organization_id uuid,user_id uuid,status text,role text);
create table public.organization_network_company_links(organization_id uuid,network_company_id uuid,link_status text);
create table public.network_company_claims(organization_id uuid,network_company_id uuid,status text);
create function private.m7_user_can_manage_network_company(uuid,uuid) returns boolean language sql stable as $$ select false $$;
create function private.netux11_require_active_company(uuid) returns boolean language sql stable as $$ select false $$;
"""


@unittest.skipUnless(os.environ.get("STOCK_OPS1_LOCAL_TEST")=="1","Disposable CI PostgreSQL only")
class LocalStockCLI(unittest.TestCase):
    def test_exact_three_versions(self):
        # Hardcoded localhost service; no environment-supplied DB URI or secrets.
        url="postgresql://postgres:local_test_only@127.0.0.1:5432/postgres?sslmode=disable"
        cli={k:os.environ[k] for k in m.BASE_ENV if k in os.environ}
        cli["SUPABASE_TELEMETRY_DISABLED"]="1"
        env={**cli,"PGHOST":"127.0.0.1","PGPORT":"5432","PGUSER":"postgres",
             "PGPASSWORD":"local_test_only","PGDATABASE":"postgres","PGSSLMODE":"disable"}
        ver,_=m.run(["supabase","--version"],cli,label="Stock local CLI version")
        self.assertEqual(ver.strip(),m.CLI_VERSION)
        self.assertEqual(m.query(env,"select (to_regnamespace('supabase_migrations') is null and to_regnamespace('private') is null)::text;"),"true")
        src=m.ROOT/".stock-source"
        commit,_=m.run(["git","rev-parse","HEAD"],cli,cwd=src,label="Stock exact source")
        self.assertEqual(commit.strip(),a.SOURCE_SHA)
        files={}
        for canonical,source,blob in a.SOURCES:
            data=(src/"supabase"/"migrations"/source).read_bytes()
            self.assertEqual(hashlib.sha1(f"blob {len(data)}\0".encode()+data).hexdigest(),blob)
            files[canonical]=data
        cmd=dict(batch=a.BATCH,target="staging",sha=a.SOURCE_SHA,_authorization=a.DISPATCH_AUTH,mode="apply")
        with tempfile.TemporaryDirectory(prefix="ops1-stock-local-") as d:
            root=Path(d);baseline=root/"baseline";baseline.mkdir();work=root/"workspace";work.mkdir()
            m.run(["supabase","init"],cli,cwd=baseline,label="Stock local init")
            m.run(["supabase","migration","new","stock_fixture"],cli,cwd=baseline,label="Stock local baseline")
            b=next((baseline/"supabase"/"migrations").glob("*_stock_fixture.sql"))
            b.write_text(BASELINE)
            m.run(["supabase","db","push","--db-url",url,"--yes"],cli,cwd=baseline,label="Stock synthetic baseline push")
            history=m.ledger(env)
            self.assertEqual(history,{b.name[:14]:"stock_fixture"})
            # Fixture fingerprints differ deliberately from real staging.
            # Only the test process substitutes them; hosted code never does.
            fixture=m.read_json(env,a.catalog_sql(False))["dependencies"]
            with patch.object(a,"DEPS",fixture):
                before=a.state(env,history,cmd,m.read_json)
                pending=m.pending_files(files,history)
                a.expected_pending(cmd,history,pending)
                planned=m.selective_workspace(url,env,history,files,pending,work)
                self.assertEqual(m.ledger(env),history)
                expected=a.rehearse(env,history,files,pending,before,cmd,m.query,m.read_json,m.ledger)
                self.assertEqual(m.ledger(env),history)
                m.run(["supabase","db","push","--db-url",url,"--include-all","--yes"],planned,cwd=work,label="Stock local exact APPLY")
                final=m.ledger(env)
                self.assertEqual(final,{**history,**{n[:14]:n[15:-4] for n in a.FILES}})
                a.preserve(expected,a.state(env,final,cmd,m.read_json))
                self.assertEqual(m.pending_files(files,final),[])
                with self.assertRaises(RuntimeError):a.expected_pending(cmd,final,[])
        print("SSS_OPS1 STOCK LOCAL PASS: exact three source blobs, rollback, selective CLI, canonical versions, ten routines, two closed tables, guard, no replay")


if __name__=="__main__":unittest.main()
