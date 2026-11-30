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

test("the example config works against a matching made-up history", () => {
  const shop = makeRepo("acme-shop"), infra = makeRepo("acme-infra");
  const day = n => new Date(Date.UTC(2026, 0, n)).toISOString().slice(0, 10);
  for (let d = 1; d <= 120; d += 2) {
    shop.commit(day(d), d % 3 ? "Add to cart button" : "Fix payment refund", [d % 3 ? "src/cart/a.ts" : "src/pay/b.ts"]);
    if (d % 6 === 1) infra.commit(day(d), d < 105 ? "Patch server" : "Scale cloud cluster", [d < 105 ? "servers/web.conf" : "cloud/main.tf"]);
  }
  const ex = path.join(path.dirname(BIN), "..", "examples", "acme.score.yaml"), out = path.join(shop.dir, "..", "ex.html");
  execFileSync("node", [BIN, shop.dir, infra.dir, "-c", ex, "-o", out], { encoding: "utf8" });
  const data = JSON.parse(readFileSync(out, "utf8").match(/const D = (.*);\n/)[1]);
  assert.deepEqual(data.chapters.map(c => c.title), ["A new way to pay", "Into the cloud"]);
  const sum = id => (data.topics[id] || []).reduce((a, b) => a + b, 0);
  assert.ok(sum("oldpay") > 0 && sum("newpay") > 0, "payments split at the switch");
  assert.ok(sum("servers") > 0 && sum("cloud") > 0, "hosting split at the move");
  assert.equal(data.nodes.find(n => n.id === "oldpay").died, data.chapters[0].i);
  assert.equal(data.drumLegend.tom, "infrastructure");
});

test("--midi bakes a song into the page; --length with it is refused", () => {
  const r = sample(), dir = path.join(r.dir, ".."), out = path.join(dir, "m.html");
  const midi = path.join(path.dirname(BIN), "..", "examples", "acme-theme.mid");
  execFileSync("node", [BIN, r.dir, "-o", out, "--midi", midi, "--midi-drums"], { encoding: "utf8" });
  const page = readFileSync(out, "utf8"), data = JSON.parse(page.match(/const D = (.*);\n/)[1]);
  assert.equal(data.song.name, "Acme theme"); assert.equal(data.song.bpm, 116);
  assert.equal(data.song.notes.length, 256);
  assert.equal(data.meta.songDrums, true); assert.equal(data.meta.songFit, false);
  assert.match(page, /function parseMidi\(input\)/, "the page carries the MIDI reader");
  const both = spawnSync("node", [BIN, r.dir, "-o", out, "--midi", midi, "--length", "30"], { encoding: "utf8" });
  assert.equal(both.status, 1); assert.match(both.stderr, /--midi-fit/);
  const notMidi = spawnSync("node", [BIN, r.dir, "-o", out, "--midi", BIN], { encoding: "utf8" });
  assert.equal(notMidi.status, 1); assert.match(notMidi.stderr, /Not a MIDI file/);
});
