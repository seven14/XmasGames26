// Gift Receipt Required, single player. Rules and art in rules.js; see index.html.

import { XAudio } from '../../src/core/audio.js';
import { profileFor } from '../../src/core/decay.js';

const R = window.ReceiptRules;
const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
const info = XG?.context || { decay: 0, settings: {} };
const look = profileFor(info.decay || 0, info.nativePolish);
const xa = new XAudio({ decay: look.decay, muted: !!info.settings?.muted, musicVolume: 0 });
XG?.on('mute', m => xa.setMuted(m));
let reduced = !!info.settings?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
XG?.on('motion', r => { reduced = r; });

const IDS = ['gift-receipt-enclosed', 'store-credit-only', 'manager-override', 'you-bought-this-where'];
// Naughty: 50 per miss past the free ones (one free miss per pair).
const NAUGHTY = { perExcess: 50, cap: 500 };
const bestPossible = level => { const [, pairs, , seconds] = R.levels[level], P = R.defaults; return Math.round(pairs * P.base + (pairs - 1) * P.streak + seconds * P.speed); };

const root = document.getElementById('receipt-game');
const q = s => root.querySelector(s), ui = s => q('[data-ui="' + s + '"]');
const board = ui('board');
const art = Object.fromEntries(R.gifts.map(g => [g.id, giftImage(g)]));
drawShop(q('canvas'));
for (const [i, x] of [5, 14, 22, 30, 68, 74, 81, 90, 96].entries()) {
  const light = document.createElement('i'); light.className = 'grr-glint';
  light.style.cssText = '--x:' + x + '%;--y:' + (15 + ((i * 3) % 7)) + '%;--delay:' + (-i * .37) + 's';
  q('[data-scene="twinkle-lights"]').append(light);
}

let game = null, pauseAt = null, notice = '', lastSwap = null, lastOutcome = '', lastAttempts = 0, reported = false, levelIndex = 1;
const write = (el, value) => { if (el.textContent !== String(value)) el.textContent = value; };
const excess = g => Math.max(0, g.misses - g.deck.length / 2);
const naughty = g => Math.min(NAUGHTY.cap, excess(g) * NAUGHTY.perExcess);

