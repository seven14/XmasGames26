// The family and party guests, drawn the same way in every game.
//
// Each person has a sweater pattern as well as a colour, so players with
// red-green colour blindness (or a greyscale screen) can still tell people
// apart: stripes, dots, zigzag, checks, diamonds, plain.
//
//   const who = FAMILY[i]                       // or guest(i) for extra guests
//   drawPersonTop(ctx, x, y, r, who, opts)      // overhead view, r = body radius
//   drawPersonFront(ctx, x, y, h, who, opts)    // upright bust, h = height
//
// opts: { look: [dx, dy], alert, dive, pose, decay }. Shading follows the
// decay dial: smooth at decay 0, flat by the cardboard tier.

import { castName } from '../core/cast.js';

// Some of the shared family are the story's cast (core/cast.js): their names
// are the real family's when the storybook has fetched them, else stand-ins.
export const PATTERNS = ['stripes', 'dots', 'zigzag', 'checks', 'diamonds', 'plain'];

export const FAMILY = [
  { id: 'grandma', name: 'Grandma', sweater: '#7a3b52', trim: '#f4d9a6', pattern: 'diamonds', hair: '#e8e4dc', hairStyle: 'bun', skin: '#efc3a0', glasses: true },
  { id: 'aunt-carol', name: 'Aunt ' + castName('photo'), sweater: '#2f6d8a', trim: '#f6eed6', pattern: 'stripes', hair: '#7a4a2a', hairStyle: 'bob', skin: '#e9b48e' },
  { id: 'uncle-bob', name: 'Uncle ' + castName('candle'), sweater: '#b8812d', trim: '#3a2416', pattern: 'checks', hair: '#3a2a22', hairStyle: 'bald', skin: '#c98d68', beard: true },
  { id: 'cousin-max', name: 'Cousin ' + castName('cookie'), sweater: '#4f8a4a', trim: '#fff6e2', pattern: 'zigzag', hair: '#1f1a17', hairStyle: 'spiky', skin: '#8d5a3b' },
  { id: 'dad', name: 'Dad', sweater: '#5b4a8a', trim: '#ffd76a', pattern: 'dots', hair: '#5a3b26', hairStyle: 'short', skin: '#f0c6a4' },
  { id: 'mom', name: 'Mom', sweater: '#a8463f', trim: '#fff6e2', pattern: 'plain', hair: '#c88a3a', hairStyle: 'long', skin: '#e2a97f' },
  { id: 'cousin-ivy', name: 'Cousin ' + castName('teammate'), sweater: '#2f7a6d', trim: '#ffd9e0', pattern: 'dots', hair: '#2b1d16', hairStyle: 'pony', skin: '#6e4530' },
  { id: 'grandpa', name: 'Grandpa', sweater: '#6b5a3a', trim: '#f4d9a6', pattern: 'stripes', hair: '#bdb8ae', hairStyle: 'short', skin: '#e7b996', glasses: true },
  { id: 'neighbor', name: 'The Neighbour', sweater: '#8a6b2f', trim: '#2b2320', pattern: 'zigzag', hair: '#d6b25e', hairStyle: 'bob', skin: '#f1cdb0' }
];

export function guest(i) { return FAMILY[i % FAMILY.length]; }

