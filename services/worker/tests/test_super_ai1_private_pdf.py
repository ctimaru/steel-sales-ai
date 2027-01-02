"""Private PDF extraction through the mounted disabled-by-default route."""
import hashlib
import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
from app.net_pro_producers_catalog_b1 import CatalogueRejected
from app.super_ai1_private_pdf import interpret_private_pdf, MAX_BYTES
from app.main import app
from test_net_pro_producers_catalog_b3b_pdf import pdf_bytes
REQUEST="Richiesta 40 pz tubo 200x100x6 S355J2H EN 10219 lunghezza 12 m"
def private_fixture():
    content=pdf_bytes([REQUEST])
    return content,interpret_private_pdf(content)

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
        client=TestClient(app)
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
