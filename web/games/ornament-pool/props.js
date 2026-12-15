// Ornament Sorting Arena props: presents, the Coal Bin, pipe signs, the
// Rogue Roomba and elves (Jacob in goal now, other players at the table
// later). Built on the CPU in world space each frame into one vertex list
// of [x, y, z, nx, ny, nz, r, g, b, pattern] (pattern: 0 plain, 1 stripes,
// 2 dots, 3 checks, 4 unlit). The shader's propVertex draws it.

import { buildJacob, transform } from '../../src/art/jacob3d.js';

export const PROP_STRIDE = 10;

export class Props {
  constructor(maxVertices = 24000) {
    this.data = new Float32Array(maxVertices * PROP_STRIDE);
    this.count = 0;
  }
  clear() { this.count = 0; }
  vertex(p, n, c, pattern) {
    if (this.count * PROP_STRIDE >= this.data.length) return;
    this.data.set([p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], pattern], this.count++ * PROP_STRIDE);
  }
  tri(a, b, c, n, color, pattern) {
    this.vertex(a, n, color, pattern); this.vertex(b, n, color, pattern); this.vertex(c, n, color, pattern);
  }
  quad(a, b, c, d, n, color, pattern) {
    this.tri(a, b, c, n, color, pattern); this.tri(a, c, d, n, color, pattern);
  }
  // An axis-aligned box turned by `yaw` about its centre.
  box(cx, cy, cz, sx, sy, sz, color, pattern = 0, yaw = 0) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const at = (x, y, z) => [cx + x * c - z * s, cy + y, cz + x * s + z * c];
    const dir = (x, y, z) => [x * c - z * s, y, x * s + z * c];
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const faces = [
      [[1, 0, 0], [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]]],
      [[-1, 0, 0], [[-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]]],
      [[0, 1, 0], [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]]],
      [[0, -1, 0], [[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]]],
      [[0, 0, 1], [[hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [-hx, -hy, hz]]],
      [[0, 0, -1], [[-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, -hy, -hz]]]
    ];
    for (const [n, corners] of faces) this.quad(...corners.map(p => at(...p)), dir(...n), color, pattern);
  }
  // A surface of revolution from [radius, height] pairs, bottom to top.
  lathe(cx, cy, cz, profile, color, pattern = 0, segments = 14, yaw = 0) {
    for (let i = 0; i < segments; i++) {
      const a = yaw + i * Math.PI * 2 / segments, b = yaw + (i + 1) * Math.PI * 2 / segments;
      for (let j = 0; j < profile.length - 1; j++) {
        const [r0, y0] = profile[j], [r1, y1] = profile[j + 1];
        const slope = Math.atan2(r0 - r1, y1 - y0);
        const n = angle => [Math.cos(angle) * Math.cos(slope), Math.sin(slope), Math.sin(angle) * Math.cos(slope)];
        const p = (angle, r, y) => [cx + Math.cos(angle) * r, cy + y, cz + Math.sin(angle) * r];
        const mid = (a + b) / 2;
        this.quad(p(a, r0, y0), p(a, r1, y1), p(b, r1, y1), p(b, r0, y0), n(mid), color, pattern);
      }
    }
  }
  orb(cx, cy, cz, r, color, pattern = 0) {
    const profile = [];
    for (let i = 0; i <= 8; i++) {
      const t = -Math.PI / 2 + i * Math.PI / 8;
      profile.push([Math.cos(t) * r, Math.sin(t) * r]);
    }
    this.lathe(cx, cy, cz, profile, color, pattern, 12);
  }
  disc(cx, cy, cz, r, color, pattern = 0, segments = 24) {
    for (let i = 0; i < segments; i++) {
      const a = i * Math.PI * 2 / segments, b = (i + 1) * Math.PI * 2 / segments;
      this.tri([cx, cy, cz], [cx + Math.cos(b) * r, cy, cz + Math.sin(b) * r], [cx + Math.cos(a) * r, cy, cz + Math.sin(a) * r], [0, 1, 0], color, pattern);
    }
  }
  // A flat ring on the floor (the Penalty Box line).
  ring(cx, cz, inner, outer, color, pattern = 0, segments = 40, y = .012) {
    for (let i = 0; i < segments; i++) {
      const a = i * Math.PI * 2 / segments, b = (i + 1) * Math.PI * 2 / segments;
      const p = (angle, r) => [cx + Math.cos(angle) * r, y, cz + Math.sin(angle) * r];
      this.quad(p(a, inner), p(b, inner), p(b, outer), p(a, outer), [0, 1, 0], color, pattern);
    }
  }
}

const lin = hex => hex.match(/../g).map(pair => (parseInt(pair, 16) / 255) ** 2.2);
export const PAINT = {
  red: lin('b3263a'), green: lin('1f6b45'), gold: lin('e2b13c'), white: lin('f2ece0'), coal: lin('1d1b1a'),
  grey: lin('55585c'), skin: lin('e9b58f'), ribbon: lin('f6e7b0'), wood: lin('6b4426'), sign: lin('f1c232'), black: lin('101010')
};

// A wrapped present with a ribbon cross. `kind` picks the wrapping pattern.
export function present(g, x, y, z, spin, kind) {
  const wraps = [PAINT.red, PAINT.green, PAINT.gold, PAINT.white, PAINT.red];
  const patterns = [1, 2, 3, 1, 2];
  g.box(x, y + .28, z, .56, .56, .56, wraps[kind % 5], patterns[kind % 5], spin);
  g.box(x, y + .28, z, .59, .58, .12, PAINT.ribbon, 0, spin);
  g.box(x, y + .28, z, .12, .58, .59, PAINT.ribbon, 0, spin);
  g.orb(x, y + .62, z, .09, PAINT.ribbon);
}

