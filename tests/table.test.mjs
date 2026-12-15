// Table play: the pure rules (always) and the Room referee (when the Worker
// is running, see api.test.mjs for how to start it).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { split, tally, tableGames, packCookie, accuse, canTrick, MAX_SEATS, SEATS, TRICK_NAUGHTY_CAP, GRINCH_ESCAPE, GRINCH_CAUGHT, GRINCH_CATCH_BONUS } from '../web/src/core/table-rules.js';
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
  assert.deepEqual(ids, ['carol-skill-issues', 'cookie-cutter', 'gift-receipt-required', 'grandmas-good-ornaments', 'hidden-find', 'ornament-pool', 'santas-coming']);
  for (const id of ids) {
    const t = GAMES[id].table;
    assert.deepEqual(t.players, [2, 4]);
    assert.ok(t.difficulties.some(d => d.id === t.difficulty), id + ' default difficulty exists');
    assert.ok(t.modes.every(m => t.twist[m]), id + ' describes each mode');
    assert.ok(t.modes.includes('sabotage') && t.tricks.length >= 2 && t.earn, id + ' has White Elephant Rules tricks');
  }
});

test('table rules: a WebGPU game is on the menu only when every seat can run it', () => {
  assert.ok(tableGames(2).some(g => g.id === 'santas-coming'), 'listed when nothing is known (the guide)');
  assert.ok(tableGames(2, { webgpu: true }).some(g => g.id === 'santas-coming'));
  assert.ok(!tableGames(2, { webgpu: false }).some(g => g.id === 'santas-coming'));
  assert.ok(tableGames(2, { webgpu: false }).some(g => g.id === 'hidden-find'), 'other games stay');
});

test('table rules: a cookie packs small enough for one room message', () => {
  const big = Array.from({ length: 400 }, (_, i) => [150 + 100 * Math.cos(i / 63.66) + 0.123, 150 + 100 * Math.sin(i / 63.66)]);
  const packed = packCookie(big);
  assert.ok(packed.length <= 64 && packed.length >= 8);
  assert.ok(JSON.stringify({ type: 'cookie', points: packed }).length < 2048);
  assert.equal(packCookie([[1, 2]]), null);
});

test('table rules: landed tricks add 25 ◆ each, capped at 200 and inside the game cap', () => {
  const out = split('cookie-cutter', 'sabotage', [{ seat: 0, nice: 500, naughty: 100, landed: 3 }, { seat: 1, nice: 400, naughty: 480, landed: 20 }], 0);
  assert.equal(out.rows[0].naughty, 175);
  assert.equal(out.rows[0].trickNaughty, 75);
  assert.equal(out.rows[1].naughty, 500, 'never over the game’s ◆ cap');
  assert.equal(out.rows[1].trickNaughty, 20);
  assert.equal(split('cookie-cutter', 'sabotage', [{ seat: 0, nice: 0, landed: 50 }, { seat: 1, nice: 0 }], 0).rows[0].trickNaughty, TRICK_NAUGHTY_CAP);
  assert.equal(out.pot, 900, 'tricks never add ★');
});

test('table rules: Secret Grinch payouts, caught or escaped', () => {
  const rows = [{ seat: 0, nice: 600, bestPossible: 1000 }, { seat: 1, nice: 600, bestPossible: 1000 }, { seat: 2, nice: 200, bestPossible: 1000 }];
  const caught = split('gift-receipt-required', 'effort', rows, 0, { grinch: { seat: 2, caught: true } });
  assert.equal(caught.grinchBonus, GRINCH_CATCH_BONUS * 2);
  assert.equal(caught.pot, 1400 + 50 * 3 + 200, 'own scores + bronze tray + catch bonus');
  assert.equal(caught.rows[2].naughty, GRINCH_CAUGHT);
  const escaped = split('gift-receipt-required', 'effort', rows, 0, { grinch: { seat: 2, caught: false } });
  assert.equal(escaped.grinchBonus, 0);
  assert.equal(escaped.rows[2].naughty, GRINCH_ESCAPE);
  assert.deepEqual(escaped.rows.slice(0, 2).map(r => r.naughty), [0, 0]);
  // The vote: caught only when the Grinch alone has the most votes.
  assert.equal(accuse({ 0: 2, 1: 2, 2: 0 }, 2).caught, true);
  assert.equal(accuse({ 0: 1, 1: 2, 2: 0 }, 2).caught, false, 'a tie lets the Grinch get away');
  assert.equal(accuse({}, 2).caught, false);
  assert.ok(canTrick('sabotage', 1, null));
  assert.ok(!canTrick('effort', 1, 2));
  assert.ok(canTrick('effort', 2, 2));
  assert.ok(!canTrick('rivalry', 2, 2));
});

