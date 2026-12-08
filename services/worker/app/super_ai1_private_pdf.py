"""PDF-only ephemeral commercial extraction. No storage, queue, LLM or writes."""
import hashlib
import re
from .net_pro_producers_catalog_b1 import CatalogueRejected
from .net_pro_producers_catalog_b3b_pdf import _read_pdf_lines
from .extractor_v4 import extract_observations, GRADE_RE_V4, STANDARD_RE_V4
from .extractor_v31 import DIMENSIONS_RE

MAX_BYTES = 512 * 1024
MAX_ROWS = 80
# The canonical role heuristic defaults to requested. Do not rely on that
# default for this route: the user must attest buyer intent AND every parsed
# technical line must have an explicit request marker. No cross-line joins.
REQUEST = re.compile(r"\b(?:richiesta|richiediamo|cerco|cerchiamo|servono|request|need)\b", re.I)
OFFER = re.compile(r"\b(?:offerta|offro|offriamo|ordine|ordinato|consegnato|quote|quotation|offer|order|delivered|available|disponibile|prezzo|price)\b", re.I)
ALLOWED = ("standard","grade","outer_diameter_mm","width_mm","height_mm","thickness_mm","length_mm","quantity","quantity_unit","confidence","item_role")


def interpret_private_pdf(content: bytes) -> dict:
    if not isinstance(content, bytes) or not 0 < len(content) <= MAX_BYTES or not content.startswith(b"%PDF-"):
        raise CatalogueRejected("Invalid private PDF")
    digest = hashlib.sha256(content).hexdigest()
    def result(status, rows=None):
        return {"contract":"super-ai1-private-pdf-worker-v1","status":status,"documentSha256":digest,"rows":rows or []}
    pages = _read_pdf_lines(content)
    # A priced/ordered/supplier document is not a purchase request.
    if any(OFFER.search(line) for page in pages for line in page["lines"]):
        return result("manual_review")
    rows = []
    for page in pages:
        for line in page["lines"]:
            if not line.strip():
                continue
            if len(line) > 800:
                return result("manual_review")
            observations = extract_observations(line, "request.pdf")
            if not observations:
                continue
            if (len(observations) != 1 or not REQUEST.search(line)
                    or len(list(DIMENSIONS_RE.finditer(line))) != 1
                    or len(list(GRADE_RE_V4.finditer(line))) > 1
                    or len(list(STANDARD_RE_V4.finditer(line))) > 1
                    or re.search(r"\b(?:EUR|euro)\b|\u20ac", line, re.I)):
                return result("manual_review")
            row = observations[0]
            if row.get("item_role") != "requested" or row.get("price_value") is not None:
                return result("manual_review")
            metadata = row.get("metadata") or {}
            validation = metadata.get("validation") or {}
            if metadata.get("parser_contract_version") != "v4" or validation.get("status") not in ("valid","review_required","invalid"):
                return result("manual_review")
            selected = {k:row.get(k) for k in ALLOWED}
            selected["source_text"] = line
            selected["metadata"] = {"parser_contract_version":"v4","validation":{"status":validation["status"]}}
            rows.append({"observation":selected,"locator":{"kind":"pdf_page","page":page["page"]}})
            if len(rows) > MAX_ROWS:
                return result("manual_review")
    return result("ready" if rows else "no_rows", rows)
