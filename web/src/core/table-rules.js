// Table play rules, shared by the Worker's Room (worker/index.js), the table
// page (web/table/) and the tests. Pure functions only: no DOM, no storage.
//
// A table seats up to 4 players. They vote on a game, a mode and a
// difficulty, play the same seeded round on their own phones, and the round's
// ★ nice goes into one pot that is split evenly. The host gets what can't be
// split. ◆ naughty is never split. See notes/multiplayer-design.md (project
// files) and the "Table play" section of notes/scoring-mechanics.md.

import { GAMES } from './games.js';
import { packOrnament } from '../art/ornament-traits.js';
export { packOrnament };

export const MAX_SEATS = 4;

// Seats are told apart by shape, pattern and name, never by colour alone.
export const SEATS = [
  { shape: 'circle', symbol: '●', colour: '#8fc7ff', pattern: 'stripes' },
  { shape: 'triangle', symbol: '▲', colour: '#ffb454', pattern: 'dots' },
  { shape: 'square', symbol: '■', colour: '#ffe07a', pattern: 'checks' },
  { shape: 'diamond', symbol: '◆', colour: '#c9a8ff', pattern: 'plain' }
];
// ◆ is the naughty symbol too, so seat 4 is written "Diamond seat" in text.
export const seatLabel = i => ['Circle', 'Triangle', 'Square', 'Diamond'][i] + ' seat';

export const MODES = {
  rivalry: { id: 'rivalry', name: 'Sibling Rivalry', line: 'Same round for everyone. Highest score wins the crown.' },
  effort: { id: 'effort', name: 'Family Effort', team: true, line: 'One team. A team bonus for a strong average.' },
  // A game's second team mode (Lost in the Tinsel's Clean Sweep). It plays
  // and pays like Family Effort; the game says how it differs.
  sweep: { id: 'sweep', name: 'Clean Sweep', team: true, line: 'A second team mode. One team, a team bonus for a strong average.' },
  sabotage: { id: 'sabotage', name: 'White Elephant Rules', line: 'Earn tricks by playing well, then send them at the other phones.' }
};

// Tricks (White Elephant Rules, and the Secret Grinch in Family Effort).
// A player earns a charge by playing well (each game says what counts),
// holds at most MAX_CHARGES, and spends one to send a trick from the game's
// own list (games.js table.tricks) at another seat. Every trick is shown on
// the target's phone TRICK_LEAD_MS before it lands, with the sender's seat
// shape (or "Someone" for the Grinch). A seat that was just tricked is
// guarded for TRICK_GUARD_MS: in White Elephant Rules a trick sent at a
// guarded seat bounces back onto the sender; a Grinch trick is refused and
// the charge kept. Each landed trick adds TRICK_NAUGHTY ◆ to the sender's own
// run, up to TRICK_NAUGHTY_CAP a round, inside the game's ◆ cap.
// Seat badges a game can award, at most one per round: the game's result
// sends details.badge, the Room checks it against games.js table.badge.
export const BADGES = {
  pickle: { symbol: '🥒', name: 'Pickle Rights', line: 'found the good pickle' }
};

export const MAX_CHARGES = 2;
export const EARN_GAP_MS = 8_000;
export const TRICK_LEAD_MS = 1_000;
export const TRICK_GUARD_MS = 8_000;
export const TRICK_NAUGHTY = 25;
export const TRICK_NAUGHTY_CAP = 200;

// Secret Grinch: a ballot option for Family Effort with 3 or more players,
// on unless more than half the ballots untick it. One player, picked at
// random by the Room, is told privately that they are the Grinch and starts
// with GRINCH_CHARGES. After everyone finishes, the table has ACCUSE_MS to
// name the Grinch. Caught (the Grinch alone has the most votes): the team
// pot gets GRINCH_CATCH_BONUS ★ per other player and the Grinch gets
// GRINCH_CAUGHT ◆. Escaped: the Grinch gets GRINCH_ESCAPE ◆.
export const GRINCH_MIN_PLAYERS = 3;
export const GRINCH_CHARGES = 2;
export const ACCUSE_MS = 30_000;
export const GRINCH_CATCH_BONUS = 100;
export const GRINCH_CAUGHT = 150;
export const GRINCH_ESCAPE = 250;

// Team modes (Family Effort and Clean Sweep) share the team bonus and the Secret Grinch.
export const isTeam = mode => !!MODES[mode]?.team;

