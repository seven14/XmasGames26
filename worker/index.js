// XG26 online service on Cloudflare Workers.
//
// One Worker serves the static site (web/) and the API under /api/.
//   Registry  (Durable Object, single instance, SQLite): players, scores,
//             naughty/nice lists, bans, rate limits, room directory, admin log
//   Room      (Durable Object, one per room code): WebSocket relay for players
//
// The games never depend on this. Offline single player always works.

import { GAMES } from '../web/src/core/games.js';
import { cleanCastData } from '../web/src/core/cast.js';
import { cleanDeviceInfo } from '../web/src/core/device-info.js';
import * as TR from '../web/src/core/table-rules.js';
import { mergeBook, bookSummary, travelling, addCounters, sumCounters, COUNTERS, MAX_BOOK_BYTES } from '../web/src/core/sync.js';

const ROOM_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ';
// Link and recovery codes: no vowels (no accidental words), no 0/O or 1/I.
const LINK_ALPHABET = 'BCDFGHJKLMNPQRSTVWXZ23456789';
const LINK_MINUTES = 10, RECOVERY_HOURS = 24;
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, url);
    } catch (err) {
      console.error(err);
      return json({ error: 'server error' }, 500);
    }
  },

  // Cron Trigger (wrangler.toml): every 10 minutes. Runs the scheduled
  // beta wipe once WIPE_AT has passed. Harmless the rest of the time.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runWipe(env, 'schedule'));
  }
};

// The beta wipe: every player, score, device, book, room and usage row goes,
// and every device that ever synced starts over on its next contact (no
// certificate, chapters, points, tickets or perks; only sound/motion settings stay).
//   reason 'schedule': only when env.WIPE_AT has passed, at most once per WIPE_AT
//                      value, and only within 24 hours after it (a stale config
//                      never wipes a live game).
//   reason 'admin':    now, after the admin typed the confirmation.
export async function runWipe(env, reason) {
  const stub = registry(env);
  const res = await stub.fetch('https://registry/wipe', { method: 'POST', body: JSON.stringify({ reason, at: env.WIPE_AT || '' }) });
  const out = await res.json();
  for (const code of out.rooms || []) {
    await env.ROOM.get(env.ROOM.idFromName(code)).fetch('https://room/close', { method: 'POST' }).catch(() => {});
  }
  return out;
}

async function ipHash(request, env) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const data = new TextEncoder().encode((env.IP_SALT || 'xg26') + ip);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest).slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('');
}

function registry(env) {
  return env.REGISTRY.get(env.REGISTRY.idFromName('global'));
}

function adminOk(request, env) {
  const header = request.headers.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const expected = env.ADMIN_TOKEN || '';
  if (!expected || token.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

async function api(request, env, url) {
  const path = url.pathname.slice(5); // after /api/
  const ip = await ipHash(request, env);
  const forward = (route, body) => registry(env).fetch('https://registry/' + route, {
    method: 'POST',
    body: JSON.stringify({ ...body, ip })
  });

  if (path === 'health') return json({ ok: true });

  // The family's names for the story. They live only in the CAST_NAMES
  // secret (JSON: {"role": "Name", "_families": [...]}), never in the repo. No secret, no names:
  // the storybook then uses its stand-ins.
  if (path === 'cast' && request.method === 'GET') {
    let names = {};
    try { names = cleanCastData(JSON.parse(env.CAST_NAMES || '{}')); } catch (_) { /* bad JSON: stand-ins */ }
    return json(names);
  }

  if (path === 'scores' && request.method === 'POST') {
    const body = await request.json().catch(() => null);
    if (!body) return json({ error: 'bad json' }, 400);
    return forward('scores', body);
  }

  if (path === 'leaderboard' && request.method === 'GET') {
    return forward('leaderboard', { device: url.searchParams.get('device') || '' });
  }

  // The complete Nice or Naughty List, one page at a time.
  if (path === 'lists' && request.method === 'GET') {
    return forward('lists', { device: url.searchParams.get('device') || '', list: url.searchParams.get('list') || '', page: url.searchParams.get('page') || '1' });
  }

  // Carry a book between devices (notes: "Carry your profile between devices").
  if (path === 'book' && request.method === 'POST') {
    const text = await request.text();
    if (text.length > MAX_BOOK_BYTES + 4000) return json({ error: 'book too big' }, 413);
    let body; try { body = JSON.parse(text); } catch (_) { return json({ error: 'bad json' }, 400); }
    return forward('book', body);
  }
  if ((path === 'link/new' || path === 'link/peek' || path === 'link/claim') && request.method === 'POST') {
    const body = await request.json().catch(() => null);
    if (!body) return json({ error: 'bad json' }, 400);
    return forward(path, { device: String(body.device || ''), code: String(body.code || '') });
  }

  // Anonymous game popularity for the Lists page.
  if (path === 'stats' && request.method === 'GET') return forward('stats', {});

  if (path === 'rooms' && request.method === 'POST') {
    const body = await request.json().catch(() => ({}));
    return forward('rooms/create', { device: String(body.device || '') });
  }

  const ws = path.match(/^rooms\/([A-Z]{4})\/ws$/);
  if (ws) {
    if (request.headers.get('upgrade') !== 'websocket') return json({ error: 'websocket expected' }, 426);
    const check = await (await forward('rooms/check', { code: ws[1], device: url.searchParams.get('device') || '' })).json();
    const stub = env.ROOM.get(env.ROOM.idFromName(ws[1]));
    const target = new URL('https://room/ws');
    target.searchParams.set('code', ws[1]);
    target.searchParams.set('device', (url.searchParams.get('device') || '').slice(0, 64));
    target.searchParams.set('name', cleanName(url.searchParams.get('name')) || 'Unregistered Elf');
    target.searchParams.set('ok', check.ok ? '1' : '0');
    target.searchParams.set('reason', check.reason || '');
    target.searchParams.set('host', check.host ? '1' : '0');
    return stub.fetch(new Request(target, request));
  }

  if (path.startsWith('admin/')) {
    if (!adminOk(request, env)) return json({ error: 'unauthorized' }, 401);
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const route = path.slice(6);
    if (route === 'wipe') {
      if (request.method !== 'POST' || body.confirm !== 'WIPE') return json({ error: 'type WIPE to confirm' }, 400);
      return json(await runWipe(env, 'admin'));
    }
    if (route.startsWith('rooms/') && route.endsWith('/close')) {
      const code = route.split('/')[1];
      await env.ROOM.get(env.ROOM.idFromName(code)).fetch('https://room/close', { method: 'POST' });
    }
    return forward('admin/' + route, { ...body, wipeAt: env.WIPE_AT || '', query: Object.fromEntries(url.searchParams) });
  }

  return json({ error: 'not found' }, 404);
}

// ---------- names ----------
const BLOCKED = /(fuck|shit|cunt|nigg|fag|rape|nazi|hitler|kike|spic|chink|retard|whore|slut|cock|dick|pussy|penis|vagina|porn)/i;
export function cleanName(raw) {
  let name = String(raw || '').normalize('NFKC').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮]/g, '').trim().slice(0, 32);
  if (BLOCKED.test(name.replace(/[^a-z]/gi, ''))) name = 'Coal Recipient ' + (Math.abs(hashCode(name)) % 1000);
  return name;
}
function hashCode(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }

// ======================================================================
// Registry: the single source of truth for scores, players and moderation
// ======================================================================
function parseInfo(text) { try { return text ? JSON.parse(text) : null; } catch (_) { return null; } }

