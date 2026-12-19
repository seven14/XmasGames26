// Local persistence for XG26. Everything here works offline.
// Keys are namespaced "xg26.*" and every read is defensive: storage can be
// blocked (private mode) or hold junk from an older build.

export const KEYS = {
  profile: 'xg26.playerProfile', // written by the EULA certificate (see games/eula)
  device: 'xg26.device',         // random id used for the online leaderboard
  progress: 'xg26.progress',     // { completed: {chapterId: true}, best: {gameId: result} }
  outbox: 'xg26.outbox',         // results waiting to be sent to the leaderboard
  settings: 'xg26.settings',     // { muted, musicVolume, reduceMotion, online, tilt, unc, narrate, narrateAccent, narratePitch, narrateVoice }
  launch: 'xg26.launch',         // context handed to a game page by the storybook
  result: 'xg26.lastResult',     // most recent finished run, read by the storybook on return
  sync: 'xg26.sync'              // the book on the server: { others, fp, stamps } (see net.syncBook, sync.js)
};

const memory = new Map(); // fallback when localStorage throws

export function read(key, fallback = null) {
  try {
    const raw = localStorage.getItem(key);
    if (raw == null) return memory.has(key) ? memory.get(key) : fallback;
    const value = JSON.parse(raw);
    return value ?? fallback;
  } catch (_) {
    return memory.has(key) ? memory.get(key) : fallback;
  }
}

export function write(key, value) {
  memory.set(key, value);
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* memory only */ }
}

export function remove(key) {
  memory.delete(key);
  try { localStorage.removeItem(key); } catch (_) { /* ignore */ }
}

// Can this browser keep anything after the page closes? Some in-app
// viewers block storage; then everything lives in memory only.
export function storageWorks() {
  try {
    localStorage.setItem('xg26.probe', '1');
    const ok = localStorage.getItem('xg26.probe') === '1';
    localStorage.removeItem('xg26.probe');
    return ok;
  } catch (_) { return false; }
}

// Save codes carry one player's book between browsers, devices, the live
// site and the preview: certificate (name), chapters and points, settings.
// The code also carries the player's online id, so the lists (which hold the
// real totals, see net.adoptServerTotals) know it is the same player.
const SAVED = ['profile', 'progress', 'settings'];
export function exportSave() {
  const data = { v: 1, device: deviceId() };
  for (const k of SAVED) { const v = read(KEYS[k]); if (v != null) data[k] = v; }
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return 'XG26-' + btoa(bin);
}
export function importSave(code) {
  try {
    const text = String(code || '').trim().replace(/^XG26-/i, '').replace(/\s+/g, '');
    const bin = atob(text);
    const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    if (!data || data.v !== 1 || typeof data !== 'object') return false;
    const ok = k => data[k] && typeof data[k] === 'object' && !Array.isArray(data[k]);
    if (!SAVED.some(ok)) return false;
    for (const k of SAVED) if (ok(k)) write(KEYS[k], data[k]);
    if (typeof data.device === 'string' && /^[a-f0-9]{32}$/.test(data.device) && data.device !== read(KEYS.device)) {
      write(KEYS.device, data.device);
      remove(KEYS.sync);          // the server's book bookkeeping belonged to the old id
      remove('xg26.place');
    }
    return true;
  } catch (_) { return false; }
}

// Mangles a name the way the EULA's filing clerk does: swap the last pair of
// adjacent, different letters, or append "-e".
export function filedName(username) {
  const characters = Array.from(username);
  for (let i = characters.length - 2; i >= 0; i--) {
    const a = characters[i], b = characters[i + 1];
    if (a !== b && /\p{L}/u.test(a) && /\p{L}/u.test(b)) {
      [characters[i], characters[i + 1]] = [b, a];
      return characters.join('');
    }
  }
  return username + '-e';
}

const str = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

export function profile() {
  const raw = read(KEYS.profile);
  const username = str(raw?.username, 32);
  if (!username) return null;
  const initials = str(raw.initials, 8).toUpperCase();
  const futureDisplayName = str(raw.futureDisplayName, 40) || filedName(username);
  return { username, initials, futureDisplayName };
}

// The in-world label as filed. The leaderboard and multiplayer use this one.
export function displayName() {
  return profile()?.futureDisplayName || 'Unregistered Elf';
}

// The name as this chapter's paperwork spells it (see driftName below).
export function chapterName(chapter, decay) {
  return driftName(displayName(), chapter, decay, profile()?.username);
}

// The Department re-types your name for every chapter and gets it slightly
// wrong in a new way each time: one small slip early on, sloppier ones as
// the build decays. Seeded by the filed name and the chapter, so a chapter
// always shows the same version, and Redo the EULA brings a fresh set.
// Chapter 0 (the EULA chapter) shows the name exactly as filed.
// avoid: the username as typed, so a slip never "fixes" the name back to it.
export function driftName(base, chapter, decay = 0, avoid = '') {
  const name = String(base || '');
  if (!name || !(chapter > 0)) return name;
  const banned = new Set([name, String(avoid || ''), chapter > 1 ? slipName(name, chapter - 1, decay, 0) : name]);
  for (let salt = 0; salt < 8; salt++) {
    const out = slipName(name, chapter, decay, salt);
    if (!banned.has(out)) return out;
  }
  return name + name.slice(-1);
}

