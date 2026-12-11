// Unit tests for the framework contract (no browser needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STORY, chapterDecay, isUnlocked } from '../web/src/core/story.js';
import { GAMES } from '../web/src/core/games.js';
import { profileFor } from '../web/src/core/decay.js';
import { filedName } from '../web/src/core/store.js';
import { qrEncode } from '../web/src/core/qr.js';

test('every story chapter points at a registered game', () => {
  const ids = new Set();
  for (const c of STORY) {
    assert.ok(!ids.has(c.id), 'duplicate chapter id ' + c.id);
    ids.add(c.id);
    if (c.game) assert.ok(GAMES[c.game], c.id + ' names unknown game ' + c.game);
    if (c.nightmare) assert.ok(GAMES[c.nightmare]?.nightmare, c.id + ' nightmare must be a nightmare game');
  }
});

test('decay follows story position, so reordering reorders decay', () => {
  assert.equal(chapterDecay(0), 0);
  assert.equal(chapterDecay(STORY.length - 1), 1);
  // Chapters can pin a decay (to hold their place in the full arc); without
  // a pin, decay comes from position.
  const plain = STORY.map(({ decay, ...c }) => c);
  const swapped = [plain[1], plain[0], ...plain.slice(2)];
  assert.equal(chapterDecay(0, swapped), 0);
  assert.ok(chapterDecay(1, swapped) > 0);
  assert.equal(profileFor(0).tier, 0);
  assert.equal(profileFor(1).tier, 4);
});

test('unlocks are sequential in story order', () => {
  assert.equal(isUnlocked(0, {}), true);
  assert.equal(isUnlocked(1, {}), false);
  assert.equal(isUnlocked(1, { [STORY[0].id]: true }), true);
});

test('bridge caps match the registry (worker uses the registry directly)', () => {
  const bridge = readFileSync(new URL('../web/src/bridge.js', import.meta.url), 'utf8');
  for (const g of Object.values(GAMES)) {
    assert.ok(bridge.includes(`'${g.id}': [${g.maxNice}, ${g.maxNaughty}]`), 'bridge caps out of date for ' + g.id);
    assert.ok(bridge.includes(`'${g.id}': ${g.nativePolish}`), 'bridge polish out of date for ' + g.id);
    assert.ok(Number.isFinite(g.scale) && bridge.includes(`'${g.id}': ${g.scale}`), 'bridge scale out of date for ' + g.id);
    assert.ok(g.maxNaughty <= 500, g.id + ' naughty cap is 500 at most');
  }
});

test('mangled names match the EULA certificate', () => {
  assert.equal(filedName('SnowWizard'), 'SnowWizadr');
  assert.equal(filedName('aa'), 'aa-e');
});

test('QR encoder sizes', () => {
  assert.equal(qrEncode('A', 'M').size, 21);
  assert.equal(qrEncode('https://xg26.example.workers.dev/?join=BCDF', 'Q').version, 4);
});

import { nightmareFor, PENALTY } from '../web/src/core/story.js';