export class Registry {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT, hidden INTEGER DEFAULT 0, banned INTEGER DEFAULT 0,
        ip TEXT, created INTEGER, seen INTEGER, note TEXT DEFAULT '');
      CREATE TABLE IF NOT EXISTS bests (player TEXT, game TEXT, nice INTEGER, naughty INTEGER, at INTEGER, PRIMARY KEY (player, game));
      CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, player TEXT, game TEXT, nice INTEGER, naughty INTEGER, at INTEGER,
        received INTEGER, ip TEXT, status TEXT, toll INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, kind TEXT, detail TEXT);
      CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, host TEXT, ip TEXT, created INTEGER, players INTEGER DEFAULT 0,
        seen INTEGER, closed INTEGER DEFAULT 0);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
      CREATE TABLE IF NOT EXISTS hits (key TEXT, bucket INTEGER, count INTEGER, PRIMARY KEY (key, bucket));
    `);
    // Migration: runs.toll arrived with running totals (December 2026).
    if (!this.sql.exec('PRAGMA table_info(runs)').toArray().some(c => c.name === 'toll')) {
      this.sql.exec('ALTER TABLE runs ADD COLUMN toll INTEGER DEFAULT 0');
    }
    this.sql.exec('CREATE INDEX IF NOT EXISTS runs_player ON runs (player, status)');
    // Migration: players.reset_at, when an admin last reset this player's
    // scores (December 2026). The book clears its own totals when it sees a
    // newer reset than the one it last applied.
    if (!this.sql.exec('PRAGMA table_info(players)').toArray().some(c => c.name === 'reset_at')) {
      this.sql.exec('ALTER TABLE players ADD COLUMN reset_at INTEGER DEFAULT 0');
    }
    // Deleted players (admin Delete): only the device id and when. A book that
    // still uses that id is told to start over, and anything it sends is dropped.
    this.sql.exec('CREATE TABLE IF NOT EXISTS deleted (id TEXT PRIMARY KEY, at INTEGER)');
    // Plays: usage for the Games tab and the admin breakdown (December 2026).
    // One row per scored run, practice run, quit, bounce (opened, never
    // started), free skip or scratched kiosk ticket. Never used for points.
    const fresh = !this.sql.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'plays'").toArray().length;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS plays (id TEXT PRIMARY KEY, player TEXT, game TEXT, kind TEXT, difficulty TEXT,
      ms INTEGER, failed INTEGER DEFAULT 0, nice INTEGER DEFAULT 0, naughty INTEGER DEFAULT 0, detail TEXT, at INTEGER, received INTEGER)`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS plays_game ON plays (game, kind)');
    // One player, many devices (December 2026). A device with no row here is
    // its own player (the id it was born with). Linking a device points it at
    // another player's id, so runs, lists, rank and resets follow the player.
    this.sql.exec(`CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, player TEXT, via TEXT, linked INTEGER, seen INTEGER);
      CREATE INDEX IF NOT EXISTS devices_player ON devices (player);
      CREATE TABLE IF NOT EXISTS link_codes (code TEXT PRIMARY KEY, player TEXT, kind TEXT, created INTEGER, expires INTEGER,
        used_at INTEGER, used_by TEXT);
      CREATE TABLE IF NOT EXISTS books (player TEXT PRIMARY KEY, data TEXT, updated INTEGER)`);
    // Migration: what each device is (browser, OS, phone model), reported with scores (December 2026).
    if (!this.sql.exec('PRAGMA table_info(devices)').toArray().some(c => c.name === 'info')) {
      this.sql.exec('ALTER TABLE devices ADD COLUMN info TEXT');
      this.sql.exec('ALTER TABLE devices ADD COLUMN info_at INTEGER');
    }
    if (fresh) {
      // Older runs become plays, so the stats start with the history we have.
      // Kiosk rows in runs are point awards, not tickets.
      this.sql.exec(`INSERT OR IGNORE INTO plays (id, player, game, kind, nice, naughty, at, received)
        SELECT id, player, game, CASE WHEN game = 'scratch-off' THEN 'award' ELSE 'run' END, nice, naughty, at, received FROM runs WHERE status = 'ok'`);
    }
  }

  // ---------- plays (usage) ----------
  static PLAY_KINDS = new Set(['practice', 'quit', 'bounce', 'ticket']);
  play(id, device, gameId, kind, r = {}) {
    const ms = Math.round(Number(r.ms));
    const detail = r.detail && typeof r.detail === 'object' ? JSON.stringify(r.detail).slice(0, 300) : null;
    this.sql.exec(`INSERT OR IGNORE INTO plays (id, player, game, kind, difficulty, ms, failed, nice, naughty, detail, at, received)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, device, String(gameId).slice(0, 40), kind,
      typeof r.difficulty === 'string' ? r.difficulty.slice(0, 40) : null,
      ms > 0 && ms < 6 * 3600_000 ? ms : null, r.failed ? 1 : 0,
      Math.max(0, Math.round(Number(r.nice)) || 0), Math.max(0, Math.round(Number(r.naughty)) || 0), detail,
      Number(r.at) || Date.now(), Date.now());
  }

  setting(key, fallback) {
    const row = this.sql.exec('SELECT value FROM settings WHERE key = ?', key).toArray()[0];
    return row ? JSON.parse(row.value) : fallback;
  }

  log(kind, detail) {
    this.sql.exec('INSERT INTO events (at, kind, detail) VALUES (?, ?, ?)', Date.now(), kind, JSON.stringify(detail).slice(0, 1000));
    this.sql.exec('DELETE FROM events WHERE id < (SELECT MAX(id) - 5000 FROM events)');
  }

  // Fixed-window rate limit. Returns true when the caller is over the limit.
  limited(key, limit, windowMs) {
    const bucket = Math.floor(Date.now() / windowMs);
    this.sql.exec('INSERT INTO hits (key, bucket, count) VALUES (?, ?, 1) ON CONFLICT (key, bucket) DO UPDATE SET count = count + 1', key, bucket);
    const { count } = this.sql.exec('SELECT count FROM hits WHERE key = ? AND bucket = ?', key, bucket).one();
    if (Math.random() < 0.02) this.sql.exec('DELETE FROM hits WHERE bucket < ?', bucket - 2);
    return count > limit;
  }

  async fetch(request) {
    const route = new URL(request.url).pathname.slice(1);
    const body = await request.json().catch(() => ({}));
    const handler = {
      'scores': () => this.scores(body),
      'leaderboard': () => this.leaderboard(body),
      'lists': () => this.fullList(body),
      'stats': () => this.stats(),
      'book': () => this.syncBook(body),
      'link/new': () => this.newLinkCode(body),
      'link/peek': () => this.useLinkCode(body, false),
      'link/claim': () => this.useLinkCode(body, true),
      'rooms/create': () => this.createRoom(body),
      'rooms/check': () => this.checkRoom(body),
      'rooms/update': () => this.updateRoom(body),
      'rooms/results': () => this.tableRuns(body),
      'wipe': () => this.wipe(body),
      'rooms/flag': () => { this.log('flag', { why: 'table score over cap', ...body }); return json({ ok: true }); }
    }[route];
    if (handler) return handler();
    if (route.startsWith('admin/')) return this.admin(route.slice(6), body);
    return json({ error: 'not found' }, 404);
  }

  player(device, name, ip) {
    const now = Date.now();
    this.sql.exec(`INSERT INTO players (id, name, ip, created, seen) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET name = CASE WHEN note LIKE '%renamed%' THEN name ELSE excluded.name END, ip = excluded.ip, seen = excluded.seen`,
      device, name, ip, now, now);
    return this.sql.exec('SELECT * FROM players WHERE id = ?', device).one();
  }

  scores({ device, name, results, ip, seen, env }) {
    if (!this.setting('scoresOpen', true)) return json({ error: 'scores paused' }, 503);
    if (typeof device !== 'string' || !/^[a-f0-9]{32}$/.test(device)) return json({ error: 'bad device' }, 400);
    if (this.limited('score-ip:' + ip, 60, 60_000) || this.limited('score-dev:' + device, 30, 60_000)) return json({ error: 'slow down' }, 429);
    if (this.sql.exec('SELECT COUNT(*) AS n FROM players WHERE ip = ? AND created > ?', ip, Date.now() - 3600_000).one().n > 25) {
      this.log('flag', { why: 'many new devices from one network', ip });
      return json({ error: 'slow down' }, 429);
    }
    const gone = this.deletedAt(device);
    if (gone) {
      const ids = (Array.isArray(results) ? results.slice(0, 20) : []).map(r => String(r?.runId || '').slice(0, 32));
      return json({ accepted: [], rejected: ids, deleted: gone });
    }
    // The device plays for its player (itself, unless it was linked to a book).
    const rawDevice = device;
    device = this.seenDevice(device);
    this.noteDeviceInfo(rawDevice, env);
    const p = this.player(device, cleanName(name) || 'Unregistered Elf', ip);
    const reset = p.reset_at || 0;
    // Scores were reset by an admin and this book has not caught up yet: its
    // queue still holds runs from before the reset. Drop them all; the reply
    // tells the book to clear its totals.
    if (reset && !(Number(seen) >= reset)) {
      const ids = (Array.isArray(results) ? results.slice(0, 20) : []).map(r => String(r?.runId || '').slice(0, 32));
      return json({ accepted: [], rejected: ids, reset, totals: this.totalsOf(device) });
    }
    const accepted = [], rejected = [];
    for (const r of Array.isArray(results) ? results.slice(0, 20) : []) {
      const id = String(r?.runId || '').slice(0, 32);
      if (!/^[a-f0-9]{16}$/.test(id)) continue;
      const game = GAMES[r.gameId];
      // Usage only (practice runs, quits, bounces, kiosk tickets): counted for
      // the Games tab and the admin view, never for points.
      if (r.kind && Registry.PLAY_KINDS.has(r.kind)) {
        if (game && !p.banned) this.play(id, device, r.gameId, r.kind, { ...r, nice: r.kind === 'practice' ? r.nice : 0, naughty: r.kind === 'practice' ? r.naughty : 0 });
        accepted.push(id);
        continue;
      }
      // A free skip (phone too old for the game) is logged for the admin view, not scored.
      if (r.skip && game) {
        if (!this.sql.exec("SELECT 1 FROM events WHERE kind = 'skip' AND detail LIKE ?", '%"run":"' + id + '"%').toArray().length) {
          const s = r.skip;
          this.log('skip', { run: id, device, name: p.name, game: r.gameId, reason: String(s.reason || '').slice(0, 80),
            model: String(s.model || '').slice(0, 60), platform: String(s.platform || '').slice(0, 40), ua: String(s.ua || '').slice(0, 200) });
        }
        this.play(id, device, r.gameId, 'skip', { at: r.at });
        accepted.push(id);
        continue;
      }
      const nice = Math.round(Number(r.nice)), naughty = Math.round(Number(r.naughty));
      // A nightmare run's toll (points Santa took) comes off the running total.
      // On the Scratch-Off Kiosk the same column holds naughty spent in the
      // Confession Booth, which comes off the naughty total instead.
      const toll = game?.nightmare ? Math.max(0, Math.min(game.maxNice, Math.round(Number(r.toll)) || 0))
        : game?.maxConfession ? Math.max(0, Math.min(game.maxConfession, Math.round(Number(r.toll)) || 0)) : 0;
      let status = 'ok';
      if (!game) status = 'unknown game';
      else if (!(nice >= 0 && nice <= game.maxNice && naughty >= 0 && naughty <= game.maxNaughty)) status = 'over cap';
      else if (p.banned) status = 'banned';
      const exists = this.sql.exec('SELECT 1 FROM runs WHERE id = ?', id).toArray().length;
      if (exists) { accepted.push(id); continue; }
      this.sql.exec('INSERT INTO runs (id, player, game, nice, naughty, at, received, ip, status, toll) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, device, String(r.gameId).slice(0, 40), nice || 0, naughty || 0, Number(r.at) || Date.now(), Date.now(), ip, status, toll);
      if (status !== 'ok') {
        if (status === 'over cap') this.log('flag', { why: 'score over cap', device, game: r.gameId, nice, naughty });
        rejected.push(id);
        continue;
      }
      // Best per game, nice and naughty kept separately.
      this.sql.exec(`INSERT INTO bests (player, game, nice, naughty, at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (player, game) DO UPDATE SET nice = MAX(nice, excluded.nice), naughty = MAX(naughty, excluded.naughty), at = excluded.at`,
        device, r.gameId, nice, naughty, Date.now());
      this.play(id, device, r.gameId, game.maxConfession ? 'award' : 'run', r);
      accepted.push(id);
    }
    return json({ accepted, rejected, reset, totals: this.totalsOf(device) });
  }

  // Running totals: every good run adds up (replays included); a nightmare
  // run takes its toll off nice. Score = nice − naughty. Each player is on
  // one list: Nice at or above the line (highest score first), Naughty below
  // it (lowest score first). Mirrors web/src/core/endings.js (NICE_LINE 0).
  // A nightmare run never adds its own nice: the book only takes the toll off
  // (src/bridge.js). Keying on the game, not on toll > 0, keeps a clean escape
  // (toll 0) from counting the whole stake as a bonus.
  static NIGHTMARES = Object.values(GAMES).filter(g => g.nightmare).map(g => `'${g.id}'`).join(', ') || "''";
  static NICE = `MAX(0, SUM(CASE WHEN r.game IN (${Registry.NIGHTMARES}) THEN -r.toll ELSE r.nice END))`;
  // Naughty spent in the Confession Booth (games with maxConfession) comes off naughty.
  static CONFESSIONS = Object.values(GAMES).filter(g => g.maxConfession).map(g => `'${g.id}'`).join(', ') || "''";
  static NAUGHTY = `MAX(0, SUM(CASE WHEN r.game IN (${Registry.CONFESSIONS}) THEN r.naughty - r.toll ELSE r.naughty END))`;

  // The lists show the global top 5 on each side; place() gives everyone else their rank.
  static TOP = 5;

  // The full lists are paged: this many players per page.
  static PAGE = 50;

  // Everyone on one list, in list order. The FROM part is shared by the
  // board, the full list and its count, so they always agree.
  static listQuery(column) {
    const nice = Registry.NICE;
    const keep = column === 'nice' ? 'score >= 0 AND (nice > 0 OR naughty > 0)' : 'score < 0';
    return `FROM (SELECT p.id, p.name, ${nice} AS nice, ${Registry.NAUGHTY} AS naughty, ${nice} - ${Registry.NAUGHTY} AS score,
      COUNT(*) AS runs, MIN(r.received) AS first FROM runs r JOIN players p ON p.id = r.player
      WHERE r.status = 'ok' AND p.hidden = 0 AND p.banned = 0 GROUP BY p.id) WHERE ${keep}`;
  }

  board(column, device, limit = Registry.TOP, offset = 0) {
    const order = column === 'nice' ? 'score DESC' : 'score ASC';
    const rows = this.sql.exec(`SELECT * ${Registry.listQuery(column)} ORDER BY ${order}, first ASC LIMIT ? OFFSET ?`, limit, offset).toArray();
    // Other players' device ids are cut short; only your own comes back whole.
    return rows.map((r, i) => ({ rank: offset + i + 1, id: r.id === device ? device : r.id.slice(0, 8), name: r.name, nice: r.nice, naughty: r.naughty, score: r.score, runs: r.runs }));
  }

  // One page of the complete Nice or Naughty List.
  fullList({ device, list, page }) {
    const column = list === 'naughty' ? 'naughty' : 'nice';
    const raw = /^[a-f0-9]{32}$/.test(device || '') ? device : null;
    const me = this.playerOf(raw);
    const total = this.sql.exec(`SELECT COUNT(*) AS n ${Registry.listQuery(column)}`).one().n;
    const pages = Math.max(1, Math.ceil(total / Registry.PAGE));
    const n = Math.min(pages, Math.max(1, Math.floor(Number(page)) || 1));
    // Where you are in this exact order (ties go to whoever scored first), so "Find me" lands on your row.
    let mine = null;
    if (me) {
      const order = column === 'nice' ? 'score DESC' : 'score ASC';
      const row = this.sql.exec(`SELECT pos FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY ${order}, first ASC) AS pos ${Registry.listQuery(column)}) WHERE id = ?`, me).toArray()[0];
      if (row) mine = { position: row.pos, page: Math.ceil(row.pos / Registry.PAGE) };
    }
    return json({ list: column, page: n, pages, per: Registry.PAGE, total, rows: this.board(column, me, Registry.PAGE, (n - 1) * Registry.PAGE), me, mine, reset: this.resetAt(me), totals: this.totalsOf(me), deleted: this.deletedAt(raw) });
  }

  // This player's list and rank among everyone (not just the top 5), so
  // the book can say "you moved up" or "someone passed you".
  place(device) {
    if (!device) return null;
    const nice = Registry.NICE;
    const mine = this.sql.exec(`SELECT ${nice} AS nice, ${Registry.NAUGHTY} AS naughty FROM runs r WHERE r.player = ? AND r.status = 'ok'`, device).toArray()[0];
    if (!mine || mine.nice == null) return null;
    const score = mine.nice - mine.naughty;
    const list = score >= 0 ? 'nice' : 'naughty';
    const better = list === 'nice' ? 'score > ? AND score >= 0' : 'score < ?';
    const ahead = this.sql.exec(`SELECT COUNT(*) AS n FROM (SELECT p.id, ${nice} - ${Registry.NAUGHTY} AS score FROM runs r JOIN players p ON p.id = r.player
      WHERE r.status = 'ok' AND p.hidden = 0 AND p.banned = 0 AND p.id != ? GROUP BY p.id) WHERE ${better}`, device, score).one().n;
    const on = this.sql.exec(`SELECT COUNT(*) AS n FROM (SELECT p.id, ${nice} - ${Registry.NAUGHTY} AS score FROM runs r JOIN players p ON p.id = r.player
      WHERE r.status = 'ok' AND p.hidden = 0 AND p.banned = 0 GROUP BY p.id) WHERE ${list === 'nice' ? 'score >= 0' : 'score < 0'}`).one().n;
    return { list, rank: ahead + 1, of: Math.max(on, ahead + 1), score, nice: mine.nice, naughty: mine.naughty };
  }

  // Game popularity for the Lists page's Games tab. Anonymous counts only,
  // from players who are not hidden or banned.
  stats() {
    const rows = this.sql.exec(`SELECT pl.game, pl.kind, COUNT(*) AS n, COUNT(DISTINCT pl.player) AS players,
      SUM(CASE WHEN pl.detail LIKE '%"survived":true%' THEN 1 ELSE 0 END) AS survived
      FROM plays pl JOIN players p ON p.id = pl.player WHERE p.hidden = 0 AND p.banned = 0 AND pl.kind IN ('run', 'ticket')
      GROUP BY pl.game, pl.kind`).toArray();
    const by = (game, kind) => rows.find(r => r.game === game && r.kind === kind) || { n: 0, players: 0, survived: 0 };
    const games = Object.values(GAMES).filter(g => !g.nightmare && !g.maxConfession)
      .map(g => ({ id: g.id, title: g.title, runs: by(g.id, 'run').n, players: by(g.id, 'run').players }))
      .sort((a, b) => b.runs - a.runs || b.players - a.players || a.title.localeCompare(b.title));
    const kiosk = Object.values(GAMES).find(g => g.maxConfession);
    const nightmare = Object.values(GAMES).find(g => g.nightmare);
    return json({
      games,
      kiosk: kiosk ? { id: kiosk.id, title: kiosk.title, tickets: by(kiosk.id, 'ticket').n, players: by(kiosk.id, 'ticket').players } : null,
      nightmare: nightmare ? { id: nightmare.id, title: nightmare.title, runs: by(nightmare.id, 'run').n, players: by(nightmare.id, 'run').players, survived: by(nightmare.id, 'run').survived } : null
    });
  }

  // Per-game usage for the admin: popularity, difficulty use, time, quits.
  gameReport() {
    const now = Date.now();
    const median = list => { if (!list.length) return null; const a = list.slice().sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : Math.round((a[m - 1] + a[m]) / 2); };
    const out = [];
    for (const g of Object.values(GAMES)) {
      const kinds = Object.fromEntries(this.sql.exec('SELECT kind, COUNT(*) AS n FROM plays WHERE game = ? GROUP BY kind', g.id).toArray().map(r => [r.kind, r.n]));
      const runs = this.sql.exec(`SELECT difficulty, ms, failed, nice, naughty, received, player FROM plays WHERE game = ? AND kind = 'run'`, g.id).toArray();
      const players = this.sql.exec("SELECT COUNT(DISTINCT player) AS n FROM plays WHERE game = ? AND kind IN ('run', 'practice', 'quit', 'ticket')", g.id).one().n;
      const repeat = this.sql.exec("SELECT COUNT(*) AS n FROM (SELECT player FROM plays WHERE game = ? AND kind = 'run' GROUP BY player HAVING COUNT(*) > 1)", g.id).one().n;
      const times = runs.map(r => r.ms).filter(Number.isFinite);
      const avg = (list, key) => list.length ? Math.round(list.reduce((t, r) => t + (Number(r[key]) || 0), 0) / list.length) : null;
      const diffs = {};
      for (const r of runs) {
        const d = r.difficulty || 'not reported';
        (diffs[d] = diffs[d] || []).push(r);
      }
      const quits = kinds.quit || 0, started = (kinds.run || 0) + quits;
      out.push({
        id: g.id, title: g.title, nightmare: !!g.nightmare, kiosk: !!g.maxConfession,
        runs: kinds.run || 0, players, repeatPlayers: repeat, practice: kinds.practice || 0, quits, bounces: kinds.bounce || 0,
        skips: kinds.skip || 0, tickets: kinds.ticket || 0, awards: kinds.award || 0,
        failed: runs.filter(r => r.failed).length, quitRate: started ? quits / started : null,
        runs24h: runs.filter(r => r.received > now - 86400_000).length, runs7d: runs.filter(r => r.received > now - 7 * 86400_000).length,
        avgMs: times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : null, medianMs: median(times),
        avgNice: avg(runs, 'nice'), avgNaughty: avg(runs, 'naughty'), maxNice: runs.length ? Math.max(...runs.map(r => r.nice)) : null,
        lastPlayed: runs.length ? Math.max(...runs.map(r => r.received)) : null,
        difficulties: Object.entries(diffs).map(([id, list]) => {
          const t = list.map(r => r.ms).filter(Number.isFinite);
          return { id, runs: list.length, failed: list.filter(r => r.failed).length, avgNice: avg(list, 'nice'), avgNaughty: avg(list, 'naughty'), medianMs: median(t) };
        }).sort((a, b) => b.runs - a.runs)
      });
    }
    return out.sort((a, b) => b.runs - a.runs);
  }

  leaderboard({ device }) {
    const raw = /^[a-f0-9]{32}$/.test(device || '') ? device : null;
    const me = this.playerOf(raw);
    return json({ nice: this.board('nice', me), naughty: this.board('naughty', me), me, place: this.place(me), reset: this.resetAt(me), totals: this.totalsOf(me), deleted: this.deletedAt(raw) });
  }

  // ---------- devices: one player, many devices ----------
  // Which player a device plays for.
  playerOf(device) {
    if (!device) return null;
    return this.sql.exec('SELECT player FROM devices WHERE id = ?', device).toArray()[0]?.player || device;
  }
  // Note that a device was here; the first time, it is its own player.
  seenDevice(device) {
    this.sql.exec(`INSERT INTO devices (id, player, via, linked, seen) VALUES (?, ?, 'first', ?, ?)
      ON CONFLICT (id) DO UPDATE SET seen = excluded.seen`, device, device, Date.now(), Date.now());
    return this.playerOf(device);
  }
  // Remember what a device is. Written at most once an hour per device, and
  // only when it changed or is a day old, so a chatty client costs nothing.
  noteDeviceInfo(device, env) {
    const info = cleanDeviceInfo(env);
    if (!info) return;
    const json = JSON.stringify(info), now = Date.now();
    const row = this.sql.exec('SELECT info, info_at FROM devices WHERE id = ?', device).toArray()[0];
    if (row && row.info === json && now - (row.info_at || 0) < 24 * 3600_000) return;
    if (row && row.info_at && now - row.info_at < 3600_000) return;
    this.sql.exec('UPDATE devices SET info = ?, info_at = ? WHERE id = ?', json, now, device);
  }
  devicesOf(player) {
    return this.sql.exec('SELECT id, via, linked, seen, info FROM devices WHERE player = ? ORDER BY linked', player).toArray();
  }

  // ---------- the book on the server ----------
  loadBook(player) {
    const row = this.sql.exec('SELECT data FROM books WHERE player = ?', player).toArray()[0];
    try { return row ? JSON.parse(row.data) : null; } catch (_) { return null; }
  }
  saveBook(player, book) {
    const data = JSON.stringify(book);
    if (data.length > MAX_BOOK_BYTES * 2) return false;
    this.sql.exec('INSERT INTO books (player, data, updated) VALUES (?, ?, ?) ON CONFLICT (player) DO UPDATE SET data = excluded.data, updated = excluded.updated',
      player, data, Date.now());
    return true;
  }
  // An admin reset: the server's copy drops its points too, keeping chapters.
  resetBook(player, at) {
    const book = this.loadBook(player);
    if (!book) return;
    const progress = book.keys?.progress || {};
    book.keys = { ...book.keys, progress: { completed: progress.completed || {}, reset: at } };
    book.counters = {};
    this.saveBook(player, mergeBook(book, {}));
  }

  // A device sends its copy of the book; it gets back the merged book and
  // the other devices' share of the running totals.
  //   { device, seen, book: { keys, stamps, own } } -> { book: { keys, stamps }, others, reset }
  syncBook({ device, seen, book, ip, env }) {
    if (typeof device !== 'string' || !/^[a-f0-9]{32}$/.test(device)) return json({ error: 'bad device' }, 400);
    const gone = this.deletedAt(device);
    if (gone) return json({ deleted: gone });
    if (this.limited('book-dev:' + device, 20, 60_000) || this.limited('book-ip:' + ip, 120, 60_000)) return json({ error: 'slow down' }, 429);
    if (!book || typeof book !== 'object' || !book.keys || typeof book.keys !== 'object') return json({ error: 'no book' }, 400);
    const player = this.seenDevice(device);
    this.noteDeviceInfo(device, env);
    const keys = travelling(book.keys);
    // The player shows in the admin console (for a recovery code) even
    // before their first scored run.
    this.player(player, cleanName(keys.profile?.futureDisplayName || keys.profile?.username) || 'Unregistered Elf', ip);
    const reset = this.resetAt(player);
    // A book that has not caught up with an admin reset sends no points;
    // the reply's `reset` tells it to clear its own.
    const stale = reset && !(Number(seen) >= reset);
    if (keys.progress) keys.progress = { ...keys.progress, reset: Math.max(Number(keys.progress.reset) || 0, stale ? 0 : reset) };
    const own = addCounters(book.own || {});
    for (const k of COUNTERS) if (!Number.isFinite(own[k]) || Math.abs(own[k]) > 1e9) own[k] = 0;
    const stamps = {};
    for (const [k, v] of Object.entries(book.stamps || {})) if (Number(v) > 0) stamps[k] = Math.min(Number(v), Date.now() + 60_000);
    const stored = this.loadBook(player) || { keys: {}, stamps: {}, counters: {} };
    if (reset) stored.keys = { ...stored.keys, progress: { ...(stored.keys?.progress || { completed: {} }), reset: Math.max(Number(stored.keys?.progress?.reset) || 0, reset) } };
    const merged = mergeBook(stored, { keys, stamps, counters: { [device]: { ...own, reset: stale ? 0 : (Number(seen) || 0) } } });
    if (!this.saveBook(player, merged)) return json({ error: 'book too big' }, 413);
    return json({ book: { keys: merged.keys, stamps: merged.stamps }, others: sumCounters(merged.counters, device), reset });
  }

  // ---------- link and recovery codes ----------
  makeCode(length) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const bytes = crypto.getRandomValues(new Uint8Array(length));
      const code = [...bytes].map(b => LINK_ALPHABET[b % LINK_ALPHABET.length]).join('');
      if (!this.sql.exec('SELECT 1 FROM link_codes WHERE code = ?', code).toArray().length) return code;
    }
    return null;
  }
  issueCode(player, kind) {
    const now = Date.now();
    this.sql.exec('DELETE FROM link_codes WHERE expires < ?', now - 7 * 86400_000);
    // One live code of each kind per player: a new one replaces the last.
    this.sql.exec('UPDATE link_codes SET expires = ? WHERE player = ? AND kind = ? AND used_at IS NULL AND expires > ?', now, player, kind, now);
    const code = this.makeCode(kind === 'recovery' ? 8 : 6);
    if (!code) return null;
    const expires = now + (kind === 'recovery' ? RECOVERY_HOURS * 3600_000 : LINK_MINUTES * 60_000);
    this.sql.exec('INSERT INTO link_codes (code, player, kind, created, expires) VALUES (?, ?, ?, ?, ?)', code, player, kind, now, expires);
    return { code, expires };
  }
  // Is this player still here (not deleted)?
  livePlayer(player) {
    return !!player && !this.deletedAt(player) && (this.sql.exec('SELECT 1 FROM players WHERE id = ?', player).toArray().length > 0 || !!this.loadBook(player));
  }

  // Settings, "Continue on another device": a 6-character code, 10 minutes, once.
  newLinkCode({ device, ip }) {
    if (!/^[a-f0-9]{32}$/.test(device)) return json({ error: 'bad device' }, 400);
    const gone = this.deletedAt(device);
    if (gone) return json({ deleted: gone });
    if (this.limited('link-new:' + device, 10, 600_000) || this.limited('link-new-ip:' + ip, 30, 600_000)) return json({ error: 'slow down' }, 429);
    const player = this.playerOf(device);
    if (!this.livePlayer(player)) return json({ error: 'This book has not reached the North Pole yet. Go online for a moment, then try again.' }, 409);
    if (this.sql.exec('SELECT banned FROM players WHERE id = ?', player).toArray()[0]?.banned) return json({ error: 'banned' }, 403);
    const issued = this.issueCode(player, 'link');
    if (!issued) return json({ error: 'no free codes' }, 503);
    return json(issued);
  }

  // "I already have a book": look at a code (peek), then use it (claim).
  useLinkCode({ device, code, ip }, claim) {
    if (!/^[a-f0-9]{32}$/.test(device)) return json({ error: 'bad device' }, 400);
    // A whole family on one Wi-Fi shares an address; codes are 28^6 and up, so
    // even the per-network limit leaves guessing hopeless.
    if (this.limited('link-try:' + ip, 100, 600_000) || this.limited('link-try-dev:' + device, 20, 600_000)) {
      return json({ error: 'Too many tries. Wait ten minutes, then try again.' }, 429);
    }
    const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const row = (clean.length === 6 || clean.length === 8)
      ? this.sql.exec('SELECT * FROM link_codes WHERE code = ?', clean).toArray()[0] : null;
    const now = Date.now();
    if (!row || row.used_at || row.expires < now || !this.livePlayer(row.player)) {
      if (claim) this.log('link', { failed: true, device: device.slice(0, 8), code: clean.slice(0, 8) });
      return json({ error: 'That code did not work. Codes work once, and only for a short time. Make a new one and try again.' }, 404);
    }
    if (this.playerOf(device) === row.player) return json({ error: 'This device already has that book.' }, 409);
    const book = this.loadBook(row.player) || { keys: {}, stamps: {}, counters: {} };
    if (!claim) return json({ kind: row.kind, summary: bookSummary(book) });
    // Claim: this device now plays for that player.
    this.sql.exec('UPDATE link_codes SET used_at = ?, used_by = ? WHERE code = ?', now, device, clean);
    this.leaveOldBook(device);
    this.sql.exec(`INSERT INTO devices (id, player, via, linked, seen) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET player = excluded.player, via = excluded.via, linked = excluded.linked, seen = excluded.seen`,
      device, row.player, row.kind, now, now);
    const name = this.sql.exec('SELECT name FROM players WHERE id = ?', row.player).toArray()[0]?.name || null;
    this.log('link', { player: row.player.slice(0, 8), name, device: device.slice(0, 8), via: row.kind });
    // No top-level `reset` here: the book's own progress carries it, and the
    // book on this device is about to be replaced, not reset.
    return json({ book: { keys: book.keys || {}, stamps: book.stamps || {} }, others: sumCounters(book.counters) });
  }

  // A device that picks another book leaves its own behind. If nobody else
  // plays that book, its runs leave the lists (books are never added together).
  // The device id is not marked deleted: it lives on under the new book.
  leaveOldBook(device) {
    const old = this.playerOf(device);
    const others = this.sql.exec('SELECT COUNT(*) AS n FROM devices WHERE player = ? AND id != ?', old, device).one().n;
    if (others > 0) return;
    for (const r of this.sql.exec('SELECT code FROM rooms WHERE host = ? AND closed = 0', old).toArray()) this.closeRoom(r.code);
    this.sql.exec('DELETE FROM runs WHERE player = ?', old);
    this.sql.exec('DELETE FROM bests WHERE player = ?', old);
    this.sql.exec('DELETE FROM plays WHERE player = ?', old);
    this.sql.exec('DELETE FROM players WHERE id = ?', old);
    this.sql.exec('DELETE FROM books WHERE player = ?', old);
    this.sql.exec('UPDATE link_codes SET expires = ? WHERE player = ? AND used_at IS NULL', Date.now(), old);
  }

  // When an admin deleted this device's player (0 = not deleted).
  deletedAt(device) {
    if (!device) return 0;
    return this.sql.exec('SELECT at FROM deleted WHERE id = ?', device).toArray()[0]?.at || 0;
  }

  // Remove players entirely: their runs, bests, usage rows and hosted rooms.
  // The events log keeps its history. Returns how many players were removed.
  deletePlayers(ids) {
    const now = Date.now();
    let removed = 0;
    for (const id of ids) {
      for (const r of this.sql.exec('SELECT code FROM rooms WHERE host = ? AND closed = 0', id).toArray()) this.closeRoom(r.code);
      removed += this.sql.exec('SELECT COUNT(*) AS n FROM players WHERE id = ?', id).one().n;
      this.sql.exec('DELETE FROM runs WHERE player = ?', id);
      this.sql.exec('DELETE FROM bests WHERE player = ?', id);
      this.sql.exec('DELETE FROM plays WHERE player = ?', id);
      this.sql.exec('DELETE FROM players WHERE id = ?', id);
      this.sql.exec('DELETE FROM books WHERE player = ?', id);
      this.sql.exec('UPDATE link_codes SET expires = ? WHERE player = ? AND used_at IS NULL', now, id);
      // Every device that played this book starts over, and none can link back to it.
      const devices = new Set([id, ...this.sql.exec('SELECT id FROM devices WHERE player = ?', id).toArray().map(d => d.id)]);
      this.sql.exec('DELETE FROM devices WHERE player = ? OR id = ?', id, id);
      for (const d of devices) this.sql.exec('INSERT INTO deleted (id, at) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET at = excluded.at', d, now);
    }
    return removed;
  }

  // Wipe everything the beta collected. See runWipe in the Worker.
  // Devices are marked deleted, so each starts over on its next sync (local
  // profile, points, tickets, perks and certificate all go). Returns the
  // room codes that were open so the Worker can close their sockets.
  // A snapshot taken just before each wipe, kept after it (last 3). It is for
  // looking at the numbers again, not a restore: devices have already started over.
  backup(now, reason) {
    this.sql.exec('CREATE TABLE IF NOT EXISTS wipe_backups (at INTEGER PRIMARY KEY, reason TEXT, data TEXT)');
    const all = t => this.sql.exec(`SELECT * FROM ${t}`).toArray();
    const data = JSON.stringify({ players: all('players'), runs: all('runs'), bests: all('bests'), devices: all('devices'), books: all('books') });
    this.sql.exec('INSERT INTO wipe_backups (at, reason, data) VALUES (?, ?, ?)', now, reason, data);
    this.sql.exec('DELETE FROM wipe_backups WHERE at NOT IN (SELECT at FROM wipe_backups ORDER BY at DESC LIMIT 3)');
  }

  wipe({ reason, at }) {
    const now = Date.now();
    const put = (k, v) => this.sql.exec('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', k, JSON.stringify(v));
    let dueAt = null;
    if (reason === 'schedule') {
      // `at` is WIPE_AT: one or more ISO times, comma separated. Each runs once.
      if (!this.setting('wipeEnabled', true)) return json({ ran: false, why: 'cancelled' });
      const done = this.setting('wipedFor', []);
      const doneList = Array.isArray(done) ? done : [String(done)];
      for (const t of String(at).split(',').map(x => x.trim()).filter(Boolean)) {
        const due = Date.parse(t);
        if (!(due > 0) || now < due || doneList.includes(t)) continue;
        doneList.push(t);
        put('wipedFor', doneList);
        if (now > due + 24 * 3600_000) { this.log('wipe', { skipped: 'WIPE_AT entry is more than 24 hours old', at: t }); continue; }
        dueAt = t;
        break;
      }
      if (!dueAt) return json({ ran: false, why: 'not due' });
    } else if (reason !== 'admin') return json({ error: 'bad reason' }, 400);
    this.backup(now, reason);
    const rooms = this.sql.exec('SELECT code FROM rooms WHERE closed = 0').toArray().map(r => r.code);
    const ids = new Set();
    for (const t of ['players', 'books']) for (const r of this.sql.exec(`SELECT ${t === 'players' ? 'id' : 'player AS id'} FROM ${t}`).toArray()) ids.add(r.id);
    for (const r of this.sql.exec('SELECT id, player FROM devices').toArray()) { ids.add(r.id); ids.add(r.player); }
    const known = this.sql.exec('SELECT COUNT(*) AS n FROM players').one().n;
    this.deletePlayers([...ids].filter(Boolean));
    for (const t of ['runs', 'bests', 'plays', 'rooms', 'hits', 'link_codes', 'events']) this.sql.exec(`DELETE FROM ${t}`);
    put('wipedAt', now);
    this.log('wipe', { reason, players: known, devices: ids.size });
    return json({ ran: true, players: known, devices: ids.size, rooms });
  }

  // This player's running totals as the lists count them: every accepted run,
  // from every device, after the newest admin reset. The book takes these as
  // the truth (net.adoptServerTotals) and adds only the runs still queued on
  // the device, so a reset, a voided run or a dropped upload always shows up
  // in the header. Hidden players get theirs too. null for a player the
  // server has never seen: that book keeps its own numbers until it reports.
  totalsOf(player) {
    if (!player || !this.sql.exec('SELECT 1 FROM players WHERE id = ?', player).toArray().length) return null;
    const row = this.sql.exec(`SELECT ${Registry.NICE} AS nice, ${Registry.NAUGHTY} AS naughty FROM runs r WHERE r.player = ? AND r.status = 'ok'`, player).toArray()[0];
    return { nice: Math.max(0, Number(row?.nice) || 0), naughty: Math.max(0, Number(row?.naughty) || 0) };
  }

  // When an admin last reset this player's scores (0 = never).
  resetAt(device) {
    if (!device) return 0;
    return this.sql.exec('SELECT reset_at FROM players WHERE id = ?', device).toArray()[0]?.reset_at || 0;
  }

  // ---------- rooms ----------
  createRoom({ device, ip }) {
    if (!this.setting('roomsOpen', true)) return json({ error: 'rooms closed' }, 503);
    if (this.limited('room-ip:' + ip, 10, 600_000)) return json({ error: 'too many rooms' }, 429);
    const banned = this.sql.exec('SELECT banned FROM players WHERE id = ?', String(device)).toArray()[0]?.banned;
    if (banned) return json({ error: 'banned' }, 403);
    this.sql.exec('UPDATE rooms SET closed = 1 WHERE closed = 0 AND seen < ?', Date.now() - 3 * 3600_000);
    for (let attempt = 0; attempt < 20; attempt++) {
      const bytes = crypto.getRandomValues(new Uint8Array(4));
      const code = [...bytes].map(b => ROOM_ALPHABET[b % ROOM_ALPHABET.length]).join('');
      const taken = this.sql.exec('SELECT 1 FROM rooms WHERE code = ? AND closed = 0', code).toArray().length;
      if (taken) continue;
      this.sql.exec(`INSERT INTO rooms (code, host, ip, created, seen, players, closed) VALUES (?, ?, ?, ?, ?, 0, 0)
        ON CONFLICT (code) DO UPDATE SET host = excluded.host, ip = excluded.ip, created = excluded.created, seen = excluded.seen, players = 0, closed = 0`,
        code, String(device).slice(0, 64), ip, Date.now(), Date.now());
      this.log('room', { code, device });
      return json({ code });
    }
    return json({ error: 'no free codes' }, 503);
  }

  checkRoom({ code, device, ip }) {
    if (this.limited('join-ip:' + ip, 30, 60_000)) return json({ ok: false, reason: 'slow down' });
    const room = this.sql.exec('SELECT * FROM rooms WHERE code = ?', code).toArray()[0];
    if (!room || room.closed) return json({ ok: false, reason: 'No room with that code.' });
    const banned = this.sql.exec('SELECT banned FROM players WHERE id = ?', String(device)).toArray()[0]?.banned;
    if (banned) return json({ ok: false, reason: 'banned' });
    return json({ ok: true, host: room.host === device });
  }

  // A finished table game, filed by the Room (never by a phone): each
  // player's share of the pot as their run's nice, and their own naughty.
  // The run id comes from the room, round and device, so filing twice
  // counts once. The usage row keeps the player's own score and the mode.
  tableRuns({ code, round, runs }) {
    const accepted = [];
    for (const r of Array.isArray(runs) ? runs.slice(0, 4) : []) {
      const id = String(r?.runId || '');
      const game = GAMES[r?.gameId];
      if (!/^[a-f0-9]{16}$/.test(id) || !game?.table || typeof r.device !== 'string' || !/^[a-f0-9]{32}$/.test(r.device)) continue;
      if (this.deletedAt(r.device)) continue;
      if (this.sql.exec('SELECT 1 FROM runs WHERE id = ?', id).toArray().length) { accepted.push(id); continue; }
      // Shares follow the player, whichever of their devices sat at the table.
      const pid = this.seenDevice(r.device);
      const p = this.player(pid, cleanName(r.name) || 'Unregistered Elf', 'table');
      const nice = Math.round(Number(r.nice)), naughty = Math.round(Number(r.naughty));
      let status = 'ok';
      if (!(nice >= 0 && nice <= game.maxNice && naughty >= 0 && naughty <= game.maxNaughty)) status = 'over cap';
      else if (p.banned) status = 'banned';
      this.sql.exec('INSERT INTO runs (id, player, game, nice, naughty, at, received, ip, status, toll) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)',
        id, pid, game.id, nice || 0, naughty || 0, Date.now(), Date.now(), 'table', status);
      if (status !== 'ok') { if (status === 'over cap') this.log('flag', { why: 'table share over cap', code, round, device: r.device, nice, naughty }); continue; }
      this.sql.exec(`INSERT INTO bests (player, game, nice, naughty, at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (player, game) DO UPDATE SET nice = MAX(nice, excluded.nice), naughty = MAX(naughty, excluded.naughty), at = excluded.at`,
        pid, game.id, nice, naughty, Date.now());
      this.play(id, pid, game.id, 'run', { difficulty: r.difficulty, failed: r.failed, nice, naughty,
        detail: { table: String(r.mode || '').slice(0, 12), own: Math.max(0, Math.round(Number(r.own)) || 0), walkout: !!r.walkout, code: String(code || '').slice(0, 4),
          tricks: Math.max(0, Math.round(Number(r.landed)) || 0), grinch: r.grinch ? String(r.grinch).slice(0, 8) : undefined } });
      accepted.push(id);
    }
    if (accepted.length) this.log('table', { code, round: String(round || '').slice(0, 40), runs: accepted.length });
    return json({ accepted });
  }

  updateRoom({ code, players, closed }) {
    this.sql.exec('UPDATE rooms SET players = ?, seen = ?, closed = CASE WHEN ? THEN 1 ELSE closed END WHERE code = ?',
      players | 0, Date.now(), closed ? 1 : 0, code);
    return json({ ok: true });
  }

  // ---------- admin ----------
  admin(route, body) {
    const now = Date.now();
    if (route === 'overview') {
      const one = (q, ...a) => this.sql.exec(q, ...a).one().n;
      return json({
        settings: { scoresOpen: this.setting('scoresOpen', true), roomsOpen: this.setting('roomsOpen', true) },
        wipe: { scheduledFor: body.wipeAt || null, enabled: this.setting('wipeEnabled', true), doneAt: this.setting('wipedAt', 0), doneFor: this.setting('wipedFor', []) },
        counts: {
          players: one('SELECT COUNT(*) AS n FROM players'),
          activePlayers24h: one('SELECT COUNT(*) AS n FROM players WHERE seen > ?', now - 86400_000),
          runs24h: one('SELECT COUNT(*) AS n FROM runs WHERE received > ?', now - 86400_000),
          rejected24h: one("SELECT COUNT(*) AS n FROM runs WHERE received > ? AND status != 'ok'", now - 86400_000),
          openRooms: one('SELECT COUNT(*) AS n FROM rooms WHERE closed = 0 AND seen > ?', now - 3 * 3600_000),
          banned: one('SELECT COUNT(*) AS n FROM players WHERE banned = 1')
        },
        rooms: this.sql.exec('SELECT code, host, created, seen, players FROM rooms WHERE closed = 0 AND seen > ? ORDER BY seen DESC LIMIT 50', now - 3 * 3600_000).toArray(),
        runs: this.sql.exec('SELECT r.id, r.player, p.name, r.game, r.nice, r.naughty, r.received, r.status FROM runs r LEFT JOIN players p ON p.id = r.player ORDER BY r.received DESC LIMIT 60').toArray(),
        events: this.sql.exec('SELECT at, kind, detail FROM events ORDER BY id DESC LIMIT 60').toArray(),
        skips: this.sql.exec("SELECT at, detail FROM events WHERE kind = 'skip' ORDER BY id DESC LIMIT 100").toArray(),
        games: Object.values(GAMES).map(g => ({ id: g.id, title: g.title, maxNice: g.maxNice, maxNaughty: g.maxNaughty }))
      });
    }
    if (route === 'games') return json({ games: this.gameReport() });
    if (route === 'wipe/enabled') {
      this.sql.exec('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', 'wipeEnabled', JSON.stringify(!!body.enabled));
      this.log('admin', { wipeEnabled: !!body.enabled });
      return json({ ok: true, enabled: !!body.enabled });
    }
    if (route === 'wipe/backups') {
      this.sql.exec('CREATE TABLE IF NOT EXISTS wipe_backups (at INTEGER PRIMARY KEY, reason TEXT, data TEXT)');
      const rows = this.sql.exec('SELECT at, reason, data FROM wipe_backups ORDER BY at DESC').toArray();
      return json({ backups: rows.map(r => ({ at: r.at, reason: r.reason, data: JSON.parse(r.data) })) });
    }
    if (route === 'players') {
      const q = '%' + String(body.query?.q || '') + '%';
      return json({ players: this.sql.exec(`SELECT p.*, COALESCE(SUM(b.nice),0) AS nice, COALESCE(SUM(b.naughty),0) AS naughty,
        (SELECT COUNT(*) FROM runs r WHERE r.player = p.id) AS runs,
        MAX(1, (SELECT COUNT(*) FROM devices d WHERE d.player = p.id)) AS devices,
        (SELECT d.info FROM devices d WHERE d.player = p.id AND d.info IS NOT NULL ORDER BY d.info_at DESC LIMIT 1) AS info FROM players p LEFT JOIN bests b ON b.player = p.id
        WHERE p.name LIKE ? OR p.id LIKE ? GROUP BY p.id ORDER BY p.seen DESC LIMIT 100`, q, q).toArray().map(r => ({ ...r, info: parseInfo(r.info) })) });
    }
    if (route === 'players/delete') {
      const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).map(String).filter(id => /^[a-f0-9]{32}$/.test(id)))].slice(0, 200);
      if (!ids.length) return json({ error: 'no players' }, 400);
      const removed = this.deletePlayers(ids);
      this.log('admin', { deleted: ids.length, players: ids.map(id => id.slice(0, 8)) });
      return json({ ok: true, removed });
    }
    let m;
    // Old phone gone: an 8-character recovery code, 24 hours, once. Logged.
    if ((m = route.match(/^players\/([a-f0-9]{32})\/recovery$/))) {
      const id = m[1];
      const p = this.sql.exec('SELECT name FROM players WHERE id = ?', id).toArray()[0];
      if (!this.livePlayer(id)) return json({ error: 'No such player.' }, 404);
      const issued = this.issueCode(id, 'recovery');
      if (!issued) return json({ error: 'no free codes' }, 503);
      this.log('recovery', { player: id.slice(0, 8), name: p?.name || null, code: issued.code, expires: issued.expires });
      return json({ ok: true, ...issued, name: p?.name || null });
    }
    if ((m = route.match(/^players\/([a-f0-9]{32})\/devices$/))) {
      const id = m[1];
      const list = this.devicesOf(id);
      if (!list.some(d => d.id === id) && this.livePlayer(id)) list.unshift({ id, via: 'first', linked: null, seen: null });
      const codes = this.sql.exec('SELECT kind, created, expires, used_at FROM link_codes WHERE player = ? ORDER BY created DESC LIMIT 10', id).toArray();
      return json({ devices: list.map(d => ({ id: d.id, short: d.id.slice(0, 8), via: d.via, linked: d.linked, seen: d.seen, first: d.id === id, info: parseInfo(d.info) })), codes });
    }
    // Unlink a device that got a book by mistake: it starts over as someone new.
    // A player's first device cannot be unlinked (delete the player instead).
    if ((m = route.match(/^devices\/([a-f0-9]{32})\/unlink$/))) {
      const d = m[1];
      const row = this.sql.exec('SELECT player FROM devices WHERE id = ?', d).toArray()[0];
      if (!row || row.player === d) return json({ error: 'That is not a linked device.' }, 400);
      this.sql.exec('DELETE FROM devices WHERE id = ?', d);
      this.sql.exec('INSERT INTO deleted (id, at) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET at = excluded.at', d, Date.now());
      this.log('admin', { unlinked: d.slice(0, 8), player: row.player.slice(0, 8) });
      return json({ ok: true });
    }
    if ((m = route.match(/^players\/([a-f0-9]{32})$/))) {
      const id = m[1];
      if ('banned' in body) this.sql.exec('UPDATE players SET banned = ? WHERE id = ?', body.banned ? 1 : 0, id);
      if ('hidden' in body) this.sql.exec('UPDATE players SET hidden = ? WHERE id = ?', body.hidden ? 1 : 0, id);
      if (typeof body.name === 'string') this.sql.exec("UPDATE players SET name = ?, note = 'renamed by admin' WHERE id = ?", cleanName(body.name), id);
      if (body.resetScores) {
        this.sql.exec('UPDATE players SET reset_at = ? WHERE id = ?', Date.now(), id);
        this.sql.exec('DELETE FROM bests WHERE player = ?', id);
        this.sql.exec("UPDATE runs SET status = 'reset' WHERE player = ? AND status = 'ok'", id);
        this.resetBook(id, this.resetAt(id));
      }
      if (body.banned) { // banning a player also closes rooms they host
        for (const r of this.sql.exec('SELECT code FROM rooms WHERE host = ? AND closed = 0', id).toArray()) this.closeRoom(r.code);
      }
      this.log('admin', { player: id, ...body, query: undefined });
      return json({ ok: true });
    }
    if ((m = route.match(/^runs\/([a-f0-9]{16})\/void$/))) {
      const run = this.sql.exec('SELECT * FROM runs WHERE id = ?', m[1]).toArray()[0];
      if (!run) return json({ error: 'not found' }, 404);
      this.sql.exec("UPDATE runs SET status = 'voided' WHERE id = ?", m[1]);
      // Rebuild that player's best for the game from remaining good runs.
      this.sql.exec('DELETE FROM bests WHERE player = ? AND game = ?', run.player, run.game);
      this.sql.exec(`INSERT INTO bests (player, game, nice, naughty, at) SELECT player, game, MAX(nice), MAX(naughty), MAX(received)
        FROM runs WHERE player = ? AND game = ? AND status = 'ok' GROUP BY player, game`, run.player, run.game);
      this.log('admin', { voided: m[1] });
      return json({ ok: true });
    }
    if ((m = route.match(/^rooms\/([A-Z]{4})\/close$/))) {
      this.closeRoom(m[1]);
      this.log('admin', { closedRoom: m[1] });
      return json({ ok: true });
    }
    if (route === 'settings') {
      for (const key of ['scoresOpen', 'roomsOpen']) {
        if (key in body) this.sql.exec('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, JSON.stringify(!!body[key]));
      }
      this.log('admin', { settings: { scoresOpen: body.scoresOpen, roomsOpen: body.roomsOpen } });
      return json({ ok: true });
    }
    return json({ error: 'not found' }, 404);
  }

  closeRoom(code) {
    this.sql.exec('UPDATE rooms SET closed = 1 WHERE code = ?', code);
  }
}

// ======================================================================
// Room: one table (one per room code). Up to 4 seats. The Room is a light
// referee, not a game server: it keeps the seats, the table options, the
// vote, the round (game, mode, difficulty, seed, start time), who has
// finished, the pot split and the night's tally. Every phone plays the
// round on its own from the shared seed. State lives in the Durable
// Object's storage, so the table survives the Room going to sleep
// (WebSocket Hibernation API) and phones leaving for a game page and back.
// Rules shared with the client: web/src/core/table-rules.js.
// ======================================================================
export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.table = null;
    ctx.blockConcurrencyWhile(async () => { this.table = (await ctx.storage.get('table')) || null; });
  }

  // ---------- state ----------
  fresh(code) {
    return { code, created: Date.now(), phase: 'lobby', options: { santa: true }, seats: [], hostDevice: null, voteNo: 0,
      vote: null, round: null, last: null, santa: null, tally: { rounds: 0, players: {} }, kicks: { voteNo: 0, used: false }, kicked: {}, roundNo: 0 };
  }
  async save() { await this.ctx.storage.put('table', this.table); }

  sockets(device) { return this.ctx.getWebSockets().filter(ws => ws.deserializeAttachment()?.device === device); }
  connected(seat) { return this.sockets(seat.device).length > 0; }
  seatOf(device) { return this.table.seats.find(s => s.device === device) || null; }
  hostSeat() { return this.table.seats.find(s => s.device === this.table.hostDevice) || null; }

  publicState() {
    const t = this.table, r = t.round;
    return {
      code: t.code, phase: t.phase, options: t.options, voteNo: t.voteNo, now: Date.now(),
      seats: t.seats.map(s => ({ seat: s.seat, name: s.name, host: s.device === t.hostDevice, connected: this.connected(s), cookie: !!s.cookie, badges: s.badges || null, webgpu: s.webgpu ?? null }))
        .sort((a, b) => a.seat - b.seat),
      vote: t.vote && { deadline: t.vote.deadline, games: t.vote.games, ballots: t.vote.ballots },
      round: r && {
        id: r.id, no: r.no, game: r.game, mode: r.mode, difficulty: r.difficulty, seed: r.seed, ties: r.ties,
        players: r.players, ready: r.ready, loaded: r.loaded, startAt: r.startAt, readyDeadline: r.readyDeadline,
        paused: !!r.paused, done: Object.keys(r.results).map(Number),
        cookies: r.cookies, ornaments: r.ornaments || null,
        // Never who the Grinch is, or anyone's charges: those go privately.
        grinchOn: !!r.grinchOn, feed: r.feed || [],
        accuse: r.accuse ? { deadline: r.accuse.deadline, seats: (r.rows || []).map(x => x.seat), voted: Object.keys(r.accuse.votes).map(Number) } : null
      },
      last: t.last, santa: t.santa, tally: t.tally,
      kicksLeft: t.kicks.voteNo === t.voteNo && t.kicks.used ? 0 : 1
    };
  }

  send(ws, msg) { try { ws.send(JSON.stringify(msg)); } catch (_) { /* gone */ } }
  broadcast(msg, except) {
    const text = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) if (ws !== except && ws.deserializeAttachment()?.device) { try { ws.send(text); } catch (_) { /* gone */ } }
  }
  async changed() {
    await this.save();
    this.broadcast({ type: 'state', state: this.publicState() });
    await this.schedule();
  }

  // One alarm at a time: the nearest deadline, or a check-in while a round runs.
  async schedule() {
    const t = this.table, r = t.round, times = [];
    if (t.phase === 'voting' && t.vote) times.push(t.vote.deadline);
    if (t.phase === 'ready' && r) times.push(r.readyDeadline);
    if (t.phase === 'playing' && r) {
      if (!r.startAt) times.push(r.loadDeadline);
      if (r.finishDeadline && !r.paused) times.push(r.finishDeadline);
      times.push(Date.now() + 30_000);
    }
    if (t.phase === 'santa' && t.santa) times.push(t.santa.deadline);
    if (t.phase === 'accuse' && r?.accuse) times.push(r.accuse.deadline);
    if (this.hostSeat() && !this.connected(this.hostSeat())) times.push(Date.now() + TR.DROP_MS);
    if (times.length) await this.ctx.storage.setAlarm(Math.max(Date.now() + 50, Math.min(...times)));
    else await this.ctx.storage.deleteAlarm();
  }

  async alarm() {
    if (!this.table) return;
    await this.tick();
    await this.changed();
  }

  // Deadlines and housekeeping. Safe to call at any time.
  async tick() {
    const t = this.table, r = t.round, now = Date.now();
    this.migrateHost();
    if (t.phase === 'voting' && t.vote && now >= t.vote.deadline) this.closeVote();
    if (t.phase === 'ready' && r && now >= r.readyDeadline) this.launchRound();
    if (t.phase === 'playing' && r) {
      if (!r.startAt && now >= r.loadDeadline) this.startRound();
      if (r.finishDeadline && !r.paused && now >= r.finishDeadline) await this.finishRound();
      else if (this.roundSettled()) await this.finishRound();
    }
    if (t.phase === 'accuse' && r?.accuse && (now >= r.accuse.deadline || this.accuseSettled())) await this.settleRound();
    if (t.phase === 'santa' && t.santa && now >= t.santa.deadline) await this.endSanta(true);
  }

  // The host role moves to the longest-seated connected player when the
  // host has been gone for a minute.
  migrateHost() {
    const t = this.table, host = this.hostSeat();
    if (host && (this.connected(host) || Date.now() - (host.lastSeen || 0) < TR.DROP_MS)) return;
    const next = t.seats.filter(s => this.connected(s)).sort((a, b) => a.joined - b.joined)[0];
    if (next) t.hostDevice = next.device;
  }

  // ---------- connections ----------
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/close') {
      for (const ws of this.ctx.getWebSockets()) {
        try { ws.send(JSON.stringify({ type: 'closed' })); ws.close(4000, 'The room was closed.'); } catch (_) { /* gone */ }
      }
      return json({ ok: true });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const refuse = (code, reason) => {
      server.send(JSON.stringify({ type: 'error', error: reason, fatal: true }));
      server.close(code, reason);
      return new Response(null, { status: 101, webSocket: client });
    };
    const code = url.searchParams.get('code');
    if (url.searchParams.get('ok') !== '1') return refuse(4004, url.searchParams.get('reason') || 'Room unavailable.');
    const device = url.searchParams.get('device') || '';
    if (!/^[a-f0-9]{32}$/.test(device)) return refuse(4004, 'Room unavailable.');
    if (!this.table) this.table = this.fresh(code);
    const t = this.table, now = Date.now();
    if (t.kicked[device] != null && t.kicked[device] === t.voteNo) {
      return refuse(4005, 'The host removed you from this game. You can sit down again when the next vote starts.');
    }
    let seat = this.seatOf(device);
    if (!seat) {
      if (t.seats.length >= TR.MAX_SEATS) {
        // A seat that has been empty for a minute, and is not in a game, can be taken.
        const inRound = s => t.round && ['ready', 'playing'].includes(t.phase) && t.round.players.includes(s.seat);
        const free = t.seats.find(s => !this.connected(s) && now - (s.lastSeen || 0) > TR.DROP_MS && !inRound(s));
        if (!free) return refuse(4003, 'This table is full. A table seats 4.');
        t.seats = t.seats.filter(s => s !== free);
      }
      const taken = new Set(t.seats.map(s => s.seat));
      const index = [0, 1, 2, 3].find(i => !taken.has(i));
      seat = { seat: index, device, name: url.searchParams.get('name') || 'Unregistered Elf', joined: now, lastSeen: now, cookie: null };
      t.seats.push(seat);
    } else {
      seat.name = url.searchParams.get('name') || seat.name;
    }
    // The phone that set the table is the host. It takes the role back on
    // return unless someone else has been handed it and is still here.
    const current = this.hostSeat();
    if (!current || (url.searchParams.get('host') === '1' && (current.device === device || !this.connected(current)))) t.hostDevice = device;
    // A device reconnecting replaces its old socket.
    for (const ws of this.sockets(device)) if (ws !== server) { try { ws.serializeAttachment({}); ws.close(4001, 'replaced'); } catch (_) { /* */ } }
    server.serializeAttachment({ device, seat: seat.seat, tokens: 10, at: now });
    seat.lastSeen = now;
    this.migrateHost();
    server.send(JSON.stringify({ type: 'welcome', seat: seat.seat, state: this.publicState() }));
    await this.changed();
    this.ctx.waitUntil(registry(this.env).fetch('https://registry/rooms/update', {
      method: 'POST', body: JSON.stringify({ code: t.code, players: t.seats.filter(s => this.connected(s)).length })
    }));
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, raw) {
    const me = ws.deserializeAttachment();
    if (!me?.device || !this.table) return;
    const now = Date.now();
    // Live positions (Santa's Coming): relayed to the other phones in the
    // round and never stored, with their own bucket (12 a second) so they
    // don't eat into the moves'.
    // Santa Cam: the player in Santa After Hours sends their spot and Santa's
    // to the watching phones, through the same bucket, never stored.
    if (typeof raw === 'string' && raw.startsWith('{"type":"cam",')) {
      me.ptokens = Math.min(12, (me.ptokens ?? 12) + (now - (me.pat || now)) / 80);
      me.pat = now;
      if (me.ptokens < 1 || raw.length > 512) { ws.serializeAttachment(me); return; }
      me.ptokens -= 1;
      ws.serializeAttachment(me);
      const t = this.table, seat = this.seatOf(me.device);
      if (!seat || t.phase !== 'santa' || !t.santa?.seats.includes(seat.seat) || t.santa.done.includes(seat.seat)) return;
      let msg;
      try { msg = JSON.parse(raw); } catch (_) { return; }
      if (!msg.d || typeof msg.d !== 'object' || Array.isArray(msg.d)) return;
      seat.lastSeen = now;
      this.broadcast({ type: 'cam', from: seat.seat, d: msg.d }, ws);
      return;
    }
    // Ornament Sorting Arena: the phone running the pit sends the moving
    // ornaments about 8 times a second. Relayed like positions, never stored,
    // with a bucket of its own (10 a second, up to 2,000 characters).
    if (typeof raw === 'string' && raw.startsWith('{"type":"pit"')) {
      me.ktokens = Math.min(10, (me.ktokens ?? 10) + (now - (me.kat || now)) / 100);
      me.kat = now;
      if (me.ktokens < 1 || raw.length > 2000) { ws.serializeAttachment(me); return; }
      me.ktokens -= 1;
      ws.serializeAttachment(me);
      const t = this.table, r = t.round, seat = this.seatOf(me.device);
      if (!seat || t.phase !== 'playing' || !r?.startAt || now < r.startAt || r.paused || !r.players.includes(seat.seat)) return;
      if (!GAMES[r.game]?.table?.pit) return;
      let msg;
      try { msg = JSON.parse(raw); } catch (_) { return; }
      if (!msg.d || typeof msg.d !== 'object' || Array.isArray(msg.d)) return;
      seat.lastSeen = now;
      this.broadcast({ type: 'pit', round: r.id, from: seat.seat, d: msg.d }, ws);
      return;
    }
    if (typeof raw === 'string' && raw.startsWith('{"type":"pos"')) {
      me.ptokens = Math.min(12, (me.ptokens ?? 12) + (now - (me.pat || now)) / 80);
      me.pat = now;
      if (me.ptokens < 1 || raw.length > 512) { ws.serializeAttachment(me); return; }
      me.ptokens -= 1;
      ws.serializeAttachment(me);
      const t = this.table, r = t.round, seat = this.seatOf(me.device);
      if (!seat || t.phase !== 'playing' || !r?.startAt || now < r.startAt || r.paused || !r.players.includes(seat.seat)) return;
      let msg;
      try { msg = JSON.parse(raw); } catch (_) { return; }
      if (!msg.d || typeof msg.d !== 'object' || Array.isArray(msg.d)) return;
      seat.lastSeen = now;
      this.broadcast({ type: 'pos', round: r.id, from: seat.seat, d: msg.d }, ws);
      return;
    }
    // Token bucket: about 10 messages per second, 2 KB each.
    me.tokens = Math.min(10, me.tokens + (now - me.at) / 100);
    me.at = now;
    if (me.tokens < 1 || typeof raw !== 'string' || raw.length > 2048) {
      ws.serializeAttachment(me);
      this.send(ws, { type: 'error', error: 'slow down' });
      return;
    }
    me.tokens -= 1;
    ws.serializeAttachment(me);
    let msg;
    try { msg = JSON.parse(raw); } catch (_) { return; }
    const seat = this.seatOf(me.device);
    if (!seat) return;
    seat.lastSeen = now;
    const err = text => this.send(ws, { type: 'error', error: text });
    const t = this.table, r = t.round, isHost = me.device === t.hostDevice;
    switch (msg?.type) {
      case 'ping': this.send(ws, { type: 'pong', t: msg.t, now }); return;
      case 'message': this.broadcast({ type: 'message', from: seat.seat, data: msg.data }, ws); return;   // the bell
      case 'cookie': {
        const points = TR.packCookie(msg.points);
        seat.cookie = points;
        break;
      }
      case 'caps': {   // what this phone can run: { webgpu } (Santa's Coming needs it)
        seat.webgpu = msg.webgpu === true;
        break;
      }
      case 'ornament': {   // the player's Orientation ornament, for Lost in the Tinsel
        seat.ornament = TR.packOrnament(msg.design);
        break;
      }
      case 'options': {
        if (!isHost) return err('Only the host can change the table options.');
        if (!['lobby', 'results'].includes(t.phase)) return err('Table options can change between games.');
        t.options.santa = !!msg.santa;
        break;
      }
      case 'vote-open': {
        if (!isHost) return err('Only the host can start the vote.');
        if (!['lobby', 'results'].includes(t.phase)) return err(t.phase === 'santa' ? 'Wait for Santa After Hours to finish.' : 'A game is already on.');
        const present = t.seats.filter(s => this.connected(s));
        if (present.length < 2) return err('A table game needs at least 2 players.');
        t.voteNo += 1;
        t.kicks = { voteNo: t.voteNo, used: false };
        for (const d of Object.keys(t.kicked)) if (t.kicked[d] < t.voteNo) delete t.kicked[d];
        t.vote = { deadline: now + TR.VOTE_MS, games: TR.tableGames(present.length, { webgpu: present.every(s => s.webgpu) }).map(g => g.id), ballots: {} };
        t.phase = 'voting';
        t.santa = null;
        break;
      }
      case 'vote': {
        if (t.phase !== 'voting') return;
        const g = GAMES[msg.game];
        if (!g?.table || !t.vote.games.includes(g.id)) return err('That game is not on the menu.');
        t.vote.ballots[seat.seat] = {
          game: g.id,
          mode: g.table.modes.includes(msg.mode) ? msg.mode : g.table.modes[0],
          difficulty: g.table.difficulties.some(d => d.id === msg.difficulty) ? msg.difficulty : g.table.difficulty,
          grinch: msg.grinch !== false
        };
        const present = t.seats.filter(s => this.connected(s));
        if (present.every(s => t.vote.ballots[s.seat])) this.closeVote();
        break;
      }
      case 'ready': {
        if (t.phase !== 'ready' || !r?.players.includes(seat.seat)) return;
        if (!r.ready.includes(seat.seat)) r.ready.push(seat.seat);
        if (r.players.every(p => r.ready.includes(p) || !this.connectedSeat(p))) this.launchRound();
        break;
      }
      case 'loaded': {
        if (t.phase !== 'playing' || !r || msg.round !== r.id || !r.players.includes(seat.seat)) return err('That game is over.');
        if (!r.loaded.includes(seat.seat)) r.loaded.push(seat.seat);
        this.sendCharges(ws, r, seat.seat);
        // A phone that reopens the game mid-round gets the moves so far.
        if (r.startAt && r.acts?.length) this.send(ws, { type: 'acts', round: r.id, list: r.acts });
        if (r.startAt) { this.send(ws, { type: 'start', round: r.id, startAt: r.startAt, now }); break; }
        if (r.players.every(p => r.loaded.includes(p))) this.startRound();
        break;
      }
      case 'score': {
        if (t.phase !== 'playing' || !r?.players.includes(seat.seat)) return;
        const cap = GAMES[r.game] || {};
        this.broadcast({ type: 'score', seat: seat.seat, nice: clampInt(msg.nice, 0, cap.maxNice || 1000), naughty: clampInt(msg.naughty, 0, cap.maxNaughty || 500) }, ws);
        return;
      }
      case 'result':
      case 'walkout': {
        if (t.phase !== 'playing' || !r || msg.round !== r.id || !r.players.includes(seat.seat) || r.results[seat.seat]) return;
        const g = GAMES[r.game];
        const nice = Math.round(Number(msg.nice)), naughty = Math.round(Number(msg.naughty));
        if (msg.type === 'result' && !(nice >= 0 && nice <= g.maxNice && naughty >= 0 && naughty <= g.maxNaughty)) {
          this.ctx.waitUntil(registry(this.env).fetch('https://registry/rooms/flag', { method: 'POST', body: JSON.stringify({ code: t.code, device: me.device, game: r.game, nice, naughty }) }));
          return err('That score is over the game’s limit and was not counted.');
        }
        r.results[seat.seat] = msg.type === 'walkout' ? { walkout: true, nice: 0, naughty: clampInt(msg.naughty, 0, g.maxNaughty) }
          : { nice, naughty, failed: !!msg.failed, bestPossible: clampInt(msg.bestPossible, 0, g.maxNice) };
        // A seat badge (Grandma's 🥒): only the game's own, and one per round.
        if (msg.type === 'result' && msg.badge && msg.badge === g.table?.badge && TR.BADGES[msg.badge]
          && !Object.values(r.results).some(x => x.badge)) r.results[seat.seat].badge = msg.badge;
        if (!r.finishDeadline) r.finishDeadline = now + TR.FINISH_MS;
        if (this.roundSettled()) await this.finishRound();
        break;
      }
      case 'pause':
      case 'resume': {
        if (!isHost) return err('Only the host can pause the game.');
        if (t.phase !== 'playing' || !r?.startAt) return;
        if (msg.type === 'pause' && !r.paused) { r.paused = true; r.pausedAt = now; }
        else if (msg.type === 'resume' && r.paused) {
          r.paused = false;
          if (r.finishDeadline) r.finishDeadline += now - r.pausedAt;
        } else return;
        this.broadcast({ type: msg.type, round: r.id, by: seat.seat });
        break;
      }
      case 'kick': {
        if (!isHost) return err('Only the host can remove a player.');
        const target = t.seats.find(s => s.seat === Number(msg.seat));
        if (!target || target.device === me.device) return;
        if (t.kicks.voteNo === t.voteNo && t.kicks.used) return err('You have used this game’s kick.');
        t.kicks = { voteNo: t.voteNo, used: true };
        t.kicked[target.device] = t.voteNo;
        t.seats = t.seats.filter(s => s !== target);
        if (r && r.players.includes(target.seat)) {
          r.players = r.players.filter(p => p !== target.seat);
          r.kicked = (r.kicked || []).concat(target.seat);
          delete r.results[target.seat];
          if (r.rows) r.rows = r.rows.filter(x => x.seat !== target.seat);
          if (r.accuse) { delete r.accuse.votes[target.seat]; for (const k of Object.keys(r.accuse.votes)) if (r.accuse.votes[k] === target.seat) delete r.accuse.votes[k]; }
        }
        for (const sock of this.sockets(target.device)) {
          this.send(sock, { type: 'kicked', reason: 'The host removed you from this game. You can sit down again when the next vote starts.' });
          try { sock.serializeAttachment({}); sock.close(4005, 'removed'); } catch (_) { /* gone */ }
        }
        if (t.phase === 'playing' && r && this.roundSettled()) await this.finishRound();
        else if (t.phase === 'accuse' && r && this.accuseSettled()) await this.settleRound();
        break;
      }
      case 'act': {
        // A move in a shared round (Returns Desk, Choir Practice): numbered
        // here and sent to every phone, the sender too, so all phones apply
        // the same moves in the same order.
        if (t.phase !== 'playing' || !r?.startAt || now < r.startAt || r.paused || !r.players.includes(seat.seat) || r.results[seat.seat]) return;
        if (!msg.data || typeof msg.data !== 'object' || Array.isArray(msg.data)) return;
        r.acts = r.acts || [];
        if (r.acts.length >= (GAMES[r.game]?.table?.maxActs || 800)) return err('Too many moves this round.');
        const a = { seq: r.acts.length + 1, from: seat.seat, data: msg.data };
        r.acts.push(a);
        this.broadcast({ type: 'act', round: r.id, ...a });
        await this.save();
        return;
      }
      case 'earn': {
        // Playing well earns a trick (each game says what counts).
        if (!this.tricksLive(r) || !r.players.includes(seat.seat) || r.results[seat.seat]) return;
        if (!TR.canTrick(r.mode, seat.seat, r.grinch)) return;
        if (now - (r.lastEarn[seat.seat] || 0) < TR.EARN_GAP_MS) return;
        if ((r.charges[seat.seat] || 0) >= TR.MAX_CHARGES) return;
        r.lastEarn[seat.seat] = now;
        r.charges[seat.seat] = (r.charges[seat.seat] || 0) + 1;
        this.sendCharges(ws, r, seat.seat, { earned: true });
        break;
      }
      case 'trick': {
        if (!this.tricksLive(r) || !r.players.includes(seat.seat) || r.results[seat.seat]) return err('Tricks only work while the game is running.');
        if (!TR.canTrick(r.mode, seat.seat, r.grinch)) return err('Tricks are not on in this game.');
        const trick = (GAMES[r.game].table.tricks || []).find(x => x.id === msg.trick);
        if (!trick) return err('That trick is not in this game.');
        if (!(r.charges[seat.seat] > 0)) return err('No tricks left. Play well to earn another.');
        const target = Number(msg.target);
        if (target === seat.seat || !r.players.includes(target) || r.results[target] || !this.connectedSeat(target)) return err('That player can’t be tricked right now.');
        const secret = r.grinch === seat.seat && TR.isTeam(r.mode);
        let victim = target, bounced = false;
        if ((r.guard[target] || 0) > now) {
          // A seat that was just tricked is guarded. The Grinch keeps the
          // charge; in White Elephant Rules the trick bounces back.
          if (secret) return err('They were just tricked. Try again in a few seconds.');
          victim = seat.seat;
          bounced = true;
        }
        r.charges[seat.seat] -= 1;
        const landsAt = now + TR.TRICK_LEAD_MS;
        r.guard[victim] = landsAt + TR.TRICK_GUARD_MS;
        const log = r.log[seat.seat] || (r.log[seat.seat] = { sent: 0, landed: 0, bounced: 0, got: 0 });
        log.sent += 1;
        if (bounced) log.bounced += 1; else log.landed += 1;
        const vlog = r.log[victim] || (r.log[victim] = { sent: 0, landed: 0, bounced: 0, got: 0 });
        vlog.got += 1;
        const from = secret ? null : seat.seat;
        const shown = { id: trick.id, name: trick.name };
        r.feed = (r.feed || []).concat({ from, target, victim, trick: shown, bounced, at: now }).slice(-12);
        for (const sock of this.sockets(this.table.seats.find(x => x.seat === victim).device)) {
          this.send(sock, { type: 'trick', round: r.id, trick: shown, from, landsAt, now, bounced });
        }
        this.sendCharges(ws, r, seat.seat, { sent: { target, trick: shown, bounced } });
        break;
      }
      case 'accuse': {
        if (t.phase !== 'accuse' || !r?.accuse) return;
        if (!r.rows.some(x => x.seat === seat.seat)) return err('Only players in this game can vote.');
        const who = Number(msg.seat);
        if (who === seat.seat || !r.rows.some(x => x.seat === who)) return err('Pick another player.');
        r.accuse.votes[seat.seat] = who;
        if (this.accuseSettled()) await this.settleRound();
        break;
      }
      case 'santa-done': {
        if (t.phase !== 'santa' || !t.santa || !t.santa.seats.includes(seat.seat)) return;
        if (!t.santa.done.includes(seat.seat)) t.santa.done.push(seat.seat);
        if (t.santa.seats.every(p => t.santa.done.includes(p) || !this.connectedSeat(p))) await this.endSanta(false);
        break;
      }
      case 'cam-act': {
        // A watcher rings a bell in the player's hallway or distracts Santa.
        if (t.phase !== 'santa' || !t.santa) return err('Santa Cam is only on while someone is in Santa After Hours.');
        const target = Number(msg.target);
        if (!t.santa.seats.includes(target) || t.santa.done.includes(target)) return err('That trip is over.');
        if (t.santa.seats.includes(seat.seat) && !t.santa.done.includes(seat.seat)) return;
        if (!['bell', 'distract'].includes(msg.kind)) return;
        t.santa.fees = t.santa.fees || {};
        t.santa.lastCam = t.santa.lastCam || {};
        if (now - (t.santa.lastCam[seat.seat] || 0) < TR.CAM_GAP_MS) return err('One Santa Cam action every 10 seconds.');
        if ((t.santa.fees[seat.seat] || 0) + TR.CAM_FEE > TR.CAM_FEE_CAP) return err('That’s enough meddling for one trip.');
        t.santa.lastCam[seat.seat] = now;
        t.santa.fees[seat.seat] = (t.santa.fees[seat.seat] || 0) + TR.CAM_FEE;
        const act = { type: 'cam-act', kind: msg.kind, from: seat.seat, name: seat.name,
          x: clampNum(msg.x, -2.3, 2.3), z: clampNum(msg.z, -1000, 1000) };
        for (const s of t.seats.filter(x => x.seat === target)) for (const sock of this.sockets(s.device)) this.send(sock, act);
        this.broadcast({ type: 'cam-note', kind: msg.kind, from: seat.seat, target });
        break;
      }
      default: return;
    }
    await this.changed();
  }

  connectedSeat(n) { const s = this.table.seats.find(x => x.seat === n); return !!s && this.connected(s); }

  // Tricks can be earned and sent once the round has started and while it
  // isn't paused.
  tricksLive(r) {
    return this.table.phase === 'playing' && r && r.startAt && Date.now() >= r.startAt && !r.paused && r.charges;
  }

  // A player's own trick charges and role, sent only to their phone.
  sendCharges(ws, r, seat, extra = {}) {
    if (!r.charges) return;
    const can = TR.canTrick(r.mode, seat, r.grinch);
    this.send(ws, { type: 'charges', round: r.id, can, charges: can ? r.charges[seat] || 0 : 0, grinch: r.grinch === seat, ...extra });
  }

  // Everyone in the split who is still here has named someone.
  accuseSettled() {
    const r = this.table.round;
    return !!r?.accuse && r.rows.every(x => r.accuse.votes[x.seat] != null || !this.connectedSeat(x.seat));
  }

  closeVote() {
    const t = this.table, present = t.seats.filter(s => this.connected(s));
    const pick = TR.tally(t.vote.ballots, present.length);
    if (!pick) { t.phase = 'lobby'; t.vote = null; return; }
    t.roundNo += 1;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const players = present.map(s => s.seat).sort((a, b) => a - b);
    t.round = {
      id: t.code + '-' + t.roundNo + '-' + seed.toString(36), no: t.roundNo, game: pick.game, mode: pick.mode, difficulty: pick.difficulty, seed,
      ties: pick.ties, players, ready: [], loaded: [], results: {}, startAt: null, readyDeadline: Date.now() + TR.READY_MS, grinchOn: !!pick.grinch,
      cookies: pick.game === 'cookie-cutter' ? Object.fromEntries(present.filter(s => s.cookie).map(s => [s.seat, s.cookie])) : null,
      ornaments: pick.game === 'hidden-find' ? Object.fromEntries(present.filter(s => s.ornament).map(s => [s.seat, s.ornament])) : null
    };
    t.vote.closed = true;
    t.phase = 'ready';
  }

  launchRound() {
    const t = this.table, r = t.round;
    r.players = r.players.filter(p => this.connectedSeat(p));
    if (r.players.length < 2) { t.phase = 'lobby'; t.round = null; return; }
    t.phase = 'playing';
    r.loadDeadline = Date.now() + TR.LOAD_MS;
    // Tricks: charges, earn times, guards and a log per seat. The Grinch is
    // picked now, from the players who actually made it to the game.
    r.charges = {}; r.lastEarn = {}; r.guard = {}; r.log = {}; r.feed = [];
    r.grinch = null;
    if (r.grinchOn && TR.isTeam(r.mode) && r.players.length >= TR.GRINCH_MIN_PLAYERS) {
      r.grinch = r.players[crypto.getRandomValues(new Uint32Array(1))[0] % r.players.length];
      r.charges[r.grinch] = TR.GRINCH_CHARGES;
    } else r.grinchOn = false;
  }

  startRound() {
    const r = this.table.round;
    if (r.startAt) return;
    r.startAt = Date.now() + TR.COUNTDOWN_MS;
    this.broadcast({ type: 'start', round: r.id, startAt: r.startAt, now: Date.now() });
  }

  // Everyone in the round has finished, walked out, or dropped for a minute.
  roundSettled() {
    const t = this.table, r = t.round, now = Date.now();
    return r.players.every(p => {
      if (r.results[p]) return true;
      const s = t.seats.find(x => x.seat === p);
      return !s || (!this.connected(s) && now - (s.lastSeen || 0) > TR.DROP_MS);
    });
  }

  async finishRound() {
    const t = this.table, r = t.round;
    if (t.phase !== 'playing') return;
    // Who is in the split: everyone who finished or walked out, plus anyone
    // still connected at the deadline (they count as walking out). A dropped
    // connection is left out, so the table isn't punished for bad Wi-Fi.
    const rows = [];
    for (const p of r.players) {
      const s = t.seats.find(x => x.seat === p);
      if (r.results[p]) rows.push({ seat: p, ...r.results[p] });
      else if (s && this.connected(s)) rows.push({ seat: p, walkout: true, nice: 0, naughty: 0 });
    }
    for (const x of rows) x.landed = r.log?.[x.seat]?.landed || 0;
    r.rows = rows;
    // With a Secret Grinch, the table names a suspect before the split.
    if (r.grinch != null && rows.some(x => x.seat === r.grinch) && rows.length >= 2) {
      t.phase = 'accuse';
      r.accuse = { deadline: Date.now() + TR.ACCUSE_MS, votes: {} };
      return;
    }
    await this.settleRound();
  }

  async settleRound() {
    const t = this.table, r = t.round;
    if (!['playing', 'accuse'].includes(t.phase) || !r?.rows) return;
    const rows = r.rows;
    let grinch = null;
    if (r.accuse && r.grinch != null && rows.some(x => x.seat === r.grinch)) {
      const verdict = TR.accuse(r.accuse.votes, r.grinch);
      grinch = { seat: r.grinch, caught: verdict.caught, counts: verdict.counts, top: verdict.top, votes: r.accuse.votes };
    }
    const host = this.hostSeat();
    const out = TR.split(r.game, r.mode, rows, host ? host.seat : -1, { santa: !!t.options.santa, grinch });
    const nameOf = p => t.seats.find(x => x.seat === p)?.name || 'Someone';
    t.last = {
      round: r.id, no: r.no, game: r.game, mode: r.mode, difficulty: r.difficulty,
      pot: out.pot, share: out.share, leftover: out.leftover, tier: out.tier, bonus: out.bonus, santaOn: !!t.options.santa,
      grinchBonus: out.grinchBonus, grinchOn: !!r.grinchOn,
      grinch: grinch && { seat: grinch.seat, name: nameOf(grinch.seat), caught: grinch.caught, counts: grinch.counts, top: grinch.top },
      feed: r.feed || [],
      // who: the first 8 characters of the player's device id, so a phone can
      // tell its own row from a later player in the same seat.
      rows: out.rows.map(x => ({ seat: x.seat, who: (t.seats.find(y => y.seat === x.seat)?.device || '').slice(0, 8), name: nameOf(x.seat), nice: x.nice, naughty: x.naughty, share: x.share, place: x.place,
        host: x.host, lowest: x.lowest, walkout: !!x.walkout, failed: !!x.failed, bestPossible: x.bestPossible,
        tricks: r.log?.[x.seat] || null, trickNaughty: x.trickNaughty, grinchNaughty: x.grinchNaughty, badge: x.badge || null })),
      dropped: r.players.filter(p => !rows.some(x => x.seat === p)).map(p => ({ seat: p, name: nameOf(p) })),
      kicked: (r.kicked || []).map(p => ({ seat: p }))
    };
    // The night's tally, by seat name.
    t.tally.rounds += 1;
    for (const x of t.last.rows) {
      const k = x.who || String(x.seat);
      const e = t.tally.players[k] || (t.tally.players[k] = { name: x.name, games: 0, wins: 0, best: 0, santa: 0 });
      e.name = x.name;
      e.games += 1;
      e.tricks = (e.tricks || 0) + (x.tricks?.landed || 0);
      if (r.mode === 'rivalry' && x.place === 1) e.wins += 1;
      e.best = Math.max(e.best, x.nice);
      if (x.lowest) e.santa += 1;
      if (x.badge) {
        e.badges = { ...(e.badges || {}), [x.badge]: ((e.badges || {})[x.badge] || 0) + 1 };
        const s = t.seats.find(y => y.seat === x.seat);
        if (s) s.badges = { ...(s.badges || {}), [x.badge]: ((s.badges || {})[x.badge] || 0) + 1 };
      }
    }
    if (TR.isTeam(r.mode) && out.tier) t.tally[out.tier.id] = (t.tally[out.tier.id] || 0) + 1;
    if (grinch) { const k = grinch.caught ? 'grinchCaught' : 'grinchEscaped'; t.tally[k] = (t.tally[k] || 0) + 1; }
    const lowest = t.last.rows.filter(x => x.lowest).map(x => x.seat);
    t.santa = lowest.length ? { seats: lowest, done: [], deadline: Date.now() + TR.SANTA_MS, game: r.game, round: r.id, fees: {}, lastCam: {} } : null;
    t.phase = lowest.length ? 'santa' : 'results';
    t.round = null;
    // The Room files everyone's share with the Registry, so a phone can't
    // claim a share it didn't get.
    const runs = [];
    for (const x of out.rows) {
      const s = t.seats.find(y => y.seat === x.seat);
      if (!s) continue;
      runs.push({ runId: await runIdFor(t.code, r.id, s.device), device: s.device, name: s.name, gameId: r.game, nice: x.share, naughty: x.naughty,
        own: x.nice, mode: r.mode, difficulty: r.difficulty, failed: !!x.failed, walkout: !!x.walkout,
        landed: x.landed || 0, grinch: grinch && x.seat === grinch.seat ? (grinch.caught ? 'caught' : 'escaped') : null });
    }
    this.ctx.waitUntil(registry(this.env).fetch('https://registry/rooms/results', { method: 'POST', body: JSON.stringify({ code: t.code, round: r.id, runs }) }));
    this.broadcast({ type: 'results', last: t.last, runIds: Object.fromEntries(runs.map(x => [t.seats.find(y => y.device === x.device)?.seat, x.runId])) });
  }

  // The Santa After Hours trip is over: back to results, and file what the
  // watchers spent on Santa Cam as naughty on the round's game.
  async endSanta(timedOut) {
    const t = this.table;
    t.phase = 'results';
    if (!t.santa) return;
    if (timedOut) t.santa.timedOut = true;
    const runs = [];
    for (const [k, fee] of Object.entries(t.santa.fees || {})) {
      const s = t.seats.find(y => y.seat === Number(k));
      if (!s || !(fee > 0) || !t.santa.game) continue;
      runs.push({ runId: await runIdFor(t.code, t.santa.round + ':cam', s.device), device: s.device, name: s.name, gameId: t.santa.game,
        nice: 0, naughty: fee, own: 0, mode: 'cam', difficulty: null, failed: false, walkout: false, landed: 0, grinch: null });
    }
    if (runs.length) this.ctx.waitUntil(registry(this.env).fetch('https://registry/rooms/results', { method: 'POST', body: JSON.stringify({ code: t.code, round: t.santa.round + ':cam', runs }) }));
  }

  async webSocketClose(ws) {
    const me = ws.deserializeAttachment();
    ws.serializeAttachment({});
    try { ws.close(); } catch (_) { /* already closed */ }
    if (!me?.device || !this.table) return;
    const seat = this.seatOf(me.device);
    if (seat) seat.lastSeen = Date.now();
    await this.changed();
  }

  async webSocketError(ws) { await this.webSocketClose(ws); }
}

function clampInt(v, lo, hi) { const x = Math.round(Number(v) || 0); return Math.max(lo, Math.min(hi, x)); }
function clampNum(v, lo, hi) { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x * 100) / 100)) : 0; }

// A table run's id: 16 hex characters from the room, round and device, so
// the Room can file the same run twice without counting it twice.
async function runIdFor(code, round, device) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('table:' + code + ':' + round + ':' + device));
  return [...new Uint8Array(digest).slice(0, 8)].map(b => b.toString(16).padStart(2, '0')).join('');
}
