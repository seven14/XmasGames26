// Carry a book between devices: link codes, recovery codes, the book on the
// server, and the admin's side. Needs the Worker running (see api.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';

const BASE = process.env.XG26_URL || 'http://127.0.0.1:8787';
const TOKEN = process.env.ADMIN_TOKEN || 'devtoken123';
const up = await fetch(BASE + '/api/health').then(r => r.ok, () => false);
const opts = { skip: up ? false : 'Worker not running at ' + BASE };

const dev = () => randomBytes(16).toString('hex');
const run = () => randomBytes(8).toString('hex');
const post = (path, body, headers = {}) => fetch(BASE + '/api/' + path, {
  method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body)
}).then(async r => ({ status: r.status, body: await r.json() }));
const admin = (path, body) => body
  ? post('admin/' + path, body, { authorization: 'Bearer ' + TOKEN }).then(r => r.body)
  : fetch(BASE + '/api/admin/' + path, { headers: { authorization: 'Bearer ' + TOKEN } }).then(r => r.json());
const zero = { nice: 0, naughty: 0, runs: 0, nightmares: 0, naughtyTally: 0 };

// A device with a book: a name, a chapter, a run and a perk.
async function seed(device, name, nice = 700) {
  await post('scores', { device, name, results: [{ runId: run(), gameId: 'eula', nice, naughty: 100 }] });
  const keys = {
    profile: { username: name, futureDisplayName: name + '-e' },
    progress: { completed: { orientation: true }, best: { eula: { nice, naughty: 100 } }, total: { nice, naughty: 100 }, runs: 1 },
    perks: [{ itemId: 'perk-' + device.slice(0, 6), id: 'pardon', status: 'unused' }],
    settings: { muted: true, online: true }
  };
  const r = await post('book', { device, seen: 0, book: { keys, stamps: { profile: 1000, settings: 1000 }, own: { ...zero, nice, naughty: 100, runs: 1 } } });
  assert.equal(r.status, 200);
  return keys;
}

test('link code: 6 characters, peek shows whose book, claim moves the device to that player', opts, async () => {
  const a = dev(), b = dev();
  await seed(a, 'Linky');
  const made = await post('link/new', { device: a });
  assert.equal(made.status, 200);
  assert.match(made.body.code, /^[BCDFGHJKLMNPQRSTVWXZ2-9]{6}$/);
  assert.ok(made.body.expires - Date.now() > 9 * 60_000 && made.body.expires - Date.now() <= 10 * 60_000);
  const peek = await post('link/peek', { device: b, code: made.body.code.toLowerCase() });
  assert.equal(peek.status, 200);
  assert.deepEqual(peek.body.summary, { name: 'Linky-e', chapters: 1, nice: 700, naughty: 100 });
  const claim = await post('link/claim', { device: b, code: made.body.code });
  assert.equal(claim.status, 200);
  assert.equal(claim.body.book.keys.profile.username, 'Linky');
  assert.equal(claim.body.book.keys.progress.total.nice, 700);
  assert.equal(claim.body.others.nice, 700, 'the new device starts with the whole total as others');
  assert.equal(claim.body.book.keys.settings.online, undefined, 'the online switch stays on its own device');
  // Works once.
  const again = await post('link/claim', { device: dev(), code: made.body.code });
  assert.equal(again.status, 404);
  // The new device plays for the same player: lists, rank and runs follow.
  await post('scores', { device: b, name: 'Linky-e', results: [{ runId: run(), gameId: 'eula', nice: 300, naughty: 0 }] });
  const lb = await fetch(BASE + '/api/leaderboard?device=' + b).then(r => r.json());
  assert.equal(lb.me, a, 'me is the player, not the device');
  assert.equal(lb.place.nice, 1000);
  const { players } = await admin('players?q=' + a);
  assert.equal(players[0].devices, 2);
  assert.equal(players[0].runs, 2);
  const devices = await admin(`players/${a}/devices`);
  assert.deepEqual(devices.devices.map(d => d.first), [true, false]);
  assert.equal(devices.codes[0].used_at > 0, true);
});

test('the book merges: totals are the sum of each device\'s share, perks used anywhere are used everywhere', opts, async () => {
  const a = dev(), b = dev();
  const keys = await seed(a, 'Merger');
  const { body: { code } } = await post('link/new', { device: a });
  const claim = await post('link/claim', { device: b, code });
  // Device b plays 300 more and uses the perk.
  const bKeys = structuredClone(claim.body.book.keys);
  bKeys.progress.total.nice += 300; bKeys.progress.runs += 1;
  bKeys.perks[0].status = 'used';
  const fromB = await post('book', { device: b, seen: 0, book: { keys: bKeys, stamps: {}, own: { ...zero, nice: 300, runs: 1 } } });
  assert.equal(fromB.body.book.keys.progress.total.nice, 1000);
  assert.equal(fromB.body.others.nice, 700);
  // Device a sends the same upload twice (a retry): it never adds twice.
  for (let i = 0; i < 2; i++) {
    const fromA = await post('book', { device: a, seen: 0, book: { keys, stamps: {}, own: { ...zero, nice: 700, naughty: 100, runs: 1 } } });
    assert.equal(fromA.body.book.keys.progress.total.nice, 1000);
    assert.equal(fromA.body.others.nice, 300);
    assert.equal(fromA.body.book.keys.perks[0].status, 'used', 'the perk b used is used on a too');
  }
  // Newest setting wins.
  const later = await post('book', { device: a, seen: 0, book: { keys: { ...keys, settings: { muted: false } }, stamps: { settings: Date.now() }, own: { ...zero, nice: 700, naughty: 100, runs: 1 } } });
  assert.equal(later.body.book.keys.settings.muted, false);
});

