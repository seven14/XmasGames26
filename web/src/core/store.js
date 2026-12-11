// Local persistence for XG26. Everything here works offline.
// Keys are namespaced "xg26.*" and every read is defensive: storage can be
// blocked (private mode) or hold junk from an older build.

export const KEYS = {
  profile: 'xg26.playerProfile', // written by the EULA certificate (see games/eula)
  device: 'xg26.device',         // random id used for the online leaderboard
  progress: 'xg26.progress',     // { completed: {chapterId: true}, best: {gameId: result} }
  outbox: 'xg26.outbox',         // results waiting to be sent to the leaderboard
  settings: 'xg26.settings',     // { muted, musicVolume, reduceMotion, online, tilt, unc }
  launch: 'xg26.launch',         // context handed to a game page by the storybook
  result: 'xg26.lastResult'      // most recent finished run, read by the storybook on return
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

// The in-world label. Games should show this, never mutate it again.
export function displayName() {
  return profile()?.futureDisplayName || 'Unregistered Elf';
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
  return { muted: false, musicVolume: 0.3, reduceMotion: false, online: true, tilt: true, unc: false, ...read(KEYS.settings, {}) };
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

export function saveProgress(value) { write(KEYS.progress, { ...read(KEYS.progress, {}), ...value }); }
