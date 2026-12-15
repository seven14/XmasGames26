// Jacob Shelfley, 3D. Built entirely in code from boxes, ellipsoids and
// lathes, so there are no model files. One mesh builder feeds two renderers:
//
//   renderJacob(ctx, x, y, size, pose)   Canvas 2D, lit, depth-sorted. Works
//                                        on every phone, no WebGPU needed.
//   buildJacob(sink, pose, root, detail) emits triangles into any sink; the
//                                        Ornament Sorting Arena feeds its
//                                        WebGPU prop list with it.
//
// Model space: y up, he faces +z, feet at y = 0, hat tip at about y = 1.
// Like the paper form he ignores the decay dial on purpose.
//
// Colour is never the only cue: the stockings are striped, the tunic has
// buttons, a belt and a zigzag hem, and the hat has a cream band and pom, so
// the red and green parts are told apart by shape and pattern too.

const rgb = hex => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
export const COLORS = {
  skin: rgb('#f3c9a2'), skinShade: rgb('#dfa985'), suit: rgb('#3b8a62'), suitDark: rgb('#27583f'), hat: rgb('#c23a44'),
  trim: rgb('#fff6e2'), belt: rgb('#4a2d1a'), buckle: rgb('#ffd76a'), boot: rgb('#3a2416'), eye: rgb('#ffffff'),
  pupil: rgb('#1c1420'), brow: rgb('#4a2d1a'), cheek: rgb('#ec9a86'), mouth: rgb('#7a3b2c'), bar: rgb('#17141a')
};

// ---------- tiny affine matrices: { m: 3x3 row-major, t } ----------
const IDENT = { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
function rotation(rx, ry, rz) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  const X = [1, 0, 0, 0, cx, -sx, 0, sx, cx], Y = [cy, 0, sy, 0, 1, 0, -sy, 0, cy], Z = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  return mul3(Y, mul3(X, Z));
}
function mul3(a, b) {
  const r = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
const apply = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
export function transform({ pos = [0, 0, 0], rot = [0, 0, 0], scale = 1 } = {}, parent = IDENT) {
  const m = mul3(parent.m, rotation(...rot).map(v => v * scale));
  const p = apply(parent.m, pos);
  return { m, t: [p[0] + parent.t[0], p[1] + parent.t[1], p[2] + parent.t[2]] };
}

// ---------- primitives, emitted through the current transform ----------
class Rig {
  constructor(sink, root, detail) {
    this.sink = sink; this.stack = [root]; this.detail = detail;
    this.seg = detail ? 12 : 8;
  }
  get cur() { return this.stack[this.stack.length - 1]; }
  at(pos, rot, fn) {
    this.stack.push(transform({ pos, rot }, this.cur));
    fn();
    this.stack.pop();
  }
  vert(p, n) {
    const { m, t } = this.cur, w = apply(m, p), v = apply(m, n);
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [[w[0] + t[0], w[1] + t[1], w[2] + t[2]], [v[0] / l, v[1] / l, v[2] / l]];
  }
  tri(a, b, c, na, nb, nc, color) {
    const A = this.vert(a, na), B = this.vert(b, nb), C = this.vert(c, nc);
    this.sink.tri(A[0], B[0], C[0], A[1], B[1], C[1], color);
  }
  quad(a, b, c, d, na, nb, nc, nd, color) {
    this.tri(a, b, c, na, nb, nc, color); this.tri(a, c, d, na, nc, nd, color);
  }
  box(cx, cy, cz, sx, sy, sz, color) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const faces = [
      [[1, 0, 0], [[hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz], [hx, -hy, hz]]],
      [[-1, 0, 0], [[-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz], [-hx, -hy, -hz]]],
      [[0, 1, 0], [[-hx, hy, -hz], [-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz]]],
      [[0, -1, 0], [[-hx, -hy, hz], [-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz]]],
      [[0, 0, 1], [[hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz], [-hx, -hy, hz]]],
      [[0, 0, -1], [[-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz], [hx, -hy, -hz]]]
    ];
    for (const [n, c] of faces) {
      const p = c.map(([x, y, z]) => [cx + x, cy + y, cz + z]);
      this.quad(p[0], p[1], p[2], p[3], n, n, n, n, color);
    }
  }
  // An ellipsoid with radii (rx, ry, rz).
  orb(cx, cy, cz, rx, ry, rz, color, segs = this.seg) {
    const lat = Math.max(4, segs >> 1);
    const P = (i, j) => {
      const f = -Math.PI / 2 + i * Math.PI / lat, a = j * Math.PI * 2 / segs;
      const x = Math.cos(f) * Math.cos(a), y = Math.sin(f), z = Math.cos(f) * Math.sin(a);
      return [[cx + x * rx, cy + y * ry, cz + z * rz], [x / rx, y / ry, z / rz]];
    };
    for (let i = 0; i < lat; i++) for (let j = 0; j < segs; j++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      if (i > 0) this.tri(a[0], c[0], d[0], a[1], c[1], d[1], color);
      if (i < lat - 1) this.tri(a[0], b[0], c[0], a[1], b[1], c[1], color);
    }
  }
  // Surface of revolution about y from [radius, height] pairs, bottom to top.
  lathe(profile, color, segs = this.seg) {
    for (let j = 0; j < profile.length - 1; j++) {
      const [r0, y0] = profile[j], [r1, y1] = profile[j + 1];
      const dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1, nr = dy / l, ny = -dr / l;
      for (let i = 0; i < segs; i++) {
        const a = i * Math.PI * 2 / segs, b = (i + 1) * Math.PI * 2 / segs;
        const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        this.quad([ca * r0, y0, sa * r0], [ca * r1, y1, sa * r1], [cb * r1, y1, sb * r1], [cb * r0, y0, sb * r0],
          [ca * nr, ny, sa * nr], [ca * nr, ny, sa * nr], [cb * nr, ny, sb * nr], [cb * nr, ny, sb * nr], color);
      }
    }
  }
}

