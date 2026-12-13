// Table play: the pure rules (always) and the Room referee (when the Worker
// is running, see api.test.mjs for how to start it).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { split, tally, tableGames, packCookie, MAX_SEATS, SEATS } from '../web/src/core/table-rules.js';
import { GAMES } from '../web/src/core/games.js';

test('table rules: the pot is split evenly and the host gets the leftover', () => {
  const rows = [{ seat: 0, nice: 820 }, { seat: 1, nice: 610 }, { seat: 2, nice: 455 }, { seat: 3, nice: 300 }];
  const out = split('cookie-cutter', 'rivalry', rows, 2);
  assert.equal(out.pot, 2185);
  assert.equal(out.share, 546);
  assert.equal(out.leftover, 1);
  assert.deepEqual(out.rows.map(r => r.share), [546, 546, 547, 546]);
  assert.deepEqual(out.rows.map(r => r.place), [1, 2, 3, 4]);
  assert.equal(out.rows.reduce((s, r) => s + r.share, 0), out.pot, 'nothing lost or made up');
});

test('table rules: naughty is never split, walkouts put 0 in the pot, ties share a place', () => {
  const out = split('cookie-cutter', 'rivalry', [
    { seat: 0, nice: 500, naughty: 200 }, { seat: 1, nice: 500, naughty: 0 }, { seat: 2, walkout: true, nice: 900, naughty: 50 }
  ], 0, { santa: true });
  assert.equal(out.pot, 1000);
  assert.deepEqual(out.rows.map(r => r.naughty), [200, 0, 50]);
  assert.deepEqual(out.rows.map(r => r.place), [1, 1, 3]);
  assert.deepEqual(out.rows.map(r => r.lowest), [false, false, true], 'the walkout is the lowest score');
  assert.equal(out.rows[0].share, 334, 'host gets the leftover 1');
});

test('table rules: lowest score is only marked when Santa is on; ties all go', () => {
  const rows = [{ seat: 0, nice: 100 }, { seat: 1, nice: 100 }, { seat: 2, nice: 400 }];
  assert.ok(split('gift-receipt-required', 'rivalry', rows, 0).rows.every(r => !r.lowest));
  assert.deepEqual(split('gift-receipt-required', 'rivalry', rows, 0, { santa: true }).rows.map(r => r.lowest), [true, true, false]);
});

test('table rules: Family Effort adds a team bonus by average, and shares stay under the cap', () => {
  const rows = [{ seat: 0, nice: 900, bestPossible: 1000 }, { seat: 1, nice: 600, bestPossible: 1000 }];
  const out = split('cookie-cutter', 'effort', rows, 0);
  assert.equal(out.tier.id, 'gold');
  assert.equal(out.bonus, 300);
  assert.equal(out.pot, 1800);
  assert.equal(out.share, 900);
  const capped = split('cookie-cutter', 'effort', [{ seat: 0, nice: 1000, bestPossible: 1000 }, { seat: 1, nice: 1000, bestPossible: 1000 }], 0);
  assert.ok(capped.rows.every(r => r.share <= GAMES['cookie-cutter'].maxNice));
  const weak = split('cookie-cutter', 'effort', [{ seat: 0, nice: 100, bestPossible: 1000 }, { seat: 1, nice: 100, bestPossible: 1000 }], 0);
  assert.equal(weak.tier, null);
});

test('table rules: the vote picks the most votes, breaks ties at random, and says it was a tie', () => {
  const ballots = { 0: { game: 'carol-skill-issues', mode: 'effort', difficulty: 'hard' }, 1: { game: 'carol-skill-issues', mode: 'rivalry', difficulty: 'hard' }, 2: { game: 'cookie-cutter', mode: 'rivalry', difficulty: 'gentle' } };
  const pick = tally(ballots, 3, () => 0);
  assert.equal(pick.game, 'carol-skill-issues');
  assert.equal(pick.difficulty, 'hard');
  assert.equal(pick.mode, 'rivalry', 'rivalry has two votes in all');
  assert.equal(pick.ties.game, null);
  const split2 = tally({ 0: { game: 'carol-skill-issues' }, 1: { game: 'cookie-cutter' } }, 2, () => 0.99);
  assert.deepEqual(split2.ties.game.sort(), ['carol-skill-issues', 'cookie-cutter']);
  assert.ok(['carol-skill-issues', 'cookie-cutter'].includes(split2.game));
  assert.equal(tally({}, 3), null);
  assert.equal(tally({ 0: { game: 'eula' } }, 3), null, 'only table games count');
});

