// Fragile, in All Caps. Gameplay from the uploaded demo; see index.html.

import { profileFor } from '../../src/core/decay.js';
import { XAudio } from '../../src/core/audio.js';
import { FAMILY, guest, drawPersonTop } from '../../src/art/people.js';

const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
const info = XG?.context || { decay: 0, settings: {} };
const look = profileFor(info.decay || 0, info.nativePolish);
const audio = new XAudio({ decay: look.decay, muted: !!info.settings?.muted, musicVolume: 0 });

const $ = id => document.getElementById(id);
const canvas = $('room'), ctx = canvas.getContext('2d');
ctx.scale(2, 2);

// Points are ★ list points: the multiplier sets each difficulty's best run to
// about 400, 600, 800 and 1000, so the easy setting is not worth farming.
const MODES = {
  family:  { label: 'Just Immediate Family', count: 3, speed: 61, notice: 112, damage: .75, decoys: 4, time: 65, multiplier: 0.18 },
  friends: { label: 'They Brought Friends', count: 5, speed: 74, notice: 135, damage: 1, decoys: 3, time: 55, multiplier: 0.28 },
  helpers: { label: 'Six Certified Helpers', count: 6, speed: 87, notice: 155, damage: 1.2, decoys: 3, time: 48, multiplier: 0.375 },
  'got-it': { label: 'I Said I GOT IT', count: 9, speed: 96, notice: 176, damage: 1.45, decoys: 2, time: 42, multiplier: 0.51 }
};
const IDS = Object.keys(MODES);
// Naughty: 5 per integrity point lost, 100 if the glass shatters (plan doc).
const NAUGHTY = { perPoint: 5, shatter: 100, cap: 500 };
const bestPossible = m => Math.round((600 + m.decoys * Math.min(6, m.count) * 15 + 500 + 300 + m.time * 8 + m.decoys * 25) * m.multiplier);

const furniture = [
  { x: 22, y: 345, w: 95, h: 42, label: 'SOFA', kind: 'sofa', color: '#7f4449' },
  { x: 232, y: 365, w: 106, h: 48, label: 'BUFFET', kind: 'buffet', color: '#895a43' },
  { x: 134, y: 282, w: 88, h: 43, label: 'PIANO', kind: 'piano', color: '#3b2b2a' },
  { x: 25, y: 203, w: 86, h: 45, label: 'COCOA', kind: 'cocoa', color: '#926942' },
  { x: 242, y: 166, w: 92, h: 54, label: 'SOFA', kind: 'sofa', color: '#7f4449' },
  { x: 104, y: 112, w: 91, h: 35, label: 'GIFTS', kind: 'gifts', color: '#6c545a' }
];
const entrances = [[47, 444], [308, 306], [49, 148], [304, 96], [175, 204], [263, 459], [88, 306], [211, 121], [308, 257]];
// Guests are the family, minus the player's Grandma (it's her ornament).
const CAST = FAMILY.filter(p => p.id !== 'grandma');
const tree = { x: 180, y: 59 };
const keys = new Set();
const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

let modeId = 'friends', mode = MODES[modeId];
let player, guests, bows, lure, time, score, throws, decoyed, state = 'idle';
let drag = null, sprintPointer = null, message = '', messageTime = 0, phase = 0, flash = 0, flashKind = '';
let reduceMotion = !!info.settings?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
XG?.on('motion', r => { reduceMotion = r; });
XG?.on('mute', m => audio.setMuted(m));

function reset() {
  mode = MODES[modeId];
  player = { x: 181, y: 467, dx: 0, dy: -1, hp: 100, grace: 0 };
  guests = entrances.slice(0, mode.count).map(([x, y], i) => ({ x, y, home: { x, y }, i, who: CAST[i % CAST.length], alert: 0, dive: 0, face: [0, 1] }));
  bows = [[57, 409], [290, 332], [178, 246], [57, 175], [305, 140], [224, 76]].map(([x, y]) => ({ x, y, taken: false }));
  lure = null; time = mode.time; score = 0; throws = mode.decoys; decoyed = 0; messageTime = 0; flash = 0;
}
function clearInput() {
  drag = null; sprintPointer = null; keys.clear(); $('sprint').setAttribute('aria-pressed', 'false');
}
function naughty() {
  const lost = Math.round(100 - player.hp);
  return Math.min(NAUGHTY.cap, lost * NAUGHTY.perPoint + (player.hp <= 0 ? NAUGHTY.shatter : 0));
}
function setControls(on) { $('sprint').disabled = !on; updateHud(); }

