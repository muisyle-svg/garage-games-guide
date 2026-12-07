// Public DECA³THLON standings: updates live as the scorekeeper enters scores.
import { openStore, usingFirebase } from './store.js';
import { overallTable, eventsList, pointsTable, orderList, currentEventIndex, esc } from './render.js';
import { eventStatus, withEvents } from './scoring.js';

const root = document.querySelector('[data-deca]');
const info = JSON.parse(root.dataset.deca);
const $ = s => root.querySelector(s);
const status = $('[data-status]');

const base = root.dataset.yearBase;

function show(stored) {
  const comp = withEvents(stored, info.events);
  if (!comp.competitors.length) {
    status.textContent = 'The standings appear here once the competition starts.';
    return;
  }
  const done = comp.events.every(e => eventStatus(comp, e.id) === 'done');
  const cur = currentEventIndex(comp);
  status.textContent = done ? 'Final standings.' : usingFirebase ? 'Live: updates as scores come in.' : 'Preview: scores saved on this device only.';
  $('[data-overall]').innerHTML = overallTable(comp);
  const ev = comp.events[cur];
  const nextWrap = $('[data-next-wrap]');
  nextWrap.hidden = done || !ev;
  if (ev && !done) $('[data-next]').innerHTML = `<h3 class="next-title"><span class="ev-num">${cur + 1}</span> ${esc(ev.name)}</h3>${orderList(comp, cur)}`;
  // Keep open whichever event results the visitor opened.
  const open = [...root.querySelectorAll('.deca-event')].map(d => d.open);
  $('[data-events]').innerHTML = eventsList(comp, { openIndex: open.length ? -1 : cur, base });
  root.querySelectorAll('.deca-event').forEach((d, i) => { if (open[i]) d.open = true; });
  $('[data-points]').innerHTML = pointsTable(comp);
}

openStore(info.edition)
  .then(store => store.subscribe(comp => show(comp), err => { status.textContent = `Couldn't load the standings (${err.code || err.message}).`; }))
  .catch(err => { status.textContent = `Couldn't load the standings: ${err.message}`; });
