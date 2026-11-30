import { test } from "node:test";
import assert from "node:assert/strict";
import { compileRules, matchRule, pathWords, autoTopic, classify, assignDrums } from "../src/classify.js";

const c = (subject, files = [], extra = {}) => ({ repo: "app", date: "2026-01-10", author: "Ada", subject, files, ...extra });

test("a rule matches on the message, the files, or the names a terse commit touched", () => {
  const rules = compileRules([
    { id: "mfa", match: "two-factor|\\bmfa\\b" },
    { id: "db", paths: "^db/migrations/" },
    { id: "crm", match: "\\bcrm\\b" }
  ]);
  assert.equal(matchRule(rules, c("Add two-factor sign-in")), "mfa");
  assert.equal(matchRule(rules, c("Tidy", ["db/migrations/001.sql"])), "db");
  assert.equal(matchRule(rules, c("Changes", ["src/pages/CrmDashboard.tsx"])), "crm");
  assert.equal(matchRule(rules, c("Changes", ["src/pages/Home.tsx"])), null);
});

test("a rule can be limited to one repository and a window of dates", () => {
  const rules = compileRules([{ id: "old-ai", match: "model", until: "2026-05-01" }, { id: "new-ai", match: "model", from: "2026-05-01", repo: "app" }]);
  assert.equal(matchRule(rules, c("Switch model", [], { date: "2026-04-30" })), "old-ai");
  assert.equal(matchRule(rules, c("Switch model", [], { date: "2026-05-01" })), "new-ai");
  assert.equal(matchRule(rules, c("Switch model", [], { date: "2026-05-01", repo: "infra" })), null);
});

test("pathWords splits page and component names into words", () => {
  assert.match(pathWords(["src/pages/CrmDashboard.tsx"]), /crm dashboard/);
  assert.match(pathWords(["server/functions/order-history/index.ts"]), /order history/);
});

test("without a rule, the scope comes first, then the top-level folder", () => {
  assert.deepEqual(autoTopic(c("feat(Billing): add invoices", ["src/x.ts"])), { key: "billing", label: "billing" });
  assert.deepEqual(autoTopic(c("Fix the thing", ["docs/a.md", "docs/b.md", "src/x.ts"])), { key: "docs", label: "docs" });
  assert.equal(autoTopic(c("Fix the thing", ["README.md"])), null);
});

test("frequent automatic topics get a node; rare ones go to their repository", () => {
  const commits = [];
  for (let i = 0; i < 12; i++) commits.push(c("feat(auth): step " + i, ["src/a.ts"]));
  commits.push(c("feat(once): only once", ["src/b.ts"]));
  commits.push(c("feat(mine): matched", ["src/c.ts"]));
  const nodes = classify(commits, { nodes: [{ id: "mine", match: "matched" }] });
  assert.deepEqual(nodes.map(n => n.id), ["auto:app:auth"]);
  assert.equal(commits[0].topic, "auto:app:auth");
  assert.equal(commits[12].topic, "repo:app");
  assert.equal(commits[13].topic, "mine");
});

test("the busiest folder plays the hi-hat, and the config can pin a drum", () => {
  const commits = [...Array(5)].map(() => c("x", ["src/a.ts"])).concat([c("y", ["db/1.sql"]), c("z", ["infra/main.tf"], { repo: "infra" })]);
  const legend = assignDrums(commits, { drums: [{ voice: "tom", repo: "infra", label: "infrastructure" }] });
  assert.equal(commits[0].voice, "hat");
  assert.equal(commits[5].voice, "snare");
  assert.equal(commits[6].voice, "tom");
  assert.equal(legend.tom, "infrastructure");
});

test("the message beats the files' names, and the names beat a broad folder rule", () => {
  const rules = compileRules([{ id: "crm", match: "\\bcrm\\b" }, { id: "billing", match: "invoice" }, { id: "screens", paths: "^src/" }]);
  assert.equal(matchRule(rules, c("Changes", ["src/pages/CrmDashboard.tsx"])), "crm");
  assert.equal(matchRule(rules, c("Fix invoice totals", ["src/pages/CrmDashboard.tsx"])), "billing");
  assert.equal(matchRule(rules, c("Changes", ["src/pages/Home.tsx"])), "screens");
});
