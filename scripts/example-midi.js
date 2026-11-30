#!/usr/bin/env node
// Writes examples/acme-theme.mid: a short original tune for trying --midi and the page's
// "Use a MIDI file" button. Eight bars over A minor, F, C and G at 116 bpm: bass, piano,
// a picked lead and drums (git-score drops the drums unless asked to keep them).
// Written for git-score, so it is free to use and share with your films.
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeMidi } from "../src/midi.js";

const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];   // Am, F, C, G (root position, middle register)
const bass = [], piano = [], lead = [], drums = [];
for (let bar = 0; bar < 8; bar++) {
  const ch = CHORDS[bar % 4], at = bar * 4, root = ch[0] - 24;
  // bass: root on the beat, octave on the off-beats of beats 2 and 4
  [[0, root], [1, root], [1.5, root + 12], [2, root], [3, root], [3.5, root + 12]].forEach(([b, n]) => bass.push([at + b, 0.45, n, 96]));
  // piano: the chord on beats 1 and 3
  for (const b of [0, 2]) for (const n of ch) piano.push([at + b, 1.8, n + 12, 70]);
  // lead: up and down the chord in eighths, higher in the second half
  const lift = bar >= 4 ? 12 : 0, pattern = [0, 1, 2, 1, 2, 0, 1, 2];
  pattern.forEach((k, j) => lead.push([at + j / 2, 0.4, ch[k] + 12 + lift + (j === 7 ? 2 : 0), 80 + (j % 2 ? 0 : 12)]));
  // drums: kick on 1 and 3, snare on 2 and 4, hi-hat in eighths
  for (let j = 0; j < 8; j++) drums.push([at + j / 2, 0.1, 42, j % 2 ? 60 : 80]);
  for (const b of [0, 2]) drums.push([at + b, 0.1, 36, 110]);
  for (const b of [1, 3]) drums.push([at + b, 0.1, 38, 100]);
}
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "examples", "acme-theme.mid");
writeFileSync(out, writeMidi({ bpm: 116, name: "Acme theme", parts: [
  { channel: 0, program: 33, notes: bass },     // electric bass
  { channel: 1, program: 0, notes: piano },     // piano
  { channel: 2, program: 25, notes: lead },     // steel-string guitar
  { channel: 9, program: 0, notes: drums }      // drums
] }));
console.log("Wrote", path.relative(process.cwd(), out));
