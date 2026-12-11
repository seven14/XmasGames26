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
  const swapped = [STORY[1], STORY[0], ...STORY.slice(2)];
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
  assert.equal(nightmareFor(chapter, run(900, 30), g, {}, 80).reason, 'naughty');   // 80 -> 110 crosses 100
  assert.equal(nightmareFor(chapter, run(900, 30), g, {}, 110), null);             // 110 -> 140 does not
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
