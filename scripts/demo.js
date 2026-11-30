#!/usr/bin/env node
// Builds the README's demo: an invented history for Acme, a made-up online shop with two
// repositories, scored with examples/acme.score.yaml and rendered to docs/demo.mp4
// (with sound) and docs/demo.gif (a silent preview GitHub plays inline).
// Every commit, author and event here is made up.
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import YAML from "yaml";
import { buildScore } from "../src/build-data.js";
import { renderHtml } from "../src/render-html.js";
import { renderVideo } from "../src/video.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const LENGTH = 27;   // seconds of film; the finished map then holds for three more

// a fixed seed, so the demo comes out the same every time
let seed = 20260302;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];

function repo(dir) {
  mkdirSync(dir, { recursive: true });
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", HOME: dir };
  const git = (args, extra = {}) => execFileSync("git", ["-C", dir, ...args], { env: { ...env, ...extra }, encoding: "utf8" });
  git(["init", "-q", "-b", "main"]); git(["config", "commit.gpgsign", "false"]);
  let n = 0;
  return {
    git,
    commit(date, subject, file, author) {
      const f = path.join(dir, file); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, `${n++}\n`);
      const when = `${date}T${String(9 + Math.floor(rnd() * 9)).padStart(2, "0")}:${String(Math.floor(rnd() * 60)).padStart(2, "0")}:00+00:00`;
      git(["add", "-A"]);
      git(["-c", `user.name=${author.name}`, "-c", `user.email=${author.email}`, "commit", "-q", "-m", subject], { GIT_AUTHOR_DATE: when, GIT_COMMITTER_DATE: when });
    }
  };
}

const PEOPLE = [{ name: "Ada Acme", email: "ada@acme.example" }, { name: "Lin Acme", email: "lin@acme.example" }];
const CONTRACTOR = { name: "Sam Contractor", email: "contractor@acme.example" };
const BOT = { name: "dependabot[bot]", email: "bot@acme.example" };
const day = n => new Date(Date.UTC(2026, 2, 2 + n)).toISOString().slice(0, 10);   // day 0 is 2 March 2026

export function buildHistory(base) {
  const shop = repo(path.join(base, "acme-shop")), infra = repo(path.join(base, "acme-infra"));
  let pr = 1;
  for (let d = 0; d < 35; d++) {
    const weekday = new Date(Date.UTC(2026, 2, 2 + d)).getUTCDay(), weekend = weekday === 0 || weekday === 6;
    const busy = d >= 10 && d <= 14 || d >= 24 && d <= 28;
    const count = weekend ? Math.floor(rnd() * 2) : Math.round(2 + rnd() * 4 + (busy ? 5 : 0) + d / 8);
    for (let k = 0; k < count; k++) {
      const who = d >= 14 && d <= 20 && rnd() < 0.5 ? CONTRACTOR : pick(PEOPLE);
      const tag = d > 4 && rnd() < 0.35 ? ` (#${pr++})` : "";
      const r = rnd();
      if (d < 12 && r < 0.3) shop.commit(day(d), pick(["feat(cart): add to basket", "fix(cart): basket total", "feat(cart): save the basket"]) + tag, `src/cart/c${k}.ts`, who);
      else if (r < 0.45) shop.commit(day(d), pick(["feat(search): filter by price", "fix(search): typo matching", "feat(search): sort results"]) + tag, `src/search/s${k}.ts`, who);
      else if (r < 0.62) shop.commit(day(d), pick(["Fix payment refund rounding", "Add payment receipt email", "feat(checkout): address form"]) + tag, d < 12 ? "src/pay/old.ts" : "src/pay/new.ts", who);
      else if (r < 0.72) shop.commit(day(d), pick(["Add orders table", "Index products by category"]) + tag, `db/m${d}_${k}.sql`, who);
      else if (r < 0.8) shop.commit(day(d), pick(["docs: how to run the shop", "docs: returns policy"]), `docs/d${k}.md`, who);
      else if (r < 0.86) shop.commit(day(d), "ci: run tests on every change", `.github/workflows/t${k}.yml`, who);
      else shop.commit(day(d), pick(["feat(cart): quantity picker", "feat(catalogue): product photos", "fix(catalogue): out of stock badge"]) + tag, `src/cart/x${k}.ts`, who);
    }
    if (d >= 5 && !weekend) {
      const m = d >= 24 && d <= 27 ? 4 : 1 + Math.floor(rnd() * 2);
      for (let k = 0; k < m; k++) {
        if (d < 25) infra.commit(day(d), pick(["Patch server config", "Rotate server certificates", "Restart the web server nightly"]), `servers/web${k}.conf`, pick(PEOPLE));
        else infra.commit(day(d), pick(["Deploy to the cloud cluster", "Scale the cloud cluster", "Cloud: load balancer"]), `cloud/main${k}.tf`, pick(PEOPLE));
      }
    }
    if (d % 7 === 1 && d > 7) shop.commit(day(d), "Bump acme-ui from 2.1.0 to 2.2.0", "package.json", BOT);
  }
  shop.git(["tag", "v1.0.0"], { GIT_COMMITTER_DATE: `${day(33)}T12:00:00+00:00` });
  return [
    { path: path.join(base, "acme-shop"), name: "acme-shop", short: "shop", color: "#ff8a5c" },
    { path: path.join(base, "acme-infra"), name: "acme-infra", short: "infra", color: "#3fc4cc" }
  ];
}

async function main() {
  const base = mkdtempSync(path.join(tmpdir(), "git-score-demo-"));
  try {
    const repos = buildHistory(base);
    const config = YAML.parse(readFileSync(path.join(ROOT, "examples/acme.score.yaml"), "utf8"));
    const score = buildScore(repos, config, { length: LENGTH, compact: true });
    console.log(`Invented ${score.totals.commits} commits and ${score.totals.prs} pull requests over ${score.meta.days} days.`);
    const html = renderHtml(score), docs = path.join(ROOT, "docs"), mp4 = path.join(docs, "demo.mp4"), gif = path.join(docs, "demo.gif");
    mkdirSync(docs, { recursive: true });
    writeFileSync(path.join(base, "demo.html"), html);
    await renderVideo(html, mp4, { fps: 30, log: m => console.log(m) });
    // a silent, smaller preview that GitHub plays inline in the README
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", mp4, "-vf", "fps=12,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", gif]);
    console.log(`Wrote ${path.relative(ROOT, mp4)} and ${path.relative(ROOT, gif)}.`);
  } finally { rmSync(base, { recursive: true, force: true }); }
}

// run only as a script, not when a test imports buildHistory
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exit(1); });