test('table rules: four seats, each with its own shape; every table game is registered for 2 to 4', () => {
  assert.equal(MAX_SEATS, 4);
  assert.equal(new Set(SEATS.map(s => s.shape)).size, 4);
  const ids = tableGames(4).map(g => g.id).sort();
  assert.deepEqual(ids, ['carol-skill-issues', 'cookie-cutter', 'gift-receipt-required']);
  for (const id of ids) {
    const t = GAMES[id].table;
    assert.deepEqual(t.players, [2, 4]);
    assert.ok(t.difficulties.some(d => d.id === t.difficulty), id + ' default difficulty exists');
    assert.ok(t.modes.every(m => t.twist[m]), id + ' describes each mode');
  }
});

test('table rules: a cookie packs small enough for one room message', () => {
  const big = Array.from({ length: 400 }, (_, i) => [150 + 100 * Math.cos(i / 63.66) + 0.123, 150 + 100 * Math.sin(i / 63.66)]);
  const packed = packCookie(big);
  assert.ok(packed.length <= 64 && packed.length >= 8);
  assert.ok(JSON.stringify({ type: 'cookie', points: packed }).length < 2048);
  assert.equal(packCookie([[1, 2]]), null);
});

// ---------- the Room, live ----------
const BASE = process.env.XG26_URL || 'http://127.0.0.1:8787';
const up = await fetch(BASE + '/api/health').then(r => r.ok, () => false);
const live = { skip: up ? false : 'Worker not running at ' + BASE };
const dev = () => randomBytes(16).toString('hex');
const open = [];
after(() => { for (const ws of open) try { ws.close(); } catch (_) {} });

function seatAt(code, device, name) {
  const url = new URL(BASE.replace(/^http/, 'ws') + '/api/rooms/' + code + '/ws');
  url.searchParams.set('device', device);
  url.searchParams.set('name', name);
  const ws = new WebSocket(url);
  open.push(ws);
  const inbox = [];
  const waiters = [];
  ws.onmessage = e => {
    const msg = JSON.parse(e.data);
    inbox.push(msg);
    for (const w of waiters.slice()) if (w.test(msg)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(msg); }
  };
  const next = (test, ms = 4000) => {
    const found = inbox.find(test);
    if (found) { inbox.splice(inbox.indexOf(found), 1); return Promise.resolve(found); }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); reject(new Error(name + ' never got: ' + test)); }, ms);
      const w = { test, resolve: m => { clearTimeout(timer); inbox.splice(inbox.indexOf(m), 1); resolve(m); } };
      waiters.push(w);
    });
  };
  const state = (pred, ms) => next(m => (m.type === 'state' || m.type === 'welcome') && pred(m.state), ms).then(m => m.state);
  const send = m => ws.send(JSON.stringify(m));
  const opened = new Promise(r => { ws.onopen = r; });
  return { ws, next, state, send, opened, inbox };
}