test('table rules: Secret Grinch is on by default for Family Effort with 3 or more, off when most untick it', () => {
  const b = (mode, grinch) => ({ game: 'carol-skill-issues', mode, difficulty: 'medium', grinch });
  assert.equal(tally({ 0: b('effort'), 1: b('effort'), 2: b('effort') }, 3).grinch, true);
  assert.equal(tally({ 0: b('effort', false), 1: b('effort', false), 2: b('effort') }, 3).grinch, false);
  assert.equal(tally({ 0: b('effort', false), 1: b('effort') }, 3).grinch, true, 'a half-and-half split keeps it on');
  assert.equal(tally({ 0: b('effort'), 1: b('effort') }, 2).grinch, false, 'needs 3 players');
  assert.equal(tally({ 0: b('sabotage'), 1: b('sabotage'), 2: b('sabotage') }, 3).grinch, false, 'only in Family Effort');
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

async function tableOf(names, game, mode, ballot = {}) {
  const devices = names.map(() => dev());
  const { code } = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: devices[0] }) }).then(r => r.json());
  const phones = [];
  for (let i = 0; i < names.length; i++) {
    phones.push(seatAt(code, devices[i], names[i]));
    await phones[0].state(s => s.seats.length === i + 1 && s.seats.every(x => x.connected));
  }
  const [host] = phones;
  for (const p of phones) { await p.opened; p.send({ type: 'caps', webgpu: true }); }
  host.send({ type: 'vote-open' });
  await host.state(s => s.phase === 'voting');
  for (const p of phones) p.send({ type: 'vote', game, mode, difficulty: GAMES[game].table.difficulty, ...ballot });
  await host.state(s => s.phase === 'ready');
  for (const p of phones) p.send({ type: 'ready' });
  const playing = await host.state(s => s.phase === 'playing');
  const round = playing.round.id;
  for (const p of phones) p.send({ type: 'loaded', round });
  for (const p of phones) await p.next(m => m.type === 'start');
  const seatOf = {};
  for (const x of playing.seats) seatOf[x.name] = x.seat;
  return { code, phones, round, seatOf, playing };
}

test('room: White Elephant Rules: earn, send, telegraph, bounce, and 25 ◆ per landed trick', live, async () => {
  const { phones: [a, b], round, seatOf } = await tableOf(['Trickster', 'Target'], 'cookie-cutter', 'sabotage');
  await a.next(m => m.type === 'charges' && m.charges === 0 && m.can);
  await new Promise(r => setTimeout(r, 3100));   // the round has started
  a.send({ type: 'trick', target: seatOf.Target, trick: 'flour' });
  assert.match((await a.next(m => m.type === 'error')).error, /No tricks/);
  a.send({ type: 'earn' });
  assert.equal((await a.next(m => m.type === 'charges' && m.earned)).charges, 1);
  a.send({ type: 'earn' });   // too soon after the last one: ignored
  a.send({ type: 'trick', target: seatOf.Target, trick: 'nope' });
  assert.match((await a.next(m => m.type === 'error')).error, /not in this game/);
  a.send({ type: 'trick', target: seatOf.Target, trick: 'flour' });
  const hit = await b.next(m => m.type === 'trick');
  assert.equal(hit.trick.name, 'Flour Cloud');
  assert.equal(hit.from, seatOf.Trickster, 'the sender is shown');
  assert.ok(hit.landsAt - hit.now >= 900, 'telegraphed a second ahead');
  const sent = await a.next(m => m.type === 'charges' && m.sent);
  assert.equal(sent.charges, 0);
  assert.equal(sent.sent.bounced, false);
  // B is guarded now, so B's trick back at A is fine but A's next one at B bounces.
  a.send({ type: 'result', round, nice: 400, naughty: 10, bestPossible: 1000 });
  b.send({ type: 'result', round, nice: 600, naughty: 0, bestPossible: 1000 });
  const res = await a.next(m => m.type === 'results');
  const mine = res.last.rows.find(r => r.name === 'Trickster');
  assert.equal(mine.naughty, 35, 'own 10 + one landed trick');
  assert.equal(mine.tricks.landed, 1);
  assert.equal(res.last.rows.find(r => r.name === 'Target').tricks.got, 1);
  assert.equal(res.last.pot, 1000);
  a.ws.close(); b.ws.close();
});

