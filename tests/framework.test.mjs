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

import { nightmareFor, nightmareStake, PENALTY } from '../web/src/core/story.js';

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
  // Repeatable: a game that already sent you there can send you again.
  assert.equal(PENALTY.oncePerGame, false);
  assert.equal(nightmareFor(chapter, run(100, 0), g, { penalized: { eula: true } }, 0).reason, 'low score', 'repeatable');
  assert.equal(nightmareFor(chapter, run(900, 30), g, { penalized: { eula: true } }, 990).reason, 'naughty', 'every 500 naughty, again');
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
  // Every ending achievement; The Director's Cut comes from the Deleted Scenes instead.
  assert.equal(Object.keys(p.achievements).length, ACHIEVEMENTS.filter(a => a.id !== 'directors-cut').length);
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
  write(KEYS.device, 'ab'.repeat(16));
  const code = exportSave();
  assert.match(code, /^XG26-/);
  store.clear();
  for (const k of [KEYS.profile, KEYS.progress]) write(k, null);
  write(KEYS.device, 'cd'.repeat(16));
  assert.equal(importSave('not a code'), false);
  assert.equal(importSave(code), true);
  assert.equal(read(KEYS.profile).futureDisplayName, 'Steevn');
  assert.equal(read(KEYS.progress).total.nice, 1200);
  assert.equal(read(KEYS.device), 'ab'.repeat(16), 'the same player on the lists');
  delete globalThis.localStorage;
});

test('nightmare stake: this run or your best, whichever is more, within limits', () => {
  assert.equal(nightmareStake({ nice: 700 }, { nice: 400 }), 700);
  assert.equal(nightmareStake({ quit: true }, { nice: 900 }), 900, 'a quit still has your best at stake');
  assert.equal(nightmareStake({ nice: 0 }, null), PENALTY.minStake, 'never nothing at stake');
  assert.equal(nightmareStake({ nice: 5000 }, null), PENALTY.maxStake);
});

test('every scored game explains its points, and a perfect hardest run is about 1000', () => {
  for (const g of Object.values(GAMES)) {
    assert.ok(typeof g.pointsNice === 'string' && g.pointsNice.length > 2, 'pointsNice missing for ' + g.id);
    assert.ok(typeof g.pointsNaughty === 'string' && g.pointsNaughty.length > 2, 'pointsNaughty missing for ' + g.id);
  }
  // Every game counts in ★ list points directly: no hidden conversion.
  for (const g of Object.values(GAMES)) assert.equal(g.scale, 1, g.id + ' should count in list points (scale 1)');
  // Best runs per difficulty, easiest to hardest, from each game's own point
  // constants (mirrors each game's bestPossible). The hardest is about 1000,
  // and easier settings pay clearly less, so they are not worth farming.
  const best = {
    'cookie-cutter': [[0.9, 1, 120], [1.4, 1.5, 95], [2.1, 2.3, 70]].map(([m, ps, t]) => 400 * m + ps * t),
    'fragile': [[3, 4, 65, 0.18], [5, 3, 55, 0.28], [6, 3, 48, 0.375], [9, 2, 42, 0.51]].map(([c, d, t, m]) => (600 + d * Math.min(6, c) * 15 + 800 + t * 8 + d * 25) * m),
    'grandmas-good-ornaments': [[29, 4, 75, 65], [40, 8, 110, 55], [51, 13, 170, 45], [62, 20, 245, 35]].map(([c, f, b, t]) => (c - f + 2) * 7 + f * 20 + b + t * 1.5),
    'fam-photo': [0.4, 0.6, 0.8, 0.95].map(w => 1050 * w),
    'parallel-parking': [[250, 1.5, 100, 0], [330, 2, 85, 100], [400, 2.5, 75, 200], [450, 3, 65, 350]].map(([p, ps, t, b]) => p + ps * t + b),
    'hidden-find': [[1, 115, 3], [1, 165, 4], [2, 160, 5]].map(([c, p, b]) => (c * p + b * Math.round(p * 0.6)) * 1.25),
    'ornament-pool': [[25, 50], [50, 100], [65, 150], [80, 200]].map(([n, b]) => n * 10 + b),
    'gift-receipt-required': [[4, 75], [6, 100], [8, 140], [10, 170]].map(([p, t]) => p * 48 + (p - 1) * 12 + t * 2.4),
    'carol-skill-issues': [400, 600, 800, 1000],
    'festively-unstable': [400, 600, 800, 1000]
  };
  for (const [id, list] of Object.entries(best)) {
    const top = list.at(-1);
    assert.ok(top >= 950 && top <= 1050, `${id} hardest tops out at ${Math.round(top)}`);
    assert.ok(list[0] <= 0.6 * top, `${id} easiest (${Math.round(list[0])}) pays clearly less than the hardest`);
    assert.ok(list.every((v, i) => !i || v > list[i - 1]), `${id} pays more on each harder setting`);
  }
});

