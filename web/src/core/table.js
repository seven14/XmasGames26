// The table: the "Play together" screen once a phone has a seat.
//
// Everything on this screen is plain and honest (no ragebait in lobby
// menus, voting or results). The Room in the Worker is the referee; this
// module only draws its state and sends the player's choices. When a round
// starts, every seated phone opens the game page with the round in
// xg26.launch (see launchRound), and the game's frame brings it back here.
//
// Rules shared with the Worker: table-rules.js.

import { GAMES } from './games.js';
import { MODES, SEATS, TIERS, MAX_SEATS, MAX_CHARGES, TRICK_GUARD_MS, GRINCH_CHARGES, ACCUSE_MS, seatLabel, packCookie, packOrnament, VOTE_MS, GRINCH_MIN_PLAYERS, TRICK_NAUGHTY, TRICK_NAUGHTY_CAP, GRINCH_CATCH_BONUS, GRINCH_CAUGHT, GRINCH_ESCAPE, BADGES, isTeam, CAM_FEE, CAM_GAP_MS, CAM_FEE_CAP, CAM_DISTRACT_S } from './table-rules.js';
import { KEYS, read, write, progress, saveProgress, displayName, deviceId } from './store.js';
import { loadCookie } from '../art/cookie.js';
import { PRESENT_STYLES } from '../art/kit.js';
import { loadOrnament } from '../art/ornament.js';

const el = (tag, attrs = {}, kids = []) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'text') node.textContent = v;
    else if (k === 'on') for (const [e, fn] of Object.entries(v)) node.addEventListener(e, fn);
    else if (k === 'class') node.className = v;
    else node.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of [].concat(kids)) if (kid != null) node.append(kid);
  return node;
};
const seatSymbol = n => SEATS[n]?.symbol || '?';
const ordinal = n => n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10] || 'th');
const modeName = id => MODES[id]?.name || id;
const diffName = (gameId, id) => GAMES[gameId]?.table?.difficulties.find(d => d.id === id)?.label || id;