test('room: a trick at a guarded player bounces back in White Elephant Rules', live, async () => {
  const { phones: [a, b, c], seatOf } = await tableOf(['One', 'Two', 'Three'], 'gift-receipt-required', 'sabotage');
  await new Promise(r => setTimeout(r, 3100));
  a.send({ type: 'earn' }); c.send({ type: 'earn' });
  await a.next(m => m.type === 'charges' && m.earned);
  await c.next(m => m.type === 'charges' && m.earned);
  a.send({ type: 'trick', target: seatOf.Two, trick: 'fog' });
  await b.next(m => m.type === 'trick');
  c.send({ type: 'trick', target: seatOf.Two, trick: 'restock' });
  const back = await c.next(m => m.type === 'trick');
  assert.equal(back.bounced, true, 'it landed on the sender');
  assert.equal((await c.next(m => m.type === 'charges' && m.sent)).sent.bounced, true);
  for (const p of [a, b, c]) p.ws.close();
});

test('room: Secret Grinch: one secret seat with 2 tricks, anonymous, then the accuse vote', live, async () => {
  const { phones, round, seatOf } = await tableOf(['Ann', 'Bo', 'Cy'], 'carol-skill-issues', 'effort');
  const roles = await Promise.all(phones.map(p => p.next(m => m.type === 'charges')));
  const g = roles.findIndex(r => r.grinch);
  assert.ok(g >= 0, 'someone is the Grinch');
  assert.equal(roles.filter(r => r.grinch).length, 1);
  assert.equal(roles[g].charges, 2);
  assert.ok(roles.every((r, i) => i === g || (!r.can && r.charges === 0)), 'nobody else can trick');
  const st = await phones[0].state(s => s.phase === 'playing');
  assert.equal(st.round.grinchOn, true);
  assert.ok(!('grinch' in st.round) && !('charges' in st.round) && !('log' in st.round), 'the public state never says who');
  await new Promise(r => setTimeout(r, 3100));
  const victim = (g + 1) % 3, other = (g + 2) % 3;
  const names = ['Ann', 'Bo', 'Cy'];
  phones[other].send({ type: 'trick', target: seatOf[names[victim]], trick: 'coal' });
  assert.match((await phones[other].next(m => m.type === 'error')).error, /not on/);
  phones[g].send({ type: 'trick', target: seatOf[names[victim]], trick: 'coal' });
  const hit = await phones[victim].next(m => m.type === 'trick');
  assert.equal(hit.from, null, 'the Grinch is anonymous');
  phones[g].send({ type: 'trick', target: seatOf[names[victim]], trick: 'key' });
  assert.match((await phones[g].next(m => m.type === 'error')).error, /just tricked/);
  phones.forEach((p, i) => p.send({ type: 'result', round, nice: i === g ? 300 : 600, naughty: 0, bestPossible: 1000 }));
  const acc = await phones[0].state(s => s.phase === 'accuse');
  assert.deepEqual(acc.round.accuse.seats.sort(), [0, 1, 2]);
  // The two others name the Grinch; the Grinch names someone else.
  phones[victim].send({ type: 'accuse', seat: seatOf[names[g]] });
  phones[other].send({ type: 'accuse', seat: seatOf[names[g]] });
  phones[g].send({ type: 'accuse', seat: seatOf[names[victim]] });
  const res = await phones[0].next(m => m.type === 'results');
  assert.equal(res.last.grinch.caught, true);
  assert.equal(res.last.grinch.name, names[g]);
  assert.equal(res.last.grinchBonus, 200);
  const grinchRow = res.last.rows.find(r => r.name === names[g]);
  assert.equal(grinchRow.naughty, 150 + 25, 'caught, plus one landed trick');
  assert.equal(res.last.pot, 1500 + 100 * 3 + 200, 'own scores + silver tray + catch bonus');
  phones.forEach(p => p.ws.close());
});

