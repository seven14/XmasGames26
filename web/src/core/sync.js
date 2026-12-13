// The book on the server: one player's book shared by every device they use.
//
// Pure functions, no DOM and no storage: the Worker (worker/index.js) and the
// storybook (net.js) both use them, so a merge gives the same answer on both
// sides. Books are never added together when a player picks one at link time;
// this merge is for the SAME book played on two devices.
//
// A book is { keys: { name: value }, stamps: { name: ms }, counters: { device: {...} } }:
//   keys      the localStorage values, without the "xg26." prefix
//   stamps    when a last-write-wins key last changed (newest wins)
//   counters  each device's own share of the running totals. A device only
//             ever overwrites its own share, so a retried upload never adds
//             twice, and the totals are the sum of every device's share.
//
// How each key merges:
//   progress        chapters, achievements, penalties: union. Bests: the higher
//                   run. Endings: the longer history. Totals: sum of counters.
//                   A side older than the newest admin reset loses its points.
//                   `pending` (a nightmare waiting) stays on its own device.
//   perks           by item id; used anywhere means used everywhere.
//   tickets         the kiosk ledger: tickets by id, the furthest along wins;
//                   prizes by item id, used wins; request ids (which make
//                   earned tickets idempotent) are a union.
//   ticketVouchers  by run id, minus any the ledger has already turned into a ticket.
//   tutorials       union.
//   profile, settings, cookie, ornament, ticketFile: newest wins. The
//                   `online` setting stays on its own device.

export const UNION_KEYS = ['progress', 'perks', 'tickets', 'ticketVouchers', 'tutorials'];
export const NEWEST_KEYS = ['profile', 'settings', 'cookie', 'ornament', 'ticketFile'];
export const BOOK_KEYS = [...UNION_KEYS, ...NEWEST_KEYS];
export const COUNTERS = ['nice', 'naughty', 'runs', 'nightmares', 'naughtyTally'];
export const DEVICE_SETTINGS = ['online'];   // never carried between devices
export const MAX_BOOK_BYTES = 400_000;

const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : null;
const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;

// A short, stable fingerprint of a value, to notice local changes.
export function fingerprint(value) {
  const text = JSON.stringify(value ?? null);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36) + ':' + text.length;
}

// The running-total counters a progress object holds.
export function countersOf(progress) {
  const p = obj(progress) || {};
  return { nice: num(p.total?.nice), naughty: num(p.total?.naughty), runs: num(p.runs), nightmares: num(p.nightmares), naughtyTally: num(p.naughtyTally) };
}
export function addCounters(a = {}, b = {}, sign = 1) {
  const out = {};
  for (const k of COUNTERS) out[k] = num(a[k]) + sign * num(b[k]);
  return out;
}
export function sumCounters(counters, except = null) {
  let out = addCounters();
  for (const [device, c] of Object.entries(obj(counters) || {})) if (device !== except) out = addCounters(out, c);
  return out;
}
// Write counters back into a progress object (totals never show below zero).
export function withCounters(progress, c) {
  return { ...progress, total: { nice: Math.max(0, num(c.nice)), naughty: Math.max(0, num(c.naughty)) },
    runs: Math.max(0, num(c.runs)), nightmares: Math.max(0, num(c.nightmares)), naughtyTally: Math.max(0, num(c.naughtyTally)) };
}

const union = (a, b) => ({ ...(obj(b) || {}), ...(obj(a) || {}) });
function better(x, y) {
  if (!obj(x)) return y; if (!obj(y)) return x;
  return num(y.nice) > num(x.nice) || (num(y.nice) === num(x.nice) && num(y.naughty) > num(x.naughty)) ? y : x;
}

// The points side of progress is dropped by an admin reset; chapters stay.
function afterReset(p, reset) {
  if ((num(p.reset)) >= reset) return p;
  return { completed: obj(p.completed) || {}, reset };
}

export function mergeProgress(a, b) {
  const reset = Math.max(num(a?.reset), num(b?.reset));
  const x = afterReset(obj(a) || {}, reset), y = afterReset(obj(b) || {}, reset);
  const best = { ...(obj(x.best) || {}) };
  for (const [game, r] of Object.entries(obj(y.best) || {})) best[game] = better(best[game], r);
  const achievements = { ...(obj(y.achievements) || {}) };
  for (const [id, at] of Object.entries(obj(x.achievements) || {})) achievements[id] = achievements[id] ? Math.min(num(achievements[id]) || at, num(at) || achievements[id]) : at;
  const ex = Array.isArray(x.endings) ? x.endings : [], ey = Array.isArray(y.endings) ? y.endings : [];
  const out = { completed: union(x.completed, y.completed), best, achievements, endings: ey.length > ex.length ? ey : ex, penalized: union(x.penalized, y.penalized) };
  if (reset) out.reset = reset;
  return out;
}

function mergeById(a, b, key, pick) {
  const out = new Map();
  for (const it of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!obj(it) || it[key] == null) continue;
    const id = String(it[key]);
    out.set(id, out.has(id) ? pick(out.get(id), it) : it);
  }
  return [...out.values()];
}
const usedWins = (x, y) => (y.status === 'used' || y.status === 'consumed') && !(x.status === 'used' || x.status === 'consumed') ? y : x;

export function mergePerks(a, b) { return mergeById(a, b, 'itemId', usedWins); }

