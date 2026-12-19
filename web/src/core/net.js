// Online client: leaderboard and multiplayer rooms (Cloudflare Worker, see
// worker/). Every call fails soft: offline single player never depends on it.

import { collectDeviceInfo } from './device-info.js';
import { KEYS, read, write, remove, deviceId, displayName, settings, applyReset, resetSeen, startOver } from './store.js';
import { GAMES } from './games.js';
import { BOOK_KEYS, NEWEST_KEYS, DEVICE_SETTINGS, fingerprint, countersOf, addCounters, withCounters, mergeBook, travelling, hasBook } from './sync.js';

const API = new URL('api/', new URL('../../', import.meta.url)).href;

async function call(path, { method = 'GET', body, timeout = 6000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(API + path, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    });
    const data = await res.json().catch(() => ({}));
    // An admin deleted this player: the book starts over as someone new.
    if (data && data.deleted) {
      startOver();
      window.dispatchEvent(new CustomEvent('xg26:deleted'));
      throw Object.assign(new Error('player deleted'), { status: 410 });
    }
    // An admin reset this player's scores: clear the book's own totals too.
    if (data && data.reset && applyReset(data.reset)) {
      window.dispatchEvent(new CustomEvent('xg26:reset', { detail: { at: data.reset } }));
    }
    if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status, data });
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export function onlineAllowed() {
  return settings().online !== false && navigator.onLine !== false;
}

// What this device is (browser, OS, phone model), collected once per page load
// and sent with scores so the admin view can show it. No new route, no extra calls.
let envPromise = null;
function deviceEnv() {
  envPromise = envPromise || collectDeviceInfo().catch(() => null);
  return envPromise;
}

// Send queued results. Returns how many were accepted.
export async function flushOutbox() {
  if (!onlineAllowed()) return 0;
  const outbox = read(KEYS.outbox, []);
  if (!Array.isArray(outbox) || !outbox.length) return 0;
  const data = await call('scores', {
    method: 'POST',
    body: { device: deviceId(), name: displayName(), seen: resetSeen(), results: outbox.slice(0, 20), env: await deviceEnv() }
  });
  const done = new Set(data.accepted || []);
  for (const id of data.rejected || []) done.add(id); // rejected for good: drop it
  // Re-read: a reset in the reply has already emptied the queue.
  write(KEYS.outbox, read(KEYS.outbox, []).filter(r => !done.has(r.runId)));
  adoptServerTotals(data.totals);
  return (data.accepted || []).length;
}

// ---------- the server's totals are the truth ----------
// The lists count every accepted run for this player, on every device, after
// the newest admin reset. The header shows the same numbers: the server's
// totals plus whatever is still queued on this device (offline play, or a
// send that failed). So an admin reset, a voided run, a run the server turned
// down or points from another device all show up here by themselves, and
// old totals on a device can never outweigh the lists.
// What the queued results will add once they are sent (as the server counts them).
export function pendingTotals(outbox = read(KEYS.outbox, [])) {
  let nice = 0, naughty = 0;
  for (const r of Array.isArray(outbox) ? outbox : []) {
    const g = GAMES[r?.gameId];
    if (!g || r.kind || r.skip) continue;            // usage rows and free skips carry no points
    const n = Math.max(0, Math.round(Number(r.nice)) || 0), b = Math.max(0, Math.round(Number(r.naughty)) || 0);
    const toll = Math.max(0, Math.round(Number(r.toll)) || 0);
    nice += g.nightmare ? -toll : n;                 // a nightmare run only takes its toll off
    naughty += g.maxConfession ? b - toll : b;       // naughty spent in the Confession Booth
  }
  return { nice, naughty };
}
// Take the server's totals. Returns true when the book's numbers changed.
export function adoptServerTotals(totals) {
  if (!totals || typeof totals !== 'object') return false;
  const sn = Number(totals.nice), sb = Number(totals.naughty);
  if (!Number.isFinite(sn) || !Number.isFinite(sb)) return false;
  const pend = pendingTotals();
  const next = { nice: Math.max(0, Math.round(sn + pend.nice)), naughty: Math.max(0, Math.round(sb + pend.naughty)) };
  const p = read(KEYS.progress, {}) || {};
  const before = { nice: Math.max(0, Number(p.total?.nice) || 0), naughty: Math.max(0, Number(p.total?.naughty) || 0) };
  if (before.nice === next.nice && before.naughty === next.naughty) return false;
  write(KEYS.progress, { ...p, total: next });
  window.dispatchEvent(new CustomEvent('xg26:totals', { detail: { before, after: next } }));
  return true;
}

