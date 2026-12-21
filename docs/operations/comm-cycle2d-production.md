# COMM-CYCLE2.D.2.A — OPS1 production batch (`comm-cycle2d-production-1855`)

Production-only registration for the single migration from [PR #1855](https://github.com/ctimaru/steel-sales-ai/pull/1855):

- `supabase/migrations/20261220103000_comm_cycle2d_negotiation_log.sql`
- Qualified revision: `e46f232ea607d3c4be855a96f9b6e8b9a4ccc3ee`
- Merge commit on `main`: `050a92e930e6d97c764164f34e70ecb2a84ef2d1`

Founder authorization covers **production PLAN and APPLY only** for this file. No staging replay, no privilege changes beyond the reviewed migration, no real customer communications.

## Qualified CI binding

Production commands bind to PR-head run **50619610015** (P0 `required` on the qualified revision), cross-checked with FLOW1 **50619609977** and SEC1 **50619609994**.

## Owner commands (issue #1855 on protected `main`)

```
SSS_OPS1_PLAN production comm-cycle2d-production-1855 e46f232ea607d3c4be855a96f9b6e8b9a4ccc3ee 50619610015
```

After a successful PLAN receipt on the same tooling SHA:

```
SSS_OPS1_APPLY production comm-cycle2d-production-1855 e46f232ea607d3c4be855a96f9b6e8b9a4ccc3ee <plan_run_id> <plan_manifest_sha256> 50619610015
```

## Rollback contract

The adapter rehearses `BEGIN → forward migration → catalog → ROLLBACK_SUFFIX → catalog → ROLLBACK` on the production connection. The suffix drops `public.comm_cycle2d_log` and restores the COMM-CYCLE2.B `comm_deal_events_action_check` without deleting rows in `public.comm_deal_events`.

## Independent readback (post-APPLY)

Read-only aggregate (no write):

```sql
SELECT jsonb_build_object(
  'fn', EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = to_regprocedure('public.comm_cycle2d_log(uuid,uuid,text,text,timestamptz)')
      AND p.prosecdef AND NOT has_function_privilege('anon', p.oid, 'EXECUTE')
      AND has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  'constraint', COALESCE((
    SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c
    JOIN pg_class r ON r.oid = c.conrelid
    WHERE r.relname = 'comm_deal_events' AND c.conname = 'comm_deal_events_action_check'), ''),
  'events', (SELECT count(*)::bigint FROM public.comm_deal_events)
);
```

Expect `fn=true`, constraint includes `negotiation_note` / `negotiation_counter`, `events` unchanged versus pre-APPLY readback.

## Authenticated smoke (synthetic)

Dopo APPLY e readback: usare lo script riusabile OPS1 ([ops1-production-smoke.md](./ops1-production-smoke.md)):

```bash
cd apps/web
export OPS1_SMOKE_CONFIRM=I_APPROVE_OPS1_SYNTHETIC_NOTE_AND_COUNTER
export OPS1_SMOKE_EMAIL='…'
export OPS1_SMOKE_PASSWORD='…'
export OPS1_SMOKE_RFQ_PATH='/commercial/rfqs/<uuid>'
node tests/ops1-production-commercial-smoke.mjs
```

Verifica workspace (`commercial-negotiation-workspace`), salvataggio di una nota interna e una controproposta sulla sola RFQ sintetica dedicata, entrambe visibili e persistenti dopo un solo reload, senza duplicati. Se l'esito è incerto, verificare la cronologia prima di un eventuale nuovo tentativo. Nessuna email né comunicazione verso controparti.