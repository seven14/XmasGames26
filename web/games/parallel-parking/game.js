// Sleigh Parallel Parking. Handling and scoring from the uploaded demo; see index.html.

import { profileFor } from '../../src/core/decay.js';
import { XAudio } from '../../src/core/audio.js';
import { Snow, PRESENT_STYLES, patternQuad } from '../../src/art/kit.js';

const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
const info = XG?.context || { decay: 0, settings: {} };
const look = profileFor(info.decay || 0, info.nativePolish);
const xa = new XAudio({ decay: look.decay, muted: !!info.settings?.muted, musicVolume: 0 });
XG?.on('mute', m => xa.setMuted(m));
let reduced = !!info.settings?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
XG?.on('motion', r => { reduced = r; });

const byId = id => document.getElementById(id);
const LEVELS = {
  'candy-cane-permit': { name: 'Candy Cane Permit', width: 175, height: 58, time: 130, limit: 10, grip: 1, park: 250, perSecond: 1.15, bonus: 0 },
  'tinsel-traffic-school': { name: 'Tinsel Traffic School', width: 165, height: 52, time: 110, limit: 9, grip: .95, park: 330, perSecond: 1.55, bonus: 100 },
  'black-ice-christmas': { name: 'Black Ice Christmas', width: 155, height: 48, time: 100, limit: 8, grip: .82, park: 400, perSecond: 1.9, bonus: 200 },
  'santas-watching': { name: 'Santa’s Watching', width: 150, height: 44, time: 85, limit: 6, grip: .88, park: 450, perSecond: 2.35, bonus: 350, extraCrates: true }
};
const IDS = Object.keys(LEVELS);
// Naughty: 60 per bump, capped by the bridge at 500.
const NAUGHTY = { perBump: 60, cap: 500 };
// Points are ★ list points: the best park is about 400, 600, 790 or 1000 by difficulty.
const BUMP_POINTS = 60;
const bestPossible = l => Math.round(l.park + l.perSecond * l.time + l.bonus);
const canvas = byId('yard');
const ctx = canvas.getContext('2d');
const W = 400, H = 290, bayX = 161, bayY = 123;
const controls = [...document.querySelectorAll('[data-control]')];
const active = new Map();
const keys = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'forward', w: 'forward', ArrowDown: 'reverse', s: 'reverse' };
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
const snow = new Snow(60, 26);
let levelId = 'candy-cane-permit', level = LEVELS[levelId], state, bay, obstacles, best = 0, frameAt, lastStatus, phase = 'idle', wall = 0;

function reset(id = levelId) {
  active.clear();
  levelId = LEVELS[id] ? id : 'candy-cane-permit';
  level = LEVELS[levelId];
  bay = { x: bayX - level.width / 2, y: bayY - level.height / 2, w: level.width, h: level.height };
  obstacles = [{ x: bay.x - 24, y: bayY - 13, w: 23, h: 26 }, { x: bay.x + bay.w + 1, y: bayY - 13, w: 23, h: 26 }];
  if (level.extraCrates) obstacles.push({ x: bay.x - 23, y: bayY + 15, w: 17, h: 19 }, { x: bay.x + bay.w + 7, y: bayY + 15, w: 17, h: 19 });
  state = { x: 310, y: 173, a: 0, b: 0, v: 0, steer: 0, time: 0, hold: 0, bumps: 0, cool: 0, flash: 0, started: false, done: false, score: 0 };
  try { best = Number(localStorage.getItem('xb26-parallel-' + levelId)) || 0; } catch { best = 0; }
  showStats();
  updateText(false);
}

