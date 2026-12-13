"""C.3 verifies actual synthetic bytes; uses stdlib only."""
import copy
import unittest
from datetime import timedelta
from app.net_pro_producers_catalog_b1 import CatalogueRejected
from app.super_ai1_catalog_canary import inspect_catalog_canary
from super_ai1_c3_fixture import CSV, NOW, GOLD, snapshot

class CanaryTests(unittest.TestCase):
    def test_exact_bytes_and_gold_rows(self):
        r=inspect_catalog_canary(snapshot(), CSV, now=NOW)
        self.assertEqual(r["rows"],GOLD)
        self.assertEqual(r["rejectedRows"],0)
        self.assertEqual(r["publishedClaims"],0)
        self.assertNotIn("rawText",r)
    def test_byte_tamper(self):
        with self.assertRaises(CatalogueRejected):
            inspect_catalog_canary(snapshot(), CSV+b"\n", now=NOW)
    def test_invalid_rights(self):
        for part,key,value in [
            ("grant","status","revoked"),("grant","rights",["link_only"]),
            ("grant","document_format","pdf"),("grant","expires_at",NOW.isoformat()),
            ("grant","verification_method","producer_signed_license"),
            ("submission","source_match_sha256","0"*64),("submission","state","withdrawn"),
            ("producer","owner_authority_current",False),("producer","country_code","RO"),
            ("producer","website_domain","other.example.test")]:
            s=snapshot();s[part][key]=value
            with self.subTest(key=key),self.assertRaises(CatalogueRejected):
                inspect_catalog_canary(s,CSV,now=NOW)
    def test_no_inferred_cross_row_tuples_or_ranges(self):
        data=(b"standard,grade,shape,dimensions_mm\n"
              b"EN 10219,S355J2H,RHS,\n"
              b",,RHS,200x100x6\n"
              b"EN 10219,S355J2H,RHS,100-200x100x6\n"
              b"EN 10219,S355J2H,RHS,200x100x6\n")
        r=inspect_catalog_canary(snapshot(data),data,now=NOW)
        self.assertEqual(r["rejectedRows"],3)
        self.assertEqual([x["sourceLocator"] for x in r["rows"]],["csv_row:5"])
    def test_bounded_and_wrong_time(self):
        for s,b,now in [(snapshot(),b"",NOW),(snapshot(),CSV,NOW.replace(tzinfo=None)),
                        (snapshot(),CSV,NOW-timedelta(days=4)),
                        ({"contract":"super-ai1-c2-canonical-snapshot-v1","status":"ineligible"},CSV,NOW)]:
            with self.assertRaises(CatalogueRejected): inspect_catalog_canary(s,b,now=now)
    def test_repeated_input_is_identical(self):
        self.assertEqual(inspect_catalog_canary(snapshot(),CSV,now=NOW),inspect_catalog_canary(snapshot(),CSV,now=NOW))

if __name__=="__main__":
    unittest.main()
