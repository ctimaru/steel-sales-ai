"""B4.B shared-ledger controlled Gateway adapter.

No credentials loaded, no route/scheduler, no automatic activation/retry.
query is the protected maintenance connection, with each call committed
before returning a scalar. Its identity/target/key attestation must be
verified by the existing OPS1 procedure, not by this adapter.
"""
from __future__ import annotations

import asyncio
from datetime import datetime
import hashlib
import json
import re
import time
import uuid

from .company_identity_b4_adviser import prepare, validate_output, SYSTEM_PROMPT

MODEL = "openai/gpt-5.4-mini"
SCOPE = "company-identity-b4"
ENDPOINT = "https://ai-gateway.vercel.sh/v1/chat/completions"
MAX_RESPONSE = 16384
SQL_RESERVE = "SELECT private.company_identity_b4b_reserve($1::uuid,$2::uuid,$3::text) AS value"
SQL_CLAIM = "SELECT private.company_identity_b4b_claim($1::uuid,$2::text,$3::text) AS value"
SQL_RECORD = "SELECT private.company_identity_b4b_record($1::uuid,$2::text,$3::uuid,$4::text,$5::text,$6::bigint,$7::bigint,$8::jsonb) AS value"


def _uuid(value):
    try:
        return isinstance(value, str) and str(uuid.UUID(value)) == value.lower()
    except (ValueError, AttributeError):
        return False


def _result(state, attempted=False):
    return {"contract":"company-identity-b4b-dispatch-v1","state":state,
            "model_attempted":attempted,"advisory_available":False,"applied":False}


def _verify_permit(p, now):
    if (not isinstance(p, dict) or not _uuid(p.get("id")) or p.get("scope") != SCOPE
            or p.get("model") != MODEL or p.get("provider") != "openai"
            or p.get("reservedMicrousd") != 25000 or p.get("maxInputTokens") != 1024
            or p.get("maxOutputTokens") != 160 or not isinstance(p.get("digest"), str)
            or not re.fullmatch(r"[a-f0-9]{64}",p["digest"])):
        raise ValueError("invalid shared budget permit")
    deadline=datetime.fromisoformat(p["expiresAt"].replace("Z","+00:00"))
    if deadline.tzinfo is None or not now < deadline.timestamp() <= now+60:
        raise ValueError("expired shared permit")
    packet=p["packet"]
    prepared=prepare({"contract":"company-identity-b4-v1",**packet,
        "snapshot_hash":p["digest"],"applied":False,"legal_identity_verified":False,"ai_used":False})
    if packet != prepared.packet or packet["status"] in ("blocked","insufficient"):
        raise ValueError("invalid minimized packet")
    return prepared,deadline.timestamp()


def _receipt(response, prepared):
    if not isinstance(response,dict):
        return None,None,None,None
    generation=response.get("id")
    generation=generation if isinstance(generation,str) and re.fullmatch(r"[A-Za-z0-9._:-]{1,160}",generation) else None
    usage=response.get("usage")
    inputs=outputs=None
    if isinstance(usage,dict):
        a,b,total=usage.get("prompt_tokens"),usage.get("completion_tokens"),usage.get("total_tokens")
        if type(a) is int and type(b) is int and type(total) is int and 0<=a<=10_000_000 and 0<=b<=10_000_000 and total==a+b:
            inputs,outputs=a,b
    advice=None
    choices=response.get("choices")
    if generation and inputs is not None and 1<=inputs<=1024 and 1<=outputs<=160 and response.get("model")==MODEL:
        if isinstance(choices,list) and len(choices)==1 and isinstance(choices[0],dict) and choices[0].get("finish_reason")=="stop":
            message=choices[0].get("message")
            if isinstance(message,dict) and not message.get("tool_calls"):
                advice=validate_output(message.get("content"),prepared)
    return generation,inputs,outputs,advice


