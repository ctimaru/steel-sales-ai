from __future__ import annotations

import csv
import hashlib
import io
import json
import sys

from openpyxl import Workbook
import pytest

from app import istat_import
from app.istat_import import (
    EXPECTED_COUNT, REGIONS, SOURCE, _discover_header, load_verified_xlsx,
)


def test_istat_header_mapping_is_explicit() -> None:
    wb = Workbook()
    sh = wb.active
    sh.append([
        "Codice Comune formato alfanumerico",
        "Denominazione in italiano",
        "Sigla automobilistica",
        "Denominazione dell’Unità territoriale sovracomunale (valida a fini statistici)",
        "Codice Regione",
        "Denominazione Regione",
    ])
    nr, ix = _discover_header(sh)
    assert nr == 1
    assert set(ix) == {
        "istat_code", "municipality_name", "province_code",
        "province_name", "region_code", "region_name",
    }


def test_istat_schema_fails_closed_on_unknown_headers() -> None:
    wb = Workbook()
    wb.active.append(["COMUNE", "NOME", "REGIONE"])
    with pytest.raises(ValueError, match="reviewed header mapping"):
        _discover_header(wb.active)


def test_full_synthetic_workbook_contract_and_2026_sardinia() -> None:
    # Purely in-memory fixture: synthetic ISTAT-shaped rows are NEVER staged or
    # written to Supabase. This is a validation contract test, not reference data.
    wb = Workbook(write_only=True)
    sh = wb.create_sheet("Comuni")
    sh.append([
        "Codice Comune formato alfanumerico",
        "Denominazione in italiano",
        "Sigla automobilistica",
        "Denominazione dell'Unità territoriale sovracomunale",
        "Codice Regione", "Denominazione Regione",
    ])
    sardinia_code = 112
    for i in range(EXPECTED_COUNT):
        region_code = f"{i % 20 + 1:02d}"
        code = f"{i + 1:06d}"
        city = f"Comune sintetico #{i}"
        province = "MI"
        if i == 4:
            city, province = "Castegnero Nanto", "VI"
        if region_code == "20" and sardinia_code <= 119:
            code = f"{sardinia_code:03d}001"
            sardinia_code += 1
        sh.append([code, city, province, "Provincia test", region_code, REGIONS[region_code]])
    sink = io.BytesIO()
    wb.save(sink)
    contents = sink.getvalue()
    assert len(contents) > 50_000
    result = load_verified_xlsx(contents)
    assert len(result) == 7894
    assert len(set(r["istat_code"] for r in result)) == 7894
    assert len(set(r["region_code"] for r in result)) == 20
    assert SOURCE.startswith("https://www.istat.it/")


def _synthetic_situas_csv() -> bytes:
    # Exercise report 61 mapping with no network or credentials.
    sink = io.StringIO(newline="")
    writer = csv.DictWriter(sink, fieldnames=istat_import.SITUAS_HEADERS, delimiter=";")
    writer.writeheader()
    sardinia_code = 112
    for i in range(EXPECTED_COUNT):
        region_code = f"{i % 20 + 1:02d}"
        code = f"{i + 1:06d}"
        city, province = f"Comune sintetico #{i}", "MI"
        if i == 4:
            city, province = "Castegnero Nanto", "VI"
        if region_code == "20" and sardinia_code <= 119:
            code = f"{sardinia_code:03d}001"
            sardinia_code += 1
        writer.writerow({
            "Codice Comune (alfanumerico)": code,
            "Codice Comune (numerico)": str(int(code)),
            "Comune": "Bilingual display not canonical",
            "Comune (dizione italiana)": city,
            "Sigla automobilistica": province,
            "Provincia/Uts": "Provincia test",
            "Codice Regione": region_code,
            "Regione": REGIONS[region_code],
        })
    return sink.getvalue().encode("utf-8-sig")


def test_situas_reviewed_snapshot_is_pinned() -> None:
    with pytest.raises(ValueError, match="SHA-256 mismatch"):
        istat_import.load_reviewed_situas_csv(b"unreviewed")


def test_situas_preview_validates_without_repository(monkeypatch, tmp_path, capsys) -> None:
    raw = _synthetic_situas_csv()
    monkeypatch.setattr(istat_import, "SITUAS_REPORT_SHA256", hashlib.sha256(raw).hexdigest())
    preview = istat_import.load_reviewed_situas_csv(raw)
    assert len(preview) == EXPECTED_COUNT
    assert preview[0]["municipality_name"] == "Comune sintetico #0"
    assert preview[0]["istat_code"] == "000001"
    assert preview[0]["region_name"] == REGIONS["01"]
    csv_file = tmp_path / "report.csv"
    csv_file.write_bytes(raw)
    def denied(*args, **kwargs):
        pytest.fail("preview must not access the repository or download")
    monkeypatch.setattr(istat_import, "apply_atomic", denied)
    monkeypatch.setattr(istat_import, "download_official", denied)
    monkeypatch.setattr(sys, "argv", ["istat_import", "--situas-preview", str(csv_file)])
    istat_import.main()
    provenance = json.loads(capsys.readouterr().out)
    assert provenance["source"] == istat_import.SITUAS_REPORT_SOURCE
    assert provenance["reference_date"] == "2026-12-26"
    assert provenance["status"] == "validated_preview"
    assert provenance["count"] == EXPECTED_COUNT
    assert provenance["apply"] is False


@pytest.mark.parametrize("conflict", [
    ["--mode", "apply"], ["--file", "legacy.xlsx"], ["--emit-reference-lines"],
    ["--expected-sha256", "0" * 64],
])
def test_situas_preview_denies_legacy_or_write_options(monkeypatch, conflict) -> None:
    # A missing input file proves rejection precedes reading or applying.
    monkeypatch.setattr(sys, "argv", ["istat_import", "--situas-preview", "missing.csv", *conflict])
    with pytest.raises(SystemExit) as exc:
        istat_import.main()
    assert exc.value.code == 2
