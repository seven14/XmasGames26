// Integration tests for the Worker API. Start it first:
//   printf 'ADMIN_TOKEN=devtoken123\n' > .dev.vars && npx wrangler dev --port 8787
//   XG26_URL=http://127.0.0.1:8787 ADMIN_TOKEN=devtoken123 npm test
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
  ? post('admin/' + path, body, { authorization: 'Bearer ' + TOKEN })
  : fetch(BASE + '/api/admin/' + path, { headers: { authorization: 'Bearer ' + TOKEN } }).then(r => r.json());

test('scores: accepted, capped, deduplicated, and on the lists', opts, async () => {
  const device = dev();
  const good = run(), greedy = run();
  const r = await post('scores', { device, name: 'TestElf ' + device.slice(0, 4), results: [
    { runId: good, gameId: 'eula', nice: 900, naughty: 400 },
    { runId: greedy, gameId: 'eula', nice: 99999, naughty: 0 },
    { runId: run(), gameId: 'nope', nice: 1, naughty: 1 }
  ] });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.accepted, [good]);
  assert.ok(r.body.rejected.includes(greedy));
  const again = await post('scores', { device, name: 'x', results: [{ runId: good, gameId: 'eula', nice: 900, naughty: 400 }] });
  assert.deepEqual(again.body.accepted, [good]);
  const lb = await fetch(BASE + '/api/leaderboard?device=' + device).then(r => r.json());
  // The lists show the global top 5; your own totals come back in place.
  assert.ok(lb.nice.length <= 5 && lb.naughty.length <= 5, 'top 5 per list');
  assert.equal(lb.place.nice, 900);
  assert.equal(lb.place.naughty, 400);
  assert.equal(lb.place.score, 500);
  assert.equal(lb.place.list, 'nice', 'a player with more nice than naughty is on the Nice List');
  assert.ok(!lb.naughty.some(p => p.id === device), 'and only on the Nice List');
  assert.ok(lb.nice.every(p => p.id === device || p.id.length === 8), 'other device ids are truncated');
});

test('names are cleaned', opts, async () => {
  const device = dev();
  await post('scores', { device, name: 'shit‮head', results: [{ runId: run(), gameId: 'eula', nice: 5, naughty: 0 }] });
  const { players } = await admin('players?q=' + device);
  assert.match(players[0].name, /^Coal Recipient/);
});

test('admin: auth required, hide, ban, void', opts, async () => {
  const noAuth = await fetch(BASE + '/api/admin/overview');
  assert.equal(noAuth.status, 401);
  const wrong = await fetch(BASE + '/api/admin/overview', { headers: { authorization: 'Bearer nope' } });
  assert.equal(wrong.status, 401);
  const device = dev(), id = run();
  await post('scores', { device, name: 'Cheaty', results: [{ runId: id, gameId: 'eula', nice: 1000, naughty: 0 }] });
  await admin('players/' + device, { hidden: true });
  let lb = await fetch(BASE + '/api/leaderboard').then(r => r.json());
  assert.ok(!lb.nice.some(p => p.name === 'Cheaty'));
  await admin('players/' + device, { hidden: false });
  await admin(`runs/${id}/void`, {});
  lb = await fetch(BASE + '/api/leaderboard?device=' + device).then(r => r.json());
  assert.ok(!lb.nice.some(p => p.id === device));
  await admin('players/' + device, { banned: true });
  const banned = await post('scores', { device, name: 'Cheaty', results: [{ runId: run(), gameId: 'eula', nice: 10, naughty: 0 }] });
  assert.equal(banned.body.accepted.length, 0);
  const overview = await admin('overview');
  assert.ok(overview.counts.banned >= 1);
});

