// The book's side of an admin score reset (store.applyReset).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const data = new Map();
globalThis.localStorage = {
  getItem: k => data.has(k) ? data.get(k) : null,
  setItem: (k, v) => data.set(k, String(v)),
  removeItem: k => data.delete(k)
};
const { applyReset, resetSeen, progress, read, write, KEYS } = await import('../web/src/core/store.js');

test('a reset clears points, bests and achievements, keeps chapters, runs once', () => {
  write(KEYS.progress, { completed: { ch1: true }, best: { eula: { nice: 900 } }, total: { nice: 2000, naughty: 300 },
    achievements: { turnaround: 1 }, endings: ['nice'], runs: 7, nightmares: 3, naughtyTally: 900, penalized: { eula: true },
    pending: { chapterId: 'ch1', game: 'santa-after-hours' } });
  write(KEYS.outbox, [{ runId: 'aaaaaaaaaaaaaaaa' }]);
  write('xg26.place', { list: 'nice', rank: 1 });
  write('xg26.perks', [{ id: 'pardon' }]);
  assert.equal(applyReset(1000), true);
  const p = progress();
  assert.deepEqual(p.completed, { ch1: true });
  assert.deepEqual(p.total, { nice: 0, naughty: 0 });
  assert.deepEqual(p.best, {});
  assert.deepEqual(p.achievements, {});
  assert.deepEqual(p.endings, []);
  assert.equal(p.runs + p.nightmares + p.naughtyTally, 0);
  assert.equal(p.pending, null);
  assert.equal(read(KEYS.outbox), null);
  assert.equal(read('xg26.place'), null);
  assert.deepEqual(read('xg26.perks'), [{ id: 'pardon' }], 'tickets and perks are kept');
  assert.equal(resetSeen(), 1000);
  // The same reset again, or an older one, does nothing.
  write(KEYS.progress, { ...read(KEYS.progress), total: { nice: 50, naughty: 0 } });
  assert.equal(applyReset(1000), false);
  assert.equal(applyReset(0), false);
  assert.equal(progress().total.nice, 50);
  // A newer reset clears again.
  assert.equal(applyReset(2000), true);
  assert.equal(progress().total.nice, 0);
});
