from types import SimpleNamespace

import pytest
from app.net_it_operator_evidence import operator_evidence_status, recovery_operator_status, _valid_vat

VAT = "12345678903"  # synthetic checksum fixture, not a registry lookup
OTHER = "98765432103"
OP = f"Il sito web è gestito da Futura Metalli S.r.l. - Partita IVA {VAT}"
DETAIL = f"Ragione sociale: Futura Metalli S.r.l. - P. IVA {VAT}"


def page(path, body, host="brand.example"):
    return SimpleNamespace(url=f"https://{host}{path}", text=body)


def check(*pages, clean_name=lambda name: True):
    return operator_evidence_status(list(pages), "brand.example", clean_name=clean_name)


def test_exact_operator_and_separate_company_details():
    assert _valid_vat(VAT) and _valid_vat(OTHER)
    assert check(page("/legal", OP), page("/company", DETAIL)) == "corroborated_operator_for_review"


@pytest.mark.parametrize("body", [
    f"Titolare del trattamento: Futura Metalli S.r.l. - Partita IVA {VAT}",
    f"Partner: Futura Metalli S.r.l. - Partita IVA {VAT}",
    f"Sito realizzato da Futura Metalli S.r.l. - Partita IVA {VAT}",
    f"Il sito non è gestito da Futura Metalli S.r.l. - Partita IVA {VAT}",
    DETAIL,
])
def test_no_explicit_operator(body):
    assert check(page("/legal", body), page("/company", DETAIL)) == "no_explicit_operator"


@pytest.mark.parametrize("pages", [
    [page("/legal", OP)],
    [page("/legal", OP+"\n"+DETAIL)],
    [page("/legal", OP+"\n"+DETAIL), page("/company", OP+"\n"+DETAIL)],
    [page("/legal", OP), page("/company", DETAIL, "other.example")],
    [page("/legal", OP), page("/company?copy=1", DETAIL)],
    [page("/legal", OP), page("/company", OP)],
    [page("/legal", OP), page("/company", DETAIL, "brand.example.evil.test")],
])
def test_no_independent_corroboration(pages):
    assert check(*pages) == "single_operator_statement"


@pytest.mark.parametrize("body", [
    DETAIL.replace(VAT, "12345678904"),
    DETAIL.replace(VAT, OTHER),
    DETAIL.replace("Futura Metalli", "Diversa Azienda"),
    DETAIL.replace("Futura Metalli", "Futura di Qualcuno"),
])
def test_conflicting_or_invalid_identity(body):
    assert check(page("/legal", OP), page("/company", body)) == "conflicting_or_invalid_statement"


def test_canonical_name_guard_is_required():
    assert check(page("/legal", OP), page("/company", DETAIL), clean_name=lambda n: False) == "conflicting_or_invalid_statement"


def test_inconsistent_same_url_fails_closed():
    assert check(page("/legal", OP), page("/legal/", DETAIL)) == "conflicting_or_invalid_statement"


def test_no_vat_no_operator_evidence():
    assert check(page("/legal", OP.split(" - ")[0]), page("/company", DETAIL)) == "no_explicit_operator"


@pytest.mark.parametrize("verdict,reasons", [
    ("blocked", ["no_company_name_on_site", "explicit_reuse_restriction_detected"]),
    ("identity_supported", []),
    ("needs_human", ["no_company_name_on_site", "sole_trader_identity_exception"]),
    ("needs_human", ["no_company_name_on_site", "industrial_role_unknown"]),
    ("needs_human", ["invalid_or_untrusted_domain"]),
])
def test_existing_holds_are_not_diagnosed(verdict, reasons):
    assert recovery_operator_status([page("/legal", OP), page("/company", DETAIL)],
        "brand.example", verdict=verdict, reasons=reasons,
        clean_name=lambda n: True) == "not_eligible_for_diagnostic"


def test_identity_exception_is_diagnostic_only():
    reasons = ["no_company_name_on_site", "corporate_name_not_evidenced"]
    assert recovery_operator_status([page("/legal", OP), page("/company", DETAIL)],
        "brand.example", verdict="needs_human", reasons=reasons,
        clean_name=lambda n: True) == "corroborated_operator_for_review"
    assert reasons == ["no_company_name_on_site", "corporate_name_not_evidenced"]