function geom(s) {
  const hx = s.x - 19 * Math.cos(s.a), hy = s.y - 19 * Math.sin(s.a);
  return { hx, hy, tx: hx - 33 * Math.cos(s.b), ty: hy - 33 * Math.sin(s.b) };
}
function box(x, y, a, left, right, half) {
  return [[left, -half], [right, -half], [right, half], [left, half]].map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), y + u * Math.sin(a) + v * Math.cos(a)]);
}
function bodies(s) { const { tx, ty } = geom(s); return [box(s.x, s.y, s.a, -14, 26, 10), box(tx, ty, s.b, -23, 16, 10)]; }
function intersects(poly, r) {
  const rect = [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
  const axes = [[1, 0], [0, 1], [poly[1][0] - poly[0][0], poly[1][1] - poly[0][1]], [poly[3][0] - poly[0][0], poly[3][1] - poly[0][1]]];
  return axes.every(([x, y]) => {
    const p = poly.map(([u, v]) => x * u + y * v), q = rect.map(([u, v]) => x * u + y * v);
    return Math.max(...p) > Math.min(...q) && Math.max(...q) > Math.min(...p);
  });
}
const inside = ([x, y], r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
function move(s, drive, steer, dt) {
  const v = s.v + (drive * (drive < 0 ? 49 : 57) - s.v) * Math.min(1, dt * (drive ? 6 : 12));
  const turn = s.steer + (steer - s.steer) * Math.min(1, dt * (9 * level.grip));
  const yaw = v * turn * level.grip / 31;
  const mid = s.a + yaw * dt / 2;
  const slip = angle(mid - s.b);
  return { ...s, v, steer: turn, x: s.x + Math.cos(mid) * v * dt, y: s.y + Math.sin(mid) * v * dt,
    a: angle(s.a + yaw * dt), b: angle(s.b + (v * Math.sin(slip) - 19 * yaw * Math.cos(slip)) * dt / 33) };
}

function step(dt) {
  if (phase !== 'play' || state.done) return;
  const pressed = [...active.values()];
  const drive = Number(pressed.includes('forward')) - Number(pressed.includes('reverse'));
  const steer = Number(pressed.includes('right')) - Number(pressed.includes('left'));
  state.started ||= drive !== 0;
  if (state.started) state.time += dt;
  state.cool = Math.max(0, state.cool - dt);
  state.flash = Math.max(0, state.flash - dt);
  const next = move(state, drive, steer, dt);
  const blocked = bodies(next).some(poly => poly.some(p => !inside(p, { x: 9, y: bay.y - 3, w: 382, h: 273 - bay.y })) || obstacles.some(r => intersects(poly, r)));
  const folded = Math.abs(angle(next.a - next.b)) > 1.48;
  if (blocked || folded) {
    if (!state.cool && drive) {
      state.bumps++;
      state.flash = .9;
      state.cool = 1;
      state.folded = folded;
      state.warning = folded ? '⤿ Jackknife! Pull up to straighten the trailer.' : '✸ Bump! Ease away from the curb or crates.';
      xa.cue('buzzer', state.bumps);
      XG?.emit('score', { nice: 0, naughty: naughty() });
    }
    state.steer = next.steer;
    state.v = 0;
  } else state = next;
  const aligned = Math.abs(state.a) < .35 && Math.abs(state.b) < .35;
  const parked = aligned && bodies(state).every(poly => poly.every(p => inside(p, bay)));
  state.parked = parked;
  state.hold = parked && !drive && Math.abs(state.v) < 2 ? state.hold + dt : 0;
  if (state.hold >= .45) finish('parked');
  else if (state.bumps >= level.limit) finish('bump-limit');
  else if (state.time >= level.time) finish('timeout');
  showStats();
  updateText(parked);
}
const naughty = () => Math.min(NAUGHTY.cap, state.bumps * NAUGHTY.perBump);

function finish(outcome) {
  state.done = true;
  phase = 'end';
  active.clear();
  const won = outcome === 'parked';
  const left = Math.max(0, Math.ceil(level.time - state.time));
  const timeBonus = Math.round(left * level.perSecond), penalty = state.bumps * BUMP_POINTS;
  const score = won ? Math.max(0, level.park + timeBonus + level.bonus - penalty) : 0;
  state.score = score;
  if (won && score > best) { best = score; try { localStorage.setItem('xb26-parallel-' + levelId, String(best)); } catch {} }
  showStats();
  updateText(false);
  xa.cue(won ? 'success' : 'buzzer');
  const titles = { parked: 'Delivery accepted!', 'bump-limit': 'Dock closed for repairs', timeout: 'You missed the loading slot' };
  const summaries = {
    parked: 'The elf takes full credit. “Exactly what I meant.”',
    'bump-limit': 'The crates have filed a complaint. So has the elf, about you.',
    timeout: 'The gifts are going out on the next sleigh. In March.'
  };
  XG?.end({
    nice: score,
    naughty: naughty(),
    title: titles[outcome],
    summary: summaries[outcome],
    lines: won ? [
      ['Parking', String(level.park)],
      ['Time left', left + ' s × ' + level.perSecond + ' = ' + timeBonus],
      ['Difficulty bonus', String(level.bonus)],
      ['Bumps', state.bumps + ' × −' + BUMP_POINTS + ' = −' + penalty],
      ['★ Nice points', String(score)],
      ['Best on this difficulty', String(best)]
    ] : [
      ['Outcome', outcome === 'timeout' ? 'Out of time' : 'Bump limit'],
      ['Bumps', state.bumps + ' / ' + level.limit],
      ['★ Nice points', '0 · park to score']
    ],
    details: { gameId: 'parallel-parking', difficulty: levelId, outcome, failed: !won, bumps: state.bumps,
      elapsedMs: Math.round(state.time * 1000), breakdown: { parking: won ? level.park : 0, time: won ? timeBonus : 0, bonus: won ? level.bonus : 0, bumps: won ? -penalty : 0 },
      bestPossible: bestPossible(level) }
  });
}

function showStats() {
  const left = Math.max(0, Math.ceil(level.time - state.time));
  const values = { points: state.score || 0, clock: left + 's', bumps: state.bumps + '/' + level.limit, best: best || '—' };
  for (const [id, value] of Object.entries(values)) if (byId(id).textContent !== String(value)) byId(id).textContent = value;
  byId('clock-box').classList.toggle('low', state.started && left <= 10 && !state.done);
}
function updateText(parked) {
  const trailer = geom(state);
  let quote = '“Bring that trailer to my right!”';
  if (state.done) quote = state.score ? '“Exactly what I meant.”' : '“I thought you meant YOUR right.”';
  else if (parked) quote = '“Hold it! I mean, stop holding it!”';
  else if (Math.abs(angle(state.a - state.b)) > 1.08) quote = '“That angle is very festive.”';
  else if (Math.abs(trailer.ty - bayY) < 7) quote = '“Straight back! Consider this a general suggestion.”';
  else if (trailer.ty < bayY) quote = '“A little more to my left!”';
  if (byId('quote').textContent !== quote) byId('quote').textContent = quote;
  const status = state.done ? '' : parked ? '✓ In the bay. Release drive and hold still.' : state.flash > 0 ? state.warning : !state.started ? 'Hold Reverse to start. The clock starts when you move.' : 'Follow the tyre guides beside the curb.';
  if (status !== lastStatus) { byId('status').textContent = status; lastStatus = status; }
}

// ── Drawing ───────────────────────────────────────────────────────────
function fill(color, x, y, w, h) { ctx.fillStyle = color; ctx.fillRect(x, y, w, h); }
function line(color, width, points, dash = []) {
  ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); ctx.setLineDash([]);
}
function label(value, x, y, color, style) { ctx.fillStyle = color; ctx.font = style; ctx.fillText(value, x, y); }
function round(x, y, w, h, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); }

