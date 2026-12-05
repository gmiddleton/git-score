#!/usr/bin/env node
// git-score: turn git history into an animated film with music. Works offline.
import { parseArgs } from "node:util";
import { readFileSync, writeFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import YAML from "yaml";
import { buildScore } from "../src/build-data.js";
import { renderHtml } from "../src/render-html.js";
import { isShallow } from "../src/ingest.js";
import { parseMidi } from "../src/midi.js";

const HELP = `git-score: turn git history into an animated film with music.

Usage: git-score [repo ...] [options]

  repo                 one or more git repositories (default: the config's repos, else .)
  -c, --config FILE    a score.yaml with the story: topics, events, chapters, eras
  -o, --out FILE       the HTML to write (default: score.html, unless --video is given alone)
      --video FILE     render an MP4 (needs Playwright with Chromium, and ffmpeg);
                       on its own it writes only the video, add -o for the HTML too
      --band NAME      the video's band: original (default) or rock
      --fps N          video frames per second (default 30)
      --from DATE      leave out commits before YYYY-MM-DD
      --until DATE     leave out commits after YYYY-MM-DD
      --title TEXT     the film's title
      --length SECONDS fit the whole film to this many seconds
      --midi FILE      a MIDI song for the band to play, in time with the film
      --midi-fit       stretch or squeeze the film to the song's length instead of looping it
      --midi-drums     keep the song's own drums (by default the commits are the drums)
      --compact        shorter opening, chapter cards and finale (for short histories)
      --json FILE      also write the score's data as JSON
      --chromium PATH  a Chromium to use for --video
  -h, --help           this help

Everything runs on your machine: git is read locally and nothing is uploaded.`;

function fail(msg) { process.stderr.write(`git-score: ${msg}\n`); process.exit(1); }

export function loadConfig(file) {
  if (!file) return { config: {}, base: process.cwd() };
  const text = readFileSync(file, "utf8");
  const config = /\.json$/i.test(file) ? JSON.parse(text) : YAML.parse(text) || {};
  return { config, base: path.dirname(path.resolve(file)) };
}

// repos named on the command line win; otherwise the config's, relative to the config file
export function resolveRepos(args, config, base) {
  if (args.length) return args.map(p => ({ path: path.resolve(p) }));
  if (config.repos?.length) return config.repos.map(r => (typeof r === "string" ? { path: path.resolve(base, r) } : { ...r, path: path.resolve(base, r.path) }));
  return [{ path: process.cwd() }];
}

async function main() {
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: {
      config: { type: "string", short: "c" }, out: { type: "string", short: "o" }, video: { type: "string" }, band: { type: "string", default: "original" },
      fps: { type: "string", default: "30" }, from: { type: "string" }, until: { type: "string" }, title: { type: "string" }, length: { type: "string" }, compact: { type: "boolean" }, midi: { type: "string" }, "midi-fit": { type: "boolean" }, "midi-drums": { type: "boolean" }, json: { type: "string" }, chromium: { type: "string" },
      help: { type: "boolean", short: "h" } } });
  } catch (e) { fail(e.message + "\n\n" + HELP); }
  const { values: o, positionals } = parsed;
  if (o.help) { process.stdout.write(HELP + "\n"); return; }
  for (const d of [o.from, o.until]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) fail(`dates are YYYY-MM-DD, not "${d}"`);
  if (o.length && !(+o.length >= 5)) fail(`--length is a number of seconds, 5 or more, not "${o.length}"`);
  if (o.midi && o.length) fail("--length and --midi both set the pace: the song sets it, or add --midi-fit to fit the film to the song");
  let song = null;
  if (o.midi) {
    try { song = parseMidi(readFileSync(o.midi)); } catch (e) { fail(`${o.midi}: ${e.message}`); }
    if (!song.notes.length) fail(`${o.midi} has no notes`);
    song.name ||= path.basename(o.midi);
  }
  if (!["original", "rock"].includes(o.band)) fail(`--band is original or rock, not "${o.band}"`);

  const { config, base } = loadConfig(o.config);
  if (o.title) config.title = o.title;
  const repos = resolveRepos(positionals, config, base);
  for (const r of repos) {
    try { if (isShallow(r.path)) process.stderr.write(`git-score: ${r.path} is a shallow clone, so its early history is missing (git fetch --unshallow fixes that)\n`); }
    catch { fail(`${r.path} is not a git repository`); }
  }
  const score = buildScore(repos, config, { from: o.from, until: o.until, length: o.length, compact: o.compact });
  if (song) Object.assign(score, { song }), Object.assign(score.meta, { songFit: !!o["midi-fit"], songDrums: !!o["midi-drums"] });
  const html = renderHtml(score), htmlOut = o.out ?? (o.video ? null : "score.html");
  if (htmlOut) writeFileSync(htmlOut, html);
  process.stdout.write(`${htmlOut ? "Wrote " + htmlOut : "Scored"}: ${score.totals.commits.toLocaleString("en-GB")} commits, ${score.totals.prs.toLocaleString("en-GB")} pull requests, ${score.chapters.length} chapters, ${score.events.length} events over ${score.meta.days} days.\n`);
  if (o.json) writeFileSync(o.json, JSON.stringify(score, null, 1));
  if (o.video) {
    const { renderVideo } = await import("../src/video.js");
    await renderVideo(html, o.video, { band: o.band === "rock" ? "rock" : "orig", fps: +o.fps || 30, chromium: o.chromium, log: m => process.stdout.write(m + "\n") });
    process.stdout.write(`Wrote ${o.video}.\n`);
  }
}

// run only when called as a command (npm's bin link included), not when a test imports it.
// Windows paths compare without case: the drive letter can come back as c: or C:.
const samePath = (a, b) => process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
const invoked = (() => { try { return samePath(realpathSync(process.argv[1]), fileURLToPath(import.meta.url)); } catch { return false; } })();
if (invoked) {
  main().catch(e => fail(e.message));
}