// ---------- the book on the server (carry your profile between devices) ----------
// Every book is kept on the server, so a player can continue it on another
// phone or a PC with a link code, or with a recovery code from the admin when
// the old phone is gone. See sync.js for how two copies of a book merge.
// Book key names are the storage keys without "xg26.", except the certificate.
const bookKey = name => name === 'profile' ? KEYS.profile : 'xg26.' + name;
function localKeys() {
  const keys = {};
  for (const name of BOOK_KEYS) { const v = read(bookKey(name)); if (v != null) keys[name] = v; }
  return keys;
}
const syncState = () => ({ others: null, fp: {}, stamps: {}, ...(read(KEYS.sync, {}) || {}) });
const zero = () => addCounters();

// Does this device hold a book worth keeping (a name, chapters or points)?
export function hasLocalBook() { return hasBook(localKeys()); }

let syncing = null, lastSync = 0;
// Send this device's copy of the book and take back the merged one. At most
// every 15 seconds unless forced. Resolves true when the book changed here.
export function syncBook({ force = false } = {}) {
  if (!onlineAllowed()) return Promise.resolve(false);
  if (syncing) return syncing;
  if (!force && Date.now() - lastSync < 15_000) return Promise.resolve(false);
  syncing = doSync().finally(() => { syncing = null; lastSync = Date.now(); });
  return syncing;
}

async function doSync() {
  const st = syncState();
  const sent = travelling(localKeys());
  const now = Date.now();
  // Newest-wins keys: stamp the ones that changed here since the last sync.
  const sentFp = {};
  for (const name of NEWEST_KEYS) {
    if (sent[name] === undefined) continue;
    sentFp[name] = fingerprint(sent[name]);
    if (sentFp[name] !== st.fp[name]) { st.stamps[name] = now; st.fp[name] = sentFp[name]; }
  }
  write(KEYS.sync, st);
  const others = st.others || zero();
  const own = addCounters(countersOf(sent.progress), others, -1);
  const stamps = Object.fromEntries(Object.entries(st.stamps).filter(([k]) => sent[k] !== undefined));
  const data = await call('book', { method: 'POST', body: { device: deviceId(), seen: resetSeen(), book: { keys: sent, stamps, own }, env: await deviceEnv() } });
  if (!data?.book?.keys) return false;
  return applyServerBook(data.book, data.others || zero(), sentFp);
}

// Fold the server's book into this device's, keeping anything that changed
// here while the request was out.
function applyServerBook(book, othersNow, sentFp) {
  const st = syncState();                       // re-read: a reset may have cleared `others`
  const othersBefore = st.others || zero();
  const local = localKeys();
  const before = fingerprint(local);
  const merged = mergeBook({ keys: book.keys, stamps: book.stamps }, { keys: local, stamps: {} });
  for (const name of BOOK_KEYS) {
    if (name === 'progress') continue;
    if (NEWEST_KEYS.includes(name)) {
      const server = book.keys[name];
      if (server === undefined) continue;
      const here = local[name] === undefined ? undefined : fingerprint(travelling({ [name]: local[name] })[name]);
      if (here !== undefined && here !== sentFp[name]) continue;   // changed during the request: send it next time
      let value = server;
      if (name === 'settings') { value = { ...server }; for (const k of DEVICE_SETTINGS) if (local.settings && k in local.settings) value[k] = local.settings[k]; }
      write(bookKey(name), value);
      st.fp[name] = fingerprint(server);
      st.stamps[name] = Number(book.stamps?.[name]) || st.stamps[name] || 0;
    } else if (merged.keys[name] !== undefined) {
      write(bookKey(name), merged.keys[name]);
    }
  }
  // Totals: the other devices' share from the server plus this device's own,
  // including any run finished while the request was out.
  const localProgress = local.progress || {};
  const ownNow = addCounters(countersOf(localProgress), othersBefore, -1);
  const progress = withCounters(merged.keys.progress || localProgress, addCounters(othersNow, ownNow));
  if (localProgress.pending) progress.pending = localProgress.pending;
  write(KEYS.progress, progress);
  st.others = othersNow;
  write(KEYS.sync, st);
  const changed = fingerprint(localKeys()) !== before;
  if (changed) window.dispatchEvent(new CustomEvent('xg26:book'));
  return changed;
}

