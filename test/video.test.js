import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { makeRepo } from "./helpers.js";
import { loadPlaywright } from "../src/video.js";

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
  const out = path.join(r.dir, "..", "film.mp4"), html = path.join(r.dir, "..", "film.html");
  execFileSync("node", [BIN, r.dir, "-o", html, "--video", out, "--fps", "4"], { encoding: "utf8" });
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", out], { encoding: "utf8" }));
  const kinds = probe.streams.map(s => s.codec_type).sort();
  assert.deepEqual(kinds, ["audio", "video"]);
  const video = probe.streams.find(s => s.codec_type === "video");
  assert.equal(video.width, 1920); assert.equal(video.height, 1080);
  assert.ok(+probe.format.duration > 20, `the film is ${probe.format.duration}s`);
});
