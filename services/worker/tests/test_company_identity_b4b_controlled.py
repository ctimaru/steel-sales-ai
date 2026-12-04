import json
import unittest
from unittest.mock import AsyncMock

from app.company_identity_b4b_controlled import (
    MODEL,SCOPE,SQL_RESERVE,SQL_CLAIM,SQL_RECORD,run_controlled,create_gateway_generator,
)
from app.company_identity_b4_adviser import prepare

ID="00000000-0000-4000-8000-000000000101"
RID="00000000-0000-4000-8000-000000000102"
REQ="00000000-0000-4000-8000-000000000103"
TOKEN="00000000-0000-4000-8000-000000000104"
BINDING="b"*64
PACKET={"field":"legal_name","status":"mixed","reliability":"low",
 "reasons":["fresh_matches","fresh_conflicts"],
 "counts":{"fresh_matches":1,"fresh_conflicts":1,"historical_matches":0,
 "historical_conflicts":0,"unusable":0,"fresh_vies_matches":1},
 "allowed_actions":["review_contradiction","refresh_independent_source"]}
PERMIT={"id":RID,"scope":SCOPE,"model":MODEL,"provider":"openai","digest":"a"*64,
 "reservedMicrousd":25000,"maxInputTokens":1024,"maxOutputTokens":160,
 "expiresAt":"1970-01-01T00:17:10+00:00","packet":PACKET}
ADVICE={"reason_order":["fresh_conflicts","fresh_matches"],"next_action":"review_contradiction"}
RESPONSE={"id":"synthetic-generation","model":MODEL,
 "usage":{"prompt_tokens":300,"completion_tokens":50,"total_tokens":350},
 "choices":[{"finish_reason":"stop","message":{"content":json.dumps(ADVICE)}}]}


class SharedBudgetTest(unittest.IsolatedAsyncioTestCase):
    async def run_case(self,query,gateway):
        return await run_controlled(assessment_id=ID,request_id=REQ,credential_binding=BINDING,
                                    query=query,gateway=gateway,clock=lambda:1000)

    async def test_no_reservation_no_send(self):
        for result in (None,{**PERMIT,"scope":"net-eu-g2"},{**PERMIT,"packet":{**PACKET,"private_name":"do not send"}}):
            q,g=AsyncMock(return_value=result),AsyncMock()
            r=await self.run_case(q,g)
            self.assertFalse(r["model_attempted"])
            g.assert_not_awaited()
            q.assert_awaited_once()

    async def test_committed_claim_before_gateway_and_exact_receipt(self):
        order=[]
        async def query(statement,args):
            order.append(statement)
            if statement==SQL_RESERVE:return PERMIT
            if statement==SQL_CLAIM:return TOKEN
            self.assertEqual(args,[RID,"a"*64,TOKEN,"response_received","synthetic-generation",300,50,ADVICE])
            return True
        async def gateway(packet,permit,timeout):
            order.append("gateway")
            self.assertEqual(packet,PACKET)
            self.assertEqual(permit["scope"],SCOPE)
            return RESPONSE
        r=await self.run_case(query,gateway)
        self.assertEqual(order,[SQL_RESERVE,SQL_CLAIM,"gateway",SQL_RECORD])
        self.assertEqual(r["state"],"awaiting_reconciliation")
        self.assertFalse(r["advisory_available"])

    async def test_claim_denied_safely_not_sent(self):
        q,g=AsyncMock(side_effect=[PERMIT,None,True]),AsyncMock()
        r=await self.run_case(q,g)
        self.assertEqual(r["state"],"not_sent")
        g.assert_not_awaited()
        self.assertEqual(q.await_args.args[1],[RID,"a"*64,None,"not_sent",None,None,None,None])

    async def test_ambiguous_claim_no_refund(self):
        q,g=AsyncMock(side_effect=[PERMIT,RuntimeError("ambiguous")]),AsyncMock()
        r=await self.run_case(q,g)
        self.assertEqual(r["state"],"claim_unverified")
        self.assertEqual(q.await_count,2)
        g.assert_not_awaited()

    async def test_timeout_keeps_uncertain_slot(self):
        q,g=AsyncMock(side_effect=[PERMIT,TOKEN,True]),AsyncMock(side_effect=TimeoutError())
        r=await self.run_case(q,g)
        self.assertEqual(r["state"],"receipt_held")
        self.assertEqual(q.await_args.args[1],[RID,"a"*64,TOKEN,"uncertain",None,None,None,None])
        g.assert_awaited_once()

    async def test_bad_output_accounted_without_advice(self):
        q,g=AsyncMock(side_effect=[PERMIT,TOKEN,True]),AsyncMock(return_value={**RESPONSE,"model":"other"})
        r=await self.run_case(q,g)
        self.assertEqual(r["state"],"receipt_held")
        self.assertEqual(q.await_args.args[1],[RID,"a"*64,TOKEN,"response_received","synthetic-generation",300,50,None])

    async def test_rejected_settlement_no_retry(self):
        q,g=AsyncMock(side_effect=[PERMIT,TOKEN,False]),AsyncMock(return_value=RESPONSE)
        r=await self.run_case(q,g)
        self.assertEqual(r["state"],"settlement_unverified")
        self.assertFalse(r["advisory_available"])
        self.assertEqual(q.await_count,3)
        g.assert_awaited_once()

    def test_key_binding_required(self):
        with self.assertRaises(ValueError):
            create_gateway_generator("synthetic-key",BINDING)
