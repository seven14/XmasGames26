// Grandma's Good Ornaments. Gameplay from the uploaded demo; see index.html.

import { profileFor } from '../../src/core/decay.js';
import { XAudio } from '../../src/core/audio.js';
import { FAMILY, drawPersonFront } from '../../src/art/people.js';

const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
const info = XG?.context || { decay: 0, settings: {} };
const look = profileFor(info.decay || 0, info.nativePolish);
const xa = new XAudio({ decay: look.decay, muted: !!info.settings?.muted, musicVolume: 0 });
const GRANDMA = FAMILY.find(p => p.id === 'grandma');

const byId = id => document.getElementById(id);
const canvas = byId('pit');
const ctx = canvas.getContext('2d');
const MODES = {
  helper:   { name: 'Grandma’s Little Helper', time: 65, count: 29, fakes: 4, mask: 800, cooldown: 1200, bonus: 75 },
  tinsel:   { name: 'Quit Rattling the Tinsel', time: 55, count: 40, fakes: 8, mask: 1350, cooldown: 1800, bonus: 110 },
  laundry:  { name: 'That’s the Good Laundry Basket', time: 45, count: 51, fakes: 13, mask: 2000, cooldown: 2400, bonus: 170 },
  'woke-grandma': { name: 'You Woke Grandma', time: 35, count: 62, fakes: 20, mask: 2800, cooldown: 3000, bonus: 245 }
};
const IDS = Object.keys(MODES);
// Naughty: 10 per missed toss (released above the pit but outside the basket), 150 at timeout.
const NAUGHTY = { perMiss: 10, timeout: 150, cap: 500 };
// Points are ★ list points: the best runs come to about 440, 590, 780 and 1000.
const POINTS = { bauble: 7, fake: 20, perSecond: 1.5 };
const bestPossible = m => Math.round((m.count - m.fakes + 2) * POINTS.bauble + m.fakes * POINTS.fake + m.bonus + m.time * POINTS.perSecond);
const palette = ['#b93841', '#ce8a38', '#25847d', '#4d66a2', '#a24c70', '#c3a35c', '#d4603b'];
const basket = { x: 326, y: 34, w: 136, h: 68 };
const W = 480, H = 474;
const random = (min, max) => min + Math.random() * (max - min);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

let modeId = 'helper', mode = MODES[modeId], pieces = [], pickle, held, flight, ripple, noise;
let score = 0, misses = 0, binned = 0, fakesBinned = 0, remaining = 0, maskedUntil = 0, nextJiggle = 0, nextHint = 0;
let state = 'idle';   // idle | play | pause | end
let clock = 0;        // game time in ms; stops while paused, so cooldowns and masks freeze too
let reduceMotion = !!info.settings?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
XG?.on('motion', r => { reduceMotion = r; });
XG?.on('mute', m => xa.setMuted(m));

