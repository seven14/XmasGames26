// Online client: leaderboard and multiplayer rooms (Cloudflare Worker, see
// worker/). Every call fails soft: offline single player never depends on it.

import { KEYS, read, write, deviceId, displayName, settings, applyReset, resetSeen, startOver } from './store.js';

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

// Send queued results. Returns how many were accepted.
export async function flushOutbox() {
  if (!onlineAllowed()) return 0;
  const outbox = read(KEYS.outbox, []);
  if (!Array.isArray(outbox) || !outbox.length) return 0;
  const data = await call('scores', {
    method: 'POST',
    body: { device: deviceId(), name: displayName(), seen: resetSeen(), results: outbox.slice(0, 20) }
  });
  const done = new Set(data.accepted || []);
  for (const id of data.rejected || []) done.add(id); // rejected for good: drop it
  // Re-read: a reset in the reply has already emptied the queue.
  write(KEYS.outbox, read(KEYS.outbox, []).filter(r => !done.has(r.runId)));
  return (data.accepted || []).length;
}

// The family's names for the story (see cast.js). No player data is sent.
export function fetchCast() {
  return call('cast');
}

export function leaderboard() {
  return call('leaderboard?device=' + deviceId());
}

// Anonymous game popularity: { games: [{ id, title, runs, players }], kiosk, nightmare }.
export function stats() {
  return call('stats');
}

// One page of the complete Nice or Naughty List: { list, page, pages, per, total, rows, me, mine }.
export function fullList(list, page = 1) {
  return call(`lists?list=${list === 'naughty' ? 'naughty' : 'nice'}&page=${Math.max(1, Math.floor(page) || 1)}&device=${deviceId()}`);
}

export function createRoom(gameId = null) {
  return call('rooms', { method: 'POST', body: { device: deviceId(), gameId } });
}

export const ROOM_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels: no accidental words
export function normalizeCode(code) {
  return String(code || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export function joinUrl(code) {
  return new URL('../../?join=' + code, import.meta.url).href;
}

// A room connection with light auto-reconnect.
//   const room = new Room('BCDF');
//   room.on('players', list => ...); room.on('message', ({ from, data }) => ...)
//   room.send({ kind: 'bell' })
export class Room extends EventTarget {
  constructor(code) {
    super();
    this.code = normalizeCode(code);
    this.players = [];
    this.self = null;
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
      if (msg.type === 'welcome') { this.self = msg.id; this.players = msg.players; this.emit('players', this.players); }
      if (msg.type === 'players') { this.players = msg.players; this.emit('players', this.players); }
      if (msg.type === 'message') this.emit('message', msg);
      if (msg.type === 'error') this.emit('error', msg.error);
      if (msg.type === 'closed') { this.closed = true; this.emit('status', 'closed'); }
    };
    ws.onclose = e => {
      if (this.closed || e.code === 4000 || e.code === 4004 || e.code === 4003) {
        this.closed = true;
        this.emit('status', e.reason || 'closed');
        return;
      }
      this.emit('status', 'reconnecting');
      const wait = Math.min(8000, 500 * 2 ** this.tries++);
      if (this.tries < 6) setTimeout(() => this.connect(), wait);
      else this.emit('status', 'offline');
    };
  }

  send(data) {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ type: 'message', data }));
  }

  close() {
    this.closed = true;
    this.ws?.close(1000, 'left');
  }
}