test('returns desk: the same deal on every phone, matches and wrong hand-overs', async () => {
  const vm = await import('node:vm');
  const fs = await import('node:fs');
  const ctx = { window: {}, document: undefined };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../web/games/gift-receipt-required/rules.js', import.meta.url), 'utf8') + ';window.ReceiptRules=ReceiptRules;', ctx);
  const R = ctx.window.ReceiptRules;
  const Desk = await import('../web/games/gift-receipt-required/desk.js');
  const a = Desk.deal(R, 1, 12345, [0, 2, 3]), b = Desk.deal(R, 1, 12345, [0, 2, 3]);
  assert.deepEqual(a.cards, b.cards, 'every phone gets the same deal');
  assert.equal(a.cards.length, 12);
  assert.deepEqual([...new Set(a.cards.map(c => c.owner))].sort(), [0, 2, 3]);
  const receipt = a.cards.find(c => c.type === 'receipt');
  const gift = a.cards.find(c => c.type === 'gift' && c.id === receipt.id);
  const wrongGift = a.cards.find(c => c.type === 'gift' && c.id !== receipt.id);
  assert.equal(Desk.apply(a, (receipt.owner + 1) % 4, { k: 'offer', card: receipt.index }), null, 'only the owner can offer it');
  assert.equal(Desk.apply(a, receipt.owner, { k: 'offer', card: receipt.index }), 'offer');
  assert.equal(Desk.apply(a, gift.owner, { k: 'give', card: gift.index, offer: 99 }), null, 'only a receipt on the desk');
  assert.equal(Desk.apply(a, wrongGift.owner, { k: 'give', card: wrongGift.index, offer: receipt.index }), 'wrong');
  assert.equal(a.points, -12);
  assert.equal(Desk.naughtyOf(a, wrongGift.owner), 25);
  assert.equal(Desk.apply(a, gift.owner, { k: 'give', card: gift.index, offer: receipt.index }), 'match');
  assert.equal(a.points, 36);
  assert.equal(Desk.score(a), 36);
  assert.equal(Desk.apply(a, gift.owner, { k: 'give', card: gift.index, offer: receipt.index }), null, 'a matched pair is done');
  Desk.close(a, 40_500, true);
  assert.equal(a.bonus, Math.round(40 * 2.4));
  assert.equal(Desk.bestPossible(R, 1), 6 * 48 + 240);
});

test('room: shared moves are numbered and reach every phone, the sender too', live, async () => {
  const { phones: [a, b], round } = await tableOf(['Desk A', 'Desk B'], 'gift-receipt-required', 'effort');
  await new Promise(r => setTimeout(r, 3100));
  a.send({ type: 'act', data: { k: 'offer', card: 3 } });
  b.send({ type: 'act', data: { k: 'give', card: 5, offer: 3 } });
  const seen = [await a.next(m => m.type === 'act'), await a.next(m => m.type === 'act')];
  const seenB = [await b.next(m => m.type === 'act'), await b.next(m => m.type === 'act')];
  assert.deepEqual(seen.map(m => m.seq), [1, 2]);
  assert.deepEqual(seenB.map(m => [m.seq, m.data.k]), seen.map(m => [m.seq, m.data.k]), 'same order on both phones');
  // A phone that reopens the game gets the moves so far.
  a.send({ type: 'loaded', round });
  const replay = await a.next(m => m.type === 'acts');
  assert.equal(replay.list.length, 2);
  a.ws.close(); b.ws.close();
});