test('a device that already had a book keeps only one: its own book leaves the lists', opts, async () => {
  const a = dev(), b = dev();
  await seed(a, 'Keeper');
  await seed(b, 'Leaver', 450);
  const { body: { code } } = await post('link/new', { device: a });
  assert.equal((await post('link/claim', { device: b, code })).status, 200);
  const gone = await admin('players?q=' + b);
  assert.equal(gone.players.length, 0, 'the old book on b is gone, not added in');
  const lb = await fetch(BASE + '/api/leaderboard?device=' + b).then(r => r.json());
  assert.equal(lb.place.nice, 700, 'b now shows the kept book only');
  assert.ok(!lb.deleted, 'b is not told to start over');
});

test('codes: wrong, expired by a newer one, own book, and a deleted player is never revived', opts, async () => {
  const a = dev(), b = dev();
  await seed(a, 'Codey');
  assert.equal((await post('link/peek', { device: b, code: 'BCDFGH' })).status, 404);
  const first = await post('link/new', { device: a });
  const second = await post('link/new', { device: a });
  assert.equal((await post('link/peek', { device: b, code: first.body.code })).status, 404, 'a new code replaces the last');
  assert.equal((await post('link/peek', { device: a, code: second.body.code })).status, 409, 'your own book');
  await admin('players/delete', { ids: [a] });
  assert.equal((await post('link/claim', { device: b, code: second.body.code })).status, 404, 'deleted: the code is dead');
  assert.ok((await post('link/new', { device: a })).body.deleted, 'the deleted device is told to start over');
  const rec = await admin(`players/${a}/recovery`, {});
  assert.equal(rec.error, 'No such player.', 'no recovery code for a deleted player');
});

test('recovery code from the admin: 8 characters, 24 hours, once, logged; unlink starts that device over', opts, async () => {
  const a = dev(), lost = dev();
  await seed(a, 'Lostphone');
  const rec = await admin(`players/${a}/recovery`, {});
  assert.equal(rec.ok, true);
  assert.match(rec.code, /^[BCDFGHJKLMNPQRSTVWXZ2-9]{8}$/);
  assert.ok(rec.expires - Date.now() > 23 * 3600_000);
  const overview = await admin('overview');
  assert.ok(overview.events.some(e => e.kind === 'recovery' && e.detail.includes(rec.code)), 'the issued code is in the admin log');
  const peek = await post('link/peek', { device: lost, code: rec.code });
  assert.equal(peek.body.kind, 'recovery');
  assert.equal((await post('link/claim', { device: lost, code: rec.code })).status, 200);
  assert.equal((await post('link/claim', { device: dev(), code: rec.code })).status, 404, 'once');
  // Unlink: the device that got the book by mistake starts over.
  assert.equal((await admin(`devices/${a}/unlink`, {})).error, 'That is not a linked device.', 'the first device cannot be unlinked');
  assert.equal((await admin(`devices/${lost}/unlink`, {})).ok, true);
  const told = await fetch(BASE + '/api/leaderboard?device=' + lost).then(r => r.json());
  assert.ok(told.deleted);
  const still = await fetch(BASE + '/api/leaderboard?device=' + a).then(r => r.json());
  assert.ok(!still.deleted && still.place.nice === 700, 'the book stays on the first device');
});

test('admin reset reaches every device and the server\'s copy of the book', opts, async () => {
  const a = dev(), b = dev();
  const keys = await seed(a, 'Resetty');
  const { body: { code } } = await post('link/new', { device: a });
  await post('link/claim', { device: b, code });
  await admin('players/' + a, { resetScores: true });
  // b has not seen the reset: its points are dropped and it is told.
  const fromB = await post('book', { device: b, seen: 0, book: { keys, stamps: {}, own: { ...zero, nice: 50 } } });
  assert.ok(fromB.body.reset > 0);
  assert.equal(fromB.body.book.keys.progress.total.nice, 0);
  assert.deepEqual(fromB.body.book.keys.progress.completed, { orientation: true }, 'chapters stay');
  assert.deepEqual(fromB.body.book.keys.progress.best, {});
  // After it applies the reset, new points count.
  const after = await post('book', { device: b, seen: fromB.body.reset, book: { keys: { progress: { completed: {}, reset: fromB.body.reset, total: { nice: 20, naughty: 0 } } }, stamps: {}, own: { ...zero, nice: 20 } } });
  assert.equal(after.body.book.keys.progress.total.nice, 20);
  // A new device linked after the reset gets the reset book, not the old points.
  const c = dev();
  const again = await post('link/new', { device: b });
  const claim = await post('link/claim', { device: c, code: again.body.code });
  assert.equal(claim.body.book.keys.progress.total.nice, 20);
  assert.equal(claim.body.reset, undefined, 'a claim never tells the device it was reset');
});
