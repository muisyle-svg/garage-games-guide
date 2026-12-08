// DECA³THLON scoring. Pure functions, no DOM or network, so they run in the browser and in tests.
//
// A competition (the whole state, saved as one document):
//   {
//     competitors: [{ id, name }],
//     events: [{ id, name, better: 'high' | 'low' }],     // from the guide's game pages, not stored
//     points: [15, 12, 10, 8, 6, 5, 4, 3, 2, 1],   // points for 1st, 2nd, ... place
//     order: [competitorId, ...],                  // running order for the first event (drawn at random)
//     orderOverrides: { [eventId]: [competitorId, ...] },  // hand-set running orders
//     scores: { [eventId]: { [competitorId]: number } },
//   }
//
// Only placement counts: the raw score just decides the order within an event. Tied competitors
// each get the full points of the highest place they tied for (two tied for 2nd both get 2nd
// place's 12), and the places they cover are used up (the next competitor is 4th).

export const POINT_PRESETS = [
  { id: 'default', label: '15 · 12 · 10 · 8 · 6 · 5 · 4 · 3 · 2 · 1', points: [15, 12, 10, 8, 6, 5, 4, 3, 2, 1] },
  { id: 'last-zero', label: '15 · 12 · 10 · 8 · 6 · 5 · 4 · 3 · 2 · 0 (last scores nothing)', points: [15, 12, 10, 8, 6, 5, 4, 3, 2, 0] },
  { id: 'even', label: '10 · 9 · 8 · 7 · 6 · 5 · 4 · 3 · 2 · 1 (even steps)', points: [10, 9, 8, 7, 6, 5, 4, 3, 2, 1] },
  { id: 'f1', label: '25 · 18 · 15 · 12 · 10 · 8 · 6 · 4 · 2 · 1 (Formula 1)', points: [25, 18, 15, 12, 10, 8, 6, 4, 2, 1] },
];

export const newId = () => Math.random().toString(36).slice(2, 10);

// A fresh competition: no competitors yet, the default points table. The events aren't stored:
// they come from the guide's game pages (see withEvents).
export function defaultCompetition() {
  return { competitors: [], points: POINT_PRESETS[0].points.slice(), order: [], orderOverrides: {}, scores: {} };
}

// The stored competition plus the events from the guide's game pages ({ id: slug, name, better }).
export function withEvents(stored, events) {
  const base = defaultCompetition();
  const c = { ...base, ...(stored || {}) };
  for (const k of Object.keys(base)) if (c[k] == null) c[k] = base[k];
  return { ...c, events: events.map(e => ({ id: e.id, name: e.name, better: e.better === 'low' ? 'low' : 'high', slug: e.slug })) };
}

// Points for 1st, 2nd, ... place; places past the end of the table score 0.
export const pointsFor = (points, place) => Number(points[place - 1]) || 0;

const isScore = v => typeof v === 'number' && Number.isFinite(v);

// One event's results: every competitor with a score, best first.
// Returns [{ id, score, place, tied, points }]; place is the best place of a tie group (both tied
// for 2nd show place 2). Competitors without a score are left out.
export function rankEvent(comp, eventId) {
  const ev = comp.events.find(e => e.id === eventId);
  const raw = comp.scores?.[eventId] || {};
  const dir = ev?.better === 'low' ? 1 : -1;
  const rows = comp.competitors
    .filter(c => isScore(raw[c.id]))
    .map(c => ({ id: c.id, score: raw[c.id] }))
    .sort((a, b) => dir * (a.score - b.score));
  const out = [];
  for (let i = 0; i < rows.length;) {
    let j = i;
    while (j + 1 < rows.length && rows[j + 1].score === rows[i].score) j++;
    const points = pointsFor(comp.points, i + 1);
    for (let k = i; k <= j; k++) out.push({ ...rows[k], place: i + 1, tied: j > i, points });
    i = j + 1;
  }
  return out;
}

const round = n => Math.round(n * 100) / 100;

// How many competitors have a score in an event.
export const scoredCount = (comp, eventId) =>
  comp.competitors.filter(c => isScore(comp.scores?.[eventId]?.[c.id])).length;

export const eventStatus = (comp, eventId) => {
  const n = scoredCount(comp, eventId);
  return n === 0 ? 'upcoming' : n >= comp.competitors.length ? 'done' : 'live';
};