async def run_controlled(*,assessment_id,request_id,credential_binding,query,gateway,clock=time.time):
    if not _uuid(assessment_id) or not _uuid(request_id) or not isinstance(credential_binding,str) or not re.fullmatch(r"[a-f0-9]{64}",credential_binding):
        raise ValueError("explicit assessment/request/key binding required")
    try:
        permit=await query(SQL_RESERVE,[assessment_id,request_id,credential_binding])
        if permit is None:
            return _result("not_authorized")
        prepared,deadline=_verify_permit(permit,clock())
    except Exception:
        return _result("reservation_unverified")
    rid,digest=permit["id"],permit["digest"]
    try:
        token=await query(SQL_CLAIM,[rid,digest,credential_binding])
    except Exception:
        # Ambiguous committed claim: never refund or send.
        return _result("claim_unverified")
    if token is None:
        try:
            ok=await query(SQL_RECORD,[rid,digest,None,"not_sent",None,None,None,None])
        except Exception:
            ok=False
        return _result("not_sent" if ok is True else "settlement_unverified")
    if not _uuid(token):
        return _result("claim_unverified")
    outcome="uncertain"
    generation=inputs=outputs=advice=None
    attempted=False
    try:
        remaining=min(15,deadline-clock())
        if remaining<=0:
            raise TimeoutError("permit expired")
        attempted=True
        response=await asyncio.wait_for(gateway(prepared.packet,permit,remaining),remaining)
        outcome="response_received"
        generation,inputs,outputs,advice=_receipt(response,prepared)
    except Exception:
        # After claim a timeout/crash is never refunded as not_sent.
        pass
    try:
        ok=await query(SQL_RECORD,[rid,digest,token,outcome,generation,inputs,outputs,advice])
    except Exception:
        ok=False
    if ok is not True:
        return _result("settlement_unverified",attempted)
    return _result("awaiting_reconciliation" if advice is not None else "receipt_held",attempted)


def create_gateway_generator(key, credential_binding):
    """Same fixed Gateway/provider as G2.B2, dedicated attested key only.

    Use exclusively inside the separately authorized protected runner.
    No retry, redirect, alternate provider, or raw response logging.
    """
    if (not isinstance(key,str) or not 8<=len(key)<=2048 or re.search(r"\s",key)
            or hashlib.sha256(key.encode()).hexdigest()!=credential_binding):
        raise ValueError("credential binding mismatch")
    async def gateway(packet,permit,timeout):
        import httpx
        if permit.get("scope")!=SCOPE or permit.get("model")!=MODEL or permit.get("provider")!="openai":
            raise ValueError("invalid scoped permit")
        schema={"type":"object","properties":{
            "reason_order":{"type":"array","items":{"type":"string","enum":packet["reasons"]}},
            "next_action":{"type":"string","enum":packet["allowed_actions"]}},
            "required":["reason_order","next_action"],"additionalProperties":False}
        body={"model":MODEL,"stream":False,"max_tokens":160,"reasoning":{"effort":"low"},
              "messages":[{"role":"system","content":SYSTEM_PROMPT},
                          {"role":"user","content":json.dumps(packet,sort_keys=True)}],
              "response_format":{"type":"json_schema","json_schema":{"name":"identity_b4_advice","schema":schema}},
              "providerOptions":{"gateway":{"only":["openai"],"zeroDataRetention":True,"disallowPromptTraining":True}}}
        payload=json.dumps(body,separators=(",",":")).encode()
        if len(payload)>4096:
            raise ValueError("request exceeds bound")
        async with httpx.AsyncClient(timeout=timeout,follow_redirects=False,trust_env=False) as client:
            async with client.stream("POST",ENDPOINT,content=payload,headers={
                "Authorization":"Bearer "+key,"Content-Type":"application/json"}) as response:
                if response.status_code!=200:
                    raise RuntimeError("Gateway response unavailable")
                data=bytearray()
                async for chunk in response.aiter_bytes():
                    data.extend(chunk)
                    if len(data)>MAX_RESPONSE:
                        raise ValueError("response exceeds bound")
                return json.loads(data)
    return gateway
