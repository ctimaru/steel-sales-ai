"""B4 bounded advisory adapter. Deterministic evidence remains authoritative.

The model receives only enums and bounded counts, not owner/company identifiers,
names, VAT numbers, source URLs, notes or page content. No live caller exists.
A trusted durable budget adapter must reserve and settle before enabling calls.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import re
import time
from dataclasses import dataclass
from typing import Any, Awaitable, Callable

SCOPE = "company-identity-b4"
VERSION = "company-identity-b4-adviser-v1"
MAX_INPUT_TOKENS = 1024
MAX_OUTPUT_TOKENS = 160
MAX_RESPONSE_BYTES = 2048
MAX_CALL_SECONDS = 20
FIELDS = {"legal_name", "vat_id", "registration_id"}
REASONS = {
    "unsupported_country", "no_exact_receipt", "source_or_ledger_blocked",
    "too_many_sources", "fresh_matches", "fresh_conflicts", "historical_matches",
    "historical_conflicts", "unusable_observation", "missing_field_evidence",
}
COUNTS = {"fresh_matches", "fresh_conflicts", "historical_matches",
          "historical_conflicts", "unusable", "fresh_vies_matches"}
STRENGTH = {"not_assessable", "low", "moderate", "strong"}
ACTIONS = {
    "corroborated": ("handoff_governed_review", "refresh_independent_source"),
    "conflicting_evidence": ("review_contradiction", "refresh_independent_source"),
    "mixed": ("review_contradiction", "refresh_independent_source"),
    "historical_only": ("refresh_independent_source", "request_current_evidence"),
    "insufficient": ("request_current_evidence",),
    "blocked": ("resolve_source_governance",),
}
SYSTEM_PROMPT = (
    "You are an advisory assistant for already validated evidence findings. "
    "Return exactly one JSON object with keys reason_order and next_action. "
    "reason_order must be a permutation of all supplied reason codes. "
    "next_action must be one supplied allowed_action. Do not invent evidence, "
    "facts, legal conclusions, confidence values, URLs, or permissions. "
    "The deterministic status and reliability are fixed. No tools."
)


@dataclass(frozen=True)
class Prepared:
    digest: str
    packet: dict[str, Any]


def prepare(assessment: object) -> Prepared:
    if not isinstance(assessment, dict) or assessment.get("contract") != "company-identity-b4-v1":
        raise ValueError("invalid assessment contract")
    field, status = assessment.get("field"), assessment.get("status")
    reliability = assessment.get("reliability")
    digest = assessment.get("snapshot_hash")
    reasons, counts = assessment.get("reasons"), assessment.get("counts")
    if (not isinstance(field, str) or field not in FIELDS
            or not isinstance(status, str) or status not in ACTIONS
            or not isinstance(reliability, str) or reliability not in STRENGTH
            or not isinstance(digest, str) or not re.fullmatch(r"[a-f0-9]{64}", digest)
            or assessment.get("ai_used") is not False
            or assessment.get("applied") is not False
            or assessment.get("legal_identity_verified") is not False
            or not isinstance(reasons, list) or not 1 <= len(reasons) <= len(REASONS)
            or any(not isinstance(x, str) or x not in REASONS for x in reasons)
            or len(set(reasons)) != len(reasons)
            or not isinstance(counts, dict) or set(counts) != COUNTS
            or any(type(x) is not int or not 0 <= x <= 30 for x in counts.values())):
        raise ValueError("invalid bounded evidence fields")
    if (counts["fresh_vies_matches"] > counts["fresh_matches"]
            or sum(v for k, v in counts.items() if k != "fresh_vies_matches") > 30):
        raise ValueError("invalid evidence count consistency")
    actions = ACTIONS[status]
    # Explicitly avoid model suggestions for blocked / insufficient cases.
    if status == "insufficient" and field == "registration_id":
        actions = ("request_registration_evidence",)
    packet = {"field": field, "status": status, "reliability": reliability,
              "reasons": list(reasons), "counts": dict(counts),
              "allowed_actions": list(actions)}
    encoded = json.dumps(packet, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    if len(encoded.encode("utf-8")) > 1024:
        raise ValueError("model packet exceeds limit")
    binding = hashlib.sha256((digest + "\n" + encoded).encode("utf-8")).hexdigest()
    return Prepared(binding, packet)


def validate_output(raw: object, prepared: Prepared) -> dict[str, Any] | None:
    if not isinstance(raw, str) or len(raw.encode("utf-8")) > MAX_RESPONSE_BYTES:
        return None

    def unique_keys(pairs):
        result = {}
        for k, v in pairs:
            if k in result:
                raise ValueError("duplicate key")
            result[k] = v
        return result

    try:
        value = json.loads(raw, object_pairs_hook=unique_keys)
    except (ValueError, RecursionError):
        return None
    if not isinstance(value, dict) or set(value) != {"reason_order", "next_action"}:
        return None
    order, action = value["reason_order"], value["next_action"]
    if (not isinstance(order, list) or any(not isinstance(x, str) for x in order)
            or sorted(order) != sorted(prepared.packet["reasons"])
            or not isinstance(action, str) or action not in prepared.packet["allowed_actions"]):
        return None
    return {"reason_order": order, "next_action": action}


def _permit_ok(permit: object, p: Prepared, model: str, now: float) -> bool:
    return bool(isinstance(permit, dict)
        and isinstance(permit.get("id"), str)
        and re.fullmatch(r"[A-Za-z0-9._:-]{1,160}", permit["id"])
        and permit.get("scope") == SCOPE and permit.get("digest") == p.digest
        and permit.get("model") == model and permit.get("provider") == "existing_research"
        and type(permit.get("expires_at")) in (int, float)
        and now < permit["expires_at"] <= now + 60
        and permit.get("max_input_tokens") == MAX_INPUT_TOKENS
        and permit.get("max_output_tokens") == MAX_OUTPUT_TOKENS
        and type(permit.get("reserved_microusd")) is int and permit["reserved_microusd"] > 0)


def _fallback(p: Prepared, reason: str) -> dict[str, Any]:
    return {"contract": VERSION, "status": p.packet["status"],
            "reliability": p.packet["reliability"], "reason_order": p.packet["reasons"],
            "next_action": p.packet["allowed_actions"][0], "ai_used": False,
            "reason": reason, "applied": False, "legal_identity_verified": False}


async def advise(assessment: object, *, model: str,
                 reserve: Callable[[dict], Awaitable[dict | None]],
                 generate: Callable[[dict, dict], Awaitable[dict]],
                 settle: Callable[[dict], Awaitable[bool]],
                 clock: Callable[[], float] = time.time) -> dict:
    p = prepare(assessment)
    if p.packet["status"] in ("blocked", "insufficient") or (
            len(p.packet["reasons"]) == 1 and len(p.packet["allowed_actions"]) == 1):
        return _fallback(p, "no_model_needed")
    if not isinstance(model, str) or not re.fullmatch(r"[A-Za-z0-9._:/-]{1,160}", model):
        return _fallback(p, "model_unavailable")
    try:
        permit = await reserve({"scope": SCOPE, "digest": p.digest, "model": model,
            "provider": "existing_research", "max_input_tokens": MAX_INPUT_TOKENS,
            "max_output_tokens": MAX_OUTPUT_TOKENS})
    except Exception:
        return _fallback(p, "budget_unavailable")
    now = clock()
    if not _permit_ok(permit, p, model, now):
        return _fallback(p, "budget_unavailable")
    receipt = {"reservation_id": permit["id"], "digest": p.digest,
               "outcome": "uncertain", "usage": None, "accepted": False}
    accepted = None
    try:
        # A single bounded attempt. Timeout is uncertain billing, never a retry.
        result = await asyncio.wait_for(generate(p.packet, permit),
                                        min(MAX_CALL_SECONDS, permit["expires_at"] - now))
        if isinstance(result, dict):
            receipt["outcome"] = "response_received"
            usage = result.get("usage")
            if (isinstance(usage, dict) and set(usage) == {"input_tokens", "output_tokens"}
                    and type(usage["input_tokens"]) is int and type(usage["output_tokens"]) is int
                    and 0 < usage["input_tokens"] <= MAX_INPUT_TOKENS
                    and 0 < usage["output_tokens"] <= MAX_OUTPUT_TOKENS):
                receipt["usage"] = usage
                accepted = validate_output(result.get("content"), p)
                receipt["accepted"] = accepted is not None
    except Exception:
        pass
    try:
        settled = await settle(receipt)
    except Exception:
        settled = False
    if settled is not True:
        return _fallback(p, "settlement_unavailable")
    if accepted is None:
        return _fallback(p, "model_response_unusable")
    return {"contract": VERSION, "status": p.packet["status"], "reliability": p.packet["reliability"],
            **accepted, "ai_used": True, "reservation_id": permit["id"], "digest": p.digest,
            "applied": False, "legal_identity_verified": False}


def research_generator(reader):
    """Reuse the existing NET-RESEARCH1 HuggingFaceReader client/model.
    Construct only in an authorized trusted runner; no credential loading here.
    There is no live caller until B4 budget and settlement are installed.
    """
    async def generate(packet: dict, permit: dict) -> dict:
        if permit.get("model") != reader.model or permit.get("scope") != SCOPE:
            raise ValueError("wrong model or scope")
        response = await asyncio.to_thread(reader.client.chat_completion,
            messages=[{"role": "system", "content": SYSTEM_PROMPT},
                      {"role": "user", "content": json.dumps(packet, sort_keys=True)}],
            model=reader.model, max_tokens=MAX_OUTPUT_TOKENS, temperature=0.1)
        usage = getattr(response, "usage", None)
        return {"content": response.choices[0].message.content,
                "usage": {"input_tokens": getattr(usage, "prompt_tokens", None),
                          "output_tokens": getattr(usage, "completion_tokens", None)}}
    return generate
