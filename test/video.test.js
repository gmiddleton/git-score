import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeRepo } from "./helpers.js";
import { loadPlaywright, openPlayer } from "../src/video.js";

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "git-score.js");
const has = cmd => { try { execFileSync(cmd, ["-version"], { stdio: "ignore" }); return true; } catch { return false; } };
const playwright = await loadPlaywright().catch(() => null);
const missing = !playwright ? "Playwright is not installed" : !has("ffmpeg") ? "ffmpeg is not installed" : false;
// CI sets REQUIRE_VIDEO, so a missing tool there fails the run instead of quietly skipping the video test
if (missing && process.env.REQUIRE_VIDEO) throw new Error(`REQUIRE_VIDEO is set but ${missing}`);
const skip = missing;

test("--video writes an MP4 with picture and sound, as long as the film", { skip, timeout: 300000 }, () => {
  const r = makeRepo("acme-shop");
  for (let d = 1; d <= 14; d++) for (let k = 0; k < (d % 4) + 1; k++)
    r.commit(`2026-03-${String(d).padStart(2, "0")}`, k % 2 ? "feat(cart): step" : "fix(checkout): step", [k % 2 ? "src/cart/a.ts" : "src/checkout/b.ts"]);
  // --video on its own writes only the video
  const dir = path.join(r.dir, ".."), out = path.join(dir, "film.mp4");
  const midi = path.join(path.dirname(BIN), "..", "examples", "acme-theme.mid");
  execFileSync("node", [BIN, r.dir, "--video", out, "--fps", "4", "--midi", midi], { encoding: "utf8", cwd: dir });
  assert.equal(existsSync(path.join(dir, "score.html")), false, "no HTML unless -o asks for it");
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", out], { encoding: "utf8" }));
  const kinds = probe.streams.map(s => s.codec_type).sort();
  assert.deepEqual(kinds, ["audio", "video"]);
  const video = probe.streams.find(s => s.codec_type === "video");
  assert.equal(video.width, 1920); assert.equal(video.height, 1080);
  assert.ok(+probe.format.duration > 20, `the film is ${probe.format.duration}s`);
});

test("the page's Export button saves a video with picture and sound", { skip, timeout: 120000 }, async () => {
  const r = makeRepo("acme-shop");
  for (let d = 1; d <= 6; d++) r.commit(`2026-03-0${d}`, "feat(cart): step " + d, ["src/cart/a.ts"]);
  const dir = path.join(r.dir, ".."), html = path.join(dir, "page.html");
  execFileSync("node", [BIN, r.dir, "-o", html, "--length", "6", "--compact"], { encoding: "utf8", cwd: dir });
  const exe = process.env.GIT_SCORE_CHROMIUM;
  const browser = await playwright.chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ["--autoplay-policy=no-user-gesture-required"] });
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } }), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.setContent(readFileSync(html, "utf8"));
    const label = await page.textContent("#exportBtn");
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.click("#exportBtn")]);
    const file = path.join(dir, download.suggestedFilename());
    await download.saveAs(file);
    assert.deepEqual(errors, []);
    assert.match(download.suggestedFilename(), label.includes("MP4") ? /\.mp4$/ : /\.webm$/);
    const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height", "-of", "json", file], { encoding: "utf8" }));
    assert.deepEqual(probe.streams.map(s => s.codec_type).sort(), ["audio", "video"]);
    const video = probe.streams.find(s => s.codec_type === "video");
    assert.equal(video.width, 1920); assert.equal(video.height, 1080);
    assert.match(await page.textContent("#exportStatus"), /^Saved /);
  } finally { await browser.close(); }
});

test("the page's MIDI button plays the song in time with the film", { skip, timeout: 120000 }, async () => {
  const r = makeRepo("acme-shop");
  for (let d = 1; d <= 9; d++) r.commit(`2026-03-0${d}`, "feat(cart): step " + d, ["src/cart/a.ts"]);
  const dir = path.join(r.dir, ".."), html = path.join(dir, "page.html"), midi = path.join(path.dirname(BIN), "..", "examples", "acme-theme.mid");
  execFileSync("node", [BIN, r.dir, "-o", html], { encoding: "utf8", cwd: dir });
  const exe = process.env.GIT_SCORE_CHROMIUM;
  const browser = await playwright.chromium.launch(exe ? { executablePath: exe } : {});
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } }), errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.setContent(readFileSync(html, "utf8"));
    const loud = () => page.evaluate(async () => {   // how much sound the film's first eight seconds make
      const pcm = atob(await window.__gitScore.renderAudio(0, 20, 22050)); let sum = 0;
      for (let i = 0; i < 22050 * 8 * 4; i += 4) { const v = (pcm.charCodeAt(i) | pcm.charCodeAt(i + 1) << 8) << 16 >> 16; sum += v * v; } return Math.sqrt(sum / (22050 * 8));
    });
    const before = await loud();
    await page.setInputFiles("#midiFile", midi);
    await page.waitForFunction(() => document.getElementById("trackName").textContent !== "");   // the file is read in the background
    assert.match(await page.textContent("#trackName"), /acme-theme\.mid · 116 bpm · in time with the film/);
    assert.ok(Math.abs(await page.evaluate(() => TICK) - 15 / 116) < 1e-9, "a tick is a sixteenth of the song's beat");
    const after = await loud();
    assert.ok(after > 0 && Math.abs(after - before) > before * 0.05, `the song changes the sound (${before.toFixed(0)} -> ${after.toFixed(0)})`);
    await page.check("#fitTrack");
    assert.match(await page.textContent("#trackName"), /the film now runs 0:1[67]/);
    await page.click("#trackClear");
    assert.ok(Math.abs(await page.evaluate(() => TICK) - 60 / 112 / 4) < 1e-9, "removing the song brings back the normal pace");
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test("the video renderer draws a spark for each commit", { skip, timeout: 120000 }, async () => {
  const r = makeRepo("acme-shop");
  for (let d = 1; d <= 9; d++) for (let k = 0; k < 4; k++) r.commit(`2026-03-0${d}`, "feat(cart): step " + d, ["src/cart/a.ts"]);
  const dir = path.join(r.dir, ".."), html = path.join(dir, "page.html");
  execFileSync("node", [BIN, r.dir, "-o", html], { encoding: "utf8", cwd: dir });
  const { browser, page } = await openPlayer(readFileSync(html, "utf8"), { chromium: process.env.GIT_SCORE_CHROMIUM, width: 1280, height: 720, scale: 1, band: "orig" });
  try {
    await page.evaluate(() => window.__gitScore.renderAudio(0, 14, 8000));   // as a real render does, sound first
    await page.evaluate(() => window.__gitScore.setup(1280, 720));
    const day3 = await page.evaluate(() => dayStart[2] * TICK);
    let most = 0;
    for (let f = 0; f <= Math.ceil((day3 + 1.5) * 30); f++) most = Math.max(most, await page.evaluate(sec => { window.__gitScore.renderFrame(sec, false);
      return sparks.filter(s => sec * 1000 >= s.t0 && sec * 1000 < s.t0 + s.dur).length; }, f / 30));
    assert.ok(most >= 3, `sparks in flight at once: ${most}`);
  } finally { await browser.close(); }
});
