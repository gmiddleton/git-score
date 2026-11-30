// Puts a score into the player: one HTML file with no outside requests.
import { readFileSync } from "node:fs";

const TEMPLATE = new URL("../template/player.html", import.meta.url);
const MIDI = new URL("./midi.js", import.meta.url);

// The page reads MIDI files with the same parseMidi the command line uses: its source is copied in.
function midiParserSource() {
  const src = readFileSync(MIDI, "utf8"), start = src.indexOf("export function parseMidi"), end = src.indexOf("\n// Writes a format-1");
  if (start < 0 || end < 0) throw new Error("src/midi.js has lost parseMidi or the marker after it");
  return src.slice(start, end).replace(/^export /, "");
}

// JSON inside a <script> must not be able to close it.
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029);
const safeJson = data => JSON.stringify(data).replace(/</g, "\\u003c").split(LS).join("\\u2028").split(PS).join("\\u2029");
const escHtml = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

export function renderHtml(score) {
  const tpl = readFileSync(TEMPLATE, "utf8");
  if (!tpl.includes("/*SCORE_DATA*/null")) throw new Error("template/player.html has lost its data placeholder");
  if (!tpl.includes("/*MIDI_PARSER*/")) throw new Error("template/player.html has lost its MIDI parser placeholder");
  return tpl.replace("/*SCORE_TITLE*/", () => escHtml(score.meta.title)).replace("/*SCORE_DATA*/null", () => safeJson(score)).replace("/*MIDI_PARSER*/", () => midiParserSource());
}
