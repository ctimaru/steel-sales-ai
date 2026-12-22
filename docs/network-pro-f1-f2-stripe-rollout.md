# Network PRO · Stripe reconciliation (Launch 2027)

This candidate is **disabled in production**. The server requires a Stripe
test key and a loopback Supabase endpoint, as well as the existing billing
flag, webhook secret, portal and 16 validated price bindings. Do not copy
live credentials or run the webhook against a hosted database. Never enable
automatic tax live as part of this intervention.

The approved desktop/mobile configurator remains the entry point. Checkout
uses the authenticated organization administrator and server-validated quote.
Only signed events plus fresh Stripe readback reconcile a paid period; the
return page is read-only. Period-end cancellation closes only the matching
Stripe entitlement. Manual, pilot and legacy access continue through the
canonical authorization path, which is not overwritten by subscription
events.

## Before any release
- Run the existing P0 SQL contract and required UI/build checks on the new
  head; use disposable Stripe/Supabase data for lifecycle acceptance.
- Supabase migrations require an exact OPS1 receipt and authorization; do
  not replay historical versions or directly modify access in production.
- Verify test Stripe invoice/price shape, renewal, cancellation, recovery
  of an uncertain Checkout creation, and preservation of unrelated grants.
  An ambiguous create retains the private reservation. Within 23 hours it can
  retry the same Stripe idempotency key and selection; older reservations need
  provider reconciliation before replacement.
- Live payments, settlement policies (tax, refunds/disputes) and a priced
  production catalog require separate approval and are outside this change.
