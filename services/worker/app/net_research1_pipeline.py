"""NET-RESEARCH1: research each Network company on its official website.

Founder decisions (26 nov 2026): a «Profilo in breve» on the first profile tab;
revenue only when the company states it; employees and revenue as bands;
pilot of 50 companies in private review, then automatic publication.

Per company: home + up to 9 same-domain pages about the company, products,
processes, quality and contacts, through the existing robots-, SSRF- and
redirect-protected fetcher. E-mails, links and phone numbers are removed
before the text reaches the model already used by the project
(RAG_LLM_MODEL via Hugging Face). net_research1_extract checks every proposal
against the pages before anything is recorded.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import re
import unicodedata
from urllib.parse import unquote, urljoin, urlsplit

import httpx

from .company_discovery import CompanyDiscoveryError, _fetch_page, canonical_domain, canonicalize_seed_url
from .net_research1_extract import clean_page_text, parse_model_json, validate_profile

VERSION = "net-research2-a-v1"
MAX_PAGES = 10
CONCURRENCY = 4
MAX_CORPUS = 9000
PAGE_CHARS = 2200
DEFAULT_MODEL = "meta-llama/Llama-3.3-70B-Instruct"
PAGE_HINTS = (
    ("chi-siamo", 0), ("chisiamo", 0), ("azienda", 0), ("about", 0), ("company", 0), ("profilo", 0),
    ("storia", 1), ("history", 1), ("prodott", 1), ("products", 1), ("lavorazion", 1), ("servizi", 1),
    ("services", 1), ("produzione", 1), ("certificaz", 2), ("qualita", 2), ("quality", 2),
    ("settori", 2), ("applicazion", 2), ("industries", 2), ("contatt", 3), ("contact", 3),
)
# Local-language routes for official company/product pages. Existing Italian
# jobs retain their original ranking and limits. These are navigation hints,
# never evidence of a role or product.
INTERNATIONAL_HINTS = (
    ("despre-noi", 0), ("despre", 0), ("companie", 0), ("prezentare", 0),
    ("unternehmen", 0), ("uber-uns", 0), ("ueber-uns", 0), ("firmenprofil", 0),
    ("a-propos", 0), ("qui-sommes", 0), ("entreprise", 0), ("societe", 0),
    ("nosotros", 0), ("quienes-somos", 0), ("empresa", 0), ("sobre-nos", 0),
    ("o-firmie", 0), ("o-nas", 0), ("om-oss", 0), ("over-ons", 0),
    ("istoric", 1), ("produse", 1), ("servicii", 1), ("productie", 1),
    ("prelucrari", 1), ("produkte", 1), ("leistungen", 1), ("fertigung", 1),
    ("bearbeitung", 1), ("geschichte", 1), ("produits", 1), ("fabrication", 1),
    ("usinage", 1), ("productos", 1), ("servicios", 1),
    ("produtos", 1), ("servicos", 1), ("produkty", 1), ("uslugi", 1),
    ("obrobka", 1), ("producten", 1), ("diensten", 1),
    ("certificari", 2), ("calitate", 2), ("domenii", 2),
    ("zertifikat", 2), ("qualitat", 2), ("qualitaet", 2), ("branchen", 2),
    ("qualite", 2), ("secteurs", 2), ("certificados", 2), ("calidad", 2),
    ("kontakt", 3), ("impressum", 3), ("contacto", 3),
)
SYSTEM_PROMPT = """Sei un analista del settore siderurgico. Leggi il testo del sito ufficiale di
un'azienda e rispondi SOLO con un oggetto JSON con queste chiavi:
"summary": 2-4 frasi in italiano, scritte con parole tue (non copiare frasi dal sito), su cosa fa
  l'azienda, per chi e con quali specializzazioni. Comincia direttamente dall'attività (es.
  "Carpenteria metallica che realizza…"), non con "L'azienda X". Tono neutro da scheda tecnica:
  solo cosa produce o lavora, per quali settori, con quali impianti o certificazioni. Niente lodi o
  slogan (leader, qualità, esperienza, know-how, innovazione, sostenibilità, affidabilità,
  passione, eccellenza, soluzioni su misura). Niente nomi di persone,
  email, telefoni, link. Solo fatti presenti nel testo; anni e numeri solo se scritti nel testo.
"activities": attività e lavorazioni (es. "Taglio laser", "Commercio di tubi"), max 12.
"products": categorie di prodotto principali con le parole del sito (es. "Tubi saldati",
  "Strutture in acciaio"), non nomi commerciali o codici di modello, max 12.
"sectors": settori serviti citati nel testo, max 12.
"markets": Paesi o aree in cui vende, solo se citati, max 12.
"certifications": codici delle certificazioni citate (es. "ISO 9001", "EN 1090-1"), max 12.
"founded_year", "employees", "revenue", "plants": ciascuno null oppure
  {"value": numero, "quote": "frase copiata IDENTICA dal testo che contiene il numero"}.
  revenue solo se il sito dichiara il fatturato; employees solo se dichiara il numero di dipendenti.
