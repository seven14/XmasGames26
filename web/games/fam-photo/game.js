// Family Photo Hostage. Gameplay from the uploaded demo; see index.html.

import { profileFor } from '../../src/core/decay.js';
import { XAudio } from '../../src/core/audio.js';
import { FAMILY, sweater } from '../../src/art/people.js';
import { castName } from '../../src/core/cast.js';

const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
const info = XG?.context || { decay: 0, settings: {} };
const look = profileFor(info.decay || 0, info.nativePolish);
const xa = new XAudio({ decay: look.decay, muted: !!info.settings?.muted, musicVolume: 0 });
XG?.on('mute', m => xa.setMuted(m));

const el = id => document.getElementById(id);
const room = el('room'), photo = el('photo'), ctx = room.getContext('2d');
const frame = { x: 56, y: 115, w: 448, h: 286 };
const spots = [[130, 377], [207, 374], [286, 350], [367, 372], [446, 378]];
const fam = id => FAMILY.find(p => p.id === id);
// The photo aunt and the cookie cousin are the story's family cast (cast.js):
// the real names if the storybook fetched them, else stand-ins.
const AUNT = 'Aunt ' + castName('photo'), COUSIN = castName('cookie');
const isCookieCousin = p => p.who?.id === 'cousin-max';
const cast = [
  { name: 'Grandpa', x: 122, y: 498, who: fam('grandpa') },
  { name: AUNT, x: 280, y: 346, who: fam('aunt-carol') },
  { name: 'Cousin ' + COUSIN, x: 437, y: 489, who: fam('cousin-max') },
  { name: 'Grandma', x: 403, y: 343, who: fam('grandma') },
  { name: 'Biscuit', x: 293, y: 483, who: null, shirt: '#c57f43' }
];
const MODES = {
  first: { label: 'First Take', idle: [14, 17], act: [6, 10], hold: 6, parallel: 1, weight: 0.4, hint: 'One distraction at a time. Tap someone to buy six quiet seconds.' },
  christmas: { label: 'Christmas Card', idle: [8, 13], act: [3, 7], hold: 3, parallel: 1, reactions: true, weight: 0.6, hint: 'Expect turned backs, missing relatives, and a stolen chair.' },
  more: { label: 'One More', idle: [5, 8], act: [2.5, 5], hold: 2.5, parallel: 2, reactions: true, looseProps: true, photobombs: true, weight: 0.8, hint: 'Two can wander at once. Dropped props stay in play.' },
  leaving: { label: 'We’re Leaving', idle: [3, 5], act: [1.8, 4], hold: 2, parallel: 2, reactions: true, looseProps: true, photobombs: true, chain: true, weight: 0.95, hint: 'Watch for the ! above anyone about to move or turn.' }
};
const IDS = Object.keys(MODES);
// Naughty: 40 per hidden or turned face in the photo you keep, 100 per retake.
const NAUGHTY = { perFace: 40, retake: 100, cap: 500 };
// Points are ★ list points. Each part of the photo is worth its base value
// times the difficulty's weight, so the best photo is about 420, 630, 840 or 1000.
const BASE = { frame: 500, face: 40, forward: 20, sleigh: 250 };
const worth = part => Math.round(BASE[part] * (mode?.weight ?? 1));
const BEST_BASE = BASE.frame + 5 * BASE.face + 5 * BASE.forward + BASE.sleigh;
let modeId = 'christmas', mode = MODES[modeId];
const olive = '#363d32', ink = '#2d2522';
const chair = { x: 444, y: 349 };
const props = [
  { name: 'a gift', x: 198, y: 292, color: '#bd594e', mark: 'bow' },
  { name: 'a cookie tin', x: 223, y: 292, color: '#527c69', mark: 'dots' },
  { name: 'a Christmas card', x: 247, y: 292, color: '#e2b765', mark: 'star' }
];
const propHomes = props.map(({ x, y }) => ({ x, y }));
let people, moves, chairTaken, reactions, drag, serial = 0, retakes = 0, shot = null;
let time = 0, lastFrame, flyby, nextFlyby, warning, badgeEarned = false;
let sibling = null, nextSibling, siblingPress = null;
let state = 'idle';   // idle | play | pause | review | end
const range = (min, max) => min + Math.random() * (max - min);
let reduced = !!info.settings?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
XG?.on('motion', r => { reduced = r; });

