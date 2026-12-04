import json
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

from app.company_identity_b4_adviser import (
    SCOPE, MAX_INPUT_TOKENS, MAX_OUTPUT_TOKENS, advise, prepare,
    validate_output, research_generator,
)


def assessment(**updates):
    return {"contract": "company-identity-b4-v1", "field": "legal_name",
            "status": "mixed", "reliability": "low",
            "reasons": ["fresh_matches", "fresh_conflicts"],
            "counts": {"fresh_matches": 1, "fresh_conflicts": 1, "historical_matches": 0,
                       "historical_conflicts": 0, "unusable": 0, "fresh_vies_matches": 1},
            "snapshot_hash": "a"*64, "applied": False, "legal_identity_verified": False,
            "ai_used": False, "correction_id": "PRIVATE-ID", "evidence": [{"source_reference": "https://private.test/"}],
            "owner_note": "NEVER_SEND", "proposed_value": "Private legal name", **updates}


def permit(p):
    return {"id":"reservation-1","scope":SCOPE,"digest":p["digest"],
            "model":"configured-model","provider":"existing_research",
            "expires_at":1030,"reserved_microusd":1000,
            "max_input_tokens":MAX_INPUT_TOKENS,"max_output_tokens":MAX_OUTPUT_TOKENS}


def good():
    return {"content":json.dumps({"reason_order":["fresh_conflicts","fresh_matches"],
                                 "next_action":"review_contradiction"}),
            "usage":{"input_tokens":120,"output_tokens":25}}


class PrepareTest(unittest.TestCase):
    def test_packet_minimizes_and_binds(self):
        p=prepare(assessment())
        serialized=json.dumps(p.packet)
        for value in ("PRIVATE-ID","private.test","NEVER_SEND","Private legal name","snapshot_hash"):
            self.assertNotIn(value,serialized)
        self.assertNotEqual(p.digest,prepare(assessment(snapshot_hash="b"*64)).digest)
        self.assertEqual(p.digest,prepare(assessment(owner_note="other")).digest)

    def test_invalid_packet_rejected(self):
        for patch in ({"applied":True},{"ai_used":True},{"legal_identity_verified":True},
                      {"reliability":0.99},{"reasons":["invented"]},{"field":"description"},
                      {"counts":{"fresh_matches":99}},{"snapshot_hash":"invalid"}):
            with self.subTest(patch=patch), self.assertRaises(ValueError):
                prepare(assessment(**patch))

    def test_model_cannot_invent_status_reason_or_action(self):
        p=prepare(assessment())
        self.assertIsNotNone(validate_output(good()["content"],p))
        for value in ('{"reason_order":["fresh_matches"],"next_action":"review_contradiction"}',
                      '{"reason_order":["fresh_conflicts","fresh_matches"],"next_action":"publish"}',
                      '{"reason_order":["fresh_conflicts","fresh_matches"],"next_action":"review_contradiction","status":"verified"}',
                      '{"reason_order":["fresh_conflicts","fresh_matches"],"next_action":"publish","next_action":"review_contradiction"}',
                      'prefix '+good()["content"],'x'*2049):
            self.assertIsNone(validate_output(value,p))


class AdviserTest(unittest.IsolatedAsyncioTestCase):
    async def run_advice(self, **kw):
        return await advise(kw.pop("assessment", assessment()), model="configured-model",
                            clock=lambda:1000, **kw)

    async def test_no_budget_no_provider(self):
        generate=AsyncMock()
        settle=AsyncMock()
        result=await self.run_advice(reserve=AsyncMock(return_value=None),generate=generate,settle=settle)
        self.assertFalse(result["ai_used"])
        generate.assert_not_awaited()
        settle.assert_not_awaited()

    async def test_blocked_never_reserves(self):
        reserve=AsyncMock()
        result=await self.run_advice(assessment=assessment(status="blocked"),
            reserve=reserve,generate=AsyncMock(),settle=AsyncMock())
        self.assertEqual(result["next_action"],"resolve_source_governance")
        reserve.assert_not_awaited()

    async def test_valid_permit_and_settlement_preserve_deterministic_outcome(self):
        async def reserve(p): return permit(p)
        generate=AsyncMock(return_value=good())
        settle=AsyncMock(return_value=True)
        result=await self.run_advice(reserve=reserve,generate=generate,settle=settle)
        self.assertTrue(result["ai_used"])
        self.assertEqual(result["status"],"mixed")
        self.assertEqual(result["reliability"],"low")
        self.assertFalse(result["applied"])
        self.assertFalse(result["legal_identity_verified"])
        generate.assert_awaited_once()
        settle.assert_awaited_once()
        self.assertTrue(settle.await_args.args[0]["accepted"])

    async def test_wrong_digest_or_expired_permit_no_provider(self):
        for patch in ({"digest":"wrong"},{"expires_at":999},{"scope":"net-eu-g2"}):
            async def reserve(p): return {**permit(p),**patch}
            generate=AsyncMock()
            result=await self.run_advice(reserve=reserve,generate=generate,settle=AsyncMock())
            self.assertFalse(result["ai_used"])
            generate.assert_not_awaited()

    async def test_unsettled_or_unusable_never_becomes_ai_result(self):
        async def reserve(p): return permit(p)
        for response, settled in ((good(),False),({"content":"bad","usage":good()["usage"]},True),
             ({**good(),"usage":{"input_tokens":99999,"output_tokens":1}},True)):
            settle=AsyncMock(return_value=settled)
            result=await self.run_advice(reserve=reserve,generate=AsyncMock(return_value=response),settle=settle)
            self.assertFalse(result["ai_used"])
            settle.assert_awaited_once()

    async def test_provider_error_settles_uncertain_once(self):
        async def reserve(p): return permit(p)
        generate=AsyncMock(side_effect=RuntimeError("provider unavailable"))
        settle=AsyncMock(return_value=True)
        result=await self.run_advice(reserve=reserve,generate=generate,settle=settle)
        self.assertFalse(result["ai_used"])
        generate.assert_awaited_once()
        self.assertEqual(settle.await_args.args[0]["outcome"],"uncertain")

    async def test_existing_research_transport_mocked(self):
        reader=SimpleNamespace(model="configured-model",client=SimpleNamespace(
            chat_completion=Mock(return_value=SimpleNamespace(
                choices=[SimpleNamespace(message=SimpleNamespace(content=good()["content"]))],
                usage=SimpleNamespace(prompt_tokens=120,completion_tokens=25)))))
        async def reserve(p): return permit(p)
        result=await self.run_advice(reserve=reserve,generate=research_generator(reader),settle=AsyncMock(return_value=True))
        self.assertTrue(result["ai_used"])
        kwargs=reader.client.chat_completion.call_args.kwargs
        self.assertEqual(kwargs["model"],reader.model)
        self.assertEqual(kwargs["max_tokens"],MAX_OUTPUT_TOKENS)
        self.assertNotIn("PRIVATE-ID",str(kwargs))
