// Turns commits into the per-day data the player draws and plays.
import path from "node:path";
import { readCommits, readMerges, readTags } from "./ingest.js";
import { classify, assignDrums } from "./classify.js";

const REPO_COLORS = ["#ff8a5c", "#3fc4cc", "#f2c14e", "#a191ff", "#7fdcaa", "#c9c3e0", "#ff6b7a", "#5f95ff"];
const GROUP_COLORS = ["#f59ac4", "#ffc89a", "#9fd3ff", "#a6e39a", "#5f95ff", "#e8dcc0", "#ff6b7a", "#c9a0ff"];
export const DEFAULT_KINDS = {
  milestone: { label: "MILESTONE", color: "#f2c14e" },
  release: { label: "RELEASE", color: "#7ee0a1" },
  build: { label: "BUILD", color: "#ffc89a" },
  feature: { label: "FEATURE", color: "#7ee0a1" },
  security: { label: "SECURITY", color: "#ff6b7a" },
  cloud: { label: "CLOUD", color: "#5f95ff" },
  leave: { label: "LEFT BEHIND", color: "#a39cbf" }
};
const BOT = /\[bot\]$|^dependabot|^github-actions|^renovate/i;

const DAY = 864e5;
export const dayIndex = (start, date) => Math.round((Date.parse(date) - Date.parse(start)) / DAY);
const addDays = (start, n) => new Date(Date.parse(start) + n * DAY).toISOString().slice(0, 10);
const zeros = n => new Array(n).fill(0);
const fmtNum = n => n.toLocaleString("en-GB");
// a round number that marks between three and ten milestones over the whole history
export const milestoneStep = total => [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000].find(s => total / s <= 10) ?? 100000;

// repos: [{ path, name?, short?, color? }]
export function buildScore(repos, config = {}, opts = {}) {
  const list = repos.map((r, k) => {
    const name = r.name || path.basename(path.resolve(r.path));
    return { ...r, name, short: r.short || name, color: r.color || REPO_COLORS[k % REPO_COLORS.length] };
  });
  let commits = [], merges = [], tags = [];
  for (const r of list) { commits.push(...readCommits(r.path, r.name)); merges.push(...readMerges(r.path, r.name)); tags.push(...readTags(r.path, r.name)); }
  return scoreFromHistory({ repos: list, commits, merges, tags }, config, opts);
}

