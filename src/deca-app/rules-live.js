// Keeps the scoring text on How it works and the home page in step with the scorekeeper's
// Setup (points per place), live. The build already wrote the default text, so without a
// connection the page still reads correctly with the default points.
import { openStore } from './store.js';
import { withEvents, RULE_TOKENS } from './scoring.js';

const marks = [...document.querySelectorAll('[data-deca-rule]')];
const edition = document.querySelector('meta[name="deca-edition"]')?.content;
if (marks.length && edition) {
  openStore(edition).then(store => store.subscribe(stored => {
    if (!stored) return;
    const comp = withEvents(stored, []);
    for (const el of marks) {
      const t = RULE_TOKENS[el.dataset.decaRule];
      if (!t) continue;
      if (t.html) el.innerHTML = t.html(comp); else el.textContent = t.text(comp);
    }
  }, () => {})).catch(() => {});
}