// Can this seat hold and send tricks in this round?
export function canTrick(mode, seat, grinchSeat) {
  return mode === 'sabotage' || (isTeam(mode) && grinchSeat != null && seat === grinchSeat);
}

// Decide the accusation: { caught, top, counts }. Votes are { voterSeat: accusedSeat }.
export function accuse(votes, grinchSeat) {
  const counts = {};
  for (const v of Object.values(votes || {})) if (Number.isInteger(v)) counts[v] = (counts[v] || 0) + 1;
  const most = Math.max(0, ...Object.values(counts));
  const top = Object.keys(counts).filter(k => counts[k] === most).map(Number);
  return { caught: most > 0 && top.length === 1 && top[0] === grinchSeat, top: most > 0 ? top : [], counts };
}

// Family Effort team bonus, per player, by the team's average share of
// its best possible score.
export const TIERS = [
  { id: 'gold', name: 'Gold tray', min: 0.7, bonus: 150 },
  { id: 'silver', name: 'Silver tray', min: 0.5, bonus: 100 },
  { id: 'bronze', name: 'Bronze tray', min: 0.3, bonus: 50 }
];

export const VOTE_MS = 20_000;       // the vote closes early once everyone has voted
export const READY_MS = 15_000;      // ready check, then everyone goes to the game
export const LOAD_MS = 20_000;       // waiting for phones to open the game page
export const COUNTDOWN_MS = 3_000;   // start = server time + this
export const FINISH_MS = 120_000;    // after the first result, how long the rest get
export const DROP_MS = 60_000;       // a seat is kept this long after a dropped connection
export const SANTA_MS = 150_000;     // longest wait for the table's Santa After Hours trip
// Santa Cam: while someone is in Santa After Hours, the others watch a live
// map and can Ring a Bell (Santa goes to look) or Distract Santa (he stops
// for a few seconds). Each costs the watcher naughty, never the player.
export const CAM_FEE = 25;            // ◆ per action, to whoever takes it
export const CAM_GAP_MS = 10_000;     // one action every 10 s per watcher
export const CAM_FEE_CAP = 200;       // most a watcher can spend in one trip
export const CAM_DISTRACT_S = 3;      // seconds Santa stands still

// Games the table can play right now: those with a `table` entry in games.js.
// caps.webgpu: false leaves out games that need WebGPU (table.needs), so
// Santa's Coming is on the menu only when every seated phone can run it.
export function tableGames(players = 2, caps = {}) {
  return Object.values(GAMES).filter(g => g.table && players >= g.table.players[0] && players <= g.table.players[1]
    && (g.table.needs !== 'webgpu' || caps.webgpu !== false));
}

// Tally one field of the ballots. Returns { value, tie, counts }.
// Ties are broken with `random` (0..1), and the result says it was a tie.
export function tallyField(values, allowed, fallback, random = Math.random) {
  const counts = {};
  for (const v of values) if (allowed.includes(v)) counts[v] = (counts[v] || 0) + 1;
  const top = Math.max(0, ...Object.values(counts));
  if (!top) return { value: fallback, tie: false, counts };
  const leaders = allowed.filter(v => counts[v] === top);
  if (leaders.length === 1) return { value: leaders[0], tie: false, counts };
  return { value: leaders[Math.min(leaders.length - 1, Math.floor(random() * leaders.length))], tie: true, tied: leaders, counts };
}

// Decide the round from the ballots: { game, mode, difficulty } per voter.
export function tally(ballots, players, random = Math.random) {
  const games = tableGames(players).map(g => g.id);
  const list = Object.values(ballots || {}).filter(b => b && games.includes(b.game));
  if (!list.length) return null;
  const game = tallyField(list.map(b => b.game), games, games[0], random);
  const t = GAMES[game.value].table;
  const mode = tallyField(list.map(b => b.mode), t.modes, t.modes[0], random);
  const difficulty = tallyField(list.map(b => b.difficulty), t.difficulties.map(d => d.id), t.difficulty, random);
  // The Secret Grinch is on by default; it is off only when more than half
  // the ballots for this game untick it.
  const mine = list.filter(b => b.game === game.value);
  const off = mine.filter(b => b.grinch === false).length;
  const grinch = isTeam(mode.value) && players >= GRINCH_MIN_PLAYERS && !!t.grinch && off * 2 <= mine.length;
  return { game: game.value, mode: mode.value, difficulty: difficulty.value, grinch, ties: { game: game.tie ? game.tied : null, mode: mode.tie ? mode.tied : null, difficulty: difficulty.tie ? difficulty.tied : null }, counts: game.counts };
}

