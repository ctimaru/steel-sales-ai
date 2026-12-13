"""Internal, disabled-by-default private PDF preview endpoint."""
import asyncio
import hmac
import os
from fastapi import APIRouter, HTTPException, Request
from .net_pro_producers_catalog_b1 import CatalogueRejected
from .super_ai1_private_pdf import MAX_BYTES, interpret_private_pdf

router = APIRouter()
_slots = asyncio.Semaphore(2)

@router.post("/v1/super-ai1/private-pdf/preview")
async def preview_private_pdf(request: Request):
    if os.getenv("SUPER_AI1_PRIVATE_PDF_ENABLED") != "1":
        raise HTTPException(503, "Private PDF preview disabled")
    token = os.getenv("SUPER_AI1_PRIVATE_PDF_TOKEN", "")
    supplied = request.headers.get("x-private-pdf-token", "")
    if len(token) < 32 or not hmac.compare_digest(token.encode(), supplied.encode()):
        raise HTTPException(401, "Private PDF preview unauthorized")
    if request.headers.get("content-type") != "application/pdf":
        raise HTTPException(415, "PDF required")
    if _slots.locked():
        raise HTTPException(429, "Private PDF preview busy")
    async with _slots:
        data = bytearray()
        try:
            async with asyncio.timeout(10):
                async for chunk in request.stream():
                    if len(data)+len(chunk)>MAX_BYTES:
                        raise HTTPException(413, "Private PDF preview too large")
                    data.extend(chunk)
        except TimeoutError:
            raise HTTPException(408, "Private PDF preview timed out") from None
        try:
            # The existing B3.B reader runs PDF layout extraction in a
            # resource-limited subprocess. No memory/knowledge upload route.
            task = asyncio.create_task(asyncio.to_thread(interpret_private_pdf, bytes(data)))
            try:
                return await asyncio.shield(task)
            except asyncio.CancelledError:
                # Keep the capacity slot until the bounded parser terminates.
                try:
                    await task
                finally:
                    raise
        except CatalogueRejected:
            raise HTTPException(422, "PDF cannot be interpreted") from None
        except Exception:
            raise HTTPException(422, "PDF preview unavailable") from None
