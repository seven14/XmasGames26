// The player's cookie: one closed loop drawn on a 300 x 300 board.
//
// Orientation makes it (the cookie cutter "shaped exactly like their heart"),
// Cookie Cutter Court traces it as the finale, and any other game can draw it.
// Lifted from the Cookie Cutter Court demo's cutter designer so every game
// uses the same rules and the same saved shape.
//
//   const pad = new CookiePad();          // collects points while drawing
//   pad.begin(p); pad.add(p); ...         // board coordinates (0..300)
//   const res = finishLoop(pad.points);   // { ok, points } or { ok: false, reason }
//   saveCookie(res.points); loadCookie(); drawCookie(ctx, points, opts)

export const BOARD = 300;
export const CENTER = 150;
const KEY = 'xg26.cookie';

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function rotate([x, y], degrees, c = CENTER) {
  const a = degrees * Math.PI / 180;
  return [c + (x - c) * Math.cos(a) - (y - c) * Math.sin(a), c + (x - c) * Math.sin(a) + (y - c) * Math.cos(a)];
}

// Even samples every ~4 units along a closed outline.
export function outline(points) {
  const samples = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const steps = Math.max(1, Math.ceil(dist(a, b) / 4));
    for (let j = 0; j < steps; j++) samples.push([a[0] + (b[0] - a[0]) * j / steps, a[1] + (b[1] - a[1]) * j / steps]);
  });
  return samples;
}

// Clamp a pointer position into the dough circle, as the demo does.
export function clampToDough(p, radius = 124) {
  const r = dist(p, [CENTER, CENTER]);
  const s = Math.min(1, radius / Math.max(1, r));
  return p.map(v => CENTER + (v - CENTER) * s);
}

export class CookiePad {
  constructor(max = 600) { this.max = max; this.points = []; }
  begin(p) { this.points = [clampToDough(p)]; }
  add(p) {
    const q = clampToDough(p);
    if (this.points.length < this.max && dist(q, this.points.at(-1)) >= 3) this.points.push(q);
  }
  clear() { this.points = []; }
}

// Check a drawn loop and normalise it: centred, longest side 182 units.
export function finishLoop(draft) {
  if (!Array.isArray(draft) || draft.length < 8) return { ok: false, reason: 'Draw a larger loop and finish close to where you started.' };
  const xs = draft.map(p => p[0]), ys = draft.map(p => p[1]);
  const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
  const width = right - left, height = bottom - top;
  const area = draft.reduce((sum, [x, y], i) => {
    const [nx, ny] = draft[(i + 1) % draft.length];
    return sum + x * ny - y * nx;
  }, 0) / 2;
  if (Math.min(width, height) < 36 || Math.abs(area) < 650) return { ok: false, reason: 'Draw a larger loop. Tiny cookies are not allowed.' };
  if (dist(draft[0], draft.at(-1)) > 26) return { ok: false, reason: 'Finish close to where you started, so the cutter is closed.' };
  const scale = 182 / Math.max(width, height);
  const loop = draft.slice(0, dist(draft[0], draft.at(-1)) < 3 ? -1 : undefined);
  const points = loop.map(([x, y]) => [CENTER + (x - (left + right) / 2) * scale, CENTER + (y - (top + bottom) / 2) * scale]);
  return { ok: true, points: simplify(points) };
}

// Thin a loop to at most ~160 points so it stores small.
function simplify(points, max = 160) {
  if (points.length <= max) return points.map(round);
  const step = points.length / max;
  const out = [];
  for (let i = 0; i < max; i++) out.push(round(points[Math.floor(i * step)]));
  return out;
}
const round = ([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10];

export function loadCookie() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (v && Array.isArray(v.points) && v.points.length >= 8 && v.points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) return v.points;
  } catch (_) {}
  return null;
}

export function saveCookie(points) {
  try { localStorage.setItem(KEY, JSON.stringify({ points, at: Date.now() })); return true; } catch (_) { return false; }
}

// Draw a cookie shape: baked fill, outline, optional icing dots.
export function drawCookie(ctx, points, { fill = '#e3af71', edge = '#795034', width = 3, dashed = false, icing = false } = {}) {
  if (!points?.length) return;
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  ctx.setLineDash(dashed ? [4, 5] : []);
  ctx.lineWidth = width; ctx.strokeStyle = edge; ctx.stroke();
  if (icing) {
    ctx.fillStyle = '#fff6df';
    outline(points).forEach((p, i) => { if (i % 7 === 0) { ctx.beginPath(); ctx.arc(CENTER + (p[0] - CENTER) * 0.82, CENTER + (p[1] - CENTER) * 0.82, 2.2, 0, Math.PI * 2); ctx.fill(); } });
  }
  ctx.restore();
}
