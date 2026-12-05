// Renders the film to MP4: frames drawn in headless Chromium on a virtual clock, the
// soundtrack rendered offline in chunks, and ffmpeg to join them. Needs Playwright
// (with a Chromium) and ffmpeg; nothing here touches the network.
import { spawn, execFileSync } from "node:child_process";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

// HOLD: seconds the finished map stays on screen after the finale
const SR = 44100, CHUNK = 30, TAIL = 12, HOLD = 3;

export function checkVideoTools() {
  try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); } catch { throw new Error("ffmpeg is not installed or not on PATH; it is needed for --video."); }
}

// A project install first; then a global one, which only require() finds (NODE_PATH).
export async function loadPlaywright() {
  try { return await import("playwright"); } catch {}
  try { return createRequire(import.meta.url)("playwright"); } catch {}
  throw new Error("Playwright is needed for --video: npm install playwright && npx playwright install chromium");
}

// The page in video mode: the flag goes in ahead of the player's script. (Playwright's
// addInitScript does not run for setContent, which is how this once went unnoticed.)
export const videoHtml = html => html.replace("<head>", "<head><script>window.__VIDEO__ = true;</script>");

// --chromium, or GIT_SCORE_CHROMIUM, points at a Chromium already installed. Otherwise Playwright's own
// Chromium, and failing that (an installed git-score has no `npx playwright install`) Google Chrome or
// Microsoft Edge, if the computer has one.
export async function launchChromium(playwright, exe = process.env.GIT_SCORE_CHROMIUM, options = {}) {
  if (exe) return playwright.chromium.launch({ ...options, executablePath: exe });
  try { return await playwright.chromium.launch(options); }
  catch (e) {
    if (!/Executable doesn't exist|playwright install/i.test(e.message)) throw e;
    for (const channel of ["chrome", "msedge"]) {
      try { return await playwright.chromium.launch({ ...options, channel }); } catch {}
    }
    throw new Error("--video needs a Chromium: install Google Chrome or Microsoft Edge, run `npx playwright install chromium`, or pass --chromium PATH");
  }
}

export async function openPlayer(html, { chromium: exe, width, height, scale, band }) {
  const playwright = await loadPlaywright();
  const browser = await launchChromium(playwright, exe || process.env.GIT_SCORE_CHROMIUM);
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.setContent(videoHtml(html));
  // without video mode the page runs its own animation loop alongside the renderer, and the two fight
  if (!(await page.evaluate(() => VIDEO))) throw new Error("The player did not start in video mode");
  await page.evaluate(b => window.__gitScore.setBand(b), band);
  if (errors.length) throw new Error("The player failed to start: " + errors[0]);
  return { browser, page, errors };
}

function wavHeader(bytes) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + bytes, 4); h.write("WAVE", 8); h.write("fmt ", 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22);
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(bytes, 40);
  return h;
}

export async function renderAudio(page, file, log = () => {}) {
  const total = (await page.evaluate(() => window.__gitScore.duration())) + HOLD;
  const n = Math.ceil(total * SR), L = new Float32Array(n), R = new Float32Array(n);
  for (let s = 0; s < total; s += CHUNK) {
    const b64 = await page.evaluate(([s, len, sr]) => window.__gitScore.renderAudio(s, len, sr), [s, CHUNK + TAIL, SR]);
    const pcm = new Int16Array(new Uint8Array(Buffer.from(b64, "base64")).buffer), o = Math.round(s * SR);
    for (let i = 0; i < pcm.length / 2 && o + i < n; i++) { L[o + i] += pcm[2 * i] / 32767; R[o + i] += pcm[2 * i + 1] / 32767; }
    log(`  sound ${Math.min(100, Math.round((s + CHUNK) / total * 100))}%`);
  }
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const g = 0.89 / (peak || 1), data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) { data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g)) * 32767), i * 4); data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g)) * 32767), i * 4 + 2); }
  writeFileSync(file, Buffer.concat([wavHeader(data.length), data]));
}

export async function renderFrames(page, file, { fps, width, height }, log = () => {}) {
  await page.evaluate(([w, h]) => window.__gitScore.setup(w, h), [width, height]);
  await page.evaluate(() => window.__gitScore.prepareKicks());
  const len = await page.evaluate(() => window.__gitScore.duration()), frames = Math.ceil((len + HOLD) * fps);
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "medium", "-crf", "21", "-pix_fmt", "yuv420p", "-r", String(fps), file], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise((ok, fail) => ff.on("close", code => code === 0 ? ok() : fail(new Error("ffmpeg could not encode the frames (exit " + code + ")"))));
  for (let f = 0; f < frames; f++) {
    const sec = f / fps, url = await page.evaluate(([s, r]) => window.__gitScore.renderFrame(s, r), [sec, sec > len + 0.3]);
    if (!ff.stdin.write(Buffer.from(url.slice(url.indexOf(",") + 1), "base64"))) await new Promise(r => ff.stdin.once("drain", r));
    if (f % (fps * 30) === 0) log(`  frames ${Math.round(f / frames * 100)}%`);
  }
  ff.stdin.end(); await done;
}

export async function renderVideo(html, out, opts = {}) {
  const o = { fps: 30, width: 1280, height: 720, scale: 1.5, band: "orig", ...opts };
  checkVideoTools();
  // the working folder goes when the render ends, however it ends (Ctrl-C included)
  const work = mkdtempSync(path.join(tmpdir(), "git-score-"));
  const cleanup = () => rmSync(work, { recursive: true, force: true });
  const onInterrupt = () => { cleanup(); process.exit(130); };
  process.once("SIGINT", onInterrupt);
  try {
    const { browser, page } = await openPlayer(html, o);
    try {
      o.log?.("Rendering the soundtrack…");
      await renderAudio(page, path.join(work, "sound.wav"), o.log);
      o.log?.(`Rendering ${o.width * o.scale}×${o.height * o.scale} frames…`);
      await renderFrames(page, path.join(work, "video.mp4"), o, o.log);
    } finally { await browser.close(); }
    o.log?.("Joining picture and sound…");
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(work, "video.mp4"), "-i", path.join(work, "sound.wav"), "-map", "0:v", "-map", "1:a", "-c:v", "copy",
      "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", "44100", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", out]);
  } finally { process.off("SIGINT", onInterrupt); cleanup(); }
}
