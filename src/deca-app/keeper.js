// DECA³THLON scorekeeper: password sign-in, score entry in running order, live standings,
// competitors, running order, points table and sign-ups. Built for a phone or iPad.
import { openStore, usingFirebase } from './store.js';
import { withEvents, defaultCompetition, rankEvent, runningOrder, baseOrder, shuffle, newId, parseScore,
  scoredCount, eventStatus, POINT_PRESETS, formatPoints, ordinal } from './scoring.js';
import { esc, overallTable, eventsList, placeLabel, formatScore, currentEventIndex } from './render.js';

const root = document.querySelector('[data-keeper]');
const info = JSON.parse(root.dataset.deca);
const app = root.querySelector('[data-app]');
const statusEl = root.querySelector('[data-status]');
const accountEl = root.querySelector('[data-account]');

const state = {
  store: null, user: undefined, stored: undefined, meta: {}, signups: [],
  tab: sessionStorage.getItem('deca-tab') || 'scores',
  event: null,          // the game picked on the Scores tab (id)
  reorder: false,       // editing the running order on the Scores tab
  error: '',
};
const comp = () => withEvents(state.stored, info.events);
const nameOf = id => comp().competitors.find(c => c.id === id)?.name ?? '?';

// ---------- saving ----------
async function save(patch, what = 'Saved') {
  state.error = '';
  try {
    const p = state.store.update(patch);
    setStatus();
    await p;
    flash(what);
  } catch (err) {
    state.error = err.code === 'permission-denied'
      ? "Couldn't save: not signed in as the scorekeeper. Sign out and in again."
      : `Couldn't save (${err.code || err.message}).`;
    setStatus();
  }
}
let flashTimer;
function flash(text) {
  clearTimeout(flashTimer);
  setStatus(text);
  flashTimer = setTimeout(() => setStatus(), 1500);
}
function setStatus(text) {
  if (state.error) { statusEl.textContent = state.error; statusEl.dataset.tone = 'error'; return; }
  statusEl.dataset.tone = '';
  if (text) { statusEl.textContent = `✓ ${text}`; return; }
  if (!usingFirebase) { statusEl.textContent = 'Preview: Firebase isn\'t set up yet, so everything is saved in this browser only.'; return; }
  if (state.meta.pending) statusEl.textContent = state.meta.fromCache ? 'Offline: changes are saved on this device and will sync when you\'re back online.' : 'Saving…';
  else statusEl.textContent = state.meta.fromCache ? 'Offline: showing the last saved scores.' : 'All changes saved.';
}

// ---------- rendering ----------
// Re-rendering keeps whatever box you're typing in, with what you've typed so far.
function render() {
  const active = document.activeElement;
  const key = active && app.contains(active) ? active.dataset.key : null;
  const typed = key ? active.value : null;
  const sel = key && active.setSelectionRange ? [active.selectionStart, active.selectionEnd] : null;

  accountEl.innerHTML = state.user ? `<button type="button" class="link-button" data-action="sign-out">Sign out</button>` : '';
  if (state.user === undefined || (state.user && state.stored === undefined)) app.innerHTML = '<p class="deca-empty">Loading…</p>';
  else if (!state.user) app.innerHTML = signInView();
  else if (state.stored === null) app.innerHTML = startView();
  else app.innerHTML = tabsView() + `<div class="keeper-panel">${{ scores: scoresView, standings: standingsView, setup: setupView, signups: signupsView }[state.tab]()}</div>`;

  if (key) {
    const el = app.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (el) {
      el.value = typed;
      el.focus({ preventScroll: true });
      if (sel) try { el.setSelectionRange(...sel); } catch {}
    }
  }
  setStatus();
}

