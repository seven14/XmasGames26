/* XG26 game bridge: the thin contract between a game page and the storybook.
 *
 * Include it as a classic script BEFORE the game's own code:
 *   <script src="../../src/bridge.js" data-game="my-game"></script>
 *
 * A game must still run if this file is missing, so call it guarded:
 *   window.XG26?.end({ nice: 700, naughty: 120, details: {...} })
 *
 * API (window.XG26)
 *   context      { gameId, chapterId, decay, tier, nativePolish, lift,
 *                  standalone, mode: 'solo'|'multi', room, muted,
 *                  profile, displayName }
 *   end(result)  report a finished run once. result = { nice, naughty, details }
 *                Points are integers, clamped to the game's caps. Returns the
 *                stored record, or null if this run already ended.
 *   newRun()     start a fresh run (replay) so end() can fire again
 *   returnToBook(extra)  go back to the storybook
 *   on(name, fn) events: 'mute' (boolean)
 *   setMuted(b)  share the mute setting with the rest of the collection
 *
 * Nothing in here needs the network. Results queue in localStorage and the
 * storybook sends them to the leaderboard when it is online.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  var gameId = (script && script.dataset.game) || 'unknown';
  var caps = {
    // Mirrors web/src/core/games.js; the server enforces its own copy too.
    'eula': [1000, 1000],
    'santa-after-hours': [1500, 600]
  };
  var polish = { 'eula': 0.9, 'santa-after-hours': 0.8 };
  var BASELINE = 0.85;
  var TIERS = ['stationery', 'flicker', 'budget', 'cardboard', 'crayon'];

  function read(key) {
    try { var raw = localStorage.getItem(key); return raw == null ? null : JSON.parse(raw); }
    catch (_) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
  }
  function clamp(v, lo, hi) { v = Math.round(Number(v) || 0); return Math.max(lo, Math.min(hi, v)); }
  function text(v, max) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }

  var params = new URLSearchParams(location.search);
  var launch = read('xg26.launch');
  var fresh = launch && launch.gameId === gameId && Date.now() - (launch.at || 0) < 6 * 3600 * 1000;
  var decay = fresh ? Number(launch.decay) : Number(params.get('decay'));
  if (!isFinite(decay)) decay = 0;
  decay = Math.max(0, Math.min(1, decay));
  var nativePolish = polish[gameId] != null ? polish[gameId] : BASELINE;

  var rawProfile = read('xg26.playerProfile');
  var profile = null;
  if (rawProfile && text(rawProfile.username, 32)) {
    profile = {
      username: text(rawProfile.username, 32),
      initials: text(rawProfile.initials, 8).toUpperCase(),
      futureDisplayName: text(rawProfile.futureDisplayName, 40) || text(rawProfile.username, 32)
    };
  }
  var settings = read('xg26.settings') || {};
  var listeners = {};
  var ended = false;

  var context = {
    gameId: gameId,
    chapterId: fresh ? launch.chapterId || null : null,
    decay: decay,
    tier: Math.min(4, Math.floor(decay * 5)),
    nativePolish: nativePolish,
    lift: Math.max(0, BASELINE - nativePolish),
    standalone: !fresh,
    mode: fresh && launch.room ? 'multi' : 'solo',
    room: fresh ? launch.room || null : null,
    nightmare: fresh ? launch.nightmare || null : null,
    stake: fresh && isFinite(launch.stake) ? Number(launch.stake) : null,   // nightmare toll
    level: Math.max(1, Math.floor(Number(fresh ? launch.level : params.get('level')) || 1)),   // nightmare repeat, 1 = first
    reason: fresh ? launch.reason || null : null,                          // 'penalty' | 'pairing' | 'practice'
    stakeFrom: fresh ? launch.stakeFrom || null : null,
    muted: !!settings.muted,
    profile: profile,
    displayName: profile ? profile.futureDisplayName : 'Unregistered Elf'
  };

  var root = document.documentElement;
  root.dataset.decayTier = String(context.tier);
  root.dataset.decayName = TIERS[context.tier];
  root.style.setProperty('--decay', decay.toFixed(3));

  function emit(name, value) {
    (listeners[name] || []).forEach(function (fn) { try { fn(value); } catch (e) { console.error(e); } });
  }

  function runId() {
    var bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.prototype.map.call(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  var XG26 = {
    version: 1,
    context: context,
    on: function (name, fn) { (listeners[name] = listeners[name] || []).push(fn); },
    setMuted: function (muted) {
      context.muted = !!muted;
      var s = read('xg26.settings') || {};
      s.muted = context.muted;
      write('xg26.settings', s);
      emit('mute', context.muted);
    },
    newRun: function () { ended = false; },
    end: function (result) {
      if (ended) return null;
      ended = true;
      var cap = caps[gameId] || [1000, 1000];
      var record = {
        runId: runId(),
        gameId: gameId,
        chapterId: context.chapterId,
        launchId: fresh ? launch.id || null : null,
        nice: clamp(result && result.nice, 0, cap[0]),
        naughty: clamp(result && result.naughty, 0, cap[1]),
        details: result && typeof result.details === 'object' ? result.details : {},
        at: Date.now()
      };
      write('xg26.lastResult', record);
      // Personal best per game: the higher nice score wins, ties go to more naughty.
      var progress = read('xg26.progress') || {};
      progress.best = progress.best || {};
      progress.runs = (progress.runs || 0) + 1;
      var best = progress.best[gameId];
      if (!best || record.nice > best.nice || (record.nice === best.nice && record.naughty > best.naughty)) {
        progress.best[gameId] = { nice: record.nice, naughty: record.naughty, at: record.at };
      }
      write('xg26.progress', progress);
      var outbox = read('xg26.outbox');
      if (!Array.isArray(outbox)) outbox = [];
      outbox.push({ runId: record.runId, gameId: gameId, nice: record.nice, naughty: record.naughty, at: record.at });
      write('xg26.outbox', outbox.slice(-50));
      emit('end', record);
      return record;
    },
    returnToBook: function () {
      var url = fresh && launch.returnUrl ? launch.returnUrl : new URL('../../', location.href).href;
      location.href = url;
    }
  };
  window.XG26 = XG26;
})();
