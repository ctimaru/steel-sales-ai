import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const rowsSource = read("../lib/rfq-hub-rows.ts");
const hub = read("../app/(italian)/(workspace)/marketplace/rfq-hub/page.tsx");
const nav = read("../lib/commercial-director-navigation.ts");
const shell = read("../components/workspace-commercial-director-shell.tsx");
const badge = read("../components/purchasing-attention-count.tsx");
const attention = read("../app/(italian)/(workspace)/rfq-hub/attention-actions.ts");
const start = read("../components/rfq-hub-start-button.tsx");
const rfqInbox = read("../app/(italian)/(workspace)/rfq-hub/inbox/page.tsx");
const marketInbox = read("../app/(italian)/(workspace)/marketplace/inbox/page.tsx");
const archive = read("../app/(italian)/(workspace)/rfq-hub/distinte/page.tsx");

const code = ts.transpileModule(rowsSource, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext,
}}).outputText;
const rows = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));

const campaign = (status) => ({ id: "r1", status, due_at: null, created_at: "2026-11-18T09:00:00Z" });
const facts = (over) => ({ campaign: null, previousCount: 0, supplierCount: 0, respondedCount: 0,
  orderStatus: null, attention: null, ...over });

test("RFQHUB1 row state tells where each Distinta stands and where it opens", () => {
  assert.deepEqual(rows.rfqHubRowState(facts({})),
    { label: "Bozza · fornitori da scegliere", tone: "draft", target: "distinta" });
  assert.deepEqual(rows.rfqHubRowState(facts({ campaign: campaign("draft") })),
    { label: "Fornitori da scegliere", tone: "todo", target: "step2" });
  assert.equal(rows.rfqHubRowState(facts({ campaign: campaign("ready"), supplierCount: 1 })).label,
    "Da inviare · 1 destinatario");
  assert.equal(rows.rfqHubRowState(facts({ campaign: campaign("draft"), supplierCount: 3 })).target, "step3");
  assert.equal(rows.rfqHubRowState(facts({ campaign: campaign("collecting"), supplierCount: 4 })).label,
    "In attesa · 0 risposte su 4");
  assert.equal(rows.rfqHubRowState(facts({ campaign: campaign("launched"), supplierCount: 4, respondedCount: 2 })).label,
    "Offerte da confrontare · 2 su 4");
  assert.equal(rows.rfqHubRowState(facts({ campaign: campaign("awarded") })).label, "Aggiudicata · ordine da preparare");
  assert.equal(rows.rfqHubRowState(facts({ campaign: campaign("awarded"), orderStatus: "supplier_confirmed" })).tone, "done");
  assert.equal(rows.rfqHubRowState(facts({ campaign: campaign("closed") })).label, "Chiusa");
  assert.equal(rows.rfqHubRowState(facts({ campaign: campaign("weird") })).label, "Stato da verificare");
});

