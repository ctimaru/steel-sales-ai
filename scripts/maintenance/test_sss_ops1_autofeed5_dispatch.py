import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import sss_ops1_runner as m

TOOLING = "a" * 40
DIGEST = "b" * 64
OWNER = {"login": m.OWNER, "id": m.OWNER_ID}
REPO = {"full_name": m.REPO, "default_branch": "main", "owner": OWNER}
ENV = dict(GITHUB_EVENT_NAME="workflow_dispatch", GITHUB_REF="refs/heads/main",
           GITHUB_REF_PROTECTED="true", GITHUB_REPOSITORY=m.REPO, GITHUB_ACTOR=m.OWNER,
           GITHUB_ACTOR_ID=str(m.OWNER_ID), GITHUB_TRIGGERING_ACTOR=m.OWNER, GITHUB_RUN_ATTEMPT="1",
           GITHUB_SHA=TOOLING, GITHUB_WORKFLOW_SHA=TOOLING, GITHUB_RUN_ID="456",
           GITHUB_WORKFLOW_REF=f"{m.REPO}/{m.DISPATCH_WORKFLOW}@refs/heads/main")


def event(mode="plan", batch=m.autofeed5.RECOVERY, **inputs):
    return {"ref": "main", "sender": OWNER, "repository": REPO,
            "inputs": {"operation": mode, "batch": batch, **inputs}}


def run_info(run_id=123, **kwargs):
    return dict(id=run_id, path=m.DISPATCH_WORKFLOW, head_branch="main", head_sha=TOOLING,
                event="workflow_dispatch", run_attempt=1, actor=OWNER, triggering_actor=OWNER,
                repository=REPO, head_repository=REPO, status="completed", conclusion="success",
                created_at=datetime.now(timezone.utc).isoformat()) | kwargs