Se un dato non c'è nel testo usa null o una lista vuota. Non inventare nulla."""


def _rank(url: str, *, international: bool = False) -> int | None:
    path = urlsplit(url).path.casefold()
    hints = PAGE_HINTS
    if international:
        path = "".join(c for c in unicodedata.normalize("NFKD", unquote(path).casefold())
                       if not unicodedata.combining(c)).replace("_", "-")
        hints += INTERNATIONAL_HINTS
    ranks = [rank for hint, rank in hints if hint in path]
    return min(ranks) if ranks else None


def research_links(home, domain: str, limit: int = MAX_PAGES - 1, *,
                   international: bool = False) -> list[str]:
    seen, ranked = {home.url}, []
    for position, href in enumerate(home.links):
        try:
            url = canonicalize_seed_url(urljoin(home.url, href))
        except (CompanyDiscoveryError, ValueError):
            continue
        rank = _rank(url, international=international)
        if url in seen or rank is None or canonical_domain(url) != domain or not url.startswith("https://"):
            continue
        seen.add(url)
        ranked.append((rank, position, url))
    ranked.sort()
    return [url for _, _, url in ranked[:limit]]


async def read_site(client: httpx.AsyncClient, company: dict) -> list[tuple[str, str]]:
    domain = str(company.get("domain") or "").lower().removeprefix("www.")
    try:
        home_url = canonicalize_seed_url(str(company["website_url"]))
    except (KeyError, TypeError, ValueError, CompanyDiscoveryError):
        return []
    if not domain or canonical_domain(home_url) != domain or not home_url.startswith("https://"):
        return []
    try:
        home = await _fetch_page(client, home_url, home_url)
    except (CompanyDiscoveryError, httpx.HTTPError, ValueError):
        return []
    if not home or canonical_domain(home.url) != domain or not home.url.startswith("https://"):
        return []
    pages = [(home.url, str(home.text))]
    for link in research_links(home, domain, international=company.get("country_code", "IT") != "IT"):
        try:
            page = await _fetch_page(client, link, home.url)
        except (CompanyDiscoveryError, httpx.HTTPError, ValueError):
            continue
        if page and canonical_domain(page.url) == domain and page.url.startswith("https://"):
            pages.append((page.url, str(page.text)))
    return pages


def model_input(company: dict, pages: list[tuple[str, str]]) -> str:
    parts, used = [f"Azienda: {company.get('name', '')}"], 0
    country = company.get("country_code", "IT")
    if country != "IT":
        parts.append(f"Paese della sede: {country}. Il sito può essere in qualunque lingua. "
                     "Riassunto in italiano, senza numeri, importi, stime o dichiarazioni finanziarie. "
                     "Usa le parole nella lingua originale delle fonti per attività, prodotti, "
                     "settori e mercati; non tradurre le citazioni. Lascia revenue a null.")
    for url, text in pages:
        chunk = clean_page_text(text, PAGE_CHARS)
        if not chunk:
            continue
        chunk = chunk[:max(0, MAX_CORPUS - used)]
        if not chunk:
            break
        parts.append(f"--- Pagina {urlsplit(url).path or '/'} ---\n{chunk}")
        used += len(chunk)
    return "\n\n".join(parts)


