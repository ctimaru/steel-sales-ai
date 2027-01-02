# Smart Steel Sales — Muse

Istruzioni di progetto per agenti in questa repository. Dettagli completi in `.cursor/rules/` (`sss-core`, `sss-workflow`, `sss-security`, `sss-lean1`, `sss-design`); questo file è il punto di ingresso e non li sostituisce.

## Progetto

Piattaforma AI-first per il commerciale siderurgico (focus iniziale: tubi in acciaio) — Launch 2027, dominio smartsteelsales.com, founder Claudiu Timaru. Comunica in italiano, in modo semplice e sintetico.

Pilastri: strumenti tecnici e calcolo, network industriale IT/EU, assistente commerciale SUPER-AI1 con provenienza delle fonti, RFQ/offerte/ordini/stock, abbonamenti PRO.

Non inventare mai dati tecnici, aziende, certificazioni, disponibilità, prezzi o contatti: usa solo evidenze autorizzate e tracciabili.

## Architettura

| Area | Percorso | Stack / hosting |
|------|----------|-----------------|
| Frontend | `apps/web` | Next.js 16 + TypeScript, React 19, Tailwind 4 — Vercel |
| Worker | `services/worker` | Python ≥3.11, FastAPI — Railway (`railway.json`, healthcheck `/health`) |
| Dati | `supabase` | PostgreSQL, Auth, Storage, RLS — Supabase |
| Docs | `docs/` | Architettura, qualità, sicurezza, runbook |
| CI/CD | `.github/workflows` | GitHub Actions, policy in `.github/CI-LEAN1.md` |

Fonti di verità: GitHub per codice/PR/CI, Notion per strategia e roadmap. Distingui sempre: sviluppato → integrato su `main` → pubblicato → verificato online.

## Comandi

```bash
# Frontend (apps/web, Node 22.x — engines in apps/web/package.json)
npm run dev        # next dev
npm run build      # next build
npm start          # next start
npm run typecheck  # tsc --noEmit
npm test           # node --test tests/*.test.mjs

# Worker (services/worker)
pytest             # testpaths: tests/
```

Attenzione: `apps/web` usa Next.js 16 con breaking changes — prima di scrivere codice leggi la guida pertinente in `apps/web/node_modules/next/dist/docs/` (vedi `apps/web/AGENTS.md`, generato da `next dev`).

## Regole operative

- Prima di sviluppare: `git status`, branch corrente, PR aperte pertinenti; non duplicare lavoro di altri agenti.
- Mai push diretto su `main`, mai force push; commit e PR solo su richiesta esplicita.
- Le PR si aprono in **draft** e non si mergiano automaticamente: il merge richiede sempre autorizzazione esplicita del founder.
- Senza autorizzazione esplicita del founder: niente migrazioni/apply su DB di produzione, merge, deploy, modifiche a RLS/permessi/automazioni, invii commerciali reali o pagamenti live.
- Mai esporre segreti (`.env`, chiavi, token) in codice, commit, log o chat; non disabilitare controlli di sicurezza o gate CI.
- Mai committare `.env` reali, chiavi, credenziali, keystore o `google-services.json`: solo `.env.example` con valori vuoti o placeholder evidenti.
- `tsconfig.tsbuildinfo` è output di build: è ignorato da git, non va committato.
- Metodo LEAN1: leggi solo i file pertinenti, riusa motori e componenti esistenti, esegui i test minimi pertinenti, niente dipendenze o servizi a pagamento senza necessità e autorizzazione.
- Non avviare crawler paralleli non governati; rispetta source rights e cap documentati in `docs/` e `supabase/ops/`.

## Report a fine intervento

Intervento, file modificati, verifiche eseguite, branch/commit/PR, stato rilascio, problemi residui, prossimo passo consigliato.