function socket(code, device, name) {
  const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/rooms/${code}/ws?device=${device}&name=${encodeURIComponent(name)}`);
  const inbox = [];
  const waiters = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); inbox.push(m); waiters.splice(0).forEach(w => w()); };
  ws.next = async (type, ms = 4000) => {
    const end = Date.now() + ms;
    for (;;) {
      const i = inbox.findIndex(m => m.type === type);
      if (i >= 0) return inbox.splice(i, 1)[0];
      if (Date.now() > end) throw new Error('timeout waiting for ' + type);
      await new Promise(r => { waiters.push(r); setTimeout(r, 100); });
    }
  };
  ws.closed = new Promise(r => ws.addEventListener('close', e => r(e)));
  return ws;
}

test('rooms: create, join, relay, close', opts, async () => {
  const host = dev(), guest = dev();
  const { body } = await post('rooms', { device: host });
  assert.match(body.code, /^[BCDFGHJKLMNPQRSTVWXZ]{4}$/);
  const a = socket(body.code, host, 'Host Elf');
  const welcome = await a.next('welcome');
  assert.equal(welcome.state.seats.find(p => p.seat === welcome.seat).host, true);
  const b = socket(body.code, guest, 'Guest Elf');
  await b.next('welcome');
  const list = await a.next('state');
  assert.ok(list.state.seats.length >= 1);
  b.send(JSON.stringify({ type: 'message', data: { kind: 'bell' } }));
  const msg = await a.next('message');
  assert.deepEqual(msg.data, { kind: 'bell' });
  const nobody = socket('ZZZZ', guest, 'Lost Elf');
  assert.equal((await nobody.next('error')).error, 'No room with that code.');
  await admin(`rooms/${body.code}/close`, {});
  const closed = await b.closed;
  assert.equal(closed.code, 4000);
  a.close();
});

test('running totals: replays add up, tolls come off, place is reported', opts, async () => {
  const device = dev();
  await post('scores', { device, name: 'Grinder', results: [
    { runId: run(), gameId: 'eula', nice: 900, naughty: 100 },
    { runId: run(), gameId: 'eula', nice: 800, naughty: 0 },
    { runId: run(), gameId: 'santa-after-hours', nice: 600, naughty: 150, toll: 200 }
  ] });
  const lb = await fetch(BASE + '/api/leaderboard?device=' + device).then(r => r.json());
  const me = lb.place;
  assert.equal(me.nice, 1500);
  assert.equal(me.naughty, 250);
  assert.equal(me.score, 1250);
  assert.equal(lb.place.list, 'nice');
  // A clean escape from the nightmare (toll 0) keeps your points but adds none.
  await post('scores', { device, name: 'Grinder', results: [{ runId: run(), gameId: 'santa-after-hours', nice: 800, naughty: 0, toll: 0 }] });
  const lb3 = await fetch(BASE + '/api/leaderboard?device=' + device).then(r => r.json());
  assert.equal(lb3.place.nice, 1500, 'a clean nightmare adds no nice');
  assert.ok(lb.place.rank >= 1 && lb.place.rank <= lb.place.of);
  const sinner = dev();
  await post('scores', { device: sinner, name: 'Sinner', results: [
    { runId: run(), gameId: 'eula', nice: 0, naughty: 350 },   // one run caps at 500 naughty
    { runId: run(), gameId: 'eula', nice: 0, naughty: 350 }
  ] });
  const lb2 = await fetch(BASE + '/api/leaderboard?device=' + sinner).then(r => r.json());
  assert.equal(lb2.place.list, 'naughty');
  assert.equal(lb2.place.score, -700);
  assert.ok(!lb2.nice.some(p => p.id === sinner), 'one list per player');
});

test('scratch-off: the Confession Booth takes naughty off, within its cap', opts, async () => {
  const device = dev();
  const r = await post('scores', { device, name: 'Booth ' + device.slice(0, 4), results: [
    { runId: run(), gameId: 'eula', nice: 300, naughty: 400 },
    { runId: run(), gameId: 'scratch-off', nice: 12, naughty: 0, toll: 0 },
    { runId: run(), gameId: 'scratch-off', nice: 0, naughty: 0, toll: 50 },
    { runId: run(), gameId: 'scratch-off', nice: 0, naughty: 0, toll: 9999 },   // clamped to 50
    { runId: run(), gameId: 'eula', nice: 0, naughty: 0, toll: 300 }             // only the kiosk can spend naughty
  ] });
  assert.equal(r.body.accepted.length, 5);
  const lb = await fetch(BASE + '/api/leaderboard?device=' + device).then(x => x.json());
  assert.equal(lb.place.nice, 312);
  assert.equal(lb.place.naughty, 300);
  assert.equal(lb.place.score, 12);
});

test('full lists: every player, paged, with your own position', opts, async () => {
  const device = dev();
  await post('scores', { device, name: 'Pager', results: [{ runId: run(), gameId: 'eula', nice: 1, naughty: 0 }] });
  const page1 = await fetch(BASE + '/api/lists?list=nice&page=1&device=' + device).then(r => r.json());
  assert.equal(page1.list, 'nice');
  assert.equal(page1.page, 1);
  assert.ok(page1.per >= 5 && page1.rows.length <= page1.per);
  assert.ok(page1.total >= 1 && page1.pages === Math.max(1, Math.ceil(page1.total / page1.per)));
  assert.ok(page1.rows.every((r, i) => r.rank === i + 1), 'ranks count from 1');
  assert.ok(page1.rows.every((r, i, a) => !i || a[i - 1].score >= r.score), 'highest score first');
  assert.ok(page1.mine && page1.mine.position >= 1, 'your own position comes back');
  const mine = await fetch(`${BASE}/api/lists?list=nice&page=${page1.mine.page}&device=${device}`).then(r => r.json());
  assert.ok(mine.rows.some(r => r.id === device && r.rank === page1.mine.position), 'your page has your row');
  const naughty = await fetch(BASE + '/api/lists?list=naughty&page=999').then(r => r.json());
  assert.equal(naughty.page, naughty.pages, 'a page past the end shows the last page');
  assert.ok(naughty.rows.every(r => r.score < 0 && r.id.length === 8), 'only the naughty side, ids cut short');
  assert.equal(naughty.mine, null);
});

test('game stats: popularity for players, a usage breakdown for the admin', opts, async () => {
  const device = dev(), kiosk = 'scratch-off';
  const before = await fetch(BASE + '/api/stats').then(r => r.json());
  const runs = id => before.games.find(g => g.id === id)?.runs ?? 0;
  const r = await post('scores', { device, name: 'Statsy', results: [
    { runId: run(), gameId: 'fragile', nice: 500, naughty: 50, difficulty: 'got-it', ms: 61000, failed: false },
    { runId: run(), gameId: 'fragile', nice: 0, naughty: 500, difficulty: 'family', ms: 30000, failed: true },
    { runId: run(), gameId: 'fragile', kind: 'quit', difficulty: 'got-it', ms: 12000 },
    { runId: run(), gameId: 'fragile', kind: 'bounce' },
    { runId: run(), gameId: 'fragile', kind: 'practice', nice: 300, naughty: 0, difficulty: 'family', ms: 40000 },
    { runId: run(), gameId: kiosk, kind: 'ticket', detail: { win: true } },
    { runId: run(), gameId: 'santa-after-hours', nice: 400, naughty: 0, toll: 0, detail: { survived: true, catches: 0 } }
  ] });
  assert.equal(r.status, 200);
  assert.equal(r.body.accepted.length, 7);
  const after = await fetch(BASE + '/api/stats').then(r => r.json());
  assert.equal(after.games.find(g => g.id === 'fragile').runs, runs('fragile') + 2, 'only finished runs count as plays');
  assert.ok(after.games.every((g, i, a) => !i || a[i - 1].runs >= g.runs), 'most played first');
  assert.ok(!after.games.some(g => g.id === kiosk || g.id === 'santa-after-hours'), 'kiosk and nightmare have their own lists');
  assert.equal(after.kiosk.tickets, before.kiosk.tickets + 1);
  assert.equal(after.nightmare.runs, before.nightmare.runs + 1);
  assert.equal(after.nightmare.survived, before.nightmare.survived + 1);
  assert.ok(!JSON.stringify(after).includes(device.slice(0, 8)), 'no player ids in public stats');
  // Usage rows never touch the lists: practice points stay off the totals.
  const lb = await fetch(BASE + '/api/leaderboard?device=' + device).then(r => r.json());
  assert.equal(lb.place.nice, 500, 'only the scored run adds nice (a clean nightmare adds none)');
  const admin = await fetch(BASE + '/api/admin/games', { headers: { authorization: 'Bearer ' + TOKEN } }).then(r => r.json());
  const f = admin.games.find(g => g.id === 'fragile');
  assert.ok(f.quits >= 1 && f.bounces >= 1 && f.practice >= 1 && f.failed >= 1);
  assert.ok(f.difficulties.some(d => d.id === 'got-it') && f.medianMs > 0);
  assert.equal((await fetch(BASE + '/api/admin/games')).status, 401);
});

test('admin reset: the book is told, old queued runs are dropped, new ones count', opts, async () => {
  const device = dev(), name = 'Reset ' + device.slice(0, 4);
  const get = () => fetch(BASE + '/api/leaderboard?device=' + device).then(r => r.json());
  let r = await post('scores', { device, name, results: [{ runId: run(), gameId: 'eula', nice: 500, naughty: 100 }] });
  assert.equal(r.body.reset, 0, 'never reset');
  assert.equal((await get()).place.nice, 500);
  await admin('players/' + device, { resetScores: true });
  const lb = await get();
  assert.ok(lb.reset > 0, 'the leaderboard reply carries the reset time');
  assert.equal(lb.place, null, 'no points left on the server');
  // A book that has not seen the reset still has old runs queued: all dropped.
  const old = run();
  r = await post('scores', { device, name, seen: 0, results: [{ runId: old, gameId: 'eula', nice: 400, naughty: 0 }] });
  assert.deepEqual(r.body.accepted, []);
  assert.deepEqual(r.body.rejected, [old]);
  assert.equal(r.body.reset, lb.reset);
  assert.equal((await get()).place, null);
  // Once the book has applied the reset, new runs count again.
  r = await post('scores', { device, name, seen: lb.reset, results: [{ runId: run(), gameId: 'eula', nice: 300, naughty: 0 }] });
  assert.equal(r.body.accepted.length, 1);
  assert.equal((await get()).place.nice, 300);
});

test('totals: every reply the book reads carries the server\'s count for this player', opts, async () => {
  const device = dev(), name = 'Totals ' + device.slice(0, 4);
  const get = () => fetch(BASE + '/api/leaderboard?device=' + device).then(r => r.json());
  assert.equal((await get()).totals, null, 'a player the server has never seen keeps its own numbers');
  let r = await post('scores', { device, name, results: [
    { runId: run(), gameId: 'eula', nice: 600, naughty: 100 },
    { runId: run(), gameId: 'santa-after-hours', nice: 900, naughty: 50, toll: 200 }
  ] });
  assert.deepEqual(r.body.totals, { nice: 400, naughty: 150 }, 'a nightmare only takes its toll off');
  assert.deepEqual((await get()).totals, { nice: 400, naughty: 150 });
  const full = await fetch(BASE + '/api/lists?list=nice&device=' + device).then(r => r.json());
  assert.deepEqual(full.totals, { nice: 400, naughty: 150 });
  // Hidden players are off the lists but their book still gets the truth.
  await admin('players/' + device, { hidden: true });
  assert.deepEqual((await get()).totals, { nice: 400, naughty: 150 });
  await admin('players/' + device, { resetScores: true });
  const lb = await get();
  assert.deepEqual(lb.totals, { nice: 0, naughty: 0 }, 'a reset shows as zero');
  r = await post('scores', { device, name, seen: 0, results: [{ runId: run(), gameId: 'eula', nice: 999, naughty: 0 }] });
  assert.deepEqual(r.body.totals, { nice: 0, naughty: 0 }, 'a stale book cannot push old points back');
});

test('admin delete: players vanish from lists and stats, their book is told to start over', opts, async () => {
  const a = dev(), b = dev(), keep = dev();
  for (const [device, nice] of [[a, 410], [b, 420], [keep, 430]]) {
    await post('scores', { device, name: 'Del ' + device.slice(0, 4), results: [{ runId: run(), gameId: 'eula', nice, naughty: 0 }] });
  }
  const before = await fetch(BASE + '/api/stats').then(r => r.json());
  const eula = g => g.games.find(x => x.id === 'eula').runs;
  assert.equal((await post('admin/players/delete', { ids: [a] })).status, 401, 'token required');
  const r = await admin('players/delete', { ids: [a, b, 'not-an-id'] });
  assert.equal(r.body.removed, 2);
  const { players } = await admin('players?q=Del ');
  assert.ok(!players.some(p => p.id === a || p.id === b), 'gone from the admin list');
  assert.ok(players.some(p => p.id === keep), 'others stay');
  assert.equal(eula(await fetch(BASE + '/api/stats').then(r => r.json())), eula(before) - 2, 'gone from the stats');
  const lb = await fetch(BASE + '/api/leaderboard?device=' + a).then(r => r.json());
  assert.ok(lb.deleted > 0);
  assert.equal(lb.place, null);
  // The deleted book's queued runs are dropped and it is not re-created.
  const old = run();
  const s = await post('scores', { device: a, name: 'Del again', results: [{ runId: old, gameId: 'eula', nice: 400, naughty: 0 }] });
  assert.deepEqual(s.body.rejected, [old]);
  assert.ok(s.body.deleted > 0);
  assert.ok(!(await admin('players?q=' + a)).players.length);
});

test('admin wipe: needs the typed confirmation, removes players, devices start over', opts, async () => {
  const device = dev();
  await post('scores', { device, name: 'WipeElf', results: [{ runId: run(), gameId: 'eula', nice: 500, naughty: 0 }] });
  assert.equal((await admin('wipe', {})).status, 400);
  const r = await admin('wipe', { confirm: 'WIPE' });
  assert.equal(r.status, 200);
  assert.equal(r.body.ran, true);
  const after = await admin('overview');
  assert.equal(after.counts.players, 0);
  assert.ok(after.wipe.doneAt > 0);
  const lb = await fetch(BASE + '/api/leaderboard?device=' + device).then(r => r.json());
  assert.ok(lb.deleted > 0, 'the old device is told to start over');
});

test('admin wipe: scheduled wipes can be switched off, a backup is kept', opts, async () => {
  assert.equal((await admin('wipe/enabled', { enabled: false })).body.enabled, false);
  assert.equal((await admin('overview')).wipe.enabled, false);
  assert.equal((await admin('wipe/enabled', { enabled: true })).body.enabled, true);
  const b = await admin('wipe/backups');
  assert.ok(b.backups.length >= 1 && Array.isArray(b.backups[0].data.players));
});

test('scores: device env is stored and shown in the admin devices view', opts, async () => {
  const device = dev();
  await post('scores', { device, name: 'EnvElf ' + device.slice(0, 4), results: [], env: { ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)', model: 'Pixel 8', evil: 'x' } });
  const r = await admin(`players/${device}/devices`);
  assert.equal(r.devices[0].info.model, 'Pixel 8');
  assert.equal(r.devices[0].info.evil, undefined);
});