class HuggingFaceReader:
    def __init__(self) -> None:
        from huggingface_hub import InferenceClient

        token = os.getenv("HF_TOKEN", "").strip()
        if not token:
            raise RuntimeError("HF_TOKEN missing")
        self.model = os.getenv("RAG_LLM_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL
        provider = os.getenv("RAG_INFERENCE_PROVIDER", "auto").strip() or "auto"
        self.client = InferenceClient(api_key=token, provider=provider)

    async def read(self, text: str) -> dict:
        output = await asyncio.to_thread(
            self.client.chat_completion,
            messages=[{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": text}],
            model=self.model, max_tokens=900, temperature=0.1)
        return parse_model_json(output.choices[0].message.content or "")


async def research_company(client, reader, company: dict) -> tuple[str, dict]:
    pages = await read_site(client, company)
    cleaned = [(url, clean_page_text(text, 20000)) for url, text in pages]
    if not cleaned or sum(len(t) for _, t in cleaned) < 300:
        return "no_content", {"error": "site_unreadable_or_empty"}
    try:
        raw = await reader.read(model_input(company, pages))
    except Exception as exc:  # provider-specific transport errors
        # Short provider reason for diagnosis (no page text is ever echoed back).
        # The provider puts a request id first: keep the end, where the reason is.
        reason = re.sub(r"\s+", " ", str(exc))[-62:]
        print(json.dumps({"model_error": type(exc).__name__, "reason": str(exc)[-400:]}), flush=True)
        return "failed", {"error": f"model_{type(exc).__name__[:8]}: {reason}"[:80]}
    profile = validate_profile(raw, cleaned, country_code=company.get("country_code", "IT"))
    outcome = profile.pop("outcome")
    profile.update(source_urls=[url for url, _ in cleaned], extractor_version=VERSION, model=reader.model)
    return outcome, profile


def queue_request(*, limit: int, publish: bool, international: bool) -> tuple[str, dict, str]:
    """The existing worker never switches queues unless the operator opts in."""
    if international:
        if not publish:
            raise ValueError("international research requires --publish")
        return "net_research2_queue", {"p_max": limit}, "net-research2-queue-v1"
    return "net_research1_queue", {"p_max": limit, "p_pilot": not publish}, "net-research1-queue-v1"


def queue_items(payload: dict, contract: str, *, international: bool) -> list[dict]:
    if not isinstance(payload, dict) or payload.get("contract") != contract:
        raise RuntimeError("unexpected research queue contract")
    items = payload.get("items")
    if not isinstance(items, list):
        raise RuntimeError("invalid research queue items")
    for item in items:
        if not isinstance(item, dict):
            raise RuntimeError("invalid research queue item")
        if international:
            country = item.get("country_code")
            if not isinstance(country, str) or not re.fullmatch(r"[A-Z]{2}", country) or country == "IT":
                raise RuntimeError("international queue item missing explicit foreign country")
            if not isinstance(item.get("leased_until"), str) or not item["leased_until"]:
                raise RuntimeError("international queue item missing lease")
            if not isinstance(item.get("domain"), str) or not item["domain"]:
                raise RuntimeError("international queue item missing domain")
        if not international and item.get("country_code", "IT") != "IT":
            raise RuntimeError("unexpected non-Italian company in legacy queue")
    return items


def record_request(company: dict, outcome: str, profile: dict, *, publish: bool,
                   international: bool) -> tuple[str, dict]:
    request = {"p_company_id": company["id"], "p_outcome": outcome, "p_profile": profile}
    if international:
        if not publish:
            raise ValueError("international research requires --publish")
        request.update(p_leased_until=company["leased_until"],
                       p_country_code=company["country_code"], p_domain=company["domain"])
        return "net_research2_record", request
    request["p_publish"] = publish
    return "net_research1_record", request


def record_outcome(response, outcome: str, *, international: bool) -> str:
    if response.status_code != 200:
        return "rejected_by_database"
    if not international:
        return outcome
    try:
        payload = response.json()
    except ValueError:
        return "invalid_record_response"
    if not isinstance(payload, dict) or payload.get("contract") != "net-research2-record-v1":
        return "invalid_record_response"
    status = payload.get("status")
    return status if status in ("published", "kept_published", "no_content", "failed") else "invalid_record_response"


async def execute(*, limit: int, publish: bool, international: bool = False) -> dict:
    rpc, request, contract = queue_request(limit=limit, publish=publish, international=international)
    url = os.environ.get("SUPABASE_URL", "").rstrip("/")
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not url or not key:
        raise RuntimeError("server-side database credential unavailable")
    headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}
    reader = HuggingFaceReader()
    outcomes: dict[str, int] = {}
    async with httpx.AsyncClient(timeout=httpx.Timeout(60.0)) as db, \
            httpx.AsyncClient(timeout=httpx.Timeout(10.0), follow_redirects=False) as web:
        queue = await db.post(f"{url}/rest/v1/rpc/{rpc}", headers=headers, json=request)
        queue.raise_for_status()
        items = queue_items(queue.json(), contract, international=international)
        # NET-RESEARCH1 automatic mode: a few companies at a time (different sites,
        # bounded load on the model provider), each recorded as soon as it is done.
        semaphore = asyncio.Semaphore(CONCURRENCY)

        async def one(company: dict) -> str:
            async with semaphore:
                try:
                    outcome, profile = await research_company(web, reader, company)
                except Exception as exc:
                    outcome, profile = "failed", {"error": type(exc).__name__}
                record_rpc, record_payload = record_request(company, outcome, profile,
                                                            publish=publish, international=international)
                record = await db.post(f"{url}/rest/v1/rpc/{record_rpc}", headers=headers, json=record_payload)
                return record_outcome(record, outcome, international=international)

        for outcome in await asyncio.gather(*(one(c) for c in items)):
            outcomes[outcome] = outcomes.get(outcome, 0) + 1
    return {"version": VERSION, "mode": "publish" if publish else "pilot",
            "scope": "international" if international else "italy", "outcomes": outcomes}


def main() -> int:
    parser = argparse.ArgumentParser(description="NET-RESEARCH1 company research")
    parser.add_argument("--limit", type=int, default=5, help="Companies per run, maximum 25")
    parser.add_argument("--publish", action="store_true",
                        help="Publish automatically (only after the founder approved the pilot)")
    parser.add_argument("--international", action="store_true",
                        help="Use the explicitly enabled international queue (requires --publish)")
    args = parser.parse_args()
    if args.international and not args.publish:
        parser.error("--international requires --publish")
    if not 1 <= args.limit <= 25:
        parser.error("limit must be 1..25")
    try:
        result = asyncio.run(execute(limit=args.limit, publish=args.publish, international=args.international))
    except (ValueError, RuntimeError, httpx.HTTPError) as exc:
        print(json.dumps({"status": "research_failed", "error_type": type(exc).__name__}))
        return 1
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