// ---------- pose ----------
// pose: { t, yaw, look: [-1..1, -1..1], action, actionT 0..1, stride, hop, mask, still }
//   action: 'idle' | 'goalie' | 'swat' | 'spin' | 'thumbs' | 'wave' | 'walk'
export function jacobPose(pose = {}) {
  const t = pose.still ? 0 : pose.t || 0;
  const look = pose.look || [0, 0], at = Math.max(0, Math.min(1, pose.actionT ?? 0));
  const action = pose.action || 'idle';
  const stride = pose.stride ?? (action === 'walk' ? t * 7 : 0);
  const walk = action === 'walk' || pose.stride != null ? Math.sin(stride) : 0;
  const breathe = Math.sin(t * 2.1) * 0.008;
  const J = {
    yawExtra: 0, bodyY: breathe + (pose.hop || 0), crouch: 0,
    legL: walk * 0.55, legR: -walk * 0.55,
    armLx: -walk * 0.5, armLz: 0.08 + Math.sin(t * 1.3) * 0.02, armLbend: 0.15,
    armRx: walk * 0.5, armRz: 0.08 + Math.sin(t * 1.3 + 1) * 0.02, armRbend: 0.15,
    headX: look[1] * 0.28, headY: look[0] * 0.5, headZ: Math.sin(t * 0.8) * 0.03,
    hat: Math.sin(t * 2) * 0.12, blink: (t % 4.3) < 0.13 && !pose.still, thumb: false
  };
  if (action === 'goalie' || action === 'swat') {
    const swat = action === 'swat' ? Math.sin(at * Math.PI) : 0;
    J.crouch = 0.05 + Math.abs(Math.sin(t * 6)) * 0.01;
    J.legL = -0.35; J.legR = 0.35;
    J.armLz = 1.15 + swat * 0.2; J.armRz = 1.15 + swat * 0.2;
    J.armLx = -0.5 - swat * 0.9; J.armRx = -0.5 - swat * 0.9;
    J.armLbend = 0.2; J.armRbend = 0.2;
    J.bodyY -= J.crouch;
    if (action === 'swat') J.bodyY += swat * 0.08;
  } else if (action === 'spin') {
    const e = at * at * (3 - 2 * at);
    J.yawExtra = e * Math.PI * 2;
    J.bodyY += Math.sin(at * Math.PI) * 0.1;
    J.armLz = 0.9; J.armRz = 0.9;
  } else if (action === 'thumbs') {
    const up = Math.min(1, at * 3);
    J.armRx = -1.1 * up; J.armRz = 0.2; J.armRbend = 1.5 * up + 0.15; J.thumb = up > 0.5;
    J.headX = 0.08 * up; J.headY *= 1 - up * 0.6;
  } else if (action === 'wave') {
    J.armRz = 1.9; J.armRx = 0; J.armRbend = 0.5 + Math.sin(t * 9) * 0.5;
  }
  return J;
}