test('badges: a prestige badge for the top 3 of each list, and one per achievement', async () => {
  const { prestigeBadge, achievementBadge, PRESTIGE } = await import('../web/src/art/badges.js');
  const { ACHIEVEMENTS } = await import('../web/src/core/endings.js');
  for (const list of ['nice', 'naughty']) {
    assert.equal(PRESTIGE[list].length, 3);
    const sizes = [1, 2, 3].map(r => Number(prestigeBadge(list, r).match(/width="(\d+)"/)[1]));
    assert.ok(sizes[0] > sizes[1] && sizes[1] > sizes[2], '1st is biggest, then 2nd, then 3rd');
    for (const r of [1, 2, 3]) assert.match(prestigeBadge(list, r), new RegExp(['1st', '2nd', '3rd'][r - 1]), 'rank printed on the badge');
  }
  // Shape, not just colour: Nice is a star rosette, Naughty a hexagon shield.
  assert.notEqual(prestigeBadge('nice', 1).includes('circle cx="50" cy="46" r="30"'), prestigeBadge('naughty', 1).includes('circle cx="50" cy="46" r="30"'));
  const drawn = new Set();
  for (const a of ACHIEVEMENTS) {
    const got = achievementBadge(a.id, true, 56, a.title);
    assert.match(got, /^<svg/);
    assert.ok(!drawn.has(got.replace(/xgb-[a-z]+-\d+/g, '')), 'each achievement has its own drawing: ' + a.id);
    drawn.add(got.replace(/xgb-[a-z]+-\d+/g, ''));
    assert.match(achievementBadge(a.id, false, 56, a.title), /Locked badge/);
  }
});

