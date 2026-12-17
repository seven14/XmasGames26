/* XG26 game bridge: the contract between a game page and the storybook,
 * plus the shared game frame every game wears.
 *
 * Include it as a classic script BEFORE the game's own code:
 *   <script src="../../src/bridge.js" data-game="my-game"></script>
 *
 * A game must still run if this file is missing, so call it guarded:
 *   window.XG26?.end({ nice: 700, naughty: 120, details: {...} })
 *
 * CONTRACT (window.XG26)
 *   context      { gameId, chapterId, decay, tier, nativePolish, lift,
 *                  standalone, mode: 'solo'|'multi', room, muted, settings,
 *                  nightmare, stake, stakeFrom, level, reason, quitPenalty,
 *                  profile, displayName }
 *   end(result)  report a finished run once. result = { nice, naughty, details,
 *                title?, summary?, lines?: [[label, value], ...], practice? }
 *                review: 'label' adds a button that hides the card so the
 *                player can study the playfield, with a Back to results pill.
 *                practice: true shows the card but saves no best, sends
 *                nothing online and never triggers the nightmare.
 *                Points are integers, clamped to the game's caps. Returns the
 *                stored record, or null if this run already ended. When the
 *                game uses the frame, end() also shows the shared results card.
 *   emit(name, value)  live updates. 'score' {nice, naughty} fills the score
 *                chip. Every emit is also a window event 'xg26:<name>'.
 *   newRun()     start a fresh run (replay) so end() can fire again
 *   returnToBook()  go back to the storybook
 *   handoff(id, path)  play another game, then come back to this page; its
 *                result is context.handedBack (Orientation → EULA → Orientation)
 *   on(name, fn) events: 'mute' (boolean), 'music' (0..1), 'motion'
 *                (reduce: boolean), 'tilt' (boolean), 'unc' (boolean), 'settings' (object),
 *                'pause', 'resume', 'end' (record)
 *   setMuted(b)  share the mute setting with the rest of the collection
 *
 * FRAME (XG26.frame(options)), see docs/ADDING_A_GAME.md
 *   Draws the same top bar, menu sheet, intro card, How to play card and
 *   results card on every game. The game keeps only its playfield and HUD.
 *   Menus, settings, pause and exit are plain and honest: no ragebait here.
 *   options = {
 *     title, pitch, notes: [string],          intro card text
 *     difficulties: [{ id, label }], difficulty,   optional picker
 *     options: [{ id, label, checked }],      optional checkboxes on the intro
 *     howTo: { steps: [string], desktop, phone, example(ctx, w, h) },
 *     firstRunHowTo: true,  false = How to play only from the menu, never before the first run
 *     intro: true,          false = the game has its own opening (EULA)
 *     replay: true,         false hides Play again on the results card
 *     results: true,        false skips the results card (a scene with no score)
 *     offset: true,         false = the game handles var(--xg-frame-h) itself
 *     onStart({ difficulty, options }), onPause(), onResume(), onRestart()
 *   }
 *   XG26.pause() / XG26.resume() open and close the menu from game code.
 *
 * SCRATCH TICKETS AND PERKS (games/scratch-off)
 *   Every scored run of a chapter game earns a scratch ticket: end() files a
 *   voucher in xg26.ticketVouchers and the results card says so. The kiosk
 *   turns vouchers into tickets. Prizes land in xg26.perks, and the intro
 *   card offers the ones that fit this run before Start (PERKS below). The
 *   bridge applies the generic ones itself; a game opts in to its own with
 *   frame({ perks: ['head-start'] }) and reads them from onStart({ perks })
 *   or context.perks. award() lets the kiosk add or spend points.
 *
 * Nothing in here needs the network. Results queue in localStorage and the
 * storybook sends them to the leaderboard when it is online.
 */
