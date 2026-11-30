// Standard MIDI files: a reader that turns one into timed notes, and a small writer for
// tests and examples. parseMidi has no imports and touches nothing outside itself, because
// render-html.js copies its source into the page, so the page and the command line read
// a file the same way.

// Returns { name, bpm, duration, notes: [[start s, length s, pitch, velocity 0-1, channel, program]] }
export function parseMidi(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  let i = 0;
  const fail = m => { throw new Error("Not a MIDI file this can read: " + m); };
  const u32 = () => { const v = (b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0; i += 4; return v; };
  const u16 = () => { const v = b[i] << 8 | b[i + 1]; i += 2; return v; };
  const str = n => { let s = ""; for (let k = 0; k < n; k++) s += String.fromCharCode(b[i + k]); i += n; return s; };
  const vlq = () => { let v = 0, c; do { if (i >= b.length) fail("a length runs past the end"); c = b[i++]; v = v * 128 + (c & 0x7f); } while (c & 0x80); return v; };
  if (b.length < 14 || str(4) !== "MThd") fail("it does not start with MThd");
  const hlen = u32(), format = u16(), ntrks = u16(), division = u16();
  i = 8 + hlen;
  if (format > 1) fail(`format ${format} (only 0 and 1 are supported)`);
  if (division & 0x8000) fail("its timing is in SMPTE frames, not beats");
  const ppq = division;
  const tempos = [], raw = [];   // tempos: [tick, microseconds per beat]; raw notes in ticks
  let name = "";
  for (let tr = 0; tr < ntrks && i < b.length; tr++) {
    if (str(4) !== "MTrk") fail("a track is missing its MTrk header");
    const len = u32(), end = i + len;   // read the length first: u32() moves i past it
    let tick = 0, status = 0;
    const program = new Array(16).fill(0), open = new Map();
    while (i < end) {
      tick += vlq();
      let s = b[i];
      if (s & 0x80) i++; else if (status) s = status; else fail("data before any status byte");
      if (s === 0xff) {
        const type = b[i++], len = vlq(), at = i;
        if (type === 0x51 && len === 3) tempos.push([tick, b[at] << 16 | b[at + 1] << 8 | b[at + 2]]);
        if ((type === 0x03 || type === 0x01) && !name) { name = str(len).replace(/[\x00-\x1f]/g, "").trim(); }
        i = at + len;
        if (type === 0x2f) break;
        continue;
      }
      if (s === 0xf0 || s === 0xf7) { i += vlq(); continue; }
      status = s;
      const kind = s & 0xf0, ch = s & 0x0f;
      if (kind === 0xc0) { program[ch] = b[i++]; continue; }
      if (kind === 0xd0) { i++; continue; }
      const d1 = b[i++], d2 = b[i++];
      if (kind === 0x90 && d2 > 0) { const k = ch * 128 + d1; if (!open.has(k)) open.set(k, []); open.get(k).push([tick, d2, program[ch]]); }
      else if (kind === 0x80 || kind === 0x90) {
        const st = open.get(ch * 128 + d1)?.shift();
        if (st) raw.push([st[0], tick, d1, st[1], ch, st[2]]);
      }
    }
    for (const [k, list] of open) for (const st of list) raw.push([st[0], tick, k % 128, st[1], Math.floor(k / 128), st[2]]);
    i = end;
  }
  // ticks to seconds, through every tempo change
  tempos.sort((a, c) => a[0] - c[0]);
  if (!tempos.length || tempos[0][0] > 0) tempos.unshift([0, 500000]);
  const segs = []; let sec = 0;
  tempos.forEach(([t, us], k) => { if (k) sec += (t - tempos[k - 1][0]) * tempos[k - 1][1] / ppq / 1e6; segs.push([t, us, sec]); });
  const toSec = t => { let s = segs[0]; for (const x of segs) { if (x[0] <= t) s = x; else break; } return s[2] + (t - s[0]) * s[1] / ppq / 1e6; };
  const r3 = x => Math.round(x * 1000) / 1000;
  const notes = raw.map(([a, z, n, v, ch, pg]) => { const t = toSec(a); return [r3(t), r3(Math.max(0.03, toSec(z) - t)), n, r3(v / 127), ch, pg]; }).sort((x, y) => x[0] - y[0]);
  const duration = notes.reduce((m, n) => Math.max(m, n[0] + n[1]), 0);
  return { name, bpm: Math.round(60e6 / segs[0][1] * 100) / 100, duration: r3(duration), notes };
}

// Writes a format-1 file: one tempo, and one track per part.
// parts: [{ channel, program, notes: [[start beat, length beats, pitch, velocity 1-127]] }]
export function writeMidi({ bpm = 120, ppq = 480, name = "", parts = [] }) {
  const vlq = n => { const out = [n & 0x7f]; while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80); return out; };
  const track = events => { const body = events.flat(); return [0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body]; };
  const u32 = n => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255];
  const us = Math.round(60e6 / bpm);
  const tracks = [track([[0, 0xff, 0x51, 3, us >> 16 & 255, us >> 8 & 255, us & 255], ...(name ? [[0, 0xff, 0x03, ...vlq(name.length), ...[...name].map(ch => ch.charCodeAt(0) & 0x7f)]] : []), [0, 0xff, 0x2f, 0]])];
  for (const p of parts) {
    const ev = [];
    for (const [start, len, pitch, vel] of p.notes) { ev.push([Math.round(start * ppq), 0x90 | p.channel, pitch, vel]); ev.push([Math.round((start + len) * ppq), 0x80 | p.channel, pitch, 0]); }
    ev.sort((a, c) => a[0] - c[0] || (a[1] & 0xf0) - (c[1] & 0xf0));
    let last = 0; const out = [[0, 0xc0 | p.channel, p.program ?? 0]];
    for (const [t, ...rest] of ev) { out.push([...vlq(t - last), ...rest]); last = t; }
    out.push([0, 0xff, 0x2f, 0]);
    tracks.push(track(out));
  }
  const head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, ppq >> 8, ppq & 255];
  return new Uint8Array([...head, ...tracks.flat()]);
}
