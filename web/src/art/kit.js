// Shared procedural art kit. No image files anywhere: everything is drawn
// with Canvas 2D, and every helper takes a "look" from decay.profileFor()
// so polish drops as the story goes on (wobbly, boiling lines, flat fills,
// fewer details, thicker outlines, crayon palette).

import { profileFor } from '../core/decay.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Palettes. "crayon" is the rushed end-of-story look. Colors are never the
// only carrier of meaning (see README colorblind rule).
export const PALETTES = {
  full: {
    red: '#c8262c', redDark: '#8e1a22', fur: '#f6efdc', furShade: '#d9cdb0', skin: '#f2b896',
    skinShade: '#d98f70', cheek: '#e8786b', nose: '#d65a50', brow: '#fbf7ee', eye: '#7a3b22',
    eyeWhite: '#fffaf0', mouth: '#6e1c22', tongue: '#e06a72', teeth: '#fffdf2', boot: '#1c1414',
    mitten: '#2a1f1a', belt: '#1a1212', brass: '#d6a536', outline: '#5a2a18', gold: '#e3bf77',
    blue: '#2f5d9a', cream: '#fbf3df', ink: '#242e25'
  },
  crayon: {
    red: '#e8202a', redDark: '#e8202a', fur: '#ffffff', furShade: '#ffffff', skin: '#ffc29a',
    skinShade: '#ffc29a', cheek: '#ff6a6a', nose: '#ff3b3b', brow: '#ffffff', eye: '#000000',
    eyeWhite: '#ffffff', mouth: '#000000', tongue: '#ff7a9a', teeth: '#ffffff', boot: '#000000',
    mitten: '#000000', belt: '#000000', brass: '#ffd000', outline: '#000000', gold: '#ffd000',
    blue: '#1060ff', cream: '#ffffff', ink: '#000000'
  }
};

// A drawing "pen" bound to a context and a decay look.
export class Pen {
  constructor(ctx, decay = 0) {
    this.ctx = ctx;
    this.setDecay(decay);
    this.seed = 1;
    this.frame = 0;
  }

  setDecay(decay) {
    this.look = typeof decay === 'object' ? decay : profileFor(decay);
    this.pal = PALETTES[this.look.palette];
  }

  // Call once per frame with the current time (seconds) so lines "boil".
  tick(time) {
    this.frame = this.look.boil ? Math.floor(time * this.look.boil) : 0;
  }

  // Jitter scale is in local units; pass the current draw scale so the
  // on-screen wobble stays around look.wobble pixels.
  jitter(scale = 1) { return this.look.wobble / Math.max(0.05, scale); }

  rand(key) { return rng((key * 9301 + this.frame * 49297 + this.seed * 233) >>> 0); }

  path(points, closed = true, key = 0, scale = 1) {
    const ctx = this.ctx;
    const j = this.jitter(scale);
    const r = this.rand(key);
    const pts = j ? points.map(([x, y]) => [x + (r() - 0.5) * 2 * j, y + (r() - 0.5) * 2 * j]) : points;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (closed) ctx.closePath();
  }

  // Smooth closed blob through points (quadratic midpoints).
  blob(points, key = 0, scale = 1) {
    const ctx = this.ctx;
    const j = this.jitter(scale);
    const r = this.rand(key);
    const pts = points.map(([x, y]) => [x + (r() - 0.5) * 2 * j, y + (r() - 0.5) * 2 * j]);
    const n = pts.length;
    const mid = i => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
    ctx.beginPath();
    const m0 = mid(n - 1);
    ctx.moveTo(m0[0], m0[1]);
    for (let i = 0; i < n; i++) {
      const m = mid(i);
      ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]);
    }
    ctx.closePath();
  }

  ellipse(cx, cy, rx, ry, key = 0, scale = 1, rotation = 0) {
    const small = Math.min(1, (Math.abs(rx) + Math.abs(ry)) / 90);
    if (!this.jitter(scale) || small < 0.35) {
      this.ctx.beginPath();
      this.ctx.ellipse(cx, cy, Math.abs(rx), Math.abs(ry), rotation, 0, Math.PI * 2);
      return;
    }
    const pts = [];
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Math.cos(a) * rx, y = Math.sin(a) * ry;
      pts.push([cx + x * Math.cos(rotation) - y * Math.sin(rotation), cy + x * Math.sin(rotation) + y * Math.cos(rotation)]);
    }
    this.blob(pts, key, scale / small);
  }

  // Fill (with optional soft shading) then outline the current path.
  paint(fill, { shade, outline = true, width = 6, scale = 1, light = [0, -1], extent = 200 } = {}) {
    const ctx = this.ctx;
    if (this.look.shading && shade) {
      const g = ctx.createLinearGradient(light[0] * -extent, light[1] * -extent, light[0] * extent, light[1] * extent);
      g.addColorStop(0, fill);
      g.addColorStop(1, shade);
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = fill;
    }
    ctx.fill();
    if (outline) {
      ctx.lineWidth = width * this.look.outline;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = this.pal.outline;
      ctx.stroke();
    }
  }

  stroke(color, width = 6) {
    const ctx = this.ctx;
    ctx.lineWidth = width * (0.6 + this.look.outline * 0.4);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  // Should a small detail be drawn? Stable per key, fewer as decay rises.
  detail(key) { return rng(key * 7919)() < this.look.detail; }
}

