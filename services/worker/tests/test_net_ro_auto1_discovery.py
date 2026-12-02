"""Offline contracts for the recurring Romanian Overture feed."""
from datetime import date
import unittest
from unittest.mock import patch

from app import net_ro_overture1_feed as feed


class TestRenewal(unittest.TestCase):
    def test_only_supported_stable_release_from_catalog(self):
        today = date(2026, 12, 17)
        self.assertEqual(feed.catalog_release({"latest": "2026-12-16.0"}, today),
                         "2026-12-16.0")
        for value in (None, {}, {"latest": None}, {"latest": "../etc"},
                      {"latest": "2026-12-16-beta"}, {"latest": "2026-02-31.0"},
                      {"latest": "2026-10-21.0"}, {"latest": "2027-01-20.0"},
                      {"latest": "https://evil.invalid"}):
            with self.subTest(value=value), self.assertRaises(ValueError):
                feed.catalog_release(value, today)

    def test_four_nonoverlapping_windows_and_new_release_reset(self):
        self.assertEqual([feed.scan_page("2026-11-18.0", date(2026, 11, d))
                          for d in range(18, 26)], [0, 1, 2, 3, 0, 1, 2, 3])
        self.assertEqual(feed.scan_page("2026-12-16.0", date(2026, 12, 16)), 0)
        bounds = [feed.page_bounds(i) for i in range(4)]
        self.assertEqual(bounds[0][0], 0)
        for previous, following in zip(bounds, bounds[1:]):
            self.assertEqual(previous[1], following[0])
        for low, high in bounds:
            self.assertEqual(high - low, feed.MAX_PER_TILE)
        for invalid in (-1, 4, True, 1.5):
            with self.assertRaises(ValueError):
                feed.page_bounds(invalid)

    def test_one_resolved_release_is_used_for_read_and_write(self):
        row = ("00000000-0000-4000-8000-000000000001",
               "ATELIER TUBURI SRL", "https://atelier-test.ro/",
               "metal_fabricator", "meta", None, 24.4, 45.9, .91)
        with patch.object(feed, "resolve_latest_release", return_value=feed.RELEASE) as resolve, \
             patch.object(feed, "scan_page", return_value=2), \
             patch.object(feed, "query_places", return_value=[row, row]) as scan, \
             patch.object(feed, "stage_batches", return_value={
                 "received": 1, "new_leads": 1, "new_private_seeds": 1}) as stage:
            report = feed.main()
        resolve.assert_called_once_with()
        scan.assert_called_once_with(feed.RELEASE, 2)
        args = stage.call_args.args
        self.assertEqual(args[1], feed.RELEASE)
        self.assertEqual(len(args[0]), 1)
        self.assertEqual(report["scan_page"], 2)
        self.assertEqual(report["published"], 0)

    def test_catalog_failure_never_falls_back_to_old_release(self):
        with patch.object(feed, "resolve_latest_release", side_effect=ValueError("invalid")), \
             patch.object(feed, "query_places") as scan, \
             patch.object(feed, "stage_batches") as stage:
            with self.assertRaises(ValueError):
                feed.main()
        scan.assert_not_called()
        stage.assert_not_called()

    def test_empty_window_is_not_a_publication(self):
        with patch.object(feed, "query_places", return_value=[]), \
             patch.object(feed, "stage_batches") as stage:
            result = feed.main(feed.RELEASE, 3)
        stage.assert_not_called()
        self.assertEqual(result["new_private_seeds"], 0)
        self.assertEqual(result["published"], 0)