test('room: Pickle Rights: the 🥒 badge goes on the finder\'s seat, once per round, only for its own game', live, async () => {
  const { phones: [a, b], round, seatOf } = await tableOf(['Finder', 'Slow'], 'grandmas-good-ornaments', 'rivalry');
  await new Promise(r => setTimeout(r, 3100));
  a.send({ type: 'act', data: { k: 'claim' } });
  b.send({ type: 'act', data: { k: 'claim' } });
  const first = await b.next(m => m.type === 'act');
  assert.equal(first.from, seatOf.Finder, 'the Room\'s order decides who claimed first');
  a.send({ type: 'result', round, nice: 520, naughty: 0, bestPossible: 700, badge: 'pickle' });
  b.send({ type: 'result', round, nice: 300, naughty: 0, bestPossible: 700, badge: 'pickle' });   // a second badge is ignored
  const res = await a.next(m => m.type === 'results');
  assert.equal(res.last.rows.find(r => r.name === 'Finder').badge, 'pickle');
  assert.equal(res.last.rows.find(r => r.name === 'Slow').badge, null);
  const after = await a.state(s => s.phase === 'results' || s.phase === 'santa');
  assert.deepEqual(after.seats.find(x => x.name === 'Finder').badges, { pickle: 1 });
  assert.equal(after.seats.find(x => x.name === 'Slow').badges, null);
  assert.deepEqual(Object.values(after.tally.players).find(e => e.name === 'Finder').badges, { pickle: 1 });
  a.ws.close(); b.ws.close();
});

test('room: a badge from another game is not counted', live, async () => {
  const { phones: [a, b], round } = await tableOf(['Cook', 'Baker'], 'cookie-cutter', 'rivalry');
  a.send({ type: 'result', round, nice: 500, naughty: 0, bestPossible: 1000, badge: 'pickle' });
  b.send({ type: 'result', round, nice: 400, naughty: 0, bestPossible: 1000 });
  const res = await a.next(m => m.type === 'results');
  assert.ok(res.last.rows.every(r => r.badge === null));
  a.ws.close(); b.ws.close();
});

test('table rules: Clean Sweep is a team mode like Family Effort: team bonus and Secret Grinch', async () => {
  const { isTeam, split, tally, canTrick } = await import('../web/src/core/table-rules.js');
  assert.ok(isTeam('effort') && isTeam('sweep') && !isTeam('rivalry') && !isTeam('sabotage'));
  const rows = [{ seat: 0, nice: 300, naughty: 0, bestPossible: 400 }, { seat: 1, nice: 300, naughty: 0, bestPossible: 400 }];
  assert.ok(split('hidden-find', 'sweep', rows, 0).tier, 'a strong average earns a tray');
  const ballots = { a: { game: 'hidden-find', mode: 'sweep', difficulty: 'cozy' }, b: { game: 'hidden-find', mode: 'sweep', difficulty: 'cozy' }, c: { game: 'hidden-find', mode: 'sweep', difficulty: 'cozy' } };
  assert.equal(tally(ballots, 3).grinch, true);
  assert.ok(canTrick('sweep', 2, 2) && !canTrick('sweep', 1, 2));
});

test('table rules: an ornament packs into one room message, free drawing included', async () => {
  const { packOrnament } = await import('../web/src/core/table-rules.js');
  assert.deepEqual(packOrnament({ shape: 'Bell', color: 'Blue', pattern: 'Solid', accent: 'Holly', at: 5 }), { shape: 'Bell', color: 'Blue', pattern: 'Solid', accent: 'Holly' });
  assert.equal(packOrnament({ shape: 'Cube', color: 'Blue', pattern: 'Solid', accent: 'Holly' }), null);
  const strokes = Array.from({ length: 40 }, (_, i) => Array.from({ length: 200 }, (_, j) => [-Math.abs(Math.sin(i + j)) - .1234, -Math.abs(Math.cos(i * j)) - .1234]));
  const big = packOrnament({ shape: 'Star', color: 'Gold', pattern: 'Free Draw', accent: 'Bow', strokes });
  assert.ok(JSON.stringify({ type: 'ornament', design: big }).length < 2048, 'fits the 2 KB message limit');
  assert.ok(big.strokes.reduce((n, s) => n + s.length, 0) <= 100);
});

