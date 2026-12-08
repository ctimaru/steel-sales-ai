# SUPER-AI1.D.4.B — Conversational industrial intelligence

## Product slice
Keep the founder's one-screen DISTINTA-ONE1 / DISTINTA-SMART1 workflow and
its existing focused RFQ text intake, transcript, review and DistintaSheet.
No second chat, composer, editor, action endpoint or supplier selection
mechanism. The same field accepts explicitly supported IT/EN industrial
commands as well as the existing material intake and numbered corrections.

- "Cerca produttori" asks for a single country if not selected.
  "Italia" / "IT" is accepted as a contextual response, not an unconditional
  default. "Cerca produttori in Italia" explicitly requests the canonical
  D.4.A read-only analysis of the current reviewed bill. No query for an
  empty, incomplete or oversized bill. Ambiguous territory is not searched.
- "Alternative tecniche" asks which row (unless exactly one).
  "Riga 2" binds the clarification to the row ID and current bill revision.
  Where valid, propose a hypothetical wall thickness +1 mm for comparison;
  user chooses the actual value. "8 mm" computes original and alternative
  kg/m, metres and tonnes via D.1 canonical estimate with the original
  unit and quantity. No changes to the draft, structural equivalence,
  certification, price, production availability or supplier evidence for
  the alternative. Engineering review is required. No cross-grade or
  standard replacement proposed. This is a geometric what-if, not design.
- "Mostra fonti" focuses the existing evidence panel only if sources or
  catalog links actually exist for the current result. No new read.
- "Prepara RFQ" guides to the existing Choose suppliers button only
  when the bill is complete. Focus, not a click. "Invia RFQ" explains
  the dedicated review/dispatch path. No recipient is selected, no
  RFQ is created, saved, dispatched or awarded by the dialogue.
- The clarification is local, ephemeral and bound to bill revision/locale
  and selected row identity. Changed bill rejects old answers; new material
  request, PDF review or cancel resets the clarification. Unrecognised input
  goes to the existing intake, not a new inference service. Pending proposals
  must be reviewed or discarded before a conversation-triggered analysis.
  The panel drops stale and in-flight results as before; no names, source
  bodies or counts copied to chat history. No new history sent server-side.
  User-facing transcript remains the existing local bounded transcript.

## Governance
All new capabilities remain behind the existing D.4.A server pilot:
default off, exact allowlisted staging/local actor, no production activation.
Read-only evidence action, explicit current session and buyer role/PRO,
max 12 rows, max four distinct searches, timeouts and local cooldown
unchanged. No additional model calls or credentials; recognized dialogue
is bounded deterministic policy, not arbitrary natural-language reasoning
or an LLM. No changes to Niki, crawlers, schema, ACL/RLS, hosting flags
or private PDF pilot. The live joint catalog evidence gate remains separate.
Client validation is usability only; the existing server action validates
again. Only projected technical fields go to it, never chat transcript,
notes, prices, attachments or authority claims.

## Evidence and acceptance
Stacked on #1741 exact 07fbdefa5ff2d6364a8358a54d2e8f4bb67bad35,
[CI 48151461198](https://github.com/ctimaru/steel-sales-ai/actions/runs/48151461198):
147/147 tests, strict TypeScript and synthetic Chrome 1440/768/390/320 PASS.
D.4.B new unit tests verify bounded intent, contextual short replies,
ambiguous/no territory, empty/incomplete/oversized rows, preserved ordinary
material intake/corrections, comparison quantity invariants, invalid geometry,
stale revision, no writes, and IT/EN. Existing D.1-D.4.A/Commerciale tests
remain. Browser fixture includes the real DistintaSmartBox, RfqAiIntakeUx,
dialogue hook, evidence panel and DistintaSheet; synthetic evidence and
stubbed legacy text/PDF actions only. Test country clarification, actual
panel query, source reveal, comparison, RFQ focus without writes, stale
context/in-flight response, denied search, English, fallback text intake
and responsive regression. Screenshot artifacts are synthetic, not
staging or production visual acceptance. No claim until exact-head CI
and logs confirmed. Full P0, actual authenticated hosted pilot and
authorized catalog acquisition still separate. D.4.C should connect the
existing conversational router to a budgeted generative planner only after
explicit approval, with structured tool validation and no new grants.
