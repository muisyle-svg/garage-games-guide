// Tests for the DECA³THLON scoring rules: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { rankEvent, standings, runningOrder, parseScore, shuffle, withEvents, baseOrder } from '../src/deca-app/scoring.js';

const comp = (n = 4, evs = 2, extra = {}) => ({
  title: 'T',
  competitors: Array.from({ length: n }, (_, i) => ({ id: `c${i}`, name: `P${i}` })),
  events: Array.from({ length: evs }, (_, i) => ({ id: `e${i}`, name: `E${i}`, better: 'high' })),
  points: [15, 12, 10, 8, 6, 5, 4, 3, 2, 1],
  order: [], orderOverrides: {}, scores: {}, ...extra,
});

test('higher score ranks first and gets the table points', () => {
  const c = comp(4, 1, { scores: { e0: { c0: 5, c1: 9, c2: 7, c3: 1 } } });
  assert.deepEqual(rankEvent(c, 'e0').map(r => [r.id, r.place, r.points]), [['c1', 1, 15], ['c2', 2, 12], ['c0', 3, 10], ['c3', 4, 8]]);
});

test('lower is better when the event says so', () => {
  const c = comp(3, 1, { scores: { e0: { c0: 30.5, c1: 22.1, c2: 41 } } });
  c.events[0].better = 'low';
  assert.deepEqual(rankEvent(c, 'e0').map(r => r.id), ['c1', 'c0', 'c2']);
});

test('tied players all get the points of the highest place they tied for; next place is skipped', () => {
  // Alex's example: one got 8, three got 7.
  const c = comp(5, 1, { scores: { e0: { c0: 8, c1: 7, c2: 7, c3: 7, c4: 2 } } });
  const r = rankEvent(c, 'e0');
  assert.deepEqual(r.map(x => [x.id, x.place, x.tied, x.points]), [
    ['c0', 1, false, 15], ['c1', 2, true, 12], ['c2', 2, true, 12], ['c3', 2, true, 12], ['c4', 5, false, 6],
  ]);
});

test('a tie for 1st gives both winners 1st-place points', () => {
  const c = comp(3, 1, { scores: { e0: { c0: 5, c1: 5, c2: 1 } }, points: [15, 12, 10] });
  assert.deepEqual(rankEvent(c, 'e0').map(x => [x.place, x.points]), [[1, 15], [1, 15], [3, 10]]);
});

test('missing scores are left out and places past the table score 0', () => {
  const c = comp(4, 1, { scores: { e0: { c0: 1, c1: 2, c2: 3 } }, points: [5, 3] });
  assert.deepEqual(rankEvent(c, 'e0').map(x => [x.id, x.points]), [['c2', 5], ['c1', 3], ['c0', 0]]);
});

test('standings add up points and break ties by most wins, then 2nds', () => {
  // c0: 1st + 4th = 15 + 8 = 23; c1: 2nd + 3rd... make c0 and c1 level on points.
  const c = comp(4, 2, { points: [10, 6, 4, 0], scores: {
    e0: { c0: 9, c1: 8, c2: 7, c3: 1 },   // c0 10, c1 6, c2 4, c3 0
    e1: { c0: 1, c1: 8, c2: 9, c3: 7 },   // c2 10, c1 6, c3 4, c0 0
  } });
  const s = standings(c);
  // c1 12, c2 14, c0 10, c3 4
  assert.deepEqual(s.map(r => [r.id, r.total, r.rank]), [['c2', 14, 1], ['c1', 12, 2], ['c0', 10, 3], ['c3', 4, 4]]);

  const d = comp(3, 2, { points: [10, 5, 0], scores: {
    e0: { c0: 9, c1: 5, c2: 1 },  // c0 10, c1 5, c2 0
    e1: { c0: 1, c1: 5, c2: 9 },  // c2 10, c1 5, c0 0
  } });
  // c0 10 (one win), c1 10 (two 2nds), c2 10 (one win): wins first, c0 and c2 share 1st.
  const t = standings(d);
  assert.deepEqual(t.map(r => [r.id, r.rank, r.tied]), [['c0', 1, true], ['c2', 1, true], ['c1', 3, false]]);
  assert.match(t[2].tiebreak, /wins/);
});

test('running order rotates one spot per event so everyone goes first once', () => {
  const c = comp(10, 10);
  c.order = shuffle(c.competitors.map(x => x.id));
  const firsts = new Set();
  for (let i = 0; i < 10; i++) {
    const o = runningOrder(c, i);
    assert.equal(o.length, 10);
    firsts.add(o[0]);
  }
  assert.equal(firsts.size, 10);
  // Each competitor sits in every position once.
  for (const id of c.order) {
    assert.equal(new Set(Array.from({ length: 10 }, (_, i) => runningOrder(c, i).indexOf(id))).size, 10);
  }
  assert.deepEqual(runningOrder(c, 1), [...c.order.slice(1), c.order[0]]);
});

test('a hand-set order wins, and new or removed competitors are handled', () => {
  const c = comp(3, 2, { order: ['c2', 'c0', 'c1', 'gone'] });
  assert.deepEqual(baseOrder(c), ['c2', 'c0', 'c1']);
  c.orderOverrides = { e1: ['c1', 'c2'] };
  assert.deepEqual(runningOrder(c, 1), ['c1', 'c2', 'c0']);
  c.competitors.push({ id: 'c9', name: 'New' });
  assert.deepEqual(runningOrder(c, 0), ['c2', 'c0', 'c1', 'c9']);
});

test('scores can be typed with commas or as a sum of tries', () => {
  assert.equal(parseScore('7'), 7);
  assert.equal(parseScore('3,827'), 3827);
  assert.equal(parseScore('380 + 412 + 401'), 1193);
  assert.equal(parseScore(' '), null);
  assert.ok(Number.isNaN(parseScore('abc')));
});

test('events come from the guide; stored fields fill in defaults', () => {
  const c = withEvents({ competitors: [{ id: 'a', name: 'A' }] }, [{ id: 'game-01', name: 'Game 1', better: 'low' }]);
  assert.equal(c.events[0].better, 'low');
  assert.deepEqual(c.points, [15, 12, 10, 8, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(c.scores, {});
});
