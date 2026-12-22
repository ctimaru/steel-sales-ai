import asyncio
import csv
import hashlib
import re
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
# The installed worker intentionally packages app*, not repository CLI scripts.
# Load the exact checked-in script without changing global sys.path or CI routing.
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path

_script = Path(__file__).resolve().parents[1] / "scripts" / "net_it_continuity_preflight.py"
_spec = spec_from_file_location("net_it_continuity_preflight", _script)
assert _spec is not None and _spec.loader is not None
_preflight = module_from_spec(_spec)
_spec.loader.exec_module(_preflight)

FIELDS = _preflight.FIELDS
REGISTRIES = _preflight.REGISTRIES
delta_rows = _preflight.delta_rows
identity_replay = _preflight.identity_replay
known_domains = _preflight.known_domains
scan_release = _preflight.scan_release
validate_manifest = _preflight.validate_manifest
write_delta = _preflight.write_delta

NOW = datetime(2026, 12, 15, 9, tzinfo=timezone.utc)
RELEASE = "2026-12-16.0"  # synthetic only; no live dataset is accessed
ID = "00000000-0000-4000-8000-000000000001"
GERS = "00000000-0000-4000-8000-000000000002"
POLICY = SimpleNamespace(RELEASE=re.compile(r"^20\d{2}-\d{2}-\d{2}\.\d+$"),
    DOMAIN=re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z]{2,24}$"),
    EXCLUDED=re.compile("legno|infissi"), BLOCKED={"facebook.com"},
    TAXONOMIES={"turnery", "metal_fabricator"}, REGIONS={"lombardia"},
    LICENSE="CDLA-Permissive-2.0")


def candidate(**changes):
    return dict(id=ID, domain="example.it", url="https://example.it/legal",
        website_url="https://www.example.it/", company_name="Example Srl", vat=None,
        source_run_id=GERS, quality_flags=[], role_keys=["processor"]) | changes


def finding(**changes):
    return dict(p_candidate_id=ID, p_verdict="identity_supported", p_reasons=[],
        p_matched_name=True, p_confidence=.94, p_observed_domain="example.it",
        p_rights_state="unknown", p_page_url="https://example.it/legal",
        p_hash="a"*64) | changes


def snapshot(**changes):
    return dict(as_of=NOW.isoformat(), registries={k: [] for k in REGISTRIES}) | changes


def pointer(domain="example.it", **changes):
    return dict(domain=domain, gers=GERS, area="lombardia", category="turnery") | changes


@pytest.mark.parametrize("items", [[], [candidate()]*13, [candidate()]*2,
    [candidate(url="https://other.it/")], [candidate(url="http://example.it/")],
    [candidate(url="https://user@example.it/")], [candidate(extra="no")],
    [candidate(quality_flags=["historical_sole_trader_vat_context"])], [candidate(role_keys=[])]])
def test_manifest_fails_closed(items):
    with pytest.raises(ValueError):
        validate_manifest(items)


def test_reuses_deep_reviewer_without_persistence():
    reviewer = AsyncMock(return_value=[finding(_identity_correction={"sample": True})])
    result = asyncio.run(identity_replay([candidate()], reviewer))
    reviewer.assert_awaited_once_with([candidate()], deep_recovery=True)
    assert result["outcomes"] == {"identity_supported": 1, "evidence_for_review": 1,
                                  "proposed_name_correction": 1}
    assert result["recorded"] == result["restored"] == result["published"] == 0
    assert result["publication_authorized"] is False
    assert "example.it" not in str(result)


@pytest.mark.parametrize("f", [finding(p_page_url="https://other.it"),
    finding(p_confidence=.93), finding(p_rights_state="restricts_reuse"),
    finding(p_hash="z"*64), finding(p_reasons=["uncertain"]), finding(p_matched_name=False)])
def test_weak_evidence_is_not_recovery(f):
    result = asyncio.run(identity_replay([candidate()], AsyncMock(return_value=[f])))
    assert "evidence_for_review" not in result["outcomes"]


def test_incomplete_review_stops():
    with pytest.raises(ValueError):
        asyncio.run(identity_replay([candidate()], AsyncMock(return_value=[])))


def test_site_error_stays_error():
    f = {"p_candidate_id": ID, "_review_error": "ValueError"}
    assert asyncio.run(identity_replay([candidate()], AsyncMock(return_value=[f])))["outcomes"] == {"review_error":1}


def test_snapshot_has_all_six_and_fresh():
    snap = snapshot()
    snap["registries"]["suppressed"] = [" BLOCKED.IT "]
    assert known_domains(snap, NOW) == {"blocked.it"}
    for t in (NOW-timedelta(days=2), NOW+timedelta(seconds=1)):
        with pytest.raises(ValueError):
            known_domains(snapshot(as_of=t.isoformat()), NOW)
    del snap["registries"]["research"]
    with pytest.raises(ValueError):
        known_domains(snap, NOW)