function crate({ x, y, w, h }) {
  fill('#0f1d1f66', x + 3, y + 4, w, h);
  fill('#98583d', x, y, w, h);
  for (let yy = y + 5; yy < y + h; yy += 6) line('#7a4530', 1, [[x, yy], [x + w, yy]]);
  ctx.strokeStyle = '#e1a06d'; ctx.lineWidth = 1.5; ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
  line('#e1a06d', 2, [[x + 2, y + 2], [x + w - 2, y + h - 2]]);
  line('#e1a06d', 2, [[x + w - 2, y + 2], [x + 2, y + h - 2]]);
  fill('#ffffffcc', x, y, w, 2);   // snow on the lid
}

function yard() {
  // packed snow with tyre-scuffed slush
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#dfe9ea'); g.addColorStop(1, '#b9cbcd');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // the dock road surface: dark slush
  fill('#3b5558', 0, bay.y - 3, W, 273 - bay.y + 3);
  for (let i = 0; i < 260; i++) fill(i % 4 ? '#4a6467' : '#5d7a7c', (i * 149) % 400, bay.y + (i * i * 31) % (273 - bay.y), i % 3 + 1, 1);
  // warehouse roof with candy-stripe awning
  fill('#26454a', 0, 0, W, 43);
  for (let x = 0; x < 400; x += 26) {
    fill('#305359', x, 0, 24, 41);
    ctx.fillStyle = x % 52 ? '#b9434b' : '#efe3c8';
    ctx.beginPath(); ctx.moveTo(x, 40); ctx.lineTo(x + 26, 40); ctx.lineTo(x + 26, 44); ctx.lineTo(x + 13, 49); ctx.lineTo(x, 44); ctx.fill();
  }
  // snow along the roof edge
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(0, 0); for (let x = 0; x <= 400; x += 10) ctx.lineTo(x, 5 + Math.sin(x * .3) * 2); ctx.lineTo(400, 0); ctx.fill();
  round(89, 10, 222, 24, 5, '#13272d');
  ctx.textAlign = 'center';
  label('NORTH POLE  /  GOODS IN', 200, 26, '#ffe5aa', 'bold 12px system-ui');
  // sidewalk and curb
  fill('#c9d9d6', 0, 50, W, bay.y - 58);
  for (let x = 0; x < 400; x += 30) line('#a9bdbb', 1, [[x, 50], [x, bay.y - 8]]);
  fill('#8ea9a3', 0, bay.y - 8, W, 5);
  for (let x = 0; x < 400; x += 20) fill(x % 40 ? '#fff' : '#e6eeee', x, bay.y - 8, 10, 2);
  // lamp posts with wreaths
  for (const x of [40, 260]) {
    fill('#2b3c3e', x - 1.5, 58, 3, bay.y - 70);
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(x, 58, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2d6a4d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, 74, 5, 0, Math.PI * 2); ctx.stroke();
    fill('#c74a4a', x - 1, 78, 3, 3);
  }
  // bay
  fill('#2d4a4b', bay.x, bay.y, bay.w, bay.h);
  ctx.strokeStyle = '#fadc8b'; ctx.lineWidth = 1.5; ctx.strokeRect(bay.x, bay.y, bay.w, bay.h);
  fill('#fadc8b', bay.x - 2, bay.y, 4, bay.h); fill('#fadc8b', bay.x + bay.w - 2, bay.y, 4, bay.h);
  for (const y of [bayY - 9, bayY + 9]) line('#e8f2e0', 2, [[bay.x + 7, y], [bay.x + bay.w - 7, y]], [7, 4]);
  ctx.textAlign = 'center';
  label('LOADING BAY', bayX - 8, bayY + 3, '#fff3cf', 'bold 8px system-ui');
  line('#fff3cf', 2, [[bayX + 28, bayY], [bayX + 44, bayY]]);
  ctx.fillStyle = '#fff3cf'; ctx.beginPath(); ctx.moveTo(bayX + 50, bayY); ctx.lineTo(bayX + 42, bayY - 4); ctx.lineTo(bayX + 42, bayY + 4); ctx.fill();
  // staging lane
  line('#8aa4a6', 1, [[13, 224], [387, 224]], [17, 13]);
  label('STAGING LANE', 321, 246, '#c7d6d7', 'bold 9px system-ui');
  line('#c7d6d7', 1.5, [[306, 255], [337, 255], [331, 251]]);
  line('#c7d6d7', 1.5, [[337, 255], [331, 259]]);
  // snowbank along the bottom
  fill('#e8f0f0', 0, 273, 400, 17);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.moveTo(0, 290); for (let x = 0; x <= 400; x += 16) ctx.quadraticCurveTo(x + 8, 268 + (x % 48 ? 2 : -3), x + 16, 274); ctx.lineTo(400, 290); ctx.fill();
  obstacles.forEach(crate);
}

