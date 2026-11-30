import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreFromHistory, milestoneStep } from "../src/build-data.js";

const commit = (repo, date, subject, author = "Ada", files = ["src/a.ts"]) => ({ repo, date, author, email: "", subject, files });
const repos = [{ name: "app", short: "app", color: "#f00" }, { name: "infra", short: "infra", color: "#0f0" }];

function history() {
  const commits = [commit("app", "2026-01-01", "first"), commit("app", "2026-01-01", "second", "builder-bot"), commit("app", "2026-01-03", "third", "dependabot[bot]"),
    commit("infra", "2026-01-05", "infra begins"), commit("app", "2026-01-05", "busy"), commit("app", "2026-01-05", "busy too")];
  return { repos, commits, merges: [{ repo: "app", number: 7, date: "2026-01-03" }], tags: [{ repo: "app", tag: "v1.0.0", date: "2026-01-05" }] };
}

test("counts every commit on its day, split by who wrote it", () => {
  const s = scoreFromHistory(history(), { authors: [{ match: "builder", label: "Builder", color: "#e353d4" }] });
  assert.equal(s.meta.start, "2026-01-01"); assert.equal(s.meta.days, 5);
  const app = s.repos.find(r => r.key === "app");
  assert.deepEqual(app.parts.people, [1, 0, 0, 0, 2]);
  assert.deepEqual(app.parts.Builder, [1, 0, 0, 0, 0]);
  assert.deepEqual(app.parts.bots, [0, 0, 1, 0, 0]);
  assert.deepEqual(app.merges, [0, 0, 1, 0, 0]);
  assert.equal(s.totals.commits, 6); assert.equal(s.totals.prs, 1);
  const perDay = [0, 1, 2, 3, 4].map(i => Object.values(s.topics).reduce((a, t) => a + t[i], 0));
  assert.deepEqual(perDay, [2, 0, 1, 0, 3]);
});

test("finds events on its own and opens a chapter for each new repository and release", () => {
  const s = scoreFromHistory(history(), {});
  const titles = s.events.map(e => e.title);
  assert.ok(titles.includes("infra begins"));
  assert.ok(titles.includes("Release v1.0.0"));
  assert.ok(titles.includes("Busiest day"));
  assert.ok(titles.includes("First pull request merged"));
  assert.deepEqual(s.chapters.map(c => c.title), ["infra begins"]);
});

test("the config's chapters, events and eras land on their days", () => {
  const s = scoreFromHistory(history(), {
    autoEvents: false,
    chapters: [{ date: "2026-01-03", title: "The middle", focus: ["repo:app"] }],
    events: [{ date: "2026-01-02", kind: "security", title: "Locked down" }],
    eras: [{ label: "Hosted on", bands: [{ from: "2026-01-01", to: "2026-01-04", text: "Old host", color: "#fff" }, { from: "2026-01-04", text: "New host", color: "#00f" }] }]
  });
  assert.deepEqual(s.chapters.map(c => [c.i, c.title]), [[2, "The middle"]]);
  assert.deepEqual(s.events.map(e => [e.i, e.kind]), [[1, "security"]]);
  assert.deepEqual(s.eras[0].bands.map(b => [b.a, b.b]), [[0, 3], [3, 5]]);
});

test("--until and --from trim the history", () => {
  const s = scoreFromHistory(history(), {}, { from: "2026-01-02", until: "2026-01-04" });
  assert.equal(s.totals.commits, 1); assert.equal(s.meta.days, 2);
});

test("milestones mark round numbers, between three and ten of them", () => {
  assert.equal(milestoneStep(300), 100);
  assert.equal(milestoneStep(5577), 1000);
  assert.equal(milestoneStep(40000), 5000);
});

test("an empty history is an error, not an empty film", () => {
  assert.throws(() => scoreFromHistory({ repos, commits: [] }, {}), /No commits/);
});
