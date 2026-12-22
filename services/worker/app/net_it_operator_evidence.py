"""Conservative, read-only website operator evidence for the recovery pilot.

This is not legal identity verification, a VAT registry check, or a publisher.
It consumes only pages already obtained by the canonical protected AUTO2 reader.
It returns a status, never a name, VAT number, page body, or correction payload.
"""
from __future__ import annotations

import re
from urllib.parse import urlsplit

_FORM = r"(?:s\.?\s*r\.?\s*l\.?(?:\s*s\.?)?|s\.?\s*p\.?\s*a\.?|s\.?\s*a\.?\s*s\.?|s\.?\s*n\.?\s*c\.?)"
_NAME = rf"(?P<name>[\w&.'\- ]{{2,100}}?\s+{_FORM})"
_VAT = r"(?:partita\s+iva|p\.?\s*iva)\s*[: ]\s*(?:IT\s*)?(?P<vat>[0-9]{11})(?![0-9])"
_START = r"(?:^|[\n;|!?]\s*|(?<=\.)\s+)"
_OPERATOR = r"(?:il\s+sito(?:\s+web)?\s+(?:è\s+)?(?:gestito\s+da|di\s+proprietà\s+di)|gestore\s+del\s+sito(?:\s+web)?\s*:)"
_DETAILS = r"(?:ragione\s+sociale|denominazione\s+sociale)\s*:"
_PATTERNS = tuple((kind, re.compile(_START + cue + r"\s*" + _NAME
    + r"\s*(?:[,;|:\-–.]\s*|\s+)" + _VAT, re.I))
    for kind, cue in (("operator", _OPERATOR), ("details", _DETAILS)))
_IDENTITY_REASONS = frozenset({"no_company_name_on_site", "corporate_name_not_evidenced",
    "legal_name_contaminated", "publisher_legal_name_quality_failed",
    "legal_form_requires_human_review"})


def _valid_vat(value: str) -> bool:
    # Italian VAT check digit only. Never claim VIES/registry verification.
    if len(value) != 11 or not value.isascii() or not value.isdigit() or len(set(value)) == 1:
        return False
    digits = [int(x) for x in value]
    total = sum(digits[:10:2]) + sum(2*x - 9 if x >= 5 else 2*x for x in digits[1:10:2])
    return (10-total % 10) % 10 == digits[10]


def _path(url: str, domain: str) -> str | None:
    try:
        parsed = urlsplit(url)
        if (parsed.scheme != "https" or parsed.hostname not in (domain, "www."+domain)
                or parsed.username is not None or parsed.password is not None
                or parsed.port is not None or parsed.query or parsed.fragment):
            return None
        path = parsed.path.rstrip("/") or "/"
        if "%" in path or "//" in path or any(p in (".", "..") for p in path.split("/")):
            return None
        return path
    except (TypeError, ValueError):
        return None


def operator_evidence_status(pages, domain: str, *, clean_name) -> str:
    """Two different official pages and two explicit roles, matching name/VAT.

    A privacy controller, partner, footer credit or brand similarity alone is
    never sufficient. Even corroboration remains for review only. The caller
    must retain existing source, legal-form, personal-data and publication holds.
    """
    by_path = {}
    for page in pages[:10]:
        path = _path(page.url, domain)
        if path is None or not isinstance(page.text, str):
            continue
        body = page.text[:30000]
        if path in by_path and by_path[path] != body:
            return "conflicting_or_invalid_statement"
        by_path[path] = body
    claims = {}
    for path, body in by_path.items():
        for kind, pattern in _PATTERNS:
            for match in pattern.finditer(body):
                name, vat = " ".join(match["name"].split()), match["vat"]
                if (not clean_name(name) or re.search(r"\bdi\s+", name, re.I)
                        or not _valid_vat(vat)):
                    return "conflicting_or_invalid_statement"
                # Preserve word boundaries and punctuation; ambiguous variants stay held.
                key = (re.sub(r"\s+", " ", name.casefold()), vat)
                claims.setdefault(key, {}).setdefault(kind, set()).add(path)
    if len(claims) > 1:
        return "conflicting_or_invalid_statement"
    if not claims:
        return "no_explicit_operator"
    roles = next(iter(claims.values()))
    operators, details = roles.get("operator", set()), roles.get("details", set())
    if not operators:
        return "no_explicit_operator"
    # A repeated footer is not independent corroboration. The operator page
    # must lack the details claim, which must be present on a different page.
    if any(by_path[a] != by_path[b] for a in operators-details for b in details if a != b):
        return "corroborated_operator_for_review"
    return "single_operator_statement"


def recovery_operator_status(pages, domain: str, *, verdict, reasons, clean_name) -> str:
    """Only diagnose identity exceptions, never reclassify the canonical verdict."""
    if (verdict != "needs_human" or "no_company_name_on_site" not in reasons
            or not set(reasons) <= _IDENTITY_REASONS):
        return "not_eligible_for_diagnostic"
    return operator_evidence_status(pages, domain, clean_name=clean_name)