function signInView() {
  return `<form class="deca-form sign-in" data-form="sign-in">
  <label>Scorekeeper password <input type="password" name="password" data-key="password" autocomplete="current-password" required></label>
  <button class="button" type="submit">Open the scorekeeper</button>
  ${usingFirebase ? '' : '<p class="hint">Preview mode: any password opens it until Firebase is set up.</p>'}
  <p class="form-status" data-sign-in-status aria-live="polite"></p>
</form>`;
}

function startView() {
  return `<div class="deca-start"><p>No competition saved for ${esc(info.title)} yet.</p>
<button class="button" type="button" data-action="start">Start ${esc(info.title)}</button></div>`;
}

function tabsView() {
  const fresh = state.signups.filter(s => !s.added).length;
  const tab = (id, label) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${state.tab === id}">${label}</button>`;
  return `<div class="keeper-tabs" role="tablist" aria-label="Scorekeeper">
${tab('scores', 'Scores')}${tab('standings', 'Standings')}${tab('setup', 'Setup')}${tab('signups', `Sign-ups${fresh ? ` <span class="count">${fresh}</span>` : ''}`)}
</div>`;
}

function scoresView() {
  const c = comp();
  if (!c.competitors.length) return '<p class="deca-empty">Add the players on the Setup tab (or from Sign-ups) first.</p>';
  if (!c.events.length) return '<p class="deca-empty">This edition has no games yet.</p>';
  const index = Math.max(0, c.events.findIndex(e => e.id === state.event));
  const ev = c.events[index];
  const chips = c.events.map((e, i) => {
    const s = eventStatus(c, e.id);
    return `<button type="button" class="chip ${s}" data-event="${esc(e.id)}" aria-pressed="${e.id === ev.id}"><span class="ev-num">${i + 1}</span>${esc(e.name)}</button>`;
  }).join('');
  const ranked = new Map(rankEvent(c, ev.id).map(r => [r.id, r]));
  const order = runningOrder(c, index);
  const upNext = order.find(id => !ranked.has(id));
  const overridden = Boolean(c.orderOverrides?.[ev.id]);
  const rows = order.map((id, pos) => {
    const r = ranked.get(id);
    const raw = c.scores?.[ev.id]?.[id];
    const move = state.reorder ? `<span class="move">
      <button type="button" class="icon-btn" data-move="${pos}" data-dir="-1" aria-label="Move ${esc(nameOf(id))} up"${pos === 0 ? ' disabled' : ''}>↑</button>
      <button type="button" class="icon-btn" data-move="${pos}" data-dir="1" aria-label="Move ${esc(nameOf(id))} down"${pos === order.length - 1 ? ' disabled' : ''}>↓</button></span>` : '';
    return `<li class="score-row${id === upNext ? ' up-next' : ''}">
  <span class="pos">${pos + 1}</span>
  <label class="who" for="s-${esc(id)}">${esc(nameOf(id))}${id === upNext ? '<span class="tag">Up next</span>' : ''}</label>
  ${state.reorder ? move : `<input id="s-${esc(id)}" class="score-input" data-key="score:${esc(ev.id)}:${esc(id)}" data-score="${esc(id)}" inputmode="decimal" enterkeyhint="next" autocomplete="off" placeholder="–" value="${raw ?? ''}" aria-label="${esc(nameOf(id))} score">`}
  <span class="result">${r ? `<b>${placeLabel(r.place, r.tied)}</b> ${formatPoints(r.points)} pts` : ''}</span>
</li>`;
  }).join('');
  return `<div class="chips" role="group" aria-label="Game">${chips}</div>
<div class="score-head">
  <h2><span class="ev-num">${index + 1}</span> ${esc(ev.name)}</h2>
  <p class="sb-help">${ev.better === 'low' ? 'Lowest total wins.' : 'Highest total wins.'} Enter each player's total for all attempts. You can type a sum: 380+412+401.
  ${scoredCount(c, ev.id)}/${c.competitors.length} in.</p>
</div>
<ol class="score-list">${rows}</ol>
<div class="row-actions">
  <button type="button" class="link-button" data-action="reorder">${state.reorder ? 'Done changing order' : 'Change running order'}</button>
  ${overridden ? '<button type="button" class="link-button" data-action="reset-order">Back to the usual rotation</button>' : ''}
</div>`;
}