// Wrapped present: body color, ribbon, and a PATTERN so presents are told
// apart by more than red vs green.
export const PRESENT_STYLES = [
  { body: '#a8323a', side: '#6e1f26', top: '#c25a58', ribbon: '#e6b66c', pattern: 'stripes' },
  { body: '#2f5d9a', side: '#1e3d66', top: '#4f7fbf', ribbon: '#f2e6c8', pattern: 'dots' },
  { body: '#d9a632', side: '#9c7420', top: '#eac15a', ribbon: '#7a2430', pattern: 'plain' },
  { body: '#376953', side: '#254a38', top: '#598a68', ribbon: '#f2e6c8', pattern: 'stars' }
];

// Pattern overlay for a quad in screen space (used by 3D-ish scenes).
// `shift` ({x, y}, in pattern cells) slides the pattern; omit for a still one.
export function patternQuad(ctx, quad, pattern, color, density = 1, shift = null) {
  if (pattern === 'plain') return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(quad[0][0], quad[0][1]);
  for (let i = 1; i < 4; i++) ctx.lineTo(quad[i][0], quad[i][1]);
  ctx.closePath();
  ctx.clip();
  const xs = quad.map(p => p[0]), ys = quad.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = x1 - x0, h = y1 - y0;
  const step = Math.max(6, w / (6 * density));
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  const wrap = v => ((v % 1) + 1) % 1;
  const sx = shift ? wrap(shift.x || 0) * step : 0, sy = shift ? wrap(shift.y || 0) * step : 0;
  if (pattern === 'stripes') {
    ctx.lineWidth = step * 0.35;
    for (let x = x0 - h - step + sx; x < x1; x += step) { ctx.beginPath(); ctx.moveTo(x, y1); ctx.lineTo(x + h, y0); ctx.stroke(); }
  } else if (pattern === 'dots') {
    for (let y = y0 + step / 2 - step + sy; y < y1 + step; y += step) for (let x = x0 + step / 2 - step + sx + ((y / step) % 2) * step / 2; x < x1 + step; x += step) {
      ctx.beginPath(); ctx.arc(x, y, step * 0.18, 0, Math.PI * 2); ctx.fill();
    }
  } else if (pattern === 'stars') {
    ctx.font = `${Math.round(step * 0.7)}px serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let y = y0 + step / 2 - step + sy; y < y1 + step; y += step) for (let x = x0 + step / 2 - step + sx; x < x1 + step; x += step) ctx.fillText('★', x, y);
  }
  ctx.restore();
}

// Falling snow overlay. Keep an instance per canvas.
export class Snow {
  constructor(count = 80, seed = 7) {
    const r = rng(seed);
    this.flakes = Array.from({ length: count }, () => ({ x: r(), y: r(), s: 0.4 + r() * 1.2, d: r() * 6.28 }));
  }
  // scale shrinks the flakes (1 = full size), for small or distant scenes.
  draw(ctx, width, height, time, decay = 0, scale = 1) {
    ctx.save();
    ctx.fillStyle = '#ffffffcc';
    for (const f of this.flakes) {
      const y = ((f.y + time * 0.03 * f.s) % 1) * height;
      const x = (f.x + Math.sin(time * 0.6 + f.d) * 0.01) * width;
      const size = (1.2 + f.s * 1.6) * scale;
      if (decay > 0.75) ctx.fillRect(x, y, size * 2, size * 2); // budget snow: squares
      else { ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }
}