// Split a finished round.
//   rows: [{ seat, nice, naughty, bestPossible, walkout, failed, landed }]
//         for every player who is in the split (dropped and kicked players
//         are left out before this is called). nice/naughty are the
//         player's own run; landed is how many of their tricks landed.
//   hostSeat: who gets the leftover (if they are in the split).
//   grinch: { seat, caught } when the round had a Secret Grinch.
// Returns { pot, share, leftover, tier, bonus, grinchBonus, rows: [{ ...row, place, share, lowest, trickNaughty, grinchNaughty }] }.
// naughty in the returned rows includes trick and Grinch ◆, capped at the game's ◆ cap.
export function split(gameId, mode, rows, hostSeat, { santa = false, grinch = null } = {}) {
  const game = GAMES[gameId];
  const maxNice = game?.maxNice ?? 1000, maxNaughty = game?.maxNaughty ?? 500;
  const clean = rows.map(r => ({
    ...r,
    nice: r.walkout ? 0 : clampInt(r.nice, 0, maxNice),
    naughty: clampInt(r.naughty, 0, maxNaughty),
    bestPossible: clampInt(r.bestPossible, 0, maxNice) || maxNice
  }));
  const n = clean.length;
  if (!n) return { pot: 0, share: 0, leftover: 0, tier: null, bonus: 0, grinchBonus: 0, rows: [] };
  // Trick and Grinch ◆ go on the player's own naughty, inside the cap.
  for (const r of clean) {
    r.trickNaughty = Math.min(TRICK_NAUGHTY_CAP, clampInt(r.landed, 0, 100) * TRICK_NAUGHTY);
    r.grinchNaughty = grinch && r.seat === grinch.seat ? (grinch.caught ? GRINCH_CAUGHT : GRINCH_ESCAPE) : 0;
    const before = r.naughty;
    r.naughty = Math.min(maxNaughty, before + r.trickNaughty + r.grinchNaughty);
    // Report what was actually added after the cap, tricks first.
    const room = r.naughty - before;
    r.trickNaughty = Math.min(r.trickNaughty, room);
    r.grinchNaughty = room - r.trickNaughty;
  }
  const grinchBonus = grinch && grinch.caught && clean.some(r => r.seat === grinch.seat) ? GRINCH_CATCH_BONUS * (n - 1) : 0;
  let tier = null, bonus = 0;
  if (isTeam(mode)) {
    const average = clean.reduce((s, r) => s + r.nice / r.bestPossible, 0) / n;
    tier = TIERS.find(t => average >= t.min) || null;
    bonus = tier ? tier.bonus * n : 0;
  }
  const pot = clean.reduce((s, r) => s + r.nice, 0) + bonus + grinchBonus;
  const share = Math.min(maxNice, Math.floor(pot / n));
  const leftover = pot - share * n > 0 && share < maxNice ? Math.min(pot % n, maxNice - share) : 0;
  const receiver = clean.some(r => r.seat === hostSeat) ? hostSeat : clean[0].seat;
  // Places by own score; ties share the higher place.
  const sorted = clean.map(r => r.nice).sort((a, b) => b - a);
  const low = Math.min(...clean.map(r => r.nice));
  return {
    pot, share, leftover, tier: tier && { id: tier.id, name: tier.name, bonus: tier.bonus }, bonus, grinchBonus,
    rows: clean.map(r => ({
      ...r,
      place: sorted.indexOf(r.nice) + 1,
      share: share + (r.seat === receiver ? leftover : 0),
      host: r.seat === receiver,
      lowest: santa && n > 1 && r.nice === low
    }))
  };
}

function clampInt(v, lo, hi) {
  const x = Math.round(Number(v) || 0);
  return Math.max(lo, Math.min(hi, x));
}

// Seeded random numbers (mulberry32), the same on every phone.
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A cookie outline small enough for one room message: at most 64 points,
// whole numbers inside the 300 × 300 board.
export function packCookie(points) {
  if (!Array.isArray(points) || points.length < 8) return null;
  const step = Math.max(1, Math.ceil(points.length / 64));
  const out = [];
  for (let i = 0; i < points.length; i += step) {
    const [x, y] = points[i] || [];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    out.push([Math.max(0, Math.min(300, Math.round(x))), Math.max(0, Math.min(300, Math.round(y)))]);
  }
  return out.length >= 8 ? out : null;
}
