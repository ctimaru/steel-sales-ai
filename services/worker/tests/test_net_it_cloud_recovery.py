import asyncio
import importlib.util
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

ROOT = Path(__file__).resolve().parents[1]
def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

cloud = load("net_it_cloud_recovery")
preflight = load("net_it_continuity_preflight")
ORIGIN = "https://abcdefghijklmnopqrst.supabase.co"

def item(**updates):
    return dict(id="00000000-0000-4000-8000-000000000001",
        source_run_id="00000000-0000-4000-8000-000000000100",
        domain="example.it", url="https://example.it/legal", website_url="https://example.it/",
        company_name="Example Srl", vat=None, quality_flags=[], role_keys=["processor"]) | updates

def payload(status="ready", items=None):
    return dict(contract=cloud.CONTRACT, status=status,
        items=([item()] if status == "ready" else []) if items is None else items)

def report(**updates):
    return dict(attempted=1, outcomes={"needs_human":1}, recorded=0, restored=0,
        published=0, publication_authorized=False, operator_evidence_only=True,
        operator_evidence={"corroborated_operator_for_review":1}, operator_observations=1) | updates

@pytest.mark.parametrize("origin", ["http://abcdefghijklmnopqrst.supabase.co",
    "https://abcdefghijklmnopqrst.supabase.co.evil.test",
    "https://user@abcdefghijklmnopqrst.supabase.co",
    "https://abcdefghijklmnopqrst.supabase.co/path",
    "https://abcdefghijklmnopqrst.supabase.co?secret=x"])
def test_origin_rejects_noncanonical(origin):
    with pytest.raises(cloud.RecoveryError):
        cloud.endpoint(origin)

def test_fixed_get():
    import httpx
    def handler(request):
        assert request.method == "GET"
        assert str(request.url) == ORIGIN + cloud.RPC
        assert request.headers["apikey"] == "synthetic-worker-only"
        return httpx.Response(200, json=payload())
    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        assert cloud.read_manifest(client, ORIGIN, {"apikey":"synthetic-worker-only"},
            preflight.validate_manifest) == payload()

@pytest.mark.parametrize("bad", [payload("ready", []), payload("ready",[item()]*13),
    payload("ready",[item(vat="123")]), payload("ready",[item(id="12345678-0000-4000-8000-000000000001")]),
    payload("ordinary_queue_busy",[item()]), payload("unknown")])
def test_fail_closed_payload(bad):
    with pytest.raises((cloud.RecoveryError, ValueError)):
        cloud.validate_payload(bad, preflight.validate_manifest)

@pytest.mark.parametrize("status", sorted(cloud.STOP))
def test_no_scan_on_hold(status):
    reviewer = AsyncMock()
    result = asyncio.run(cloud.run_recovery(payload(status), AsyncMock(), reviewer))
    assert result["attempted"] == result["published"] == 0
    reviewer.assert_not_called()

def test_private_file_consumed(tmp_path):
    p = tmp_path / "manifest.json"
    cloud.save_private(p, payload())
    assert p.stat().st_mode & 0o077 == 0
    with pytest.raises(FileExistsError):
        cloud.save_private(p, payload())
    assert cloud.consume_private(p, preflight.validate_manifest) == payload()
    assert not p.exists()

@pytest.mark.parametrize("bad", [report(published=1), report(outcomes={"private-domain.it":1}),
    report(operator_evidence={"raw name":1}), report(operator_observations=2),
    report(publication_authorized=True), report(outcomes={"needs_human":0})])
def test_aggregate_only(bad):
    with pytest.raises(cloud.RecoveryError):
        cloud.public_report(bad, 1)

def test_reuse_canonical_replay():
    replay = AsyncMock(return_value=report())
    reviewer = AsyncMock()
    result = asyncio.run(cloud.run_recovery(payload(), replay, reviewer))
    replay.assert_awaited_once_with([item()], reviewer, operator_evidence=True)
    assert result["status"] == "diagnostic_completed" and result["published"] == 0
    assert "example.it" not in str(result)