function slipName(name, chapter, decay, salt) {
  let seed = 2166136261;
  for (const ch of name + '|' + chapter + '|' + salt) seed = Math.imul(seed ^ ch.codePointAt(0), 16777619) >>> 0;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const pick = list => list[Math.floor(rnd() * list.length)];
  const letters = chars => chars.map((c, i) => /\p{L}/u.test(c) ? i : -1).filter(i => i > 0);
  const mild = [
    c => { const i = pick(letters(c).filter(i => i < c.length - 1 && /\p{L}/u.test(c[i + 1]) && c[i] !== c[i + 1])); if (i != null) [c[i], c[i + 1]] = [c[i + 1], c[i]]; return c; },
    c => { const i = pick(letters(c)); if (i != null) c.splice(i, 0, c[i]); return c; },
    c => { const l = letters(c); if (l.length > 4) c.splice(pick(l.slice(0, -1)), 1); return c; },
    c => { const i = pick(letters(c)); if (i != null) c[i] = c[i] === c[i].toUpperCase() ? c[i].toLowerCase() : c[i].toUpperCase(); return c; }
  ];
  const SOUNDS = { a: 'e', e: 'a', i: 'y', y: 'i', c: 'k', k: 'c', s: 'z', z: 's', o: 'u', u: 'o' };
  const middle = [
    c => c.concat(Array.from(pick([' Jr.', ' Sr.', ' (Elf)', ', Esq.', ' II', '-ish']))),
    c => { const i = pick(letters(c).filter(i => SOUNDS[c[i].toLowerCase()])); if (i != null) c[i] = c[i] === c[i].toLowerCase() ? SOUNDS[c[i]] : SOUNDS[c[i].toLowerCase()].toUpperCase(); return c; }
  ];
  const LEET = { o: '0', e: '3', i: '1', a: '4', s: '5' };
  const late = [
    c => { const i = pick(letters(c).filter(i => LEET[c[i].toLowerCase()])); if (i != null) c[i] = LEET[c[i].toLowerCase()]; return c; },
    c => c.concat(Array.from(pick([' ???', '_final', '_v2', ' (copy)', '.docx'])))
  ];
  const pool = decay >= 0.65 ? [...mild, ...middle, ...late] : decay >= 0.3 ? [...mild, ...middle] : mild;
  let chars = Array.from(name);
  const slips = decay >= 0.65 ? 2 : 1;
  for (let n = 0; n < slips; n++) chars = pick(pool)(chars);
  return chars.join('').slice(0, 48);
}

export function deviceId() {
  let id = read(KEYS.device);
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    write(KEYS.device, id);
  }
  return id;
}

export function settings() {
  return { muted: false, musicVolume: 0.3, reduceMotion: false, online: true, tilt: true, unc: false, narrate: false, narrateAccent: 'auto', narratePitch: 'low', narrateVoice: '', ...read(KEYS.settings, {}) };
}

export function saveSettings(patch) {
  const next = { ...settings(), ...patch };
  write(KEYS.settings, next);
  return next;
}

export function progress() {
  const raw = read(KEYS.progress, {});
  return {
    completed: raw && typeof raw.completed === 'object' ? raw.completed : {},
    best: raw && typeof raw.best === 'object' ? raw.best : {},
    total: { nice: Math.max(0, Number(raw?.total?.nice) || 0), naughty: Math.max(0, Number(raw?.total?.naughty) || 0) },  // every run, added up
    endings: Array.isArray(raw?.endings) ? raw.endings : [],            // 'nice' | 'naughty', each time the book was finished
    achievements: raw?.achievements && typeof raw.achievements === 'object' ? raw.achievements : {},  // id -> unlocked at
    runs: Number.isFinite(raw?.runs) ? raw.runs : 0,
    nightmares: Number.isFinite(raw?.nightmares) ? raw.nightmares : 0,   // times the nightmare was played
    naughtyTally: Number.isFinite(raw?.naughtyTally) ? raw.naughtyTally : 0, // running naughty total, all runs
    penalized: raw?.penalized && typeof raw.penalized === 'object' ? raw.penalized : {},  // gameId -> true once it triggered the nightmare
    pending: raw?.pending && typeof raw.pending === 'object' ? raw.pending : null  // { chapterId, game, reason, stake, stakeFrom }
  };
}

// An admin reset this player's scores on the server (see worker: players.reset_at).
// Clears the points side of the book: totals, bests, run count, endings and
// achievements, the nightmare's escalation and any nightmare waiting, plus
// results not yet sent and the remembered rank. Keeps the chapters already
// opened, the certificate name, settings, and scratch tickets and perks.
// `reset` remembers which reset was applied, so it runs once per reset and a
// save code from before the reset is cleared again on its next sync.
// Returns true when something was cleared.
export function applyReset(at) {
  const when = Number(at) || 0;
  const raw = read(KEYS.progress, {}) || {};
  if (!(when > 0) || (Number(raw.reset) || 0) >= when) return false;
  write(KEYS.progress, { completed: raw.completed && typeof raw.completed === 'object' ? raw.completed : {}, reset: when });
  remove(KEYS.outbox);
  remove('xg26.place');
  // The other devices' share of the totals was reset on the server too.
  const sync = read(KEYS.sync, null);
  if (sync && typeof sync === 'object') write(KEYS.sync, { ...sync, others: null });
  return true;
}
// An admin deleted this player. The book starts over as a new player: a new
// device id, no certificate, no chapters, points, tickets or perks. Only the
// settings (sound, motion, Unc mode) stay.
export function startOver() {
  const keep = KEYS.settings;
  const keys = new Set([...memory.keys()]);
  try { for (let i = 0; i < localStorage.length; i++) keys.add(localStorage.key(i)); } catch (_) { /* memory only */ }
  for (const k of keys) if (k && k.startsWith('xg26.') && k !== keep) remove(k);
}
export function resetSeen() { return Number(read(KEYS.progress, {})?.reset) || 0; }

export function saveProgress(value) { write(KEYS.progress, { ...read(KEYS.progress, {}), ...value }); }
