"""Isolated preview service: no DB credentials, upload persistence or cron."""
from fastapi import FastAPI
from .super_ai1_private_pdf_route import router

app = FastAPI(title="Smart Steel private PDF pilot", docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(router)

@app.get("/health")
async def health():
    return {"status":"ok","contract":"super-ai1-private-pdf-pilot-v1"}
