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