const bestKey = () => 'grandmas-pickle-best-' + IDS.indexOf(modeId);
function getBest() { try { return Number(localStorage.getItem(bestKey())) || 0; } catch { return 0; } }
function say(speaker, message) { byId('speaker').textContent = speaker; byId('feedback').textContent = message; }
function naughty() { return Math.min(NAUGHTY.cap, misses * NAUGHTY.perMiss + (state === 'end' && remaining <= 0 ? NAUGHTY.timeout : 0)); }
function addPoints(points) {
  if (state !== 'play') return;   // no score changes after the round ends
  score += points;
  byId('score').textContent = score;
  if (score > getBest()) { try { localStorage.setItem(bestKey(), score); } catch {} byId('best').textContent = score; }
  XG?.emit('score', { nice: score, naughty: naughty() });
}
function tone(frequency, end, length, volume, type = 'sine', delay = 0, pan = 0) {
  const a = xa;
  if (!a.ctx || a.muted) return;
  const c = a.ctx, startAt = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(frequency, startAt);
  o.frequency.exponentialRampToValueAtTime(end, startAt + length);
  g.gain.setValueAtTime(.001, startAt);
  g.gain.exponentialRampToValueAtTime(volume, startAt + .015);
  g.gain.exponentialRampToValueAtTime(.001, startAt + length);
  o.connect(g);
  const out = a.fx || a.out || a.master || c.destination;
  if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(out); } else g.connect(out);
  o.start(startAt); o.stop(startAt + length);
}
function makePiece(x, y, kind = 'ball') {
  return { x, y, kind, r: kind === 'ball' ? random(19, 28) : 23, angle: random(-1, 1), color: palette[Math.floor(random(0, palette.length))], pattern: Math.floor(random(0, 3)) };
}
function populate() {
  const col = Math.floor(random(0, 7));
  const row = Math.floor(random(1, 5));
  const slots = Array.from({ length: mode.count }, (_, i) => i);
  for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(random(0, i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
  const fakeSlots = new Set(slots.slice(0, mode.fakes));
  pickle = makePiece(49 + col * 64, 186 + row * 49, 'real');
  pieces = [pickle];
  for (let i = 0; i < mode.count; i++) {
    const cell = i % 35;
    pieces.push(makePiece(49 + (cell % 7) * 64 + random(-10, 10), 186 + Math.floor(cell / 7) * 49 + random(-13, 13), fakeSlots.has(i) ? 'fake' : 'ball'));
  }
  // Two closely spaced ornaments hide the real pickle until the player digs here.
  pieces.push(makePiece(pickle.x - 10, pickle.y), makePiece(pickle.x + 11, pickle.y));
}
function start(id) {
  xa.unlock();
  modeId = MODES[id] ? id : 'helper'; mode = MODES[modeId];
  populate();
  held = flight = ripple = noise = null;
  score = 0; misses = 0; binned = 0; fakesBinned = 0;
  clock = 0; maskedUntil = nextJiggle = nextHint = 0;
  remaining = mode.time * 1000;
  state = 'play';
  byId('score').textContent = 0;
  byId('best').textContent = getBest();
  say('Grandma · from the couch', '“I put it someplace safe. That much I remember.”');
  XG?.newRun?.();
  XG?.emit('score', { nice: 0, naughty: 0 });
}
function finish(won) {
  if (state !== 'play') return;
  if (held) held.piece.dragging = false;
  held = null;
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  state = 'end';
  const result = {
    nice: score,
    naughty: naughty(),
    title: won ? 'The good pickle!' : 'Grandma checked the clock',
    summary: won ? 'Grandma will now wrap it in seventeen layers of tissue paper.' : 'The good pickle is still in there somewhere.',
    lines: [
      ['Outcome', won ? 'Found it' : 'Out of time'],
      ['★ Nice points', String(score)],
      ['Ornaments binned', String(binned)],
      ['Fake pickles binned', String(fakesBinned)],
      ['Missed tosses', String(misses)],
      ['Time left', seconds + ' s'],
      ['Best on this difficulty', String(Math.max(score, getBest()))]
    ],
    details: { gameId: 'grandmas-good-ornaments', difficulty: modeId, outcome: won ? 'found' : 'timeout', failed: !won,
      remainingMs: Math.round(remaining), bestPossible: bestPossible(mode) }
  };
  xa.cue(won ? 'success' : 'buzzer');
  XG?.end(result);
}
function squeak(piece) {
  maskedUntil = Math.max(maskedUntil, clock + mode.mask);
  noise = { x: piece.x, y: piece.y, end: maskedUntil };
  tone(620, 1450, .13, .15, 'triangle');
  tone(1100, 280, .19, .12, 'triangle', .09);
  say('SQUEAK!', 'That one’s fake. Wait for the squeak to fade before you jiggle the pit.');
}
function recover() {
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  addPoints(mode.bonus + Math.round(seconds * POINTS.perSecond));
  tone(530, 650, .18, .10, 'triangle');
  tone(790, 950, .3, .10, 'triangle', .13);
  finish(true);
}
byId('listen').onclick = () => {
  if (state !== 'play' || clock < nextJiggle) return;
  nextJiggle = clock + mode.cooldown;
  if (clock < maskedUntil) {
    say('From the pit', 'The squeak is still ringing. No ripple, no rattle until it fades.');
    tone(470, 245, .2, .1, 'triangle');
    return;
  }
  // Roll under nearby ornaments. The ripple and stereo rattle share the new location.
  pickle.x = clamp(pickle.x + random(-22, 22), 30, W - 30);
  pickle.y = clamp(pickle.y + random(-15, 15), 164, 414);
  ripple = { x: pickle.x, y: pickle.y, start: clock };
  const pan = clamp((pickle.x - W / 2) / (W / 2), -1, 1);
  for (let i = 0; i < 6; i++) tone(390 + i * 55, 190 + i * 22, .065, .09, 'triangle', i * .059, pan);
  say('From the pit', 'Clack-clack. Watch for the ripple where it rolled.');
};
byId('hint').onclick = () => {
  if (state !== 'play' || clock < nextHint) return;
  nextHint = clock + 3600;
  const side = pickle.x < 175 ? 'left' : pickle.x > 305 ? 'right' : 'middle';
  const depth = pickle.y < 285 ? 'toward the couch' : 'closer to your knees';
  const prefix = ['“Try', '“Did you even check', '“I’m sure it was'][Math.floor(random(0, 3))];
  const tail = [' Hand me my glasses while you’re there.”', ' And don’t touch the good ones.”', ' Your cousin found it in four seconds last year.”'][Math.floor(random(0, 3))];
  say('Grandma · from the couch', `${prefix} the ${side}, ${depth}.${tail}`);
};
function point(event) {
  const b = canvas.getBoundingClientRect();
  return { x: (event.clientX - b.left) * W / b.width, y: (event.clientY - b.top) * H / b.height };
}
function inBasket(p) { return p.x >= basket.x - 8 && p.x <= basket.x + basket.w + 5 && p.y >= basket.y - 11 && p.y <= basket.y + basket.h + 10; }
canvas.onpointerdown = event => {
  if (state !== 'play' || held || (event.pointerType === 'mouse' && event.button !== 0)) return;
  xa.unlock();
  const p = point(event);
  let piece;
  for (let i = pieces.length - 1; i >= 0; i--) { const c = pieces[i]; if (Math.hypot(c.x - p.x, c.y - p.y) < c.r + 3) { piece = c; break; } }
  if (!piece) return;
  canvas.setPointerCapture(event.pointerId);
  held = { piece, id: event.pointerId, start: p, current: p, moved: false };
};
canvas.onpointermove = event => {
  if (!held || event.pointerId !== held.id) return;
  held.current = point(event);
  held.moved ||= Math.hypot(held.current.x - held.start.x, held.current.y - held.start.y) > 9;
  held.piece.dragging = held.moved;
};
canvas.onpointercancel = event => { if (!held || event.pointerId !== held.id) return; held.piece.dragging = false; held = null; };
canvas.onpointerup = event => {
  if (!held || event.pointerId !== held.id) return;
  const { piece, moved } = held;
  const p = point(event);
  const wasDragged = moved || Math.hypot(p.x - held.start.x, p.y - held.start.y) > 9;
  held = null;
  piece.dragging = false;
  if (state !== 'play') return;
  if (piece === pickle) { recover(); return; }
  if (wasDragged && inBasket(p)) {
    pieces.splice(pieces.indexOf(piece), 1);
    flight = { piece, x: p.x, y: p.y, at: clock };
    const points = piece.kind === 'fake' ? POINTS.fake : POINTS.bauble;
    addPoints(points); binned++;
    pop = { x: basket.x + basket.w / 2, y: basket.y - 4, text: '+' + points, at: clock };
    if (piece.kind === 'fake') {
      fakesBinned++;
      squeak(piece);
      say('SQUEAK!', `+${points} · Fake pickle binned. The squeak is masking the roll cue.`);
    } else {
      tone(220, 90, .12, .11, 'triangle');
      say('Laundry basket', `+${points} · Clean toss.`);
    }
    return;
  }
  if (wasDragged && p.y < 150) {
    // Aimed at the basket and missed: it bounces back into the pit.
    misses++;
    say('Grandma · from the couch', '“That’s the good carpet, dear.” Missed toss, no points.');
    XG?.emit('score', { nice: score, naughty: naughty() });
  }
  if (wasDragged) { piece.x = clamp(p.x, 33, W - 33); piece.y = clamp(p.y, 159, 425); }
  else if (piece.kind === 'ball') say('From the pit', 'Drag shiny ornaments into the basket to clear a spot.');
  if (piece.kind === 'fake') squeak(piece);
};
let pop = null;

// ---------- drawing ----------
function rounded(x, y, w, h, r, fill) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); }
function ellipse(x, y, rx, ry, color) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = color; ctx.fill(); }
function ornament(piece, x = piece.x, y = piece.y, scale = 1) {
  ctx.save();
  ctx.translate(x, y); ctx.scale(scale, scale); ctx.rotate(piece.angle);
  const r = piece.r;
  ellipse(3, 8, r + 1, r * .84, '#160f12a0');
  if (piece.kind !== 'ball') {
    // Real and fake pickles look the same: you learn which by checking.
    ctx.rotate(-.42);
    let green = '#65933c';
    if (look.shading) { green = ctx.createLinearGradient(-13, -15, 14, 18); green.addColorStop(0, '#a6cc58'); green.addColorStop(.45, '#65933c'); green.addColorStop(1, '#30492b'); }
    rounded(-13, -23, 26, 46, 12, green);
    ctx.strokeStyle = '#1d2b16'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.roundRect(-13, -23, 26, 46, 12); ctx.stroke();
    for (let i = 0; i < 8; i++) ellipse(Math.sin(i * 2.4) * 8, -17 + i * 5, 2.4, 2.5, i % 2 ? '#a4bb54' : '#3d6936');
    rounded(-5, -26, 10, 5, 2, '#d7b678');
  } else {
    rounded(-6, -r - 5, 12, 9, 2, '#d2ae72');
    let glass = piece.color;
    if (look.shading) { glass = ctx.createRadialGradient(-r * .35, -r * .45, 1, 3, 5, r * 1.1); glass.addColorStop(0, '#fff4ce'); glass.addColorStop(.30, piece.color); glass.addColorStop(.8, piece.color); glass.addColorStop(1, '#281923'); }
    ellipse(0, 0, r, r, glass);
    ctx.strokeStyle = '#1d1318'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, r - 1, r - 1, 0, 0, Math.PI * 2); ctx.clip();
    // Pattern carries the difference, not colour: bands, dots or swirls.
    if (piece.pattern === 0) {
      ctx.strokeStyle = '#ffe7a6c0'; ctx.lineWidth = 2.5;
      for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(-r, i * 7); ctx.quadraticCurveTo(0, i * 7 + 12, r, i * 7); ctx.stroke(); }
    } else if (piece.pattern === 1) {
      for (let i = 0; i < 9; i++) ellipse(Math.sin(i * 8) * r * .8, Math.cos(i * 7) * r * .75, 2, 2, '#ffecc3e0');
    } else {
      ctx.strokeStyle = '#ffe7a6a0'; ctx.lineWidth = 2;
      for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * 7, -r); ctx.quadraticCurveTo(i * 9 + 8, 0, i * 7, r); ctx.stroke(); }
    }
    ellipse(-r * .42, -r * .48, r * .23, r * .11, '#fff9db9c');
  }
  ctx.restore();
}
function backdrop(t) {
  let wall = '#21342d';
  if (look.shading) { wall = ctx.createLinearGradient(0, 0, 0, H); wall.addColorStop(0, '#283d34'); wall.addColorStop(.27, '#21342d'); wall.addColorStop(1, '#421f25'); }
  ctx.fillStyle = wall; ctx.fillRect(0, 0, W, H);
  // wallpaper with little holly diamonds
  ctx.fillStyle = '#f5d3a214';
  for (let x = 12; x < W; x += 28) for (let y = 10; y < 128; y += 28) { ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 4, y); ctx.fill(); }
  // Wingback couch, Grandma reading (never looks up)
  rounded(25, 30, 208, 80, 23, '#261d23');
  rounded(30, 26, 194, 73, 22, '#713e43');
  ctx.strokeStyle = '#4a2328'; ctx.lineWidth = 2; for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(30 + k * 48, 32); ctx.lineTo(30 + k * 48, 74); ctx.stroke(); }
  rounded(30, 76, 194, 33, 9, '#8a4e50');
  rounded(23, 64, 26, 47, 10, '#a3625f');
  rounded(208, 64, 27, 47, 10, '#a3625f');
  drawPersonFront(ctx, 115, 108, 74, GRANDMA, { blink: true, mood: 'smile' });
  // the book she is reading, held up in front
  ctx.save(); ctx.translate(115, 88); ctx.rotate(reduceMotion ? 0 : Math.sin(t / 1400) * .03);
  rounded(-24, -10, 48, 22, 3, '#7a2f3a'); rounded(-22, -8, 21, 18, 2, '#f6eed6'); rounded(1, -8, 21, 18, 2, '#f6eed6');
  ctx.fillStyle = '#b9945a'; ctx.fillRect(-1, -10, 2, 22);
  ctx.restore();
  ctx.font = '800 10px system-ui'; ctx.fillStyle = '#ffe4b6'; ctx.textAlign = 'center'; ctx.fillText('GRANDMA', 128, 124);
  // the laundry basket: woven, labelled, outlined when you are over it
  const { x, y, w, h } = basket;
  rounded(x, y, w, h, 15, '#6d492d');
  rounded(x + 11, y + 12, w - 22, h - 19, 11, '#2b211a');
  ctx.strokeStyle = '#ca9a5b'; ctx.lineWidth = 3;
  for (let i = 1; i < 10; i++) { ctx.beginPath(); ctx.moveTo(x + i * w / 10, y + 8); ctx.lineTo(x + i * w / 10, y + h - 6); ctx.stroke(); }
  for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x + 5, y + i * h / 5); ctx.lineTo(x + w - 5, y + i * h / 5); ctx.stroke(); }
  rounded(x - 4, y - 3, w + 8, 10, 5, '#d0a369');
  // the pit
  rounded(9, 139, 462, 306, 29, '#9b6252');
  rounded(15, 145, 450, 294, 25, '#48272e');
  rounded(23, 153, 434, 278, 22, '#271b24');
  ctx.strokeStyle = '#f8cd872a'; ctx.lineWidth = 2;
  ctx.setLineDash([4, 5]); ctx.strokeRect(29, 159, 422, 266); ctx.setLineDash([]);
}
let lastNow = performance.now();
function render(now) {
  const dt = Math.min(100, now - lastNow); lastNow = now;
  const width = Math.round(canvas.clientWidth * devicePixelRatio);
  const height = Math.round(canvas.clientHeight * devicePixelRatio);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  ctx.setTransform(width / W, 0, 0, height / H, 0, 0);
  if (state === 'play') {
    clock += dt; remaining = Math.max(0, remaining - dt);
    const secs = Math.ceil(remaining / 1000);
    const low = secs <= 10;
    byId('clock-box').classList.toggle('low', low);
    byId('clock').textContent = (low ? '⏰ ' : '') + secs + 's';
    if (remaining <= 0) finish(false);
  }
  byId('listen').disabled = state !== 'play' || clock < nextJiggle;
  byId('hint').disabled = state !== 'play' || clock < nextHint;
  backdrop(now);
  for (const item of pieces) if (!item.dragging) ornament(item);
  if (ripple && clock - ripple.start < 950 && clock >= maskedUntil) {
    const phase = (clock - ripple.start) / 950;
    ctx.strokeStyle = `rgba(255,236,170,${1 - phase})`; ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(ripple.x, ripple.y, 10 + phase * 36 + i * 9, 0, Math.PI * 2); ctx.stroke(); }
  }
  if (noise && clock < noise.end) {
    ctx.save();
    ctx.globalAlpha = clamp((noise.end - clock) / 400, 0, 1);
    const nx = clamp(noise.x, 54, W - 54);
    ctx.fillStyle = '#fff3cb'; ctx.strokeStyle = '#2b1d18'; ctx.lineWidth = 2;
    ctx.beginPath(); for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2, r = k % 2 ? 13 : 20; ctx.lineTo(nx + Math.cos(a) * r * 2.4, noise.y - 34 + Math.sin(a) * r * .8); } ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2b1d18'; ctx.textAlign = 'center'; ctx.font = '900 13px system-ui';
    ctx.fillText('SQUEAK!', nx, noise.y - 29);
    ctx.restore();
  }
  if (flight) {
    const phase = (clock - flight.at) / 320;
    if (phase >= 1) flight = null;
    else ornament(flight.piece, flight.x + (basket.x + basket.w / 2 - flight.x) * phase, flight.y + (basket.y + basket.h / 2 - flight.y) * phase - Math.sin(phase * Math.PI) * 30, 1 - phase * .75);
  }
  if (pop && clock - pop.at < 900) {
    ctx.globalAlpha = 1 - (clock - pop.at) / 900;
    ctx.fillStyle = '#ffe09b'; ctx.font = '900 18px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(pop.text, pop.x, pop.y - (clock - pop.at) / 40);
    ctx.globalAlpha = 1;
  }
  if (held?.moved) {
    if (inBasket(held.current)) {
      ctx.strokeStyle = '#fff6e2'; ctx.lineWidth = 4; ctx.setLineDash([8, 5]);
      ctx.strokeRect(basket.x - 5, basket.y - 5, basket.w + 10, basket.h + 10); ctx.setLineDash([]);
      ctx.fillStyle = '#fff6e2'; ctx.font = '900 11px system-ui'; ctx.textAlign = 'center'; ctx.fillText('DROP!', basket.x + basket.w / 2, basket.y + basket.h + 20);
    }
    ornament(held.piece, held.current.x, held.current.y, 1.17);
  }
  if (state === 'pause') { ctx.fillStyle = '#0b1a14aa'; ctx.fillRect(0, 0, W, H); ctx.fillStyle = '#fff4db'; ctx.font = '800 22px system-ui'; ctx.textAlign = 'center'; ctx.fillText('PAUSED', W / 2, H / 2); }
  requestAnimationFrame(render);
}
populate();
byId('best').textContent = getBest();
requestAnimationFrame(render);

