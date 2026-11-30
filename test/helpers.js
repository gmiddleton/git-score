// Builds throwaway git repositories with commits on chosen days.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// every throwaway folder goes when the test file finishes (each file runs in its own process)
const roots = [];
process.on("exit", () => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

export function makeRepo(name = "repo") {
  const root = mkdtempSync(path.join(tmpdir(), "git-score-test-")); roots.push(root);
  const dir = path.join(root, name);
  mkdirSync(dir);
  const git = (args, env = {}) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", HOME: dir, ...env } });
  git(["init", "-q", "-b", "main"]);
  git(["config", "user.name", "Test"]); git(["config", "user.email", "test@acme.example"]); git(["config", "commit.gpgsign", "false"]);
  let n = 0;
  const commit = (date, subject, files = [`f${n}.txt`], author = "Ada") => {
    for (const f of files) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), `${n++}\n`); }
    git(["add", "-A"]);
    const when = `${date}T12:00:00+00:00`;
    git(["commit", "-q", "-m", subject, "--author", `${author} <${author.toLowerCase().replace(/\W/g, "")}@acme.example>`], { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when });
  };
  return { dir, git, commit };
}
