import { test } from "node:test";
import assert from "node:assert/strict";
import { readCommits, readMerges, readTags } from "../src/ingest.js";
import { makeRepo } from "./helpers.js";

test("a cherry-picked copy on another branch is counted once", () => {
  const r = makeRepo();
  r.commit("2026-02-01", "base");
  r.git(["checkout", "-q", "-b", "feature"]);
  r.commit("2026-02-02", "the fix", ["fix.txt"]);
  const sha = r.git(["rev-parse", "HEAD"]).trim();
  r.git(["checkout", "-q", "main"]);
  r.git(["cherry-pick", sha], { GIT_COMMITTER_DATE: "2026-02-05T12:00:00+00:00" });
  const commits = readCommits(r.dir, "app");
  assert.equal(commits.length, 2);
  assert.deepEqual(commits.find(c => c.subject === "the fix").files, ["fix.txt"]);
});

test("pull requests come from merge commits and squash merges, each on its first day", () => {
  const r = makeRepo();
  r.commit("2026-03-01", "base");
  r.git(["checkout", "-q", "-b", "topic"]);
  r.commit("2026-03-02", "work");
  r.git(["checkout", "-q", "main"]);
  r.git(["merge", "-q", "--no-ff", "topic", "-m", "Merge pull request #3 from acme/topic"], { GIT_AUTHOR_DATE: "2026-03-03T12:00:00+00:00", GIT_COMMITTER_DATE: "2026-03-03T12:00:00+00:00" });
  r.commit("2026-03-04", "Add the thing (#4)");
  assert.deepEqual(readMerges(r.dir, "app").map(m => [m.number, m.date]).sort(), [[3, "2026-03-03"], [4, "2026-03-04"]]);
});

test("tags are read with their dates", () => {
  const r = makeRepo();
  r.commit("2026-04-01", "release");
  r.git(["tag", "v1.0.0"], { GIT_COMMITTER_DATE: "2026-04-01T12:00:00+00:00" });
  assert.deepEqual(readTags(r.dir, "app").map(t => t.tag), ["v1.0.0"]);
});
