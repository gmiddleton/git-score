import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeRepo } from "./helpers.js";

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "git-score.js");

function sample() {
  const r = makeRepo("acme-app");
  r.commit("2026-01-01", "Initial commit", ["README.md"]);
  for (let d = 2; d <= 20; d++) r.commit(`2026-01-${String(d).padStart(2, "0")}`, d % 2 ? "feat(auth): sign-in step" : "fix(billing): invoices", [d % 2 ? "src/auth/a.ts" : "src/billing/b.ts"]);
  return r;
}

test("writes one HTML file that needs nothing from the network", () => {
  const r = sample(), out = path.join(r.dir, "..", "score.html");
  const res = execFileSync("node", [BIN, r.dir, "-o", out, "--title", "Acme <Score>"], { encoding: "utf8" });
  assert.match(res, /20 commits/);
  const html = readFileSync(out, "utf8");
  assert.doesNotMatch(html, /<(script|link)[^>]+(src|href)=["']https?:/i);
  assert.match(html, /<title>Acme &lt;Score&gt;<\/title>/);
  const script = html.slice(html.indexOf("<script>") + 8, html.lastIndexOf("</script>"));
  assert.doesNotThrow(() => new Function(script));
  const data = JSON.parse(script.match(/const D = (.*);\n/)[1]);
  assert.equal(data.totals.commits, 20);
  assert.ok(data.nodes.some(n => n.id === "auto:acme-app:auth"));
});

test("reads repos and the story from a config file", () => {
  const r = sample(), cfg = path.join(r.dir, "..", "score.yaml"), out = path.join(r.dir, "..", "c.html");
  writeFileSync(cfg, `title: Acme\nrepos:\n  - path: acme-app\n    short: app\nchapters:\n  - date: 2026-01-10\n    title: Billing arrives\n    focus: [billing]\nnodes:\n  - id: billing\n    label: Billing\n    match: billing\n`);
  execFileSync("node", [BIN, "-c", cfg, "-o", out], { encoding: "utf8" });
  const data = JSON.parse(readFileSync(out, "utf8").match(/const D = (.*);\n/)[1]);
  assert.deepEqual(data.chapters.map(c => c.title), ["Billing arrives"]);
  assert.equal(data.topics.billing.reduce((a, b) => a + b, 0), 10);
});

test("refuses a bad date and a folder that is not a repository", () => {
  const bad = spawnSync("node", [BIN, ".", "--until", "yesterday"], { encoding: "utf8" });
  assert.equal(bad.status, 1); assert.match(bad.stderr, /YYYY-MM-DD/);
  const notRepo = spawnSync("node", [BIN, "/"], { encoding: "utf8" });
  assert.equal(notRepo.status, 1); assert.match(notRepo.stderr, /not a git repository/);
});