const TICKET_STEP = { ISSUED: 1, IN_PROGRESS: 2, REVEALED: 3, REDEEMED: 4, VOID: 5 };
function furthest(x, y) { return (TICKET_STEP[y?.status] || 0) > (TICKET_STEP[x?.status] || 0) ? y : x; }
function maxNumbers(a, b) {
  const x = obj(a) || {}, y = obj(b) || {}, out = { ...y, ...x };
  for (const k of Object.keys(out)) {
    if (typeof x[k] === 'number' || typeof y[k] === 'number') out[k] = Math.max(num(x[k]), num(y[k]));
    else if (obj(x[k]) || obj(y[k])) out[k] = maxNumbers(x[k], y[k]);
  }
  return out;
}
function byJson(a, b, cap) {
  const seen = new Map();
  for (const it of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) seen.set(JSON.stringify(it), it);
  const list = [...seen.values()].sort((p, q) => String(p?.at || '').localeCompare(String(q?.at || '')));
  return list.slice(-cap);
}

// The Scratch-Off Kiosk's ledger (games/scratch-off, DemoServer state v2).
export function mergeLedger(a, b) {
  const x = obj(a), y = obj(b);
  if (!x || x.v !== 2) return y && y.v === 2 ? y : x || y;
  if (!y || y.v !== 2) return x;
  const tickets = { ...(obj(y.tickets) || {}) };
  for (const [id, t] of Object.entries(obj(x.tickets) || {})) tickets[id] = tickets[id] ? furthest(tickets[id], t) : t;
  const players = { ...(obj(y.players) || {}) };
  for (const [owner, px] of Object.entries(obj(x.players) || {})) {
    const py = obj(players[owner]);
    if (!py) { players[owner] = px; continue; }
    players[owner] = { ...py, ...px,
      inventory: mergeById(px.inventory, py.inventory, 'itemId', usedWins),
      stats: maxNumbers(px.stats, py.stats),
      achievements: union(px.achievements, py.achievements) };
  }
  const batches = { ...(obj(y.batches) || {}) };
  for (const [id, bx] of Object.entries(obj(x.batches) || {})) {
    const by = batches[id];
    batches[id] = !by ? bx : ((bx?.inventory?.length ?? 1e9) <= (by?.inventory?.length ?? 1e9) ? bx : by);
  }
  return { ...y, ...x, tickets, players, batches, serials: union(x.serials, y.serials), requests: union(x.requests, y.requests),
    history: byJson(x.history, y.history, 400), audit: byJson(x.audit, y.audit, 400) };
}

export function mergeVouchers(a, b, ledger) {
  const done = new Set(Object.keys(obj(ledger?.requests) || {}).map(k => k.slice(k.indexOf(':') + 1)));
  return mergeById(a, b, 'runId', x => x).filter(v => !done.has('run-' + String(v.runId).slice(0, 40))).slice(-30);
}

function mergeKey(name, a, b, merged) {
  if (name === 'progress') return mergeProgress(a, b);
  if (name === 'perks') return mergePerks(a, b);
  if (name === 'tickets') return mergeLedger(a, b);
  if (name === 'ticketVouchers') return mergeVouchers(a, b, merged.tickets);
  if (name === 'tutorials') return union(a, b);
  return a ?? b;
}

// Strip what never travels: the nightmare waiting on this device, the online switch.
export function travelling(keys) {
  const out = {};
  for (const name of BOOK_KEYS) {
    let v = keys?.[name];
    if (v == null) continue;
    if (name === 'progress' && obj(v)) { v = { ...v }; delete v.pending; }
    if (name === 'settings' && obj(v)) { v = { ...v }; for (const k of DEVICE_SETTINGS) delete v[k]; }
    out[name] = v;
  }
  return out;
}

// Merge two copies of the same book. `a` is usually the server's copy.
// Totals in the result come from the counters (the sum of every device's share).
export function mergeBook(a, b) {
  const ka = travelling(a?.keys), kb = travelling(b?.keys);
  const sa = obj(a?.stamps) || {}, sb = obj(b?.stamps) || {};
  const keys = {}, stamps = {};
  // The ledger first: vouchers look at it.
  for (const name of ['tickets', ...BOOK_KEYS.filter(k => k !== 'tickets')]) {
    if (NEWEST_KEYS.includes(name)) {
      const useB = kb[name] !== undefined && (ka[name] === undefined || num(sb[name]) > num(sa[name]));
      const v = useB ? kb[name] : ka[name];
      if (v !== undefined) { keys[name] = v; stamps[name] = Math.max(num(sa[name]), num(sb[name])); }
    } else {
      const v = mergeKey(name, ka[name], kb[name], keys);
      if (v !== undefined && v !== null) keys[name] = v;
    }
  }
  const counters = { ...(obj(a?.counters) || {}), ...(obj(b?.counters) || {}) };
  const reset = num(keys.progress?.reset);
  // Shares counted before the newest reset no longer count.
  for (const [d, c] of Object.entries(counters)) if (num(c?.reset) < reset) counters[d] = { ...addCounters(), reset };
  if (keys.progress) keys.progress = withCounters(keys.progress, sumCounters(counters));
  return { keys, stamps, counters };
}

// What a link code shows before it is used: whose book, how far, how many points.
export function bookSummary(book) {
  const p = obj(book?.keys?.progress) || {};
  const profile = obj(book?.keys?.profile) || {};
  const total = sumCounters(book?.counters);
  return {
    name: String(profile.futureDisplayName || profile.username || '').slice(0, 40) || null,
    chapters: Object.values(obj(p.completed) || {}).filter(Boolean).length,
    nice: Math.max(0, total.nice), naughty: Math.max(0, total.naughty)
  };
}

// Does a local book hold anything worth keeping?
export function hasBook(keys) {
  const p = obj(keys?.progress) || {};
  return !!(obj(keys?.profile)?.username || Object.keys(obj(p.completed) || {}).length || num(p.total?.nice) || num(p.total?.naughty)
    || (Array.isArray(keys?.perks) && keys.perks.length));
}