// Settings, "Continue on another device": a 6-character code for 10 minutes.
export async function newLinkCode() {
  await syncBook({ force: true });   // the server needs the latest book first
  return call('link/new', { method: 'POST', body: { device: deviceId() } });
}
// "I already have a book": whose book a code opens, before using it.
export function peekLinkCode(code) {
  return call('link/peek', { method: 'POST', body: { device: deviceId(), code: normalizeLinkCode(code) } });
}
// Use the code: this device continues that book. The book that was here is
// replaced, never added in; its queued results are dropped.
export async function claimLinkCode(code) {
  const data = await call('link/claim', { method: 'POST', body: { device: deviceId(), code: normalizeLinkCode(code) } });
  const local = settings();
  for (const name of BOOK_KEYS) remove(bookKey(name));
  for (const key of [KEYS.outbox, 'xg26.place', 'xg26.runMeta', KEYS.result]) remove(key);
  const st = { others: data.others || zero(), fp: {}, stamps: {} };
  for (const [name, value] of Object.entries(data.book?.keys || {})) {
    if (!BOOK_KEYS.includes(name)) continue;
    let v = value;
    if (name === 'settings') { v = { ...value }; for (const k of DEVICE_SETTINGS) v[k] = local[k]; }
    if (name === 'progress') v = withCounters(value, st.others);
    write(bookKey(name), v);
    if (NEWEST_KEYS.includes(name)) { st.fp[name] = fingerprint(value); st.stamps[name] = Number(data.book.stamps?.[name]) || 0; }
  }
  if (!data.book?.keys?.settings) write(KEYS.settings, local);
  write(KEYS.sync, st);
  return data;
}
export const LINK_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ23456789';
export function normalizeLinkCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}
// The address a link QR opens: the storybook with the code filled in.
export function linkUrl(code) {
  return new URL('../../?link=' + code, import.meta.url).href;
}

// The family's names for the story (see cast.js). No player data is sent.
export function fetchCast() {
  return call('cast');
}

export async function leaderboard() {
  const data = await call('leaderboard?device=' + deviceId());
  adoptServerTotals(data.totals);
  return data;
}

// Anonymous game popularity: { games: [{ id, title, runs, players }], kiosk, nightmare }.
export function stats() {
  return call('stats');
}

// One page of the complete Nice or Naughty List: { list, page, pages, per, total, rows, me, mine }.
export async function fullList(list, page = 1) {
  const data = await call(`lists?list=${list === 'naughty' ? 'naughty' : 'nice'}&page=${Math.max(1, Math.floor(page) || 1)}&device=${deviceId()}`);
  adoptServerTotals(data.totals);
  return data;
}

export function createRoom() {
  return call('rooms', { method: 'POST', body: { device: deviceId() } });
}

export const ROOM_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels: no accidental words
export function normalizeCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export function joinUrl(code) {
  return new URL('../../?join=' + code, import.meta.url).href;
}

// A table connection with light auto-reconnect.
//   const room = new Room('BCDF');
//   room.on('welcome', ({ seat, state }) => ...); room.on('state', state => ...)
//   room.raw({ type: 'vote', game, mode, difficulty })
// Every message from the Room is also emitted by its type ('results',
// 'kicked', 'start', 'pause', ...). See the Room in worker/index.js.
export class Room extends EventTarget {
  constructor(code) {
    super();
    this.code = normalizeCode(code);
    this.seat = null;
    this.state = null;
    this.closed = false;
    this.tries = 0;
    this.connect();
  }

  on(name, fn) { this.addEventListener(name, e => fn(e.detail)); return this; }
  emit(name, detail) { this.dispatchEvent(new CustomEvent(name, { detail })); }

  connect() {
    const url = new URL(API + 'rooms/' + this.code + '/ws');
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('device', deviceId());
    url.searchParams.set('name', displayName());
    const ws = new WebSocket(url);
    this.ws = ws;
    this.emit('status', 'connecting');
    ws.onopen = () => { this.tries = 0; this.emit('status', 'open'); };
    ws.onmessage = e => {
      let msg;
      try { msg = JSON.parse(e.data); } catch (_) { return; }
      if (msg.type === 'welcome') { this.seat = msg.seat; this.state = msg.state; this.emit('welcome', msg); return; }
      if (msg.type === 'state') { this.state = msg.state; this.emit('state', msg.state); return; }
      if (msg.type === 'error') { this.emit('error', msg.error); if (msg.fatal) this.closed = true; return; }
      if (msg.type === 'kicked') this.closed = true;
      if (msg.type === 'closed') { this.closed = true; this.emit('status', 'closed'); return; }
      this.emit(msg.type, msg);
    };
    ws.onclose = e => {
      if (this.closed || [4000, 4003, 4004, 4005].includes(e.code)) {
        this.closed = true;
        this.emit('status', e.reason || 'closed');
        return;
      }
      this.emit('status', 'reconnecting');
      const wait = Math.min(8000, 500 * 2 ** this.tries++);
      if (this.tries < 8) setTimeout(() => this.connect(), wait);
      else this.emit('status', 'offline');
    };
  }

  // A message for the Room itself (vote, ready, kick, ...).
  raw(msg) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  // A message passed on to everyone else at the table (the bell).
  send(data) { this.raw({ type: 'message', data }); }

  close() {
    this.closed = true;
    this.ws?.close(1000, 'left');
  }
}
