// How two copies of the same book merge (web/src/core/sync.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeBook, mergeLedger, mergeVouchers, bookSummary, hasBook, travelling } from '../web/src/core/sync.js';

test('progress: chapters and achievements add up, bests keep the higher run, totals are the sum of shares', () => {
  const a = { keys: { progress: { completed: { c1: true }, best: { eula: { nice: 900, naughty: 0 } }, achievements: { x: 5 }, endings: ['nice'], total: { nice: 1 } } },
    counters: { d1: { nice: 900, naughty: 100, runs: 2, nightmares: 0, naughtyTally: 100 } } };
  const b = { keys: { progress: { completed: { c2: true }, best: { eula: { nice: 500, naughty: 0 }, fragile: { nice: 300 } }, achievements: { x: 3, y: 9 }, endings: ['nice', 'naughty'], pending: { game: 'x' } } },
    counters: { d2: { nice: 300, naughty: 0, runs: 1, nightmares: 1, naughtyTally: 0 } } };
  const m = mergeBook(a, b).keys.progress;
  assert.deepEqual(m.completed, { c1: true, c2: true });
  assert.equal(m.best.eula.nice, 900);
  assert.equal(m.best.fragile.nice, 300);
  assert.deepEqual(m.achievements, { x: 3, y: 9 });
  assert.deepEqual(m.endings, ['nice', 'naughty']);
  assert.deepEqual(m.total, { nice: 1200, naughty: 100 });
  assert.equal(m.runs, 3);
  assert.equal(m.pending, undefined, 'a waiting nightmare stays on its own device');
});

test('a side older than the newest reset loses its points, keeps its chapters', () => {
  const server = { keys: { progress: { completed: { c1: true }, reset: 500 } }, counters: { d1: { nice: 10, reset: 500 } } };
  const stale = { keys: { progress: { completed: { c2: true }, best: { eula: { nice: 900 } }, achievements: { x: 1 } } }, counters: { d2: { nice: 900, reset: 0 } } };
  const m = mergeBook(server, stale).keys.progress;
  assert.deepEqual(m.completed, { c1: true, c2: true });
  assert.deepEqual(m.best, {});
  assert.deepEqual(m.achievements, {});
  assert.equal(m.total.nice, 10, 'the stale share does not count');
  assert.equal(m.reset, 500);
});

test('perks: used on one device is used on all', () => {
  const m = mergeBook({ keys: { perks: [{ itemId: 'a', status: 'unused' }, { itemId: 'b', status: 'used' }] } },
    { keys: { perks: [{ itemId: 'a', status: 'used' }, { itemId: 'b', status: 'unused' }, { itemId: 'c', status: 'unused' }] } }).keys.perks;
  assert.deepEqual(m.map(p => [p.itemId, p.status]), [['a', 'used'], ['b', 'used'], ['c', 'unused']]);
});

test('kiosk ledger: tickets go as far as either copy got; earned tickets are never issued twice', () => {
  const base = () => ({ v: 2, players: { 'player-1': { inventory: [], stats: { scratched: 0, stamps: {} }, achievements: {} } }, tickets: {}, requests: {}, serials: {}, batches: {}, history: [], audit: [] });
  const a = base(), b = base();
  a.tickets.t1 = { id: 't1', status: 'REDEEMED' }; b.tickets.t1 = { id: 't1', status: 'ISSUED' };
  b.tickets.t2 = { id: 't2', status: 'ISSUED' };
  a.requests['earn:run-abc'] = { ticketId: 't1' };
  a.players['player-1'].stats.scratched = 3; b.players['player-1'].stats.scratched = 1;
  b.players['player-1'].stats.stamps.SNC = 2;
  a.players['player-1'].inventory = [{ itemId: 'i1', status: 'used' }];
  b.players['player-1'].inventory = [{ itemId: 'i1', status: 'unused' }, { itemId: 'i2', status: 'unused' }];
  const m = mergeLedger(a, b);
  assert.equal(m.tickets.t1.status, 'REDEEMED');
  assert.equal(m.tickets.t2.status, 'ISSUED');
  assert.equal(m.players['player-1'].stats.scratched, 3);
  assert.equal(m.players['player-1'].stats.stamps.SNC, 2);
  assert.deepEqual(m.players['player-1'].inventory.map(i => i.status), ['used', 'unused']);
  // A voucher already turned into a ticket on one device is gone on the other.
  const vouchers = mergeVouchers([{ runId: 'abc' }], [{ runId: 'abc' }, { runId: 'def' }], m);
  assert.deepEqual(vouchers.map(v => v.runId), ['def']);
});

test('newest wins for the certificate and settings; the online switch never travels', () => {
  const m = mergeBook({ keys: { profile: { username: 'Old' }, settings: { muted: true, online: false } }, stamps: { profile: 10, settings: 50 } },
    { keys: { profile: { username: 'New' }, settings: { muted: false, online: true } }, stamps: { profile: 20, settings: 40 } });
  assert.equal(m.keys.profile.username, 'New');
  assert.equal(m.keys.settings.muted, true);
  assert.equal('online' in m.keys.settings, false);
  assert.deepEqual(m.stamps, { profile: 20, settings: 50 });
  assert.equal('online' in travelling({ settings: { online: false, unc: true } }).settings, false);
});

test('a code shows whose book it is; an empty device has no book to lose', () => {
  assert.deepEqual(bookSummary({ keys: { profile: { username: 'Kevin', futureDisplayName: 'Kevni' }, progress: { completed: { a: true, b: true } } },
    counters: { d1: { nice: 3000, naughty: 50 }, d2: { nice: 210 } } }), { name: 'Kevni', chapters: 2, nice: 3210, naughty: 50 });
  assert.equal(hasBook({ settings: { muted: true } }), false);
  assert.equal(hasBook({ profile: { username: 'x' } }), true);
});
