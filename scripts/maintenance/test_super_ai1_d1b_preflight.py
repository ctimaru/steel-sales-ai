import copy
import unittest
import super_ai1_d1b_preflight as gate


def sample():
    return {"contract": "super-ai1-d1b-inventory-v1", "repository": gate.REPO,
            "pr": gate.PR, "head": gate.HEAD, "behind_main": 0, "draft": True,
            "runs": [{"workflow_id": wid, "id": rid, "status": "completed",
                      "conclusion": "success"} for wid, rid in gate.RUNS.items()],
            "source_blobs": dict(gate.SOURCES),
            "visual": {"id": 16296012739, "head": gate.HEAD,
                       "digest": "sha256:dc5a3ba7c003741cf87e9e699ae0284f91a69ea4446d1b783371b002ead6d412"},
            "target_ref": None, "preview": None}


class PreflightTest(unittest.TestCase):
    def test_current_inventory(self):
        self.assertEqual(gate.assess(sample())["blockers"],
                         ["isolated_target_missing", "exact_protected_preview_missing"])

    def test_protected_refs(self):
        for ref in gate.EXCLUDED_REFS:
            with self.subTest(ref=ref):
                d = sample(); d["target_ref"] = ref
                self.assertIn("protected_or_unrelated_target", gate.assess(d)["blockers"])

    def test_unknown_ref_cannot_authorize(self):
        d = sample(); d["target_ref"] = "abcdefghijklmnopqrst"
        d["preview"] = dict(project=gate.PROJECT, head=gate.HEAD, state="READY",
                            target="preview", protected=True)
        self.assertEqual(gate.assess(d)["blockers"], ["target_not_registered"])
        self.assertFalse(gate.assess(d)["execution_authorized"])

    def test_ci_regression(self):
        for mutate in (lambda d: d["runs"].pop(),
                       lambda d: d["runs"].__setitem__(0, copy.deepcopy(d["runs"][1])),
                       lambda d: d["runs"][0].update(conclusion="failure"),
                       lambda d: d["runs"][0].update(id=1),
                       lambda d: d["runs"][0].update(workflow_id=999, id=None),
                       lambda d: d["runs"].__setitem__(0, None)):
            d = sample(); mutate(d)
            self.assertIn("exact_ci_missing_or_changed", gate.assess(d)["blockers"])

    def test_head_main_draft(self):
        for k, v in (("head", "other"), ("behind_main", 1), ("behind_main", False), ("draft", False)):
            d = sample(); d[k] = v
            self.assertIn("candidate_mismatch", gate.assess(d)["blockers"])

    def test_source_and_visual(self):
        d = sample(); d["source_blobs"].clear(); d["visual"]["digest"] = "wrong"
        self.assertIn("source_manifest_mismatch", gate.assess(d)["blockers"])
        self.assertIn("visual_artifact_mismatch", gate.assess(d)["blockers"])

    def test_preview_boundary(self):
        for change in (dict(head="old"), dict(target="production"), dict(protected=False), dict(project="other")):
            d = sample(); d["preview"] = dict(project=gate.PROJECT, head=gate.HEAD,
                                                state="READY", target="preview", protected=True)
            d["preview"].update(change)
            self.assertIn("exact_protected_preview_missing", gate.assess(d)["blockers"])

    def test_never_echo_inputs(self):
        d = sample(); d["target_ref"] = "not-a-real-credential"
        d["secret"] = "not-a-real-secret"
        result = str(gate.assess(d))
        self.assertNotIn("not-a-real", result)
        self.assertFalse(gate.assess(None)["execution_authorized"])


if __name__ == "__main__":
    unittest.main()