class DispatchAuthorization(unittest.TestCase):
    def test_only_exact_candidate_registry_staging_and_new_owner_attempt(self):
        for batch in (m.autofeed5.RECOVERY, m.autofeed5.PHASE1):
            plan = m.dispatch_command(ENV, event(batch=batch))
            self.assertEqual((plan["mode"], plan["target"], plan["batch"], plan["sha"], plan["plan_run"]),
                             ("plan", "staging", batch, m.autofeed5.REGISTRY[batch]["accepted_sha"], None))
            apply = m.dispatch_command(ENV, event("apply", batch, plan_run_id="123"))
            self.assertEqual((apply["mode"], apply["plan_run"], apply["manifest"], apply["staging_run"]),
                             ("apply", 123, None, None))
        for key, bad in {
            "GITHUB_EVENT_NAME": "repository_dispatch", "GITHUB_REF": "refs/heads/topic",
            "GITHUB_REF_PROTECTED": "false", "GITHUB_REPOSITORY": "fork/repo", "GITHUB_ACTOR": "other",
            "GITHUB_ACTOR_ID": "999", "GITHUB_TRIGGERING_ACTOR": "other", "GITHUB_RUN_ATTEMPT": "2",
            "GITHUB_SHA": "c" * 40, "GITHUB_WORKFLOW_SHA": "c" * 40, "GITHUB_RUN_ID": "0",
            "GITHUB_WORKFLOW_REF": f"{m.REPO}/{m.WORKFLOW}@refs/heads/main",
        }.items():
            with self.subTest(key=key), self.assertRaises(RuntimeError):
                m.dispatch_command(ENV | {key: bad}, event())
        for bad in [event(batch="commercial-1676"), event(batch="network-c1-1690"),
                    event(target="production"), event(sha="c" * 40), event(sql="SELECT 1"),
                    event("apply", manifest=DIGEST, plan_run_id="123"), event(plan_run_id="123"),
                    event("apply"), event("apply", plan_run_id="456"), event("apply", plan_run_id="123\n"),
                    event("apply", plan_run_id=123), event() | {"ref": "refs/tags/main"},
                    event() | {"sender": OWNER | {"id": 999}},
                    event() | {"repository": REPO | {"default_branch": "topic"}}]:
            with self.subTest(bad=bad), self.assertRaises(RuntimeError):
                m.dispatch_command(ENV, bad)

    def test_current_run_verified_live_before_candidate(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"event.json"
            path.write_text(json.dumps(event()))
            current = run_info(456, status="in_progress", conclusion=None)
            with patch.dict(os.environ, ENV | {"GITHUB_EVENT_PATH": str(path)}, clear=True):
                with patch.object(m, "api", return_value=current) as api:
                    self.assertEqual(m.command_live()["_authorization"], m.DISPATCH_AUTH)
                    api.assert_called_once_with(f"repos/{m.REPO}/actions/runs/456")
                for bad in [current | {"id": 123}, current | {"status": "completed"},
                            current | {"created_at": (datetime.now(timezone.utc)-timedelta(hours=3)).isoformat()},
                            current | {"triggering_actor": OWNER | {"id": 999}},
                            current | {"head_sha": "c" * 40}, current | {"run_attempt": 2}]:
                    with self.subTest(bad=bad), patch.object(m, "api", return_value=bad), self.assertRaises(RuntimeError):
                        m.command_live()

    def test_apply_accepts_only_completed_fresh_same_scope_dispatch_plan(self):
        cmd = m.dispatch_command(ENV, event("apply", plan_run_id="123"))
        receipt = dict(schema=1, run_id=123, tooling=TOOLING, mode="plan", target="staging", batch=cmd["batch"],
                       sha=cmd["sha"], manifest=DIGEST, result="planned", authorization=m.DISPATCH_AUTH,
                       created_at=datetime.now(timezone.utc).isoformat())

        def load(run, payload, request=cmd, mode="plan", target="staging"):
            def fetch(args, env, **kwargs):
                folder = Path(args[args.index("--dir")+1]); (folder/"receipt.json").write_text(json.dumps(payload))
            with tempfile.TemporaryDirectory() as tmp, patch.object(m, "api", return_value=run), patch.object(m, "run", side_effect=fetch):
                return m.receipt_from(123, TOOLING, mode, target, request, Path(tmp))

        self.assertEqual(load(run_info(), receipt), receipt)
        for change in [{"event": "issue_comment", "path": m.WORKFLOW}, {"path": "another.yml"}, {"run_attempt": 2},
                       {"actor": OWNER | {"id": 999}}, {"triggering_actor": OWNER | {"id": 999}},
                       {"head_repository": {"full_name": "other/repo"}}, {"head_sha": "c"*40},
                       {"status": "in_progress"}, {"conclusion": "failure"},
                       {"created_at": (datetime.now(timezone.utc)-timedelta(hours=25)).isoformat()}]:
            with self.subTest(change=change), self.assertRaises(RuntimeError):
                load(run_info(**change), receipt)
        for change in [{"authorization": "legacy"}, {"batch": m.autofeed5.PHASE1}, {"target": "production"},
                       {"mode": "apply"}, {"manifest": "x"}, {"sha": "f" * 40},
                       {"created_at": (datetime.now(timezone.utc)-timedelta(hours=25)).isoformat()}]:
            with self.subTest(change=change), self.assertRaises(RuntimeError):
                load(run_info(), receipt | change)

        production = m.parse_command("SSS_OPS1_PLAN production " + m.autofeed5.PHASE1 + " " +
                                     m.autofeed5.REGISTRY[m.autofeed5.PHASE1]["accepted_sha"] + " 123")
        legacy_run = run_info(event="issue_comment", path=m.WORKFLOW)
        legacy_apply = receipt | {"batch": production["batch"], "sha": production["sha"], "mode": "apply"}
        legacy_apply.pop("authorization")
        self.assertEqual(load(legacy_run, legacy_apply, production, "apply"), legacy_apply)
        with self.assertRaises(RuntimeError):
            load(run_info(), legacy_apply | {"authorization": m.DISPATCH_AUTH}, production, "apply")
        with self.assertRaises(RuntimeError):
            load(run_info(), legacy_apply | {"authorization": m.DISPATCH_AUTH}, cmd, "apply")

    def test_execute_recomputes_receipt_manifest_before_any_apply(self):
        cmd = m.dispatch_command(ENV, event("apply", plan_run_id="123"))
        name = m.autofeed5.RECOVERY_FILE
        starting = {"20261204000000": "fixture"}
        final = starting | {name[:14]: name[15:-4]}
        for matches in (False, True):
            db = dict(history=starting)
            def push(*args, **kwargs):
                db["history"] = final
            with self.subTest(matches=matches), tempfile.TemporaryDirectory() as tmp, \
                    patch.dict(os.environ, {"OPS1_ENABLED":"1","OPS1_TARGET":"staging","RUNNER_TEMP":tmp,"GITHUB_RUN_ID":"456"}), \
                    patch.object(m,"command_live",return_value=cmd), patch.object(m,"trusted_tooling",return_value=(TOOLING,m.CLI_VERSION)), \
                    patch.object(m,"candidate",return_value={name:b"immutable fixture SQL"}), \
                    patch.object(m,"receipt_from",return_value={"manifest":DIGEST,"result":"planned"}), \
                    patch.object(m,"configured_ca",return_value=Path(tmp)/"ca.pem"), patch.object(m,"connection",return_value=("fixture",{})), \
                    patch.object(m,"ledger",side_effect=lambda _:db["history"]), patch.object(m,"batch_state",return_value={"safe":True}), \
                    patch.object(m,"selective_workspace",return_value={}), patch.object(m,"manifest",return_value=DIGEST if matches else "c"*64), \
                    patch.object(m.autofeed5,"expected_pending"), patch.object(m.autofeed5,"rehearse") as rehearse, \
                    patch.object(m.autofeed5,"preserve") as preserve, patch.object(m,"run",side_effect=push) as apply:
                if matches:
                    m.execute()
                    rehearse.assert_called_once(); preserve.assert_called_once(); apply.assert_called_once()
                    self.assertEqual(apply.call_args.args[0][:3], ["supabase","db","push"])
                    result=json.loads((Path(tmp)/"sss-ops1-receipt"/"receipt.json").read_text())
                    self.assertEqual((result["authorization"],result["result"],result["versions"]),
                                     (m.DISPATCH_AUTH,"verified",[name[:14]]))
                else:
                    with self.assertRaisesRegex(RuntimeError,"PLAN changed"):
                        m.execute()
                    apply.assert_not_called(); rehearse.assert_not_called(); preserve.assert_not_called()