(function () {
  'use strict';
  var script = document.currentScript;
  var slangUrl = script && script.src ? new URL('slang.js', script.src).href : null;
  // The shared button glows (css/glow.css), linked into the frame's shadow root.
  var glowUrl = script && script.src ? new URL('../css/glow.css', script.src).href : null;
  var gameId = (script && script.dataset.game) || 'unknown';
  // Shared with the storybook: full screen and Add to Home Screen help
  // (src/fullscreen.js), and wear and tear on cards (src/wear.js).
  var orientTag = null;
  ['fullscreen.js', 'wear.js', 'orient.js'].forEach(function (file) {
    if (!script || !script.src) return;
    var tag = document.createElement('script');
    if (file === 'orient.js') orientTag = tag;
    tag.src = new URL(file, script.src).href;
    (document.head || document.documentElement).appendChild(tag);
  });
  var caps = {
    // Mirrors web/src/core/games.js; the server enforces its own copy too.
    'orientation': [10, 0],
    'credits': [0, 0],
    'eula': [1000, 500],
    'cookie-cutter': [1000, 500],
    'fragile': [1000, 500],
    'grandmas-good-ornaments': [1000, 500],
    'fam-photo': [1000, 500],
    'santas-coming': [1000, 500],
    'parallel-parking': [1000, 500],
    'hidden-find': [1000, 500],
    'ornament-pool': [1000, 500],
    'gift-receipt-required': [1000, 500],
    'santa-after-hours': [1500, 100],
    'scratch-off': [40, 40],
    'carol-skill-issues': [1000, 500],
    'festively-unstable': [1000, 500]
  };
  var confessionCaps = { 'scratch-off': 50 };   // mirrors games.js maxConfession
  // Native game points × scale = list points (mirrors games.js `scale`).
  var scales = { 'gift-receipt-required': 1, 'ornament-pool': 1, 'hidden-find': 1, 'parallel-parking': 1, 'santas-coming': 1, 'fam-photo': 1, 'grandmas-good-ornaments': 1, 'fragile': 1, 'orientation': 1, 'credits': 1, 'eula': 1, 'cookie-cutter': 1, 'santa-after-hours': 1, 'scratch-off': 1, 'carol-skill-issues': 1, 'festively-unstable': 1 };
  var polish = { 'gift-receipt-required': 0.9, 'ornament-pool': 0.85, 'hidden-find': 0.9, 'parallel-parking': 0.8, 'santas-coming': 0.85, 'fam-photo': 0.9, 'grandmas-good-ornaments': 0.8, 'fragile': 0.8, 'orientation': 0.95, 'credits': 0.8, 'eula': 0.9, 'cookie-cutter': 0.75, 'santa-after-hours': 0.8, 'scratch-off': 0.85, 'carol-skill-issues': 0.85, 'festively-unstable': 0.8 };
  var titles = { 'gift-receipt-required': "Gift Receipt Required", 'ornament-pool': "Ornament Sorting Arena", 'hidden-find': "Lost in the Tinsel", 'parallel-parking': "Sleigh Parallel Parking", 'santas-coming': "Santa's Coming", 'fam-photo': "Family Photo Hostage", 'grandmas-good-ornaments': "Grandma's Good Ornaments", 'fragile': "Fragile, in All Caps", 'orientation': 'Welcome Orientation', 'credits': "Santa's Dubstep Credits", 'eula': 'End User License Agreement', 'cookie-cutter': 'Cookie Cutter Court', 'santa-after-hours': 'Santa After Hours', 'scratch-off': 'Scratch-Off Kiosk', 'carol-skill-issues': 'Carol of the Skill Issues', 'festively-unstable': 'Festively Unstable' };
  var BASELINE = 0.85;
  var TIERS = ['stationery', 'flicker', 'budget', 'cardboard', 'crayon'];
  // Perks won on scratch tickets. `where`: 'run' = any scored chapter game,
  // 'nightmare' = Santa After Hours when it comes for you. `own: true` means
  // the game must list the id in frame({ perks }) because it applies it.
  // Ids match the prize table in games/scratch-off.
  var PERKS = {
    'grandma-blessing': { where: 'run', effect: '×2 nice this run' },
    'elf-insurance': { where: 'run', effect: 'No naughty points this run' },
    'do-over': { where: 'run', effect: 'This run only counts if it beats your best' },
    'double-blessing': { where: 'run', effect: '×2 nice and no naughty this run' },
    'head-start': { where: 'nightmare', own: true, effect: 'Santa forgives your first catch' },
    'short-shift': { where: 'nightmare', own: true, effect: 'Dawn comes at 35 seconds, not 45' },
    'nightmare-skip': { where: 'nightmare', effect: 'Skip this nightmare and keep every point' }
  };
  // A run earns a ticket when its game can score at least this many nice.
  var TICKET_MIN_CAP = 100;
  var SETTINGS_DEFAULT = { muted: false, musicVolume: 0.3, reduceMotion: false, tilt: true, online: true, unc: false };

  function read(key) {
    try { var raw = localStorage.getItem(key); return raw == null ? null : JSON.parse(raw); }
    catch (_) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (_) { return false; }
  }
  function clamp(v, lo, hi) { v = Math.round(Number(v) || 0); return Math.max(lo, Math.min(hi, v)); }
  function text(v, max) { return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
  function assign(target) {
    for (var i = 1; i < arguments.length; i++) {
      var src = arguments[i];
      if (src && typeof src === 'object') for (var k in src) if (Object.prototype.hasOwnProperty.call(src, k)) target[k] = src[k];
    }
    return target;
  }
  function readSettings() { return assign({}, SETTINGS_DEFAULT, read('xg26.settings')); }

  var params = new URLSearchParams(location.search);
  var launch = read('xg26.launch');
  // Coming back from a handoff (Orientation sent the player to the EULA):
  // pick up the other game's result and put this game's own launch back.
  var handedBack = null;
  if (launch && launch.handoffFrom === gameId && launch.gameId !== gameId) {
    var last = read('xg26.lastResult');
    handedBack = last && last.launchId === launch.id ? last : { gameId: launch.gameId, quit: true };
    var parent = read('xg26.launchParent');
    launch = parent && parent.gameId === gameId ? parent : null;
    if (launch) write('xg26.launch', launch); else try { localStorage.removeItem('xg26.launch'); } catch (_) {}
    try { localStorage.removeItem('xg26.launchParent'); } catch (_) {}
  }
  var fresh = launch && launch.gameId === gameId && Date.now() - (launch.at || 0) < 6 * 3600 * 1000;
  var decay = fresh ? Number(launch.decay) : Number(params.get('decay'));
  if (!isFinite(decay)) decay = 0;
  decay = Math.max(0, Math.min(1, decay));
  var nativePolish = polish[gameId] != null ? polish[gameId] : BASELINE;

  // A table round (launched from the table screen, core/table.js).
  var tableLaunch = fresh && launch.table && launch.table.round && launch.table.game === gameId ? launch.table : null;

  var rawProfile = read('xg26.playerProfile');
  var profile = null;
  if (rawProfile && text(rawProfile.username, 32)) {
    profile = {
      username: text(rawProfile.username, 32),
      initials: text(rawProfile.initials, 8).toUpperCase(),
      futureDisplayName: text(rawProfile.futureDisplayName, 40) || text(rawProfile.username, 32)
    };
  }
  var settings = readSettings();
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
    mode: tableLaunch ? 'table' : fresh && launch.room ? 'multi' : 'solo',
    // Table play (see TABLE below): { code, round, game, mode, difficulty,
    // seed, seat, host, santa, players: [{ seat, name }], cookies }.
    table: tableLaunch,
    room: fresh ? launch.room || null : null,
    nightmare: fresh ? launch.nightmare || null : null,
    stake: fresh && isFinite(launch.stake) ? Number(launch.stake) : null,   // nightmare toll
    level: Math.max(1, Math.floor(Number(fresh ? launch.level : params.get('level')) || 1)),   // nightmare repeat, 1 = first
    reason: fresh ? launch.reason || null : null,                          // 'penalty' | 'pairing' | 'practice'
    stakeFrom: fresh ? launch.stakeFrom || null : null,
    quitPenalty: !!(fresh && launch.quitPenalty),   // leaving mid-run would start the nightmare
    handedBack: handedBack,
    perks: [],              // perk ids switched on for the current run (see PERKS)   // the result of a game this one handed off to, once, on return
    muted: !!settings.muted,
    settings: settings,
    profile: profile,
    // This chapter's spelling from the storybook (it re-types the name each
    // chapter); the filed name when the game is opened on its own.
    displayName: (fresh && text(launch.displayName, 48)) || (profile ? profile.futureDisplayName : 'Unregistered Elf')
  };

  var root = document.documentElement;
  root.dataset.xg26Game = gameId;
  root.dataset.decayTier = String(context.tier);
  root.dataset.decayName = TIERS[context.tier];
  root.style.setProperty('--decay', decay.toFixed(3));
  if (settings.reduceMotion) root.dataset.reduceMotion = 'on';

  function fire(name, value) {
    (listeners[name] || []).forEach(function (fn) { try { fn(value); } catch (e) { console.error(e); } });
  }

  function runId() {
    var bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    return Array.prototype.map.call(bytes, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }

  function saveSetting(key, value, event) {
    settings[key] = value;
    var s = readSettings();
    s[key] = value;
    write('xg26.settings', s);
    if (key === 'muted') context.muted = !!value;
    if (key === 'reduceMotion') { if (value) root.dataset.reduceMotion = 'on'; else delete root.dataset.reduceMotion; }
    if (event) fire(event, value);
    fire('settings', assign({}, settings));
  }

  // ---------- perks and tickets ----------
  var activePerks = [];   // inventory items switched on at Start, for this run only
  function perkStore() { var list = read('xg26.perks'); return Array.isArray(list) ? list : []; }
  // Unused perks that fit this run, one entry per perk id with a count.
  function availablePerks(gameOwn) {
    if (context.reason === 'practice') return [];
    var where = context.nightmare ? 'nightmare' : (caps[gameId] || [0])[0] >= TICKET_MIN_CAP && gameId !== 'scratch-off' ? 'run' : null;
    if (!where) return [];
    var seen = {}, out = [];
    perkStore().forEach(function (it) {
      var def = PERKS[it && it.id];
      if (!def || it.status === 'used' || def.where !== where) return;
      if (def.own && (gameOwn || []).indexOf(it.id) < 0) return;
      if (seen[it.id]) { seen[it.id].count++; return; }
      seen[it.id] = { id: it.id, itemId: it.itemId, name: text(it.name, 60) || it.id, effect: def.effect, count: 1 };
      out.push(seen[it.id]);
    });
    return out;
  }
  // Use up the chosen perks (one item each) as the run starts.
  function usePerks(ids) {
    var list = perkStore(), used = [];
    ids.forEach(function (id) {
      for (var i = 0; i < list.length; i++) {
        var it = list[i];
        if (it && it.id === id && it.status !== 'used') { it.status = 'used'; it.usedAt = Date.now(); it.usedIn = gameId; used.push({ itemId: it.itemId, id: it.id, name: text(it.name, 60) || it.id }); break; }
      }
    });
    write('xg26.perks', list);
    activePerks = used;
    context.perks = used.map(function (u) { return u.id; });
    return context.perks.slice();
  }
  // A practice run gives its perks back.
  function refundPerks() {
    if (!activePerks.length) return;
    var list = perkStore(), ids = activePerks.map(function (u) { return u.itemId; });
    list.forEach(function (it) { if (it && ids.indexOf(it.itemId) >= 0) { it.status = 'unused'; delete it.usedAt; delete it.usedIn; } });
    write('xg26.perks', list);
    activePerks = []; context.perks = [];
  }
  function hasPerk(id) { return context.perks.indexOf(id) >= 0; }
  // Which ticket a run earns: a rough run gets basic odds, a great run premium.
  function ticketBracket(record) {
    if (record.details && record.details.failed) return 'basic';
    var top = Number(record.details && record.details.bestPossible) > 0 ? Number(record.details.bestPossible) : (caps[gameId] || [1000])[0];
    var share = top > 0 ? record.nice / top : 0;
    return share >= 0.7 ? 'premium' : share >= 0.35 ? 'standard' : 'basic';
  }
  var BRACKET_WORDS = { basic: 'Rough run ticket', standard: 'Solid run ticket', premium: 'Great run ticket' };
  function earnTicket(record) {
    if (context.nightmare || gameId === 'scratch-off' || (caps[gameId] || [0])[0] < TICKET_MIN_CAP) return null;
    var voucher = { runId: record.runId, gameId: gameId, title: titles[gameId] || gameId, bracket: ticketBracket(record), at: record.at };
    var list = read('xg26.ticketVouchers');
    if (!Array.isArray(list)) list = [];
    list.push(voucher);
    write('xg26.ticketVouchers', list.slice(-30));
    return voucher;
  }

  var frame = null;   // set by XG26.frame()

  // ---------- TABLE: a round played at a table (see core/table.js) ----------
  // The table screen launched this page with the round in xg26.launch.table.
  // This page keeps its own connection to the Room: it says it has loaded,
  // starts on the Room's clock, sends live scores, sends the result, and
  // shows the split when everyone is done. The host can pause everyone.
  var SEAT_SYMBOLS = ['●', '▲', '■', '◆'];
  var tableLink = null;
  function tableSeatName(seat) {
    var p = (tableLaunch.players || []).filter(function (x) { return x.seat === seat; })[0];
    return p ? p.name : 'Someone';
  }
  // Add this round's share to the running totals, once (the table screen
  // does the same for a player who left mid-round).
  function applyTableShare(last, record) {
    var me8 = String(read('xg26.device') || '').slice(0, 8);
    var mine = (last.rows || []).filter(function (r) { return r.seat === tableLaunch.seat && r.who === me8; })[0];
    if (!mine) return null;
    var done = read('xg26.tableApplied');
    if (!Array.isArray(done)) done = [];
    if (done.indexOf(last.round) >= 0) return mine;
    done.push(last.round);
    write('xg26.tableApplied', done.slice(-40));
    var progress = read('xg26.progress') || {};
    progress.best = progress.best || {};
    progress.runs = (progress.runs || 0) + 1;
    var total = progress.total && typeof progress.total === 'object' ? progress.total : { nice: 0, naughty: 0 };
    total.nice = Math.max(0, (Number(total.nice) || 0) + mine.share);
    total.naughty = (Number(total.naughty) || 0) + mine.naughty;
    progress.total = total;
    if (record && !mine.walkout) {
      // Personal best is your own score, not your share.
      var best = progress.best[gameId];
      record.personalBest = !best ? record.nice > 0 : record.nice > best.nice || (record.nice === best.nice && record.naughty > best.naughty);
      if (record.personalBest) progress.best[gameId] = { nice: record.nice, naughty: record.naughty, at: record.at };
    }
    write('xg26.progress', progress);
    if (record) {
      record.share = mine.share;
      write('xg26.lastResult', record);
      record.ticket = earnTicket(record);   // the bracket is judged on your own score
    }
    return mine;
  }
  function makeTableLink() {
    var t = tableLaunch, ws = null, tries = 0, offset = 0, closed = false, started = false, startTimer = 0;
    var state = null, pending = null, applied = false, sendTimer = 0, queued = null, lastSent = 0, here = false;
    var standings = {};
    var tricks = { can: false, charges: 0, grinch: false }, lastAct = 0, actQueue = [];
    var api = script && script.src ? new URL('../api/', script.src).href : null;
    function call(name) {
      var fn = frame && frame.table && frame.table[name];
      if (fn) fn.apply(null, Array.prototype.slice.call(arguments, 1));
    }
    function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
    function connect() {
      if (!api) return;
      var url = new URL('rooms/' + t.code + '/ws', api);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('device', read('xg26.device') || '');
      url.searchParams.set('name', context.displayName);
      try { ws = new WebSocket(url.href); } catch (_) { return; }
      ws.onopen = function () { tries = 0; send({ type: 'ping', t: Date.now() }); };
      ws.onmessage = function (e) { var m; try { m = JSON.parse(e.data); } catch (_) { return; } on(m); };
      ws.onclose = function (e) {
        if (closed || [4000, 4003, 4004, 4005].indexOf(e.code) >= 0) return;
        tries++;
        if (tries < 8) setTimeout(connect, Math.min(8000, 500 * Math.pow(2, tries)));
        else call('gone', 'Lost the connection to the table.');
      };
    }
    function on(m) {
      if (m.type === 'welcome' || m.type === 'state') {
        state = m.state;
        if (!m.pong) offset = (state.now || Date.now()) - Date.now();
        var r = state.round;
        if (m.type === 'welcome') {
          if (state.last && state.last.round === t.round) { results(state.last); return; }
          if (state.phase === 'accuse' && r && r.id === t.round) { call('state', state); return; }
          if (state.phase !== 'playing' || !r || r.id !== t.round) { if (!pending) call('over'); return; }
          if (pending) sendResult(); else if (here) send({ type: 'loaded', round: t.round });
          if (r.startAt) scheduleStart(r.startAt);
          if (r.paused) call('pause');
        }
        call('state', state);
        return;
      }
      if (m.type === 'pong') { offset = m.now - Math.round((m.t + Date.now()) / 2); return; }
      if (m.type === 'start' && m.round === t.round) { scheduleStart(m.startAt); return; }
      if (m.type === 'score') { standings[m.seat] = { nice: m.nice, naughty: m.naughty }; call('standings', standings); return; }
      if (m.type === 'pause' && m.round === t.round) { call('pause', m.by); return; }
      if (m.type === 'resume' && m.round === t.round) { call('resume'); return; }
      if (m.type === 'results' && m.last && m.last.round === t.round) { results(m.last); return; }
      if (m.type === 'kicked') { closed = true; call('kicked', m.reason); return; }
      if (m.type === 'charges' && m.round === t.round) {
        tricks = { can: !!m.can, charges: m.charges | 0, grinch: !!m.grinch };
        call('charges', tricks, m);
        return;
      }
      if ((m.type === 'act' || m.type === 'acts') && m.round === t.round) {
        (m.type === 'acts' ? m.list || [] : [m]).forEach(function (a) {
          if (a.seq <= lastAct) return;
          lastAct = a.seq;
          // Moves wait until the game has started on this phone.
          if (started) fire('act', { from: a.from, data: a.data, seq: a.seq }); else actQueue.push(a);
        });
        return;
      }
      if (m.type === 'pos' && m.round === t.round) { if (started) fire('pos', { from: m.from, data: m.d }); return; }
      if (m.type === 'pit' && m.round === t.round) { if (started) fire('pit', { from: m.from, data: m.d }); return; }
      if (m.type === 'trick' && m.round === t.round) {
        // Shown now, lands at landsAt on the Room's clock.
        var lands = m.landsAt - offset;
        call('incoming', m, lands);
        // The game hears it too, so it can offer a counter before it lands.
        fire('incoming', { id: m.trick.id, name: m.trick.name, from: m.from, at: m.landsAt, lands: lands });
        setTimeout(function () { landTrick(m); }, Math.max(0, lands - Date.now()));
        return;
      }
      if (m.type === 'error') {
        if (m.fatal) { closed = true; call('gone', m.error); }
        else if (/limit/.test(m.error || '')) call('refused', m.error);
      }
    }
    function landTrick(m) {
      if (pending) return;   // finished already
      var info = { id: m.trick.id, name: m.trick.name, from: m.from, bounced: !!m.bounced, at: m.landsAt };
      // Fogged Glasses works on any game: everything but the frame blurs.
      if (info.id === 'fog') {
        var nodes = Array.prototype.filter.call(document.body.children, function (n) { return n.getAttribute('data-ui') !== 'frame'; });
        nodes.forEach(function (n) { n.style.transition = 'filter .3s'; n.style.filter = 'blur(6px)'; });
        setTimeout(function () { nodes.forEach(function (n) { n.style.filter = ''; }); }, 4000);
      }
      fire('trick', info);
    }
    function scheduleStart(at) {
      if (started) return;
      var local = at - offset;
      clearTimeout(startTimer);
      call('countdown', local);
      startTimer = setTimeout(function () {
        started = true;
        t.startAt = local;   // the shared start, on this phone's clock (context.table.startAt)
        call('begin');
        actQueue.splice(0).forEach(function (a) { fire('act', { from: a.from, data: a.data, seq: a.seq }); });
      }, Math.max(0, local - Date.now()));
    }
    function sendResult() {
      var d = pending.record.details || {};
      send({ type: 'result', round: t.round, nice: pending.record.nice, naughty: pending.record.naughty, failed: d.failed === true,
        bestPossible: Number(d.bestPossible) > 0 ? Math.round(d.bestPossible) : 0, badge: typeof d.badge === 'string' ? d.badge : undefined });
    }
    function results(last) {
      if (applied) return;
      applied = true;
      var mine = applyTableShare(last, pending ? pending.record : null);
      call('results', last, mine, pending ? pending.record : null, pending ? pending.result : {});
    }
    connect();
    return {
      get state() { return state; },
      get standings() { return standings; },
      get started() { return started; },
      get here() { return here; },
      get tricks() { return tricks; },
      now: function () { return Date.now() + offset; },
      // The game says the player did something that earns a trick.
      earn: function () { if (started && tricks.can && !pending) send({ type: 'earn' }); },
      trick: function (target, id) { send({ type: 'trick', target: target, trick: id }); },
      accuse: function (seat) { send({ type: 'accuse', seat: seat }); },
      act: function (data) { send({ type: 'act', data: data }); },
      pos: function (data) { if (started && !pending) send({ type: 'pos', d: data }); },
      pit: function (data) { if (started && !pending) send({ type: 'pit', d: data }); },
      // The player tapped I'm ready on this page (which also unlocks sound).
      loaded: function () { here = true; send({ type: 'loaded', round: t.round }); },
      isHost: function () {
        var me = state && state.seats.filter(function (x) { return x.seat === t.seat; })[0];
        return me ? !!me.host : !!t.host;
      },
      score: function (v) {
        if (!v) return;
        standings[t.seat] = { nice: clamp(v.nice, 0, 1e6), naughty: clamp(v.naughty, 0, 1e6) };
        call('standings', standings);
        queued = standings[t.seat];
        if (sendTimer) return;
        var wait = Math.max(0, 800 - (Date.now() - lastSent));
        sendTimer = setTimeout(function () { sendTimer = 0; lastSent = Date.now(); send({ type: 'score', nice: queued.nice, naughty: queued.naughty }); }, wait);
      },
      finish: function (record, result) {
        pending = { record: record, result: result };
        standings[t.seat] = { nice: record.nice, naughty: record.naughty, done: true };
        sendResult();
        call('waiting');
      },
      walkout: function (then) {
        send({ type: 'walkout', round: t.round });
        closed = true;
        setTimeout(function () { try { ws.close(1000, 'left'); } catch (_) {} then(); }, 200);
      },
      pause: function () { send({ type: 'pause' }); },
      resume: function () { send({ type: 'resume' }); }
    };
  }
  if (tableLaunch) tableLink = makeTableLink();
  // Santa Cam: Santa After Hours played for the lowest score at a table
  // connects to the table so the others can watch (XG26.cam) and meddle
  // (on('cam-act', { kind: 'bell' | 'distract', from, name, x, z })).
  var camLink = null;
  if (fresh && launch.reason === 'table' && launch.room && gameId === 'santa-after-hours') camLink = makeCamLink(launch.room);
  function makeCamLink(code) {
    var ws = null, tries = 0, done = false;
    var api = script && script.src ? new URL('../api/', script.src).href : null;
    function connect() {
      if (!api || done) return;
      var url = new URL('rooms/' + code + '/ws', api);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('device', read('xg26.device') || '');
      url.searchParams.set('name', context.displayName);
      try { ws = new WebSocket(url.href); } catch (_) { return; }
      ws.onopen = function () { tries = 0; };
      ws.onmessage = function (e) {
        var m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (m.type === 'cam-act') fire('cam-act', { kind: m.kind, from: m.from, name: m.name, x: m.x, z: m.z });
      };
      ws.onclose = function (e) {
        if (done || [4000, 4001, 4003, 4004, 4005].indexOf(e.code) >= 0) return;
        if (++tries < 6) setTimeout(connect, Math.min(8000, 500 * Math.pow(2, tries)));
      };
    }
    connect();
    return {
      send: function (d) { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'cam', d: d })); },
      close: function () { done = true; try { ws && ws.close(); } catch (_) {} }
    };
  }

  // Usage, for the Games tab and the admin view (never for points): when
  // this run started and at which difficulty. Written to xg26.runMeta too, so
  // the storybook can tell a quit (started, never finished) from a bounce.
  var runStart = Date.now(), runDifficulty = null;
  function markStart(difficulty) {
    runStart = Date.now();
    runDifficulty = typeof difficulty === 'string' ? difficulty : runDifficulty;
    if (fresh) write('xg26.runMeta', { launchId: launch.id || null, gameId: gameId, difficulty: runDifficulty, startedAt: runStart });
  }
  function queue(entry) {
    var outbox = read('xg26.outbox');
    if (!Array.isArray(outbox)) outbox = [];
    outbox.push(entry);
    write('xg26.outbox', outbox.slice(-50));
  }
  function usageFor(record, details) {
    var d = runDifficulty || details.difficulty || details.difficultyId || null;
    var extra = context.nightmare ? { survived: details.survived === true, catches: Number(details.catches) || 0, level: context.level } : null;
    return { difficulty: typeof d === 'string' ? d : d == null ? null : String(d), ms: record.at - runStart, failed: details.failed === true, detail: extra };
  }

  function loadSlang(done) {
    if (Array.isArray(window.XG26_SLANG)) { done(window.XG26_SLANG); return; }
    if (!slangUrl) { done(null); return; }
    var tag = document.createElement('script');
    tag.src = slangUrl;
    tag.onload = function () { done(Array.isArray(window.XG26_SLANG) ? window.XG26_SLANG : null); };
    tag.onerror = function () { done(null); };
    document.head.append(tag);
  }

  var XG26 = {
    version: 2,
    context: context,
    on: function (name, fn) { (listeners[name] = listeners[name] || []).push(fn); },
    emit: function (name, value) {
      // The chip shows list points: native nice × the game's scale, capped.
      if (name === 'score' && frame) {
        var cap = caps[gameId] || [1000, 1000], k = scales[gameId] || 1;
        frame.score({ nice: clamp((value && value.nice) * k, 0, cap[0]), naughty: clamp(value && value.naughty, 0, cap[1]) });
      }
      if (name === 'score' && tableLink) tableLink.score(value);
      try { window.dispatchEvent(new CustomEvent('xg26:' + name, { detail: value })); } catch (_) {}
    },
    setMuted: function (muted) { saveSetting('muted', !!muted, 'mute'); },
    newRun: function () { ended = false; markStart(runDifficulty); },
    // At a table with tricks on: the player did something that earns a
    // trick (each game says what). Does nothing anywhere else.
    earn: function () { if (tableLink) tableLink.earn(); },
    // At a table: send a move to every phone in the round (yours too), in
    // the order the Room received it. Listen with on('act', { from, data, seq }).
    act: function (data) { if (tableLink) tableLink.act(data); },
    // At a table: a live position for the other phones (Santa's Coming).
    // Not stored or numbered; only the latest matters. Listen with
    // on('pos', { from, data }). Sent at most about 12 times a second.
    pos: function (data) { if (tableLink) tableLink.pos(data); },
    // At a table: the shared world's moving parts, from the phone running it
    // (Ornament Sorting Arena's ornaments). Like pos, not stored; up to
    // 2,000 characters, about 8 a second. Listen with on('pit', { from, data }).
    pit: function (data) { if (tableLink) tableLink.pit(data); },
    // Santa After Hours at a table: the player's spot and Santa's, for the
    // watchers' Santa Cam (about 5 a second). Does nothing anywhere else.
    cam: function (data) { if (camLink) camLink.send(data); },
    get camOn() { return !!camLink; },
    // Log a usage event that scores nothing: 'ticket' (a kiosk ticket scratched).
    usage: function (kind, data) {
      if (kind !== 'ticket') return;
      queue({ runId: runId(), gameId: gameId, kind: kind, at: Date.now(), detail: data && typeof data === 'object' ? { win: !!data.win } : null });
    },
    end: function (result) {
      if (ended) return null;
      ended = true;
      var cap = caps[gameId] || [1000, 1000];
      var scale = scales[gameId] || 1;
      var details = result && typeof result.details === 'object' ? result.details : {};
      var native = Math.round(Number(result && result.nice) || 0);
      if (scale !== 1 && Number(details.bestPossible) > 0) details.bestPossible = Math.round(details.bestPossible * scale);
      var record = {
        runId: runId(),
        gameId: gameId,
        chapterId: context.chapterId,
        launchId: fresh ? launch.id || null : null,
        nice: clamp(native * scale, 0, cap[0]),
        naughty: clamp(result && result.naughty, 0, cap[1]),
        details: details,
        native: scale !== 1 ? native : null,   // the game's own points, before scaling
        practice: !!(result && result.practice),
        at: Date.now()
      };
      // At a table the run goes to the Room; the split comes back as 'results'.
      if (tableLink) {
        record.table = { code: tableLaunch.code, round: tableLaunch.round, mode: tableLaunch.mode };
        record.perks = [];
        tableLink.finish(record, result || {});
        fire('end', record);
        return record;
      }
      // Perks switched on at Start change this run's points.
      record.perks = context.perks.slice();
      if (hasPerk('grandma-blessing') || hasPerk('double-blessing')) record.nice = clamp(record.nice * 2, 0, cap[0]);
      if (hasPerk('elf-insurance') || hasPerk('double-blessing')) record.naughty = 0;
      if (hasPerk('do-over') && !record.practice) {
        var prev = (read('xg26.progress') || {}).best, pb = prev && prev[gameId];
        if (pb && !(record.nice > pb.nice || (record.nice === pb.nice && record.naughty > pb.naughty))) { record.practice = true; record.doOver = true; }
      }
      if (record.practice && !record.doOver) { refundPerks(); record.perks = []; }
      activePerks = []; context.perks = [];
      write('xg26.lastResult', record);
      if (record.practice) {
        // Practice runs are shown but never saved as a best, scored online or judged by the story.
        // They are counted as usage only, so the admin can see how much practice a game gets.
        var pu = usageFor(record, details);
        queue({ runId: record.runId, gameId: gameId, kind: 'practice', nice: record.nice, naughty: record.naughty, at: record.at, difficulty: pu.difficulty, ms: pu.ms });
        record.personalBest = false;
        if (frame) frame.results(record, result || {});
        fire('end', record);
        return record;
      }
      // Personal best per game: the higher nice score wins, ties go to more naughty.
      var progress = read('xg26.progress') || {};
      progress.best = progress.best || {};
      progress.runs = (progress.runs || 0) + 1;
      var best = progress.best[gameId];
      record.personalBest = !best ? record.nice > 0 : record.nice > best.nice || (record.nice === best.nice && record.naughty > best.naughty);
      if (record.personalBest) progress.best[gameId] = { nice: record.nice, naughty: record.naughty, at: record.at };
      // Every run adds to the running total (see core/endings.js). A nightmare
      // run pays its toll instead: the points Santa took come off the total.
      var toll = context.nightmare ? clamp(record.details.cut, 0, 1e9) : 0;
      if (cap[0] > 0 || cap[1] > 0) {
        var total = progress.total && typeof progress.total === 'object' ? progress.total : { nice: 0, naughty: 0 };
        total.nice = Math.max(0, (Number(total.nice) || 0) + (context.nightmare ? -toll : record.nice));
        total.naughty = (Number(total.naughty) || 0) + record.naughty;
        progress.total = total;
      }
      write('xg26.progress', progress);
      var u = usageFor(record, details);
      queue({ runId: record.runId, gameId: gameId, nice: record.nice, naughty: record.naughty, toll: toll, at: record.at,
        difficulty: u.difficulty, ms: u.ms, failed: u.failed, detail: u.detail });
      record.ticket = earnTicket(record);
      if (frame) frame.results(record, result || {});
      fire('end', record);
      return record;
    },
    // Points from the Scratch-Off Kiosk (a ticket's vibe check, or naughty
    // spent in the Confession Booth). Adds to the running total and queues
    // it for the lists like a run, within the kiosk's caps. Returns the total.
    award: function (delta) {
      var cap = caps[gameId] || [0, 0], conf = confessionCaps[gameId] || 0;
      var add = { nice: clamp(delta && delta.nice, 0, cap[0]), naughty: clamp(delta && delta.naughty, 0, cap[1]), confession: clamp(delta && delta.confession, 0, conf) };
      var progress = read('xg26.progress') || {};
      var total = progress.total && typeof progress.total === 'object' ? progress.total : { nice: 0, naughty: 0 };
      total.nice = Math.max(0, (Number(total.nice) || 0) + add.nice);
      total.naughty = Math.max(0, (Number(total.naughty) || 0) + add.naughty - add.confession);
      progress.total = total;
      write('xg26.progress', progress);
      if (add.nice || add.naughty || add.confession) {
        var outbox = read('xg26.outbox');
        if (!Array.isArray(outbox)) outbox = [];
        outbox.push({ runId: runId(), gameId: gameId, nice: add.nice, naughty: add.naughty, toll: add.confession, at: Date.now() });
        write('xg26.outbox', outbox.slice(-50));
      }
      return { nice: total.nice, naughty: total.naughty };
    },
    // Send the player to another game and bring them back here afterwards.
    // The other game's result arrives as context.handedBack on return.
    handoff: function (targetId, path) {
      if (fresh) write('xg26.launchParent', launch);
      write('xg26.launch', {
        id: runId(), gameId: targetId, chapterId: context.chapterId, decay: decay, handoffFrom: gameId,
        returnUrl: location.href.split('#')[0], at: Date.now()
      });
      location.href = new URL(path, location.href).href;
    },
    // Free skip for a phone that cannot run this game (no WebGPU, say).
    // Completes the chapter with no points, never counts as quitting, and
    // never wakes the nightmare. The skip is logged to the admin view with
    // the browser and, where the browser reports one, the phone model.
    skip: function (reason, device) {
      if (ended) return null;
      ended = true;
      var record = {
        runId: runId(), gameId: gameId, chapterId: context.chapterId,
        launchId: fresh ? launch.id || null : null,
        nice: 0, naughty: 0, skipped: true,
        details: { skipped: true, reason: String(reason || 'unsupported').slice(0, 80) },
        native: null, practice: false, at: Date.now()
      };
      write('xg26.lastResult', record);
      var outbox = read('xg26.outbox');
      if (!Array.isArray(outbox)) outbox = [];
      outbox.push({ runId: record.runId, gameId: gameId, nice: 0, naughty: 0, toll: 0, at: record.at,
        skip: { reason: record.details.reason, ua: String(navigator.userAgent || '').slice(0, 200), model: String((device && device.model) || '').slice(0, 60),
          platform: String((device && device.platform) || '').slice(0, 40) } });
      write('xg26.outbox', outbox.slice(-50));
      fire('end', record);
      return record;
    },
    // Ask the browser for the phone model (Chromium on Android reports it).
    deviceInfo: function () {
      var data = navigator.userAgentData;
      if (!data || typeof data.getHighEntropyValues !== 'function') return Promise.resolve({});
      return data.getHighEntropyValues(['model', 'platform']).then(function (v) { return { model: v.model || '', platform: v.platform || '' }; }, function () { return {}; });
    },
    returnToBook: function () {
      var url = fresh && launch.returnUrl ? launch.returnUrl : new URL('../../', location.href).href;
      location.href = url;
    },
    frame: function (options) {
      if (frame) return frame.api;
      frame = makeFrame(options || {});
      return frame.api;
    },
    pause: function () { if (frame) frame.openMenu(); },
    // Story-style text with [[slang|plain]] marks, resolved for the current Unc setting.
    words: function (text) {
      return String(text == null ? '' : text).replace(/\[\[([^|\]]*)\|([^\]]*)\]\]/g, function (_, slang, plain) { return settings.unc ? plain : slang; });
    },
    loadSlang: loadSlang,
    perks: { catalog: PERKS, available: function (own) { return availablePerks(own); } },
    resume: function () { if (frame) frame.closeMenu(); }
  };
  window.XG26 = XG26;

  // ------------------------------------------------------------------
  // The shared frame. Everything lives in a shadow root so a demo's own
  // CSS cannot restyle it, and it cannot restyle the demo.
  // ------------------------------------------------------------------
  var FRAME_CSS = [
    ':host { all: initial; position: fixed; inset: 0; z-index: 2147483000; pointer-events: none;',
    '  --ev: #102c24; --ev2: #265443; --pine: #173c31; --gold: #e3bf77; --gold2: #c08f56; --paper: #fbf3df;',
    '  --ink: #242e25; --edge: #ab8349; --cream: #f8edd6; --nice: #1f4e8c; --naughty: #2b2320; --focus: #f0a030;',
    '  --serif: Georgia, "Times New Roman", serif; --mono: ui-monospace, "SFMono-Regular", Menlo, monospace;',
    '  --hand: "Comic Sans MS", "Chalkboard SE", "Chalkboard", "Comic Neue", casual, system-ui, sans-serif; --bar: 46px;',
    '  font: 16px/1.45 var(--serif); color: var(--ink); -webkit-text-size-adjust: 100% }',
    '* { box-sizing: border-box }',
    '[hidden] { display: none !important }',
    'button, input { font: inherit; color: inherit; touch-action: manipulation }',
    ':focus-visible { outline: 3px solid var(--focus); outline-offset: 2px }',
    '.bar { pointer-events: auto; position: absolute; z-index: 2; top: 0; left: 0; right: 0; display: flex; align-items: center; gap: 8px;',
    '  height: calc(var(--bar) + env(safe-area-inset-top)); padding: env(safe-area-inset-top) max(8px, env(safe-area-inset-right)) 0 max(8px, env(safe-area-inset-left));',
    '  background: linear-gradient(#173c31f2, #102c24f2); border-bottom: 2px solid var(--gold2); color: var(--cream) }',
    '.standings { pointer-events: none; position: absolute; z-index: 2; left: 0; right: 0; top: calc(var(--bar) + env(safe-area-inset-top)); height: 26px; display: flex; gap: 10px;',
    '  align-items: center; justify-content: center; overflow: hidden; white-space: nowrap; padding: 0 8px; background: #0b201aee; color: var(--cream); font: 700 11.5px/1 var(--mono) }',
    '.standings .me { text-decoration: underline; text-underline-offset: 3px }',
    '.tricks { pointer-events: auto; position: absolute; z-index: 3; right: max(8px, env(safe-area-inset-right)); top: calc(var(--bar) + 30px + env(safe-area-inset-top));',
    '  border: 2px solid var(--gold); border-radius: 999px; background: #0b201af2; color: var(--cream); font: 700 13px/1 var(--mono); padding: 8px 12px; min-height: 36px }',
    '.tricks[disabled] { border-style: dashed; color: #d9ccb0 }',
    '.trick-panel { pointer-events: auto; position: absolute; z-index: 3; right: 8px; top: calc(var(--bar) + 72px + env(safe-area-inset-top)); width: min(320px, calc(100% - 16px));',
    '  background: var(--paper); color: var(--ink); border: 2px solid var(--edge); border-radius: 12px; padding: 10px 12px; box-shadow: 0 8px 24px #0008; font-size: 14px }',
    '.trick-panel h3 { margin: 2px 0 6px; font: 700 15px/1.2 var(--serif) } .trick-panel p { margin: 4px 0 }',
    '.trick-panel .pick { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 }',
    '.trick-panel .pick button { border: 2px solid var(--edge); background: #fff; color: var(--ink); border-radius: 8px; padding: 8px 10px; min-height: 40px; text-align: left }',
    '.trick-panel .pick button[aria-pressed="true"] { border-color: var(--ink); background: var(--gold); outline: 2px dashed var(--ink); outline-offset: 1px }',
    '.trick-panel .pick button small { display: block; font-size: 12px; color: #3d463e }',
    '.trick-banner { pointer-events: none; position: absolute; z-index: 3; left: 50%; transform: translateX(-50%); top: calc(var(--bar) + 74px + env(safe-area-inset-top)); max-width: calc(100% - 24px);',
    '  background: var(--paper); color: var(--ink); border: 3px double var(--ink); border-radius: 10px; padding: 8px 12px; font: 700 14px/1.3 var(--serif); text-align: center; box-shadow: 0 6px 18px #0009 }',
    'ul.seats { list-style: none; padding: 0; margin: 8px 0 } ul.seats li { padding: 4px 0; border-bottom: 1px dotted var(--edge) }',
    'tr.me td { font-weight: 700 }',
    '.bar .title { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: center; font: 15px/1.2 var(--serif) }',
    '.bar .title small { display: block; font: 700 9.5px/1.3 var(--mono); letter-spacing: .1em; text-transform: uppercase; color: #efcc88 }',
    '.menu-btn { min-height: 38px; min-width: 44px; padding: 6px 12px; border: 1px solid var(--gold2); background: #0b201a; color: var(--cream);',
    '  font: 700 12px/1 var(--mono); letter-spacing: .05em; text-transform: uppercase; cursor: pointer; border-radius: 4px }',
    '.score { display: flex; gap: 6px; font: 700 12px/1 var(--mono); white-space: nowrap }',
    '.score span { padding: 6px 7px; border-radius: 4px; border: 1px solid #ffffff33 }',
    '.score .n { background: var(--nice); color: #fff } .score .n::before { content: "★ "; color: #ffd76a }',
    '.score .x { background: var(--naughty); color: #ffe3b0 } .score .x::before { content: "◆ "; color: #9a948f }',
    '.spacer { width: 70px; flex: none }',
    '.review-pill { pointer-events: auto; position: absolute; z-index: 4; left: 50%; transform: translateX(-50%); bottom: max(14px, env(safe-area-inset-bottom)) }',
    '.scrim { pointer-events: auto; position: absolute; inset: 0; display: grid; place-items: center; overflow: auto;',
    '  padding: calc(var(--bar) + env(safe-area-inset-top) + 12px) 14px max(14px, env(safe-area-inset-bottom)); background: #0a1a15d9 }',
    '.scrim.clear { background: #0a1a15a6 }',
    '.card { width: min(460px, 100%); background: var(--paper); color: var(--ink); border: 4px double var(--edge);',
    '  padding: clamp(16px, 5vw, 28px); box-shadow: 0 10px 34px #0008; position: relative }',
    '.kicker { margin: 0 0 6px; font: 700 11px/1.4 var(--mono); letter-spacing: .1em; text-transform: uppercase; color: #6b3726 }',
    'h2 { margin: 0 0 10px; font: normal clamp(26px, 7vw, 34px)/1.08 var(--serif) }',
    'h3 { margin: 16px 0 6px; font: 700 11px/1.4 var(--mono); letter-spacing: .1em; text-transform: uppercase; color: #6b3726 }',
    'p { margin: 8px 0 }',
    '.small { font-size: 14px }',
    '.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px }',
    '.actions.stack { flex-direction: column }',
    '.card ol { margin: 4px 0 12px; padding-left: 22px; line-height: 1.5 } .card li { margin: 6px 0 }',
    '.btn { min-height: 48px; padding: 10px 16px; border: 1px solid #b58c51; background: var(--pine); color: #fff1d6; cursor: pointer;',
    '  font: 700 13px/1.25 var(--mono); letter-spacing: .03em; text-align: center; border-radius: 3px; flex: 1 1 auto }',
    '.btn.secondary { background: #f8efd9; color: #263127 }',
    '.btn.quiet { background: transparent; color: #4a3a2a; border-color: transparent; text-decoration: underline; flex: 0 1 auto }',
    '.row { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 4px 0; border-top: 1px solid #ab834955 }',
    '.row:first-of-type { border-top: 0 }',
    '.row label { flex: 1 }',
    '.row input[type=checkbox] { width: 24px; height: 24px; accent-color: var(--pine) }',
    '.row input[type=range] { flex: 1; accent-color: var(--pine); min-height: 32px }',
    '.seg { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 }',
    '.seg label { flex: 1 1 auto; min-height: 44px; display: flex; align-items: center; justify-content: center; gap: 6px; text-align: center; padding: 6px 10px; border: 1px solid var(--edge); cursor: pointer; background: #fff9ea }',
    '.seg input { position: absolute; opacity: 0; pointer-events: none }',
    '.seg label:has(input:checked) { background: var(--pine); color: #fff1d6; border-color: var(--gold2) }',
    '.seg label:has(input:checked)::before { content: "✓" }',
    '.seg label:has(input:focus-visible) { outline: 3px solid var(--focus) }',
    'ol.steps { margin: 6px 0; padding-left: 1.4em } ol.steps li { margin: 6px 0 }',
    'dl.slang { margin: 8px 0; max-height: 52vh; overflow: auto } dl.slang dt { font: 700 17px/1.3 var(--serif); margin-top: 10px }',
    'dl.slang dd { margin: 2px 0 0; font-size: 15px } dl.slang em { color: #5a4636 }',
    'dl.keys { display: grid; grid-template-columns: auto 1fr; gap: 4px 10px; margin: 6px 0; font-size: 14px }',
    'dl.keys dt { font: 700 11px/1.8 var(--mono); text-transform: uppercase; color: #6b3726 } dl.keys dd { margin: 0 }',
    'canvas.example { display: block; width: 100%; height: auto; aspect-ratio: 2 / 1; background: #fff9ea; border: 1px solid var(--edge); margin: 8px 0 }',
    '.stats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0 }',
    '.stat { padding: 10px 12px; border-radius: 3px }',
    '.stat b { display: block; font: 700 clamp(26px, 8vw, 36px)/1.1 var(--mono) }',
    '.stat span { font: 700 11px/1.3 var(--mono); letter-spacing: .08em; text-transform: uppercase }',
    '.stat.nice { background: var(--nice); color: #fff } .stat.nice span::before { content: "★ "; color: #ffd76a }',
    '.stat.naughty { background: var(--naughty); color: #ffe3b0 } .stat.naughty span::before { content: "◆ "; color: #9a948f }',
    'table.lines { width: 100%; border-collapse: collapse; font-size: 14px } table.lines td { padding: 5px 0; border-top: 1px solid #ab834955 }',
    'table.lines td:last-child { text-align: right; font-family: var(--mono) }',
    '.pb { display: inline-block; padding: 3px 8px; background: #ffeb79; color: #3a2d10; font: 700 11px/1.3 var(--mono); text-transform: uppercase; letter-spacing: .06em }',
    '.pb::before { content: "▲ " }',
    '.ticket { background: #fff3c4; color: #3a2d10; border: 2px dashed #8a6a22; padding: 9px 12px; margin: 10px 0; font-size: 14px }',
    '.row.perk label b { font-weight: 700 }',
    '.note { background: #fae1a2; color: #42291f; padding: 9px 12px; margin: 10px 0; font-size: 14px }',
    '.note::before { content: "⚠ " }',
    // Decay tiers: the frame devolves with the book, but stays usable.
    ':host([data-tier="1"]) .bar .title { font-family: Arial, sans-serif }',
    ':host([data-tier="2"]) .card { box-shadow: none; transform: rotate(-.3deg) }',
    ':host([data-tier="1"]) .card, :host([data-tier="2"]) .card { background: color-mix(in srgb, #d9b98a calc(clamp(0, (var(--decay) - .2) / .45, 1) * 100%), var(--paper)) }',
    ':host([data-tier="2"]) .btn { border-radius: 0; font-family: Arial, sans-serif }',
    ':host([data-tier="3"]) .card, :host([data-tier="4"]) .card { background: #d9b98a; border: 2px solid #684a2c; box-shadow: none }',
    ':host([data-tier="3"]) .bar, :host([data-tier="4"]) .bar { background: #6e5233; border-bottom-color: #4b331c; color: #fff4dd }',
    ':host([data-tier="3"]) .bar .title small, :host([data-tier="4"]) .bar .title small { color: #ffe9b0 }',
    ':host([data-tier="3"]) .card { transform: rotate(-.6deg) }',
    ':host([data-tier="4"]) { font-family: var(--hand) }',
    ':host([data-tier="4"]) h2, :host([data-tier="4"]) .bar .title, :host([data-tier="4"]) .btn { font-family: var(--hand) }',
    ':host([data-tier="4"]) .card { transform: rotate(-.5deg); clip-path: polygon(0 1%,12% 0,35% 1%,66% 0,100% 1%,100% 99%,72% 100%,42% 99%,0 100%) }',
    '@media (prefers-reduced-motion: no-preference) { :host(:not([data-motion="reduce"])) .card { animation: drop .18s ease-out } }',
    '@keyframes drop { from { transform: translateY(-10px); opacity: 0 } }'
  ].join('\n');

  function el(tag, attrs, kids) {
    var node = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'text') node.textContent = attrs[k];
      else if (k === 'on') for (var ev in attrs.on) node.addEventListener(ev, attrs.on[ev]);
      else if (attrs[k] === true) node.setAttribute(k, '');
      else if (attrs[k] != null && attrs[k] !== false) node.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (kid) { if (kid != null) node.append(kid); });
    return node;
  }

  function makeFrame(opts) {
    var title = opts.title || titles[gameId] || document.title.replace(/\s*·.*$/, '');
    var phase = 'intro';      // intro | playing | paused | ended
    var menuOpen = false;
    var lastFocus = null;
    var scoreShown = false;
    var tutorials = read('xg26.tutorials') || {};
    var started = false;

    var host = el('div', { 'data-ui': 'frame', 'data-tier': String(context.tier) });
    host.style.setProperty('--decay', String(context.decay));
    if (settings.reduceMotion) host.dataset.motion = 'reduce';
    var shadow = host.attachShadow({ mode: 'open' });
    shadow.append(el('style', { text: FRAME_CSS }));
    if (glowUrl) shadow.append(el('link', { rel: 'stylesheet', href: glowUrl, 'data-xg26': 'glow' }));

    // Light-DOM style: games read --xg-frame-h to stay clear of the bar.
    var lightCss = el('style', { 'data-xg26': 'frame', text:
      (opts.offset === false ? '' : 'html[data-xg26-framed] body { padding-top: calc(var(--xg-frame-h) + 10px) !important }\n') +
      'html[data-reduce-motion] *, html[data-reduce-motion] *::before, html[data-reduce-motion] *::after { animation-duration: .001s !important; animation-iteration-count: 1 !important; transition: none !important }'
    });

    // ---- top bar ----
    var menuBtn = el('button', { type: 'button', class: 'menu-btn', 'data-action': 'menu', 'aria-haspopup': 'dialog', text: '☰ Menu' });
    var T = tableLaunch;
    var chapterLine = T ? 'Table ' + T.code : context.nightmare ? (context.level > 1 ? 'Nightmare #' + context.level : 'Nightmare') : context.standalone ? 'Practice' : 'XG26';
    var titleEl = el('div', { class: 'title', 'data-ui': 'title' }, [el('small', { text: chapterLine }), document.createTextNode(title)]);
    var niceChip = el('span', { class: 'n', 'data-ui': 'score-nice', text: '0' });
    var naughtyChip = el('span', { class: 'x', 'data-ui': 'score-naughty', text: '0' });
    var scoreEl = el('div', { class: 'score', 'data-ui': 'score', role: 'status', 'aria-label': 'Score', hidden: true }, [niceChip, naughtyChip]);
    var spacer = el('div', { class: 'spacer', 'aria-hidden': 'true' });
    var bar = el('header', { class: 'bar', 'data-ui': 'bar' }, [menuBtn, titleEl, scoreEl, spacer]);
    shadow.append(bar);
    // At a table: everyone's live score under the bar, by seat shape and name.
    var strip = T ? el('div', { class: 'standings', 'data-ui': 'standings', role: 'status', 'aria-label': 'Table scores' }) : null;
    if (strip) shadow.append(strip);
    menuBtn.addEventListener('click', function () { menuOpen ? closeMenu() : openMenu(); });

    var layer = el('div', { 'data-ui': 'layer' });
    shadow.append(layer);

    function show(card, clear) {
      var scrim = el('div', { class: 'scrim' + (clear ? ' clear' : ''), 'data-ui': 'scrim' }, [card]);
      layer.replaceChildren(scrim);
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-modal', 'true');
      var heading = card.querySelector('h2');
      if (heading) { heading.id = heading.id || 'xg26-h-' + Math.random().toString(36).slice(2, 7); card.setAttribute('aria-labelledby', heading.id); }
      if (window.XG26Wear) window.XG26Wear.apply(card, context.decay, gameId + ':' + (card.getAttribute('data-ui') || 'card'));
      var first = card.querySelector('[data-autofocus]') || card.querySelector('button, input');
      if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 0);
    }
    function hide() { layer.replaceChildren(); }

    // ---- intro card ----
    var choice = { difficulty: opts.difficulty || (opts.difficulties && opts.difficulties[0] && opts.difficulties[0].id) || null, options: {}, perks: {} };
    (opts.options || []).forEach(function (o) { choice.options[o.id] = !!o.checked; });

    // Optional frame({ onPreview({ difficulty, options }) }): the start card is open or its choices changed.
    // Games use it to get slow work (such as rendering a song) done before the player presses Start.
    function preview() {
      if (typeof opts.onPreview === 'function') { try { opts.onPreview({ difficulty: choice.difficulty, options: assign({}, choice.options) }); } catch (e) { console.error(e); } }
    }

    function introCard() {
      var card = el('section', { class: 'card', 'data-ui': 'intro' });
      var kicker = context.nightmare ? (context.reason === 'practice' ? 'Practice nightmare' : 'That night…') : context.standalone ? 'XG26 · Practice' : 'XG26 · Storybook';
      card.append(el('p', { class: 'kicker', text: kicker }), el('h2', { text: title }));
      if (opts.pitch) card.append(el('p', { 'data-ui': 'pitch', text: opts.pitch }));
      // Which way up this game plays best (src/orient.js): glitters while the phone is the wrong way round.
      var orientRow = el('div', { class: 'xg-orient-row', 'data-ui': 'orient-row' });
      var addOrient = function () {
        var O = window.XG26Orient, b = O && O.badge(O.best(gameId));
        if (b && !orientRow.firstChild) orientRow.append(b);
      };
      addOrient();
      if (!orientRow.firstChild && orientTag && !window.XG26Orient) orientTag.addEventListener('load', addOrient);
      card.append(orientRow);
      (opts.notes || []).forEach(function (n) { card.append(el('p', { class: 'small', text: n })); });
      if (opts.difficulties && opts.difficulties.length) {
        card.append(el('h3', { text: 'Difficulty' }));
        var seg = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Difficulty' });
        opts.difficulties.forEach(function (d) {
          var input = el('input', { type: 'radio', name: 'xg26-difficulty', value: d.id, 'data-action': 'difficulty' });
          input.checked = d.id === choice.difficulty;
          input.addEventListener('change', function () { choice.difficulty = d.id; preview(); });
          seg.append(el('label', {}, [input, document.createTextNode(d.label)]));
        });
        card.append(seg);
      }
      (opts.options || []).forEach(function (o) {
        var box = el('input', { type: 'checkbox', id: 'xg26-opt-' + o.id, 'data-action': 'option-' + o.id });
        box.checked = !!choice.options[o.id];
        box.addEventListener('change', function () { choice.options[o.id] = box.checked; preview(); });
        card.append(el('div', { class: 'row' }, [box, el('label', { for: 'xg26-opt-' + o.id, text: o.label })]));
      });
      var perks = availablePerks(opts.perks);
      if (perks.length) {
        card.append(el('h3', { 'data-ui': 'perks', text: 'Your perks' }),
          el('p', { class: 'small', text: 'Won on scratch tickets. Tick one to use it on this run. It is used up when you press Start.' }));
        perks.forEach(function (pk) {
          var box = el('input', { type: 'checkbox', id: 'xg26-perk-' + pk.id, 'data-action': 'perk-' + pk.id });
          box.checked = !!choice.perks[pk.id];
          box.addEventListener('change', function () { choice.perks[pk.id] = box.checked; });
          card.append(el('div', { class: 'row perk' }, [box, el('label', { for: 'xg26-perk-' + pk.id }, [
            el('b', { text: pk.name + (pk.count > 1 ? ' (×' + pk.count + ')' : '') }), document.createTextNode(': ' + pk.effect)])]));
        });
      }
      var actions = el('div', { class: 'actions' }, [
        el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'start', 'data-autofocus': true, text: started ? 'Start again' : 'Start', on: { click: start } }),
        opts.howTo ? el('button', { type: 'button', class: 'btn secondary', 'data-action': 'how-to', text: 'How to play', on: { click: function () { howToCard(false, introCard); } } }) : null
      ]);
      card.append(actions, el('div', { class: 'actions' }, [
        el('button', { type: 'button', class: 'btn quiet', 'data-action': 'exit', text: context.standalone ? 'Open the storybook' : 'Back to the storybook', on: { click: function () { XG26.returnToBook(); } } })
      ]));
      phase = 'intro';
      show(card);
      preview();
    }

    // ---- How to play ----
    function howToCard(firstTime, back) {
      var h = opts.howTo || {};
      if (firstTime) preview(); // the card that comes next is the start card: get going early
      var card = el('section', { class: 'card', 'data-ui': 'how-to' });
      card.append(el('p', { class: 'kicker', text: title }), el('h2', { text: 'How to play' }));
      if (typeof h.example === 'function') {
        var canvas = el('canvas', { class: 'example', width: 560, height: 280, 'aria-hidden': 'true' });
        card.append(canvas);
        try { var c2 = canvas.getContext('2d'); h.example(c2, 560, 280); } catch (e) { console.error(e); }
      }
      if (h.steps && h.steps.length) card.append(el('ol', { class: 'steps' }, h.steps.map(function (s) { return el('li', { text: s }); })));
      if (h.desktop || h.phone) {
        var dl = el('dl', { class: 'keys' });
        if (h.phone) dl.append(el('dt', { text: 'Phone' }), el('dd', { text: h.phone }));
        if (h.desktop) dl.append(el('dt', { text: 'Desktop' }), el('dd', { text: h.desktop }));
        card.append(dl);
      }
      var skip = null;
      if (firstTime) {
        skip = el('input', { type: 'checkbox', id: 'xg26-skip-tut', 'data-action': 'tutorial-off' });
        card.append(el('div', { class: 'row' }, [skip, el('label', { for: 'xg26-skip-tut', text: "Don't show this again" })]));
        card.append(el('p', { class: 'small', text: 'You can always open it again from Menu.' }));
      }
      card.append(el('div', { class: 'actions' }, [
        el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'tutorial-done', 'data-autofocus': true, text: firstTime ? 'Got it, start' : 'Back',
          on: { click: function () {
            if (firstTime) {
              tutorials[gameId] = skip.checked ? 'off' : 'seen';
              write('xg26.tutorials', tutorials);
            }
            back();
          } } })
      ]));
      show(card);
    }

    // ---- start / pause ----
    function start() {
      if (opts.howTo && opts.firstRunHowTo !== false && !tutorials[gameId]) { howToCard(true, begin); return; }
      begin();
    }
    function begin() {
      if (T) {
        hide();
        started = true;
        phase = 'playing';
        menuOpen = false;
        XG26.newRun();
        markStart(T.difficulty);
        if (typeof opts.onStart === 'function') opts.onStart({ difficulty: T.difficulty, options: {}, perks: [], table: T });
        if (pausedByHost) tablePause();
        return;
      }
      hide();
      started = true;
      phase = 'playing';
      XG26.newRun();
      var offered = availablePerks(opts.perks).map(function (pk) { return pk.id; });
      var perks = usePerks(offered.filter(function (id) { return choice.perks[id]; }));
      choice.perks = {};
      if (perks.indexOf('nightmare-skip') >= 0) { pardonNightmare(); return; }
      markStart(choice.difficulty);
      if (typeof opts.onStart === 'function') opts.onStart({ difficulty: choice.difficulty, options: assign({}, choice.options), perks: perks });
    }
    // Get Out of Nightmare Free: the nightmare ends before it starts, nothing taken.
    function pardonNightmare() {
      XG26.end({ nice: context.stake == null ? 0 : context.stake, naughty: 0, title: 'Pardoned',
        summary: 'You slept straight through it. Santa read the pardon twice, sighed, and left. You keep every point.',
        details: { goal: 'nightmare-toll', survived: true, pardoned: true, stake: context.stake, stakeFrom: context.stakeFrom, level: context.level, catches: 0, cut: 0, ending: 'clean' },
        lines: [['Perk used', 'Get Out of Nightmare Free'], ['Points kept', 'All of them']] });
    }

    function settingRow(id, label, input) {
      input.id = 'xg26-set-' + id;
      return el('div', { class: 'row' }, [input, el('label', { for: input.id, text: label })]);
    }
    function checkbox(key, event, invert) {
      var box = el('input', { type: 'checkbox', 'data-action': 'setting-' + key });
      box.checked = invert ? !settings[key] : !!settings[key];
      box.addEventListener('change', function () { saveSetting(key, invert ? !box.checked : box.checked, event); });
      return box;
    }

    function menuCard() {
      var card = el('section', { class: 'card', 'data-ui': 'menu' });
      card.append(el('p', { class: 'kicker', text: title }), el('h2', { text: phase === 'paused' ? 'Paused' : 'Menu' }));
      var resume = el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'resume', 'data-autofocus': true, text: phase === 'paused' ? 'Resume' : 'Close menu', on: { click: closeMenu } });
      var how = opts.howTo ? el('button', { type: 'button', class: 'btn secondary', 'data-action': 'how-to', text: 'How to play', on: { click: function () { howToCard(false, menuCard); } } }) : null;
      var dict = el('button', { type: 'button', class: 'btn secondary', 'data-action': 'slang', text: 'Slang dictionary', on: { click: function () { slangCard(menuCard); } } });
      card.append(el('div', { class: 'actions stack' }, [resume, how, dict]));

      card.append(el('h3', { text: 'Settings' }));
      card.append(fullscreenRow(menuCard));
      var music = el('input', { type: 'range', min: 0, max: 100, step: 5, 'data-action': 'setting-musicVolume', 'aria-label': 'Music volume' });
      music.value = String(Math.round((settings.musicVolume == null ? 0.3 : settings.musicVolume) * 100));
      music.addEventListener('change', function () { saveSetting('musicVolume', Number(music.value) / 100, 'music'); });
      card.append(
        settingRow('sound', 'Sound on', checkbox('muted', 'mute', true)),
        el('div', { class: 'row' }, [el('label', { for: 'xg26-set-music', text: 'Music volume' }), (music.id = 'xg26-set-music', music)]),
        settingRow('motion', 'Reduce motion and flashing', checkbox('reduceMotion', 'motion')),
        settingRow('tilt', 'Use phone tilt where this game supports it', checkbox('tilt', 'tilt')),
        settingRow('unc', 'Unc mode: plain words instead of slang', checkbox('unc', 'unc'))
      );
      // Settings also change the frame's own motion.
      card.addEventListener('change', function () { if (settings.reduceMotion) host.dataset.motion = 'reduce'; else delete host.dataset.motion; });

      if (T) {
        card.append(el('h3', { text: 'Table' }));
        card.append(el('p', { class: 'small', 'data-ui': 'table-menu-note', text: 'A table game keeps going while this menu is open. Only the host can pause it for everyone.' }));
        if (tableLink.isHost() && phase === 'playing') {
          card.append(el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'btn secondary', 'data-action': 'host-pause', text: 'Pause for everyone',
            on: { click: function () { menuOpen = false; tableLink.pause(); } } })]));
        }
      }
      card.append(el('h3', { text: 'Leave' }));
      var exit = el('button', { type: 'button', class: 'btn secondary', 'data-action': 'exit', text: T ? 'Back to the table' : 'Exit to the storybook', on: { click: exitAsk } });
      card.append(el('div', { class: 'actions' }, [exit]));
      show(card);
    }

    // Full screen: an on/off switch where the browser has real full screen
    // (Android, desktop, iPad). Safari on iPhone has none for pages, so the
    // switch is left out and a plain note offers the Add to Home Screen steps.
    // The switch follows full screen however it ends (Esc, the back gesture).
    var fsOff = null;
    function fullscreenRow(back) {
      var FS = window.XG26FS;
      if (fsOff) { fsOff(); fsOff = null; }
      if (!FS) return el('p', { class: 'small', text: 'Full screen: use your browser\'s full screen or install option.' });
      var mode = FS.mode();
      if (mode === 'standalone') return el('p', { class: 'small', 'data-ui': 'fullscreen-note', text: 'Full screen: on. You opened XG26 from your Home Screen.' });
      var kids = [];
      if (mode === 'api') {
        var sw = el('input', { type: 'checkbox', role: 'switch', 'data-action': 'fullscreen' });
        sw.checked = FS.isOn();
        var status = el('p', { class: 'small', role: 'status', 'data-ui': 'fullscreen-status' });
        status.hidden = true;
        var sync = function () { sw.checked = FS.isOn(); };
        sw.addEventListener('change', function () {
          var want = sw.checked;
          status.hidden = true;
          (want ? FS.enter() : FS.leave()).then(function (ok) {
            sync();
            if (want && !ok) { status.textContent = 'Your browser did not allow full screen just now. Try the switch again.'; status.hidden = false; }
          });
        });
        fsOff = FS.on(function () { if (sw.isConnected) sync(); else if (fsOff) { fsOff(); fsOff = null; } });
        kids.push(settingRow('fullscreen', 'Full screen', sw), status);
      } else {
        kids.push(el('p', { class: 'small', 'data-ui': 'fullscreen-note', text: 'Full screen is not available in Safari on iPhone. Add XG26 to your Home Screen to play without browser bars.' }));
      }
      if (mode === 'homescreen' || FS.ios || FS.android) {
        kids.push(el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'btn secondary', 'data-action': 'homescreen',
          text: mode === 'homescreen' ? 'How to add to Home Screen' : 'Add to Home Screen (stays full screen)',
          on: { click: function () { homeScreenCard(back); } } })]));
      }
      return el('div', { 'data-ui': 'fullscreen' }, kids);
    }

    function homeScreenCard(back) {
      var FS = window.XG26FS;
      var card = el('section', { class: 'card', 'data-ui': 'homescreen' });
      card.append(el('p', { class: 'kicker', text: 'Full screen' }), el('h2', { text: 'Add XG26 to your Home Screen' }));
      if (FS && FS.mode() === 'homescreen') card.append(el('p', { text: 'Safari on iPhone cannot make a web page full screen. Added to your Home Screen, XG26 opens like an app, with no browser bars.' }));
      card.append(el('ol', { 'data-ui': 'homescreen-steps' }, (FS ? FS.steps() : []).map(function (t) { return el('li', { text: t }); })));
      card.append(el('p', { class: 'small', text: 'Tip: add it from the storybook page, so the icon opens the book.' }));
      card.append(el('div', { class: 'actions' }, [
        el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'homescreen-done', 'data-autofocus': true, text: 'Back', on: { click: back } })
      ]));
      show(card);
    }

    // Slang dictionary: every term in src/slang.js and what it means in Unc mode.
    function slangCard(back) {
      var card = el('section', { class: 'card', 'data-ui': 'slang' });
      card.append(el('p', { class: 'kicker', text: 'For the Uncs' }), el('h2', { text: 'Slang dictionary' }));
      var body = el('div', { 'data-ui': 'slang-list' }, [el('p', { class: 'small', text: 'Loading…' })]);
      card.append(body, el('div', { class: 'actions' }, [
        el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'slang-done', 'data-autofocus': true, text: 'Back', on: { click: back } })
      ]));
      show(card);
      loadSlang(function (list) {
        if (!list) { body.replaceChildren(el('p', { class: 'small', text: 'The dictionary could not load. Try again from the storybook.' })); return; }
        body.replaceChildren(el('p', { class: 'small', text: 'Turn on Unc mode in Settings and the story uses the plain words instead.' }),
          el('dl', { class: 'slang' }, list.slice().sort(function (a, b) { return a.term.localeCompare(b.term); }).reduce(function (out, w) {
            out.push(el('dt', { text: w.term }));
            out.push(el('dd', {}, [document.createTextNode(w.unc), w.example ? el('em', { text: ' “' + w.example + '”' }) : null]));
            return out;
          }, [])));
      });
    }

    // Honest exit: say plainly what leaving costs before it happens.
    function exitAsk() {
      if (T) {
        if (ended || !started) { if (!started && !ended) { tableLink.walkout(function () { XG26.returnToBook(); }); return; } XG26.returnToBook(); return; }
        var tc = el('section', { class: 'card', 'data-ui': 'exit-confirm' });
        tc.append(el('p', { class: 'kicker', text: title }), el('h2', { text: 'Leave this game?' }),
          el('p', { class: 'note', 'data-ui': 'exit-cost', text: 'Leaving now puts 0 ★ in the table’s pot. You still count in the split, so everyone’s share goes down, yours too. Leaving does not send you to Santa After Hours, but 0 ★ may make you the lowest score.' }));
        tc.append(el('div', { class: 'actions' }, [
          el('button', { type: 'button', class: 'btn', 'data-action': 'stay', 'data-autofocus': true, text: 'Stay and keep playing', on: { click: menuCard } }),
          el('button', { type: 'button', class: 'btn secondary', 'data-action': 'leave', text: 'Leave anyway', on: { click: function () { ended = true; tableLink.walkout(function () { XG26.returnToBook(); }); } } })
        ]));
        show(tc);
        return;
      }
      var midRun = phase === 'paused' && !ended;
      if (!midRun) { XG26.returnToBook(); return; }
      var card = el('section', { class: 'card', 'data-ui': 'exit-confirm' });
      card.append(el('p', { class: 'kicker', text: title }), el('h2', { text: 'Leave this run?' }));
      var cost = context.nightmare
        ? 'This run will not count, and the nightmare will still be waiting when you come back.'
        : context.quitPenalty
          ? 'Leaving before the end counts as quitting. Quitting sends you to Santa After Hours.'
          : 'This run will not count. Your best score so far is kept.';
      card.append(el('p', { class: context.quitPenalty || context.nightmare ? 'note' : '', 'data-ui': 'exit-cost', text: cost }));
      card.append(el('div', { class: 'actions' }, [
        el('button', { type: 'button', class: 'btn', 'data-action': 'stay', 'data-autofocus': true, text: 'Stay and keep playing', on: { click: menuCard } }),
        el('button', { type: 'button', class: 'btn secondary', 'data-action': 'leave', text: 'Leave anyway', on: { click: function () { XG26.returnToBook(); } } })
      ]));
      show(card);
    }

    function openMenu() {
      if (menuOpen) return;
      menuOpen = true;
      lastFocus = document.activeElement;
      menuBtn.setAttribute('aria-expanded', 'true');
      if (phase === 'playing' && !T) {
        phase = 'paused';
        if (typeof opts.onPause === 'function') opts.onPause();
        fire('pause');
      }
      menuCard();
    }
    function closeMenu() {
      if (!menuOpen) return;
      menuOpen = false;
      menuBtn.setAttribute('aria-expanded', 'false');
      if (T && tableCard) { tableCard(); }
      else if (T && phase === 'playing') hide();
      else if (phase === 'paused') {
        hide();
        phase = 'playing';
        if (typeof opts.onResume === 'function') opts.onResume();
        fire('resume');
      } else if (phase === 'intro') introCard();
      else if (phase === 'ended' && lastResults) results(lastResults[0], lastResults[1]);
      else hide();
      if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (_) {}
    }

    // ---- results ----
    var lastResults = null;
    function results(record, result) {
      if (opts.results === false) { phase = 'ended'; return; }   // the game shows its own ending (Credits)
      lastResults = [record, result];
      phase = 'ended';
      menuOpen = false;
      var card = el('section', { class: 'card', 'data-ui': 'results' });
      card.append(el('p', { class: 'kicker', text: (record.practice ? 'Practice results · ' : 'Results · ') + title }), el('h2', { text: result.title || 'Run complete' }));
      if (record.practice) card.append(el('p', { class: 'small', 'data-ui': 'practice-note', text: 'Practice run: not saved to your best score or the lists.' }));
      if (result.summary) card.append(el('p', { 'data-ui': 'summary', text: result.summary }));
      card.append(el('div', { class: 'stats' }, [
        // In the nightmare the nice figure is what Santa let you keep; only the toll changes your total.
        el('div', { class: 'stat nice', 'data-ui': 'result-nice' }, [el('span', { text: context.nightmare ? 'Kept' : 'Nice' }), el('b', { text: String(record.nice) })]),
        el('div', { class: 'stat naughty', 'data-ui': 'result-naughty' }, [el('span', { text: 'Naughty' }), el('b', { text: String(record.naughty) })])
      ]));
      if (record.native != null) card.append(el('p', { class: 'small', 'data-ui': 'conversion', text: record.native + ' game points → ★ ' + record.nice + ' nice on the lists' }));
      if (context.nightmare) card.append(el('p', { class: 'small', 'data-ui': 'toll', text: clamp(record.details.cut, 0, 1e9) ? 'Toll: Santa takes ' + clamp(record.details.cut, 0, 1e9) + ' off your nice total. The naughty points are added to your total.' : 'No toll: your nice total is untouched.' }));
      if (record.personalBest) card.append(el('p', {}, [el('span', { class: 'pb', 'data-ui': 'personal-best', text: 'New personal best' })]));
      if (record.doOver) card.append(el('p', { class: 'small', 'data-ui': 'do-over', text: 'Do-Over Voucher: this run did not beat your best, so it does not count. No points, no penalty.' }));
      (record.perks || []).forEach(function (id) {
        if (id === 'nightmare-skip') return;
        card.append(el('p', { class: 'small', 'data-ui': 'perk-used', text: 'Perk used: ' + (PERKS[id] ? PERKS[id].effect : id) + '.' }));
      });
      if (Array.isArray(result.lines) && result.lines.length) {
        card.append(el('table', { class: 'lines', 'data-ui': 'breakdown' }, [el('tbody', {}, result.lines.map(function (line) {
          return el('tr', {}, [el('td', { text: String(line[0]) }), el('td', { text: String(line[1]) })]);
        }))]));
      }
      var scratch = null;
      if (record.ticket) {
        card.append(el('p', { class: 'ticket', 'data-ui': 'ticket-earned' }, [el('b', { text: '🎟 Scratch ticket earned: ' }), document.createTextNode(BRACKET_WORDS[record.ticket.bracket] + '. It is waiting in the Scratch-Off Kiosk.')]));
        scratch = el('button', { type: 'button', class: 'btn secondary xg-glow', 'data-glow': 'kiosk', 'data-action': 'scratch-ticket', text: 'Scratch it now',
          on: { click: function () { location.href = new URL('../scratch-off/', location.href).href; } } });
      }
      var cont = el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'continue', 'data-autofocus': true,
        text: context.standalone ? 'Open the storybook' : fresh && /[?&]table=/.test(launch.returnUrl || '') ? 'Back to the table' : 'Continue the story', on: { click: function () { XG26.returnToBook(); } } });
      var again = opts.replay === false ? null : el('button', { type: 'button', class: 'btn secondary xg-glow', 'data-glow': 'replay', 'data-action': 'play-again', text: 'Play again',
        on: { click: function () {
          XG26.newRun();
          if (typeof opts.onRestart === 'function') {
            opts.onRestart();
            if (opts.intro === false) { hide(); phase = 'playing'; } else introCard();
          }
          else location.reload();
        } } });
      // result.review = 'label': let the player look at the playfield again, then come back to this card.
      var look = null;
      if (typeof result.review === 'string' && result.review) {
        look = el('button', { type: 'button', class: 'btn secondary', 'data-action': 'review-board', text: result.review,
          on: { click: function () {
            hide();
            var back = el('button', { type: 'button', class: 'btn review-pill', 'data-action': 'back-to-results', 'data-autofocus': true, text: 'Back to results',
              on: { click: function () { results(record, result); } } });
            layer.replaceChildren(back);
            setTimeout(function () { back.focus({ preventScroll: true }); }, 0);
          } } });
      }
      card.append(el('div', { class: 'actions' }, [cont, look, again, scratch]));
      show(card);
    }

    // ---- free skip for an unsupported phone ----
    function skipCard(info) {
      info = info || {};
      phase = 'ended';
      menuOpen = false;
      var device = {};
      XG26.deviceInfo().then(function (d) { device = d || {}; });
      var card = el('section', { class: 'card', 'data-ui': 'skip-card' });
      card.append(el('p', { class: 'kicker', text: 'Hardware check · ' + title }),
        el('h2', { text: info.title || 'Your phone is on the naughty list' }),
        el('p', { 'data-ui': 'skip-reason', text: info.text || ('This game needs ' + (info.need || 'a newer browser') + ', and this phone politely declined. It is not you. It is mostly your phone.') }),
        el('p', { class: 'small', text: 'Take the free skip: the chapter counts as done, with no points, no penalty, and no visit from Santa. The family will hear about the phone, though.' }));
      var go = el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'free-skip', 'data-autofocus': true, text: 'Take the free skip',
        on: { click: function () { XG26.skip(info.reason || 'unsupported', device); XG26.returnToBook(); } } });
      card.append(el('div', { class: 'actions' }, [go]));
      show(card);
    }

    // ---- score chip ----
    function score(v) {
      if (!v) return;
      if (!scoreShown) { scoreShown = true; scoreEl.hidden = false; spacer.hidden = true; }
      if (v.nice != null) niceChip.textContent = String(Math.round(v.nice));
      if (v.naughty != null) naughtyChip.textContent = String(Math.round(v.naughty));
      niceChip.setAttribute('aria-label', niceChip.textContent + ' nice');
      naughtyChip.setAttribute('aria-label', naughtyChip.textContent + ' naughty');
    }

    // ---- keys and focus ----
    shadow.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menuOpen) { e.preventDefault(); e.stopPropagation(); closeMenu(); }
      if (e.key === 'Tab') {
        var card = layer.querySelector('.card');
        if (!card) return;
        var items = Array.prototype.filter.call(card.querySelectorAll('button, input'), function (n) { return !n.disabled && n.offsetParent !== null; });
        if (!items.length) return;
        var first = items[0], last = items[items.length - 1];
        var active = shadow.activeElement;
        if (e.shiftKey && active === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && active === last) { e.preventDefault(); first.focus(); }
      }
    });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menuOpen && (phase === 'playing' || phase === 'ended' || opts.intro === false)) { e.preventDefault(); openMenu(); }
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden && phase === 'playing' && !T) openMenu(); });


    // ---- table cards (plain and honest: no ragebait at the table) ----
    var tableCard = null, pausedByHost = false, countdownAt = 0, countdownTimer = 0, accused = null;
    var MODE_NAMES = { rivalry: 'Sibling Rivalry', effort: 'Family Effort', sweep: 'Clean Sweep', sabotage: 'White Elephant Rules' };

    // ---- tricks: the 🎁 button, the send panel and the incoming warning ----
    var trickBtn = null, trickPanel = null, trickBanner = null, bannerTimer = 0, trickTarget = null;
    function renderTricks() {
      if (!T || !T.tricks) return;
      var k = tableLink.tricks;
      if (!k.can || (phase !== 'playing' && phase !== 'paused')) { if (trickBtn) trickBtn.hidden = true; closeTrickPanel(); return; }
      if (!trickBtn) {
        trickBtn = el('button', { type: 'button', class: 'tricks', 'data-action': 'tricks', 'aria-haspopup': 'dialog',
          on: { click: function () { trickPanel ? closeTrickPanel() : openTrickPanel(); } } });
        shadow.append(trickBtn);
      }
      trickBtn.hidden = false;
      var pips = '';
      for (var i = 0; i < 2; i++) pips += i < k.charges ? '●' : '○';
      trickBtn.textContent = '🎁 ' + pips + ' ' + k.charges + (k.charges === 1 ? ' trick' : ' tricks');
      trickBtn.setAttribute('aria-label', (k.grinch ? 'Grinch tricks: ' : 'Tricks: ') + k.charges + '. Send a trick.');
      trickBtn.disabled = k.charges < 1 || phase !== 'playing';
      if (trickPanel) openTrickPanel();
    }
    function openTrickPanel() {
      var k = tableLink.tricks, st = tableLink.standings;
      var others = (T.players || []).filter(function (p) { return p.seat !== T.seat && !(st[p.seat] && st[p.seat].done); });
      if (!others.length || k.charges < 1) { closeTrickPanel(); return; }
      if (trickTarget == null || !others.some(function (p) { return p.seat === trickTarget; })) {
        // Default to a random other player (never the host or the leader by default).
        trickTarget = others[Math.floor(Math.random() * others.length)].seat;
      }
      var panel = el('section', { class: 'trick-panel', 'data-ui': 'trick-panel', role: 'dialog', 'aria-label': 'Send a trick' });
      panel.append(el('h3', { text: k.grinch ? 'Send a Grinch trick (nobody sees it was you)' : 'Send a trick' }), el('p', { text: '1. Who gets it?' }));
      panel.append(el('div', { class: 'pick', 'data-ui': 'trick-targets' }, others.map(function (p) {
        var on = p.seat === trickTarget;
        return el('button', { type: 'button', 'data-action': 'trick-target', 'data-seat': String(p.seat), 'aria-pressed': on ? 'true' : 'false',
          text: (on ? '✓ ' : '') + SEAT_SYMBOLS[p.seat] + ' ' + p.name + ' ★' + ((st[p.seat] || {}).nice || 0),
          on: { click: function () { trickTarget = p.seat; openTrickPanel(); } } });
      })));
      panel.append(el('p', { text: '2. Which trick? It sends right away.' }));
      panel.append(el('div', { class: 'pick', 'data-ui': 'trick-list' }, T.tricks.map(function (x) {
        return el('button', { type: 'button', 'data-action': 'send-trick', 'data-trick': x.id }, [el('b', { text: x.name }), el('small', { text: x.line })]);
      })));
      panel.querySelectorAll('[data-action="send-trick"]').forEach(function (b) {
        b.addEventListener('click', function () { tableLink.trick(trickTarget, b.getAttribute('data-trick')); closeTrickPanel(); });
      });
      panel.append(el('p', { class: 'small', text: 'A player who was just tricked is guarded for a few seconds.' + (k.grinch ? ' A Grinch trick at a guarded player is refused, and you keep it.' : ' A trick sent at them bounces back on you.') }));
      if (trickPanel) trickPanel.replaceWith(panel); else shadow.append(panel);
      trickPanel = panel;
    }
    function closeTrickPanel() { if (trickPanel) { trickPanel.remove(); trickPanel = null; } trickTarget = null; }
    function trickNote(text, ms) {
      if (!T) return;
      if (!trickBanner) { trickBanner = el('div', { class: 'trick-banner', 'data-ui': 'trick-banner', role: 'alert' }); shadow.append(trickBanner); }
      trickBanner.hidden = false;
      trickBanner.textContent = text;
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(function () { trickBanner.hidden = true; }, ms || 2600);
    }
    function incomingTrick(m, lands) {
      var who = m.bounced ? 'Your trick bounced back:' : m.from == null ? 'Someone sent you' : SEAT_SYMBOLS[m.from] + ' ' + tableSeatName(m.from) + ' sent you';
      trickNote('🎁 ' + who + ' ' + m.trick.name + '!', Math.max(2600, lands - Date.now() + 1800));
      try { navigator.vibrate && navigator.vibrate([40, 30, 40]); } catch (_) {}
    }
    function chargesChanged(k, m) {
      if (m && m.sent) trickNote(m.sent.bounced ? '↩ ' + tableSeatName(m.sent.target) + ' was guarded. ' + m.sent.trick.name + ' bounced back on you!' : '🎁 ' + m.sent.trick.name + ' sent to ' + SEAT_SYMBOLS[m.sent.target] + ' ' + tableSeatName(m.sent.target) + '.');
      else if (m && m.earned) trickNote('🎁 Trick earned. You have ' + k.charges + '.', 1800);
      if (tableCard === tableWait && !menuOpen) tableWait();
      renderTricks();
    }
    function seatLine(seat) { return SEAT_SYMBOLS[seat] + ' ' + tableSeatName(seat) + (seat === (T && T.seat) ? ' (you)' : ''); }
    function difficultyLabel() {
      var d = (opts.difficulties || []).filter(function (x) { return x.id === T.difficulty; })[0];
      return d ? d.label : T.difficulty;
    }
    function renderStandings() {
      if (!strip) return;
      var st = tableLink.standings;
      strip.replaceChildren.apply(strip, (T.players || []).map(function (p) {
        var v = st[p.seat];
        return el('span', { class: 'who' + (p.seat === T.seat ? ' me' : ''), text: SEAT_SYMBOLS[p.seat] + ' ' + p.name + ' ★' + (v ? v.nice : 0) + (v && v.done ? ' ✓' : '') });
      }));
    }
    function tableWait() {
      tableCard = tableWait;
      phase = 'intro';
      var state = tableLink.state, r = state && state.round;
      var card = el('section', { class: 'card', 'data-ui': 'table-wait' });
      card.append(el('p', { class: 'kicker', text: 'Table game · ' + T.code }), el('h2', { text: title }),
        el('p', { 'data-ui': 'table-mode', text: (MODE_NAMES[T.mode] || T.mode) + ' · ' + difficultyLabel() }));
      if (opts.tableNote) card.append(el('p', { class: 'small', text: typeof opts.tableNote === 'function' ? opts.tableNote(T) : opts.tableNote }));
      if (T.mode === 'sabotage' && T.tricks) card.append(el('p', { class: 'small', 'data-ui': 'trick-rules', text: 'Earn a trick: ' + T.earn + ' Send it with the 🎁 button at the top right. Each one that lands adds 25 ◆ to your naughty.' }));
      if (tableLink.tricks.grinch) card.append(el('p', { class: 'note', 'data-ui': 'grinch-role', text: 'Shh. You are the Secret Grinch. You start with ' + tableLink.tricks.charges + ' tricks to send at the team with the 🎁 button. Nobody sees who sent them. Afterwards the table guesses who it was: get away with it for 250 ◆, or 150 ◆ if they catch you.' }));
      else if (T.grinchOn) card.append(el('p', { class: 'small', 'data-ui': 'grinch-line', text: 'Secret Grinch is on. Someone else at the table is the Grinch. Watch who gets tricked.' }));
      card.append(el('ul', { class: 'seats' }, (T.players || []).map(function (p) {
        var loaded = r && r.loaded && r.loaded.indexOf(p.seat) >= 0;
        return el('li', { text: seatLine(p.seat) + (loaded ? ' · ready' : ' · opening the game…') });
      })));
      var status = el('p', { 'data-ui': 'table-status', role: 'status' });
      card.append(status);
      if (!tableLink.here) {
        card.append(el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'table-ready', 'data-autofocus': true,
          text: 'I’m ready to play', on: { click: function () {
            // A tap is the only way phones allow sound, so the game primes its audio here.
            if (typeof opts.onPrime === 'function') { try { opts.onPrime(); } catch (e) { console.error(e); } }
            tableLink.loaded();
            tableWait();
          } } })]));
      }
      function tickCount() {
        if (!status.isConnected) { clearInterval(countdownTimer); return; }
        if (countdownAt) {
          var left = Math.ceil((countdownAt - Date.now()) / 1000);
          status.textContent = left > 0 ? 'Starting in ' + left + '…' : 'Go!';
        } else status.textContent = tableLink.here ? 'Waiting for the others. It starts for everyone at the same moment.' : 'Tap I’m ready. The game starts for everyone at the same moment.';
      }
      tickCount();
      clearInterval(countdownTimer);
      countdownTimer = setInterval(tickCount, 250);
      card.append(el('div', { class: 'actions' }, [
        opts.howTo ? el('button', { type: 'button', class: 'btn secondary', 'data-action': 'how-to', text: 'How to play', on: { click: function () { howToCard(false, tableWait); } } }) : null,
        el('button', { type: 'button', class: 'btn quiet', 'data-action': 'exit', text: 'Back to the table', on: { click: exitAsk } })
      ]));
      card.append(el('p', { class: 'small', text: 'Table games use no perks, so everyone plays by the same rules.' }));
      show(card);
    }
    function tablePause(by) {
      pausedByHost = true;
      if (phase !== 'playing') { if (tableCard === tableWait && phase === 'intro') tableWait(); return; }
      phase = 'paused';
      renderTricks();
      if (typeof opts.onPause === 'function') opts.onPause();
      fire('pause');
      tableCard = pausedCard;
      pausedCard(by);
    }
    function pausedCard(by) {
      var card = el('section', { class: 'card', 'data-ui': 'table-paused' });
      card.append(el('p', { class: 'kicker', text: 'Table ' + T.code }), el('h2', { text: 'Paused by the host' }),
        el('p', { text: 'The game is paused on every phone. The clock is stopped.' }));
      if (tableLink.isHost()) card.append(el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'host-resume', 'data-autofocus': true,
        text: 'Resume for everyone', on: { click: function () { tableLink.resume(); } } })]));
      else card.append(el('p', { class: 'small', text: 'Only the host can resume it.' }));
      show(card);
    }
    function tableResume() {
      pausedByHost = false;
      if (phase !== 'paused') return;
      tableCard = null;
      menuOpen = false;
      hide();
      phase = 'playing';
      renderTricks();
      if (typeof opts.onResume === 'function') opts.onResume();
      fire('resume');
    }
    function waitingCard() {
      tableCard = waitingCard;
      phase = 'ended';
      var state = tableLink.state, r = state && state.round, done = r ? r.done || [] : [];
      var card = el('section', { class: 'card', 'data-ui': 'table-waiting' });
      card.append(el('p', { class: 'kicker', text: 'Table ' + T.code + ' · ' + title }), el('h2', { text: 'Waiting for the others' }),
        el('p', { text: 'Your score is in. The split shows when everyone has finished (or in two minutes at most).' }),
        el('ul', { class: 'seats' }, (T.players || []).map(function (p) {
          return el('li', { text: seatLine(p.seat) + (done.indexOf(p.seat) >= 0 || p.seat === T.seat ? ' · finished ✓' : ' · still playing') });
        })));
      var a = state && state.phase === 'accuse' && r && r.accuse;
      if (a) {
        card.querySelector('h2').textContent = 'Who was the Grinch?';
        card.querySelector('p:not(.kicker)').textContent = 'Everyone is done. Name the player you think was the Grinch. Catch them and the pot gets 100 ★ for each other player. A tie lets the Grinch get away.';
        var left = el('p', { 'data-ui': 'accuse-left', role: 'status' });
        var pick = el('div', { class: 'actions', 'data-ui': 'accuse' });
        a.seats.forEach(function (p) {
          if (p === T.seat) return;
          pick.append(el('button', { type: 'button', class: 'btn secondary', 'data-action': 'accuse', 'data-seat': String(p), 'aria-pressed': accused === p ? 'true' : 'false',
            text: (accused === p ? '✓ ' : '') + seatLine(p), disabled: a.seats.indexOf(T.seat) < 0 ? true : null,
            on: { click: function () { accused = p; tableLink.accuse(p); waitingCard(); } } }));
        });
        card.append(pick, left, el('p', { class: 'small', text: 'Voted: ' + (a.voted.map(function (x) { return SEAT_SYMBOLS[x]; }).join(' ') || 'nobody yet') + (accused != null ? '. You can change your vote until time is up.' : '.') }));
        var tick = function () { left.textContent = Math.max(0, Math.ceil((a.deadline - tableLink.now()) / 1000)) + ' s left to vote.'; };
        tick();
        var timer = setInterval(function () { if (!left.isConnected) clearInterval(timer); else tick(); }, 500);
      }
      show(card);
    }
    function ordinal(n) { return n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); }
    function tableResults(last, mine, record, result) {
      tableCard = function () { tableResults(last, mine, record, result); };
      phase = 'ended';
      menuOpen = false;
      var card = el('section', { class: 'card', 'data-ui': 'table-results' });
      card.append(el('p', { class: 'kicker', text: 'Table results · ' + title }), el('h2', { text: (result && result.title) || 'Game over' }),
        el('p', { class: 'small', text: (MODE_NAMES[last.mode] || last.mode) + ' · ' + difficultyLabel() }));
      if (result && result.summary) card.append(el('p', { 'data-ui': 'summary', text: result.summary }));
      var rows = last.rows.slice().sort(function (a, b) { return a.place - b.place || a.seat - b.seat; });
      card.append(el('table', { class: 'lines', 'data-ui': 'table-standings' }, [
        el('thead', {}, [el('tr', {}, ['Place', 'Player', 'Own ★', '◆'].map(function (h) { return el('th', { text: h }); }))]),
        el('tbody', {}, rows.map(function (x) {
          return el('tr', { class: x.seat === T.seat ? 'me' : '' }, [
            el('td', { text: (last.mode === 'rivalry' && x.place === 1 ? '👑 ' : '') + ordinal(x.place) }),
            el('td', { text: SEAT_SYMBOLS[x.seat] + ' ' + x.name + (x.walkout ? ' (left)' : '') }),
            el('td', { text: String(x.nice) }), el('td', { text: String(x.naughty) })]);
        }))]));
      var n = last.rows.length;
      if (last.grinch) card.append(el('p', { class: 'note', 'data-ui': 'grinch-reveal', text: (last.grinch.seat === T.seat ? 'You were the Grinch' : 'The Grinch was ' + SEAT_SYMBOLS[last.grinch.seat] + ' ' + last.grinch.name) + '. ' +
        (last.grinch.caught ? 'Caught! The pot gets ' + last.grinchBonus + ' ★ and the Grinch gets 150 ◆.' : 'They got away with it and get 250 ◆.') }));
      var tr = rows.filter(function (x) { return x.tricks && (x.tricks.sent || x.tricks.got); });
      if (tr.length) card.append(el('p', { class: 'small', 'data-ui': 'trick-line', text: 'Tricks: ' + tr.map(function (x) {
        return SEAT_SYMBOLS[x.seat] + ' ' + x.name + ' landed ' + x.tricks.landed + (x.tricks.bounced ? ', bounced ' + x.tricks.bounced : '') + ', got ' + x.tricks.got + (x.trickNaughty ? ' (+' + x.trickNaughty + ' ◆)' : '');
      }).join('; ') + '.' }));
      var badged = rows.filter(function (x) { return x.badge === 'pickle'; });
      if (badged.length) card.append(el('p', { class: 'note', 'data-ui': 'badge-line', text: '🥒 Pickle Rights: ' + badged.map(function (x) { return x.seat === T.seat ? 'you' : SEAT_SYMBOLS[x.seat] + ' ' + x.name; }).join(' and ') + ' found the good pickle. Tradition says that’s an extra gift.' }));
      card.append(el('p', { 'data-ui': 'table-pot', text: 'Table pot: ' + last.pot + ' ★' + (last.bonus || last.grinchBonus ? ' (with ' + [last.bonus ? 'the ' + last.tier.name + ' bonus of ' + last.bonus : '', last.grinchBonus ? last.grinchBonus + ' ★ for catching the Grinch' : ''].filter(Boolean).join(' and ') + ')' : '') +
        ' ÷ ' + n + ' = ' + last.share + ' ★ each' + (last.leftover ? ', +' + last.leftover + ' ★ to the host' : '') + '.' }));
      if (mine) {
        card.append(el('div', { class: 'stats' }, [
          el('div', { class: 'stat nice', 'data-ui': 'result-nice' }, [el('span', { text: 'Your share' }), el('b', { text: String(mine.share) })]),
          el('div', { class: 'stat naughty', 'data-ui': 'result-naughty' }, [el('span', { text: 'Your naughty' }), el('b', { text: String(mine.naughty) })])
        ]));
        card.append(el('p', { class: 'small', text: 'You scored ' + mine.nice + ' ★ yourself. Naughty points are never split.' }));
      } else card.append(el('p', { class: 'note', text: 'You were left out of this game’s split.' }));
      if (last.mode === 'effort' || last.mode === 'sweep') card.append(el('p', { class: 'small', text: last.tier ? 'Team result: ' + last.tier.name + '.' : 'Team result: no tray this time.' }));
      if (last.mode === 'rivalry') card.append(el('p', { class: 'small', text: '👑 The crown goes to ' + rows.filter(function (x) { return x.place === 1; }).map(function (x) { return x.name; }).join(' and ') + '. Winning earns the crown, not extra points.' }));
      if (record && record.personalBest) card.append(el('p', {}, [el('span', { class: 'pb', 'data-ui': 'personal-best', text: 'New personal best' })]));
      if (record && record.ticket) card.append(el('p', { class: 'ticket', 'data-ui': 'ticket-earned' }, [el('b', { text: '🎟 Scratch ticket earned: ' }), document.createTextNode(BRACKET_WORDS[record.ticket.bracket] + ', judged on your own score. It is waiting in the Scratch-Off Kiosk.')]));
      var santa = mine && mine.lowest;
      var back = location.href;
      if (santa) {
        card.append(el('p', { class: 'note', 'data-ui': 'santa-line', text: 'Lowest score this game: you. The table has Santa After Hours on, so that is next. Survive 45 seconds to keep your points.' }));
        card.append(el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'go-santa', 'data-autofocus': true,
          text: 'Go to Santa After Hours', on: { click: function () { back = launch.returnUrl + (launch.returnUrl.indexOf('?') >= 0 ? '&' : '?') + 'santa=go'; location.href = back; } } })]));
      } else {
        var lows = last.rows.filter(function (x) { return x.lowest; }).map(function (x) { return x.name; });
        if (lows.length) card.append(el('p', { class: 'small', text: 'Lowest score this game: ' + lows.join(' and ') + '. Santa After Hours is next for them.' }));
        card.append(el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-action': 'back-to-table', 'data-autofocus': true,
          text: 'Back to the table', on: { click: function () { XG26.returnToBook(); } } })]));
      }
      show(card);
    }
    function noticeCard(kind, heading, text, toTable) {
      tableCard = function () { noticeCard(kind, heading, text, toTable); };
      phase = 'ended';
      var card = el('section', { class: 'card', 'data-ui': 'table-' + kind });
      card.append(el('p', { class: 'kicker', text: 'Table ' + T.code }), el('h2', { text: heading }), el('p', { text: text }),
        el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'btn xg-glow', 'data-glow': 'next', 'data-autofocus': true, 'data-action': toTable ? 'back-to-table' : 'exit',
          text: toTable ? 'Back to the table' : 'Back to the storybook',
          on: { click: function () { if (toTable) XG26.returnToBook(); else location.href = new URL('../../', location.href).href; } } })]));
      show(card);
    }
    var tableApi = {
      state: function (st) {
        if (st && st.phase === 'accuse' && tableCard !== waitingCard && phase !== 'playing') waitingCard();
        else if (tableCard === tableWait && !menuOpen) tableWait(); else if (tableCard === waitingCard && !menuOpen) waitingCard();
      },
      countdown: function (at) { countdownAt = at; },
      begin: function () { if (phase === 'intro' || tableCard === tableWait) { tableCard = null; begin(); renderTricks(); } },
      charges: chargesChanged,
      incoming: incomingTrick,
      standings: renderStandings,
      pause: tablePause,
      resume: tableResume,
      waiting: function () { if (phase === 'paused') { pausedByHost = false; } waitingCard(); renderTricks(); if (trickBanner) trickBanner.hidden = true; },
      results: function (last, mine, record, result) { renderStandings(); tableResults(last, mine, record, result); renderTricks(); },
      kicked: function (reason) { noticeCard('kicked', 'Removed from the table', reason || 'The host removed you from this game.', false); },
      gone: function (reason) { if (phase === 'playing') return; noticeCard('gone', 'The table is unavailable', reason || 'The table closed.', false); },
      over: function () { noticeCard('over', 'This game has finished', 'The table has moved on without this round. Head back to see what is next.', true); },
      refused: function (text) { noticeCard('refused', 'Score not counted', text, true); }
    };

    function mount() {
      document.head.append(lightCss);
      root.dataset.xg26Framed = '';
      root.style.setProperty('--xg-frame-h', 'calc(46px + env(safe-area-inset-top))');
      document.body.append(host);
      if (T) { root.style.setProperty('--xg-frame-h', 'calc(72px + env(safe-area-inset-top))'); renderStandings(); tableWait(); }
      else if (opts.intro === false) { phase = 'playing'; started = true; }
      else introCard();
    }
    if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);

    var api = {
      openMenu: openMenu,
      closeMenu: closeMenu,
      showIntro: function () { menuOpen = false; introCard(); },
      showHowTo: function () { howToCard(false, phase === 'intro' ? introCard : hide); },
      unsupported: function (info) { skipCard(info); },
      set: function (patch) { assign(opts, patch); if (phase === 'intro' && !menuOpen && host.isConnected) introCard(); },
      get phase() { return phase; }
    };
    return { api: api, openMenu: openMenu, closeMenu: closeMenu, results: results, score: score, table: T ? tableApi : null };
  }
})();
