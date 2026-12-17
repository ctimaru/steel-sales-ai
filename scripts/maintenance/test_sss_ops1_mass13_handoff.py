import copy
from datetime import datetime, timedelta, timezone
import hashlib
import io
import json
import os
from pathlib import Path
import tempfile
from unittest.mock import patch
from zipfile import ZipFile
import unittest

import sss_ops1_runner as ops
import sss_ops1_mass13_handoff as handoff
from test_sss_ops1_autofeed5_adapter import catalog
from sss_ops1_mass13_handoff import feed

NOW=datetime(2026,12,8,14,0,tzinfo=timezone.utc)
ORIGINAL_TOOLING="7e32213ad0cfd0d1801f76fcfb7f0afd6be5ed0b"
TOOLING="b"*40
OWNER={"login":ops.OWNER,"id":ops.OWNER_ID}
REPO={"full_name":ops.REPO,"default_branch":"main","owner":OWNER}
ORIGINAL="c"*64
MANIFEST="d"*64
HISTORY={feed.RECOVERY_VERSION:feed.RECOVERY_NAME, feed.PHASE1_VERSION:feed.PHASE1_NAME}
ENV=dict(GITHUB_EVENT_NAME="workflow_dispatch",GITHUB_REF="refs/heads/main",GITHUB_REF_PROTECTED="true",
         GITHUB_REPOSITORY=ops.REPO,GITHUB_ACTOR=ops.OWNER,GITHUB_ACTOR_ID=str(ops.OWNER_ID),
         GITHUB_TRIGGERING_ACTOR=ops.OWNER,GITHUB_RUN_ATTEMPT="1",
         GITHUB_WORKFLOW_REF=f"{ops.REPO}/{handoff.WORKFLOW}@refs/heads/main",
         GITHUB_SHA=TOOLING,GITHUB_WORKFLOW_SHA=TOOLING,GITHUB_RUN_ID="456")


def event(mode="plan",**kwargs):
    return dict(ref="main",repository=REPO,sender=OWNER,inputs={"operation":mode,**kwargs})


def workflow_run(id, path, sha, **kwargs):
    return dict(id=id,path=path,head_branch="main",head_sha=sha,event="workflow_dispatch",run_attempt=1,
                actor=OWNER,triggering_actor=OWNER,repository=REPO,head_repository=REPO,
                status="completed",conclusion="success",created_at=(NOW-timedelta(days=2)).isoformat()) | kwargs


def archive_fixture(receipt_override=None, *, extra=False, content=None):
    receipt=dict(schema=1,run_id=123,tooling=ORIGINAL_TOOLING,mode="apply",target="staging",batch=handoff.BATCH,
                 sha=handoff.SHA,manifest=MANIFEST,result="verified",pending=[handoff.VERSION],
                 versions=[handoff.VERSION],history_count=489,authorization=ops.DISPATCH_AUTH,
                 created_at=(NOW-timedelta(days=2)+timedelta(seconds=30)).isoformat()) | (receipt_override or {})
    buf=io.BytesIO()
    with ZipFile(buf, "w") as z:
        z.writestr("receipt.json",json.dumps(receipt if content is None else content))
        if extra:z.writestr("unexpected.txt","")
    raw=buf.getvalue()
    record=dict(receipt=receipt, artifact_id=987, expires_at=(NOW+timedelta(days=5)).isoformat(),
                archive_digest="sha256:"+hashlib.sha256(raw).hexdigest(),archive_size=len(raw),
                sql_sha256=feed.PHASE1_DIGEST)
    art=dict(id=record["artifact_id"],name=ops.ARTIFACT,digest=record["archive_digest"],
             expires_at=record["expires_at"],size_in_bytes=record["archive_size"],expired=False,
             workflow_run={"id":123,"head_sha":ORIGINAL_TOOLING})
    live=workflow_run(123,ops.DISPATCH_WORKFLOW,ORIGINAL_TOOLING,workflow_id=handoff.STAGING_WORKFLOW_ID)
    return record, live, dict(total_count=1,artifacts=[art]), raw


