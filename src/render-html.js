// Puts a score into the player: one HTML file with no outside requests.
import { readFileSync } from "node:fs";

const TEMPLATE = new URL("../template/player.html", import.meta.url);

// JSON inside a <script> must not be able to close it.
const LS = String.fromCharCode(0x2028), PS = String.fromCharCode(0x2029);
const safeJson = data => JSON.stringify(data).replace(/</g, "\\u003c").split(LS).join("\\u2028").split(PS).join("\\u2029");
const escHtml = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

export function renderHtml(score) {
  const tpl = readFileSync(TEMPLATE, "utf8");
  if (!tpl.includes("/*SCORE_DATA*/null")) throw new Error("template/player.html has lost its data placeholder");
  return tpl.replace("/*SCORE_TITLE*/", () => escHtml(score.meta.title)).replace("/*SCORE_DATA*/null", () => safeJson(score));
}
