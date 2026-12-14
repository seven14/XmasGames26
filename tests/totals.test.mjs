// The book takes the server's totals (net.adoptServerTotals), plus whatever
// is still queued on this device.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const data = new Map();
globalThis.localStorage = {
  get length() { return data.size; },
  key: i => [...data.keys()][i] ?? null,
  getItem: k => data.has(k) ? data.get(k) : null,
  setItem: (k, v) => data.set(k, String(v)),
  removeItem: k => data.delete(k)
};
const events = [];
globalThis.window = { dispatchEvent: e => events.push(e), addEventListener() {} };
globalThis.CustomEvent ??= class extends Event { constructor(type, o) { super(type); this.detail = o?.detail; } };
const { pendingTotals, adoptServerTotals } = await import('../web/src/core/net.js');
const { read, write, KEYS } = await import('../web/src/core/store.js');

test('queued runs count as the server will count them', () => {
  assert.deepEqual(pendingTotals([
    { runId: 'a', gameId: 'eula', nice: 500, naughty: 40 },
    { runId: 'b', gameId: 'santa-after-hours', nice: 900, naughty: 30, toll: 200 },  // only the toll
    { runId: 'c', gameId: 'scratch-off', nice: 10, naughty: 20, toll: 15 },          // confession comes off naughty
    { runId: 'd', gameId: 'fragile', kind: 'practice', nice: 800, naughty: 0 },      // usage only
    { runId: 'e', gameId: 'fragile', nice: 0, naughty: 0, skip: { reason: 'x' } },
    { runId: 'f', gameId: 'not-a-game', nice: 50, naughty: 0 }
  ]), { nice: 310, naughty: 75 });
});

test('stale local totals give way to the server, queued runs stay on top', () => {
  write(KEYS.progress, { completed: { c1: true }, total: { nice: 9715, naughty: 2318 }, runs: 40, best: { eula: { nice: 900 } } });
  write(KEYS.outbox, [{ runId: 'q1', gameId: 'eula', nice: 100, naughty: 10 }]);
  events.length = 0;
  assert.equal(adoptServerTotals({ nice: 1234, naughty: 0 }), true);
  const p = read(KEYS.progress);
  assert.deepEqual(p.total, { nice: 1334, naughty: 10 });
  assert.equal(p.completed.c1, true, 'chapters untouched');
  assert.equal(p.best.eula.nice, 900, 'bests untouched');
  assert.equal(events[0].type, 'xg26:totals');
  assert.deepEqual(events[0].detail.before, { nice: 9715, naughty: 2318 });
  // Same answer again: nothing changes, no event.
  events.length = 0;
  assert.equal(adoptServerTotals({ nice: 1234, naughty: 0 }), false);
  assert.equal(events.length, 0);
});

test('a missing or broken reply changes nothing', () => {
  write(KEYS.progress, { total: { nice: 50, naughty: 5 } });
  write(KEYS.outbox, []);
  for (const t of [null, undefined, {}, { nice: 'x', naughty: 1 }]) assert.equal(adoptServerTotals(t), false);
  assert.deepEqual(read(KEYS.progress).total, { nice: 50, naughty: 5 });
});
