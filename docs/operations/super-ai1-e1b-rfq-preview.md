# SUPER-AI1 E.1.B — commercial preview candidate (not executed)

Parent 82f24e7a46891b4c3205858561aca9e44bc1eed3 is the E.1.A browser test correction; the E.1.A run
must succeed before this optional commercial test is enabled in a separate
bounded free workflow. No workflow change or deploy in this preparation.

Scope discovery: the existing RFQ picker and RFQH2 network identity
resolution depend on PA1.3 legacy full Network access. The scoped PRO
producer reader uses separate NET-PRO module/territory access. Do not equate
them or add a legacy entitlement to a scoped-only user. The new browser
case intentionally uses the existing EU-scoped trader after E.1.A finishes
its independent zero-write and revocation tests. It checks the current
Network denial and the independent private-contact path with real Auth.
This is not a fix for scoped Network selection. A subsequent product change
must explicitly enforce matching role and territory, live contactability,
owner and recipient identity on both picker read and add RPC, and validate
revocation, unknown and foreign scope without widening the legacy directory.

The new optional module adds only synthetic private contacts via real
authenticated sessions inside the disposable fixture, creates one private
mixed-unit bill and RFQ only through the user's explicit CTA, checks the
persisted original rows and owner, confirms no automatic selection, tests
foreign-tenant and scoped Network denial, selects one tenant-private contact,
reloads the draft, opens/cancels recipient review and asserts zero dispatches
and messages. Eight viewport PNGs are checked and hashed in memory; no upload.
Never click or affirm send. Existing E.1.A no-persistence assertions stay
unchanged and run before the optional slice. No hosted database, new plan,
paid provider, automatic send, marketplace listing or real contact.
This code is prepared only; actual CI/browser and human visual review
remain pending. Enable SUPER_AI1_E1B_PREVIEW_TEST=1 only in a dedicated,
reviewed disposable workflow after E.1.A exact-head PASS; keep the prior
candidate and existing PR #1750 unchanged.

## E.1.B.1 — first execution

E.1.A correction exact 82f24e7: run 48339947093 all steps SUCCESS,
196/196 tests, four responsive review viewports and 20 checked PNGs,
real Auth and same-session revocation, zero commercial persistence and
successful teardown. The dedicated branch-only workflow now enables
this isolated preview harness after the unchanged industrial gate.
It uses standard free public CI, no paid provider or artifact upload.
Canonical DISTINTA2 and RFQH2 structural tests are added to the suite.
The preview acceptance still requires actual exact-head run evidence.
