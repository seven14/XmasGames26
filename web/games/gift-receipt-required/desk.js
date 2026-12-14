// Returns Desk: Gift Receipt Required's Family Effort mode at a table.
//
// The receipts and gifts are dealt across the phones from the table's seed,
// face up, so your receipt's gift is usually on somebody else's phone. Tap
// one of your receipts to put it on the desk (everyone sees its clue). When
// you think you hold that gift, tap the gift, then "Hand it over". Every
// phone applies the same moves in the same order (the Room numbers them),
// so every phone keeps the same board and the same team score.
//
// Points, the same for every player at the table: 48 per pair, minus 12
// per wrong hand-over, plus 2.4 a second left when the desk is cleared.
// Naughty is personal: 25 per wrong hand-over you made.

export const DESK = { base: 48, speed: 2.4, wrong: 12, naughty: 25, cap: 500 };

function rng(seed) {
  let x = seed >>> 0;
  return () => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Same deal on every phone: cards shuffled by the seed, then dealt round
// the table in seat order.
export function deal(R, level, seed, seats) {
  const pairs = R.levels[level][1], seconds = R.levels[level][3];
  const random = rng(seed ^ 0x5eed);
  const cards = R.gifts.slice(0, pairs).flatMap(g => ['receipt', 'gift'].map(type => ({ id: g.id, type, matched: false })));
  for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
  cards.forEach((c, i) => { c.owner = seats[i % seats.length]; c.index = i; });
  return { level, pairs, seconds, cards, offers: {}, matched: 0, points: 0, wrong: {}, made: {}, end: null, cleared: false, bonus: 0, last: null };
}

export const bestPossible = (R, level) => Math.round(R.levels[level][1] * DESK.base + R.levels[level][3] * DESK.speed);
export const score = d => Math.max(0, d.points + d.bonus);

// Apply one numbered move from the Room. Returns what happened, for sound
// and the clerk's line: 'offer', 'match', 'wrong' or null (ignored).
export function apply(d, from, m) {
  if (!m || d.end != null) return null;
  const card = d.cards[m.card];
  if (m.k === 'offer') {
    if (!card || card.owner !== from || card.type !== 'receipt' || card.matched) return null;
    d.offers[from] = card.index;
    d.last = { kind: 'offer', from, card: card.index };
    return 'offer';
  }
  if (m.k === 'give') {
    const receipt = d.cards[m.offer];
    if (!card || !receipt || card.owner !== from || card.type !== 'gift' || card.matched || receipt.matched) return null;
    const asker = Object.keys(d.offers).find(s => d.offers[s] === receipt.index);
    if (asker == null) return null;
    if (card.id === receipt.id) {
      card.matched = receipt.matched = true;
      delete d.offers[asker];
      d.matched += 1;
      d.points += DESK.base;
      d.made[from] = (d.made[from] || 0) + 1;
      d.last = { kind: 'match', from, to: Number(asker), card: card.index };
      return 'match';
    }
    d.points -= DESK.wrong;
    d.wrong[from] = (d.wrong[from] || 0) + 1;
    d.last = { kind: 'wrong', from, to: Number(asker), card: card.index };
    return 'wrong';
  }
  return null;
}

export function close(d, msLeft, cleared) {
  if (d.end != null) return;
  d.end = Date.now();
  d.cleared = cleared;
  d.bonus = cleared ? Math.round(Math.floor(Math.max(0, msLeft) / 1000) * DESK.speed) : 0;
}

export const naughtyOf = (d, seat) => Math.min(DESK.cap, (d.wrong[seat] || 0) * DESK.naughty);