test('scratch tickets: every prize is a perk the bridge knows, and the kiosk caps match the registry', () => {
  const bridge = readFileSync(new URL('../web/src/bridge.js', import.meta.url), 'utf8');
  const kiosk = readFileSync(new URL('../web/games/scratch-off/index.html', import.meta.url), 'utf8');
  const block = kiosk.slice(kiosk.indexOf('const PRIZES = {'), kiosk.indexOf('const ODDS ='));
  const prizeIds = [...block.matchAll(/id:'([a-z-]+)'/g)].map(m => m[1]);
  const perkBlock = bridge.slice(bridge.indexOf('var PERKS = {'), bridge.indexOf('var TICKET_MIN_CAP'));
  const perkIds = [...perkBlock.matchAll(/'([a-z-]+)': \{ where/g)].map(m => m[1]);
  assert.ok(prizeIds.length >= 5, 'prize table found');
  assert.deepEqual([...prizeIds].sort(), [...perkIds].sort(), 'kiosk prizes and bridge perks are the same set');
  // A perk the game applies itself must be listed by that game.
  const sah = readFileSync(new URL('../web/games/santa-after-hours/game.js', import.meta.url), 'utf8');
  for (const [, id] of perkBlock.matchAll(/'([a-z-]+)': \{ where: '[a-z]+', own: true/g)) assert.ok(sah.includes(`'${id}'`), id + ' is applied by Santa After Hours');
  const g = GAMES['scratch-off'];
  assert.ok(g.hub && g.maxConfession > 0);
  assert.ok(bridge.includes(`'scratch-off': ${g.maxConfession} }`), 'bridge confession cap out of date');
  assert.ok(kiosk.includes('data-game="scratch-off"'), 'kiosk loads the bridge');
});

test('scratch ticket badges: one symbol per kind, titles escaped', async () => {
  const { ticketBadge } = await import('../web/src/art/badges.js');
  const kinds = ['count', 'streak', 'cold', 'nice', 'naughty', 'day', 'swap', 'stamp', 'booth', 'pardon'];
  const seen = new Set(kinds.map(k => ticketBadge(k, true, 56, 'x').replace(/xgb-[a-z]+-\d+/g, '')));
  assert.equal(seen.size, kinds.length);
  assert.match(ticketBadge('count', false, 56, 'x'), /Locked badge/);
  assert.ok(!ticketBadge('count', true, 56, '<img src=x>').includes('<img'));
});

import { EXTRAS, BOOK, isOpen, isExtra, homeIndex } from '../web/src/core/story.js';
test('deleted scenes: registered games, unlocked by their chapter, outside the story order', async () => {
  const { recordScenes } = await import('../web/src/core/endings.js');
  const storyGames = new Set(STORY.map(c => c.game));
  for (const [n, scene] of EXTRAS.entries()) {
    const i = STORY.length + n;
    assert.ok(GAMES[scene.game], scene.id + ' names unknown game ' + scene.game);
    assert.ok(!storyGames.has(scene.game), scene.game + ' is in the story and the deleted scenes');
    assert.ok(STORY.some(c => c.id === scene.after), scene.id + ' unlocks after an unknown chapter');
    assert.ok(!BOOK.slice(0, i).some(c => c.id === scene.id), 'duplicate id ' + scene.id);
    assert.equal(isExtra(i), true);
    assert.equal(isOpen(i, {}), false);
    assert.equal(isOpen(i, { [scene.after]: true }), true);
    assert.equal(STORY[homeIndex(i)].id, scene.after);
  }
  const p = { completed: {} };
  assert.deepEqual(recordScenes(p, EXTRAS).unlocked, []);
  for (const s of EXTRAS) p.completed[s.id] = true;
  assert.deepEqual(recordScenes(p, EXTRAS).unlocked, ['directors-cut']);
  assert.deepEqual(recordScenes(p, EXTRAS).unlocked, [], 'once');
});

test('family cast: every {@role} in the book is a known role, and every role has a part', async () => {
  const { BOOK, GAME_ENDINGS } = await import('../web/src/core/story.js');
  const { CAST, cleanCast, fillCast } = await import('../web/src/core/cast.js');
  const text = JSON.stringify([BOOK, GAME_ENDINGS]);
  const keys = new Set(CAST.map(c => c.key));
  const used = new Map();
  for (const [, key] of text.matchAll(/\{@([a-z]+)(?:\.lc)?\}/g)) {
    assert.ok(keys.has(key), 'unknown cast role {@' + key + '}');
    used.set(key, (used.get(key) || 0) + 1);
  }
  for (const c of CAST) assert.ok((used.get(c.key) || 0) >= 1, c.key + ' never appears in the story');
  assert.equal(new Set(CAST.map(c => c.standIn)).size, CAST.length, 'stand-in names are unique');
  assert.equal(fillCast('Hi {@teammate} and {@nobody}'), 'Hi Holly and {@nobody}');
  assert.equal(fillCast('read by {@narrator.lc}'), 'read by clive');
  assert.deepEqual(cleanCast({ teammate: ' <b>Ann</b> ', nobody: 'x', helper: 5 }), { teammate: 'bAnn/b' });
  assert.deepEqual(cleanCast('junk'), {});
});

test('family cast: private family blocks for the credits', async () => {
  const { cleanCastData, castCards, CAST_KEY, CAST } = await import('../web/src/core/cast.js');
  const { write, remove } = await import('../web/src/core/store.js');
  const data = cleanCastData({
    teammate: 'A', candle: 'B',
    _families: [
      { name: 'The <First> Family', members: ['teammate', 'candle', 'nobody'] },
      { name: 'Second', members: ['teammate'] },          // already placed: block dropped
      { name: '', members: ['helper'] }                   // no name: dropped
    ]
  });
  assert.deepEqual(data._families, [{ name: 'The First Family', members: ['teammate', 'candle'] }]);
  write(CAST_KEY, data);
  const cards = castCards();
  assert.deepEqual(cards[0], { title: 'The First Family', elders: ['B'], kids: ['A'] });
  assert.equal(cards[1].title, 'And also');
  assert.equal(cards[1].elders.length + cards[1].kids.length, CAST.length - 2);
  const { andList } = await import('../web/src/core/cast.js');
  assert.deepEqual(['A', 'A & B', 'A, B & C'], [['A'], ['A', 'B'], ['A', 'B', 'C']].map(andList));
  remove(CAST_KEY);
  assert.deepEqual(castCards().map(c => c.title), ['The Cousins', 'The Aunts and Uncles']);
});

test('glowing buttons: one shared style, linked by the book and the game frame', () => {
  const read = f => readFileSync(new URL('../web/' + f, import.meta.url), 'utf8');
  const css = read('css/glow.css'), html = read('index.html'), bridge = read('src/bridge.js'), shell = read('src/core/shell.js');
  for (const kind of ['kiosk', 'replay']) assert.ok(css.includes(`[data-glow="${kind}"]`), kind + ' glow styled');
  // Told apart by pattern and mark, not hue alone
  assert.match(css, /--glow-style: dashed/); assert.match(css, /--glow-style: double/);
  assert.match(css, /prefers-reduced-motion/); assert.match(css, /data-motion="reduce"/);
  for (const t of [1, 2, 3, 4]) assert.ok(css.includes(`[data-decay-tier="${t}"]`) && css.includes(`:host([data-tier="${t}"])`), 'tier ' + t + ' in both contexts');
  assert.ok(html.indexOf('css/glow.css') > html.indexOf('css/book.css'), 'book links glow.css after book.css');
  assert.match(html, /data-glow="kiosk"[^>]*data-action="open-kiosk"/);
  assert.match(bridge, /'\.\.\/css\/glow\.css'/);
  for (const [action, kind] of [['start', 'next'], ['continue', 'next'], ['play-again', 'replay'], ['scratch-ticket', 'kiosk'], ['free-skip', 'next']])
    assert.ok(bridge.includes(`'data-glow': '${kind}', 'data-action': '${action}'`), action + ' glows as ' + kind);
  assert.ok(!/'data-glow': '[a-z]+', 'data-action': '(leave|exit|stay)'/.test(bridge), 'the honest exit stays plain');
  assert.match(shell, /glow\(\$\('#next'\)/);
  assert.ok(read('sw.js').includes("'css/glow.css'"), 'glow.css cached offline');
});