function drawElf() {
  const x = 361, y = bay.y - 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#0f1d1f44'; ctx.beginPath(); ctx.ellipse(1, 2, 9, 6, 0, 0, Math.PI * 2); ctx.fill();
  // body: green tunic with checks, seen from above, facing left (toward the bay)
  round(-6, -8, 12, 16, 4, '#2f7a54');
  for (let i = -6; i < 6; i += 4) for (let j = -8; j < 8; j += 4) if ((i + j) % 8 === 0) fill('#1e5a3c', i, j, 2, 2);
  ctx.fillStyle = '#e9ab78'; ctx.beginPath(); ctx.arc(-1, 0, 5, 0, Math.PI * 2); ctx.fill();
  // pointed hat with a pompom, pointing the way the elf faces
  ctx.fillStyle = '#ba4247'; ctx.beginPath(); ctx.moveTo(2, -5); ctx.lineTo(2, 5); ctx.lineTo(-11, 1); ctx.fill();
  fill('#fff0d3', 1, -5, 3, 10);
  ctx.fillStyle = '#fff0d3'; ctx.beginPath(); ctx.arc(-11, 1, 2, 0, Math.PI * 2); ctx.fill();
  // waving arm
  const wave = reduced ? 0 : Math.sin(wall * 6) * .5;
  ctx.save(); ctx.translate(0, 6); ctx.rotate(.6 + wave); fill('#2f7a54', -1.5, 0, 3, 9); fill('#e9ab78', -1.5, 8, 3, 3); ctx.restore();
  ctx.restore();
  ctx.textAlign = 'center';
  round(x - 22, y - 24, 44, 12, 3, '#13272d');
  label('◀ ELF', x, y - 15, '#ffe5aa', 'bold 9px system-ui');
}