class HandoffEvidence(unittest.TestCase):
    def test_owner_production_route_scope_is_fixed(self):
        self.assertEqual(handoff.dispatch_command(ENV,event()),dict(mode="plan",target="production",batch=handoff.BATCH,
                            sha=handoff.SHA,run_id=456,tooling=TOOLING,plan_run=None))
        self.assertEqual(handoff.dispatch_command(ENV,event("apply",plan_run_id="123"))["plan_run"],123)
        for bad in [event("apply"),event("apply",plan_run_id="456"),event("apply",plan_run_id="123\n"),
                    event("apply",plan_run_id=123),event("plan",plan_run_id="123"),
                    event(batch=feed.RECOVERY),event(staging_run_id=123),event(target="staging"),event(sha=handoff.SHA),
                    event()|{"sender":OWNER|{"id":999}},event()|{"repository":REPO|{"default_branch":"other"}}]:
            with self.subTest(bad=bad), self.assertRaises(RuntimeError):handoff.dispatch_command(ENV,bad)
        for field in ("GITHUB_ACTOR_ID","GITHUB_WORKFLOW_REF","GITHUB_REF_PROTECTED","GITHUB_RUN_ATTEMPT","GITHUB_WORKFLOW_SHA"):
            with self.subTest(field=field), self.assertRaises(RuntimeError):handoff.dispatch_command(ENV|{field:"bad"},event())

    def test_old_staging_apply_is_installation_proof_not_fresh_authorization(self):
        record,live,meta,raw=archive_fixture()
        original=handoff.verify_original(record,live,meta,raw,now=NOW)
        self.assertRegex(original,r"^[a-f0-9]{64}$")
        self.assertNotEqual(record["receipt"]["tooling"],TOOLING)
        for bad in ({"workflow_id":445551952},{"event":"issue_comment"},{"path":handoff.WORKFLOW},
                    {"head_sha":TOOLING},{"run_attempt":2},{"actor":OWNER|{"id":999}},
                    {"triggering_actor":OWNER|{"id":999}},{"conclusion":"failure"}):
            with self.subTest(bad=bad), self.assertRaises(RuntimeError):handoff.verify_original(record,live|bad,meta,raw,now=NOW)
        for bad in ({"pending":[]},{"result":"planned"},{"target":"production"},{"batch":feed.RECOVERY},
                    {"mode":"plan"},{"versions":[feed.RECOVERY_VERSION]},{"sha":"0"*40}):
            with self.subTest(bad=bad), self.assertRaises(RuntimeError):handoff.verify_original(*archive_fixture(bad),now=NOW)
        for rec, metadata, data, now in [(record,meta,raw[:-1],NOW),(record,meta,raw,NOW+timedelta(days=6)),
                    (record,{"total_count":0,"artifacts":[]},raw,NOW),
                    (record,meta|{"artifacts":[meta["artifacts"][0]|{"expired":True}]},raw,NOW),
                    (record|{"sql_sha256":"0"*64},meta,raw,NOW)]:
            with self.assertRaises(RuntimeError):handoff.verify_original(rec,live,metadata,data,now=now)
        with self.assertRaisesRegex(RuntimeError,"artifact content"):handoff.verify_original(*archive_fixture(extra=True),now=NOW)
        with self.assertRaisesRegex(RuntimeError,"receipt changed"):handoff.verify_original(*archive_fixture(content={}),now=NOW)

    def test_staging_binding_stable_across_fresh_run_change_but_ids_not_reusable(self):
        fixture=catalog(recovered=True,installed=True)
        make=lambda run,now:handoff.make_attestation(HISTORY,fixture,read_only=True,original=ORIGINAL,tooling=TOOLING,run_id=run,now=now)
        plan=make(123,NOW-timedelta(minutes=2));apply=make(456,NOW-timedelta(seconds=30))
        cmd=handoff.dispatch_command(ENV,event("apply",plan_run_id="123"))
        self.assertEqual(plan["binding"],apply["binding"])
        self.assertEqual(handoff.attestation_binding(apply,cmd,ORIGINAL,now=NOW),apply["binding"])
        for bad in [plan,apply|{"tooling":ORIGINAL_TOOLING},apply|{"stage_ref":ops.TARGETS["production"]},
                    apply|{"read_only":False},apply|{"checked_at":(NOW-timedelta(minutes=16)).isoformat()},
                    apply|{"checked_at":(NOW+timedelta(seconds=1)).isoformat()},apply|{"original":"d"*64}]:
            with self.assertRaises(RuntimeError):handoff.attestation_binding(bad,cmd,ORIGINAL,now=NOW)
        drift=copy.deepcopy(fixture);drift["routines"][feed.STAGE]["hash"]=feed.LEGACY_HASH
        for hist,cat,ro in [(HISTORY,drift,True),(HISTORY,fixture|{"queue":[0,1,0]},True),
                            ({feed.RECOVERY_VERSION:feed.RECOVERY_NAME},fixture,True),(HISTORY,fixture,False)]:
            with self.assertRaises(RuntimeError):handoff.make_attestation(hist,cat,read_only=ro,original=ORIGINAL,tooling=TOOLING,run_id=456,now=NOW)

    def test_only_fresh_current_main_production_plan_admitted(self):
        cmd=handoff.dispatch_command(ENV,event("apply",plan_run_id="123"))
        run=workflow_run(123,handoff.WORKFLOW,TOOLING,created_at=(NOW-timedelta(minutes=5)).isoformat())
        proof="f"*64
        receipt=dict(schema=1,run_id=123,tooling=TOOLING,mode="plan",target="production",batch=handoff.BATCH,
                     sha=handoff.SHA,authorization=handoff.PRODUCTION_AUTH,manifest=MANIFEST,result="planned",
                     pending=[handoff.VERSION],versions=[],staging_binding=proof,
                     created_at=(NOW-timedelta(minutes=4)).isoformat())
        self.assertEqual(handoff.verify_production_plan(run,receipt,cmd,proof,now=NOW),MANIFEST)
        for change in [{"path":ops.DISPATCH_WORKFLOW},{"path":ops.WORKFLOW},{"head_sha":ORIGINAL_TOOLING},
                       {"created_at":(NOW-timedelta(hours=25)).isoformat()},{"run_attempt":2},{"id":456}]:
            with self.assertRaises(RuntimeError):handoff.verify_production_plan(run|change,receipt,cmd,proof,now=NOW)
        for change in [{"versions":[handoff.VERSION]},{"pending":[]},{"mode":"apply"},{"target":"staging"},
                       {"authorization":ops.DISPATCH_AUTH},{"staging_binding":"e"*64},{"tooling":ORIGINAL_TOOLING},
                       {"created_at":(NOW-timedelta(hours=25)).isoformat()}]:
            with self.assertRaises(RuntimeError):handoff.verify_production_plan(run,receipt|change,cmd,proof,now=NOW)
        with self.assertRaises(RuntimeError):feed.expected_pending(cmd,{handoff.VERSION:feed.PHASE1_NAME},[])


