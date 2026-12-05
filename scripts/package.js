#!/usr/bin/env node
// Builds a git-score installer for the system it runs on, with Node.js built in, so it needs
// nothing else installed but git (and ffmpeg plus Chrome or Edge for --video):
//
//   Debian / Ubuntu  dist/git-score_<version>_amd64.deb             (needs dpkg-deb)
//   macOS            dist/git-score-<version>-macos.pkg             (Apple Silicon and Intel; needs pkgbuild)
//   Windows          dist/git-score-<version>-windows-setup.exe     (needs Inno Setup 6)
//
//   npm run package
//   NODE_VERSION=22.12.0 npm run package     # build in that Node.js (default: the newest 22.x)
//
// The installed command runs bin/git-score.js with the built-in Node.js. node_modules comes from
// package-lock.json, Playwright included, so --video works too.
import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { version: VERSION, description } = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8"));
const DIST = path.join(ROOT, "dist"), WORK = path.join(DIST, "work");
const NODE_MAJOR = 22;

const log = m => process.stdout.write(`==> ${m}\n`);
async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
function write(file, text, mode = 0o644) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, text);
  chmodSync(file, mode);
}

async function nodeVersion() {
  if (process.env.NODE_VERSION) return process.env.NODE_VERSION.replace(/^v/, "");
  const releases = JSON.parse(await get("https://nodejs.org/dist/index.json"));
  return releases.find(r => r.version.startsWith(`v${NODE_MAJOR}.`)).version.slice(1);
}

// Downloads one Node.js build, checks it against the SHA-256 nodejs.org publishes, and unpacks it.
async function fetchNode(version, platform, sums) {
  const name = `node-v${version}-${platform}.${platform.startsWith("win") ? "zip" : "tar.gz"}`;
  log(`Fetching ${name}`);
  const data = await get(`https://nodejs.org/dist/v${version}/${name}`);
  const want = sums.split("\n").map(l => l.trim().split(/\s+/)).find(([, file]) => file === name)?.[0];
  const got = createHash("sha256").update(data).digest("hex");
  if (got !== want) throw new Error(`${name} does not match the fingerprint nodejs.org publishes (${got} vs ${want})`);
  const archive = path.join(WORK, name);
  writeFileSync(archive, data);
  // Windows' own tar.exe unpacks .zip files too; Git Bash's tar, if it comes first on the PATH, does not
  const tar = process.platform === "win32" ? path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe") : "tar";
  execFileSync(tar, ["-xf", archive, "-C", WORK]);
  return path.join(WORK, `node-v${version}-${platform}`);
}

// The tool itself: what npm would install, with its node_modules.
function stageApp(dir) {
  log("Copying git-score and installing its node_modules");
  mkdirSync(dir, { recursive: true });
  for (const d of ["bin", "src", "template", "examples"]) cpSync(path.join(ROOT, d), path.join(dir, d), { recursive: true });
  for (const f of ["package.json", "package-lock.json", "README.md"]) copyFileSync(path.join(ROOT, f), path.join(dir, f));
  execSync("npm ci --ignore-scripts --no-audit --no-fund --loglevel=error", { cwd: dir, stdio: "inherit" });
}

function addNode(nodeDir, into, exe) {
  mkdirSync(into, { recursive: true });
  copyFileSync(path.join(nodeDir, exe), path.join(into, path.basename(exe)));
  chmodSync(path.join(into, path.basename(exe)), 0o755);
  copyFileSync(path.join(nodeDir, "LICENSE"), path.join(into, "LICENSE"));
}

// Runs the staged copy, as the installed command will, to catch a broken package before it ships.
function selfTest(node, app) {
  const out = execFileSync(node, [path.join(app, "bin", "git-score.js"), "--help"], { encoding: "utf8" });
  if (!out.startsWith("git-score:")) throw new Error("the packaged git-score did not start:\n" + out);
}

