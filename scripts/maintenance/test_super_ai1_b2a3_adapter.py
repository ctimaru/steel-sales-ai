import unittest

import super_ai1_b2a3_adapter as m
import super_ai1_b2a2_release as r


def snapshot(installed=False):
    return {"contract":"super-ai1-b2a3-catalog-v1","tables_present":12 if installed else 0,
            "tables_bad":0,"routines_present":23 if installed else 0,"routines_bad":0,"base_bad":0,
            "helpers_bad":0,"sequence_present":installed,"sequence_ok":installed,"private_usage":True}


class AdapterTests(unittest.TestCase):
    def setUp(self):
        self.data = (r.ROOT / m.PATH).read_bytes()
        self.history = dict(r.ANCHORS)
        self.final = self.history | {m.VERSION: m.NAME}
        self.empty = {"contract":"super-ai1-b2a3-empty-v1","empty":True}

    def plan(self, **kw):
        args = dict(target="staging",history=self.history,pending=[m.FILENAME],state=snapshot(),data=self.data)
        return m.validate_plan(**(args | kw))

    def apply(self, **kw):
        args = dict(target="staging",before_history=self.history,after_history=self.final,
                    before=snapshot(),after=snapshot(True),emptiness=self.empty,data=self.data)
        return m.validate_apply(**(args | kw))

    def test_exact_pinned_payload(self):
        self.assertEqual(self.plan()["phase"],"missing")
        self.assertEqual(self.apply()["phase"],"installed")

    def test_target_and_batch_closed(self):
        for kw in ({"target":"production"},{"pending":[]},{"pending":[m.FILENAME,"other.sql"]},{"data":self.data+b" "}):
            with self.assertRaises(ValueError): self.plan(**kw)

    def test_partial_or_drifted_catalog_rejected(self):
        for extra in ({"tables_present":1},{"routines_present":23},{"sequence_present":True},{"base_bad":1},{"helpers_bad":1},{"tables_bad":1},{"private_usage":False},{"tables_present":False},{"routines_bad":0.0}):
            with self.assertRaises(ValueError): self.plan(state=snapshot() | extra)

    def test_post_install_missing_objects_and_acl_rejected(self):
        for extra in ({"tables_present":11},{"routines_present":22},{"sequence_ok":False},{"tables_bad":1},{"routines_bad":1},{"helpers_bad":1}):
            with self.assertRaises(ValueError): self.apply(after=snapshot(True)|extra)

    def test_exact_history_and_empty_stores(self):
        for history in (self.history,self.final|{"20261208150000":"unrelated"},self.history|{m.VERSION:"wrong"}):
            with self.assertRaisesRegex(ValueError,"migration history"): self.apply(after_history=history)
        for empty in ({"contract":"super-ai1-b2a3-empty-v1","empty":False},{"contract":"super-ai1-b2a3-empty-v1","empty":1},{}):
            with self.assertRaises(ValueError): self.apply(emptiness=empty)

    def test_fixed_read_only_probes(self):
        self.assertIn("super-ai1-b2a3-catalog-v1",m.catalog_sql())
        self.assertIn("super-ai1-b2a3-empty-v1",m.empty_sql())
        self.assertNotIn("INSERT INTO",m.catalog_sql().upper())
        self.assertNotIn("UPDATE ",m.empty_sql().upper())


if __name__ == "__main__":
    unittest.main()