// At a table every phone gets the same deal from the table's seed
// (XG26.context.table, see src/core/table.js).
const table = info.table || null;
function config(level) {
  const seed = table ? table.seed >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0];
  return { seed, level, seconds: R.levels[level][3], points: R.defaults, scripted: level === 3, id: 'solo-' + Date.now() + '-' + seed };
}
function start(id) {
  levelIndex = Math.max(0, IDS.indexOf(id));
  game = R.create(config(levelIndex), Date.now());
  pauseAt = null; notice = ''; lastSwap = null; lastOutcome = ''; lastAttempts = 0; reported = false;
  board.replaceChildren();
  board.style.setProperty('--cols', R.levels[levelIndex][2]);
  board.style.setProperty('--rows', Math.ceil(R.levels[levelIndex][1] * 2 / R.levels[levelIndex][2]));
  game.deck.forEach((_, i) => {
    const card = document.createElement('button');
    card.type = 'button'; card.className = 'grr-card'; card.dataset.ui = 'card'; card.dataset.slotId = String(i);
    card.addEventListener('click', () => choose(i));
    board.append(card);
  });
  XG?.newRun?.();
  XG?.emit('score', { nice: 0, naughty: 0 });
  paint(Date.now());
}
function choose(i) {
  if (!game || pauseAt != null || board.children[i]?.getAttribute('aria-disabled') === 'true') return;
  xa.unlock();
  notice = '';
  const before = game.streak;
  R.flip(game, i, Date.now());
  // White Elephant Rules: every 3 matches in a row earns a trick.
  if (table && game.streak > before && game.streak % 3 === 0) XG?.earn?.();
  paint(Date.now());
}
// Tricks sent at this phone (bridge.js). Fogged Glasses is done by the
// frame for every game; Restock swaps two face-down cards at the next safe
// moment, marked the same way as a Price Check.
function onTrick({ id }) {
  if (!game || game.end != null) return;
  if (id === 'restock') { game.queued = true; notice = 'Restock! Two cards just swapped places. Follow the marked cards.'; }
}
function paint(now) {
  const g = R.view(game);
  const seconds = Math.max(0, Math.ceil((g.deadline - (g.end ?? now)) / 1000));
  write(ui('timer'), seconds + 's');
  q('#clock-box').classList.toggle('low', seconds <= 10 && g.end == null);
  write(ui('score'), g.score); write(ui('streak'), g.streak);
  write(ui('pair-count'), g.pairs + '/' + (g.deck.length / 2));
  const allowance = g.deck.length / 2;
  write(ui('miss-count'), g.misses + ' misses · ' + Math.max(0, allowance - g.misses) + ' free left');
  const locked = now < g.lockedUntil || g.end != null || pauseAt != null;
  g.deck.forEach((c, i) => {
    const el = board.children[i];
    el.setAttribute('aria-disabled', String(locked || c.state !== 'down'));
    const signature = c.state + ':' + (c.id || '') + ':' + (c.type || '');
    if (el.dataset.signature === signature) return;
    el.dataset.signature = signature; el.dataset.state = c.state;
    const gift = R.gifts.find(item => item.id === c.id);
    if (!gift) { el.innerHTML = '<span class="grr-back" aria-hidden="true">↶</span>'; el.setAttribute('aria-label', 'Card ' + (i + 1) + ', face down'); }
    else if (c.type === 'receipt') {
      const face = document.createElement('span'); face.className = 'grr-receipt';
      const head = document.createElement('small'); head.textContent = 'RECEIPT';
      face.append(head, gift.clue); el.replaceChildren(face);
      el.setAttribute('aria-label', 'Card ' + (i + 1) + ', receipt: ' + gift.clue + (c.state === 'matched' ? ', accepted' : ''));
    } else {
      const img = new Image(); img.className = 'grr-gift'; img.alt = gift.name; img.src = art[gift.id]; el.replaceChildren(img);
      el.setAttribute('aria-label', 'Card ' + (i + 1) + ', gift: ' + gift.name + (c.state === 'matched' ? ', accepted' : ''));
    }
  });
  if (g.swap && lastSwap !== g.swap.at) { lastSwap = g.swap.at; if (now - g.swap.at < 1600) animateSwap(g.swap); }
  // Sound and score chip once per resolved attempt.
  if (g.attempts !== lastAttempts) {
    lastAttempts = g.attempts;
    if (g.outcome === 'match') xa.cue('success'); else if (g.outcome === 'miss') xa.cue('buzzer', 1);
    XG?.emit('score', { nice: g.score, naughty: naughty(g) });
  }
  write(ui('feedback'), ({ match: '✓ ACCEPTED', miss: '✗ DENIED', price: '⇄ CLERK SWAP' }[g.outcome] || 'RETURNS DESK'));
  write(ui('clerk-line'), notice || g.notice);
  if (g.end != null && !reported) { reported = true; finish(g); }
}
function animateSwap({ a, b }) {
  const first = board.children[a], second = board.children[b];
  const ra = first.getBoundingClientRect(), rb = second.getBoundingClientRect();
  [first, second].forEach((el, i) => {
    el.dataset.swap = i ? 'B to A' : 'A to B';
    el.dataset.swapLabel = i ? 'B → A' : 'A → B';
    if (!reduced) {
      const d = i ? -1 : 1, dx = (rb.left - ra.left) * d, dy = (rb.top - ra.top) * d;
      el.animate([{ transform: 'translate(0,0)', zIndex: 4 }, { transform: 'translate(' + dx / 2 + 'px,' + (dy / 2 - 11 * d) + 'px)', zIndex: 4 }, { transform: 'translate(' + dx + 'px,' + dy + 'px)', zIndex: 4 }], { duration: 760, easing: 'ease-in-out' });
    }
  });
  notice = 'Cards ' + (a + 1) + ' and ' + (b + 1) + ' trade places.';
  setTimeout(() => { [first, second].forEach(el => { delete el.dataset.swap; delete el.dataset.swapLabel; }); notice = ''; }, 920);
}
function finish(g) {
  const allowance = g.deck.length / 2;
  XG?.end({
    nice: g.score,
    naughty: naughty(g),
    title: g.cleared ? 'Board cleared' : 'Lane closed',
    summary: g.cleared ? 'Every receipt matched to its gift. The clerk is visibly disappointed.' : 'The returns desk is closed. Please take a number and come back on December 26th of next year.',
    lines: [
      ['Pairs', g.pairs + ' × 100 = ' + g.basePoints],
      ['Streak bonus', String(g.streakPoints)],
      ['Speed bonus', String(g.bonus)],
      ['Excess misses', excess(g) + ' × −25 = −' + g.missedPoints],
      ['★ Nice points', String(g.score)],
      ['Misses', g.misses + ' (' + allowance + ' free)']
    ],
    details: { gameId: 'gift-receipt-required', difficulty: IDS[g.level], outcome: g.cleared ? 'cleared' : 'timeout', failed: !g.cleared,
      pairs: g.pairs, misses: g.misses, streakPoints: g.streakPoints, bonus: g.bonus, missedPoints: g.missedPoints, bestPossible: bestPossible(g.level) }
  });
}
function pause() { if (game && game.end == null && pauseAt == null) { pauseAt = Date.now(); paint(pauseAt); } }
function resume() {
  if (pauseAt == null) return;
  const shift = Date.now() - pauseAt;
  game.start += shift; game.deadline += shift; game.lockedUntil += shift;
  if (game.swap) game.swap.at += shift;
  pauseAt = null;
}
setInterval(() => {
  if (!game || game.end != null && reported) return;
  const now = pauseAt ?? Date.now();
  if (pauseAt == null) R.tick(game, now);
  paint(now);
}, 100);

