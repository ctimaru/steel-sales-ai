import unittest

import super_ai1_b2a2_release as m


class ReleaseTests(unittest.TestCase):
    def setUp(self):
        self.filename = "20261208140000_" + m.NAME + ".sql"
        self.history = dict(m.ANCHORS)
        self.source = m.SOURCE.read_bytes()
        self.manifest = m.MANIFEST.read_bytes()

    def test_pinned_payload_reuses_ddl(self):
        data = m.payload(self.source, self.manifest).decode()
        old = self.source.decode()
        self.assertEqual(data.split("CREATE TABLE ", 1)[1], old.split("CREATE TABLE ", 1)[1])
        self.assertIn("staging recovery anchors missing", data)
        self.assertNotIn(m.REHEARSAL_GUARD, data)
        self.assertIn(m.REHEARSAL_GUARD, old)

    def test_tampered_source_or_manifest(self):
        for source, manifest in [(self.source + b" ", self.manifest), (self.source, self.manifest + b" ")]:
            with self.assertRaisesRegex(ValueError, "source drift"):
                m.payload(source, manifest)

    def test_known_legacy_collisions_pinned(self):
        self.assertEqual(len(m.legacy_evidence()), 2)

    def test_single_new_pending(self):
        m.validate_pending("staging", self.history, self.filename, [self.filename])

    def test_production_and_other_targets_denied(self):
        for target in ("production", "other", None):
            with self.assertRaises(ValueError):
                m.validate_pending(target, self.history, self.filename, [self.filename])

    def test_missing_or_drifted_anchor(self):
        for key in m.ANCHORS:
            for replacement in (None, "wrong_name"):
                h = dict(self.history)
                if replacement is None:
                    del h[key]
                else:
                    h[key] = replacement
                with self.assertRaisesRegex(ValueError, "anchors"):
                    m.validate_history(h)

    def test_legacy_git_and_production_versions_denied(self):
        for version in m.FORBIDDEN:
            with self.assertRaisesRegex(ValueError, "writer overlap"):
                m.validate_history(self.history | {version: "legacy"})

    def test_migration_version_collision(self):
        with self.assertRaisesRegex(ValueError, "occupied"):
            m.validate_pending("staging", self.history | {self.filename[:14]: m.NAME}, self.filename, [self.filename])

    def test_unknown_pending_including_empty(self):
        for pending in ([], [self.filename, "20261118190000_net_producers_structured_autopublish_owner_moderation.sql"], ["other.sql"]):
            with self.assertRaisesRegex(ValueError, "only exact"):
                m.validate_pending("staging", self.history, self.filename, pending)

    def test_bad_filename(self):
        for name in ("../" + self.filename, "20261208_" + m.NAME + ".sql", "20261208140000_other.sql"):
            with self.assertRaisesRegex(ValueError, "invalid CLI filename"):
                m.validate_pending("staging", self.history, name, [name])


if __name__ == "__main__":
    unittest.main()