test('penalty nightmare triggers', () => {
  const chapter = { id: 'c', game: 'eula' };
  const g = GAMES.eula; // maxNice 1000
  const run = (nice, naughty, extra = {}) => ({ gameId: 'eula', nice, naughty, ...extra });
  assert.equal(nightmareFor(chapter, run(900, 0), g, {}, 0), null);
  assert.equal(nightmareFor(chapter, run(300, 0), g, {}, 0).reason, 'low score');
  assert.equal(nightmareFor(chapter, run(900, 0, { details: { failed: true } }), g, {}, 0).reason, 'failed');
  assert.equal(nightmareFor(chapter, { gameId: 'eula', quit: true }, g, {}, 0).reason, 'quit');
  assert.equal(nightmareFor(chapter, run(900, 30), g, {}, 480).reason, 'naughty');  // 480 -> 510 crosses 500
  assert.equal(nightmareFor(chapter, run(900, 30), g, {}, 510), null);             // 510 -> 540 does not
  assert.equal(nightmareFor(chapter, run(100, 0), g, { penalized: { eula: true } }, 0), null, 'once per game');
  assert.equal(nightmareFor({ ...chapter, penalty: false }, run(100, 0), g, {}, 0), null, 'opt-out chapter');
  assert.equal(nightmareFor(chapter, { gameId: PENALTY.game, nice: 0, naughty: 0 }, g, {}, 0), null, 'never chains itself');
  // The low-score line scales with the chosen difficulty's best possible score.
  assert.equal(nightmareFor(chapter, run(300, 0, { details: { bestPossible: 640 } }), g, {}, 0), null, '300 of 640 is fine');
  assert.equal(nightmareFor(chapter, run(200, 0, { details: { bestPossible: 640 } }), g, {}, 0).reason, 'low score', '200 of 640 is low');
  assert.equal(nightmareFor(chapter, run(300, 0, { details: { bestPossible: 5000 } }), g, {}, 0).reason, 'low score', 'never above the cap');
});

import { finishLoop, outline } from '../web/src/art/cookie.js';

test('cookie cutter loops: closed and big enough, normalised to the board', () => {
  const circle = (r, n = 80, gap = 0) => Array.from({ length: n - gap }, (_, i) => [150 + r * Math.cos(i / n * Math.PI * 2), 150 + r * Math.sin(i / n * Math.PI * 2)]);
  const ok = finishLoop(circle(60));
  assert.equal(ok.ok, true);
  const xs = ok.points.map(p => p[0]);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 182) < 2, 'longest side scaled to 182');
  assert.equal(finishLoop(circle(10)).ok, false, 'too small');
  assert.equal(finishLoop(circle(60, 80, 25)).ok, false, 'open loop');
  assert.ok(outline([[0, 0], [40, 0], [40, 40]]).length > 20);
});

test('nightmare lines: one per visit, then the later lines rotate', async () => {
  const { nightmareLine, PENALTY } = await import('../web/src/core/story.js');
  const first = nightmareLine(1);
  assert.equal(typeof first.line, 'string');
  assert.equal(typeof first.segue, 'string');
  assert.equal(nightmareLine(5).line, PENALTY.lines[4].line);
  const later = PENALTY.later.length;
  assert.equal(nightmareLine(6).line, nightmareLine(6 + later).line.replace(String(6 + later), '6'));
  assert.ok(nightmareLine(9).line.includes('9'), 'the loyalty-card line names the visit');
  for (const id of Object.keys(PENALTY.saw)) assert.equal(typeof PENALTY.saw[id], 'string');
});

test('ending lines: a game can pick its key, else good/poor by score, else any', async () => {
  const { endingKey, endingLine, GAME_ENDINGS } = await import('../web/src/core/story.js');
  const cookie = STORY.find(c => c.game === 'cookie-cutter');
  const g = GAMES['cookie-cutter'];
  assert.equal(endingKey({ nice: 900, details: {} }, g, cookie.endings), 'good');
  assert.equal(endingKey({ nice: 100, details: {} }, g, cookie.endings), 'poor');
  assert.equal(endingKey({ nice: 100, details: { bestPossible: 200 } }, g, cookie.endings), 'good');
  assert.equal(endingKey({ nice: 900, details: { failed: true } }, g, cookie.endings), 'poor');
  const credits = STORY.find(c => c.game === 'credits');
  assert.equal(endingKey({ nice: 0, details: { ending: 'stayed' } }, GAMES.credits, credits.endings), 'stayed');
  assert.equal(endingKey({ nice: 0, details: {} }, GAMES.credits, credits.endings), 'any');
  assert.equal(endingKey({ details: { ending: 'provisional' } }, null, GAME_ENDINGS.eula), 'provisional');
  assert.equal(endingLine({ details: { ending: 'clean' } }, null, GAME_ENDINGS['santa-after-hours'], () => 0), GAME_ENDINGS['santa-after-hours'].clean[0]);
});

