# C.3.P.3 — isolated authenticated browser pilot

Previous C.3.2 head 5a6db9a passed nine of ten workflows; P0 frontend
typecheck TS2345 failed on Buffer vs BinaryLike. 7da0d94 fixes only the
typed-array input, preserving SHA256. C.3.P.3 adds a server-side pilot
allowlist, exact staging DB or local CI target, hard production rejection,
and server-derived UI visibility; no client-supplied actor or tenant.
Required flags PLUS SUPER_AI1_PRIVATE_PDF_PILOT_ACTORS containing up to
10 exact comma-separated organization UUID:user UUID pairs. No fallback
when missing or malformed. The same canonical write-role check applies
independently in the server action. Source page displayed on existing review.

Standalone app.super_ai1_private_pdf_pilot:app exposes only the gated
preview and minimal health route, no database, cron, normal ingestion or
LLM. CI starts it over ephemeral TLS with a private runner cert trusted by
Node through NODE_EXTRA_CA_CERTS (never TLS disable). Existing DEMOTEST23
fixtures create real local GoTrue users, local PostgreSQL only. Buyer is
the only pilot actor; other tenant and viewer must see no intake. Chrome
opens the canonical Distinta from Commerciale, uploads an actual synthetic
PDF, verifies no preapproval insert, source page and explicit confirmation,
480 m after manual insert, and ambiguous/offer denial. Check 1440/390 px
and no persistence of seeded private Distinte/RFQs. Only synthetic screenshots
may be uploaded; no cookies, credentials, private production data.

Hosted staging preflight 8 Dec: Railway project smart-steel-sales-staging
has one existing worker associated with main and last deployment Oct 25,
not this candidate. Vercel project steel-sales-ai has no custom environment
and no preview deployment for the SUPER-AI1 branch. Preserve existing
worker and production; do not replace shared service or assume preview
has staging data. After exact P0 and browser acceptance, configure a
dedicated isolated staging service running the standalone ASGI app and
protected preview scoped to the exact staging Supabase project, with
dedicated token, flags and explicit synthetic actor pairs. Do not copy
production keys or set unscoped preview/production variables. Remove
pilot flags/token and retire temporary fixtures after acceptance.
No hosted deployment or actual staging acceptance claimed here.
