// DECA³THLON sign-up form: saves a sign-up (only the scorekeeper can read them) and lists the
// competitors already confirmed.
import { openStore, usingFirebase } from './store.js';
import { esc } from './render.js';

const root = document.querySelector('[data-deca]');
const info = JSON.parse(root.dataset.deca);
const form = root.querySelector('[data-signup]');
const status = root.querySelector('[data-form-status]');
const SENT = `deca:${info.edition}:signed-up`;

const storeReady = openStore(info.edition);

storeReady.then(store => store.subscribe(comp => {
  const list = comp?.competitors || [];
  const wrap = root.querySelector('[data-confirmed-wrap]');
  wrap.hidden = !list.length;
  root.querySelector('[data-confirmed]').innerHTML = `<p class="sb-help">${list.length} of 10 spots confirmed.</p><ol class="order-list">${list.map(c => `<li>${esc(c.name)}</li>`).join('')}</ol>`;
})).catch(() => {});

if (localStorage.getItem(SENT)) status.textContent = "You've already signed up on this device. Sign up again only for someone else.";

form.addEventListener('submit', async e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  if (data.website) return;   // filled in by a bot
  const name = data.name.trim(), contact = data.contact.trim(), note = data.note.trim();
  if (!name || !contact) {
    status.textContent = 'Please fill in your name and an email or phone number.';
    (name ? form.contact : form.name).focus();
    return;
  }
  const button = form.querySelector('button');
  button.disabled = true;
  status.textContent = 'Sending…';
  try {
    const store = await storeReady;
    await store.addSignup({ name: name.slice(0, 60), contact: contact.slice(0, 100), note: note.slice(0, 500) });
    localStorage.setItem(SENT, '1');
    form.reset();
    status.textContent = `Thanks, ${name}! You're on the list. We'll be in touch to confirm your spot.${usingFirebase ? '' : ' (Preview: saved in this browser only.)'}`;
  } catch (err) {
    status.textContent = `That didn't go through (${err.code || err.message}). Please try again.`;
  } finally {
    button.disabled = false;
  }
});
