import copy
import hashlib
import unittest
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.net_pro_producers_catalog_b1 import CatalogueRejected
from app.super_ai1_catalog_canary import inspect_pdf_catalog_canary
from app.super_ai1_private_pdf import interpret_private_pdf,MAX_BYTES
from app.super_ai1_private_pdf_route import router
from super_ai1_c3_pdf_fixture import catalog_fixture,private_fixture,pdf_bytes,REQUEST,NOW

class PdfCanaryTests(unittest.TestCase):
    def test_exact_pdf_bytes_compare_quarantine_and_no_promotion(self):
        s,data=catalog_fixture()
        r=inspect_pdf_catalog_canary(s,data,now=NOW)
        self.assertEqual(r["status"],"pending_independent_review")
        self.assertEqual(r["matchedRows"],1)
        self.assertEqual(r["rows"][0]["dimensionsMm"],[200,100,6])
        self.assertEqual(r["rows"][0]["lineSha256"],s["rows"][0]["source_line_sha256"])
        self.assertEqual(r["sourceVerified"],0)
        self.assertEqual(r["publishedClaims"],0)
        self.assertFalse(r["trainingAuthorized"])
    def test_changed_bytes_and_invalid_rights_block(self):
        s,data=catalog_fixture()
        with self.assertRaises(CatalogueRejected):inspect_pdf_catalog_canary(s,data+b" ",now=NOW)
        for part,key,value in [("grant","status","revoked"),("grant","rights",["link_only"]),("submission","source_match_sha256","0"*64),("producer","owner_authority_current",False)]:
            bad=copy.deepcopy(s);bad[part][key]=value
            with self.subTest(key=key),self.assertRaises(CatalogueRejected):inspect_pdf_catalog_canary(bad,data,now=NOW)
    def test_changed_pending_row_omitted_duplicate_or_promoted_rejected(self):
        s,data=catalog_fixture()
        for change in [{"dimensions_mm":[200,100,8]},{"source_line_sha256":"a"*64},{"source_page":2},{"evidence_status":"source_verified"},{"verification":{"approved":True}},{"company_id":"foreign"},{"extraction_method":"untrusted"}]:
            bad=copy.deepcopy(s);bad["rows"][0].update(change)
            with self.subTest(change=change),self.assertRaises(CatalogueRejected):inspect_pdf_catalog_canary(bad,data,now=NOW)
        for rows in [[],s["rows"]*2]:
            bad={**s,"rows":rows}
            with self.assertRaises(CatalogueRejected):inspect_pdf_catalog_canary(bad,data,now=NOW)

class PrivatePdfTests(unittest.TestCase):
    def test_real_pdf_source_and_explicit_request(self):
        data,r=private_fixture()
        self.assertEqual(r["status"],"ready")
        self.assertEqual(r["documentSha256"],hashlib.sha256(data).hexdigest())
        self.assertEqual(len(r["rows"]),1)
        row=r["rows"][0]
        self.assertEqual(row["locator"],{"kind":"pdf_page","page":1})
        self.assertEqual(row["observation"]["quantity"],40)
        self.assertEqual(row["observation"]["length_mm"],12000)
        self.assertEqual(row["observation"]["width_mm"],200)
        self.assertNotIn("source_filename",row["observation"])
    def test_not_a_buyer_request_or_multiple_tuples(self):
        for lines in [["Offerta",REQUEST],["200x100x6 S355J2H EN 10219 40 pz"],[REQUEST+" e 100x100x5"],[REQUEST+" 900 EUR/t"],[REQUEST,"Tubo 100x100x5"]]:
            r=interpret_private_pdf(pdf_bytes(lines))
            self.assertEqual(r["status"],"manual_review",lines)
            self.assertEqual(r["rows"],[])
    def test_invalid_or_empty_or_large_or_encrypted_pdf(self):
        for data in [b"",b"not a pdf",b"%PDF-"+b"x"*MAX_BYTES,pdf_bytes([REQUEST],encrypted=True)]:
            with self.assertRaises(CatalogueRejected):interpret_private_pdf(data)
        self.assertEqual(interpret_private_pdf(pdf_bytes())["status"],"no_rows")
    def test_sealed_route_default_off_and_token_and_mime_and_size(self):
        app=FastAPI();app.include_router(router);client=TestClient(app)
        url="/v1/super-ai1/private-pdf/preview";data,_=private_fixture()
        token="x"*40
        headers={"content-type":"application/pdf","x-private-pdf-token":token}
        with patch.dict("os.environ",{"SUPER_AI1_PRIVATE_PDF_ENABLED":"0"},clear=False):
            self.assertEqual(client.post(url,content=data,headers=headers).status_code,503)
        with patch.dict("os.environ",{"SUPER_AI1_PRIVATE_PDF_ENABLED":"1","SUPER_AI1_PRIVATE_PDF_TOKEN":token},clear=False):
            self.assertEqual(client.post(url,content=data,headers={"content-type":"application/pdf"}).status_code,401)
            self.assertEqual(client.post(url,content=data,headers={**headers,"content-type":"text/plain"}).status_code,415)
            self.assertEqual(client.post(url,content=b"x"*(MAX_BYTES+1),headers=headers).status_code,413)
            response=client.post(url,content=data,headers=headers)
            self.assertEqual(response.status_code,200)
            self.assertEqual(response.json(),interpret_private_pdf(data))

if __name__=="__main__":
    unittest.main()