function drawRig() {
  const { hx, hy, tx, ty } = geom(state);
  const hit = state.flash > 0;
  line('#5b3b20', 4, [[hx, hy], [tx, ty]]);
  line('#edc778', 2, [[hx, hy], [tx, ty]]);
  ctx.fillStyle = '#edc778'; ctx.beginPath(); ctx.arc(hx, hy, 2.5, 0, Math.PI * 2); ctx.fill();
  // trailer: wooden flatbed with three patterned gifts
  ctx.save();
  ctx.translate(tx, ty); ctx.rotate(state.b);
  fill('#0f1d1f55', -21, -8, 39, 20);
  fill('#6d4234', -23, -10, 39, 20);
  for (let xx = -21; xx < 16; xx += 5) line('#5a3428', 1, [[xx, -10], [xx, 10]]);
  for (let i = 0; i < 3; i++) {
    const s = PRESENT_STYLES[i], x = -21 + i * 12;
    fill(s.body, x, -7, 10, 14);
    patternQuad(ctx, [[x, -7], [x + 10, -7], [x + 10, 7], [x, 7]], s.pattern === 'plain' ? 'stars' : s.pattern, s.ribbon + '99', .6);
    fill(s.ribbon, x + 4, -7, 2, 14);
    fill(s.ribbon, x, -1, 10, 2);
  }
  fill('#3b2618', -18, -11, 6, 2); fill('#3b2618', 6, -11, 6, 2); fill('#3b2618', -18, 9, 6, 2); fill('#3b2618', 6, 9, 6, 2);
  ctx.restore();
  // sleigh: brass runners curling past the nose, red body, gold trim, seat and a sack
  ctx.save();
  ctx.translate(state.x, state.y); ctx.rotate(state.a);
  fill('#0f1d1f55', -12, -8, 40, 20);
  for (const side of [-11, 11]) {
    line('#d9b25a', 2, [[-15, side], [24, side]]);
    ctx.strokeStyle = '#d9b25a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(24, side + (side < 0 ? 3 : -3), 3, -Math.PI / 2, Math.PI / 2, side > 0); ctx.stroke();
  }
  ctx.fillStyle = hit ? '#fff2d8' : '#b8424e';
  ctx.beginPath(); ctx.moveTo(-14, -8); ctx.lineTo(18, -8); ctx.quadraticCurveTo(28, 0, 18, 8); ctx.lineTo(-14, 8); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#edc778'; ctx.lineWidth = 1.5; ctx.stroke();
  fill('#692d3b', -10, -6, 11, 12);
  fill('#4d2230', -11, -6, 2, 12);
  ctx.fillStyle = '#c9a36b'; ctx.beginPath(); ctx.arc(9, 0, 5, 0, Math.PI * 2); ctx.fill();   // sack
  line('#8a6a3a', 1, [[7, -3], [11, 3]]);
  ctx.fillStyle = '#ffedc4'; ctx.beginPath(); ctx.arc(22, 0, 1.5, 0, Math.PI * 2); ctx.fill();  // lantern
  ctx.restore();
  if (hit) {
    // a dashed outline and a word, so a bump reads without colour
    ctx.save();
    ctx.setLineDash([4, 3]); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
    for (const poly of bodies(state)) { ctx.beginPath(); poly.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.stroke(); }
    ctx.restore();
    ctx.textAlign = 'center';
    round(state.x - 34, state.y - 34, 68, 14, 4, '#13272dee');
    label(state.folded ? '⤿ JACKKNIFE' : '✸ BUMP!', state.x, state.y - 24, '#fff2d8', 'bold 10px system-ui');
  } else if (state.parked && !state.done) {
    ctx.textAlign = 'center';
    round(bayX - 30, bay.y - 18, 60, 13, 4, '#13272dee');
    label('✓ HOLD STILL', bayX, bay.y - 8, '#fff2d8', 'bold 9px system-ui');
  }
}

