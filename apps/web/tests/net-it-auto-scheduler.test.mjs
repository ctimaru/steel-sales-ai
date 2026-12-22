import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const file = (path) => fs.readFileSync(new URL(path, import.meta.url), "utf8");
const cron = file("../../../supabase/migrations/20261111110000_net_it_auto_hourly_release.sql");
const workflow = file("../../../.github/workflows/net-it-auto2-reviewer.yml");

test("hourly jobs only call the two owner-gated publishers, bounded", () => {
  const jobs = [...cron.matchAll(/\$job\$(.*?)\$job\$/gs)].map((m) => m[1].trim());
  assert.deepEqual(jobs, [
    "select private.net_it_auto1_release(100,false);",
    "select private.net_it_auto3_release(100,false);",
  ]);
  assert.doesNotMatch(cron, /set_policy|set_delegation|enabled\s*=\s*true|net_pipeline1b2_settings/i);
  assert.doesNotMatch(cron, /set local role|service_role/i);
});

// OPS1 #1840 registers the qualified #1838 performance successor and its
// exact operational workflow. Keep the immutable pin and remote-database
// isolation requirements; a subsequent workflow change must be requalified.
test("AUTO2 workflow matches the exact registered OPS1 workflow", () => {
  const blob = createHash("sha1")
    .update("blob " + Buffer.byteLength(workflow, "utf8") + "\0")
    .update(workflow, "utf8").digest("hex");
  assert.equal(blob, "c4c8eee07c9e5a220a2debef356bb2f195742808");
  const registration = file("../../../scripts/maintenance/sss_ops1_cloud_performance_adapter.py");
  assert.ok(registration.includes('".github/workflows/net-it-auto2-reviewer.yml","' + blob + '"'));
});

function jobsOf(source) {
  const jobText = source.split("\njobs:\n")[1];
  assert.ok(jobText);
  const headers = [...jobText.matchAll(/^  ([a-z][a-z0-9-]*):$/gm)];
  assert.deepEqual(headers.map(m => m[1]), ["review", "recovery-preview", "recovery-contract"]);
  return Object.fromEntries(headers.map((m, i) => [
    m[1], jobText.slice(m.index, headers[i + 1]?.index ?? jobText.length),
  ]));
}
const guard = block => block.match(/^    if: (.+)$/m)?.[1];

test("AUTO2 workflow reaches the database only from main and never publishes", () => {
  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /permissions:\n  contents: read/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /cancel-in-progress: false/);
  assert.doesNotMatch(workflow, /pull_request_target|workflow_call|repository_dispatch|^  push:/m);
  const triggers = workflow.split("\non:\n")[1].split("\npermissions:\n")[0];
  assert.deepEqual([...triggers.matchAll(/^  ([a-z_]+):/gm)].map(m => m[1]),
    ["pull_request", "workflow_dispatch", "schedule"]);
  const { review, "recovery-preview": preview, "recovery-contract": contract } = jobsOf(workflow);
  assert.equal(guard(review), "github.ref == 'refs/heads/main' && (github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.mode == 'standard'))");
  assert.equal(guard(preview), "github.repository == 'ctimaru/steel-sales-ai' && github.ref == 'refs/heads/main' && github.event_name == 'workflow_dispatch' && inputs.mode == 'recovery-preview' && github.actor == 'ctimaru' && github.triggering_actor == 'ctimaru'");
  for (const job of [review, preview, contract]) {
    assert.match(job, /persist-credentials: false/);
  }
  for (const job of [review, preview]) {
    assert.doesNotMatch(job, /pull_request/);
    assert.match(job, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
  }
  const commands = [...workflow.matchAll(/python -m (\S+)/g)].map(m => m[1]);
  assert.deepEqual([...new Set(commands)], ["pip", "app.net_it_auto2_reviewer", "scripts.net_it_cloud_recovery"]);
  assert.deepEqual([...preview.matchAll(/python -m scripts\.net_it_cloud_recovery (\S+)/g)].map(m => m[1]), ["read", "review"]);
  const reviewStep = preview.slice(preview.indexOf("- name: Run existing deep reviewer without database credentials"), preview.indexOf("- name: Remove private manifest"));
  assert.match(reviewStep, /python -m scripts\.net_it_cloud_recovery review/);
  assert.doesNotMatch(reviewStep, /secrets\.|SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY/);
  assert.doesNotMatch(workflow, /_release|set_policy|DB_URL|DB_PASSWORD|ACCESS_TOKEN/i);
});

test("AUTO2 pull request only rehearses the contract in a synthetic database, never using remote credentials", () => {
  const contract = jobsOf(workflow)["recovery-contract"];
  assert.equal(guard(contract), "github.event_name == 'pull_request'");
  assert.match(contract, /image: postgres:16/);
  assert.match(contract, /POSTGRES_PASSWORD: synthetic-ci-only/);
  assert.match(contract, /PG_CONTAINER: \$\{\{ job\.services\.postgres\.id \}\}/);
  assert.match(contract, /docker exec -i "\$PG_CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1/);
  assert.match(contract, /net_it_cloud_recovery_fixture\.sql/);
  assert.match(contract, /crawler_recovery1_d2c_cloud_reader_candidate\.sql/);
  assert.match(contract, /net_it_cloud_recovery_acceptance\.sql/);
  assert.match(contract, /net_it_cloud_recovery_performance_before\.sql/);
  assert.match(contract, /net_it_cloud_recovery_performance_after\.sql/);
  assert.match(contract, /crawler_recovery1_d2c_cloud_reader_performance_candidate\.sql/);
  assert.match(contract, /supabase migration new crawler_recovery1_cloud_reader_performance/);
  const performance = file("../../../supabase/migrations/20261215135255_crawler_recovery1_cloud_reader_performance.sql");
  assert.equal(performance, file("../../../supabase/audits/crawler_recovery1_d2c_cloud_reader_performance_candidate.sql"));
  const performanceBlob = createHash("sha1").update("blob " + Buffer.byteLength(performance, "utf8") + "\0").update(performance, "utf8").digest("hex");
  assert.equal(performanceBlob, "a904d9facb001bd8e5884a01bcb9174acf1dabea");
  assert.match(contract, /supabase migration new crawler_recovery1_cloud_reader/);
  assert.doesNotMatch(contract, /secrets\.|SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|workflow_dispatch|python -m|--linked|--db-url|supabase (?:db push|link|migration repair)/i);
});