function standingsView() {
  const c = comp();
  return `<h2>Overall</h2>${overallTable(c)}<h2>Games</h2>${eventsList(c, { openIndex: currentEventIndex(c), base: '../' })}`;
}

function setupView() {
  const c = comp();
  const comps = c.competitors.map((p, i) => `<li class="edit-row">
  <span class="pos">${i + 1}</span>
  <input data-key="name:${esc(p.id)}" data-name="${esc(p.id)}" value="${esc(p.name)}" aria-label="Player ${i + 1} name" maxlength="60">
  <button type="button" class="icon-btn danger" data-remove="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button>
</li>`).join('');
  const order = baseOrder(c);
  const drawn = (c.order || []).length > 0;
  const firsts = c.events.map((e, i) => `<li><span class="ev-num">${i + 1}</span> ${esc(e.name)}: <b>${esc(nameOf(runningOrder(c, i)[0]))}</b> first${c.orderOverrides?.[e.id] ? ' (set by hand)' : ''}</li>`).join('');
  const preset = POINT_PRESETS.find(p => p.points.join() === c.points.join())?.id || 'custom';
  const n = Math.max(c.competitors.length, 10);
  const pts = Array.from({ length: n }, (_, i) => `<label class="pts">${ordinal(i + 1)}<input data-key="pts:${i}" data-points="${i}" inputmode="decimal" value="${c.points[i] ?? 0}"></label>`).join('');
  return `<section class="setup-block">
  <h2>Players <span class="sb-help">${c.competitors.length} of 10</span></h2>
  <ol class="edit-list">${comps}</ol>
  <form class="add-row" data-form="add-competitor">
    <input name="name" data-key="new-competitor" placeholder="Add a player" maxlength="60" aria-label="New player name" autocomplete="off">
    <button class="button small" type="submit">Add</button>
  </form>
</section>
<section class="setup-block">
  <h2>Running order</h2>
  <p class="sb-help">Game 1's order is drawn at random. Each game after that, everyone moves up one spot and whoever went first goes last, so everyone goes first once. You can still change any game's order by hand on the Scores tab.</p>
  <button type="button" class="button small" data-action="draw">${drawn ? 'Draw again' : 'Draw the order'}</button>
  ${drawn ? `<p class="sb-help">Game 1 order (use the arrows to adjust):</p>
  <ol class="edit-list">${order.map((id, pos) => `<li class="edit-row"><span class="pos">${pos + 1}</span><span class="grow">${esc(nameOf(id))}</span>
    <button type="button" class="icon-btn" data-base-move="${pos}" data-dir="-1" aria-label="Move up"${pos === 0 ? ' disabled' : ''}>↑</button>
    <button type="button" class="icon-btn" data-base-move="${pos}" data-dir="1" aria-label="Move down"${pos === order.length - 1 ? ' disabled' : ''}>↓</button></li>`).join('')}</ol>
  <details class="firsts"><summary>Who goes first in each game</summary><ol class="plain-list">${firsts}</ol></details>` : ''}
</section>
<section class="setup-block">
  <h2>Points per place</h2>
  <p class="sb-help">Tied players each get the points of the highest place they tied for.</p>
  <label class="select">Preset <select data-preset>
    ${POINT_PRESETS.map(p => `<option value="${p.id}"${p.id === preset ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}
    <option value="custom"${preset === 'custom' ? ' selected' : ''}>Custom</option>
  </select></label>
  <div class="pts-grid">${pts}</div>
</section>
<section class="setup-block">
  <h2>Start over</h2>
  <button type="button" class="button small danger" data-action="clear-scores">Clear all scores</button>
</section>`;
}

function signupsView() {
  const c = comp();
  if (!state.signups.length) return `<p class="deca-empty">No sign-ups yet. The sign-up page is <a href="../signup/">here</a>.</p>`;
  const when = t => new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return `<p class="sb-help">${state.signups.length} sign-up${state.signups.length === 1 ? '' : 's'}, ${c.competitors.length} of 10 spots filled. Only you can see this list.</p>
<ol class="signup-list">${state.signups.map(s => `<li class="signup-item${s.added ? ' added' : ''}">
  <div><b>${esc(s.name)}</b> <span class="hint">${esc(when(s.createdAt))}</span></div>
  <div class="contact">${esc(s.contact)}</div>
  ${s.note ? `<div class="note">${esc(s.note)}</div>` : ''}
  <div class="row-actions">
    ${s.added ? '<span class="tag">Added</span>' : `<button type="button" class="button small" data-add-signup="${esc(s.id)}">Add as player</button>`}
    <button type="button" class="link-button danger" data-delete-signup="${esc(s.id)}">Delete</button>
  </div>
</li>`).join('')}</ol>`;
}

// ---------- actions ----------
app.addEventListener('click', async e => {
  const t = e.target.closest('button');
  if (!t) return;
  const c = comp();
  if (t.dataset.tab) { state.tab = t.dataset.tab; sessionStorage.setItem('deca-tab', state.tab); state.reorder = false; render(); return; }
  if (t.dataset.event) { state.event = t.dataset.event; state.reorder = false; render(); return; }
  const action = t.dataset.action;
  if (action === 'start') { await state.store.create(defaultCompetition()); return; }
  if (action === 'reorder') { state.reorder = !state.reorder; render(); return; }
  const ev = c.events.find(x => x.id === state.event) || c.events[0];
  const index = c.events.indexOf(ev);
  if (action === 'reset-order') return save({ [`orderOverrides.${ev.id}`]: null }, 'Order reset');
  if (t.dataset.move != null) {
    const order = runningOrder(c, index);
    const i = Number(t.dataset.move), j = i + Number(t.dataset.dir);
    [order[i], order[j]] = [order[j], order[i]];
    return save({ [`orderOverrides.${ev.id}`]: order }, 'Order saved');
  }
  if (t.dataset.baseMove != null) {
    const order = baseOrder(c);
    const i = Number(t.dataset.baseMove), j = i + Number(t.dataset.dir);
    [order[i], order[j]] = [order[j], order[i]];
    return save({ order }, 'Order saved');
  }
  if (action === 'draw') {
    if ((c.order || []).length && !confirm('Draw a new running order? The current order is replaced.')) return;
    return save({ order: shuffle(c.competitors.map(p => p.id)) }, 'Order drawn');
  }
  if (t.dataset.remove) {
    const id = t.dataset.remove;
    const has = c.events.some(x => c.scores?.[x.id]?.[id] != null);
    if (!confirm(`Remove ${nameOf(id)}?${has ? ' Their scores are removed too.' : ''}`)) return;
    const patch = { competitors: c.competitors.filter(p => p.id !== id), order: (c.order || []).filter(x => x !== id) };
    for (const x of c.events) if (c.scores?.[x.id]?.[id] != null) patch[`scores.${x.id}.${id}`] = null;
    return save(patch, 'Removed');
  }
  if (action === 'clear-scores') {
    if (!confirm('Clear every score in every game? This can\'t be undone.')) return;
    return save({ scores: {}, orderOverrides: {} }, 'Scores cleared');
  }
  if (t.dataset.addSignup) {
    const s = state.signups.find(x => x.id === t.dataset.addSignup);
    const id = newId();
    await save({ competitors: [...c.competitors, { id, name: s.name }] }, `${s.name} added`);
    try { await state.store.updateSignup(s.id, { added: true }); } catch {}
    return;
  }
  if (t.dataset.deleteSignup) {
    const s = state.signups.find(x => x.id === t.dataset.deleteSignup);
    if (!confirm(`Delete ${s.name}'s sign-up?`)) return;
    try { await state.store.deleteSignup(s.id); } catch (err) { state.error = `Couldn't delete (${err.code || err.message}).`; setStatus(); }
  }
});