// Fill the current path with a sweater: base colour plus its pattern.
export function sweater(ctx, who, x, y, w, h, scale = 1) {
  ctx.save();
  ctx.fillStyle = who.sweater;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = who.trim;
  ctx.strokeStyle = who.trim;
  ctx.globalAlpha = 0.75;
  const s = Math.max(2.5, 4 * scale);
  switch (who.pattern) {
    case 'stripes':
      for (let yy = y - h; yy < y + h; yy += s * 2.2) ctx.fillRect(x - w, yy, w * 2, s * 0.8);
      break;
    case 'dots':
      for (let yy = y - h; yy < y + h; yy += s * 2.2) for (let xx = x - w + ((yy / s) % 2) * s; xx < x + w; xx += s * 2.2) { ctx.beginPath(); ctx.arc(xx, yy, s * 0.45, 0, Math.PI * 2); ctx.fill(); }
      break;
    case 'zigzag':
      ctx.lineWidth = Math.max(1, s * 0.4);
      for (let yy = y - h; yy < y + h; yy += s * 2.4) { ctx.beginPath(); for (let xx = x - w, k = 0; xx <= x + w; xx += s, k++) ctx.lineTo(xx, yy + (k % 2 ? s * 0.7 : 0)); ctx.stroke(); }
      break;
    case 'checks':
      for (let yy = y - h, r = 0; yy < y + h; yy += s * 1.6, r++) for (let xx = x - w + (r % 2) * s * 1.6; xx < x + w; xx += s * 3.2) ctx.fillRect(xx, yy, s * 1.6, s * 1.6);
      break;
    case 'diamonds':
      for (let yy = y - h; yy < y + h; yy += s * 2.6) for (let xx = x - w; xx < x + w; xx += s * 2.6) { ctx.beginPath(); ctx.moveTo(xx, yy - s * 0.8); ctx.lineTo(xx + s * 0.6, yy); ctx.lineTo(xx, yy + s * 0.8); ctx.lineTo(xx - s * 0.6, yy); ctx.fill(); }
      break;
    default:
      ctx.fillRect(x - w, y + h * 0.55, w * 2, s * 0.9);
  }
  ctx.restore();
}