function start(id) {
  modeId = MODES[id] ? id : 'friends';
  reset();
  state = 'play'; clearInput(); setControls(true);
  say('Drag to steer. Get it to the tree.');
  XG?.newRun?.();
}
function pause() { if (state !== 'play') return; state = 'pause'; clearInput(); setControls(false); }
function resume() { if (state !== 'pause') return; state = 'play'; last = performance.now(); setControls(true); }

function best(value) {
  // Standalone best scores, as the demo stored them.
  const key = 'xb26-fragile-best-' + IDS.indexOf(modeId);
  try { const high = Math.max(value, Number(localStorage.getItem(key)) || 0); localStorage.setItem(key, high); return high; } catch { return value; }
}

function finish(outcome) {
  const won = outcome === 'delivered';
  if (won) score += Math.round((500 + player.hp * 3 + time * 8 + throws * 25) * mode.multiplier);
  state = 'end'; clearInput(); setControls(false); updateHud();
  audio.cue(won ? 'success' : 'buzzer');
  const high = best(score);
  const bowsTaken = bows.filter(b => b.taken).length;
  const result = {
    nice: score,
    naughty: naughty(),
    title: won ? 'It’s on the tree!' : outcome === 'shattered' ? 'That was glass.' : 'Party’s over.',
    summary: won ? `Delivered with ${Math.ceil(player.hp)}% of the glass intact.` : outcome === 'shattered' ? 'Grandma’s ornament is now several ornaments.' : 'The glass never made it to the tree.',
    lines: [
      ['Outcome', won ? 'Delivered' : outcome === 'shattered' ? 'Shattered' : 'Out of time'],
      ['★ Nice points', String(score)],
      ['Glass intact', Math.ceil(player.hp) + '%'],
      ['Gold bows', bowsTaken + ' of 6'],
      ['Guests decoyed', String(decoyed)],
      ['Best on this difficulty', String(high)]
    ],
    details: { gameId: 'xb26-fragile', difficultyId: modeId, outcome, failed: !won, integrity: Math.ceil(player.hp), timeLeft: Math.ceil(time),
      bows: bowsTaken, decoysUsed: mode.decoys - throws, bestPossible: bestPossible(mode) }
  };
  if (XG) XG.end(result);
}

