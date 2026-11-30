"""Read-only follow-up: robots.txt status and bare-vs-www reachability."""
from __future__ import annotations
import asyncio, json, sys
from pathlib import Path
import httpx
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.company_discovery import _request_public_url, _robots_allows, USER_AGENT

async def probe(web, d):
    out = {"d": d}
    for host in (d, "www." + d):
        key = "www" if host.startswith("www.") else "bare"
        try:
            r, final = await _request_public_url(web, f"https://{host}/")
            out[key] = [r.status_code, str(final)[:70]]
        except Exception as e:
            out[key] = type(e).__name__
        try:
            r, _ = await _request_public_url(web, f"https://{host}/robots.txt")
            lines = [l.strip() for l in r.text.splitlines() if l.strip().lower().startswith(("user-agent", "disallow"))][:6]
            out[key + "_robots"] = [r.status_code, lines]
        except Exception as e:
            out[key + "_robots"] = type(e).__name__
        out[key + "_allows"] = await _robots_allows(web, f"https://{host}/", f"https://{host}/")
    return out

async def main():
    sample = [d for k, d in json.loads(Path(__file__).with_name("seed1_yield_sample.json").read_text()) if k == "ur"]
    async with httpx.AsyncClient(timeout=httpx.Timeout(10.0), follow_redirects=False) as web:
        sem = asyncio.Semaphore(6)
        async def one(d):
            async with sem:
                return await probe(web, d)
        for r in await asyncio.gather(*(one(d) for d in sample)):
            print("DIAG2=" + json.dumps(r))
asyncio.run(main())
