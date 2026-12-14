// Gift Receipt Required, single player. Rules and art in rules.js; see index.html.

import { XAudio } from '../../src/core/audio.js';
import { profileFor } from '../../src/core/decay.js';
import * as Desk from './desk.js';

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
  if (deskMode) { startDesk(levelIndex); return; }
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
  if (desk && desk.end == null && id === 'restock') {
    // Returns Desk: your cards get shuffled around on your counter.
    const kids = [...board.children];
    for (let i = kids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [kids[i], kids[j]] = [kids[j], kids[i]]; }
    board.replaceChildren(...kids);
    notice = 'Restock! Your counter got rearranged.';
    return;
  }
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
function pause() {
  if (desk && desk.end == null && pauseAt == null) { pauseAt = Date.now(); paintDesk(); return; }
  if (game && game.end == null && pauseAt == null) { pauseAt = Date.now(); paint(pauseAt); }
}
function resume() {
  if (pauseAt == null) return;
  const shift = Date.now() - pauseAt;
  if (desk) { deskDeadline += shift; pauseAt = null; paintDesk(); return; }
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

// ---------- Returns Desk (Family Effort at a table, see desk.js) ----------
const deskMode = table?.mode === 'effort';
const mySeat = table?.seat;
const SYM = ['●', '▲', '■', '◆'];
let desk = null, deskDeadline = 0, selectedGift = null, deskEl = null, deskSig = '';
const seatName = s => s === mySeat ? 'You' : SYM[s] + ' ' + (table.players.find(p => p.seat === s)?.name || 'Someone');
const giftOf = c => R.gifts.find(g => g.id === c.id);
function startDesk(level) {
  desk = Desk.deal(R, level, table.seed >>> 0, table.players.map(p => p.seat));
  // The clock runs from the table's shared start, so a phone that reopens
  // the game mid-round keeps the same deadline.
  deskDeadline = Math.min(Date.now(), table.startAt || Date.now()) + desk.seconds * 1000;
  pauseAt = null; reported = false; selectedGift = null; notice = ''; deskSig = '';
  const mine = desk.cards.filter(c => c.owner === mySeat);
  const cols = Math.max(2, Math.min(3, mine.length));
  board.replaceChildren();
  board.style.setProperty('--cols', cols);
  board.style.setProperty('--rows', Math.ceil(mine.length / cols));
  for (const c of mine) {
    const card = document.createElement('button');
    card.type = 'button'; card.className = 'grr-card'; card.dataset.ui = 'card'; card.dataset.card = String(c.index); card.dataset.state = 'up';
    const gift = giftOf(c);
    if (c.type === 'receipt') {
      const face = document.createElement('span'); face.className = 'grr-receipt';
      const head = document.createElement('small'); head.textContent = 'YOUR RECEIPT';
      face.append(head, gift.clue); card.append(face);
    } else {
      const img = new Image(); img.className = 'grr-gift'; img.alt = gift.name; img.src = art[gift.id]; card.append(img);
    }
    card.addEventListener('click', () => deskTap(c.index));
    board.append(card);
  }
  if (!deskEl) {
    deskEl = document.createElement('section');
    deskEl.className = 'grr-desk'; deskEl.dataset.ui = 'desk'; deskEl.setAttribute('aria-label', 'The returns desk');
    q('.grr-field').after(deskEl);
  }
  XG?.newRun?.();
  XG?.emit('score', { nice: 0, naughty: 0 });
  paintDesk();
}
function deskTap(i) {
  if (!desk || desk.end != null || pauseAt != null) return;
  const c = desk.cards[i];
  if (c.matched) return;
  xa.unlock();
  if (c.type === 'receipt') { XG.act({ k: 'offer', card: i }); notice = 'Your receipt is on the desk. Read the clue out loud.'; }
  else { selectedGift = selectedGift === i ? null : i; notice = selectedGift == null ? '' : 'Now pick the receipt on the desk that it answers.'; }
  paintDesk();
}
function handOver(receipt) {
  if (selectedGift == null || !desk || desk.end != null || pauseAt != null) return;
  XG.act({ k: 'give', card: selectedGift, offer: receipt });
  selectedGift = null;
  paintDesk();
}
XG?.on?.('act', ({ from, data }) => {
  if (!desk) return;
  const what = Desk.apply(desk, from, data);
  if (!what) return;
  if (what === 'match') { xa.cue('success'); if (from === mySeat) XG.earn?.(); }
  else if (what === 'wrong') xa.cue('buzzer', 1);
  if (selectedGift != null && desk.cards[selectedGift].matched) selectedGift = null;
  if (desk.matched === desk.pairs) Desk.close(desk, deskDeadline - Date.now(), true);
  notice = '';
  XG.emit('score', { nice: Desk.score(desk), naughty: Desk.naughtyOf(desk, mySeat) });
  paintDesk();
});
function deskLine() {
  const L = desk.last;
  if (!L) return 'Tap one of your receipts to ask the table for its gift.';
  const c = desk.cards[L.card], gift = giftOf(c);
  if (L.kind === 'offer') return seatName(L.from) + (L.from === mySeat ? ' put a receipt' : ' put a receipt') + ' on the desk: “' + gift.clue + '”';
  if (L.kind === 'match') return '✓ ' + seatName(L.from) + ' handed over the ' + gift.name.toLowerCase() + '. Accepted!';
  return '✗ ' + seatName(L.from) + ' handed over the ' + gift.name.toLowerCase() + '. Wrong gift: −' + Desk.DESK.wrong + ' for the team.';
}
function paintDesk() {
  if (!desk) return;
  const now = pauseAt ?? Date.now();
  const left = Math.max(0, Math.ceil(((desk.end != null ? desk.end : now) > deskDeadline ? 0 : deskDeadline - (desk.end ?? now)) / 1000));
  write(ui('timer'), left + 's');
  q('#clock-box').classList.toggle('low', left <= 10 && desk.end == null);
  write(ui('score'), Desk.score(desk));
  write(ui('streak'), '—');
  write(ui('pair-count'), desk.matched + '/' + desk.pairs);
  const wrongs = Object.values(desk.wrong).reduce((a, b) => a + b, 0);
  write(ui('miss-count'), wrongs + ' wrong hand-overs');
  write(ui('feedback'), 'RETURNS DESK · TEAM');
  write(ui('clerk-line'), notice || deskLine());
  const locked = desk.end != null || pauseAt != null;
  for (const el of board.children) {
    const c = desk.cards[Number(el.dataset.card)], gift = giftOf(c);
    const onDesk = Object.values(desk.offers).includes(c.index);
    const state = c.matched ? 'matched' : 'up';
    if (el.dataset.state !== state) el.dataset.state = state;
    el.setAttribute('aria-disabled', String(locked || c.matched));
    el.toggleAttribute('data-selected', selectedGift === c.index);
    el.toggleAttribute('data-on-desk', onDesk && !c.matched);
    el.setAttribute('aria-pressed', c.type === 'gift' ? String(selectedGift === c.index) : 'false');
    el.setAttribute('aria-label', (c.type === 'receipt' ? 'Your receipt: ' + gift.clue + (onDesk ? ', on the desk' : ', tap to put it on the desk') : 'Your gift: ' + gift.name + (selectedGift === c.index ? ', picked' : ', tap to pick it')) + (c.matched ? ', accepted' : ''));
  }
  // The desk: every open receipt, with a hand-over button.
  const offers = Object.entries(desk.offers).map(([s, i]) => [Number(s), i]);
  const sig = JSON.stringify([offers, selectedGift, locked]);
  if (sig !== deskSig) {
    deskSig = sig;
    const kids = [];
    const h = document.createElement('strong'); h.textContent = 'ON THE DESK'; kids.push(h);
    if (!offers.length) { const p = document.createElement('p'); p.textContent = 'Nothing yet. Tap one of your receipts to put it here.'; kids.push(p); }
    for (const [s, i] of offers) {
      const row = document.createElement('div'); row.className = 'grr-offer'; row.dataset.ui = 'offer';
      const what = document.createElement('p');
      what.textContent = seatName(s) + (s === mySeat ? ' need' : ' needs') + ': “' + giftOf(desk.cards[i]).clue + '”';
      row.append(what);
      if (s !== mySeat || desk.cards.some(c => c.owner === mySeat && c.type === 'gift' && !c.matched)) {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.action = 'hand-over'; b.dataset.offer = String(i);
        b.textContent = selectedGift == null ? 'Pick one of your gifts first' : 'Hand over the ' + giftOf(desk.cards[selectedGift]).name.toLowerCase();
        b.disabled = selectedGift == null || locked;
        b.addEventListener('click', () => handOver(i));
        row.append(b);
      }
      kids.push(row);
    }
    deskEl.replaceChildren(...kids);
  }
  if (desk.end != null && !reported) { reported = true; finishDesk(); }
}
function finishDesk() {
  const d = desk, total = Desk.score(d), wrongs = Object.values(d.wrong).reduce((a, b) => a + b, 0);
  XG?.end({
    nice: total,
    naughty: Desk.naughtyOf(d, mySeat),
    title: d.cleared ? 'Desk cleared' : 'Desk closed',
    summary: d.cleared ? 'Every receipt found its gift. The team score is everyone’s score.' : 'The desk closed with ' + (d.pairs - d.matched) + ' receipts still waiting.',
    lines: [
      ['Pairs', d.matched + ' of ' + d.pairs + ' × ' + Desk.DESK.base + ' = ' + d.matched * Desk.DESK.base],
      ['Wrong hand-overs', wrongs + ' × −' + Desk.DESK.wrong],
      ['Speed bonus', String(d.bonus)],
      ['★ Team score', String(total)],
      ['Your hand-overs', (d.made[mySeat] || 0) + ' accepted, ' + (d.wrong[mySeat] || 0) + ' wrong']
    ],
    details: { gameId: 'gift-receipt-required', difficulty: IDS[d.level], mode: 'returns-desk', outcome: d.cleared ? 'cleared' : 'timeout', failed: !d.cleared,
      pairs: d.matched, wrong: wrongs, bonus: d.bonus, bestPossible: Desk.bestPossible(R, d.level) }
  });
}
window.__grrDesk = { get desk() { return desk; }, get seat() { return mySeat; } };   // QA hook
setInterval(() => {
  if (!desk || reported) return;
  if (pauseAt == null && desk.end == null && Date.now() >= deskDeadline) Desk.close(desk, 0, false);
  paintDesk();
}, 250);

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
      ? 'Returns Desk: the receipts and gifts are split across your phones, face up. Tap a receipt to put it on the desk; if you hold its gift, tap the gift and hand it over. Talk to each other! Everyone shares one team score.'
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