// The pure half: everything after git has been read. Tests call this directly.
export function scoreFromHistory({ repos, commits, merges = [], tags = [] }, config = {}, opts = {}) {
  if (!commits.length) throw new Error("No commits found in the repositories given.");
  const from = opts.from || config.from, until = opts.until || config.until;
  commits = commits.filter(c => (!from || c.date >= from) && (!until || c.date <= until));
  const start = commits.reduce((a, c) => (c.date < a ? c.date : a), commits[0].date);
  const end = until || commits.reduce((a, c) => (c.date > a ? c.date : a), start);
  const N = dayIndex(start, end) + 1;
  const I = d => dayIndex(start, d);

  // who wrote it: named groups from config (an AI builder, a contractor...), else people or bots
  const authors = (config.authors || []).map(a => ({ ...a, rx: new RegExp(a.match, "i") }));
  const labelOf = c => authors.find(a => a.rx.test(c.author) || a.rx.test(c.email || ""))?.label || (BOT.test(c.author) ? "bots" : "people");

  const autoNodes = classify(commits, config, opts);
  const drumLegend = assignDrums(commits, config);

  const repoData = repos.map(r => ({ key: r.name, short: r.short, color: r.color, parts: {}, merges: zeros(N) }));
  const byName = Object.fromEntries(repoData.map(r => [r.key, r]));
  const areas = {}, topics = {};
  for (const c of commits) {
    const i = I(c.date); if (i < 0 || i >= N) continue;
    const r = byName[c.repo], lab = labelOf(c);
    (r.parts[lab] ||= zeros(N))[i]++;
    (areas[c.voice] ||= zeros(N))[i]++;
    (topics[c.topic] ||= zeros(N))[i]++;
  }
  for (const m of merges) { const i = I(m.date); if (i >= 0 && i < N && byName[m.repo]) byName[m.repo].merges[i]++; }

  // the mind map: config groups and nodes, a hub per repository, and the automatic topics
  const groups = (config.groups || []).map((g, k) => ({ id: g.id, label: g.label || g.id, color: g.color || GROUP_COLORS[k % GROUP_COLORS.length] }));
  const firstDay = id => { const a = topics[id]; const k = a ? a.findIndex(v => v > 0) : -1; return k < 0 ? null : k; };
  const nodes = [];
  for (const g of groups) nodes.push({ id: g.id, label: g.label, parent: "core", group: g.id, color: g.color, hub: true });
  for (const r of repoData) {
    const k = firstDay(`repo:${r.key}`), fc = commits.filter(c => c.repo === r.key).reduce((a, c) => (c.date < a ? c.date : a), end);
    nodes.push({ id: `repo:${r.key}`, label: r.short, parent: "core", group: `repo:${r.key}`, color: r.color, hub: true, repo: true, born: Math.min(k ?? N, I(fc)) });
  }
  for (const n of config.nodes || []) {
    const g = n.group && groups.find(x => x.id === n.group);
    nodes.push({ id: n.id, label: n.label || n.id, parent: n.parent || n.group || "core", group: n.group || "core", color: n.color || g?.color,
      highlight: !!n.highlight, born: n.born ? I(n.born) : firstDay(n.id), died: n.died ? I(n.died) : null });
  }
  for (const n of autoNodes) nodes.push({ ...n, color: byName[n.repo]?.color || repoData.find(r => `repo:${r.key}` === n.group)?.color, born: firstDay(n.id) });
  for (const n of nodes) if (n.born == null) n.born = n.hub ? 0 : firstDay(n.id) ?? 0;

  // events: the config's, plus what the history shows on its own
  const kinds = { ...DEFAULT_KINDS, ...(config.kinds || {}) };
  const events = (config.events || []).map(e => ({ i: I(e.date), kind: e.kind || "milestone", node: e.node || null, title: e.title, text: e.text || "" }));
  // which events the history yields on its own; each can be switched off in the config
  const auto = { repos: true, releases: true, milestones: true, busiest: true, firstPr: true, ...(config.autoEvents === false ? { repos: false, releases: false, milestones: false, busiest: false, firstPr: false } : config.autoEvents || {}) };
  {
    const sorted = repoData.map(r => ({ r, d: commits.filter(c => c.repo === r.key).reduce((a, c) => (c.date < a ? c.date : a), end) })).sort((a, b) => a.d.localeCompare(b.d));
    if (auto.repos) sorted.slice(1).forEach(({ r, d }) => events.push({ i: I(d), kind: "build", node: `repo:${r.key}`, title: `${r.short} begins`, text: `The first commit in ${r.key}.` }));
    if (auto.releases) for (const t of tags) if (/^v?\d+\.\d+(\.0)?$/.test(t.tag) && I(t.date) >= 0 && I(t.date) < N) events.push({ i: I(t.date), kind: "release", node: `repo:${t.repo}`, title: `Release ${t.tag}`, text: `${t.repo} tags ${t.tag}.` });
    const dayTotal = zeros(N); for (const c of commits) { const i = I(c.date); if (i >= 0 && i < N) dayTotal[i]++; }
    const total = dayTotal.reduce((a, b) => a + b, 0);
    const step = milestoneStep(total);
    let s = 0, next = step;
    if (auto.milestones) dayTotal.forEach((v, i) => { s += v; while (s >= next) { events.push({ i, kind: "milestone", node: "core", title: `Commit ${fmtNum(next)}`, text: `Commit number ${fmtNum(next)} lands.`, count: true }); next += step; } });
    const busiest = dayTotal.indexOf(Math.max(...dayTotal));
    if (auto.busiest) events.push({ i: busiest, kind: "milestone", node: "core", title: "Busiest day", text: `${dayTotal[busiest]} commits in one day, the most on any day.` });
    const firstPr = merges.map(m => m.date).sort()[0];
    if (auto.firstPr && firstPr && I(firstPr) >= 0 && I(firstPr) < N) events.push({ i: I(firstPr), kind: "milestone", node: "core", title: "First pull request merged", text: "Changes start arriving through reviewed pull requests." });
  }
  events.sort((a, b) => a.i - b.i);

  // chapters stop the film; without a config, each new repository opens one
  let chapters = (config.chapters || []).map(c => ({ i: I(c.date), title: c.title, short: c.short || c.title, body: c.body || "", focus: c.focus || [] }));
  if (!chapters.length) chapters = events.filter(e => e.kind === "build" && /begins$/.test(e.title) || e.kind === "release").slice(0, 12)
    .map(e => ({ i: e.i, title: e.title, short: e.title, body: e.text, focus: e.node ? [e.node] : [] }));
  chapters = chapters.filter(c => c.i >= 0 && c.i < N).sort((a, b) => a.i - b.i)
    .filter((c, k, a) => k === 0 || c.i !== a[k - 1].i);

  const eras = (config.eras || []).map(e => ({ label: e.label, bands: e.bands.map(b => ({ a: Math.max(0, I(b.from)), b: b.to ? I(b.to) : N, t: b.text, c: b.color })) }));
  const partLabels = [...new Set(repoData.flatMap(r => Object.keys(r.parts)))];
  const authorColors = Object.fromEntries(authors.map(a => [a.label, a.color]));

  return {
    meta: { title: config.title || "The Score", lede: config.lede || "", start, end, days: N, highlightLabel: config.highlightLabel || "",
      length: +(opts.length || config.length) || null, compact: !!(opts.compact ?? config.compact), generated: new Date().toISOString().slice(0, 10) },
    repos: repoData, partLabels, authorColors, areas, topics, drumLegend, nodes, links: config.links || [], kinds, events, chapters, eras,
    totals: { commits: commits.length, prs: merges.filter(m => { const i = I(m.date); return i >= 0 && i < N; }).length }
  };
}

export { addDays };
