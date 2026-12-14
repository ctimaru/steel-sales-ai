import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import ts from "typescript";

// COMM-RFQ-UX2.A introduced conversation + live preview on two columns.
// DISTINTA-SMART1 (founder decision, 23 Nov 2026) replaces that layout with one
// box above the Distinta. The invariants of UX2.A stay: AI proposals are never
// counted before approval, saving and RFQ creation reuse the authorized actions,
// nothing is sent to suppliers from this screen.

const read = name => fs.readFileSync(new URL(name, import.meta.url), "utf8");
const page = read("../app/(italian)/(workspace)/commercial/page.tsx");
const builder = read("../components/buyer-distinta-builder.tsx");
const box = read("../components/distinta-smart-box.tsx");
const sheet = read("../components/distinta-sheet.tsx");
const intake = read("../components/rfq-ai-intake-ux.tsx");
const review = read("../components/rfq-ai-text-review.tsx");

test("COMM-RFQ-UX2.A / SUPER-AI1.UX2.A.1: one composer and canonical bill in both layouts", () => {
  assert.match(read("../app/(italian)/(workspace)/rfq-hub/distinta/page.tsx"), /Nuova richiesta/);
  assert.doesNotMatch(page, /1 · Analizza il materiale/);
  // UX2.A.1 changes presentation only for the already authorized industrial pilot.
  assert.match(builder, /const industrialCoverageEnabled = industrialChatPilot && workspace && authenticated && \(uiLocale === "it" \|\| uiLocale === "en"\);/);
  assert.match(builder, /data-testid="distinta-one-screen" data-industrial-chat-layout=\{industrialCoverageEnabled \? "pilot" : undefined\}/);
  assert.match(builder, /className=\{industrialCoverageEnabled \? intelligentStyles\.workspace : "mx-auto w-full max-w-4xl space-y-3"\}/);
  assert.match(builder, /industrialCoverageEnabled \? <div className=\{intelligentStyles\.chat\}>\{smartIntake\}<\/div> : smartIntake/);
  assert.match(builder, /industrialWorkspace|intelligentWorkspace=\{industrialCoverageEnabled\}/);
  assert.match(builder, /aria-controls="super-ai1-live-preview"/);
  assert.match(builder, /className=\{industrialCoverageEnabled \? intelligentStyles\.preview : undefined\}/);
  assert.match(builder, /<div id="super-ai1-producer-results"[\s\S]*?<IndustrialCoveragePanel/);
  assert.equal((builder.match(/<DistintaSmartBox/g) ?? []).length, 1, "One composer in both layouts");
  assert.equal((builder.match(/<DistintaSheet/g) ?? []).length, 1, "One canonical bill in both layouts");
  assert.equal((builder.match(/<IndustrialCoveragePanel/g) ?? []).length, 1, "One gated evidence panel");
  assert.match(builder, /workspaceTools=\{industrialCoverageEnabled && proposalCount===null \? confirmedSheet : undefined\}/);
  assert.match(builder, /industrialCoverageEnabled \? <SuperAi1BillPreview/);
  assert.doesNotMatch(builder, /CommercialRfqWorkspace|CommercialRfqLivePreview|role="tablist"/);
  // The Distinta appears only once there is an article; before, a one-line hint.
  assert.match(builder, /const confirmedSheet = activeLineCount > 0 \? \(\s*<DistintaSheet/);
  assert.match(builder, /data-testid="distinta-empty-hint"/);
  assert.equal((builder.match(/<BuyerDistintaBuilder/g) ?? []).length, 0, "Do not nest a second Distinta builder");
});

test("COMM-RFQ-UX2.A the box keeps unsent text in the AI owner, never reset by layout", () => {
  // The draft text lives in RfqAiIntakeUx; the box is a controlled view of it.
  assert.match(intake, /value: textDraft,/);
  assert.match(intake, /onChange: updateFocusedDraft,/);
  assert.match(box, /const value = ai\.value;/);
  assert.match(box, /ai\.onChange\(next\)/);
  assert.match(builder, /id="commercial-ai-intake"/);
});

test("COMM-RFQ-UX2.A keeps AI proposals separate from human confirmed lines", () => {
  // Proposals are reviewed inside the box thread; the Distinta only receives approved rows.
  assert.match(intake, /review: textResult \? \(/);
  assert.match(box, /data-testid="distinta-smart-review"/);
  assert.match(builder, /onInsertTextLines=\{insertRfqAiTextLines\}/);
  assert.match(builder, /line\.standard && line\.grade && calculateBuyerDistintaLine\(line\)\.complete/);
  assert.match(builder, /calculateBuyerDistintaTotals\(calculated\)/);
  assert.doesNotMatch(sheet, /candidates|proposals/);
  assert.match(review, /confirmed\[candidate\.candidateId\] && canConfirm\(candidate\)/);
});

test("COMM-RFQ-UX2.A reuses authorized saving and explicit RFQ creation without supplier sending", () => {
  assert.match(builder, /onSave=\{saveDistinta\}/);
  assert.match(builder, /onCreateRfq=\{createRfqHub\}/);
  assert.match(builder, /saveBuyerDistinta\(\{ title, lines, documents \}\)/);
  assert.match(builder, /createBuyerRfqCampaign\(savedId\)/);
  assert.match(sheet, /Salva solo la distinta/);
  assert.match(sheet, /Scegli i fornitori →/);
  assert.match(sheet, /Scegliere i fornitori non invia nulla: l’invio parte solo dopo la tua conferma/);
  assert.doesNotMatch(sheet + box, /sendBuyerDistinta|sendDistinta|sendEmail\(|saveBuyerDistinta|createBuyerRfqCampaign/);
  assert.doesNotMatch(builder, /sendBuyerDistinta|Invia direttamente a più fornitori/);
});

test("COMM-RFQ-UX2.A all new or changed TSX parses without syntax errors", () => {
  for (const [name, source] of [
    ["page.tsx", page], ["builder.tsx", builder], ["box.tsx", box], ["sheet.tsx", sheet], ["intake.tsx", intake],
  ]) {
    const parsed = ts.createSourceFile(name, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    assert.deepEqual(parsed.parseDiagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, "\n")), [], name);
  }
});

test("UX2.A.2 dynamic workspace moves the existing reviewer without duplicate editors or implicit approval", () => {
  const css = read("../components/super-ai1-workspace.module.css");
  const coverage = read("../components/super-ai1-industrial-coverage-panel.tsx");
  assert.match(builder, /onPreviewChange=\{updateWorkspaceProposals\}/);
  assert.match(builder, /if \(count !== null && previous === null\) showWorkspaceSection\("bill"\)/);
  assert.match(builder, /proposals=\{liveProposals\}/);
  assert.doesNotMatch(builder, /super-ai1-proposal-host|reviewTarget=/);
  assert.match(box, /\{review\}\s*\{ai.billEditActions\}/);
  assert.doesNotMatch(box, /createPortal\(review/);
  assert.equal((box.match(/data-testid="distinta-smart-review"/g) ?? []).length, 1);
  assert.match(builder, /if \(activeLineCount > previous\) showWorkspaceSection\("bill"\)/);
  assert.match(builder, /hidden=\{intelligentTab !== "producers"\}/);
  assert.match(builder, /onReveal=\{\(\) => showWorkspaceSection\("producers"\)\}/);
  assert.match(coverage, /onReveal\?\.\(\);\s*const current=\+\+requestId.current/);
  assert.match(css, /\.workspace\[data-preview-width="wide"\]/);
  assert.match(css, /\.previewBody\[hidden\] \{ display: none; \}/);
  assert.match(intake, /if \(!onInsertTextLines\(items\)\) return false/);
  assert.doesNotMatch(builder, /localStorage.*proposal|sessionStorage.*proposal/i);
});
