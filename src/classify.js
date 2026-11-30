// Decides what each commit was about (its topic, a node on the mind map) and which
// drum it plays. Config rules come first; what they miss falls back to the commit's
// conventional-commit scope, then to the top-level folder it touched most.

const CONVENTIONAL = /^[a-z]+(?:\(([^)]+)\))?!?:/i;
export const VOICES = ["hat", "snare", "kick", "clap", "shaker", "tom", "ride", "cowbell", "tamb"];

const rx = s => (s ? new RegExp(s, "i") : null);

// A node's rules, in config order: its own match/paths, then any extra "rules" (for a
// topic whose name changed over time, say). The first rule that fits a commit wins.
export function compileRules(nodes = []) {
  const out = [];
  for (const n of nodes) for (const r of [n, ...(n.rules || [])]) {
    if (r.match || r.paths) out.push({ id: n.id, match: rx(r.match), paths: rx(r.paths), repo: r.repo || null, from: r.from || null, until: r.until || null });
  }
  return out;
}

// Page, component and function names, so a terse message ("Changes") can still be placed.
export function pathWords(files) {
  const out = [];
  for (const f of files) {
    const parts = f.split("/"), base = parts.at(-1).replace(/\.[^.]+$/, "");
    const named = parts.length > 1 ? [parts.at(-2), base] : [base];
    for (const w of named) out.push(w.replace(/(?<=[a-z])(?=[A-Z])/g, " ").replace(/[-_.]/g, " ").toLowerCase());
  }
  return out.join(" ");
}

function ruleFits(rule, c) {
  if (rule.repo && rule.repo !== c.repo) return false;
  if (rule.from && c.date < rule.from) return false;
  if (rule.until && c.date >= rule.until) return false;
  return true;
}

// Three passes, so a broad folder rule ("anything else in src/") never beats a better
// clue: what the message says, then the names of the pages and functions it touched,
// then which folders it touched.
export function matchRule(rules, c) {
  const fits = rules.filter(r => ruleFits(r, c));
  for (const r of fits) if (r.match && r.match.test(c.subject)) return r.id;
  const words = pathWords(c.files);
  if (words) for (const r of fits) if (r.match && r.match.test(words)) return r.id;
  for (const r of fits) if (r.paths && c.files.some(f => r.paths.test(f))) return r.id;
  return null;
}

export function topLevel(files) {
  const n = new Map();
  for (const f of files) { const top = f.includes("/") ? f.split("/")[0] : null; if (top) n.set(top, (n.get(top) || 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

export function autoTopic(c) {
  const scope = c.subject.match(CONVENTIONAL)?.[1];
  if (scope) return { key: scope.toLowerCase().split(/[,/ ]/)[0], label: scope.toLowerCase().split(/[,/ ]/)[0] };
  const dir = topLevel(c.files);
  return dir ? { key: dir.toLowerCase(), label: dir } : null;
}

// Assigns c.topic to every commit and returns the automatic nodes that survived:
// a repository's most common scopes and folders, each with enough commits to matter.
export function classify(commits, config, opts = {}) {
  const rules = compileRules(config.nodes);
  const perRepo = opts.autoPerRepo ?? 10;
  const counts = new Map();
  for (const c of commits) {
    c.topic = matchRule(rules, c);
    if (c.topic) continue;
    const a = config.autoTopics === false ? null : autoTopic(c);
    if (!a) { c.topic = `repo:${c.repo}`; continue; }
    c.auto = `auto:${c.repo}:${a.key}`;
    const k = counts.get(c.auto) || { id: c.auto, label: a.label, repo: c.repo, n: 0 };
    k.n++; counts.set(c.auto, k);
  }
  const repoTotals = new Map();
  for (const c of commits) repoTotals.set(c.repo, (repoTotals.get(c.repo) || 0) + 1);
  const kept = new Set(), nodes = [];
  for (const repo of repoTotals.keys()) {
    const min = Math.max(opts.minTopic ?? 6, Math.round(repoTotals.get(repo) * 0.01));
    const mine = [...counts.values()].filter(k => k.repo === repo && k.n >= min).sort((a, b) => b.n - a.n).slice(0, perRepo);
    for (const k of mine) { kept.add(k.id); nodes.push({ id: k.id, label: k.label, parent: `repo:${repo}`, group: `repo:${repo}`, auto: true }); }
  }
  for (const c of commits) if (!c.topic) c.topic = kept.has(c.auto) ? c.auto : `repo:${c.repo}`;
  return nodes;
}

// Which drum a commit plays. Config can pin a voice to a repository or a path; by
// default the busiest top-level folders across all repositories get the voices in
// order (the busiest gets the hi-hat), and everything else plays the hi-hat too.
export function assignDrums(commits, config) {
  const pinned = (config.drums || []).map(d => ({ voice: d.voice, repo: d.repo || null, paths: rx(d.paths) }));
  const dirCount = new Map();
  const dirOf = c => `${c.repo}/${topLevel(c.files) || "."}`;
  for (const c of commits) dirCount.set(dirOf(c), (dirCount.get(dirOf(c)) || 0) + 1);
  const free = VOICES.filter(v => !pinned.some(p => p.voice === v));
  const ranked = [...dirCount].sort((a, b) => b[1] - a[1]).map(([d]) => d);
  const voiceOf = new Map(ranked.slice(0, free.length).map((d, i) => [d, free[i]]));
  const legend = new Map();
  for (const c of commits) {
    const p = pinned.find(p => (!p.repo || p.repo === c.repo) && (!p.paths || c.files.some(f => p.paths.test(f))));
    c.voice = p ? p.voice : voiceOf.get(dirOf(c)) || "hat";
    if (!p && voiceOf.has(dirOf(c))) legend.set(c.voice, dirOf(c));
  }
  for (const d of config.drums || []) legend.set(d.voice, d.label || [d.repo, d.paths].filter(Boolean).join(" "));
  return Object.fromEntries(legend);
}