test("RFQHUB1 views and old addresses map to one canonical Approvvigionamento URL", () => {
  assert.equal(rows.rfqHubView("da-gestire"), "da-gestire");
  assert.equal(rows.rfqHubView("archiviate"), "archiviate");
  assert.equal(rows.rfqHubView("<script>"), "attive");
  assert.equal(rows.rfqHubHref("attive"), "/rfq-hub");
  assert.equal(rows.rfqHubHref("da-gestire"), "/rfq-hub?vista=da-gestire");
  assert.equal(rows.rfqHubHref("archiviate", "tubi 6\"", 2), "/rfq-hub?vista=archiviate&q=tubi+6%22&page=2");
  assert.match(rfqInbox, /redirect\(rfqHubHref\("da-gestire"\)\)/);
  assert.match(marketInbox, /redirect\(rfqHubHref\("da-gestire"\)\)/);
  assert.match(archive, /redirect\(rfqHubHref\(/);
});

test("RFQHUB1 attention keeps one open action per RFQ, in Italian, without repeating the row state", () => {
  const map = rows.rfqHubAttentionByRfq({ items: [
    { rfq_id: "a", requires_action: true, priority: "urgent", action_code: "launch_rfq", action_label: "Apri e lancia RFQ" },
    { rfq_id: "a", requires_action: true, priority: "normal", action_code: "recover_dispatch" },
    { rfq_id: "b", requires_action: false, priority: "waiting", action_code: "monitor_rfq" },
    { rfq_id: "c", requires_action: true, priority: "normal", action_code: "add_suppliers", action_label: "Aggiungi supplier" },
    { rfq_id: "d", requires_action: true, priority: "high", action_code: "issue_po" },
    { rfq_id: "e", requires_action: true, priority: "normal", action_code: "something_new", action_label: "Do it" },
    "junk", null,
  ]});
  // RFQHUB1D: drafts to prepare or send stay in «Attive», not «Da gestire».
  assert.deepEqual([...map.keys()], ["a", "d", "e"]);
  assert.deepEqual(map.get("a"), { label: "Alcuni invii non sono partiti", urgent: false });
  assert.deepEqual(map.get("d"), { label: "Ordine pronto da emettere", urgent: true });
  assert.equal(map.get("e").label, null, "unknown codes never show English labels");
  assert.equal(rows.rfqHubAttentionCount({ items: [{ rfq_id: "x", requires_action: true, action_code: "launch_rfq" }] }), 0,
    "a draft ready to send is not «da gestire»");
  assert.equal(rows.rfqHubAttentionCount({ items: [{ rfq_id: "x", requires_action: true, action_code: "review_quotes" }] }), 1,
    "offers to compare count even without a label");
  assert.equal(rows.rfqHubAttentionByRfq(null), null);
  assert.equal(rows.rfqHubAttentionByRfq([]), null);
  assert.equal(rows.rfqHubAttentionCount({ items: [] }), 0);
  assert.equal(rows.rfqHubAttentionCount(undefined), 0);
  const labels = rowsSource.slice(rowsSource.indexOf("const attentionLabels"), rowsSource.indexOf("RFQHUB1D (founder"));
  assert.doesNotMatch(labels.replace(/^\s*[a-z_]+:/gm, ""), /supplier|RFQ|BAFO|award|PO\b/, "no English or jargon in labels");
  assert.match(hub, /facts\.attention\?\.label \?/);
});

test("RFQHUB1 menu: Approvvigionamento with counter and Fornitori, no Inbox or Distinte", () => {
  assert.match(nav, /\{ label: "Approvvigionamento", href: appRoutes\.rfqHub\.home, counter: "purchasing_attention" \}/);
  assert.match(nav, /\{ label: "Fornitori", href: appRoutes\.rfqHub\.suppliers \}/);
  assert.doesNotMatch(nav, /label: "Inbox e risposte"|label: "Distinte"/);
  assert.match(shell, /item\.counter === "purchasing_attention" \? <PurchasingAttentionCount onDark=\{current\} \/> : null/);
  assert.match(badge, /data-testid="purchasing-attention-count"/);
  assert.match(attention, /"use server"/);
  assert.match(attention, /loadPurchasingAttention\(supabase, context\.organizationId\)/);
  assert.match(attention, /attention\?\.distintaIds\.length \?\? 0/);
});

test("RFQHUB1 list is read-only, tenant scoped and creates RFQs only through the owner action", () => {
  assert.match(hub, /data-testid="rfq-hub-list"/);
  assert.match(hub, /data-testid="rfq-hub-row"/);
  assert.match(hub, /request\.is\("archived_at", null\)/);
  assert.match(hub, /request\.not\("archived_at", "is", null\)/);
  assert.match(start, /createBuyerRfqCampaign\(distintaId\)/);
  assert.doesNotMatch(hub + start + attention, /service_role|createAdminClient|autoDispatch|issuePurchaseOrder|launchCampaign/);
});

test("RFQHUB1D rows: archived state, recipients, first articles and automatic names", () => {
  assert.deepEqual(rows.rfqHubRowState(facts({ campaign: campaign("draft"), supplierCount: 1, archived: true })),
    { label: "Archiviata", tone: "closed", target: "rfq" });
  assert.equal(rows.rfqHubRecipientsLabel([]), null);
  assert.equal(rows.rfqHubRecipientsLabel(["Alessio Tubi S.p.A."]), "a Alessio Tubi S.p.A.");
  assert.equal(rows.rfqHubRecipientsLabel(["A", "B", "A"]), "a A e 1 altro");
  assert.equal(rows.rfqHubRecipientsLabel(["A", "B", "C"]), "a A e altri 2");
  assert.equal(rows.rfqHubArticlesLabel(["RHS 200x100x6", "CHS 168,3x6,3"], 4), "RHS 200x100x6 · CHS 168,3x6,3 + 2 altri");
  assert.equal(rows.rfqHubArticlesLabel(["RHS 200x100x6"], 1), "RHS 200x100x6");
  assert.equal(rows.rfqHubArticlesLabel([], 0), null);
  assert.equal(rows.distintaAutoTitle("Richiesta di offerta", ["RHS 200x100x6", "CHS 168,3x6,3"]), "RHS 200x100x6 + 1 articolo");
  assert.equal(rows.distintaAutoTitle(" Richiesta di offerta ", ["A", "B", "C"]), "A + 2 articoli");
  assert.equal(rows.distintaAutoTitle("Commessa Rossi", ["RHS"]), "Commessa Rossi", "a typed name is kept");
  assert.equal(rows.distintaAutoTitle("Richiesta di offerta", []), "Richiesta di offerta");
  assert.match(hub, /data-testid="rfq-hub-row-articles"/);
  assert.match(hub, /data-testid="rfq-hub-row-recipients"/);
  assert.match(hub, /archived: Boolean\(distinta\.archived_at\)/);
  const distintaActions = read("../app/(italian)/(public)/distinta/actions.ts");
  assert.match(distintaActions, /title: distintaAutoTitle\(input\.title, calculated\.map\(\(line\) => line\.description\)\)/);
});

// COMMERCIAL-VISION1.A1/A2: the purchasing vocabulary changes, not its routes or permissions.
test("Procurement title, metadata, supplier book and direction links share the approved naming", () => {
  const suppliers = read("../app/(italian)/(workspace)/marketplace/suppliers/page.tsx");
  const supplier = read("../app/(italian)/(workspace)/marketplace/suppliers/[profileId]/page.tsx");
  const direction = read("../app/(italian)/(workspace)/commercial/direzione/page.tsx");
  assert.match(hub, /metadata = \{ title: "Approvvigionamento"/);
  assert.match(hub, />Approvvigionamento<\/h1>/);
  assert.match(suppliers, /metadata = \{ title: "Fornitori"/);
  assert.match(supplier, /metadata = \{ title: "Fornitore · Fornitori"/);
  assert.match(direction, /linkLabel="Approvvigionamento"/);
  assert.match(hub, /canWrite \? \(/);
  assert.match(hub, /action="\/rfq-hub"/);
  assert.match(hub, /name="vista"/);
  assert.match(hub, /name="q"/);
  assert.match(hub, /RfqNetworkSupplierReceiver userId=\{context.userId\} organizationId=\{organizationId\}/);
  assert.match(hub, /grid-cols-1 items-center/);
  assert.match(hub, /tabular-nums/);
  assert.match(hub, /focus-visible:outline-2/);
});
