// The live sign-up list (names only) on the landing and sign-up pages: the first 10, then a waitlist.
import { openStore } from './store.js';
import { entrantsList } from './render.js';

for (const el of document.querySelectorAll('[data-entrants]')) {
  const { edition } = JSON.parse(el.dataset.entrants);
  const target = el.querySelector('[data-entrants-list]');
  openStore(edition)
    .then(store => store.subscribeEntrants(list => { el.hidden = false; target.innerHTML = entrantsList(list); },
      () => { el.hidden = true; }))
    .catch(() => { el.hidden = true; });
}