if (framed) {
  XG.frame({
    title: 'Grandma’s Good Ornaments',
    pitch: 'Grandma’s good pickle ornament is somewhere in the pit. The fakes squeak. The real one rolls with a soft rattle.',
    difficulties: IDS.map(id => ({ id, label: `${MODES[id].name} · ${MODES[id].time} s · ${MODES[id].fakes} fakes` })),
    difficulty: 'helper',
    howTo: {
      steps: [
        'Tap a pickle to check it. The real one ends the round. Fakes squeak.',
        `Drag ornaments into the laundry basket for points: ${POINTS.bauble} per bauble, ${POINTS.fake} per fake pickle.`,
        'Jiggle the pit: the real pickle rolls, with a rattle and a ring of ripples where it landed.',
        'A squeak drowns out the rattle and hides the ripple for a moment. Wait it out or keep digging.',
        'Ask Grandma for a rough idea of where to look.',
        `Finding the real pickle adds a bonus and ${POINTS.perSecond} points per second left. Naughty: 10 per toss that misses the basket, 150 if time runs out.`
      ],
      phone: 'Drag with one finger. Release over the basket to bin it.',
      desktop: 'Click and drag with the mouse. Esc opens the Menu, which pauses the clock.',
      example(c, w, h) {
        const s = Math.min(w / 220, h / 120);
        c.save(); c.translate((w - 220 * s) / 2, (h - 120 * s) / 2); c.scale(s, s);
        c.fillStyle = '#271b24'; c.fillRect(0, 0, 220, 120);
        c.fillStyle = '#65933c'; c.beginPath(); c.roundRect(150, 40, 22, 40, 10); c.fill();
        c.fillStyle = '#fff3cb'; c.font = '900 12px system-ui'; c.fillText('SQUEAK!', 140, 30);
        for (const [x, y, col] of [[50, 60, '#b93841'], [90, 75, '#4d66a2'], [70, 95, '#c3a35c']]) { c.fillStyle = col; c.beginPath(); c.arc(x, y, 18, 0, Math.PI * 2); c.fill(); }
        c.restore();
      }
    },
    onStart: ({ difficulty }) => start(difficulty),
    onPause: () => { if (state === 'play') state = 'pause'; },
    onResume: () => { if (state === 'pause') { state = 'play'; lastNow = performance.now(); } },
    onRestart: () => { state = 'idle'; populate(); }
  });
} else {
  start('helper');
}
