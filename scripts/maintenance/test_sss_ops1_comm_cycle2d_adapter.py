import copy
import json
import unittest
from unittest.mock import patch

import sss_ops1_comm_cycle2d_adapter as a
import sss_ops1_runner as runner


def command(**changes):
    return dict(batch=a.BATCH, sha=a.SOURCE_SHA, target="production", mode="plan",
                staging_run=a.QUALIFIED_RUNS[0][0]) | changes


def catalog(present=False, events=11):
    installed = (
        "CHECK ((action = ANY (ARRAY['take_charge'::text, 'offer_edited'::text, "
        "'negotiation_note'::text, 'negotiation_counter'::text])))"
    )
    baseline = (
        "CHECK ((action = ANY (ARRAY['take_charge'::text, 'offer_edited'::text])))"
    )
    return dict(fn=present, constraint=installed if present else baseline, events=events)


class CommCycle2d(unittest.TestCase):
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

    def test_rollback_rehearsal_preserves_events(self):
        before = dict(installed=False, catalog=catalog(False, events=42))
        after_install = dict(installed=True, catalog=catalog(True, events=42))
        rows = [before["catalog"], after_install["catalog"], before["catalog"]]

        def query(env, sql, label=""):
            self.assertIn("ROLLBACK", sql)
            self.assertIn(a.ROLLBACK_SUFFIX.strip(), sql)
            self.assertEqual(sql.count("SELECT jsonb_build_object("), 3)
            return "\n".join(json.dumps(r) for r in rows)

        history = {}
        from pathlib import Path
        root = Path(__file__).resolve().parents[2]
        def read_json(env, sql):
            return before["catalog"]

        out = a.rehearse(
            None,
            history,
            {a.FILE: a.verify_file((root / "supabase/migrations/20261220103000_comm_cycle2d_negotiation_log.sql").read_bytes())},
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
            a.preserve(out, dict(installed=True, catalog=catalog(True, events=99)))
    def test_squash_merge_requires_merged_commit_not_pr_head_ancestry(self):
        main = "f" * 40
        requested = []
        def api(path):
            requested.append(path)
            if path == f"repos/{a.REPO}/pulls/{a.PR}":
                return dict(number=a.PR, state="closed", merged=True, draft=False,
                            merge_commit_sha=a.MERGE_SHA,
                            head=dict(sha=a.SOURCE_SHA, ref=a.BRANCH, repo=dict(full_name=a.REPO)),
                            base=dict(ref="main", repo=dict(full_name=a.REPO)))
            if path == f"repos/{a.REPO}/compare/{a.MERGE_SHA}...{main}":
                return dict(status="ahead", behind_by=0)
            raise AssertionError(f"Unexpected ancestry check: {path}")
        a.merged_pr(api, main)
        self.assertEqual(len(requested), 2)