// ---------- the model ----------
export function buildJacob(sink, pose = {}, root = IDENT, detail = 1) {
  const C = COLORS, J = jacobPose(pose);
  const rig = new Rig(sink, transform({ rot: [0, J.yawExtra, 0] }, root), detail);
  const seg = rig.seg, hipY = 0.3 - J.crouch * 0.4;
  rig.at([0, J.bodyY, 0], [0, 0, 0], () => {
    // legs: striped stockings and curled boots
    for (const s of [-1, 1]) {
      const swing = s < 0 ? J.legL : J.legR;
      rig.at([s * 0.055, hipY, 0], [swing, 0, s * 0.04], () => {
        const bands = 6, len = hipY - 0.03;
        for (let k = 0; k < bands; k++) {
          const y0 = -len + k * len / bands, y1 = y0 + len / bands;
          rig.lathe([[0.042, y0], [0.042, y1]], k % 2 ? C.hat : C.trim, seg);
        }
        rig.orb(0, -len, 0.025, 0.05, 0.03, 0.075, C.boot, seg);
        rig.orb(0, -len + 0.012, 0.1, 0.02, 0.02, 0.03, C.boot, 6);
        rig.orb(0, -len + 0.03, 0.125, 0.014, 0.014, 0.014, C.buckle, 6);
      });
    }
    // tunic with a zigzag hem, belt, buckle, buttons and a frilled collar
    rig.at([0, hipY, 0], [0, 0, 0], () => {
      // V-taper: narrow waist, barrel chest, wide shoulders
      rig.lathe([[0.1, 0.0], [0.096, 0.1], [0.125, 0.19], [0.158, 0.25], [0.15, 0.285]], C.suit, seg);
      rig.lathe([[0.15, 0.285], [0.08, 0.3], [0, 0.305]], C.suit, seg);
      const points = detail ? 8 : 6;
      for (let k = 0; k < points; k++) {
        const a = k * Math.PI * 2 / points;
        rig.at([Math.cos(a) * 0.1, 0.012, Math.sin(a) * 0.1], [0, -a, 0], () => {
          rig.lathe([[0.034, 0.012], [0.0, -0.04]], C.suit, 4);
        });
      }
      rig.lathe([[0.1, 0.09], [0.103, 0.09], [0.103, 0.12], [0.099, 0.12]], C.belt, seg);
      rig.box(0, 0.105, 0.102, 0.06, 0.05, 0.012, C.buckle);
      rig.box(0, 0.105, 0.109, 0.024, 0.022, 0.008, C.belt);
      for (const by of [0.15, 0.2]) rig.orb(0, by, by < 0.17 ? 0.112 : 0.135, 0.012, 0.012, 0.01, C.trim, 6);
      rig.lathe([[0.06, 0.29], [0.1, 0.3], [0.1, 0.322], [0.06, 0.33]], C.trim, seg);
      rig.lathe([[0.052, 0.3], [0.052, 0.4]], C.skin, seg); // thick neck
    });
    // arms: shoulder swing, elbow bend, mitten
    for (const s of [-1, 1]) {
      const swing = s < 0 ? J.armLx : J.armRx, out = s < 0 ? J.armLz : J.armRz, bend = s < 0 ? J.armLbend : J.armRbend;
      rig.at([s * 0.178, hipY + 0.255, 0], [swing, 0, s * out], () => {
        rig.orb(0, 0.005, 0, 0.056, 0.05, 0.05, C.suit, 8); // delt
        rig.lathe([[0.036, -0.1], [0.052, -0.05], [0.05, -0.012]], C.skin, seg - 2); // bicep bulge
        rig.at([0, -0.1, 0], [-bend, 0, 0], () => {
          rig.orb(0, 0, 0, 0.045, 0.045, 0.045, C.skin, 8);
          rig.lathe([[0.03, -0.1], [0.044, -0.03], [0.04, 0]], C.skin, seg - 2); // forearm
          rig.lathe([[0.046, -0.112], [0.046, -0.098]], C.trim, seg - 2);
          rig.orb(0, -0.14, 0, 0.044, 0.044, 0.044, C.hat, 8);
          if (s > 0 && J.thumb) rig.orb(0, -0.185, 0.012, 0.016, 0.03, 0.016, C.hat, 6);
          else rig.orb(s * 0.025, -0.15, 0.028, 0.015, 0.015, 0.015, C.hat, 6);
        });
      });
    }
    // head: face, ears, features, hat
    rig.at([0, hipY + 0.315, 0], [J.headX, J.headY, J.headZ], () => {
      rig.at([0, 0.1, 0], [0, 0, 0], () => {
        rig.orb(0, 0.02, 0, 0.122, 0.118, 0.118, C.skin, seg); // cranium
        // chiselled jaw: a wide angular lower face, a square chin, a cleft
        rig.orb(0, -0.055, 0.012, 0.112, 0.07, 0.108, C.skin, 8);
        rig.box(0, -0.1, 0.06, 0.1, 0.055, 0.08, C.skin);
        rig.box(0, -0.105, 0.1, 0.008, 0.02, 0.006, C.skinShade);
        rig.box(0, -0.13, 0.06, 0.098, 0.006, 0.078, C.skinShade); // under-chin shadow
        for (const s of [-1, 1]) {
          rig.at([s * 0.118, 0.03, -0.01], [0.1, 0, s * (-1.25)], () => {
            rig.lathe([[0.034, 0], [0.02, 0.06], [0, 0.125]], C.skin, 6);
          });
          // eyes follow: pupils slide inside the whites
          const lx = (pose.look?.[0] || 0) * 0.011, ly = -(pose.look?.[1] || 0) * 0.011;
          rig.orb(s * 0.05, 0.035, 0.102, 0.022, J.blink ? 0.004 : 0.02, 0.02, C.eye, 8);
          if (!J.blink) rig.orb(s * 0.05 + lx, 0.035 + ly * 0.5, 0.118, 0.011, 0.013, 0.01, C.pupil, 6);
          rig.at([s * 0.05, 0.062, 0.108], [0, 0, s * 0.3], () => rig.box(0, 0, 0, 0.05, 0.016, 0.012, C.brow)); // heavy brow
        }
        rig.orb(0, 0.0, 0.12, 0.018, 0.022, 0.02, C.skinShade, 6);
        // a confident smirk, higher on one side
        for (let k = 0; k < 5; k++) {
          const u = k - 2;
          rig.orb(0.008 + u * 0.013, -0.078 + (u > 0 ? u * 0.005 : 0), 0.121, 0.0055, 0.0045, 0.005, C.mouth, 5);
        }
        if (pose.mask) {
          rig.orb(0, 0, 0.034, 0.14, 0.15, 0.12, C.trim, seg);
          for (const by of [-0.045, 0.01, 0.065]) rig.box(0, by, 0.145, 0.19, 0.012, 0.02, C.bar);
          rig.box(0, 0.01, 0.148, 0.012, 0.19, 0.02, C.bar);
        }
        // hat: cream band, then a three-piece cone that flops to one side, then the pom
        rig.lathe([[0.13, 0.082], [0.139, 0.09], [0.139, 0.12], [0.128, 0.128]], C.trim, seg);
        rig.at([-0.01, 0.1, -0.005], [-0.1, 0, -0.18 + J.hat * 0.2], () => {
          rig.lathe([[0.122, 0], [0.098, 0.1]], C.hat, seg);
          rig.at([0, 0.1, 0], [0, 0, -0.6 + J.hat * 0.5], () => {
            rig.lathe([[0.098, 0], [0.066, 0.09]], C.hat, seg);
            rig.at([0, 0.09, 0], [0, 0, -0.9 + J.hat * 0.6], () => {
              rig.lathe([[0.066, 0], [0.036, 0.085]], C.hat, seg);
              rig.at([0, 0.085, 0], [0, 0, -1.0 + J.hat * 0.5], () => {
                rig.lathe([[0.036, 0], [0.02, 0.05]], C.hat, seg - 2);
                rig.orb(0, 0.07, 0, 0.03, 0.03, 0.03, C.trim, 8);
              });
            });
          });
        });
      });
    });
  });
}

