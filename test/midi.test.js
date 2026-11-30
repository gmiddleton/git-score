import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMidi, writeMidi } from "../src/midi.js";

test("a written file reads back with its notes, instruments and tempo", () => {
  const bytes = writeMidi({ bpm: 120, name: "Acme theme", parts: [
    { channel: 0, program: 33, notes: [[0, 1, 45, 100], [1, 1, 48, 90]] },
    { channel: 9, program: 0, notes: [[0, 0.25, 36, 127]] } ] });
  const s = parseMidi(bytes);
  assert.equal(s.name, "Acme theme"); assert.equal(s.bpm, 120);
  assert.deepEqual(s.notes, [[0, 0.5, 45, 0.787, 0, 33], [0, 0.125, 36, 1, 9, 0], [0.5, 0.5, 48, 0.709, 0, 33]].sort((a, b) => a[0] - b[0] || a[4] - b[4]));
  assert.equal(s.duration, 1);
});

// hand-made bytes: one track, running status, note-on at zero velocity as a note-off, and a tempo change
function handMade() {
  const ev = [
    0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20,   // 500000 us per beat = 120 bpm
    0, 0x90, 60, 100,                     // C4 on
    0x83, 0x60, 60, 0,                    // 480 ticks later, running status: C4 at velocity 0, so off
    0, 64, 80,                            // running status: E4 on
    0, 0xff, 0x51, 3, 0x0f, 0x42, 0x40,   // 1000000 us per beat = 60 bpm from here
    0x83, 0x60, 0x80, 64, 0,              // 480 ticks later: E4 off
    0, 0xff, 0x2f, 0];
  const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 1, 0xe0];
  return new Uint8Array([...head, 0x4d, 0x54, 0x72, 0x6b, 0, 0, 0, ev.length, ...ev]);
}

test("running status, note-on at zero velocity, and a tempo change mid-song", () => {
  const s = parseMidi(handMade());
  assert.equal(s.bpm, 120);
  assert.deepEqual(s.notes.map(n => n.slice(0, 3)), [[0, 0.5, 60], [0.5, 1, 64]]);   // the second beat is twice as long
  assert.equal(s.duration, 1.5);
});

test("files it cannot read are refused with a reason", () => {
  assert.throws(() => parseMidi(new TextEncoder().encode("not a midi file at all")), /does not start with MThd/);
  const fmt2 = handMade(); fmt2[9] = 2;
  assert.throws(() => parseMidi(fmt2), /format 2/);
  const smpte = handMade(); smpte[12] = 0xe7;
  assert.throws(() => parseMidi(smpte), /SMPTE/);
});