function propArt(c, prop) {
  rect(c, -12, -11, 24, 22, prop.color, 3);
  if (prop.mark === 'dots') { for (const [x, y] of [[-6, -5], [6, -5], [0, 4], [-6, 6], [6, 6]]) oval(c, x, y, 2, 2, '#f8dca0'); return; }
  if (prop.mark === 'star') { label(c, '★', 0, 1, 14, '#7a3b2a', 'center'); return; }
  line(c, [[-11, 0], [11, 0]], '#f8dca0', 2);
  line(c, [[0, -10], [0, 10]], '#f8dca0', 2);
}
for (const [i, member] of cast.entries()) el('person').add(new Option(member.name, i));
function rect(c, x, y, w, h, color, r = 0) { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }
function oval(c, x, y, rx, ry, color) { c.fillStyle = color; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); }
function line(c, points, color, width = 2) {
  c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
  points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke();
}
function label(c, str, x, y, size, color, align = 'left') {
  c.fillStyle = color; c.font = '800 ' + size + 'px system-ui'; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(str, x, y);
}
function scene(c) {
  const wall = c.createLinearGradient(0, 0, 0, 360);
  wall.addColorStop(0, '#713d40'); wall.addColorStop(1, '#4b2e35');
  rect(c, 0, 0, 560, 346, wall);
  // wallpaper: thin stripes plus a small diamond motif
  for (let x = 8; x < 560; x += 29) { rect(c, x, 0, 2, 345, '#ffffff0c'); rect(c, x + 6, 0, 8, 345, '#21101a12'); }
  for (let y = 24; y < 330; y += 46) for (let x = 22 + (y / 46 % 2) * 14; x < 560; x += 29) { c.fillStyle = '#f4d9a614'; c.beginPath(); c.moveTo(x, y - 4); c.lineTo(x + 3, y); c.lineTo(x, y + 4); c.lineTo(x - 3, y); c.fill(); }
  rect(c, 0, 340, 560, 13, '#382527'); rect(c, 0, 353, 560, 167, '#93654f');
  for (let i = 0; i < 13; i++) line(c, [[280 + (i - 6) * 43, 353], [280 + (i - 6) * 94, 520]], '#5b4035', 2);
  for (const y of [370, 398, 447, 508]) rect(c, 0, y, 560, 2, '#775041');
  oval(c, 280, 377, 218, 42, '#6a3940'); oval(c, 280, 377, 208, 36, '#c18b6c'); oval(c, 280, 377, 198, 31, '#85464c');
  c.save(); c.setLineDash([6, 6]); c.strokeStyle = '#f4d9a655'; c.lineWidth = 2; c.beginPath(); c.ellipse(280, 377, 180, 25, 0, 0, Math.PI * 2); c.stroke(); c.restore();
  rect(c, 188, 129, 184, 133, '#2d252b', 6); rect(c, 195, 135, 170, 120, '#243b4a', 3);
  oval(c, 310, 157, 13, 13, '#efcc92'); oval(c, 316, 153, 12, 12, '#243b4a');
  for (let i = 0; i < 31; i++) oval(c, 199 + (i * 37) % 161, 140 + (i * 23) % 98, 1.3, 1.3, '#f4e1c2');
  if (flyby !== null) {
    c.save(); c.beginPath(); c.rect(196, 136, 168, 113); c.clip();
    c.translate(172 + (time - flyby) * 47, 169 + 3 * Math.sin(time * 3));
    oval(c, 1, 1, 16, 15, '#fbd28b28');
    line(c, [[-20, 6], [-15, 10], [0, 10], [6, 6]], '#ffcd80', 2);
    rect(c, -17, -2, 20, 8, '#d66558', 3); oval(c, -7, -6, 5, 6, '#e87a63');
    oval(c, -6, -12, 3, 3, '#ffe1b0');
    for (const x of [12, 24]) {
      oval(c, x, 0, 5, 2.7, '#f5c488'); oval(c, x + 5, -3, 2, 2.5, '#f5c488');
      line(c, [[x - 3, 2], [x - 6, 5]], '#f5c488', 1);
      line(c, [[x + 4, 3], [x + 1, 6]], '#f5c488', 1);
      line(c, [[x + 5, -4], [x + 3, -8], [x + 7, -8]], '#f5c488', 1);
    }
    c.restore();
  }
  oval(c, 279, 251, 82, 23, '#8ea7ab'); rect(c, 276, 136, 7, 118, '#49383a'); rect(c, 195, 196, 170, 7, '#49383a');
  rect(c, 188, 250, 184, 9, '#af7661', 3);
  line(c, [[0, 68], [69, 92], [143, 106], [215, 112], [280, 115], [350, 111], [423, 102], [497, 90], [560, 67]], olive, 4);
  for (let i = 0; i < 17; i++) {
    const x = i * 35, y = 113 - 46 * ((x - 280) / 280) ** 2;
    oval(c, x, y + 6, 3.6, 5.1, ['#ffce76', '#f79485', '#a4cda1'][i % 3]);
    oval(c, x - 1, y + 4, 1, 1.4, '#ffffffaa');
  }
  rect(c, 99, 297, 19, 39, '#6c4638');
  for (let i = 0; i < 4; i++) {
    const y = 153 + i * 36, w = 24 + i * 13;
    c.fillStyle = ['#2c5d4b', '#2a5845', '#285742', '#244d3d'][i]; c.beginPath();
    c.moveTo(109, y - 28); c.lineTo(109 - w, y + 40); c.quadraticCurveTo(109, y + 47, 109 + w, y + 40); c.fill();
    for (let j = 0; j < 4; j++) oval(c, 109 + (j - 1.5) * w / 2, y + 26 + (j % 2) * 7, 3.5, 4, ['#edb866', '#d77968', '#e6dfbc'][(j + i) % 3]);
  }
  label(c, '★', 109, 124, 24, '#f7ca76', 'center');
  for (const [x, y, w, h, col] of [[64, 314, 33, 24, '#c06958'], [125, 311, 36, 29, '#cc9a55'], [147, 325, 24, 19, '#698d73']]) {
    rect(c, x, y, w, h, col, 3); rect(c, x + w * .5 - 2, y, 4, h, '#ead2a1'); rect(c, x, y + 6, w, 4, '#ead2a1');
  }
  rect(c, 182, 301, 79, 9, '#9b634a', 4); rect(c, 188, 309, 5, 25, '#523d32', 2); rect(c, 251, 309, 5, 25, '#523d32', 2);
  for (const prop of props) {
    if (people.some(p => p.prop === prop)) continue;
    c.save(); c.translate(prop.x, prop.y); propArt(c, prop); c.restore();
  }
  rect(c, 415, 248, 58, 79, '#573929', 10); rect(c, 420, 253, 48, 60, '#bd7e53', 8); rect(c, 417, 314, 7, 38, '#563624');
  rect(c, 464, 314, 7, 38, '#563624'); rect(c, 409, 309, 70, 17, '#a05b47', 7);
  for (let x = 426; x < 464; x += 10) line(c, [[x, 259], [x, 307]], '#a96d47', 2);   // tufted chair back
}
function limb(c, x, y, upper, lower, a, b, color, w, tip, shoe = false) {
  c.save(); c.translate(x, y); c.rotate(a);
  rect(c, -w / 2, -3, w, upper + 6, color, 4);
  oval(c, 0, 1, 2.4, 2.4, '#e6bb83');
  c.translate(0, upper); c.rotate(b);
  rect(c, -w / 2, -3, w, lower + 6, color, 4);
  oval(c, 0, 0, 2.4, 2.4, '#e6bb83');
  if (shoe) rect(c, -7, lower - 2, 15, 7, tip, 3);
  else oval(c, 0, lower, 5, 6, tip);
  c.restore();
}
function character(c, p) {
  c.save(); c.translate(p.x, p.y);
  const dog = !p.who, max = isCookieCousin(p), who = p.who;
  oval(c, 0, -2, dog ? 34 : 28, 7, '#261a1a62');
  const beat = reduced ? 0 : Math.sin(time * (p.target ? 12 : 4) + p.phase);
  const swing = p.target ? .42 : .10;
  if (dog) {
    if (p.seated) c.translate(0, -27);
    for (const side of [-1, 1]) limb(c, side * 17, -19, 9, 9, side * beat * swing, -side * beat * .2, '#aa683b', 9, '#925632', true);
    line(c, [[25, -20], [35, -29], [36 + beat * 6, -39]], '#a26136', 8);
    oval(c, 9, -18, 28, 16, p.shirt);
    // a tartan dog coat so Biscuit reads in greyscale too
    c.save(); c.beginPath(); c.ellipse(9, -18, 22, 12, 0, 0, Math.PI * 2); c.clip();
    for (let x = -16; x < 34; x += 8) line(c, [[x, -32], [x, -4]], '#7a3b2a88', 2);
    for (let y = -30; y < -4; y += 8) line(c, [[-14, y], [32, y]], '#7a3b2a88', 2);
    c.restore();
    c.translate(-15, -40); c.rotate(beat * .14);
    oval(c, 0, 0, 19, 19, '#dd9658'); oval(c, -12, -4, 8, 15, '#925632'); oval(c, 13, -7, 7, 14, '#925632');
    if (!p.turned) {
      oval(c, 0, 9, 13, 8, '#f2c78e'); oval(c, -1, 6, 4, 3, ink);
      oval(c, -7, -3, 2, 2, ink); oval(c, 6, -3, 2, 2, ink);
      if (p.mood === 'Tongue out') rect(c, -4, 11, 6, 11, '#ea8994', 3);
    }
    c.restore(); return;
  }
  if (max) c.scale(.88, .85);
  const seat = p.seated ? 12 : 0;
  for (const side of [-1, 1]) {
    limb(c, side * 12, -43 + seat, 19, 18,
      p.seated ? side * .75 : side * beat * swing, p.seated ? -side * .65 : -side * beat * swing * .65, '#374844', 14, '#302c2c', true);
  }
  c.translate(0, seat); c.rotate(beat * .055);
  const turn = p.turned;
  // sweater body with the family pattern, trim at the hem
  c.beginPath(); c.roundRect(-27, -75, 54, 47, 10); sweater(c, who, 0, -51, 30, 26, 1.1);
  rect(c, -27, -34, 54, 6, who.trim, 3);
  for (const side of [-1, 1]) {
    const raised = p.mood === 'Jazz hands';
    const holding = p.prop && side === -1 && !turn;
    const upper = holding ? -.65 : side * ((raised ? -.87 : -.32) + beat * swing);
    const lower = holding ? -2.03 : side * (raised ? -1.05 : .15 + beat * .26);
    limb(c, side * 23, -67, 17, 19, upper, lower, who.sweater, 12, who.skin);
  }
  const confused = time < p.confusedUntil;
  const tilt = confused ? -.17 : p.mood === 'Head tilt' ? .28 : 0;
  c.save(); c.translate(0, -91); c.rotate(tilt + beat * .07);
  if (who.hairStyle === 'bun') oval(c, 0, -29, 11, 9, who.hair);
  if (who.hairStyle === 'spiky') for (const x of [-14, -5, 5, 14]) { c.fillStyle = who.hair; c.beginPath(); c.moveTo(x - 6, -20); c.lineTo(x, -34); c.lineTo(x + 6, -20); c.fill(); }
  oval(c, 0, -3, 25, 27, who.hair); oval(c, -22, 2, 6, 7, who.skin); oval(c, 22, 2, 6, 7, who.skin);
  if (turn) {
    // back of the head: a collar and a hair whorl make "facing away" obvious
    line(c, [[-8, -6], [0, -12], [8, -6]], '#00000033', 2);
    oval(c, 0, -4, 4, 4, '#00000022');
  } else {
    oval(c, 0, 4, 22, 24, who.skin);
    if (p.name === 'Grandpa') { oval(c, 0, 17, 19, 13, '#ece3d3'); oval(c, 0, 12, 13, 5, '#f4e8d6'); }
    else { oval(c, -10, -18, 16, 8, who.hair); oval(c, 12, -17, 13, 7, who.hair); }
    for (const x of [-9, 9]) {
      if (confused) {
        oval(c, x, 2, 3, 4, ink);
        const brow = x < 0 ? -8 : -12;
        line(c, [[x - 4, brow], [x + 4, brow + (x < 0 ? -2 : 2)]], ink, 2);
      } else if (p.mood === 'Blinking' || (!reduced && Math.sin(time * 1.8 + p.phase) > .996)) line(c, [[x - 4, 2], [x + 4, 2]], ink, 2);
      else { oval(c, x, 2, 3, 4, ink); oval(c, x + 1, 1, 1, 1, '#fff8e2'); }
      if (who.glasses) { c.strokeStyle = '#6e3b42'; c.lineWidth = 2; c.strokeRect(x - 6, -4, 12, 11); }
    }
    if (confused) line(c, [[-6, 17], [-1, 15], [4, 17]], ink, 2);
    else if (p.mood === 'Yelling') oval(c, 0, 16, 6, 8, ink);
    else if (p.mood === 'Tongue out') { oval(c, 0, 16, 7, 5, ink); rect(c, -3, 16, 6, 9, '#ea8994', 3); }
    else line(c, [[-5, 15], [0, 18], [5, 15]], ink, 2);
  }
  c.restore();
  if (p.prop && !turn) { c.save(); c.translate(-2, -86); c.scale(1.45, 1.42); propArt(c, p.prop); c.restore(); }
  c.restore();
}
function inside(p) {
  const dog = !p.who, max = isCookieCousin(p);
  const left = dog ? 36 : max ? 37 : 42, right = dog ? 43 : left, height = dog ? 61 : max ? 105 : 122;
  return p.x - left >= frame.x && p.x + right <= frame.x + frame.w && p.y - height >= frame.y && p.y + 3 <= frame.y + frame.h;
}
function nudge(p, x, y) { p.x = Math.max(43, Math.min(517, x)); p.y = Math.max(126, Math.min(511, y)); }
function siblingPosition() {
  if (!sibling) return null;
  const elapsed = time - sibling.start;
  const rise = reduced ? 1 : Math.min(1, elapsed / .35, (sibling.end - time) / .35);
  return { x: 280, y: 240 + 360 * (1 - Math.max(0, rise)) };
}
function siblingCovers(position, x, y) {
  if (!position) return false;
  const dx = x - position.x, dy = y - position.y;
  return (dx / 172) ** 2 + (dy / 142) ** 2 <= 1 || (dx / 222) ** 2 + ((dy - 160) / 131) ** 2 <= 1;
}
function drawSibling(c, position) {
  c.save(); c.translate(position.x, position.y);
  // reindeer-print pyjamas
  c.beginPath(); c.ellipse(0, 160, 222, 131, 0, 0, Math.PI * 2);
  sweater(c, { sweater: '#793b76', trim: '#f4d9a6', pattern: 'dots' }, 0, 160, 222, 131, 3);
  oval(c, 0, 141, 53, 46, '#b97b61');
  oval(c, 0, 0, 172, 142, '#54342c');
  oval(c, -156, 18, 25, 33, '#d99875'); oval(c, 156, 18, 25, 33, '#d99875');
  oval(c, 0, 14, 155, 127, '#e0a17b');
  oval(c, -64, -91, 87, 43, '#54342c'); oval(c, 58, -96, 87, 39, '#54342c');
  for (const side of [-1, 1]) {
    const x = 54 * side;
    line(c, [[x - 16, -25], [x + 14, -31]], ink, 7);
    oval(c, x, 2, 19, 24, '#fff0d4'); oval(c, x + 4, 6, 9, 13, ink);
    oval(c, 104 * side, 45, 22, 9, '#d5896d');
  }
  oval(c, 0, 58, 59, 34, ink); rect(c, -40, 40, 80, 14, '#fff0d4', 6);
  oval(c, 8, 80, 30, 14, '#e37487');
  c.restore();
}
function sleighVisible(position) {
  if (flyby === null) return false;
  const x = 172 + (time - flyby) * 47;
  return x >= 216 && x <= 333 && !siblingCovers(position, x, 169 + 3 * Math.sin(time * 3));
}
function plate(c, text, x, y, ok) {
  c.font = '800 12px system-ui';
  const w = c.measureText(text).width + 16, l = Math.max(w / 2, Math.min(560 - w / 2, x));
  rect(c, l - w / 2, y - 10, w, 20, ok ? '#fff0d4' : '#242b26ed', 6);
  if (!ok) { c.save(); c.setLineDash([4, 3]); c.strokeStyle = '#ffe1b3'; c.lineWidth = 1.5; c.beginPath(); c.roundRect(l - w / 2, y - 10, w, 20, 6); c.stroke(); c.restore(); }
  label(c, text, l, y, 12, ok ? '#1f2a24' : '#ffe1b3', 'center');
}
function render(c, capture = false) {
  c.save();
  if (capture) c.translate(-frame.x, -frame.y);
  scene(c);
  const order = [...people].sort((a, b) => a.y - b.y);
  for (const p of order) if (capture || drag?.p !== p) character(c, p);
  if (drag && !capture) character(c, drag.p);
  const foreground = siblingPosition();
  if (foreground) drawSibling(c, foreground);
  if (!capture) {
    c.fillStyle = '#10192068'; c.beginPath(); c.rect(0, 0, 560, 520); c.rect(frame.x, frame.y, frame.w, frame.h); c.fill('evenodd');
    const { x, y, w, h } = frame;
    for (const [px, py, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      line(c, [[px, py + dy * 19], [px, py], [px + dx * 19, py]], '#fff0d4', 3);
    }
    if (warning || sleighVisible(foreground)) label(c, warning ? '🔔 BELLS OUTSIDE…' : '🛷 SLEIGH IN FRAME!', x + w, y - 14, 12, '#ffdfae', 'right');
    if (foreground) label(c, 'TAP THE PHOTOBOMBER TO SHOO', x + w, y + h + 17, 12, '#ffdfae', 'right');
    label(c, '●  VIEWFINDER', x + 1, y - 14, 12, '#ffdfae');
    for (const p of people) {
      const py = p.y - (!p.who ? (p.seated ? 94 : 70) : (isCookieCousin(p) ? 109 : 128) - (p.seated ? 10 : 0));
      if (siblingCovers(foreground, p.x, py)) continue;
      const ok = inside(p);
      plate(c, (p.leaveAt || p.turnAt ? '! ' : '') + (ok ? '✓ ' : '✗ ') + p.name, p.x, py, ok);
    }
    if (state === 'pause') { c.fillStyle = '#0b1a14aa'; c.fillRect(0, 0, 560, 520); label(c, 'PAUSED', 280, 260, 26, '#fff4db', 'center'); }
  }
  c.restore();
}
function countText() { return people.filter(inside).length + ' / ' + people.length + ' in frame'; }
function update(message) {
  el('count').textContent = countText();
  if (message) el('report').textContent = message;
  el('shoo').disabled = !sibling;
  render(ctx);
}
function reset() {
  props.forEach((prop, i) => Object.assign(prop, propHomes[i]));
  people = cast.map((p, i) => ({ ...p, mood: '', phase: i * 1.5, seated: false, turned: false, prop: null, confusedUntil: 0,
    idleAt: time + range(...mode.idle), actAt: time + range(...mode.act), target: null, leaveAt: 0, turnAt: 0 }));
  moves = 0; chairTaken = false; reactions = new Set(); drag = null;
  flyby = null; warning = false; nextFlyby = time + range(7, 12);
  sibling = null; siblingPress = null; nextSibling = mode.photobombs ? time + range(15, 20) : Infinity;
  update(AUNT + ' and Grandma are ready. The rest of the family has other plans. ' + mode.hint);
}
function react(p) {
  moves++;
  const dog = people[4], aunt = people[1], max = people[2], grandma = people[3];
  if (p === people[0] && !chairTaken) {
    chairTaken = true;
    if (!people.some(member => member.seated)) {
      sit(dog); if (mode.reactions) dog.mood = 'Tongue out';
      update('Grandpa moved. Biscuit stole his chair.'); return;
    }
  }
  if (!mode.reactions) { update(p.name + ' is back in position.'); return; }
  if (!mode.chain && moves >= 2 && p !== aunt && inside(aunt) && !reactions.has('aunt')) {
    reactions.add('aunt'); aunt.seated = false; nudge(aunt, 255, 486); aunt.mood = 'Jazz hands';
    update(AUNT + ' stepped out to tell everyone where to stand.'); return;
  }
  if (!mode.chain && moves >= 4 && p !== max && inside(max) && !reactions.has('max')) {
    reactions.add('max'); max.seated = false; nudge(max, 478, 474); max.mood = 'Head tilt';
    update(COUSIN + ' spotted an unguarded cookie. ' + COUSIN + ' has left the frame.'); return;
  }
  const gags = [
    [grandma, 'Blinking', 'Grandma is practicing blinking on cue.'],
    [max, 'Tongue out', COUSIN + ' has a new idea for the family Christmas card.'],
    [dog, 'Tongue out', 'Biscuit has stopped posing and started panting.'],
    [aunt, 'Yelling', AUNT + ' is yelling “ACT NATURAL.”'],
    [people[0], 'Head tilt', 'Grandpa is trying to see through his bifocals.'],
    [aunt, 'Jazz hands', AUNT + ' thinks the picture needs jazz hands.']
  ];
  const [member, mood, message] = gags[(moves - 1) % gags.length];
  member.mood = mood; update(message);
}
function settle(p) { p.target = null; p.leaveAt = 0; p.turnAt = 0; p.idleAt = time + range(...mode.idle); }
function sit(p) {
  const old = people.find(member => member !== p && member.seated);
  if (old) { old.seated = false; nudge(old, 365, 378); settle(old); }
  p.seated = true; nudge(p, chair.x, chair.y); settle(p);
  return old;
}
function place(p, onChair) {
  if (onChair) {
    const old = sit(p);
    if (old) { update(p.name + ' took the chair. ' + old.name + ' had to get up.'); return; }
  } else { p.seated = false; settle(p); }
  react(p);
}
function say(text) { el('report').textContent = text; }
function tick(ms) {
  const dt = lastFrame === undefined ? 0 : Math.min((ms - lastFrame) / 1000, .05);
  lastFrame = ms;
  if (state === 'play' && !document.hidden) {
    time += dt;
    const wasWarning = warning;
    warning = flyby === null && time > nextFlyby - 1.4;
    if (warning && !wasWarning) { say('🔔 Sleigh bells! Watch the window.'); xa.cue('jingle'); }
    if (flyby === null && time >= nextFlyby) flyby = time;
    if (flyby !== null && time - flyby > 4.7) { flyby = null; nextFlyby = time + range(8, 16); }
    for (const p of people) {
      if (drag?.p === p) continue;
      const wandering = people.filter(member => member.target || member.leaveAt).length;
      const occupied = mode === MODES.first && people.some(member =>
        member !== p && (member.target || member.leaveAt || member.prop || member.turned));
      if (!occupied && !p.target && !p.leaveAt && inside(p) && time >= p.idleAt && wandering < mode.parallel) {
        p.leaveAt = time + (mode.chain ? .75 : .45);
        say('! ' + p.name + (p.seated ? ' is about to get up.' : ' is getting restless.'));
      }
      if (p.leaveAt && time >= p.leaveAt) {
        p.leaveAt = 0;
        if (p.seated && mode.looseProps) {
          p.seated = false; nudge(p, 365, 378); settle(p);
          say(p.name + ' got up. The chair is free.');
        } else {
          p.seated = false; p.target = { x: p.x < 280 ? 78 : 482, y: 469 };
          say(p.name + ' got bored and is wandering off.');
        }
      }
      if (p.target) {
        const dx = p.target.x - p.x, dy = p.target.y - p.y, d = Math.hypot(dx, dy);
        if (d <= dt * 31) { nudge(p, p.target.x, p.target.y); p.target = null; }
        else nudge(p, p.x + dx / d * dt * 31, p.y + dy / d * dt * 31);
      }
      if (p.turnAt && time >= p.turnAt) { p.turnAt = 0; p.turned = true; say(p.name + ' turned to see what happened.'); }
      if (time >= p.actAt && p.who) {
        p.actAt = time + range(...mode.act);
        if (p.prop) putDown(p);
        else if (p.turned) p.turned = false;
        else if (!occupied && !p.target && !p.leaveAt && !p.turnAt && inside(p)) {
          const available = props.filter(prop => !people.some(member => member.prop === prop));
          if (available.length && Math.random() < .55) {
            p.prop = available[Math.floor(Math.random() * available.length)];
            say(p.name + ' is hiding behind ' + p.prop.name + '.');
          } else if (mode.chain) p.turnAt = time + .75;
          else p.turned = true;
        }
      }
    }
    if (sibling && time >= sibling.end) { sibling = null; el('shoo').disabled = true; }
    if (time >= nextSibling) {
      sibling = { start: time, end: time + 3.6 };
      nextSibling = time + range(15, 20);
      el('shoo').disabled = false;
      say('Little sibling says “Get my good side!” Tap to shoo.');
    }
    const count = countText();
    if (el('count').textContent !== count) el('count').textContent = count;
  }
  render(ctx);
  requestAnimationFrame(tick);
}
function putDown(p) {
  const prop = p.prop;
  p.prop = null;
  if (mode.looseProps) { prop.x = Math.max(24, Math.min(536, p.x - 31)); prop.y = Math.max(365, Math.min(502, p.y + 6)); }
  return prop;
}
function tapCharacter(p) {
  p.actAt = Math.max(p.actAt, time + mode.hold);
  p.turnAt = 0;
  let message;
  const fixed = p.prop || p.turned;
  if (p.prop) {
    const prop = putDown(p);
    p.turned = false;
    p.confusedUntil = time + 2.5;
    message = p.name + ' put down ' + prop.name + ' and looks confused.';
  } else {
    p.turned = !p.turned;
    message = p.name + (p.turned ? ' turned away.' : ' turned back toward the camera.');
  }
  if (mode === MODES.first && !p.turned) settle(p);
  if (mode.chain && fixed) {
    const neighbor = people.filter(member => member !== p && member.who && inside(member) &&
      !member.turned && !member.turnAt && !member.prop && !member.target && !member.leaveAt)
      .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
    if (neighbor && Math.hypot(neighbor.x - p.x, neighbor.y - p.y) < 155) {
      neighbor.turnAt = time + .75;
      neighbor.actAt = Math.max(neighbor.actAt, time + 2);
      message += ' ! ' + neighbor.name + ' noticed.';
    }
  }
  update(message);
}
function shoo() {
  if (!sibling) return;
  sibling = null;
  update('Little sibling ducked out of the shot.');
}
function pointer(e) {
  const box = room.getBoundingClientRect();
  return { x: (e.clientX - box.left) * 560 / box.width, y: (e.clientY - box.top) * 520 / box.height };
}
room.addEventListener('pointerdown', e => {
  if (state !== 'play' || drag || siblingPress || e.button !== 0) return;
  xa.unlock();
  const { x, y } = pointer(e);
  if (siblingCovers(siblingPosition(), x, y)) {
    siblingPress = { id: e.pointerId, x, y, sibling };
    room.setPointerCapture(e.pointerId);
    return;
  }
  const p = [...people].sort((a, b) => b.y - a.y).find(p => {
    const h = !p.who ? (p.seated ? 91 : 65) : (isCookieCousin(p) ? 107 : 126) - (p.seated ? 10 : 0);
    return Math.abs(p.x - x) < 41 && y >= p.y - h && y <= p.y + 9;
  });
  if (!p) return;
  drag = { p, id: e.pointerId, dx: p.x - x, dy: p.y - y, x: p.x, y: p.y, seated: p.seated, moved: false };
  room.setPointerCapture(e.pointerId);
});
room.addEventListener('pointermove', e => {
  if (drag?.id !== e.pointerId) return;
  const { x, y } = pointer(e);
  drag.moved ||= Math.hypot(x + drag.dx - drag.x, y + drag.dy - drag.y) >= 8;
  if (!drag.moved) return;
  drag.p.seated = false; nudge(drag.p, x + drag.dx, y + drag.dy);
});
function release(e, canceled) {
  if (siblingPress?.id === e.pointerId) {
    const press = siblingPress; siblingPress = null;
    if (!canceled && sibling === press.sibling) {
      const { x, y } = pointer(e);
      if (Math.hypot(x - press.x, y - press.y) < 12) shoo();
    }
    return;
  }
  if (drag?.id !== e.pointerId) return;
  const { p, x, y, seated, moved, dx, dy } = drag; drag = null;
  if (canceled || state !== 'play') { p.seated = seated; nudge(p, x, y); return; }
  const released = pointer(e);
  if (!moved && Math.hypot(released.x + dx - x, released.y + dy - y) < 8) { tapCharacter(p); return; }
  nudge(p, released.x + dx, released.y + dy);
  place(p, Math.abs(p.x - chair.x) < 32 && (Math.abs(p.y - chair.y) < 24 || released.y >= 254 && released.y <= 323));
}
room.addEventListener('pointerup', e => release(e, false));
room.addEventListener('pointercancel', e => release(e, true));
room.addEventListener('lostpointercapture', e => release(e, true));
const playing = fn => () => { if (state === 'play' && !drag) fn(); };
el('move').onclick = playing(() => { const i = Number(el('person').value), p = people[i]; nudge(p, ...spots[i]); place(p, false); });
el('seat').onclick = playing(() => place(people[Number(el('person').value)], true));
el('orient').onclick = playing(() => tapCharacter(people[Number(el('person').value)]));
el('shoo').onclick = playing(shoo);
el('reset').onclick = playing(() => reset());

function naughty(visible) { return Math.min(NAUGHTY.cap, retakes * NAUGHTY.retake + (visible == null ? 0 : (5 - visible) * NAUGHTY.perFace)); }
el('shutter').onclick = playing(() => {
  xa.unlock();
  const missing = people.filter(p => !inside(p));
  if (missing.length) { xa.cue('buzzer'); update('Still out of frame: ' + missing.map(p => p.name).join(', ') + '.'); return; }
  serial++;
  xa.cue('click');
  render(photo.getContext('2d'), true);
  const forward = people.filter(p => !p.turned).length;
  const foreground = siblingPosition();
  const visible = people.filter(p => {
    const faceY = p.y - (!p.who ? (p.seated ? 66 : 40) : isCookieCousin(p) ? 74 : 87) + (p.seated && p.who ? 10 : 0);
    return !p.turned && !p.prop && !siblingCovers(foreground, p.x, faceY);
  }).length;
  const proof = sleighVisible(foreground);
  if (proof) badgeEarned = true;
  const photobombed = siblingCovers(foreground, 280, 260);
  const points = worth('frame') + visible * worth('face') + forward * worth('forward') + (proof ? worth('sleigh') : 0);
  shot = { id: serial, points, visible, forward, proof, photobombed };
  el('badge').hidden = !proof;
  el('resultTitle').textContent = photobombed ? 'Photobombed by your little sibling.' : visible === 5 ? 'An actual family photo.' : 'Technically a family photo.';
  el('caption').textContent = points + ' points · ' + (5 - visible) + ' face' + (5 - visible === 1 ? '' : 's') + ' missing (+' + (5 - visible) * 40 + ' ◆)';
  el('breakdown').textContent = worth('frame') + ' for all five in frame · ' + (visible * worth('face')) + ' for ' + visible + ' visible faces · ' +
    (forward * worth('forward')) + ' for ' + forward + ' facing forward' + (proof ? ' · ' + worth('sleigh') + ' sleigh bonus' : '');
  const flash = el('flash');
  if (!reduced) { flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); }
  state = 'review';
  el('result').hidden = false;
  el('keep').focus();
});
el('retake').onclick = () => {
  if (state !== 'review') return;
  retakes++;
  el('result').hidden = true;
  state = 'play';
  XG?.emit('score', { nice: 0, naughty: naughty() });
  update('Retake number ' + retakes + '. Grandma says that’s the last one. It is not the last one.');
};
el('keep').onclick = () => { if (state === 'review') finish(); };
el('save').onclick = () => {
  const link = document.createElement('a'); link.href = photo.toDataURL('image/png');
  link.download = 'family-photo-' + serial + '.png'; link.click();
};

