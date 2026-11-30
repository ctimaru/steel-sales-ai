"""Read-only diagnosis: why do SEED1 sites end as no_candidate/unreachable?

Uses the production crawler functions on a fixed public sample of domains.
No Supabase access. Prints only aggregate signals per domain (no page text,
no personal contacts).
"""
from __future__ import annotations
import asyncio, json, re, sys
from pathlib import Path
import httpx
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.net_it_seed1_pipeline import inspect_site
from app.company_discovery import (_fetch_page, _robots_allows, _request_public_url,
    canonicalize_seed_url, classify_company, _it_priority_links, MAX_PAGES_PER_DOMAIN)

MACHINING = ("tornitura", "torneria", "fresatura", "lavorazioni meccaniche", "lavorazione meccanica",
             "costruzioni meccaniche", "meccanica di precisione", "cnc", "rettifica", "stampaggio",
             "tranciatura", "stampi", "macchine utensili", "officina meccanica", "ingranaggi",
             "saldatura", "carpenteria", "lamiera", "acciaio", "inox", "alluminio", "macchine", "impianti")

async def diag(web, kind, domain):
    out = {"k": kind, "d": domain}
    try:
        outcome, cand, detail = await inspect_site(web, {"domain": domain, "url": f"https://{domain}/"})
        out["now"] = outcome
        url = canonicalize_seed_url(f"https://{domain}/")
        out["robots_ok"] = await _robots_allows(web, url, url)
        try:
            resp, final = await _request_public_url(web, url)
            out["status"] = resp.status_code
            out["ctype"] = (resp.headers.get("content-type") or "")[:30]
            out["final"] = str(final)[:80]
            out["html_kb"] = len(resp.text) // 1024
        except Exception as e:
            out["req_err"] = type(e).__name__
        home = await _fetch_page(web, url, url)
        if home:
            pages = [home]
            for link in _it_priority_links(home)[: MAX_PAGES_PER_DOMAIN - 1]:
                try:
                    p = await _fetch_page(web, link, home.url)
                    if p: pages.append(p)
                except Exception:
                    pass
            text = " ".join(" ".join(p.text.split()) for p in pages).lower()
            out["pages"] = len(pages)
            out["text_chars"] = len(text)
            roles, subtypes, _, scores, flags = classify_company(text)
            out["scores"] = {k: round(v, 2) for k, v in scores.items() if v}
            out["flags"] = flags[:4]
            out["terms"] = [t for t in MACHINING if t in text]
            out["title"] = (home.title or "")[:70]
    except Exception as e:
        out["err"] = type(e).__name__ + ":" + str(e)[:80]
    return out

async def main():
    sample = json.loads(Path(__file__).with_name("seed1_yield_sample.json").read_text())
    async with httpx.AsyncClient(timeout=httpx.Timeout(10.0), follow_redirects=False) as web:
        sem = asyncio.Semaphore(6)
        async def one(k, d):
            async with sem:
                return await diag(web, k, d)
        res = await asyncio.gather(*(one(k, d) for k, d in sample))
    for r in res:
        print("DIAG=" + json.dumps(r, ensure_ascii=False))

asyncio.run(main())