async function debian(version, sums) {
  const node = await fetchNode(version, "linux-x64", sums);
  const pkg = path.join(WORK, "deb"), lib = path.join(pkg, "usr", "lib", "git-score");
  stageApp(path.join(lib, "app"));
  addNode(node, path.join(lib, "node"), path.join("bin", "node"));
  selfTest(path.join(lib, "node", "node"), path.join(lib, "app"));
  write(path.join(pkg, "usr", "bin", "git-score"),
    '#!/bin/sh\n# git-score, with Node.js built in\nexec /usr/lib/git-score/node/node /usr/lib/git-score/app/bin/git-score.js "$@"\n', 0o755);
  write(path.join(pkg, "usr", "share", "doc", "git-score", "copyright"),
    `git-score ${VERSION}: https://github.com/gmiddleton/git-score\n\nIt includes Node.js ${version}, ` +
    "under the licence in /usr/lib/git-score/node/LICENSE, and the npm packages in\n/usr/lib/git-score/app/node_modules, each under its own licence.\n");
  const kb = execFileSync("du", ["-sk", path.join(pkg, "usr")], { encoding: "utf8" }).split("\t")[0];
  write(path.join(pkg, "DEBIAN", "control"), [
    "Package: git-score", `Version: ${VERSION}`, "Section: devel", "Priority: optional", "Architecture: amd64",
    "Depends: git", "Recommends: ffmpeg", `Installed-Size: ${kb}`, "Maintainer: git-score <git-score@localhost>",
    "Homepage: https://github.com/gmiddleton/git-score",
    `Description: ${description.split(":")[0].toLowerCase()}`,
    ` ${description}`, " .", " Node.js is built in. --video also needs ffmpeg, and Google Chrome or Chromium.", ""].join("\n"));
  const out = path.join(DIST, `git-score_${VERSION}_amd64.deb`);
  execFileSync("dpkg-deb", ["--root-owner-group", "--build", pkg, out], { stdio: "inherit" });
  return out;
}

async function macos(version, sums) {
  const root = path.join(WORK, "mac"), lib = path.join(root, "usr", "local", "lib", "git-score");
  stageApp(path.join(lib, "app"));
  for (const arch of ["arm64", "x64"]) addNode(await fetchNode(version, `darwin-${arch}`, sums), path.join(lib, `node-${arch}`), path.join("bin", "node"));
  selfTest(path.join(lib, `node-${process.arch === "arm64" ? "arm64" : "x64"}`, "node"), path.join(lib, "app"));
  write(path.join(root, "usr", "local", "bin", "git-score"), [
    "#!/bin/sh", "# git-score, with Node.js built in: one for Apple Silicon, one for Intel Macs",
    "D=/usr/local/lib/git-score",
    'case "$(uname -m)" in arm64) N="$D/node-arm64/node" ;; *) N="$D/node-x64/node" ;; esac',
    'exec "$N" "$D/app/bin/git-score.js" "$@"', ""].join("\n"), 0o755);
  const out = path.join(DIST, `git-score-${VERSION}-macos.pkg`);
  execFileSync("pkgbuild", ["--root", root, "--identifier", "io.github.gmiddleton.git-score", "--version", VERSION,
    "--install-location", "/", out], { stdio: "inherit" });
  return out;
}

async function windows(version, sums) {
  const node = await fetchNode(version, "win-x64", sums);
  const dir = path.join(WORK, "win", "git-score");
  stageApp(path.join(dir, "app"));
  addNode(node, path.join(dir, "node"), "node.exe");
  selfTest(path.join(dir, "node", "node.exe"), path.join(dir, "app"));
  write(path.join(dir, "git-score.cmd"), '@echo off\r\nrem git-score, with Node.js built in\r\n"%~dp0node\\node.exe" "%~dp0app\\bin\\git-score.js" %*\r\n');
  const iscc = [process.env.ISCC, "C:\\Program Files (x86)\\Inno Setup 6\\ISCC.exe", "C:\\Program Files\\Inno Setup 6\\ISCC.exe"].find(p => p && existsSync(p));
  if (!iscc) throw new Error("Inno Setup 6 is needed to make the setup program: https://jrsoftware.org/isinfo.php (or set ISCC)");
  execFileSync(iscc, ["/Q", `/DAppVersion=${VERSION}`, `/DSourceDir=${dir}`, `/DOutputDir=${DIST}`, path.join(ROOT, "packaging", "git-score.iss")], { stdio: "inherit" });
  return path.join(DIST, `git-score-${VERSION}-windows-setup.exe`);
}

const build = { linux: debian, darwin: macos, win32: windows }[process.platform];
if (!build) throw new Error(`No installer for ${process.platform}`);
rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });
const version = await nodeVersion();
const sums = (await get(`https://nodejs.org/dist/v${version}/SHASUMS256.txt`)).toString();
const out = await build(version, sums);
rmSync(WORK, { recursive: true, force: true });
log(`Built ${path.relative(ROOT, out)} (git-score ${VERSION}, Node.js ${version})`);
