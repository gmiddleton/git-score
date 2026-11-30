import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { buildHistory } from "../scripts/demo.js";
import { buildScore } from "../src/build-data.js";

test("the demo's invented history and the example config tell the same story", () => {
  const base = mkdtempSync(path.join(tmpdir(), "git-score-demo-test-"));
  try {
    const config = YAML.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "examples", "acme.score.yaml"), "utf8"));
    const s = buildScore(buildHistory(base), config, { length: 27, compact: true });
    assert.deepEqual(s.chapters.map(c => c.title), ["A new way to pay", "Into the cloud"]);
    const total = id => s.topics[id]?.reduce((a, b) => a + b, 0) || 0;
    for (const id of ["oldpay", "newpay", "servers", "cloud", "cart", "search"]) assert.ok(total(id) > 0, `${id} has commits`);
    assert.ok(s.repos[0].parts.Contractor, "the contractor's commits are drawn in their own colour");
    assert.equal(s.meta.length, 27); assert.equal(s.meta.compact, true);
  } finally { rmSync(base, { recursive: true, force: true }); }
});