accountEl.addEventListener('click', e => {
  if (e.target.closest('[data-action="sign-out"]')) state.store.signOut();
});

// Scores, names and points save when you leave the box (or press Enter / Next).
app.addEventListener('change', e => {
  const t = e.target;
  const c = comp();
  if (t.dataset.score) {
    const ev = c.events.find(x => x.id === state.event) || c.events[0];
    const v = parseScore(t.value);
    if (Number.isNaN(v)) { t.setCustomValidity('Not a number'); t.reportValidity(); return; }
    t.setCustomValidity('');
    const old = c.scores?.[ev.id]?.[t.dataset.score];
    if ((old ?? null) === v) return;
    save({ [`scores.${ev.id}.${t.dataset.score}`]: v }, v === null ? 'Score cleared' : `${nameOf(t.dataset.score)}: ${formatScore(v)}`);
  } else if (t.dataset.name) {
    const name = t.value.trim();
    if (!name) { t.value = nameOf(t.dataset.name); return; }
    save({ competitors: c.competitors.map(p => p.id === t.dataset.name ? { ...p, name } : p) }, 'Name saved');
  } else if (t.dataset.points != null) {
    const pts = Array.from({ length: Math.max(c.competitors.length, 10) }, (_, i) => Number(c.points[i]) || 0);
    pts[Number(t.dataset.points)] = Number(t.value) || 0;
    save({ points: pts }, 'Points saved');
  } else if (t.matches('[data-preset]') && t.value !== 'custom') {
    save({ points: POINT_PRESETS.find(p => p.id === t.value).points.slice() }, 'Points saved');
  }
});

