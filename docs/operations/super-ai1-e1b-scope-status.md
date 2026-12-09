# E.1.B.1 — first governed territorial handoff increment

This is a nondeploying, independent candidate on parent 151f1ac0e5e5f2bfff654d69d8fc5f80c6301d08.
The exact private-preview run on the parent remains independent. This first
product increment reconciles the *display* of actual module/territory access
with the still-legacy commercial picker. The server obtains the RFQ owner's
organization via its existing real session, then reads the canonical
netpro1b_access_state RPC only when the actual picker is not enabled. The
existing parseNetworkProAccess validates its shape; an org mismatch, error,
unknown, or contradictory scope never appears as commercial access.
The UI shows active IT/EU modules and explains that selection still needs a
commercial integration. Free, unknown and full legacy states are distinct.
No candidate results or add/send behavior change. No new SQL, grants, billing,
API endpoint or external service. No disclosure of recipient contact details.

## Required next write/read integration gate

Do not replace PA1.3 with a broad any-module condition. Introduce a private
canonical company eligibility decision scoped to the RFQ owner's active
purchasing permission, draft/ready state, actual published/active company,
active role, supported country and current netpro1b_allowed_for result for
the role/territory. Preserve canonical legacy behavior and tenant-private
contacts. Only reviewed live contact channels through existing RFQH2
contact resolution may be used, with opt-out and no supplied-email fallback
for a scoped Network identity. Deny missing/ambiguous role/territory,
unknown/deleted/suspended company, revoked/expired grant, other module,
other country, foreign tenant, viewer and anonymous actor. Enforce the
same decision in canonical grouped picker, search, direct add and
pre-dispatch recipient revalidation; audit recent/saved/pinned paths and
private identity linking for unintended widening. Never rely on UI,
AI output or a client-supplied country for authorization. No automatic
recipient selection or dispatch. Test exact identity, stale preview and
revocation with the existing isolated fixture before any hosted install.
No actual expansion of scoped commercial selection in this increment.
