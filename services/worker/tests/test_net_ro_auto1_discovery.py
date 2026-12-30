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
               "metal_fabricator", "meta", "CDLA-Permissive-2.0", 24.4, 45.9, .91)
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


class TestAutoRefill(unittest.TestCase):
    def test_expanded_typed_source_keeps_original_taxonomy(self):
        row = ("00000000-0000-4000-8000-000000000012", "ATELIER TUBURI SRL",
               "https://atelier-test.ro/", "steel_fabricator", "meta", "CDLA-Permissive-2.0", 24.4, 45.9, .91)
        result = feed.refill_items([row, row])
        self.assertEqual(len(result), 1)
        self.assertEqual(result[0]["category"], "metal_fabricator")
        self.assertEqual(result[0]["source_taxonomy"], "steel_fabricator")
        for changed in (
            (*row[:3], "keyword_industrial_hint", *row[4:]),
            (*row[:4], "foursquare", *row[5:]),
            (*row[:5], "ODbL-1.0", *row[6:]),
        ):
            self.assertEqual(feed.refill_items([changed]), [])
        self.assertEqual(feed.page_bounds(31, refill=True), (4960, 5120))
        with self.assertRaises(ValueError):
            feed.page_bounds(32, refill=True)

    def test_backpressure_skips_expensive_scan(self):
        import os
        with patch.dict(os.environ, {"CRAWL_IT65B_SUPABASE_URL": "https://ecrafjdummcdfycznitx.supabase.co",
                                    "CRAWL_IT65B_SUPABASE_SECRET_KEY": "sb_secret_test"}), \
             patch("httpx.Client"), patch.object(feed, "resolve_latest_release", return_value=feed.RELEASE), \
             patch.object(feed, "refill_rpc", return_value={"status": "queue_sufficient", "published": 0}), \
             patch.object(feed, "query_places") as query:
            self.assertEqual(feed.run_refill()["status"], "queue_sufficient")
        query.assert_not_called()

    def test_checkpoint_controls_next_scan_and_stage(self):
        import os
        with patch.dict(os.environ, {"CRAWL_IT65B_SUPABASE_URL": "https://ecrafjdummcdfycznitx.supabase.co",
                                    "CRAWL_IT65B_SUPABASE_SECRET_KEY": "sb_secret_test"}), \
             patch("httpx.Client"), patch.object(feed, "resolve_latest_release", return_value=feed.RELEASE), \
             patch.object(feed, "refill_rpc", side_effect=[{"status": "ready", "page": 7, "published": 0},
                                                          {"status": "staged", "published": 0}]) as rpc, \
             patch.object(feed, "query_places", return_value=[]) as query:
            self.assertEqual(feed.run_refill()["status"], "staged")
        query.assert_called_once_with(feed.RELEASE, 7, refill=True)
        self.assertEqual(rpc.call_args.kwargs, {"p_page": 7, "p_observed": 0, "p_items": []})
