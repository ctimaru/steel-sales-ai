import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from app.company_identity_b5b_refresh import observe_claim, run_approved_refresh, exact_named_vat

NAME="B5B Revised Steel S.r.l."
VAT="98765432103"
DOMAIN="b5b-direct.example.test"
PACKET={"contract":"company-identity-b5b-context-v1","scope":"claim_bound_legal_name",
 "status":"ready","applies":False,"snapshot_hash":"a"*64,"request_id":"synthetic-request",
 "proposed_name":NAME,"vat":VAT,"domain":DOMAIN,"website_url":"https://"+DOMAIN+"/"}
PAGE=SimpleNamespace(url="https://"+DOMAIN+"/legal",text=NAME+" Partita IVA "+VAT)
ANSWER={"status":"valid","registered_name":NAME}

class ClaimRefreshTest(unittest.IsolatedAsyncioTestCase):
    async def observed(self,pages,answer):
        vies=SimpleNamespace(check=AsyncMock(return_value=answer))
        with patch("app.company_identity_b5b_refresh.read_official_site",new=AsyncMock(return_value=pages)):
            result=await observe_claim(PACKET,None,vies)
        return result,vies

    async def test_exact_name_same_vat(self):
        r,v=await self.observed([PAGE],ANSWER)
        self.assertEqual(r["reason"],"exact_name_and_vat")
        self.assertEqual(r["source_url"],PAGE.url)
        self.assertEqual(len(r["page_hash"]),64)
        self.assertNotIn("text",r)
        v.check.assert_awaited_once_with(VAT,NAME)

    async def test_missing_vat_no_crawler_fallback(self):
        r,v=await self.observed([SimpleNamespace(url=PAGE.url,text=NAME)],ANSWER)
        self.assertEqual(r["reason"],"missing_vat")
        v.check.assert_not_awaited()

    async def test_exact_name_credit(self):
        self.assertFalse(exact_named_vat("Powered by "+NAME+" Partita IVA "+VAT,NAME,VAT))
        r,v=await self.observed([SimpleNamespace(url=PAGE.url,text="Unrelated legal name Partita IVA "+VAT)],ANSWER)
        self.assertEqual(r["reason"],"missing_name")
        v.check.assert_not_awaited()

    async def test_other_holder_not_retained(self):
        r,v=await self.observed([PAGE],{"status":"valid","registered_name":"Other Company S.r.l."})
        self.assertEqual(r,{"reason":"name_differs"})
        v.check.assert_awaited_once()

    async def test_vies_unavailable_or_not_listed(self):
        for status in ("unavailable","not_in_vies"):
            r,_=await self.observed([PAGE],{"status":status})
            self.assertEqual(r["reason"],"vies_unavailable" if status=="unavailable" else "not_in_vies")

    async def test_no_dispatch_no_reader(self):
        q=AsyncMock(return_value=None)
        with patch("app.company_identity_b5b_refresh.read_official_site",new=AsyncMock()) as reader:
            r=await run_approved_refresh(request_id=PACKET["request_id"],snapshot_hash=PACKET["snapshot_hash"],
               note="Synthetic exact approval",query=q,client=None,vies=None)
            self.assertEqual(r["status"],"not_dispatched")
            reader.assert_not_awaited()

    async def test_dispatch_reader_record(self):
        q=AsyncMock(side_effect=[PACKET,{"status":"recorded","outcome":"corroborated","applied":False}])
        with patch("app.company_identity_b5b_refresh.read_official_site",new=AsyncMock(return_value=[PAGE])) as reader:
            r=await run_approved_refresh(request_id=PACKET["request_id"],snapshot_hash=PACKET["snapshot_hash"],
               note="Synthetic exact approval",query=q,client=None,vies=SimpleNamespace(check=AsyncMock(return_value=ANSWER)))
        self.assertEqual(r["status"],"recorded")
        self.assertIn("dispatch",q.await_args_list[0].args[0])
        self.assertIn("record",q.await_args_list[1].args[0])
        self.assertEqual(q.await_args_list[1].args[1][2]["reason"],"exact_name_and_vat")
        reader.assert_awaited_once()