// The Coal Bin: a dark bucket with a checked band.
export function coalBin(g, bin) {
  g.lathe(bin.x, 0, bin.z, [[bin.r * .9, 0], [bin.r, bin.h]], PAINT.coal, 0, 24);
  g.lathe(bin.x, 0, bin.z, [[bin.r * .97, bin.h * .55], [bin.r * 1.03, bin.h * .6], [bin.r * 1.03, bin.h * .8], [bin.r * 1.01, bin.h * .85]], PAINT.grey, 3, 24);
  g.disc(bin.x, .03, bin.z, bin.r * .88, PAINT.black, 4);
}

// A board across a pipe's mouth, striped like a road barrier.
export function pipeSign(g, pipe, height, radius) {
  g.lathe(pipe.x, height, pipe.z, [[0, .02], [radius * 1.02, .02], [radius * 1.02, .07], [0, .07]], PAINT.sign, 1, 24);
}

export function roomba(g, r) {
  g.lathe(r.x, 0, r.z, [[.42, 0], [.45, .03], [.45, .15], [.38, .2], [0, .21]], PAINT.grey, 0, 20);
  g.lathe(r.x, .2, r.z, [[.12, 0], [.12, .03], [0, .035]], PAINT.white, 4, 10);
  const fx = Math.cos(r.heading), fz = Math.sin(r.heading);
  g.box(r.x + fx * .3, .12, r.z + fz * .3, .14, .1, .5, PAINT.black, 0, -r.heading);
}

// An elf, about 1.4 m tall. opts: { body, hat, stride, mask, badge (0-3 seat shape), spin }
export function elf(g, x, z, yaw, opts = {}) {
  const body = opts.body || PAINT.green, hat = opts.hat || PAINT.red;
  const f = [Math.sin(yaw), -Math.cos(yaw)], right = [Math.cos(yaw), Math.sin(yaw)];
  const at = (u, d) => [x + right[0] * u + f[0] * d, z + right[1] * u + f[1] * d];
  const walk = Math.sin(opts.stride || 0) * .15;
  const hop = opts.hop || 0;
  for (const s of [-1, 1]) {
    const [lx, lz] = at(s * .1, s * walk);
    g.box(lx, .18 + hop, lz, .12, .36, .13, PAINT.coal, 0, yaw);
    const [ax, az] = at(s * .26, -s * walk * .6 + (opts.arms ? .12 : 0));
    g.box(ax, (opts.arms ? .98 : .72) + hop, az, .1, .36, .11, body, 2, yaw);
  }
  g.lathe(x, .34 + hop, z, [[.26, 0], [.24, .34], [.17, .56], [0, .6]], body, 2, 12);
  g.lathe(x, .46 + hop, z, [[.25, 0], [.26, .03], [.25, .07]], PAINT.gold, 0, 12);
  g.orb(x, 1.06 + hop, z, .18, PAINT.skin);
  g.lathe(x, 1.17 + hop, z, [[.2, 0], [.17, .11], [.08, .3], [0, .44]], hat, 1, 10);
  g.orb(x, 1.64 + hop, z, .055, PAINT.white);
  if (opts.mask) {
    // A goalie mask: a white plate with dark bars over the face.
    const [mx, mz] = at(0, .15);
    g.box(mx, 1.06 + hop, mz, .3, .3, .05, PAINT.white, 0, yaw);
    for (const bar of [-.06, .04]) g.box(mx, 1.06 + bar + hop, mz, .32, .025, .07, PAINT.black, 0, yaw);
  }
  if (opts.badge != null) {
    const y = 1.92 + hop, spin = opts.spin || 0, shape = opts.badge % 4;
    if (shape === 0) g.orb(x, y, z, .11, PAINT.gold);
    else if (shape === 1) g.lathe(x, y - .1, z, [[.16, 0], [0, .22]], PAINT.gold, 0, 3, spin);
    else if (shape === 2) g.box(x, y, z, .2, .2, .2, PAINT.gold, 0, spin);
    else g.lathe(x, y - .14, z, [[0, 0], [.14, .14], [0, .28]], PAINT.gold, 0, 4, spin);
  }
}

// Jacob Shelfley, the real 3D one (also used for the Penalty Box goalie). Same
// model as the storybook; low detail to stay inside the vertex budget.
// opts: { stride, hop, mask, swat (0..1 while swatting) }
export function jacobFigure(g, x, z, yaw, opts = {}) {
  const lit = rgb => rgb.map(v => (v / 255) ** 2.2);
  const root = transform({ pos: [x, 0, z], rot: [0, Math.PI - yaw, 0], scale: 1.65 });
  buildJacob({
    tri(a, b, c, na, nb, nc, color) {
      const col = lit(color);
      g.vertex(a, na, col, 0); g.vertex(b, nb, col, 0); g.vertex(c, nc, col, 0);
    }
  }, {
    action: opts.swat > 0 ? 'swat' : 'goalie', actionT: opts.swat || 0, stride: opts.stride, hop: (opts.hop || 0) / 1.65,
    mask: opts.mask, look: [0, 0], t: opts.t || 0
  }, root, 0);
}