// Overhead view: shoulders, sweater, arms, head with hair from above.
export function drawPersonTop(ctx, x, y, r, who, { look = [0, 1], alert = false, dive = 0, flat = false, outline = '#2b1d18' } = {}) {
  const ang = Math.atan2(look[1], look[0]) - Math.PI / 2;
  ctx.save();
  ctx.translate(x, y);
  // shadow
  ctx.fillStyle = '#00000038';
  ctx.beginPath(); ctx.ellipse(r * 0.15, r * 0.35, r * 1.15, r * 0.95, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(ang);
  if (dive) ctx.scale(1 + dive * 0.25, 1 + dive * 0.6);
  // arms (reaching forward when alert or diving)
  const reach = alert || dive ? r * 0.9 : r * 0.25;
  ctx.fillStyle = who.sweater;
  ctx.strokeStyle = outline; ctx.lineWidth = Math.max(1, r * 0.12);
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(side * r * 0.85, reach * 0.6, r * 0.28, r * 0.5 + reach * 0.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = who.skin; ctx.beginPath(); ctx.arc(side * r * 0.85, reach + r * 0.45, r * 0.22, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = who.sweater;
  }
  // body
  ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.68, 0, 0, Math.PI * 2);
  sweater(ctx, who, 0, 0, r, r, r / 10);
  ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.68, 0, 0, Math.PI * 2); ctx.stroke();
  // head
  const hr = r * 0.52;
  ctx.fillStyle = who.skin; ctx.beginPath(); ctx.arc(0, r * 0.05, hr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = who.hair;
  ctx.beginPath();
  if (who.hairStyle === 'bald') ctx.arc(0, r * 0.05, hr * 0.85, Math.PI * 0.85, Math.PI * 2.15, false);
  else ctx.arc(0, r * 0.05 - hr * 0.12, hr * 0.92, 0, Math.PI * 2);
  ctx.fill();
  if (who.hairStyle === 'bun') { ctx.beginPath(); ctx.arc(0, -hr * 0.75, hr * 0.42, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  if (who.hairStyle === 'pony') { ctx.beginPath(); ctx.ellipse(0, -hr * 1.05, hr * 0.28, hr * 0.55, 0, 0, Math.PI * 2); ctx.fill(); }
  if (who.hairStyle === 'spiky') for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * hr * 0.35 - hr * 0.15, -hr * 0.3); ctx.lineTo(k * hr * 0.35, -hr * 1.05); ctx.lineTo(k * hr * 0.35 + hr * 0.15, -hr * 0.3); ctx.fill(); }
  // nose peeking out the front so facing reads from above
  ctx.fillStyle = who.skin; ctx.beginPath(); ctx.arc(0, r * 0.05 + hr * 0.95, hr * 0.22, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  if (alert && !dive) {
    // "!" in a speech bubble: shape and symbol, not colour
    ctx.save();
    ctx.translate(x, y - r * 2.1);
    ctx.fillStyle = '#fff6e2'; ctx.strokeStyle = outline; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.2, r * 0.6); ctx.lineTo(0, r * 1.05); ctx.lineTo(r * 0.2, r * 0.6); ctx.fill();
    ctx.fillStyle = '#2b1d18'; ctx.font = `900 ${Math.round(r * 1.1)}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, r * 0.05);
    ctx.restore();
  }
}

// Upright bust for portraits and dialogue: head, hair, sweater with pattern.
export function drawPersonFront(ctx, x, y, h, who, { blink = false, mood = 'smile', outline = '#2b1d18' } = {}) {
  const s = h / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineWidth = 2.2; ctx.strokeStyle = outline; ctx.lineJoin = 'round';
  // shoulders and sweater
  ctx.beginPath(); ctx.moveTo(-38, 0); ctx.quadraticCurveTo(-36, -38, 0, -40); ctx.quadraticCurveTo(36, -38, 38, 0); ctx.closePath();
  sweater(ctx, who, 0, -20, 40, 22, 1.4);
  ctx.beginPath(); ctx.moveTo(-38, 0); ctx.quadraticCurveTo(-36, -38, 0, -40); ctx.quadraticCurveTo(36, -38, 38, 0); ctx.stroke();
  // collar
  ctx.fillStyle = who.trim; ctx.beginPath(); ctx.moveTo(-12, -39); ctx.lineTo(0, -30); ctx.lineTo(12, -39); ctx.closePath(); ctx.fill(); ctx.stroke();
  // hair behind
  ctx.fillStyle = who.hair;
  if (who.hairStyle === 'long') { ctx.beginPath(); ctx.ellipse(0, -62, 25, 30, 0, 0, Math.PI * 2); ctx.fill(); }
  // head
  ctx.fillStyle = who.skin; ctx.beginPath(); ctx.ellipse(0, -66, 19, 22, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // hair on top
  ctx.fillStyle = who.hair;
  ctx.beginPath();
  switch (who.hairStyle) {
    case 'bald': ctx.ellipse(-17, -68, 4, 9, 0.2, 0, Math.PI * 2); ctx.ellipse(17, -68, 4, 9, -0.2, 0, Math.PI * 2); break;
    case 'bun': ctx.ellipse(0, -80, 20, 11, 0, Math.PI, Math.PI * 2); ctx.moveTo(10, -94); ctx.arc(0, -94, 10, 0, Math.PI * 2); break;
    case 'spiky': for (let k = -3; k <= 3; k++) { ctx.moveTo(k * 6 - 4, -78); ctx.lineTo(k * 6, -94 + Math.abs(k)); ctx.lineTo(k * 6 + 4, -78); } ctx.ellipse(0, -79, 19, 6, 0, Math.PI, Math.PI * 2); break;
    case 'pony': ctx.ellipse(0, -79, 20, 10, 0, Math.PI, Math.PI * 2); ctx.moveTo(24, -78); ctx.ellipse(22, -66, 5, 14, -0.3, 0, Math.PI * 2); break;
    default: ctx.ellipse(0, -80, 20, 10, 0, Math.PI, Math.PI * 2);
  }
  ctx.fill();
  // face
  ctx.fillStyle = '#1c1420';
  for (const ex of [-7, 7]) { ctx.beginPath(); if (blink) ctx.rect(ex - 3, -67, 6, 1.5); else ctx.arc(ex, -66, 2.4, 0, Math.PI * 2); ctx.fill(); }
  if (who.glasses) { ctx.lineWidth = 1.6; for (const ex of [-7, 7]) { ctx.beginPath(); ctx.arc(ex, -66, 5.5, 0, Math.PI * 2); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(-1.5, -66); ctx.lineTo(1.5, -66); ctx.stroke(); }
  ctx.lineWidth = 2; ctx.strokeStyle = '#7a3b2c';
  ctx.beginPath();
  if (mood === 'frown') ctx.arc(0, -50, 6, Math.PI * 1.15, Math.PI * 1.85);
  else if (mood === 'shock') { ctx.ellipse(0, -54, 3.5, 4.5, 0, 0, Math.PI * 2); }
  else ctx.arc(0, -58, 7, 0.25 * Math.PI, 0.75 * Math.PI);
  ctx.stroke();
  if (who.beard) { ctx.fillStyle = who.hair; ctx.beginPath(); ctx.ellipse(0, -50, 14, 9, 0, 0, Math.PI); ctx.fill(); }
  ctx.restore();
}
