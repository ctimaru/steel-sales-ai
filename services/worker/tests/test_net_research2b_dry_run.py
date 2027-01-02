"""Entrypoint and contract tests; all sources and companies are synthetic."""
from copy import deepcopy
from datetime import datetime
import json
from pathlib import Path
import subprocess
import sys
import unittest
from uuid import UUID

from app.net_research2b_dry_run import CONTRACT, dry_run

AS_OF = "2026-12-08T12:00:00Z"


def snapshot(number=1):
    return {
        "company_id": str(UUID(int=number)),
        "country_code": "IT",
        "publication_status": "published",
        "archived_at": None,
        "website_domain": "officina.example",
        "description": None,
        "profile": {
            "contract": "net-research1-profile-v1",
            "preview": False,
            "summary": None,
            "researched_at": "2026-12-01T10:15:00+01:00",
            "source_urls": [
                "https://officina.example/lavorazioni?token=NeverOutputThis",
                "https://www.officina.example:443/prodotti#tab",
                "https://www.officina.example/lavorazioni/",
            ],
            "activities": ["Taglio laser", "Piegatura lamiera"],
            "products": ["Piastre in acciaio", "Telai saldati"],
            "sectors": ["Macchine agricole", "Impianti industriali"],
            "facts": {"private_note": "NeverOutputThis"},
            "certifications": ["ISO 9001"],
            "founded_year": 1970,
        },
    }


class DryRunTest(unittest.TestCase):
    def run_dry(self, rows):
        return dry_run(rows, as_of=datetime.fromisoformat(AS_OF))

    def test_pure_proposal_uses_only_public_structured_evidence(self):
        row = snapshot()
        before = deepcopy(row)
        first = self.run_dry([row])
        self.assertEqual(self.run_dry([row]), first)
        self.assertEqual(row, before)
        self.assertEqual(first["contract"], CONTRACT)
        self.assertEqual(first["counts"], {"proposed": 1, "skipped": 0})
        proposal = first["results"][0]
        self.assertEqual(proposal["summary"],
                         "Attività indicate: Taglio laser, Piegatura lamiera. "
                         "Prodotti indicati: Piastre in acciaio, Telai saldati. "
                         "Settori indicati: Macchine agricole, Impianti industriali.")
        self.assertEqual(proposal["first_party_page_count"], 2)
        serialized = json.dumps(first)
        self.assertNotIn("NeverOutputThis", serialized)
        self.assertNotIn("officina.example", serialized)
        self.assertNotIn("ISO 9001", serialized)
        self.assertNotIn("1970", serialized)

    def test_twenty_company_synthetic_batch(self):
        rows = [snapshot(i) for i in range(1, 21)]
        for row in rows[8:12]:
            row["description"] = "Una descrizione redazionale da conservare."
        for row in rows[12:14]:
            row["profile"]["summary"] = "Descrizione esistente da non sovrascrivere."
        for row in rows[14:16]:
            row["profile"]["researched_at"] = "2024-01-01T12:00:00+00:00"
        rows[16]["profile"]["source_urls"] = ["https://malicious.example/?target=officina.example"]
        rows[17]["profile"]["activities"] = ["leader", "help@officina.example", "Attività 123"]
        rows[18]["country_code"] = "RO"
        rows[19]["profile"]["preview"] = True

        first = self.run_dry(rows)
        self.assertEqual(first["counts"], {"proposed": 8, "skipped": 12})
        self.assertEqual(self.run_dry(rows), first)
        self.assertEqual([r["reason"] for r in first["results"][8:]],
                         ["existing_or_unknown_description"] * 4
                         + ["existing_or_unknown_summary"] * 2
                         + ["stale_or_invalid_research_timestamp"] * 2
                         + ["missing_or_non_first_party_sources", "weak_structured_evidence",
                            "not_active_published_it", "not_published_research"])

    def test_nonofficial_unsafe_and_malformed_sources_fail_closed(self):
        for source in (
            "https://officina.example.evil.example/lavorazioni",
            "https://officina.example@evil.example/lavorazioni",
            "https://user@officina.example/lavorazioni",
            "https://officina.example:444/lavorazioni",
            "http://officina.example/lavorazioni",
            "//officina.example/lavorazioni",
            "https://officina.example:broken/lavorazioni",
            "https://officina.example/\tstrange",
        ):
            with self.subTest(source=source):
                row = snapshot()
                row["profile"]["source_urls"].append(source)
                self.assertEqual(self.run_dry([row])["results"][0]["reason"],
                                 "missing_or_non_first_party_sources")

    def test_missing_known_fields_archived_and_future_data_are_skipped(self):
        mutations = (
            (lambda r: r.pop("description"), "existing_or_unknown_description"),
            (lambda r: r["profile"].pop("summary"), "existing_or_unknown_summary"),
            (lambda r: r.update(archived_at="2026-12-02"), "not_active_published_it"),
            (lambda r: r["profile"].update(researched_at="2027-01-01T12:00:00Z"),
             "stale_or_invalid_research_timestamp"),
            (lambda r: r["profile"].update(researched_at="2026-12-01T12:00:00"),
             "stale_or_invalid_research_timestamp"),
            (lambda r: r["profile"].update(sectors=["Taglio laser"]), "weak_structured_evidence"),
        )
        for mutate, reason in mutations:
            row = snapshot()
            mutate(row)
            self.assertEqual(self.run_dry([row])["results"][0]["reason"], reason)

    def test_batch_cap_and_duplicate_detection(self):
        for rows in ([snapshot(), snapshot()], [snapshot(i) for i in range(1, 22)], [], {}):
            with self.assertRaises(ValueError):
                self.run_dry(rows)

    def test_cli_returns_output_only_for_bounded_valid_input(self):
        cwd = Path(__file__).resolve().parents[1]
        args = [sys.executable, "-B", "-m", "app.net_research2b_dry_run", "--as-of", AS_OF]
        good = subprocess.run(args, cwd=cwd, input=json.dumps([snapshot()]), text=True,
                              capture_output=True, check=True)
        self.assertEqual(json.loads(good.stdout), self.run_dry([snapshot()]))
        invalid = subprocess.run(args, cwd=cwd, input="bad input NeverOutputThis", text=True,
                                 capture_output=True)
        self.assertEqual(invalid.returncode, 2)
        self.assertEqual(invalid.stdout, "")
        self.assertNotIn("NeverOutputThis", invalid.stderr)


if __name__ == "__main__":
    unittest.main()