addEventListener('blur', clearInput);
function say(text) { message = text; messageTime = 1.8; }
function blocked(x, y, r) { return furniture.some(f => Math.hypot(x - clamp(x, f.x, f.x + f.w), y - clamp(y, f.y, f.y + f.h)) < r); }
function move(actor, dx, dy, r) {
  let hit = false;
  const x = clamp(actor.x + dx, 12, 348), y = clamp(actor.y + dy, 16, 494);
  if (blocked(x, actor.y, r)) hit = true; else actor.x = x;
  if (blocked(actor.x, y, r)) hit = true; else actor.y = y;
  return hit;
}
function damage(amount, text, kind) {
  if (player.grace > 0) return;
  player.hp = Math.max(0, player.hp - amount * mode.damage); player.grace = .72; say(text);
  flash = .35; flashKind = kind;
  audio.cue(kind === 'furniture' ? 'click' : 'static');
  if (kind === 'furniture') audio.tone('triangle', 1760, 0, .18, .12);
  XG?.emit('score', { nice: score, naughty: naughty() });
}
function toss() {
  if (state !== 'play' || !throws || lure) return;
  throws--;
  const target = { x: player.x, y: player.y };
  for (let step = 10; step <= 100; step += 10) {
    const x = clamp(player.x + player.dx * step, 20, 340), y = clamp(player.y + player.dy * step, 20, 490);
    if (blocked(x, y, 10)) break;
    target.x = x; target.y = y;
  }
  const diving = [...guests].sort((a, b) => distance(a, target) - distance(b, target)).slice(0, 6);
  diving.forEach(g => { g.dive = Math.min(.62, distance(g, target) / 590 + .15); g.origin = { x: g.x, y: g.y }; });
  lure = { ...target, fromX: player.x, fromY: player.y, t: 2.3 };
  decoyed += diving.length;
  score += Math.round(diving.length * 15 * mode.multiplier);
  say(diving.length + ' guests dove for it!');
  audio.cue('jingle');
  updateHud();
}
// Fire on pointerdown, not click: a click is dropped on many phones while
// another finger is steering, which is exactly when the decoy is needed.
// Keyboard activation (detail 0) still arrives as a click.
$('decoy').addEventListener('pointerdown', e => { if (e.button > 0) return; e.preventDefault(); toss(); });
$('decoy').addEventListener('click', e => { if (e.detail === 0) toss(); });
function screenPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: (e.clientX - rect.left) * 360 / rect.width, y: (e.clientY - rect.top) * 510 / rect.height };
}
canvas.onpointerdown = e => {
  if (state !== 'play' || drag || e.button > 0) return;
  audio.unlock();
  canvas.setPointerCapture(e.pointerId);
  const point = screenPoint(e);
  drag = { id: e.pointerId, origin: point, point };
};
canvas.onpointermove = e => { if (drag?.id === e.pointerId) drag.point = screenPoint(e); };
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(event, e => { if (drag?.id === e.pointerId) drag = null; });
  $('sprint').addEventListener(event, e => {
    if (sprintPointer === e.pointerId) { sprintPointer = null; $('sprint').setAttribute('aria-pressed', 'false'); }
  });
}
$('sprint').onpointerdown = e => {
  if (state !== 'play' || sprintPointer !== null) return;
  e.preventDefault(); sprintPointer = e.pointerId;
  $('sprint').setPointerCapture(e.pointerId); $('sprint').setAttribute('aria-pressed', 'true');
};
document.addEventListener('keydown', e => {
  if (state !== 'play') return;
  if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space'].includes(e.code)) return;
  e.preventDefault(); keys.add(e.code);
  if (e.code === 'Space' && !e.repeat) toss();
});
document.addEventListener('keyup', e => keys.delete(e.code));

let lastStatus = '';
function updateHud() {
  $('score').textContent = score; $('glass').textContent = Math.ceil(player.hp) + '%';
  $('integrity').value = player.hp; $('clock').textContent = Math.ceil(time) + 's';
  const low = time <= 10 && state === 'play';
  $('clock-box').classList.toggle('low', low);
  $('clock').textContent = (low ? '⏰ ' : '') + Math.ceil(time) + 's';
  $('decoy').textContent = 'Throw decoy · ' + throws;
  $('decoy').disabled = state !== 'play' || !throws || !!lure;
  // Announce changes, not every tick.
  const text = messageTime > 0 ? message : low ? '10 seconds left!' : 'Drag to steer · Gold bows are bonus points';
  if (text !== lastStatus) { $('status').textContent = text; lastStatus = text; }
}
function tick(dt) {
  time = Math.max(0, time - dt); player.grace -= dt; messageTime -= dt; flash = Math.max(0, flash - dt);
  let x = Number(keys.has('ArrowRight') || keys.has('KeyD')) - Number(keys.has('ArrowLeft') || keys.has('KeyA'));
  let y = Number(keys.has('ArrowDown') || keys.has('KeyS')) - Number(keys.has('ArrowUp') || keys.has('KeyW'));
  if (drag) { x = (drag.point.x - drag.origin.x) / 25; y = (drag.point.y - drag.origin.y) / 25; }
  const length = Math.hypot(x, y), sprint = sprintPointer !== null || keys.has('ShiftLeft') || keys.has('ShiftRight');
  if (length > .12) {
    player.dx = x / length; player.dy = y / length;
    const speed = (sprint ? 168 : 84) * Math.min(length, 1);
    const bump = move(player, player.dx * speed * dt, player.dy * speed * dt, 10);
    const swing = Math.sin(phase * 18) * 13;
    if (sprint && (bump || blocked(player.x + player.dx * 13 - player.dy * swing, player.y + player.dy * 13 + player.dx * swing, 7))) {
      damage(25, 'Clink! The ornament hit furniture.', 'furniture');
    }
  }
  if (lure) {
    lure.t -= dt;
    if (lure.t <= 0) { lure = null; guests.forEach(g => { g.dive = 0; g.alert = 0; }); }
  }
  for (const g of guests) {
    if (g.dive && lure) {
      const progress = clamp((2.3 - lure.t) / g.dive, 0, 1);
      const angle = g.i * 2.4;
      g.x = g.origin.x + (lure.x + Math.cos(angle) * 13 - g.origin.x) * progress;
      g.y = g.origin.y + (lure.y + Math.sin(angle) * 13 - g.origin.y) * progress - Math.sin(Math.PI * progress) * 17;
      g.face = [lure.x - g.x, lure.y - g.y];
      continue;
    }
    const wasAlert = g.alert > 0;
    if (distance(g, player) < mode.notice) g.alert = 2.2; else g.alert -= dt;
    if (!wasAlert && g.alert > 0) audio.tone('sine', 880, 0, .08, .05);
    const target = g.alert > 0 ? player : g.home;
    const gap = distance(g, target);
    if (gap > 3) {
      const pace = (g.alert > 0 ? mode.speed : 36) * (g.i % 2 ? .92 : 1);
      const step = Math.min(gap, pace * dt);
      g.face = [target.x - g.x, target.y - g.y];
      move(g, (target.x - g.x) / gap * step, (target.y - g.y) / gap * step, 9);
    }
    if (distance(g, player) < 21) { damage(19, `“Let me get that!” said ${g.who.name}.`, 'guest'); g.alert = 0; }
  }
  for (const bow of bows) {
    if (!bow.taken && distance(bow, player) < 18) {
      bow.taken = true; const points = Math.round(100 * mode.multiplier); score += points; say('Gold bow +' + points);
      audio.cue('jingle');
    }
  }
  XG?.emit('score', { nice: score, naughty: naughty() });
  if (player.hp <= 0) finish('shattered');
  else if (distance(tree, player) < 29) finish('delivered');
  else if (time <= 0) finish('timeout');
  else updateHud();
}