// Enter (or Next on a phone keyboard) jumps to the next score box.
app.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || !e.target.dataset.score) return;
  e.preventDefault();
  const boxes = [...app.querySelectorAll('[data-score]')];
  const next = boxes[boxes.indexOf(e.target) + 1];
  if (next) next.focus(); else e.target.blur();
});

app.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.form === 'sign-in') {
    const msg = f.querySelector('[data-sign-in-status]');
    msg.textContent = 'Checking…';
    try { await state.store.signIn(f.password.value); }
    catch (err) { msg.textContent = /invalid-credential|wrong-password|user-not-found/.test(err.code || '') ? 'Wrong password.' : `Couldn't sign in (${err.code || err.message}).`; }
  } else if (f.dataset.form === 'add-competitor') {
    const name = f.name.value.trim();
    if (!name) return;
    f.name.value = '';
    await save({ competitors: [...comp().competitors, { id: newId(), name }] }, `${name} added`);
    app.querySelector('[data-key="new-competitor"]')?.focus();
  }
});

// ---------- start ----------
openStore(info.edition, { auth: true }).then(store => {
  state.store = store;
  let unsub = [];
  store.onAuth(user => {
    state.user = user;
    unsub.forEach(f => f && f());
    unsub = [];
    state.stored = undefined;
    state.signups = [];
    if (user) {
      unsub.push(store.subscribe((data, meta) => {
        state.stored = data;
        state.meta = meta;
        if (!state.event) { const c = comp(); state.event = c.events[currentEventIndex(c)]?.id || null; }
        render();
      }, err => { state.error = `Couldn't load (${err.code || err.message}).`; setStatus(); }));
      unsub.push(store.subscribeSignups(list => { state.signups = list; render(); },
        err => { state.error = `Couldn't load sign-ups (${err.code || err.message}).`; setStatus(); }));
    }
    render();
  });
}).catch(err => { statusEl.textContent = `Couldn't start the scorekeeper: ${err.message}`; });
