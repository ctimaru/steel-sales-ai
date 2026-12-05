"""Claim-bound evidence refresh; reuse the protected NET-IT-VIES1 readers.

No CLI, credentials, schedule, publication or DB writes in this module.
A trusted OPS1 caller must commit an explicitly authorized one-use dispatch
before passing its exact packet. The caller records the typed result using
the protected B5.B record function. Never use raw owner URLs or request data.
"""
from __future__ import annotations

import asyncio
import re
from html import unescape

from .company_discovery import canonical_domain
from .net_it_auto2_reviewer import RESTRICTED_REUSE
from .net_it_vies1_unblock import read_official_site, ViesGate, page_hash, legal_form_key, WINDING_UP_RE
from .net_vat1_extract import it_vat_ok, find_firstparty_vat, VAT_CUE, CREDIT_CUE


def _normalized(value: str) -> str:
    return " ".join(unescape(value or "").lower().split())


def exact_named_vat(text: str, name: str, vat: str) -> bool:
    """Require the exact full name and expected VAT cue close on the same page.

    Do not use partial/fuzzy names, page footer credits or crawler VAT fallback.
    """
    text = _normalized(text)
    name = _normalized(name)
    if not name or len(name) < 5:
        return False
    for hit in VAT_CUE.finditer(text):
        if hit.group(1) != vat or CREDIT_CUE.search(text[max(0, hit.start()-80):hit.start()]):
            continue
        neighborhood=text[max(0,hit.start()-180):hit.end()+80]
        if re.search(r"(?<![\w.])"+re.escape(name)+r"(?!\w)",neighborhood):
            return True
    return False


async def observe_claim(packet, client, vies: ViesGate):
    if (not isinstance(packet,dict) or packet.get("contract")!="company-identity-b5b-context-v1"
        or packet.get("scope")!="claim_bound_legal_name" or packet.get("status")!="ready"
        or packet.get("applies") is not False
        or not re.fullmatch(r"[a-f0-9]{64}",str(packet.get("snapshot_hash","")))
        or not isinstance(packet.get("request_id"),str)):
        raise ValueError("committed claim-bound dispatch required")
    name,vat,domain,url=(packet.get(k) for k in ("proposed_name","vat","domain","website_url"))
    if (not all(isinstance(v,str) for v in (name,vat,domain,url)) or not it_vat_ok(vat)
        or not legal_form_key(name) or WINDING_UP_RE.search(name) or len(name)>255
        or not url.startswith("https://") or canonical_domain(url)!=domain):
        return {"reason":"reader_unavailable"}
    try:
        # Protected existing fetcher, fixed same-domain HTTPS navigation;
        # never navigate the owner-supplied evidence reference.
        pages=await asyncio.wait_for(read_official_site(client,{"website_url":url,"domain":domain}),50)
        if not pages:
            return {"reason":"site_unavailable"}
        texts=[str(p.text) for p in pages]
        if any(RESTRICTED_REUSE.search(t) for t in texts):
            return {"reason":"reuse_restricted"}
        finding=find_firstparty_vat(texts,name)
        if finding.outcome!="found" or finding.page_index is None:
            return {"reason":"missing_vat"}
        if finding.vat_id!=vat:
            return {"reason":"vat_differs"}
        if not exact_named_vat(texts[finding.page_index],name,vat):
            return {"reason":"missing_name"}
        page=pages[finding.page_index]
        if (not isinstance(page.url,str) or len(page.url)>500 or canonical_domain(page.url)!=domain
            or not re.fullmatch(r"https://[A-Za-z0-9.-]+(/[A-Za-z0-9._~/%+-]*)?",page.url)):
            return {"reason":"site_unavailable"}
        answer=await asyncio.wait_for(vies.check(vat,name),25)
        if answer.get("status")=="not_in_vies":
            return {"reason":"not_in_vies"}
        if answer.get("status")!="valid":
            return {"reason":"vies_unavailable"}
        registered=answer.get("registered_name")
        if not isinstance(registered,str) or not legal_form_key(registered) or len(registered)>255:
            return {"reason":"missing_name"}
        if WINDING_UP_RE.search(registered) or _normalized(registered)!=_normalized(name):
            # Do not retain another legal holder or a possible personal name.
            return {"reason":"name_differs"}
        return {"reason":"exact_name_and_vat","vat":vat,"registered_name":registered,
                "vies_status":"valid","first_party_exact_name":True,
                "source_url":page.url,"page_hash":page_hash([page])}
    except Exception:
        return {"reason":"reader_unavailable"}


async def run_approved_refresh(*,request_id,snapshot_hash,note,query,client,vies):
    """Injected trusted committed SQL connection; no retries or key loading.

    The external runner is responsible for authenticating the real Platform
    owner and explicit approval. Failure after dispatch is held for review.
    """
    packet=await query("SELECT private.company_identity_b5b_dispatch($1::uuid,$2::text,$3::text)",
                       [request_id,snapshot_hash,note])
    if not isinstance(packet,dict) or packet.get("request_id")!=request_id or packet.get("snapshot_hash")!=snapshot_hash:
        return {"status":"not_dispatched","applied":False}
    result=await observe_claim(packet,client,vies)
    return await query("SELECT private.company_identity_b5b_record($1::uuid,$2::text,$3::jsonb)",
                       [request_id,snapshot_hash,result])