// ---------- drawing (shared art kit look) ----------
function dot(x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function box(x, y, w, h, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }
function label(text, x, y, color = '#fff0cf', size = 10) {
  ctx.fillStyle = color; ctx.font = `800 ${size}px ${look.tier >= 4 ? '"Comic Sans MS", "Chalkboard SE", casual, sans-serif' : 'system-ui'}`; ctx.textAlign = 'center'; ctx.fillText(text, x, y);
}
// The glass ornament: glint, cap, and cracks that grow as integrity drops.
function glass(x, y, hp, r = 7.5) {
  dot(x + 1, y + 2.5, r + 1, '#00000055');
  if (look.shading) {
    const g = ctx.createRadialGradient(x - r * .4, y - r * .4, 1, x, y, r);
    g.addColorStop(0, '#e9ffff'); g.addColorStop(.45, '#80e2e7'); g.addColorStop(1, '#2d8a95');
    ctx.fillStyle = g;
  } else ctx.fillStyle = '#80e2e7';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 1.4; ctx.strokeStyle = '#123b40'; ctx.stroke();
  dot(x - r * .35, y - r * .3, r * .28, '#ffffff');
  box(x - 2.5, y - r - 3, 5, 3.5, 1, '#ffc96c');
  ctx.strokeStyle = '#123b40'; ctx.lineWidth = .9;
  const cracks = Math.floor((100 - hp) / 20);
  for (let k = 0; k < cracks; k++) {
    const a = k * 2.1 + .4;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * .9, y + Math.sin(a) * r * .9);
    ctx.lineTo(x + Math.cos(a + .3) * r * .35, y + Math.sin(a + .3) * r * .35); ctx.lineTo(x + Math.cos(a - .2) * r * .1, y + Math.sin(a - .2) * r * .1); ctx.stroke();
  }
}
// The decoy: a striped shell, so it never reads like the real glass.
function decoy(x, y) {
  dot(x + 1, y + 2, 8, '#00000055');
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fillStyle = '#f9a95e'; ctx.fill(); ctx.clip();
  ctx.fillStyle = '#fff6e2'; for (let k = -8; k < 8; k += 4) ctx.fillRect(x + k, y - 8, 2, 16);
  ctx.restore();
  ctx.lineWidth = 1.2; ctx.strokeStyle = '#5a2a15'; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.stroke();
}
function bow(x, y) {
  // ribbon silhouette: two loops, a knot and two tails
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = '#00000040'; ctx.beginPath(); ctx.ellipse(1, 9, 11, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd76a'; ctx.strokeStyle = '#7a4d10'; ctx.lineWidth = 1.3;
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(s * 13, -11, s * 12, 2); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(0, 1); ctx.lineTo(s * 6, 10); ctx.lineTo(s * 2, 9); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  dot(0, 0, 3, '#e3a933'); ctx.stroke();
  ctx.restore();
}
function furnitureArt(f) {
  box(f.x + 3, f.y + 5, f.w, f.h, 7, '#00000055');
  box(f.x, f.y, f.w, f.h, 7, f.color);
  ctx.lineWidth = 2; ctx.strokeStyle = '#2b1d18'; ctx.beginPath(); ctx.roundRect(f.x, f.y, f.w, f.h, 7); ctx.stroke();
  if (f.kind === 'sofa') {
    box(f.x + 4, f.y + 4, f.w - 8, 10, 4, '#00000030');
    for (let k = 1; k < 3; k++) { ctx.strokeStyle = '#00000040'; ctx.beginPath(); ctx.moveTo(f.x + f.w * k / 3, f.y + 15); ctx.lineTo(f.x + f.w * k / 3, f.y + f.h - 4); ctx.stroke(); }
  } else if (f.kind === 'piano') {
    for (let k = 0; k < 14; k++) box(f.x + 6 + k * 5.6, f.y + 5, 4.6, 12, 1, '#f6eed6');
    for (let k = 0; k < 13; k++) if (k % 7 !== 2 && k % 7 !== 6) box(f.x + 9.5 + k * 5.6, f.y + 5, 3, 7, 1, '#1b1414');
  } else if (f.kind === 'buffet') {
    for (const [dx, c] of [[16, '#e7c48c'], [40, '#c8e0d4'], [66, '#f0b9a0'], [88, '#e7c48c']]) { dot(f.x + dx, f.y + 18, 7, '#fff6e2'); dot(f.x + dx, f.y + 18, 4.5, c); }
  } else if (f.kind === 'cocoa') {
    for (let k = 0; k < 4; k++) { box(f.x + 10 + k * 18, f.y + 9, 11, 13, 3, '#fff6e2'); dot(f.x + 15.5 + k * 18, f.y + 12, 3.5, '#6b3b22'); }
  } else if (f.kind === 'gifts') {
    const st = [['#b8323a', 'stripes'], ['#2f6d8a', 'dots'], ['#d7a440', 'plain'], ['#4f8a4a', 'checks']];
    st.forEach(([c, p], k) => { const gx = f.x + 6 + k * 21, gy = f.y + 5; box(gx, gy, 17, 15, 2, c); box(gx + 7, gy, 3, 15, 0, '#fff6e2'); if (p === 'dots') { dot(gx + 4, gy + 4, 1.4, '#fff6e2'); dot(gx + 13, gy + 11, 1.4, '#fff6e2'); } if (p === 'stripes') box(gx, gy + 6, 17, 3, 0, '#fff6e2'); });
  }
  label(f.label, f.x + f.w / 2, f.y + f.h - 6, '#fff0cf', 9);
}
function draw() {
  // floorboards
  ctx.fillStyle = '#654137'; ctx.fillRect(0, 0, 360, 510);
  for (let y = 0; y < 510; y += 17) {
    ctx.fillStyle = y % 34 ? '#684339' : '#70483b'; ctx.fillRect(0, y, 360, 16);
    ctx.fillStyle = '#4f3128'; ctx.fillRect((y % 51) * 7, y, 1.2, 16); ctx.fillRect(((y % 51) * 7 + 170) % 360, y, 1.2, 16);
  }
  // rug with a woven border
  box(119, 155, 115, 274, 28, '#c9a06a'); box(123, 159, 107, 266, 26, '#7a2f3a');
  ctx.strokeStyle = '#e7c48c'; ctx.setLineDash([5, 4]); ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(131, 167, 91, 250, 20); ctx.stroke(); ctx.setLineDash([]);
  for (let y = 190; y < 410; y += 30) { ctx.fillStyle = '#e7c48c'; ctx.beginPath(); ctx.moveTo(176, y - 7); ctx.lineTo(183, y); ctx.lineTo(176, y + 7); ctx.lineTo(169, y); ctx.fill(); }
  // garland along the top wall, bulbs told apart by shape
  box(0, 0, 360, 23, 0, '#1d3a30');
  ctx.strokeStyle = '#2f6d4f'; ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i <= 23; i++) ctx.lineTo(i * 16, 15 + Math.sin(i * .7) * 4); ctx.stroke();
  for (let i = 0; i < 23; i++) {
    const bx = 5 + i * 16, by = 19 + Math.sin(i * .7) * 4, lit = reduceMotion || (Math.floor(phase * 3 + i) % 4);
    ctx.globalAlpha = lit ? 1 : .55; dot(bx, by, 2.6, ['#ffd76a', '#f6eed6', '#9fd3e8', '#f0b9a0', '#c9b8f0'][i % 5]); ctx.globalAlpha = 1;
  }
  box(143, 490, 74, 20, 5, '#322824'); label('ENTRY ▲', 180, 504, '#e0a276', 9);
  // the tree and its delivery ring
  dot(tree.x, tree.y + 3, 35, '#1d3a30');
  ctx.beginPath(); ctx.arc(tree.x, tree.y, 29 + (reduceMotion ? 0 : Math.sin(phase * 3) * 1.5), 0, Math.PI * 2);
  ctx.strokeStyle = '#ffd76a'; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
  for (let j = 0; j < 3; j++) {
    ctx.fillStyle = ['#1f5a40', '#2b7350', '#3d8f60'][j];
    ctx.beginPath(); ctx.moveTo(152 + j * 6, 80 - j * 10); ctx.lineTo(180, 36 - j * 5); ctx.lineTo(208 - j * 6, 80 - j * 10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#0f2a1f'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  label('★', 180, 38, '#ffe08c', 18); dot(172, 63, 2.4, '#ff8c76'); dot(190, 70, 2.5, '#ffe396'); dot(181, 52, 2.2, '#9fd3e8');
  box(158, 95, 44, 13, 4, '#0f2a24'); label('TREE', 180, 105, '#ffe08c', 10);
  furniture.forEach(furnitureArt);
  for (const b of bows) { if (!b.taken) bow(b.x, b.y + (reduceMotion ? 0 : Math.sin(phase * 4 + b.x) * 2)); }
  for (const g of guests) drawPersonTop(ctx, g.x, g.y, 10, g.who, { look: g.face, alert: g.alert > 0 && !g.dive, dive: g.dive && lure ? 1 : 0 });
  if (lure) {
    const t = clamp((2.3 - lure.t) / .24, 0, 1);
    decoy(lure.fromX + (lure.x - lure.fromX) * t, lure.fromY + (lure.y - lure.fromY) * t - Math.sin(t * Math.PI) * 19);
  }
  // the carrier: you, in a high-contrast cream jumper with a dark outline
  const me = { sweater: '#f6eed6', trim: '#2b1d18', pattern: 'plain', hair: '#3a2a22', hairStyle: 'short', skin: '#c98d68' };
  if (player.grace > 0 && !reduceMotion && Math.floor(player.grace * 20) % 2) ctx.globalAlpha = .55;
  drawPersonTop(ctx, player.x, player.y, 10.5, me, { look: [player.dx, player.dy], outline: '#000' });
  ctx.globalAlpha = 1;
  const sprinting = state === 'play' && (sprintPointer !== null || keys.has('ShiftLeft') || keys.has('ShiftRight'));
  const swing = sprinting ? Math.sin(phase * 18) * 13 : 0;
  const gx = player.x + player.dx * 13 - player.dy * swing, gy = player.y + player.dy * 13 + player.dx * swing;
  if (sprinting) {
    // the swing arc, so the clearance problem is visible
    ctx.strokeStyle = '#ffffff70'; ctx.lineWidth = 1.5; ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(player.x + player.dx * 13 + player.dy * 13, player.y + player.dy * 13 - player.dx * 13);
    ctx.quadraticCurveTo(player.x + player.dx * 19, player.y + player.dy * 19, player.x + player.dx * 13 - player.dy * 13, player.y + player.dy * 13 + player.dx * 13); ctx.stroke(); ctx.setLineDash([]);
  }
  glass(gx, gy, player.hp);
  if (flash > 0) {
    // hit feedback: a word and a shape, not just a colour
    const word = flashKind === 'furniture' ? 'CLINK!' : 'GRAB!';
    ctx.save(); ctx.translate(gx, gy - 16);
    ctx.fillStyle = '#fff6e2'; ctx.strokeStyle = '#2b1d18'; ctx.lineWidth = 1.5;
    ctx.beginPath(); for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, r = k % 2 ? 9 : 16; ctx.lineTo(Math.cos(a) * r * 1.6, Math.sin(a) * r * .8); } ctx.closePath(); ctx.fill(); ctx.stroke();
    label(word, 0, 3.5, '#2b1d18', 9);
    ctx.restore();
    if (!reduceMotion && flashKind === 'furniture') { ctx.fillStyle = '#ffffff18'; ctx.fillRect(0, 0, 360, 510); }
  }
  if (drag) {
    dot(drag.origin.x, drag.origin.y, 21, '#fff7dc26');
    const dx = drag.point.x - drag.origin.x, dy = drag.point.y - drag.origin.y;
    const divisor = Math.max(1, Math.hypot(dx, dy) / 19);
    dot(drag.origin.x + dx / divisor, drag.origin.y + dy / divisor, 8, '#fff7dc90');
  }
  if (state === 'pause') { ctx.fillStyle = '#0b1a14aa'; ctx.fillRect(0, 0, 360, 510); label('PAUSED', 180, 260, '#fff4db', 20); }
}

reset(); draw(); updateHud();
let last = performance.now();
function frame(now) {
  const dt = Math.min(.04, Math.max(0, (now - last) / 1000)); last = now;
  if (state === 'play') { phase += dt; tick(dt); }
  if (state !== 'idle' || phase === 0) draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- the shared frame ----------
if (framed) {
  XG.frame({
    title: 'Fragile, in All Caps',
    pitch: 'Carry Grandma’s glass ornament from the door to the tree. Everyone wants to help. Do not let them help.',
    difficulties: IDS.map(id => ({ id, label: `${MODES[id].label} · ${MODES[id].count} guests · ${MODES[id].time} s` })),
    difficulty: 'friends',
    howTo: {
      steps: [
        'Drag anywhere in the room to walk. Let go to stop.',
        'Hold Sprint to run. The ornament swings while you sprint; if it clips furniture, the glass cracks.',
        'Guests with a “!” have spotted you and want to help. If they reach you, the glass cracks.',
        'Throw a decoy: the nearest guests dive for it, which buys you a gap.',
        'Reach the dashed ring around the TREE to deliver. Gold bows are bonus points.',
        'Points: bows, decoyed guests, and a delivery bonus for glass left, time left and decoys saved. Naughty: 5 per 1% of glass lost, plus 100 if it shatters.'
      ],
      phone: 'Drag with one thumb, hold Sprint with the other.',
      desktop: 'Arrows or WASD to walk, Shift to sprint, Space to throw a decoy. Esc opens the Menu.',
      example(c, w, h) {
        const s = Math.min(w / 220, h / 120);
        c.save(); c.translate((w - 220 * s) / 2, (h - 120 * s) / 2); c.scale(s, s);
        c.fillStyle = '#684339'; c.fillRect(0, 0, 220, 120);
        drawPersonTop(c, 60, 70, 10, { sweater: '#f6eed6', trim: '#2b1d18', pattern: 'plain', hair: '#3a2a22', hairStyle: 'short', skin: '#c98d68' }, { look: [1, 0] });
        c.fillStyle = '#80e2e7'; c.beginPath(); c.arc(76, 70, 6, 0, Math.PI * 2); c.fill();
        drawPersonTop(c, 150, 60, 10, CAST[0], { look: [-1, .2], alert: true });
        c.restore();
      }
    },
    onStart: ({ difficulty }) => { audio.unlock(); start(difficulty); },
    onPause: pause,
    onResume: resume,
    onRestart: () => { state = 'idle'; reset(); draw(); updateHud(); }
  });
} else {
  // Standalone: start straight away on the default difficulty.
  start('friends');
}