test('room: Lost in the Tinsel gets everyone\'s ornament at the table, and Clean Sweep plays as a team', live, async () => {
  const devices = [dev(), dev()];
  const { code } = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: devices[0] }) }).then(r => r.json());
  const a = seatAt(code, devices[0], 'Ornie'), b = seatAt(code, devices[1], 'Plain');
  await a.state(s => s.seats.length === 2 && s.seats.every(x => x.connected));
  await b.state(s => s.seats.length === 2);
  a.send({ type: 'ornament', design: { shape: 'Star', color: 'Gold', pattern: 'Zig-Zag', accent: 'Bow' } });
  b.send({ type: 'ornament', design: { shape: 'Nope' } });   // invalid: no ornament, a stand-in is drawn instead
  await new Promise(r => setTimeout(r, 200));
  a.send({ type: 'vote-open' });
  await a.state(s => s.phase === 'voting');
  for (const p of [a, b]) p.send({ type: 'vote', game: 'hidden-find', mode: 'sweep', difficulty: 'cozy' });
  const ready = await a.state(s => s.phase === 'ready');
  const seatOf = Object.fromEntries(ready.seats.map(x => [x.name, x.seat]));
  assert.equal(ready.round.mode, 'sweep');
  assert.deepEqual(ready.round.ornaments, { [seatOf.Ornie]: { shape: 'Star', color: 'Gold', pattern: 'Zig-Zag', accent: 'Bow' } });
  for (const p of [a, b]) p.send({ type: 'ready' });
  const playing = await a.state(s => s.phase === 'playing');
  for (const p of [a, b]) p.send({ type: 'loaded', round: playing.round.id });
  for (const p of [a, b]) await p.next(m => m.type === 'start');
  a.send({ type: 'result', round: playing.round.id, nice: 380, naughty: 0, bestPossible: 380 });
  b.send({ type: 'result', round: playing.round.id, nice: 370, naughty: 40, bestPossible: 380 });
  const res = await a.next(m => m.type === 'results');
  assert.ok(res.last.tier, 'the team gets a tray');
  a.ws.close(); b.ws.close();
});

test('room: Santa\'s Coming needs WebGPU on every seat, and positions are relayed but never stored', live, async () => {
  // One phone without WebGPU: the game is left off the menu.
  const devices = [dev(), dev()];
  const { code } = await fetch(BASE + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device: devices[0] }) }).then(r => r.json());
  const x = seatAt(code, devices[0], 'Gpu A'); await x.state(s => s.seats.length === 1);
  const y = seatAt(code, devices[1], 'Gpu B'); await x.state(s => s.seats.length === 2 && s.seats.every(q => q.connected)); await x.opened; await y.opened;
  x.send({ type: 'caps', webgpu: true }); y.send({ type: 'caps', webgpu: false });
  await x.state(s => s.seats.some(q => q.webgpu === false));
  x.send({ type: 'vote-open' });
  const vote = await x.state(s => s.phase === 'voting');
  assert.ok(!vote.vote.games.includes('santas-coming'));
  x.ws.close(); y.ws.close();

  const { phones: [a, b], round, seatOf } = await tableOf(['Elf A', 'Elf B'], 'santas-coming', 'rivalry');
  await new Promise(r => setTimeout(r, 3100));
  a.send({ type: 'pos', d: { r: 0, x: 1.5, z: -2, y: 0.4, sp: 1 } });
  const got = await b.next(m => m.type === 'pos');
  assert.equal(got.from, seatOf['Elf A']);
  assert.equal(got.round, round);
  assert.deepEqual(got.d, { r: 0, x: 1.5, z: -2, y: 0.4, sp: 1 });
  await new Promise(r => setTimeout(r, 300));
  assert.ok(!a.inbox.some(m => m.type === 'pos'), 'not echoed to the sender');
  // A burst of positions doesn't use up the move bucket.
  for (let i = 0; i < 12; i++) a.send({ type: 'pos', d: { r: 0, x: i, z: 0, y: 0 } });
  a.send({ type: 'act', data: { k: 'bell', room: 2, c: 0, m: 10 } });
  const act = await a.next(m => m.type === 'act');
  assert.equal(act.data.k, 'bell');
  // Positions are not kept: a phone that reopens gets only the moves.
  b.send({ type: 'loaded', round });
  const replay = await b.next(m => m.type === 'acts');
  assert.deepEqual(replay.list.map(m => m.data.k), ['bell']);
  a.ws.close(); b.ws.close();
});