class ActiveProductionPath(unittest.TestCase):
    def test_running_workflow_is_exact_owner_current_main(self):
        with tempfile.TemporaryDirectory() as temp:
            path=Path(temp)/"owner.json"
            path.write_text(json.dumps(event()))
            good=workflow_run(456,handoff.WORKFLOW,TOOLING,status="in_progress",created_at=datetime.now(timezone.utc).isoformat())
            def api(path):return good if "/runs/" in path else {"object":{"sha":TOOLING}}
            with patch.dict(os.environ,ENV|{"GITHUB_EVENT_PATH":str(path)},clear=True),patch.object(ops,"api",side_effect=api):
                self.assertEqual(handoff.command_live()["tooling"],TOOLING)
                good["path"]=ops.DISPATCH_WORKFLOW
                with self.assertRaises(RuntimeError):handoff.command_live()

    def test_production_plan_uses_only_read_only_snapshot_no_cli(self):
        self._execute_case("plan", "", writes=0, success=True)

    def test_production_apply_stops_for_disabled_flag_before_connection(self):
        self._execute_case("apply", "", writes=0, success=False, no_connection=True)

    def test_protected_apply_requires_matching_manifest_and_observations(self):
        self._execute_case("apply", "1", writes=0, success=False, manifest_differs=True)
        self._execute_case("apply", "1", writes=0, success=False, drift=True)
        self._execute_case("apply", "1", writes=0, success=False, stale=True, no_connection=True)
        self._execute_case("apply", "1", writes=1, success=True)

    def _execute_case(self,mode,flag,*,writes,success,manifest_differs=False,drift=False,stale=False,no_connection=False):
        e=event(mode,**({"plan_run_id":"123"} if mode=="apply" else {}))
        cmd=handoff.dispatch_command(ENV,e)
        initial_history={"20261204000000":"protected_fixture"}
        before=catalog(production=True)
        after=(initial_history|{handoff.VERSION:feed.PHASE1_NAME},catalog(production=True,installed=True))
        proof=handoff.make_attestation(HISTORY,catalog(recovered=True,installed=True),read_only=True,
                                       original=ORIGINAL,tooling=TOOLING,run_id=456,
                                       now=datetime.now(timezone.utc)-timedelta(minutes=30 if stale else 0))
        locations=[]
        connection={"PGAPPNAME":"fixture","PGOPTIONS":"-c statement_timeout=60000"}
        def snapshot(env,scope):
            self.assertEqual(scope["target"],"production")
            self.assertIn("default_transaction_read_only=on",env["PGOPTIONS"])
            if locations:return after
            observed=copy.deepcopy(before)
            if drift and snapshot.calls: observed["queue"]=[1]
            snapshot.calls+=1
            return initial_history,observed
        snapshot.calls=0
        def apply(args,env,**kwargs):
            self.assertEqual(args,["supabase","db","push","--db-url","fixture-url","--include-all","--yes"])
            locations.append(args)
        files={feed.PHASE1_FILE:b"synthetic immutable candidate"}
        with tempfile.TemporaryDirectory() as tmp, patch.dict(os.environ,{"RUNNER_TEMP":tmp,"OPS1_ENABLED":flag,
                "MASS13_ORIGINAL":ORIGINAL,"MASS13_STAGE_PROOF":json.dumps(proof)},clear=True), \
                patch.object(handoff,"checked_command",return_value=(cmd,files)), \
                patch.object(handoff,"original_live",return_value=ORIGINAL), \
                patch.object(handoff,"command_live",return_value=cmd), \
                patch.object(handoff,"download_plan",return_value="c"*64 if manifest_differs else MANIFEST) as plan, \
                patch.object(handoff,"fixed_snapshot",side_effect=snapshot), \
                patch.object(ops,"candidate",return_value=files), patch.object(ops,"trusted_tooling",return_value=(TOOLING,ops.CLI_VERSION)), \
                patch.object(ops,"configured_ca",return_value=Path(tmp)/"ca.pem"), \
                patch.object(ops,"connection",return_value=("fixture-url",connection)) as connect, \
                patch.object(ops,"manifest",return_value=MANIFEST) as manifest, \
                patch.object(ops,"selective_workspace",return_value={"fixture":"only"}) as dryrun, \
                patch.object(feed,"rehearse") as rehearse, patch.object(ops,"run",side_effect=apply) as push:
            path=Path(tmp)/handoff.PRODUCTION_ARTIFACT/"receipt.json"
            if success:
                handoff.production()
                r=json.loads(path.read_text())
                self.assertEqual((r["authorization"],r["target"],r["pending"],r["staging_binding"]),
                                 (handoff.PRODUCTION_AUTH,"production",[handoff.VERSION],proof["binding"]))
                self.assertEqual((r["result"],r["versions"]),
                                 ("verified",[handoff.VERSION]) if writes else ("planned",[]))
                self.assertEqual(manifest.call_args.args[-1],proof["binding"])
            else:
                with self.assertRaises(RuntimeError):handoff.production()
                self.assertFalse(path.exists())
            if no_connection: connect.assert_not_called()
            if mode=="plan":plan.assert_not_called();dryrun.assert_not_called();rehearse.assert_not_called()
            if writes: dryrun.assert_called_once();rehearse.assert_called_once()
            self.assertEqual(push.call_count,writes)