// Overall standings: total points across all events. Ties on points are broken by the most event
// wins, then the most 2nd places, and so on (a shared place counts as that place). Competitors
// still level after that share the rank.
// Returns [{ id, name, total, places: [count of 1sts, 2nds, ...], byEvent: { eventId: {place, points, tied, score} }, rank, tied }]
export function standings(comp) {
  const n = comp.competitors.length;
  const rows = new Map(comp.competitors.map(c => [c.id, { id: c.id, name: c.name, total: 0, places: Array(n).fill(0), byEvent: {} }]));
  for (const ev of comp.events) {
    for (const r of rankEvent(comp, ev.id)) {
      const row = rows.get(r.id);
      row.total = round(row.total + r.points);
      if (r.place <= n) row.places[r.place - 1]++;
      row.byEvent[ev.id] = { place: r.place, points: r.points, tied: r.tied, score: r.score };
    }
  }
  const list = [...rows.values()];
  const cmp = (a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    for (let p = 0; p < n; p++) if (b.places[p] !== a.places[p]) return b.places[p] - a.places[p];
    return 0;
  };
  list.sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name));
  list.forEach((row, i) => {
    const prev = list[i - 1];
    row.rank = prev && cmp(prev, row) === 0 ? prev.rank : i + 1;
  });
  list.forEach(row => { row.tied = list.filter(r => r.rank === row.rank).length > 1; });
  // Why a tie on points was settled, for showing next to the rank ("more wins").
  list.forEach((row, i) => {
    const other = list.find(r => r !== row && r.total === row.total && r.rank !== row.rank);
    if (!other) return;
    const p = row.places.findIndex((c, k) => c !== other.places[k]);
    row.tiebreak = p >= 0 ? `tiebreak: ${p === 0 ? 'wins' : `${ordinal(p + 1)} places`}` : '';
  });
  return list;
}

export const ordinal = n => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
  return `${n}${s}`;
};

// Random order (Fisher–Yates). `rand` can be swapped for tests.
export function shuffle(list, rand = Math.random) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// The first event's order with any removed competitors dropped and new ones added at the end.
export function baseOrder(comp) {
  const ids = comp.competitors.map(c => c.id);
  const kept = (comp.order || []).filter(id => ids.includes(id));
  return [...kept, ...ids.filter(id => !kept.includes(id))];
}

// Running order for the event at `index` (0 = first event). Each event the order moves up one
// spot and whoever went first goes last, so with as many events as competitors everyone starts
// first once and goes in every position once. A hand-set order for that event wins.
export function runningOrder(comp, index) {
  const ev = comp.events[index];
  const base = baseOrder(comp);
  const override = ev && comp.orderOverrides?.[ev.id];
  if (override) {
    const kept = override.filter(id => base.includes(id));
    return [...kept, ...base.filter(id => !kept.includes(id))];
  }
  if (!base.length) return [];
  const k = index % base.length;
  return [...base.slice(k), ...base.slice(0, k)];
}

// A score as typed: "7", "3,827", "12.5", or a sum of tries like "380 + 412 + 401".
// Returns a number, null for an empty box, or NaN when it can't be read.
export function parseScore(text) {
  const t = String(text ?? '').replace(/[,\s]/g, '');
  if (!t) return null;
  if (!/^-?\d+(\.\d+)?(\+-?\d+(\.\d+)?)*$/.test(t)) return NaN;
  return round(t.split('+').reduce((s, v) => s + Number(v), 0));
}

export const formatPoints = n => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''));

// ---- Rules text that follows the scorekeeper's settings (How it works, home page steps) ----
// The build writes these with the default points; rules-live.js rewrites them from the saved
// competition. Tokens in site.md: {{points_list}}, {{points_table}}, {{tie_example}}, {{first_points}}.
const placesShown = comp => Math.max(10, comp.competitors?.length || 0);

// "1st gets 15, 2nd 12, 3rd 10, then 8, 6, 5, 4, 3, 2 and 1"
export function pointsListText(comp) {
  const p = Array.from({ length: placesShown(comp) }, (_, i) => pointsFor(comp.points, i + 1));
  const rest = p.slice(3).map(String);
  const tail = rest.length > 1 ? `${rest.slice(0, -1).join(', ')} and ${rest[rest.length - 1]}` : rest.join('');
  return `1st gets ${p[0]}, 2nd ${p[1]}, 3rd ${p[2]}${tail ? `, then ${tail}` : ''}`;
}

export function pointsTableHtml(comp) {
  const n = placesShown(comp);
  const places = Array.from({ length: n }, (_, i) => `<th>${ordinal(i + 1)}</th>`).join('');
  const pts = Array.from({ length: n }, (_, i) => `<td>${pointsFor(comp.points, i + 1)}</td>`).join('');
  return `<table>\n<thead>\n<tr>\n<th>Place</th>${places}</tr>\n</thead>\n<tbody><tr>\n<td>Points</td>${pts}</tr>\n</tbody></table>`;
}

export const tieExampleText = comp =>
  `If three players tie for 2nd, all three get 2nd place's ${pointsFor(comp.points, 2)} points, and the next player is 5th.`;

export const RULE_TOKENS = {
  points_list: { tag: 'span', text: pointsListText },
  first_points: { tag: 'span', text: comp => String(pointsFor(comp.points, 1)) },
  tie_example: { tag: 'span', text: tieExampleText },
  points_table: { tag: 'div', html: pointsTableHtml },
};
