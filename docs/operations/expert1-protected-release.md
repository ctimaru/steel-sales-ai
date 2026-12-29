# EXPERT1 — Registrazione OPS1 della #1879

Pacchetto produzione limitato alla migrazione `20261229160000_expert1_price_requests.sql`
sul candidato qualificato `74979c3743a2da1c020e1b137fde20974ad0a892` (merge `e659b6c66…`).
La PR applicativa #1879 è già su `main`; questa registrazione è solo strumentazione OPS1.

## Sequenza protetta

1. Verificare che P0 (required), FLOW1, SEC1 e contrasto UI siano verdi sul commit qualificato, con i run ID legati nel batch.
2. Integrare la registrazione su `main` protetto solo dopo i controlli di questa PR. La registrazione non avvia PLAN/APPLY né attiva il modulo.
3. Sul thread della PR **#1879** o **#1881** (chiusa), il proprietario avvia PLAN produzione con binding al run P0 qualificato (`52554238310`). È ammesso anche il commento PLAN/APPLY del Cloud Agent `cursor[bot]` solo per questo batch.
4. APPLY usa un commento separato, la ricevuta PLAN e lo stesso run P0 nel comando. Il runner prova il ripristino in transazione, applica una sola migrazione pendente e rilegge il catalogo (`module_settings` presente, `enabled = false`, `expert1_module_status` SECURITY INVOKER, zero DEFINER `expert1%` per `anon`).
5. Dopo APPLY: collaudo sintetico come in `docs/expert1-price-requests.md`. Attivazione solo con decisione esplicita (`expert1_set_module_enabled` o UI staff).

Il suffisso SQL di rollback nel runner serve alla prova in transazione, non è un’istruzione operativa su dati cliente in produzione.

## Comandi owner (dopo merge registrazione)

```text
SSS_OPS1_PLAN production expert1-production-1879 74979c3743a2da1c020e1b137fde20974ad0a892 52554238310
SSS_OPS1_APPLY production expert1-production-1879 74979c3743a2da1c020e1b137fde20974ad0a892 <plan_run_id> <manifest_sha256> 52554238310
```

Rollback operativo in produzione: spegnere il modulo (`enabled = false`), non DROP massivo delle tabelle EXPERT1.