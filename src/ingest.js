// Reads a repository's history with git itself: no network, no GitHub API.
import { execFileSync } from "node:child_process";
import path from "node:path";

const git = (repo, args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", maxBuffer: 1 << 30 });

// Every non-merge commit on every branch, counted once. A cherry-pick copies a commit
// under a new hash but keeps its author, author date and message, so those three
// identify the change.
export function readCommits(repo, name = path.basename(path.resolve(repo))) {
  const raw = git(repo, ["log", "--all", "--no-merges", "--name-only", "--format=@@%aI%x09%an%x09%ae%x09%s"]);
  const seen = new Set(), out = [];
  for (const block of raw.split("@@").slice(1)) {
    const lines = block.split("\n").filter(Boolean);
    if (seen.has(lines[0])) continue;
    seen.add(lines[0]);
    const [date, author, email, subject = ""] = lines[0].split("\t");
    out.push({ repo: name, date: date.slice(0, 10), author, email, subject, files: lines.slice(1) });
  }
  return out;
}

// Pull requests, the first day each number was merged: a merge commit GitHub wrote
// ("Merge pull request #12 from ...") or a squash merge ("Subject (#12)").
export function readMerges(repo, name = path.basename(path.resolve(repo))) {
  const first = new Map();
  for (const line of git(repo, ["log", "--all", "--format=%aI%x09%P%x09%s"]).split("\n").filter(Boolean)) {
    const [date, parents, subject = ""] = line.split("\t");
    const m = parents.split(" ").length > 1 ? subject.match(/^Merge pull request #(\d+)/) : subject.match(/\(#(\d+)\)$/);
    if (!m) continue;
    const d = date.slice(0, 10), n = +m[1];
    if (!first.has(n) || d < first.get(n)) first.set(n, d);
  }
  return [...first].map(([number, date]) => ({ repo: name, number, date }));
}

export function readTags(repo, name = path.basename(path.resolve(repo))) {
  const raw = git(repo, ["for-each-ref", "refs/tags", "--format=%(refname:short)%09%(creatordate:iso-strict)"]);
  return raw.split("\n").filter(Boolean).map(l => { const [tag, date] = l.split("\t"); return { repo: name, tag, date: date.slice(0, 10) }; });
}

export function isShallow(repo) {
  return git(repo, ["rev-parse", "--is-shallow-repository"]).trim() === "true";
}