test('room: four seats, vote, play, split, filed on the lists; a fifth phone is turned away', live, async () => {
  const devices = [dev(), dev(), dev(), dev(), dev()];
  const { code } = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: devices[0] }) }).then(r => r.json());
  assert.match(code, /^[A-Z]{4}$/);
  const host = seatAt(code, devices[0], 'Host Elf');
  await host.state(s => s.seats.length === 1);
  const a = seatAt(code, devices[1], 'Elf A'), b = seatAt(code, devices[2], 'Elf B'), c = seatAt(code, devices[3], 'Elf C');
  await host.state(s => s.seats.length === 4 && s.seats.every(x => x.connected));
  const st = await c.state(s => s.seats.length === 4);
  assert.equal(st.seats.find(x => x.host).name, 'Host Elf');
  assert.deepEqual(st.seats.map(x => x.seat), [0, 1, 2, 3]);

  const fifth = seatAt(code, devices[4], 'Too Many');
  const refused = await fifth.next(m => m.type === 'error');
  assert.match(refused.error, /full/);

  // Only the host opens the vote.
  a.send({ type: 'vote-open' });
  assert.match((await a.next(m => m.type === 'error')).error, /host/);
  host.send({ type: 'options', santa: true });
  host.send({ type: 'vote-open' });
  await host.state(s => s.phase === 'voting');
  for (const p of [host, a, b, c]) p.send({ type: 'vote', game: 'cookie-cutter', mode: 'rivalry', difficulty: 'hard' });
  const ready = await host.state(s => s.phase === 'ready');
  assert.equal(ready.round.game, 'cookie-cutter');
  assert.equal(ready.round.difficulty, 'hard');
  for (const p of [host, a, b, c]) p.send({ type: 'ready' });
  const playing = await host.state(s => s.phase === 'playing');
  const round = playing.round.id;
  for (const p of [host, a, b, c]) p.send({ type: 'loaded', round });
  const start = await a.next(m => m.type === 'start');
  assert.ok(start.startAt > start.now - 100, 'starts in the future');

  // Over the cap is refused and not counted.
  a.send({ type: 'result', round, nice: 5000, naughty: 0 });
  assert.match((await a.next(m => m.type === 'error')).error, /limit/);
  host.send({ type: 'result', round, nice: 820, naughty: 50, bestPossible: 1000 });
  a.send({ type: 'result', round, nice: 610, naughty: 0, bestPossible: 1000 });
  b.send({ type: 'result', round, nice: 455, naughty: 100, bestPossible: 1000 });
  c.send({ type: 'walkout', round });
  const res = await b.next(m => m.type === 'results');
  assert.equal(res.last.pot, 1885);
  const byName = Object.fromEntries(res.last.rows.map(r => [r.name, r]));
  assert.equal(byName['Host Elf'].share, 472, 'host gets the leftover');
  assert.equal(byName['Elf A'].share, 471);
  assert.equal(byName['Elf B'].naughty, 100, 'naughty stays personal');
  assert.equal(byName['Elf C'].lowest, true, 'walkout is lowest');
  const after = await host.state(s => s.phase === 'santa');
  const seatOf = n => after.seats.find(x => x.name === n).seat;
  assert.deepEqual(after.santa.seats, [seatOf('Elf C')]);

  // Next vote waits for Santa; the trip ends with santa-done.
  host.send({ type: 'vote-open' });
  assert.match((await host.next(m => m.type === 'error')).error, /Santa/);
  c.send({ type: 'santa-done' });
  await host.state(s => s.phase === 'results');

  // The shares are on the lists.
  await new Promise(r => setTimeout(r, 300));
  const lb = await fetch(BASE + '/api/leaderboard?device=' + devices[1]).then(r => r.json());
  assert.equal(lb.place.nice, 471);

  // Kick: once per game, and the kicked phone can't sit back down until the next vote.
  host.send({ type: 'kick', seat: seatOf('Elf B') });
  assert.equal((await b.next(m => m.type === 'kicked')).type, 'kicked');
  const back = seatAt(code, devices[2], 'Elf B');
  assert.match((await back.next(m => m.type === 'error')).error, /removed/);
  host.send({ type: 'kick', seat: seatOf('Elf A') });
  assert.match((await host.next(m => m.type === 'error')).error, /kick/);
  for (const p of [host, a, c, fifth, back]) p.ws.close();
});

test('room: host pause reaches every phone', live, async () => {
  const devices = [dev(), dev()];
  const { code } = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: devices[0] }) }).then(r => r.json());
  const host = seatAt(code, devices[0], 'Pauser'), a = seatAt(code, devices[1], 'Player');
  await host.state(s => s.seats.length === 2 && s.seats.every(x => x.connected));
  host.send({ type: 'vote-open' });
  await host.state(s => s.phase === 'voting');
  for (const p of [host, a]) p.send({ type: 'vote', game: 'gift-receipt-required', mode: 'effort', difficulty: 'store-credit-only' });
  await host.state(s => s.phase === 'ready');
  for (const p of [host, a]) p.send({ type: 'ready' });
  const playing = await host.state(s => s.phase === 'playing');
  for (const p of [host, a]) p.send({ type: 'loaded', round: playing.round.id });
  await a.next(m => m.type === 'start');
  a.send({ type: 'pause' });
  assert.match((await a.next(m => m.type === 'error')).error, /host/);
  host.send({ type: 'pause' });
  assert.equal((await a.next(m => m.type === 'pause')).type, 'pause');
  host.send({ type: 'resume' });
  assert.equal((await a.next(m => m.type === 'resume')).type, 'resume');
  host.ws.close(); a.ws.close();
});