class SnapshotDiagnostics(unittest.TestCase):
    def test_independent_redacted_predicates_fail_closed(self):
        cmd={"batch":feed.RECOVERY,"target":"staging"}
        good=dict(hard_read_only=True,read_only=True,repeatable_read=True,history=HISTORY,
                  history_count=len(HISTORY),catalog={"fixture":True})
        fields={"hard_read_only":(False,"session read-only default not enforced"),
                "read_only":(False,"transaction is not read-only"),
                "repeatable_read":(False,"transaction isolation not enforced"),
                "history_count":(0,"migration ledger row count changed"),
                "history":({handoff.VERSION:"wrong_name"},"exact migration ledger changed"),
                "catalog":(None,"fixed catalog missing")}
        with patch.object(ops,"ledger",return_value=HISTORY), \
             patch.object(feed,"catalog_sql",return_value="SELECT '{}'::jsonb;"):
            for field,(value,message) in fields.items():
                with self.subTest(field=field),patch.object(ops,"query",return_value=json.dumps(good|{field:value})), \
                     self.assertRaisesRegex(RuntimeError,message):
                    handoff.fixed_snapshot({},cmd)


@unittest.skipUnless(os.environ.get("MASS13_LOCAL_PSQL_TEST")=="1","Disposable local psql/PostgreSQL only")
class RealSnapshot(unittest.TestCase):
    def test_real_postgres_read_only_without_startup_options(self):
        # Hardcoded disposable localhost target; no caller URI/port or secrets.
        test_env={k:os.environ[k] for k in ops.BASE_ENV if k in os.environ}
        test_env.update(PGHOST="127.0.0.1",PGPORT="5432",PGUSER="postgres",PGDATABASE="postgres",
                        PGPASSWORD="local_test_only",PGSSLMODE="disable")
        self.assertEqual(ops.query(test_env,"SHOW server_version_num;")[:2],"17")
        self.assertEqual(ops.query(test_env,"SHOW default_transaction_read_only;"),"off")
        self.assertEqual(ops.query(test_env,"SELECT (to_regnamespace('supabase_migrations') IS NULL)::text;"),"true")
        fixture=Path(__file__).with_name("tests")/"net_it_autofeed5_staging_fixture.sql"
        ops.query(test_env,fixture.read_text()+"""
          CREATE SCHEMA supabase_migrations;
          CREATE TABLE supabase_migrations.schema_migrations(version text PRIMARY KEY, name text);
          INSERT INTO supabase_migrations.schema_migrations VALUES('20261204000000','mass13_local_fixture');
          CREATE TABLE public.mass13_write_tripwire(mark integer);
          CREATE FUNCTION public.mass13_mutation_tripwire() RETURNS jsonb LANGUAGE plpgsql AS $$
          BEGIN INSERT INTO public.mass13_write_tripwire VALUES(1); RETURN '{}'::jsonb; END $$;
        """,label="Disposable MASS13 baseline")
        # Reproduce the old combined guard's failure when startup options are
        # not propagated: only the explicit transaction had become read-only.
        old=ops.read_json(test_env,"SELECT jsonb_build_object('default_ro',current_setting('default_transaction_read_only'),"
                          "'tx_ro',current_setting('transaction_read_only'));")
        self.assertEqual(old,{"default_ro":"off","tx_ro":"on"})
        cmd={"batch":feed.RECOVERY,"target":"staging","sha":feed.REGISTRY[feed.RECOVERY]["accepted_sha"]}
        history,cat=handoff.fixed_snapshot(test_env,cmd)
        self.assertEqual(history,{"20261204000000":"mass13_local_fixture"})
        self.assertFalse(feed.validate_catalog(cmd,history,cat)["recovered"])
        observed=json.loads(ops.query(test_env,handoff.snapshot_sql("SELECT '{}'::jsonb")))
        self.assertEqual({name:observed[name] for name in ("hard_read_only","read_only","repeatable_read")},
                         {"hard_read_only":True,"read_only":True,"repeatable_read":True})
        bad_guard=handoff.snapshot_sql("SELECT to_jsonb(1 / 0)").replace(
            "SET SESSION default_transaction_read_only = on;", "SET SESSION default_transaction_read_only = off;",1)
        observed=json.loads(ops.query(test_env,bad_guard))
        self.assertEqual(observed,{"hard_read_only":False,"read_only":True,"repeatable_read":True})
        with self.assertRaises(RuntimeError):
            ops.query(test_env,handoff.snapshot_sql("SELECT public.mass13_mutation_tripwire()"))
        self.assertEqual(ops.query(test_env,"SELECT count(*) FROM public.mass13_write_tripwire;"),"0")
        self.assertEqual(ops.ledger(test_env),history)
        print("MASS13_NATIVE_READ_ONLY_PASS startup options absent, real psql guards, catalog and ledger, write rejected")