// ---------- Canvas 2D renderer ----------
const KEY = norm([-0.5, 0.75, 0.65]), FILL = norm([0.8, 0.15, 0.4]);
function norm(v) { const l = Math.hypot(...v); return v.map(x => x / l); }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// Draws Jacob with his feet at (x, y), `size` pixels tall to the hat tip.
export function renderJacob(ctx, x, y, size, pose = {}) {
  const tilt = pose.tilt ?? 0.14, view = transform({ rot: [tilt, pose.yaw || 0, 0] });
  const tris = [];
  buildJacob({ tri(a, b, c, na, nb, nc, color) {
    const n = [(na[0] + nb[0] + nc[0]) / 3, (na[1] + nb[1] + nc[1]) / 3, (na[2] + nb[2] + nc[2]) / 3];
    tris.push({ a, b, c, n, color, z: (a[2] + b[2] + c[2]) / 3 });
  } }, pose, view, pose.detail ?? 1);
  // soft contact shadow on the shelf
  const s = size;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(x + s * 0.03, y, s * 0.2, s * 0.045, 0, 0, Math.PI * 2); ctx.fill();
  const D = 6, persp = z => D / (D - z);
  const px = p => { const k = persp(p[2]); return [x + p[0] * s * k, y - p[1] * s * k]; };
  tris.sort((p, q) => p.z - q.z);
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(0.6, s / 160);
  for (const t of tris) {
    if (t.n[2] < -0.05) continue; // faces turned away
    const lit = 0.4 + 0.62 * Math.max(0, dot(t.n, KEY)) + 0.2 * Math.max(0, dot(t.n, FILL)) + 0.12 * Math.pow(1 - Math.abs(t.n[2]), 3);
    const col = `rgb(${Math.min(255, t.color[0] * lit) | 0},${Math.min(255, t.color[1] * lit) | 0},${Math.min(255, t.color[2] * lit) | 0})`;
    const A = px(t.a), B = px(t.b), Cc = px(t.c);
    ctx.fillStyle = col; ctx.strokeStyle = col;
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.lineTo(Cc[0], Cc[1]); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