function start(id) {
  modeId = MODES[id] ? id : 'christmas'; mode = MODES[modeId];
  retakes = 0; shot = null; badgeEarned = false;
  el('result').hidden = true;
  state = 'play';
  reset();
  XG?.newRun?.();
  XG?.emit('score', { nice: 0, naughty: 0 });
}
function finish() {
  const s = shot;
  state = 'end';
  el('result').hidden = true;
  xa.cue(s.visible === 5 ? 'success' : 'buzzer');
  const result = {
    nice: s.points,
    naughty: naughty(s.visible),
    title: s.photobombed ? 'Photobombed, framed, and sent' : s.proof ? 'Proof of a folklore legend' : s.visible === 5 ? 'Christmas card material' : 'It’s going on the fridge anyway',
    summary: s.proof ? 'Santa’s sleigh is in the window. Nobody will believe you, but the photo is right there.'
      : s.visible === 5 ? 'Everyone in frame, everyone facing you, nobody blinking. A Christmas miracle.'
      : 'All five are technically in the picture. Some of them are technically faces.',
    lines: [
      ['Photo points', String(s.points)],
      ['In frame', String(worth('frame'))],
      ['Visible faces', s.visible + ' × ' + worth('face')],
      ['Facing forward', s.forward + ' × ' + worth('forward')],
      ['Sleigh in the window', s.proof ? '★ ' + worth('sleigh') : 'missed'],
      ['Hidden or turned faces', String(5 - s.visible)],
      ['Retakes', String(retakes)]
    ],
    details: { gameId: 'fam-photo', difficulty: modeId, outcome: s.proof ? 'sleigh' : s.visible === 5 ? 'clean' : 'kept', captureId: s.id,
      visible: s.visible, forward: s.forward, sleigh: s.proof, retakes, bestPossible: Math.round(BEST_BASE * mode.weight) }
  };
  XG?.end(result);
}