@pytest.mark.parametrize("registry", sorted(REGISTRIES))
def test_www_alias_in_each_registry_excludes_scanner_pointer(registry):
    snap = snapshot()
    snap["registries"][registry] = [" WWW.EXAMPLE.IT ", "www.example.it"]
    known = known_domains(snap, NOW)
    assert known == {"example.it"}
    rows, conflicts = delta_rows([pointer(), pointer("new.it")], known, POLICY, RELEASE)
    assert [row[0] for row in rows] == ["new.it"]
    assert conflicts == 0


def test_registry_normalization_does_not_infer_other_aliases():
    snap = snapshot()
    snap["registries"]["companies"] = ["sales.example.it", "www2.example.it", "other.it"]
    known = known_domains(snap, NOW)
    assert known == {"sales.example.it", "www2.example.it", "other.it"}
    rows, _ = delta_rows([pointer()], known, POLICY, RELEASE)
    assert [row[0] for row in rows] == ["example.it"]


def test_www_registry_snapshot_still_requires_fresh_complete_evidence():
    snap = snapshot(as_of=(NOW - timedelta(hours=24, seconds=1)).isoformat())
    snap["registries"]["suppressed"] = ["www.example.it"]
    with pytest.raises(ValueError, match="stale or future"):
        known_domains(snap, NOW)
    snap["as_of"] = NOW.isoformat()
    del snap["registries"]["research"]
    with pytest.raises(ValueError, match="all six registries"):
        known_domains(snap, NOW)


def test_delta_holds_conflicts_and_excludes_noncanonical_categories():
    rows = [pointer("new.it"), pointer("new.it"), pointer("known.it"),
        pointer("ambiguous.it"), pointer("ambiguous.it", gers=ID),
        pointer("broad.it", category="manufacturer"), pointer("facebook.com"),
        pointer("legno.it"), pointer("bad.it", area="unknown"), pointer("uuid.it", gers="bad")]
    result, conflicts = delta_rows(rows, {"known.it"}, POLICY, RELEASE)
    assert result == [("new.it", GERS, "lombardia", "turnery", POLICY.LICENSE, RELEASE)]
    assert conflicts == 1
    assert delta_rows(list(reversed(rows)), {"known.it"}, POLICY, RELEASE) == (result, conflicts)


def test_scan_uses_exact_existing_reader_and_restores_source():
    base = SimpleNamespace(SOURCE="original", LICENSE=POLICY.LICENSE,
        CATEGORIES=POLICY.TAXONOMIES, AREAS={"lombardia": (0,0,0,0)})
    def collect(db, label, box):
        assert RELEASE in base.SOURCE
        return [pointer()], {"area": label, "kept": 1}
    base.collect = Mock(side_effect=collect)
    db = Mock()
    rows, report = scan_release(base, POLICY, db, RELEASE, set())
    assert RELEASE in db.execute.call_args.args[1][0]
    assert base.SOURCE == "original" and base.collect.call_count == 1
    assert len(rows) == report["distinct_new_domains"] == 1
    assert report["supabase_writes"] == report["published"] == 0
    db.execute.side_effect = RuntimeError("release/schema unavailable")
    with pytest.raises(RuntimeError):
        scan_release(base, POLICY, db, RELEASE, set())
    assert base.collect.call_count == 1
    base.CATEGORIES = {"manufacturer"}
    with pytest.raises(ValueError):
        scan_release(base, POLICY, db, RELEASE, set())


def test_output_contract(tmp_path):
    rows, _ = delta_rows([pointer()], set(), POLICY, RELEASE)
    out = tmp_path / "new"
    report = write_delta(rows, {"release":RELEASE}, out)
    data = (out / report["files"][0]["file"]).read_bytes()
    assert report["files"][0]["sha256"] == hashlib.sha256(data).hexdigest()
    assert tuple(next(csv.reader(data.decode().splitlines()))) == FIELDS
    assert (out / "report.json").is_file()
    with pytest.raises(ValueError):
        write_delta(rows, {"release":RELEASE}, out)


def test_operator_diagnostic_is_separate_from_verdict_and_persistence():
    async def reviewer(items, *, deep_recovery, operator_observer):
        assert deep_recovery is True
        operator_observer("corroborated_operator_for_review")
        return [finding(p_verdict="needs_human", p_reasons=["no_company_name_on_site"])]
    result = asyncio.run(identity_replay([candidate()], reviewer, operator_evidence=True))
    assert result["outcomes"] == {"needs_human": 1}
    assert result["operator_evidence"] == {"corroborated_operator_for_review": 1}
    assert result["operator_observations"] == 1
    assert result["operator_evidence_only"] is True
    assert result["recorded"] == result["restored"] == result["published"] == 0
    assert result["publication_authorized"] is False
