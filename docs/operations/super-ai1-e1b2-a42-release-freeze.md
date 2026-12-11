# A4.2 — Commercial integration qualification / release freeze preconditions

Status: review inputs frozen, NOT an operational migration or staging release.
No production deployment, external provider calls, paid inference, changes to
the #1676/#1750 branches, or new paid infrastructure.

## Exact inputs

- main: ab742c202dc1dcfc69e5d525826000bab926c488 (tree ad8e53bed1a476f6808a25fad9b8a86a3c14387c).
- #1676: a538b49bd19f979e8c92e2c0d175389653dd45ab. 53 changed paths, 0 overlaps with the 242 paths in the main-side comparison. Its GitHub synthetic merge 3881c393113e7dd773569ee292cb9efaea9502ea has a stale main parent 9c157e1b; do not promote that tree.
- New review-only two-parent integration object 40e3c104e9e30626943b90d14394cc2c8a4c63e9, tree d456f6c7df3e874f816e5ec42179f698331b18be, parents exactly main and #1676 above. 54 changed paths against main, 0 behind. The existing 53-path delta is preserved except the signed route safety guard; one new test. No main/PR ref updated.
- Assisted historical migration 20261204100919_rfqh6_assisted_delivery.sql, exact blob 31023c14bafa72fd67287d3ff7d7d81aa0749197. Already recorded in staging exactly once. Do not replay it there.
- #1676 route blob 38bb2f553393296ae0d0b2f7c1d0175d1e996442, main dbf203d83d04dc1d723f8131dd965ce7e2bf5f3d, old disposable QA route 0959a517e5e34c0c0882adce54958511dba3ac7f. New review route 381a346025028e5e5678e7351d3a350129d79a13. Preserve verified raw-body signature, legacy and assisted routing; reject dual/malformed tags, trusted tag returns 503 until operational receipt admission. Never copy QA receipt bridge into hosted app. Source-bound local test 0ae7268d9658321b3e4eba3b73934944794bf360.
- Previous A4 isolated acceptance 48601077650, exact bdc676381edbe20ae7215d98b5a2778fe30d18c1. A4.1 run 48746642332 passed policy, 16-routine fence, eight PO routine/trigger gates, concurrent checks, ordinary transport and 25 core preservation. Positive fixture add failed 42501 before browser. Canonical contact resolver orders by classification, contact type, display name, id, only one. Previous existing contact "Synthetic C2A2 contact" sorts before newly inserted "Synthetic reviewed office". Fix 9efce1cfe461ad212b417ba19ece4369d6495225 reuses exact canonical existing synthetic contact, validates label, mail, verification and no suppression, never adds a competing contact; does not change policy. New run 48747417090 must pass independently.

## Frozen review SQL (not an APPLY manifest)

| Source | Git blob |
|---|---|
| super_ai1_c2_unified_boundary_candidate.sql | 7f4409ae3942c4c1979026e6820b1efa458bd1cf |
| super_ai1_c2a2_transport_preflight_candidate.sql | d5f09c2bb43bf56fd62318b48b2814f40676259b |
| super_ai1_c2a2_typed_bridge_candidate.sql | dbdf720823dffeb0229c31a1b37cd0a7b45a5f1f |
| super_ai1_c2a3_scoped_selection_candidate.sql | 932ca0550e056506f99970b80c376bbe116a1297 |
| super_ai1_c2a3_supplier_preflight_candidate.sql | abb915a3f3e333a85f244a4ac3039ed756a52274 |
| super_ai1_c2a4_order_isolation_candidate.sql | 5b1b15fd3508ea2c4f6b15f54668c298866063d2 |
| Installed runtime 20261210153524 | 6d3def54c55cd6a2a541bda1d01c21882d1c5ad2 |

Actual staging read-only preflight on 11 December: 494 history entries, latest
20261210153524, assisted version present once, 25 private core routines, zero
trusted confirmations, no operational admission table. Re-evaluated exact
16+8+1 source/ACL predicates extracted from A1, A4 and scoped selection gate:
25/25 match. No hosted writes.

## Gates not satisfied

1. Corrected positive browser/claim/signed receipt acceptance at exact A4.1
   head, not merely earlier ordinary loopback success.
2. Qualification of the exact 40e3c10 application integration object; local
   webhook routing regressions and TypeScript. This object still uses the
   inert trusted receipt guard, NOT an operational verified receipt writer.
3. Reconcile all five egress paths on this new integrated application.
   The main ordinary RFQ actions.ts blob dc0eab3a609ec82e3953dc0871fbeba154e57690
   differs from disposable A4 accepted blob 97cdbbf2a403e254b93068061d9e0ee8123b75bb.
   The old overlay cannot be applied blindly. Inspect and port the canonical
   scoped source and final preflight with source checks; preserve Procurement.
   Check remaining workers/egress and supplier portal, then run all exact-head
   negative and positive tests. A branch comparison is not runtime proof.
4. Only then generate the minimal staging-only migration with existing pinned
   Supabase CLI; no historical migration replay, no QA bridge, no new grants
   beyond approved narrow authority. Rehearse exact source/ACL gates, isolated
   rollback and replay denial, freeze manifest/DDL digest, register protected
   OPS1 batch, obtain separate PLAN/APPLY, then independent catalog and Auth
   readback. Do not call this review inventory a release receipt.

No operational migration generated. No owner dispatch required at this stage.