// Mount the table in `box`, driven by an open net.Room.
//   ui: { toast(text), audio, onLeave() }
// Whether this phone can run WebGPU games (asked once).
let gpuCheck = null;
function hasWebGPU() {
  gpuCheck ??= (async () => { try { return !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (_) { return false; } })();
  return gpuCheck;
}

export function mountTable(room, box, ui) {
  let state = null, seat = null, offset = 0, ballot = null, ticking = 0;

  room.on('welcome', ({ seat: s, state: st }) => {
    seat = s;
    sendCookie();
    take(st);
    afterTrip();
  });
  room.on('state', st => take(st));
  room.on('results', () => ui.audio?.cue?.('jingle'));
  room.on('kicked', ({ reason }) => { ui.toast(reason); state = null; render(); });
  // Santa Cam: the hallway of whoever is in Santa After Hours, live.
  const cam = { seen: {}, canvas: null, target: null, lastAct: 0, note: '', noteUntil: 0, raf: 0 };
  room.on('cam', ({ from, d }) => { cam.seen[from] = { d, at: Date.now() }; drawCamSoon(); });
  room.on('cam-note', ({ kind, from, target }) => {
    const who = s => (seatSymbol(s) + ' ' + (state?.seats.find(x => x.seat === s)?.name || 'Someone'));
    cam.note = (from === seat ? 'You' : who(from)) + (kind === 'bell' ? ' rang a bell in ' : ' distracted Santa for ') + (target === seat ? 'your' : who(target) + '’s') + (kind === 'bell' ? ' hallway.' : ' ' + CAM_DISTRACT_S + ' seconds.');
    cam.noteUntil = Date.now() + 3500;
    drawCamSoon();
  });
  room.on('message', ({ data }) => {
    if (data?.kind === 'bell') { ui.audio?.unlock?.(); ui.audio?.cue?.('jingle'); navigator.vibrate?.([60, 40, 60]); }
  });

  // What this phone spent on Santa Cam goes on its own naughty total once.
  function applyCamFees(st) {
    const sa = st?.santa;
    if (!sa?.round || seat == null) return;
    const fee = sa.fees?.[seat] || 0, key = st.code + ':' + sa.round;
    const paid = read('xg26.camFees', {});
    if (fee > (paid[key] || 0)) {
      const p = progress();
      saveProgress({ total: { nice: p.total.nice, naughty: p.total.naughty + fee - (paid[key] || 0) } });
      paid[key] = fee;
      write('xg26.camFees', Object.fromEntries(Object.entries(paid).slice(-40)));
    }
  }
  function drawCamSoon() { if (!cam.raf) cam.raf = requestAnimationFrame(() => { cam.raf = 0; drawCam(); }); }
  // The hallway from above, Santa's end at the top. Presents as in the game
  // (every 7.4 m, left and right), the player's seat shape, Santa, the clock.
  function drawCam() {
    const c = cam.canvas;
    if (!c || !c.isConnected) return;
    const g = c.getContext('2d'), W = c.width, H = c.height;
    const live = cam.seen[cam.target];
    g.fillStyle = '#140a12'; g.fillRect(0, 0, W, H);
    if (!live) { g.fillStyle = '#f3e6d2'; g.font = '600 15px system-ui'; g.textAlign = 'center'; g.fillText('Waiting for the hallway camera…', W / 2, H / 2); return; }
    const d = live.d, half = 3.4, top = d.pz + 12, bottom = d.pz - 3;
    const X = x => W / 2 + x / half * (W * 0.36), Y = z => H - (z - bottom) / (top - bottom) * H;
    g.fillStyle = '#3a1820'; g.fillRect(X(-half), 0, X(half) - X(-half), H);       // carpet
    g.fillStyle = '#6b4a2b'; g.fillRect(X(-half) - 6, 0, 6, H); g.fillRect(X(half), 0, 6, H);   // skirting
    const first = Math.max(0, Math.floor((-2.7 - top) / 7.4)), last = Math.ceil((-2.7 - bottom) / 7.4);
    for (let i = first; i <= last; i++) {
      const x = i % 2 === 0 ? -1.45 : 1.45, z = -2.7 - i * 7.4, st = PRESENT_STYLES[i % PRESENT_STYLES.length];
      const x0 = X(x - 0.92), x1 = X(x + 0.92), y0 = Y(z + 0.56), y1 = Y(z - 0.56);
      g.fillStyle = st.body; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      g.fillStyle = st.ribbon; g.fillRect((x0 + x1) / 2 - 3, y0, 6, y1 - y0); g.fillRect(x0, (y0 + y1) / 2 - 3, x1 - x0, 6);
    }
    // Santa: a red coat with white trim and the word, so he never depends on colour.
    const sx = X(d.sx), sy = Y(d.sz);
    g.fillStyle = '#b3202c'; g.beginPath(); g.arc(sx, sy, 13, 0, Math.PI * 2); g.fill();
    g.lineWidth = 3; g.strokeStyle = '#f6efe3'; g.stroke();
    g.fillStyle = '#f6efe3'; g.font = '800 11px system-ui'; g.textAlign = 'center'; g.fillText(d.ch ? 'SANTA · CHASING' : 'SANTA', sx, sy - 18);
    // The player: their seat shape in cream on a dark ring.
    const px = X(d.px), py = Y(d.pz);
    g.fillStyle = '#0b060a'; g.beginPath(); g.arc(px, py, 14, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f6efe3'; g.font = '800 18px system-ui'; g.textBaseline = 'middle'; g.fillText(seatSymbol(cam.target), px, py + 1); g.textBaseline = 'alphabetic';
    if (d.h) { g.font = '700 11px system-ui'; g.fillText('hidden', px, py + 26); }
    // Dawn clock and the toll so far.
    const left = Math.max(0, Math.ceil(d.dawn - d.t));
    g.fillStyle = '#0b060acc'; g.fillRect(0, 0, W, 26);
    g.fillStyle = '#f6efe3'; g.font = '700 13px system-ui'; g.textAlign = 'left';
    g.fillText('☀ Dawn in ' + left + ' s', 8, 18);
    g.textAlign = 'right'; g.fillText('Caught ' + d.c + ' · keeping ' + d.k + ' of ' + d.st, W - 8, 18);
    if (Date.now() < cam.noteUntil) {
      g.fillStyle = '#0b060ae6'; g.fillRect(0, H - 30, W, 30);
      g.fillStyle = '#ffe2a8'; g.textAlign = 'center'; g.font = '700 12px system-ui'; g.fillText(cam.note, W / 2, H - 11);
      setTimeout(drawCamSoon, 400);
    }
  }
  function camAct(kind, x, z) {
    if (Date.now() - cam.lastAct < CAM_GAP_MS) return;
    cam.lastAct = Date.now();
    room.raw({ type: 'cam-act', kind, target: cam.target, x, z });
    render();
    setTimeout(render, CAM_GAP_MS + 50);
  }
  function camPanel(st) {
    const owed = st.santa.seats.filter(p => !st.santa.done.includes(p));
    if (!owed.length || owed.includes(seat)) return null;
    if (!owed.includes(cam.target)) cam.target = owed[0];
    if (!cam.canvas) {
      cam.canvas = el('canvas', { width: 360, height: 240, class: 'santa-cam', 'data-ui': 'santa-cam', 'aria-label': 'Santa Cam: a map of the hallway from above, with the player and Santa' });
      cam.canvas.style.cssText = 'width:100%;max-width:360px;border-radius:8px;border:1px solid #bd925b88;display:block;margin:6px auto;touch-action:manipulation';
      cam.canvas.addEventListener('click', e => {
        const live = cam.seen[cam.target];
        if (!live) return;
        const b = cam.canvas.getBoundingClientRect(), d = live.d, W = cam.canvas.width, H = cam.canvas.height;
        const x = ((e.clientX - b.left) / b.width * W - W / 2) / (W * 0.36) * 3.4;
        const z = d.pz - 3 + (1 - (e.clientY - b.top) / b.height) * 15;
        camAct('bell', Math.max(-2.3, Math.min(2.3, x)), z);
      });
    }
    const wait = Math.max(0, Math.ceil((cam.lastAct + CAM_GAP_MS - Date.now()) / 1000));
    const spent = st.santa.fees?.[seat] || 0, full = spent + CAM_FEE > CAM_FEE_CAP;
    const picks = owed.length > 1 ? el('div', { class: 'row' }, owed.map(p => el('button', { type: 'button', class: 'button secondary', 'aria-pressed': String(p === cam.target),
      text: seatSymbol(p) + ' ' + (st.seats.find(x => x.seat === p)?.name || 'Someone'), on: { click: () => { cam.target = p; render(); } } }))) : null;
    const distract = el('button', { type: 'button', class: 'button', 'data-action': 'cam-distract', text: wait ? 'Distract Santa · ' + wait + ' s' : 'Distract Santa · ' + CAM_FEE + ' ◆',
      on: { click: () => camAct('distract', 0, 0) } });
    distract.disabled = !!wait || full;
    if (distract.disabled) distract.style.cssText = 'background:#3d3530;color:#f6efe3;border-color:#6b5a4a';   // readable while waiting (AA)
    setTimeout(drawCamSoon, 0);
    return el('div', { class: 'santa-cam-panel', 'data-ui': 'santa-cam-panel' }, [
      el('h3', { text: 'Santa Cam' }),
      picks,
      cam.canvas,
      el('p', { class: 'small', text: full ? 'You’ve spent ' + spent + ' ◆ on Santa Cam this trip, the most there is.' : wait ? 'Next Santa Cam action in ' + wait + ' s.'
        : 'Tap the hallway to ring a bell there: Santa goes to look. Or distract him for ' + CAM_DISTRACT_S + ' seconds. Either costs you ' + CAM_FEE + ' ◆, never them, and never changes their stake.' }),
      el('div', { class: 'actions' }, [distract]),
      spent ? el('p', { class: 'small', text: 'Spent on Santa Cam this trip: ' + spent + ' ◆.' }) : null
    ]);
  }

  function sendCookie() {
    const points = packCookie(loadCookie());
    if (points) room.raw({ type: 'cookie', points });
    const design = packOrnament(loadOrnament());
    if (design) room.raw({ type: 'ornament', design });
    // Santa's Coming needs WebGPU; the vote leaves it out unless every seat has it.
    hasWebGPU().then(webgpu => room.raw({ type: 'caps', webgpu }));
  }

  function take(st) {
    if (!st) return;
    offset = (st.now || Date.now()) - Date.now();
    const before = state;
    state = st;
    applyCamFees(st);
    if (st.phase === 'voting' && before?.phase !== 'voting') ballot = null;
    if (st.last) applyShare(st.last);
    // The round is on: open the game (once per round).
    if (st.phase === 'playing' && st.round && st.round.players.includes(seat) && read('xg26.tableRound') !== st.round.id) {
      write('xg26.tableRound', st.round.id);
      launchRound(st);
      return;
    }
    render();
  }

  const me = () => state?.seats.find(s => s.seat === seat) || null;
  const isHost = () => !!me()?.host;
  const left = deadline => Math.max(0, Math.ceil((deadline - (Date.now() + offset)) / 1000));

  // A round this phone didn't see the end of (it left the game early):
  // add its share to the running totals here, once. The game page does
  // the same when it is still open (bridge.js applyTableShare).
  function applyShare(last) {
    const mine = last.rows.find(r => r.seat === seat && r.who === deviceId().slice(0, 8));
    const done = read('xg26.tableApplied', []);
    if (!mine || !Array.isArray(done) || done.includes(last.round)) return;
    write('xg26.tableApplied', [...done, last.round].slice(-40));
    const p = progress();
    saveProgress({ total: { nice: p.total.nice + mine.share, naughty: p.total.naughty + mine.naughty }, runs: (read(KEYS.progress, {}).runs || 0) + 1 });
  }

  // After Santa After Hours (sent from the game's results card), tell the
  // table, and count the visit so the next one is harder, as the book does.
  function afterTrip() {
    const trip = read('xg26.tableSanta');
    if (!trip || trip.code !== room.code) return;
    const last = read(KEYS.result);
    const done = last && last.launchId === trip.launchId;
    if (!done) return;   // still owed: the results screen offers it again
    if (!trip.counted) {
      const p = progress();
      saveProgress({ nightmares: (p.nightmares || 0) + 1 });
      write('xg26.tableSanta', { ...trip, counted: true });
    }
    room.raw({ type: 'santa-done' });
  }

  // ---------- launching ----------
  function launchRound(st) {
    const r = st.round, g = GAMES[r.game];
    const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    write(KEYS.launch, {
      id, gameId: g.id, chapterId: null, decay: 0, displayName: displayName(),
      nightmare: false, quitPenalty: false, room: room.code,
      table: {
        code: room.code, round: r.id, game: r.game, mode: r.mode, difficulty: r.difficulty, seed: r.seed,
        seat, host: isHost(), santa: !!st.options.santa,
        players: r.players.map(p => ({ seat: p, name: st.seats.find(s => s.seat === p)?.name || 'Someone', host: !!st.seats.find(s => s.seat === p)?.host })),
        cookies: r.cookies || null, ornaments: r.ornaments || null,
        tricks: g.table.tricks || null, earn: g.table.earn || null, grinchOn: !!r.grinchOn
      },
      returnUrl: location.href.split('?')[0] + '?table=' + room.code,
      at: Date.now()
    });
    // The book's own launch handling skips table rounds.
    write('xg26.launchHandled', id);
    ui.audio?.cue?.('page');
    location.href = new URL(g.path, location.href).href;
  }

  // ---------- drawing ----------
  function render() {
    clearInterval(ticking);
    box.replaceChildren();
    if (!state) {
      box.append(el('p', { text: 'Connecting to the table…' }));
      return;
    }
    box.append(seatsView());
    if (['lobby', 'results'].includes(state.phase)) box.append(optionsView());
    const view = { lobby: lobbyView, voting: votingView, ready: readyView, playing: playingView, accuse: accuseView, results: resultsView, santa: resultsView }[state.phase];
    if (view) box.append(view());
    if (state.tally?.rounds) box.append(tallyView());
    // Countdowns tick without a new state.
    if (['voting', 'ready', 'santa', 'accuse'].includes(state.phase)) ticking = setInterval(() => {
      box.querySelectorAll('[data-deadline]').forEach(n => { n.textContent = left(Number(n.dataset.deadline)) + ' s'; });
    }, 500);
  }

  function seatsView() {
    const list = el('ul', { class: 'table-seats', 'aria-label': 'Seats at the table' });
    for (let i = 0; i < 4; i++) {
      const s = state.seats.find(x => x.seat === i);
      const look = SEATS[i];
      const li = el('li', { class: 'table-seat pattern-' + look.pattern + (s ? '' : ' empty') + (s && s.seat === seat ? ' me' : ''), style: '--seat:' + look.colour });
      li.append(el('span', { class: 'seat-shape', 'aria-hidden': 'true', text: look.symbol }));
      const who = el('span', { class: 'seat-name' });
      if (s) {
        who.append(el('b', { text: s.name + badgeText(s.badges) }), el('small', { text: seatLabel(i) + (s.seat === seat ? ' · you' : '') + (s.host ? ' · host' : '') + (s.connected ? '' : ' · away') }));
      } else who.append(el('small', { text: seatLabel(i) + ' · empty' }));
      li.append(who);
      if (s && isHost() && s.seat !== seat && ['lobby', 'results', 'voting', 'ready', 'playing', 'accuse', 'santa'].includes(state.phase)) {
        li.append(el('button', { type: 'button', class: 'button secondary tiny-inline', 'data-action': 'kick', disabled: state.kicksLeft ? null : true,
          text: 'Remove', 'aria-label': 'Remove ' + s.name + ' from the table',
          on: { click: () => kick(s) } }));
      }
      list.append(li);
    }
    const wrap = el('div', {}, [el('h3', { text: 'At the table' }), list]);
    if (isHost()) wrap.append(el('p', { class: 'small', text: state.kicksLeft ? 'You can remove one player per game.' : 'You have used this game’s removal. It comes back at the next vote.' }));
    return wrap;
  }

  // Seat badges for the rest of the night, e.g. ' 🥒' or ' 🥒×2'.
  function badgeText(b) {
    return b ? Object.entries(b).filter(([k, n]) => BADGES[k] && n).map(([k, n]) => ' ' + BADGES[k].symbol + (n > 1 ? '×' + n : '')).join('') : '';
  }

  function kick(s) {
    if (!confirm('Remove ' + s.name + ' from the table? They can sit down again when the next vote starts.')) return;
    room.raw({ type: 'kick', seat: s.seat });
  }

  function optionsView() {
    const wrap = el('div', { class: 'table-options' }, [el('h3', { text: 'Table options' })]);
    const on = !!state.options.santa;
    if (isHost()) {
      const box2 = el('input', { type: 'checkbox', id: 'opt-santa', 'data-action': 'option-santa' });
      box2.checked = on;
      box2.addEventListener('change', () => room.raw({ type: 'options', santa: box2.checked }));
      wrap.append(el('div', { class: 'row' }, [box2, el('label', { for: 'opt-santa', text: 'Santa After Hours for the lowest score' })]));
    } else {
      wrap.append(el('p', { text: 'Santa After Hours for the lowest score: ' + (on ? 'on' : 'off') + '.' }));
    }
    wrap.append(el('p', { class: 'small', text: on
      ? 'After each game, the player with the lowest score of their own goes to Santa After Hours. A tie sends everyone tied. Nothing else at the table sends anyone to Santa.'
      : 'Nobody goes to Santa After Hours from this table.' }));
    return wrap;
  }

  function lobbyView() {
    const wrap = el('div', {}, [el('h3', { text: 'What’s for dinner?' })]);
    const present = state.seats.filter(s => s.connected).length;
    if (isHost()) {
      wrap.append(el('p', { text: present < 2 ? 'A table game needs at least 2 players. Share the code.' : 'Everyone votes on the game, how to play it, and the difficulty.' }),
        el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'button xg-glow', 'data-glow': 'next', 'data-action': 'vote-open', disabled: present < 2 ? true : null,
          text: 'Start the vote', on: { click: () => room.raw({ type: 'vote-open' }) } })]));
    } else wrap.append(el('p', { text: 'Waiting for the host to start the vote.' }));
    return wrap;
  }

  function votingView() {
    const v = state.vote;
    const wrap = el('div', { class: 'table-vote' });
    wrap.append(el('h3', {}, ['Vote · ', el('span', { 'data-deadline': v.deadline, text: left(v.deadline) + ' s' }), ' left']));
    wrap.append(el('p', { class: 'small', text: 'Votes show next to each game as seat shapes. The most votes wins; a tie is settled by a coin toss, and you’ll see that it was.' }));
    const mine = state.vote.ballots[seat];
    if (!ballot) ballot = mine ? { ...mine } : { game: v.games[0], mode: GAMES[v.games[0]].table.modes[0], difficulty: GAMES[v.games[0]].table.difficulty, grinch: true };
    const present = state.seats.filter(s => s.connected).length;
    const noGpu = state.seats.filter(s => s.connected && s.webgpu === false);
    if (noGpu.length && !v.games.includes('santas-coming')) {
      wrap.append(el('p', { class: 'small', text: 'Santa’s Coming is not on the menu. It needs WebGPU, and ' + (noGpu.length > 1 ? 'these phones can’t' : 'this phone can’t') + ' run it: ' + noGpu.map(s => seatSymbol(s.seat) + ' ' + s.name).join(', ') + '.' }));
    }
    for (const id of v.games) {
      const g = GAMES[id], t = g.table;
      const voters = Object.entries(state.vote.ballots).filter(([, b]) => b.game === id).map(([s]) => seatSymbol(Number(s)));
      const card = el('fieldset', { class: 'vote-game' + (ballot.game === id ? ' chosen' : '') });
      const pick = el('input', { type: 'radio', name: 'vote-game', id: 'vg-' + id, value: id, 'data-action': 'vote-game' });
      pick.checked = ballot.game === id;
      pick.addEventListener('change', () => { ballot = { game: id, mode: t.modes[0], difficulty: t.difficulty, grinch: true }; render(); });
      card.append(el('legend', {}, [pick, el('label', { for: 'vg-' + id, text: ' ' + g.title })]),
        el('p', { class: 'small votes', text: voters.length ? 'Votes: ' + voters.join(' ') + ' (' + voters.length + ')' : 'No votes yet' }));
      if (ballot.game === id) {
        const modes = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'How to play' });
        for (const m of t.modes) {
          const r = el('input', { type: 'radio', name: 'vote-mode', id: 'vm-' + m, value: m, 'data-action': 'vote-mode' });
          r.checked = ballot.mode === m;
          r.addEventListener('change', () => { ballot.mode = m; render(); });
          modes.append(el('label', { for: 'vm-' + m }, [r, ' ' + modeName(m)]));
        }
        const diff = el('select', { 'aria-label': 'Difficulty', 'data-action': 'vote-difficulty' }, t.difficulties.map(d => {
          const o = el('option', { value: d.id, text: d.label + (d.id === t.difficulty ? ' (default)' : '') });
          o.selected = d.id === ballot.difficulty;
          return o;
        }));
        diff.addEventListener('change', () => { ballot.difficulty = diff.value; });
        card.append(modes, el('p', { class: 'small', text: t.twist[ballot.mode] }));
        if (ballot.mode === 'sabotage' && t.tricks) card.append(el('p', { class: 'small', text: 'Earn a trick: ' + t.earn + ' Tricks: ' + t.tricks.map(x => x.name).join(', ') + '.' }));
        if (isTeam(ballot.mode) && t.grinch) {
          const g2 = el('input', { type: 'checkbox', id: 'vg-grinch', 'data-action': 'vote-grinch', disabled: present < GRINCH_MIN_PLAYERS ? true : null });
          g2.checked = ballot.grinch !== false && present >= GRINCH_MIN_PLAYERS;
          g2.addEventListener('change', () => { ballot.grinch = g2.checked; });
          card.append(el('div', { class: 'row' }, [g2, el('label', { for: 'vg-grinch', text: 'Secret Grinch' })]),
            el('p', { class: 'small', text: present < GRINCH_MIN_PLAYERS ? 'Secret Grinch needs 3 or more players.'
              : 'One player is secretly the Grinch, with tricks to send at the team. Afterwards everyone names a suspect. It stays on unless more than half the votes untick it.' }));
        }
        card.append(el('label', { class: 'row' }, ['Difficulty ', diff]));
      }
      wrap.append(card);
    }
    wrap.append(el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'button xg-glow', 'data-glow': 'next', 'data-action': 'cast-vote',
      text: mine ? 'Change my vote' : 'Cast my vote', on: { click: () => room.raw({ type: 'vote', ...ballot }) } })]));
    if (mine) wrap.append(el('p', { class: 'small', text: 'Your vote: ' + GAMES[mine.game].title + ', ' + modeName(mine.mode) + ', ' + diffName(mine.game, mine.difficulty) +
      (isTeam(mine.mode) && GAMES[mine.game].table.grinch && present >= GRINCH_MIN_PLAYERS ? ', Secret Grinch ' + (mine.grinch === false ? 'off' : 'on') : '') + '.' }));
    const waiting = state.seats.filter(s => s.connected && !state.vote.ballots[s.seat]).map(s => s.name);
    if (waiting.length) wrap.append(el('p', { class: 'small', text: 'Still voting: ' + waiting.join(', ') + '.' }));
    return wrap;
  }

  function roundLine(r) {
    return GAMES[r.game].title + ' · ' + modeName(r.mode) + ' · ' + diffName(r.game, r.difficulty);
  }

  function readyView() {
    const r = state.round;
    const wrap = el('div', {}, [el('h3', { text: 'Next up' }), el('p', { class: 'next-up', text: roundLine(r) })]);
    wrap.append(el('p', { class: 'small', text: GAMES[r.game].table.twist[r.mode] }));
    const gt = GAMES[r.game].table;
    if (r.mode === 'sabotage' && gt.tricks) wrap.append(el('p', { class: 'small', text: 'Earn a trick: ' + gt.earn + ' Hold up to 2. Each trick that lands adds ' + TRICK_NAUGHTY + ' ◆ to your own naughty (up to ' + TRICK_NAUGHTY_CAP + ' a game). A player who was just tricked is guarded for a few seconds, and a trick sent at them bounces back on you.' }));
    if (r.grinchOn) wrap.append(el('p', { class: 'note', 'data-ui': 'grinch-line', text: 'Secret Grinch is on. One of you is the Grinch. If it’s you, your phone tells you when the game opens. Afterwards, everyone names a suspect.' }));
    const ties = Object.entries(r.ties || {}).filter(([, v]) => v);
    for (const [field, list] of ties) {
      const names = list.map(x => field === 'game' ? GAMES[x].title : field === 'mode' ? modeName(x) : diffName(r.game, x));
      wrap.append(el('p', { class: 'small', text: 'The ' + (field === 'game' ? 'game' : field) + ' vote was a tie between ' + names.join(' and ') + '. The coin toss picked ' + names[list.indexOf(field === 'game' ? r.game : r[field])] + '.' }));
    }
    const inIt = r.players.includes(seat);
    const done = r.ready.includes(seat);
    wrap.append(el('p', {}, ['Starting in ', el('span', { 'data-deadline': r.readyDeadline, text: left(r.readyDeadline) + ' s' }), ', or when everyone is ready. Ready: ' + (r.ready.map(seatSymbol).join(' ') || 'nobody yet') + '.']));
    if (inIt) wrap.append(el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'button xg-glow', 'data-glow': 'next', 'data-action': 'ready',
      disabled: done ? true : null, text: done ? 'Ready ✓' : 'I’m ready', on: { click: () => room.raw({ type: 'ready' }) } })]));
    else wrap.append(el('p', { class: 'small', text: 'You joined after the vote, so you’ll play the next game.' }));
    return wrap;
  }

  function playingView() {
    const r = state.round;
    const wrap = el('div', {}, [el('h3', { text: 'Game on' }), el('p', { class: 'next-up', text: roundLine(r) })]);
    const inIt = r.players.includes(seat), finished = r.done.includes(seat);
    if (inIt && !finished) {
      wrap.append(el('p', { text: 'Your game is still running.' }), el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'button xg-glow', 'data-glow': 'next',
        'data-action': 'rejoin', text: 'Back to the game', on: { click: () => launchRound(state) } })]));
    } else {
      const waiting = r.players.filter(p => !r.done.includes(p)).map(p => state.seats.find(s => s.seat === p)?.name).filter(Boolean);
      wrap.append(el('p', { text: inIt ? 'Waiting for: ' + (waiting.join(', ') || 'the results') + '.' : 'You’re watching this one. You’ll be in the next game.' }));
    }
    return wrap;
  }

  // Secret Grinch: everyone in the split names a suspect before the results.
  function accuseView() {
    const r = state.round, a = r?.accuse;
    const wrap = el('div', { class: 'table-accuse', 'data-ui': 'accuse' });
    if (!a) return wrap;
    wrap.append(el('h3', {}, ['Who was the Grinch? · ', el('span', { 'data-deadline': a.deadline, text: left(a.deadline) + ' s' }), ' left']));
    wrap.append(el('p', { class: 'small', text: 'Catch the Grinch and the pot gets ' + GRINCH_CATCH_BONUS + ' ★ for each other player, and the Grinch gets ' + GRINCH_CAUGHT + ' ◆. If the Grinch gets away, they get ' + GRINCH_ESCAPE + ' ◆. A tie lets the Grinch get away.' }));
    wrap.append(accuseButtons(a, r));
    return wrap;
  }

  function accuseButtons(a, r) {
    const box = el('div', { class: 'actions accuse-seats' });
    const mineIn = a.seats.includes(seat), voted = a.voted.includes(seat);
    for (const p of a.seats) {
      if (p === seat) continue;
      const name = state.seats.find(s => s.seat === p)?.name || 'Someone';
      box.append(el('button', { type: 'button', class: 'button secondary', 'data-action': 'accuse', 'data-seat': p, disabled: mineIn ? null : true,
        text: seatSymbol(p) + ' ' + name, on: { click: () => { room.raw({ type: 'accuse', seat: p }); ui.toast('You named ' + name + '.'); } } }));
    }
    const wrap = el('div', {}, [box]);
    wrap.append(el('p', { class: 'small', text: (mineIn ? (voted ? 'Your vote is in. You can change it until time is up. ' : 'Tap the player you suspect. ') : 'You’re watching this one. ') +
      'Voted: ' + (a.voted.map(seatSymbol).join(' ') || 'nobody yet') + '.' }));
    return wrap;
  }

  function resultsView() {
    const L = state.last;
    const wrap = el('div', { class: 'table-results' });
    if (!L) return wrap;
    wrap.append(el('h3', { text: 'Results · ' + GAMES[L.game].title }), el('p', { class: 'small', text: modeName(L.mode) + ' · ' + diffName(L.game, L.difficulty) }));
    const rows = L.rows.slice().sort((a, b) => a.place - b.place || a.seat - b.seat);
    const body = rows.map(x => el('tr', { class: x.seat === seat ? 'me' : '' }, [
      el('td', { text: (L.mode === 'rivalry' && x.place === 1 ? '👑 ' : '') + ordinal(x.place) }),
      el('td', { text: seatSymbol(x.seat) + ' ' + x.name + (x.walkout ? ' (left)' : '') + (x.lowest ? ' · Santa' : '') }),
      el('td', { text: '★ ' + x.nice }),
      el('td', { text: '◆ ' + x.naughty }),
      el('td', { text: '★ ' + x.share })
    ]));
    wrap.append(el('table', { class: 'bests table-standings' }, [
      el('thead', {}, el('tr', {}, ['Place', 'Player', 'Own score', 'Naughty', 'Your take'].map(h => el('th', { text: h })))),
      el('tbody', {}, body)
    ]));
    const n = L.rows.length;
    if (L.grinch) {
      const g = L.grinch;
      wrap.append(el('p', { class: 'note', 'data-ui': 'grinch-reveal', text: (g.seat === seat ? 'You were the Grinch' : 'The Grinch was ' + seatSymbol(g.seat) + ' ' + g.name) + '. ' +
        (g.caught ? 'Caught! The pot gets ' + L.grinchBonus + ' ★ and the Grinch gets ' + GRINCH_CAUGHT + ' ◆.' : 'They got away with it and get ' + GRINCH_ESCAPE + ' ◆.') }));
    }
    const trickRows = rows.filter(x => x.tricks && (x.tricks.sent || x.tricks.got));
    if (trickRows.length) wrap.append(el('p', { class: 'small', 'data-ui': 'trick-line', text: 'Tricks: ' + trickRows.map(x => seatSymbol(x.seat) + ' ' + x.name + ' landed ' + x.tricks.landed +
      (x.tricks.bounced ? ', bounced ' + x.tricks.bounced : '') + ', got ' + x.tricks.got + (x.trickNaughty ? ' (+' + x.trickNaughty + ' ◆)' : '')).join('; ') + '.' }));
    for (const x of rows.filter(x => x.badge && BADGES[x.badge])) {
      const b = BADGES[x.badge];
      wrap.append(el('p', { class: 'note', 'data-ui': 'badge-line', text: b.symbol + ' ' + b.name + ': ' + (x.seat === seat ? 'you' : seatSymbol(x.seat) + ' ' + x.name) + ' ' + b.line + '. It stays on the seat for the rest of the night.' }));
    }
    wrap.append(el('p', { 'data-ui': 'pot', text: 'Table pot: ' + L.pot + ' ★' + (L.bonus || L.grinchBonus ? ' (including ' + [L.bonus ? 'the ' + L.tier.name + ' bonus of ' + L.bonus : '', L.grinchBonus ? L.grinchBonus + ' ★ for catching the Grinch' : ''].filter(Boolean).join(' and ') + ')' : '') + ' ÷ ' + n + ' = ' + L.share + ' ★ each' + (L.leftover ? ', +' + L.leftover + ' ★ to the host' : '') + '. Naughty points are not split.' }));
    if (isTeam(L.mode)) wrap.append(el('p', { class: 'small', text: L.tier ? 'Team result: ' + L.tier.name + '.' : 'Team result: no tray this time (the team average was under 30% of the best possible).' }));
    if (L.mode === 'rivalry') {
      const winners = rows.filter(x => x.place === 1).map(x => x.name);
      wrap.append(el('p', { class: 'small', text: '👑 The crown goes to ' + winners.join(' and ') + '. Winning earns the crown, not extra points.' }));
    }
    if (L.dropped?.length) wrap.append(el('p', { class: 'small', text: L.dropped.map(d => d.name).join(', ') + ' lost the connection and ' + (L.dropped.length > 1 ? 'were' : 'was') + ' left out of the split.' }));
    // Santa After Hours for the lowest score.
    if (state.phase === 'santa' && state.santa) {
      const names = state.santa.seats.map(p => state.seats.find(s => s.seat === p)?.name || 'Someone');
      const owed = state.santa.seats.includes(seat) && !state.santa.done.includes(seat);
      wrap.append(el('p', { class: 'note', 'data-ui': 'santa-line' }, ['Lowest score this game: ' + names.join(' and ') + '. ' + (owed ? 'Santa After Hours is next for you.' : 'They’re in Santa After Hours. The next vote opens when they’re back, or in ') ,
        owed ? null : el('span', { 'data-deadline': state.santa.deadline, text: left(state.santa.deadline) + ' s' }), owed ? null : '.']));
      if (owed) wrap.append(el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'button xg-glow', 'data-glow': 'next', 'data-action': 'go-santa',
        text: 'Go to Santa After Hours', on: { click: () => goToSanta(state) } })]));
      else { const panel = camPanel(state); if (panel) wrap.append(panel); }
    } else if (isHost()) {
      wrap.append(el('div', { class: 'actions' }, [el('button', { type: 'button', class: 'button xg-glow', 'data-glow': 'next', 'data-action': 'vote-open',
        text: 'Start the next vote', on: { click: () => room.raw({ type: 'vote-open' }) } })]));
    } else wrap.append(el('p', { class: 'small', text: 'Waiting for the host to start the next vote.' }));
    return wrap;
  }

  function tallyView() {
    const t = state.tally;
    const rows = Object.entries(t.players).sort((a, b) => b[1].wins - a[1].wins || b[1].best - a[1].best);
    return el('details', { class: 'table-tally' }, [
      el('summary', { text: 'Tonight’s tally · ' + t.rounds + (t.rounds === 1 ? ' game' : ' games') }),
      el('table', { class: 'bests' }, [
        el('thead', {}, el('tr', {}, ['Player', 'Games', 'Crowns', 'Best ★', 'Tricks', 'Santa trips'].map(h => el('th', { text: h })))),
        el('tbody', {}, rows.map(([, e]) => el('tr', {}, [e.name + badgeText(e.badges), e.games, e.wins, e.best, e.tricks || 0, e.santa].map(v => el('td', { text: String(v) })))))
      ]),
      t.grinchCaught || t.grinchEscaped ? el('p', { class: 'small', text: 'Grinches caught: ' + (t.grinchCaught || 0) + '. Got away: ' + (t.grinchEscaped || 0) + '.' }) : null,
      t.gold || t.silver || t.bronze ? el('p', { class: 'small', text: 'Family Effort trays: ' + [['gold', 'Gold'], ['silver', 'Silver'], ['bronze', 'Bronze']].filter(([k]) => t[k]).map(([k, n]) => n + ' ×' + t[k]).join(', ') + '.' }) : null
    ]);
  }

  render();
  return { render, get state() { return state; }, get seat() { return seat; } };
}

