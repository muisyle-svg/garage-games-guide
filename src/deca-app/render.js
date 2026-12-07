// HTML for the DECA³THLON standings, shared by the public Standings page and the scorekeeper.
import { standings, rankEvent, runningOrder, eventStatus, scoredCount, ordinal, formatPoints, pointsFor } from './scoring.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const placeLabel = (place, tied) => `${tied ? 'T' : ''}${ordinal(place)}`;
export const formatScore = n => (typeof n === 'number' ? n.toLocaleString('en-US', { maximumFractionDigits: 3 }) : '');
const nameOf = comp => id => comp.competitors.find(c => c.id === id)?.name ?? '?';

// The event that's on now: the first one not finished.
export const currentEventIndex = comp => {
  const i = comp.events.findIndex(e => eventStatus(comp, e.id) !== 'done');
  return i < 0 ? comp.events.length - 1 : i;
};

// Overall table: rank, name, points, then each event's place (as a grid, scrolls sideways on a phone).
export function overallTable(comp) {
  const rows = standings(comp);
  const started = comp.events.filter(e => scoredCount(comp, e.id) > 0);
  if (!started.length) return '<p class="deca-empty">No scores yet. Standings appear after the first scores are in.</p>';
  const head = comp.events.map((e, i) => `<th scope="col" class="ev" title="${esc(e.name)}"><span>${i + 1}</span></th>`).join('');
  const body = rows.map(r => {
    const cells = comp.events.map(e => {
      const x = r.byEvent[e.id];
      return x ? `<td class="ev place-${x.place <= 3 ? x.place : 'n'}" title="${esc(e.name)}: ${placeLabel(x.place, x.tied)}, ${formatPoints(x.points)} pts">${x.tied ? 'T' : ''}${x.place}</td>` : '<td class="ev">·</td>';
    }).join('');
    const wins = r.places[0] ? `<span class="wins" title="Game wins">${r.places[0]}×1st</span>` : '';
    return `<tr><td class="rank">${r.tied ? 'T' : ''}${r.rank}</td><th scope="row" class="name">${esc(r.name)}${r.tiebreak ? `<span class="tiebreak">${esc(r.tiebreak)}</span>` : ''}</th><td class="total">${formatPoints(r.total)}</td><td class="w">${wins}</td>${cells}</tr>`;
  }).join('');
  const legend = comp.events.map((e, i) => `<li><span>${i + 1}</span> ${esc(e.name)}</li>`).join('');
  return `<div class="table-scroll"><table class="deca-table">
<thead><tr><th scope="col" class="rank">#</th><th scope="col" class="name">Player</th><th scope="col" class="total">Pts</th><th scope="col" class="w"><span class="visually-hidden">Wins</span></th>${head}</tr></thead>
<tbody>${body}</tbody></table></div>
<ol class="ev-legend" aria-label="Games">${legend}</ol>`;
}

// One event's results: place, name, score, points. Competitors without a score are listed after.
export function eventResults(comp, ev) {
  const ranked = rankEvent(comp, ev.id);
  const name = nameOf(comp);
  const missing = comp.competitors.filter(c => !ranked.some(r => r.id === c.id));
  const rows = ranked.map(r => `<tr><td class="rank">${placeLabel(r.place, r.tied)}</td><th scope="row" class="name">${esc(name(r.id))}</th><td class="score">${formatScore(r.score)}</td><td class="total">${formatPoints(r.points)}</td></tr>`).join('')
    + missing.map(c => `<tr class="waiting"><td class="rank">–</td><th scope="row" class="name">${esc(c.name)}</th><td class="score">–</td><td class="total"></td></tr>`).join('');
  return `<table class="deca-table event-table"><thead><tr><th scope="col" class="rank">Place</th><th scope="col" class="name">Player</th><th scope="col" class="score">Score</th><th scope="col" class="total">Pts</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export const statusBadge = (comp, ev) => {
  const s = eventStatus(comp, ev.id);
  const n = scoredCount(comp, ev.id);
  return s === 'done' ? '<span class="badge done">Final</span>'
    : s === 'live' ? `<span class="badge live">${n}/${comp.competitors.length} in</span>`
    : '<span class="badge">Not started</span>';
};

export function eventsList(comp, { openIndex = -1, base = '' } = {}) {
  return comp.events.map((ev, i) => `<details class="guideline-section deca-event"${i === openIndex ? ' open' : ''}>
<summary><h3><span class="ev-num">${i + 1}</span> ${esc(ev.name)} ${statusBadge(comp, ev)}</h3></summary>
<div class="guideline-body"><p class="sb-help">${ev.better === 'low' ? 'Lowest total wins.' : 'Highest total wins.'}${base && ev.slug ? ` <a href="${base}events/${esc(ev.slug)}/">How ${esc(ev.name)} works</a>` : ''}</p>${scoredCount(comp, ev.id) ? eventResults(comp, ev) : orderList(comp, i)}</div>
</details>`).join('\n');
}

export function orderList(comp, index) {
  const name = nameOf(comp);
  return `<p class="sb-help">Running order</p><ol class="order-list">${runningOrder(comp, index).map(id => `<li>${esc(name(id))}</li>`).join('')}</ol>`;
}

export function pointsTable(comp) {
  const n = Math.max(comp.competitors.length, 1);
  const cells = Array.from({ length: n }, (_, i) => `<tr><th scope="row">${ordinal(i + 1)}</th><td>${formatPoints(pointsFor(comp.points, i + 1))}</td></tr>`).join('');
  return `<table class="deca-table points-table"><thead><tr><th scope="col">Place</th><th scope="col">Points</th></tr></thead><tbody>${cells}</tbody></table>`;
}

// The public sign-up list: the first `spots` sign-ups, then the waitlist. A ✓ marks players the
// scorekeeper has confirmed.
export function entrantsList(list, spots = 10) {
  if (!list.length) return '<p class="deca-empty">No sign-ups yet. Be the first!</p>';
  const item = (e, i) => `<li${e.confirmed ? ' class="confirmed"' : ''}><span class="num">${i + 1}</span><span class="who">${esc(e.name)}</span>${e.confirmed ? '<span class="ok" title="Confirmed">✓</span>' : ''}</li>`;
  const main = list.slice(0, spots), wait = list.slice(spots);
  const left = spots - main.length;
  return `<p class="entrants-count">${main.length} of ${spots} spots taken${left ? ` · ${left} left` : ' · join the waitlist'}${list.some(e => e.confirmed) ? ' · <span class="ok">✓</span> confirmed' : ''}</p>
<ol class="entrants">${main.map(item).join('')}</ol>
${wait.length ? `<h3 class="waitlist-h">Waitlist</h3><ol class="entrants waitlist">${wait.map((e, i) => item(e, i)).join('')}</ol>` : ''}`;
}