function draw() {
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.textAlign = 'left';
  yard();
  drawElf();
  drawRig();
  if (!reduced && look.detail > .3) snow.draw(ctx, W, H, wall, look.decay);
  if (phase === 'pause') { fill('#0b1a14aa', 0, 0, W, H); ctx.textAlign = 'center'; label('PAUSED', W / 2, H / 2, '#fff4db', '800 22px system-ui'); }
}

// ── Input ─────────────────────────────────────────────────────────────
for (const button of controls) {
  button.addEventListener('pointerdown', event => {
    if (phase !== 'play' || state.done || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault();
    xa.unlock();
    button.setPointerCapture(event.pointerId);
    active.set(event.pointerId, button.dataset.control);
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(event, e => active.delete(e.pointerId));
  button.addEventListener('contextmenu', e => e.preventDefault());
}
window.addEventListener('keydown', event => {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  if (!keys[key] || phase !== 'play' || state.done) return;
  event.preventDefault();
  active.set(key, keys[key]);
});
window.addEventListener('keyup', event => active.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key));
window.addEventListener('blur', () => active.clear());
document.addEventListener('visibilitychange', () => { active.clear(); frameAt = undefined; });

function frame(now) {
  const dt = Math.min(.045, (now - (frameAt ?? now)) / 1000);
  frameAt = now;
  if (phase !== 'pause') wall += dt;
  if (!document.hidden) step(dt);
  draw();
  for (const button of controls) button.classList.toggle('active', [...active.values()].includes(button.dataset.control));
  requestAnimationFrame(frame);
}

function start(id) {
  reset(id);
  phase = 'play';
  XG?.newRun?.();
  XG?.emit('score', { nice: 0, naughty: 0 });
}
reset();
requestAnimationFrame(frame);

if (framed) {
  XG.frame({
    title: 'Sleigh Parallel Parking',
    pitch: 'Back the sleigh and its gift trailer into the loading bay. The elf spotter is very confident. The elf is facing the other way.',
    difficulties: IDS.map(id => ({ id, label: `${LEVELS[id].name} · ${LEVELS[id].time} s · ${LEVELS[id].limit} bumps` })),
    difficulty: 'candy-cane-permit',
    howTo: {
      steps: [
        'Left thumb steers, right thumb drives. Hold both at once.',
        'Reverse to swing the trailer toward the bay. Pull up to straighten it out.',
        'Fit both the sleigh and the trailer between the gold end bars, nose toward the arrow, then let go and hold still.',
        `Every bump with the curb, a crate, or your own trailer costs ${BUMP_POINTS} points and 60 naughty.`,
        'When the elf says “my right”, the elf means the elf’s right. Look at the ◀ ELF tag.'
      ],
      phone: 'Hold ◀ Left or Right ▶ with your left thumb, and ▼ Reverse or ▲ Pull up with your right.',
      desktop: 'Arrow keys or WASD. Esc opens the Menu, which pauses the clock.',
      example(c, w, h) {
        const s = Math.min(w / 220, h / 120);
        c.save(); c.translate((w - 220 * s) / 2, (h - 120 * s) / 2); c.scale(s, s);
        c.fillStyle = '#3b5558'; c.fillRect(0, 0, 220, 120);
        c.fillStyle = '#c9d9d6'; c.fillRect(0, 0, 220, 26);
        c.fillStyle = '#2d4a4b'; c.fillRect(40, 30, 120, 30);
        c.strokeStyle = '#fadc8b'; c.lineWidth = 2; c.strokeRect(40, 30, 120, 30);
        c.fillStyle = '#fadc8b'; c.fillRect(38, 30, 4, 30); c.fillRect(158, 30, 4, 30);
        c.fillStyle = '#98583d'; c.fillRect(20, 33, 16, 22); c.fillRect(164, 33, 16, 22);
        c.strokeStyle = '#e1a06d'; c.beginPath(); c.moveTo(20, 33); c.lineTo(36, 55); c.moveTo(36, 33); c.lineTo(20, 55); c.moveTo(164, 33); c.lineTo(180, 55); c.moveTo(180, 33); c.lineTo(164, 55); c.stroke();
        c.save(); c.translate(150, 86); c.rotate(-.35);
        c.fillStyle = '#6d4234'; c.fillRect(-48, -8, 30, 16);
        c.fillStyle = '#b8424e'; c.fillRect(-8, -8, 34, 16);
        c.strokeStyle = '#edc778'; c.beginPath(); c.moveTo(-18, 0); c.lineTo(-8, 0); c.stroke();
        c.restore();
        c.fillStyle = '#fff3cf'; c.font = 'bold 10px system-ui'; c.textAlign = 'center'; c.fillText('◀ ELF', 200, 18);
        c.restore();
      }
    },
    onStart: ({ difficulty }) => start(difficulty),
    onPause: () => { if (phase === 'play') { phase = 'pause'; active.clear(); } },
    onResume: () => { if (phase === 'pause') { phase = 'play'; frameAt = undefined; } },
    onRestart: () => { phase = 'idle'; reset(levelId); }
  });
} else {
  start('candy-cane-permit');
}