test('room: Santa Cam relays the hallway to the watchers, charges them 25 ◆ a meddle, and files it', live, async () => {
  const { phones: [a, b], round, seatOf } = await tableOf(['Cam A', 'Cam B'], 'gift-receipt-required', 'rivalry');
  await new Promise(r => setTimeout(r, 3100));
  a.send({ type: 'result', round, nice: 300, naughty: 0, bestPossible: 1000 });
  b.send({ type: 'result', round, nice: 700, naughty: 0, bestPossible: 1000 });
  const st = await b.state(s => s.phase === 'santa');
  assert.deepEqual(st.santa.seats, [seatOf['Cam A']]);
  // The player in Santa After Hours sends the hallway; the watcher gets it.
  a.send({ type: 'cam', d: { px: 0.5, pz: -3, sx: 1, sz: 2, t: 4 } });
  const seen = await b.next(m => m.type === 'cam');
  assert.equal(seen.from, seatOf['Cam A']);
  assert.equal(seen.d.pz, -3);
  // The player can't meddle in their own trip; the watcher can, once per 10 s.
  b.send({ type: 'cam-act', kind: 'bell', target: seatOf['Cam A'], x: 9, z: 4 });
  const act = await a.next(m => m.type === 'cam-act');
  assert.deepEqual([act.kind, act.from, act.x, act.z], ['bell', seatOf['Cam B'], 2.3, 4]);
  const paid = await b.state(s => s.santa?.fees?.[seatOf['Cam B']] === 25);
  assert.equal(paid.santa.fees[seatOf['Cam B']], 25);
  b.send({ type: 'cam-act', kind: 'distract', target: seatOf['Cam A'] });
  const slow = await b.next(m => m.type === 'error');
  assert.match(slow.error, /10 seconds/);
  // The trip ends: back to results.
  a.send({ type: 'santa-done' });
  await b.state(s => s.phase === 'results');
  a.ws.close(); b.ws.close();
});

test('room: Ornament Sorting Arena relays the pit snapshot, never stored, and allows more moves', live, async () => {
  const { phones: [a, b], round, seatOf } = await tableOf(['Pit A', 'Pit B'], 'ornament-pool', 'rivalry');
  await new Promise(r => setTimeout(r, 3100));
  const d = { b: Array.from({ length: 40 * 7 }, (_, i) => i - 100) };
  a.send({ type: 'pit', d });
  const got = await b.next(m => m.type === 'pit');
  assert.equal(got.from, seatOf['Pit A']);
  assert.equal(got.round, round);
  assert.deepEqual(got.d, d);
  await new Promise(r => setTimeout(r, 300));
  assert.ok(!a.inbox.some(m => m.type === 'pit'), 'not echoed to the sender');
  // A long round of moves goes past the usual 800.
  assert.ok(GAMES['ornament-pool'].table.maxActs > 800);
  b.send({ type: 'loaded', round });
  const replay = await b.next(m => m.type === 'acts' || m.type === 'start', 4000).catch(() => null);
  assert.ok(!replay || replay.type !== 'acts' || replay.list.every(x => !x.data.b), 'snapshots are not replayed');
  a.ws.close(); b.ws.close();
});
