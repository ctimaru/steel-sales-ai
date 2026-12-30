import copy
import json
import unittest
from pathlib import Path

import sss_ops1_expert1_adapter as a
import sss_ops1_runner as runner


def command(**changes):
    return dict(batch=a.BATCH, sha=a.SOURCE_SHA, target="production", mode="plan",
                staging_run=a.QUALIFIED_RUNS[0][0]) | changes


def catalog(present=False):
    if present:
        return dict(
            module_table=True, module_default_off=True, status_invoker=True,
            anon_definer_zero=True, price_expert_role=True, area_price_requests=True,
        )
    return dict(
        module_table=False, module_default_off=None, status_invoker=False,
        anon_definer_zero=True, price_expert_role=False, area_price_requests=False,
    )


class Expert1(unittest.TestCase):
    def test_command_issues_and_agent_gate(self):
        self.assertEqual(a.REGISTRY[a.BATCH]["command_issues"], [1879, 1881])
        cmd = command()
        self.assertTrue(a.agent_comment(cmd, {"id": a.AGENT_COMMENT_USER_ID, "login": a.AGENT_LOGIN},
                                        {"id": a.AGENT_COMMENT_USER_ID, "login": a.AGENT_LOGIN}))
        self.assertFalse(a.agent_comment(cmd, {"id": 1, "login": "other"}, {"id": 1, "login": "other"}))

    def test_exact_owner_commands(self):
        plan = runner.parse_command(
            f"SSS_OPS1_PLAN production {a.BATCH} {a.SOURCE_SHA} {a.QUALIFIED_RUNS[0][0]}")
        self.assertEqual(plan["staging_run"], a.QUALIFIED_RUNS[0][0])
        apply = runner.parse_command(
            f"SSS_OPS1_APPLY production {a.BATCH} {a.SOURCE_SHA} 123 "
            + "a" * 64 + f" {a.QUALIFIED_RUNS[0][0]}")
        self.assertEqual(apply["mode"], "apply")
        for text in (
            f"SSS_OPS1_PLAN staging {a.BATCH} {a.SOURCE_SHA}",
            f"SSS_OPS1_PLAN production {a.BATCH} " + "0" * 40,
            f"SSS_OPS1_READBACK production {a.BATCH} {a.SOURCE_SHA}",
        ):
            with self.assertRaises(RuntimeError):
                runner.parse_command(text)

    def test_scope_pending_and_catalog(self):
        a.expected_pending(command(), {}, [a.FILE])
        a.validate_catalog(catalog(False), False)
        a.validate_catalog(catalog(True), True)
        for cmd in (command(sha="0" * 40), command(target="staging"), command(mode="readback")):
            with self.assertRaises(RuntimeError):
                a.authorize(cmd)
        with self.assertRaises(RuntimeError):
            a.expected_pending(command(), {a.VERSION: a.NAME}, [a.FILE])
        with self.assertRaises(RuntimeError):
            a.verify_file(b"changed")

    def test_rollback_rehearsal_restores_state(self):
        before = dict(installed=False, catalog=catalog(False))
        after_install = dict(installed=True, catalog=catalog(True))
        rows = [before["catalog"], after_install["catalog"], before["catalog"]]

        def query(env, sql, label=""):
            self.assertIn("ROLLBACK", sql)
            self.assertIn("expert1_module_settings", sql)
            self.assertEqual(sql.count("SELECT jsonb_build_object("), 3)
            return "\n".join(json.dumps(r) for r in rows)

        history = {}
        root = Path(__file__).resolve().parents[2]

        def read_json(env, sql):
            return before["catalog"]

        out = a.rehearse(
            None,
            history,
            {a.FILE: a.verify_file((root / "supabase/migrations/20261229160000_expert1_price_requests.sql").read_bytes())},
            [a.FILE],
            before,
            command(),
            query,
            read_json,
            lambda *args, **kwargs: history,
        )
        self.assertEqual(out, after_install)
        a.preserve(copy.deepcopy(out), copy.deepcopy(out))
        with self.assertRaises(RuntimeError):
            a.preserve(out, dict(installed=True, catalog=catalog(False)))