// Send a player to Santa After Hours for the lowest score at the table.
// Also used by the game's results card (bridge.js builds the same launch).
export function goToSanta(st) {
  const L = st.last, mine = L?.rows.find(r => r.lowest && st.santa?.seats.includes(r.seat));
  const p = progress();
  const own = mine ? mine.nice : 0;
  const best = p.best[L.game]?.nice ?? 0;
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const code = st.code;
  write(KEYS.launch, {
    id, gameId: 'santa-after-hours', chapterId: null, decay: 0, displayName: displayName(),
    nightmare: true, reason: 'table', level: (p.nightmares || 0) + 1,
    stake: Math.max(250, Math.min(1500, Math.max(own, best))), stakeFrom: GAMES[L.game].title,
    quitPenalty: false, room: code,
    returnUrl: location.href.split('?')[0] + '?table=' + code, at: Date.now()
  });
  write('xg26.launchHandled', id);
  write('xg26.tableSanta', { code, launchId: id, round: L.round, counted: false });
  location.href = new URL(GAMES['santa-after-hours'].path, location.href).href;
}

// "How table play works": the plain reference players can open on the Play
// together screen. Built from games.js and table-rules.js so the numbers
// always match the rules. No ragebait here.
export function renderTableGuide(box) {
  const h = (tag, text) => el(tag, { text });
  const games = Object.values(GAMES).filter(g => g.table);
  const list = items => el('ul', {}, items.map(t => h('li', t)));
  box.replaceChildren(
    h('h3', 'The table'),
    list([
      'A table seats ' + MAX_SEATS + ' players, each on their own phone. One phone sets the table and is the host; everyone else scans the QR or types the code.',
      'Seats: ' + SEATS.map((s, i) => s.symbol + ' ' + seatLabel(i)).join(', ') + '. Each seat has its own shape and pattern too.',
      'The table can play any table game, even ones you haven’t reached in the story. Table games use no perks.',
      'The host starts each vote, can pause the game for everyone, can remove one player per game, and turns Santa After Hours on or off.'
    ]),
    h('h3', 'A round'),
    el('ol', {}, [
      'Everyone votes on the game, the mode and the difficulty (20 seconds). Most votes wins; a tie is a coin toss, and you’ll see that it was.',
      'Everyone taps I’m ready, the game opens on every phone, and it starts for everyone at the same moment.',
      'Everyone plays the same round on their own phone. Scores show live at the top.',
      'When everyone has finished (or 2 minutes after the first finish), the results show the split.'
    ].map(t => h('li', t))),
    h('h3', 'Modes'),
    list(Object.values(MODES).map(m => m.name + ': ' + m.line)),
    h('h3', 'Points'),
    list([
      'Everyone’s own ★ go into one pot, split evenly. The host also gets whatever can’t be split evenly.',
      '◆ naughty points are never split: you keep your own.',
      'Sibling Rivalry: the winner gets the crown 👑, not extra points.',
      'Family Effort: a team bonus per player by the team’s average, as a share of the best possible: ' + TIERS.map(t => t.name + ' ' + t.bonus + ' ★ (' + Math.round(t.min * 100) + '% or more)').join(', ') + '.',
      'Your share counts on the Nice and Naughty lists like any run. Personal bests and scratch tickets go by your own score.'
    ]),
    h('h3', 'Tricks (White Elephant Rules)'),
    list([
      'Playing well earns a trick. Hold up to ' + MAX_CHARGES + '. Send one with the 🎁 button: a random player is picked for you, or tap someone else.',
      'The target sees who sent it a second before it lands.',
      'A player who was just tricked is protected for ' + TRICK_GUARD_MS / 1000 + ' seconds. A trick sent at them then bounces back on you.',
      'Each trick that lands adds ' + TRICK_NAUGHTY + ' ◆ to your naughty, up to ' + TRICK_NAUGHTY_CAP + ' a game.'
    ]),
    h('h3', 'Secret Grinch (Family Effort, ' + GRINCH_MIN_PLAYERS + ' or more players)'),
    list([
      'On unless more than half the votes untick it. One player is secretly the Grinch; only their phone tells them.',
      'The Grinch starts with ' + GRINCH_CHARGES + ' tricks to send at the team, and nobody sees who sent them.',
      'Afterwards everyone has ' + ACCUSE_MS / 1000 + ' seconds to name a suspect.',
      'Caught (the Grinch alone has the most votes): the pot gets ' + GRINCH_CATCH_BONUS + ' ★ for each other player, and the Grinch gets ' + GRINCH_CAUGHT + ' ◆. Got away (ties included): the Grinch gets ' + GRINCH_ESCAPE + ' ◆.'
    ]),
    h('h3', 'Santa After Hours'),
    list([
      'If the host leaves it on, the lowest score after each game goes to Santa After Hours. A tie sends everyone tied.',
      'Survive 45 seconds to keep your points. Nothing else at the table sends anyone there.'
    ]),
    h('h3', 'Leaving and lost connections'),
    list([
      'Leaving mid-game puts 0 ★ in the pot, and you still count in the split, so everyone’s share goes down. 0 ★ may also make you the lowest score.',
      'A lost connection keeps your seat for a minute. If you’re still gone at the end, you’re left out of the split.',
      'If you join after the vote, you play the next game.'
    ]),
    h('h3', 'The games'),
    ...games.flatMap(g => [
      h('h4', g.title),
      list(g.table.modes.map(m => MODES[m].name + ': ' + g.table.twist[m])
        .concat(g.table.earn ? ['Earn a trick: ' + g.table.earn] : [])
        .concat((g.table.tricks || []).map(t => 'Trick: ' + t.name + '. ' + t.line))
        .concat(g.table.badge && BADGES[g.table.badge] ? ['Seat badge: ' + BADGES[g.table.badge].symbol + ' ' + BADGES[g.table.badge].name + ' for whoever ' + BADGES[g.table.badge].line + ', shown on their seat for the rest of the night. No points; tradition says it’s worth an extra gift.'] : []))
    ])
  );
}