if (framed) {
  XG.frame({
    title: 'Gift Receipt Required',
    pitch: 'December 26th at the returns desk. Match each cryptic receipt to its ridiculous gift before the lane closes.',
    difficulties: R.levels.map(([name, pairs, , seconds], i) => ({ id: IDS[i], label: name + ' · ' + pairs * 2 + ' cards · ' + seconds + ' s' })),
    difficulty: 'store-credit-only',
    howTo: {
      steps: [
        'Tap any two cards. Match one receipt to its pictured gift.',
        'On a miss, remember both spots before the cards turn back over. Look for details like stripes or dots.',
        `Pairs score ${R.defaults.base}, plus ${R.defaults.streak} for each match in a streak. Clear the board early for ${R.defaults.speed} points a second.`,
        `Each board allows one free miss per pair. Extra misses cost ${R.defaults.miss} points and 50 naughty.`,
        'Watch the clerk. On the hardest deal two cards swap places, marked A → B.'
      ],
      phone: 'Tap cards. Matches stay up with ✓ OK; misses flip back after a moment.',
      desktop: 'Click cards, or Tab to a card and press Enter. Esc opens the Menu, which pauses the clock.',
      example(c, w, h) {
        const s = Math.min(w / 220, h / 120);
        c.save(); c.translate((w - 220 * s) / 2, (h - 120 * s) / 2); c.scale(s, s);
        c.fillStyle = '#1d4634'; c.fillRect(0, 0, 220, 120);
        c.fillStyle = '#fff5de'; c.fillRect(14, 22, 86, 70);
        c.fillStyle = '#2d211c'; c.font = 'bold 8px monospace'; c.fillText('RECEIPT', 22, 36);
        c.font = 'bold 11px system-ui'; c.fillText('Formalwear for', 20, 58); c.fillText('leftover gravy', 20, 72);
        c.fillStyle = '#fff2d8'; c.font = 'bold 18px system-ui'; c.fillText('↔', 104, 62);
        const img = new Image(); img.src = art.gravy;
        if (img.complete) c.drawImage(img, 126, 22, 86, 70);
        else img.onload = () => { c.save(); c.translate((w - 220 * s) / 2, (h - 120 * s) / 2); c.scale(s, s); c.drawImage(img, 126, 22, 86, 70); c.restore(); };
        c.restore();
      }
    },
    tableNote: t => t.mode === 'effort'
      ? 'Returns Desk: everyone gets the same deal. A strong team average earns the team bonus, and the team shares the pot.'
      : t.mode === 'sabotage' ? 'White Elephant Rules: the same deal on every phone. Every 3 matches in a row earns a trick to send.'
    : 'Straight Race: the same deal on every phone. Clear it first and best.',
    onPrime: () => xa.unlock(),
    onStart: ({ difficulty }) => start(difficulty),
    onPause: pause,
    onResume: resume,
    onRestart: () => { game = null; board.replaceChildren(); }
  });
  XG.on('trick', onTrick);
} else {
  start('store-credit-only');
}