test('story pages are text, or { nice, naughty } picked by verdict', () => {
  for (const c of STORY) for (const p of c.pages) {
    if (typeof p === 'string') continue;
    assert.equal(typeof p.nice, 'string', c.id);
    assert.equal(typeof p.naughty, 'string', c.id);
  }
});

test('slang list is generated and complete', () => {
  const src = readFileSync(new URL('../web/src/slang.js', import.meta.url), 'utf8');
  const box = {};
  new Function('window', src)(box);
  assert.ok(Array.isArray(box.XG26_SLANG) && box.XG26_SLANG.length >= 10);
  for (const w of box.XG26_SLANG) { assert.ok(w.term); assert.ok(w.unc); }
});

test('endings: final score against the nice line, and the switch achievements', async () => {
  const { standing, recordEnding, ACHIEVEMENTS, NICE_LINE } = await import('../web/src/core/endings.js');
  assert.equal(NICE_LINE, 0);
  assert.deepEqual(standing({ nice: 900, naughty: 300 }), { nice: 900, naughty: 300, score: 600, onLine: false, verdict: 'nice' });
  assert.equal(standing({ nice: 100, naughty: 300 }).verdict, 'naughty');
  const p = {};
  assert.deepEqual(recordEnding(p, standing({ nice: 0, naughty: 50 }), 1).unlocked, ['coal-connoisseur']);
  assert.deepEqual(recordEnding(p, standing({ nice: 900, naughty: 50 }), 2).unlocked, ['nice-certified', 'turnaround']);
  assert.deepEqual(recordEnding(p, standing({ nice: 900, naughty: 950 }), 3).unlocked, ['relapse']);
  assert.deepEqual(recordEnding(p, standing({ nice: 950, naughty: 950 }), 4).unlocked, ['both-lists', 'ping-pong']);
  assert.deepEqual(p.endings, ['naughty', 'nice', 'naughty', 'nice']);
  assert.equal(Object.keys(p.achievements).length, ACHIEVEMENTS.length);
  assert.deepEqual(recordEnding(p, standing({ nice: 2000, naughty: 0 }), 5).unlocked, [], 'achievements unlock once');
});

import { driftName } from '../web/src/core/store.js';
test('the mangled name slips a little differently each chapter, and stays put on revisits', () => {
  const base = 'Steevn';
  assert.equal(driftName(base, 0, 0), base, 'the EULA chapter shows the filed name');
  const names = Array.from({ length: 11 }, (_, i) => driftName(base, i, i / 10, 'Steven'));
  for (let i = 1; i < names.length; i++) {
    assert.notEqual(names[i], base);
    assert.notEqual(names[i], 'Steven', 'never slips back to the typed name');
    assert.notEqual(names[i], names[i - 1], 'next chapter differs');
    assert.equal(driftName(base, i, i / 10, 'Steven'), names[i], 'same chapter, same spelling');
    assert.ok(names[i].length <= base.length + 9, 'still short and recognisable');
  }
  assert.notEqual(driftName('Mr. Setve', 4, 0.4), driftName('Mr. Steev', 4, 0.4), 'a new filed name brings a new set');
});

test('a save code carries the name, chapters and points to another browser', async () => {
  const store = new Map();
  globalThis.localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const { exportSave, importSave, read, KEYS, write } = await import('../web/src/core/store.js');
  write(KEYS.profile, { username: 'Steven', initials: 'SO', futureDisplayName: 'Steevn' });
  write(KEYS.progress, { completed: { terms: true, 'stave-1': true }, total: { nice: 1200, naughty: 50 } });
  const code = exportSave();
  assert.match(code, /^XG26-/);
  store.clear();
  for (const k of [KEYS.profile, KEYS.progress]) write(k, null);
  assert.equal(importSave('not a code'), false);
  assert.equal(importSave(code), true);
  assert.equal(read(KEYS.profile).futureDisplayName, 'Steevn');
  assert.equal(read(KEYS.progress).total.nice, 1200);
  delete globalThis.localStorage;
});