people = cast.map((p, i) => ({ ...p, mood: '', phase: i * 1.5, seated: false, turned: false, prop: null, confusedUntil: 0, idleAt: 0, actAt: 0, target: null, leaveAt: 0, turnAt: 0 }));
flyby = null;
update(AUNT + ' and Grandma are ready. The rest of the family has other plans.');
requestAnimationFrame(tick);
document.addEventListener('visibilitychange', () => { lastFrame = undefined; });

if (framed) {
  XG.frame({
    title: 'Family Photo Hostage',
    pitch: 'Get Grandpa, ' + AUNT + ', Cousin ' + COUSIN + ', Grandma and Biscuit into one usable Christmas card photo. Everyone else has somewhere better to be.',
    difficulties: IDS.map(id => ({ id, label: MODES[id].label })),
    difficulty: 'christmas',
    howTo: {
      steps: [
        'Drag each relative into the viewfinder. Their name tag shows ✓ when they are fully in frame and ✗ when they are not.',
        'Tap someone to turn them toward the camera or make them put down the gift hiding their face.',
        'Drop someone on the chair to seat them. The chair holds one person, and Biscuit will steal it.',
        'Take the photo once all five are in frame. On We’re Leaving that is 475 points, plus 38 per visible face and 19 per person facing forward; easier settings pay less (First Take pays 40%).',
        'Catch Santa’s sleigh in the window for a bonus (238 on We’re Leaving). Keep the photo to finish, or retake it for 100 naughty.'
      ],
      phone: 'Drag with one finger; tap to fix a pose. The buttons under the shutter do the same without dragging.',
      desktop: 'Drag and click with the mouse, or use the controls under the shutter. Esc opens the Menu, which pauses the family.',
      example(c, w, h) {
        const s = Math.min(w / 220, h / 120);
        c.save(); c.translate((w - 220 * s) / 2, (h - 120 * s) / 2); c.scale(s, s);
        c.fillStyle = '#713d40'; c.fillRect(0, 0, 220, 120);
        c.fillStyle = '#93654f'; c.fillRect(0, 84, 220, 36);
        c.strokeStyle = '#fff0d4'; c.lineWidth = 2;
        for (const [px, py, dx, dy] of [[30, 14, 1, 1], [190, 14, -1, 1], [30, 106, 1, -1], [190, 106, -1, -1]]) { c.beginPath(); c.moveTo(px, py + dy * 10); c.lineTo(px, py); c.lineTo(px + dx * 10, py); c.stroke(); }
        const draw = (who, x, ok) => {
          c.beginPath(); c.roundRect(x - 11, 58, 22, 26, 5); sweater(c, who, x, 71, 12, 14, .5);
          c.fillStyle = who.hair; c.beginPath(); c.arc(x, 48, 11, 0, Math.PI * 2); c.fill();
          c.fillStyle = who.skin; c.beginPath(); c.arc(x, 50, 9, 0, Math.PI * 2); c.fill();
          c.fillStyle = ok ? '#fff0d4' : '#242b26'; c.fillRect(x - 17, 28, 34, 11);
          c.fillStyle = ok ? '#1f2a24' : '#ffe1b3'; c.font = '800 8px system-ui'; c.textAlign = 'center'; c.fillText(ok ? '✓ in' : '✗ out', x, 36);
        };
        draw(fam('grandma'), 70, true); draw(fam('grandpa'), 110, true); draw(fam('cousin-max'), 206, false);
        c.restore();
      }
    },
    onStart: ({ difficulty }) => start(difficulty),
    onPause: () => { if (state === 'play') state = 'pause'; },
    onResume: () => { if (state === 'pause') { state = 'play'; lastFrame = undefined; } },
    onRestart: () => { state = 'idle'; el('result').hidden = true; }
  });
} else {
  start('christmas');
}
