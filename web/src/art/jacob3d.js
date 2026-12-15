// Jacob Shelfley, 3D. Built entirely in code from smooth ellipsoids and
// lathes, so there are no model files. One mesh builder feeds two renderers:
//
//   renderJacob(ctx, x, y, size, pose)   Canvas 2D: a small software
//                                        rasteriser with a depth buffer and
//                                        smooth (Gouraud) lighting. Works on
//                                        every phone, no WebGPU needed.
//   buildJacob(sink, pose, root, detail) emits triangles with per-vertex
//                                        normals into any sink; the Ornament
//                                        Sorting Arena feeds its WebGPU prop
//                                        list with it.
//
// Model space: y up, he faces +z, feet at y = 0, hat tip at about y = 1.
// Like the paper form he ignores the decay dial on purpose.
//
// Acting: jacobPose() turns an action name plus a time into joint angles, and
// jacobActing(t, seed) is a looping routine (stance, flex, hat tip, shadow
// boxing, shrug, dance, wave...) that is different for every chapter banner.
//
// Colour is never the only cue: the stockings are striped, the tunic has
// buttons, a belt and a cream hem, and the hat has a cream band and pom, so
// the red and green parts are told apart by shape and pattern too.

const rgb = hex => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
export const COLORS = {
  skin: rgb('#f3c9a2'), skinShade: rgb('#e3ae88'), suit: rgb('#3b8a62'), suitDark: rgb('#27583f'), hat: rgb('#c23a44'),
  trim: rgb('#fff6e2'), belt: rgb('#4a2d1a'), buckle: rgb('#ffd76a'), boot: rgb('#3a2416'), eye: rgb('#ffffff'),
  pupil: rgb('#2a1a14'), mouth: rgb('#5e241c'), bar: rgb('#2a2630'), brow: rgb('#5a3820'), teeth: rgb('#fffaf0')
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

// A Catmull-Rom resample of a [radius, height] profile, so lathes come out round.
function smoothProfile(pts, sub) {
  if (pts.length < 3 || sub < 2) return pts;
  const out = [], P = i => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    for (let k = 0; k < sub; k++) {
      const u = k / sub, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
      const f = j => 0.5 * (2 * b[j] + (-a[j] + c[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * u * u * u);
      out.push([Math.max(0, f(0)), f(1)]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// ---------- primitives, emitted through the current transform ----------
const SEGS = [8, 12, 18];
class Rig {
  constructor(sink, root, detail) {
    this.sink = sink; this.stack = [root]; this.detail = detail;
    this.seg = SEGS[Math.max(0, Math.min(2, detail))];
    this.sub = [1, 2, 3][Math.max(0, Math.min(2, detail))];
  }
  get cur() { return this.stack[this.stack.length - 1]; }
  at(pos, rot, fn, scale = 1) {
    this.stack.push(transform({ pos, rot, scale }, this.cur));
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
  // A super-ellipsoid with radii (rx, ry, rz). e = 1 is a plain ellipsoid; below 1 it squares off.
  orb(cx, cy, cz, rx, ry, rz, color, e = 1, segs = this.seg) {
    const lat = Math.max(4, segs >> 1), pw = 2 / e;
    const spow = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k);
    const P = (i, j) => {
      const f = -Math.PI / 2 + i * Math.PI / lat, a = j * Math.PI * 2 / segs;
      const cf = spow(Math.cos(f), e), sf = spow(Math.sin(f), e), ca = spow(Math.cos(a), e), sa = spow(Math.sin(a), e);
      const x = cf * ca, y = sf, z = cf * sa;
      return [[cx + x * rx, cy + y * ry, cz + z * rz], [spow(x, pw - 1) / rx, spow(y, pw - 1) / ry, spow(z, pw - 1) / rz]];
    };
    for (let i = 0; i < lat; i++) for (let j = 0; j < segs; j++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      if (i > 0) this.tri(a[0], c[0], d[0], a[1], c[1], d[1], color);
      if (i < lat - 1) this.tri(a[0], b[0], c[0], a[1], b[1], c[1], color);
    }
  }
  // A super-ellipsoid whose points are pushed through warp(x, y, z) (unit space) before
  // scaling, with normals taken from the grid, so one smooth shell can have a jaw.
  warpOrb(cx, cy, cz, rx, ry, rz, color, e, warp, segs = this.seg) {
    const lat = Math.max(6, segs >> 1) + 2, spow = (v, k) => Math.sign(v) * Math.pow(Math.abs(v), k);
    const pos = (i, j) => {
      const f = -Math.PI / 2 + Math.max(0.0001, Math.min(lat - 0.0001, i)) * Math.PI / lat, a = j * Math.PI * 2 / segs;
      const q = warp(spow(Math.cos(f), e) * spow(Math.cos(a), e), spow(Math.sin(f), e), spow(Math.cos(f), e) * spow(Math.sin(a), e));
      return [cx + q[0] * rx, cy + q[1] * ry, cz + q[2] * rz];
    };
    const grid = [];
    for (let i = 0; i <= lat; i++) { grid.push([]); for (let j = 0; j <= segs; j++) grid[i].push(pos(i, j % segs)); }
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const nrm = (i, jj) => {
      const j = jj % segs;
      if (i <= 0) return [0, -1, 0];
      if (i >= lat) return [0, 1, 0];
      const du = sub(grid[i][j + 1], grid[i][(j - 1 + segs) % segs]), dv = sub(grid[i + 1][j], grid[i - 1][j]);
      let n = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
      const c = sub(grid[i][j], [cx, cy, cz]);
      if (n[0] * c[0] + n[1] * c[1] + n[2] * c[2] < 0) n = n.map(v => -v);
      return n;
    };
    for (let i = 0; i < lat; i++) for (let j = 0; j < segs; j++) {
      const a = [grid[i][j], nrm(i, j)], b = [grid[i + 1][j], nrm(i + 1, j)], c = [grid[i + 1][j + 1], nrm(i + 1, j + 1)], d = [grid[i][j + 1], nrm(i, j + 1)];
      if (i > 0) this.tri(a[0], c[0], d[0], a[1], c[1], d[1], color);
      if (i < lat - 1) this.tri(a[0], b[0], c[0], a[1], b[1], c[1], color);
    }
  }
  // Surface of revolution about y from [radius, height] pairs, bottom to top, smooth shaded.
  lathe(profile, color, segs = this.seg, smooth = true) {
    const pts = smooth ? smoothProfile(profile, this.sub) : profile;
    const segN = [];
    for (let j = 0; j < pts.length - 1; j++) {
      const dr = pts[j + 1][0] - pts[j][0], dy = pts[j + 1][1] - pts[j][1], l = Math.hypot(dr, dy) || 1;
      segN.push([dy / l, -dr / l]);
    }
    const vn = j => {
      if (!smooth) return null;
      const a = segN[Math.max(0, j - 1)], b = segN[Math.min(segN.length - 1, j)];
      const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1;
      return [x / l, y / l];
    };
    for (let j = 0; j < pts.length - 1; j++) {
      const [r0, y0] = pts[j], [r1, y1] = pts[j + 1];
      const n0 = vn(j) || segN[j], n1 = vn(j + 1) || segN[j];
      for (let i = 0; i < segs; i++) {
        const a = i * Math.PI * 2 / segs, b = (i + 1) * Math.PI * 2 / segs;
        const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        this.quad([ca * r0, y0, sa * r0], [ca * r1, y1, sa * r1], [cb * r1, y1, sb * r1], [cb * r0, y0, sb * r0],
          [ca * n0[0], n0[1], sa * n0[0]], [ca * n1[0], n1[1], sa * n1[0]], [cb * n1[0], n1[1], sb * n1[0]], [cb * n0[0], n0[1], sb * n0[0]], color);
      }
    }
  }
  // A ring (donut) of radius R and tube radius r, lying flat about y.
  torus(R, r, color, y = 0) {
    const prof = [];
    for (let k = 0; k <= 10; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 10; prof.push([R + r * Math.cos(a), y + r * Math.sin(a)]); }
    this.lathe(prof, color, this.seg, false);
  }
  // A thin round rod between two points.
  rod(p, q, r, color) {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], len = Math.hypot(...d) || 1e-6;
    this.at([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], [Math.acos(Math.max(-1, Math.min(1, d[1] / len))), Math.atan2(d[0], d[2]), 0], () => {
      this.lathe([[r, -len / 2], [r, len / 2]], color, 6, false);
    });
  }
}

// ---------- gestures ----------
const ease = u => u * u * (3 - 2 * u);
const clamp01 = v => Math.max(0, Math.min(1, v));
const bump = (u, a = 0.2, b = 0.8) => u < a ? ease(clamp01(u / a)) : u > b ? ease(clamp01((1 - u) / (1 - b))) : 1;
const lerp = (a, b, k) => a + (b - a) * k;
const bothArms = (J, f) => { J.armL = f(-1); J.armR = f(1); };

// Each gesture adjusts the joint set J for progress u (0..1) at time t.
// Arm joints per side: x (shoulder swing, negative = forward), z (out to the
// side), bx (elbow bend, forearm forward), bz (elbow bend in the arm's plane).
export const GESTURES = {
  stance: { dur: 2.4, fn(J, u, t) { // hands on hips, chest out, a little attitude
    const e = bump(u, 0.15, 0.85);
    bothArms(J, () => ({ x: lerp(0.05, -0.1, e), z: lerp(0.2, 0.62, e), bx: 0.1, bz: lerp(0.1, -1.7, e) }));
    J.headZ += Math.sin(t * 1.1) * 0.04 * e; J.headX -= 0.06 * e; J.puff = 0.02 * e; J.legSplay = 0.03 + 0.08 * e;
  } },
  flex: { dur: 3.6, fn(J, u, t) { // double biceps, grin, a quiver at the top
    const e = bump(u, 0.22, 0.82), hold = u > 0.3 && u < 0.78 ? 1 : 0, q = Math.sin(t * 34) * 0.012 * hold;
    bothArms(J, () => ({ x: -0.12 * e, z: lerp(0.25, 1.5, e) + q, bx: 0, bz: 1.95 * e + q }));
    J.puff = 0.07 * e; J.legSplay = 0.03 + 0.14 * e; J.crouch = 0.035 * e; J.headX = -0.1 * e; J.brow = -0.8 * e; J.mouth = hold ? 2 : 1;
    J.sparkle = hold * bump((u - 0.3) / 0.48, 0.2, 0.8); J.lean = -0.05 * e;
  } },
  sideFlex: { dur: 3.2, fn(J, u) { // turns, one arm curled, a wink
    const e = bump(u, 0.22, 0.82);
    J.yawExtra += -0.55 * e;
    J.armR = { x: -0.5 * e, z: lerp(0.25, 1.0, e), bx: 0, bz: 2.2 * e };
    J.armL = { x: -0.3 * e, z: lerp(0.25, 0.7, e), bx: 0.6 * e, bz: -0.8 * e };
    J.puff = 0.06 * e; J.headY += 0.55 * e; J.headX = -0.1 * e; J.mouth = 1; J.brow = -0.3 * e;
    J.blinkL = (u > 0.5 && u < 0.62) ? 1 : 0; J.sparkle = (u > 0.4 && u < 0.75) ? 1 : 0;
  } },
  hatTip: { dur: 2.6, fn(J, u) { // two fingers to the brim, a nod and a wink
    const e = bump(u, 0.25, 0.7), nod = Math.sin(clamp01((u - 0.3) / 0.35) * Math.PI);
    J.armR = { x: -2.45 * e, z: 0.2 + 0.1 * e, bx: 1.2 * e, bz: -0.75 * e };
    J.headX += 0.2 * nod; J.headZ += 0.07 * e; J.mouth = 1; J.brow = -0.2 * e; J.hat -= 0.2 * nod;
    J.blinkR = (u > 0.45 && u < 0.58) ? 1 : 0; J.lean = 0.04 * e;
  } },
  shadowbox: { dur: 3.6, fn(J, u, t) { // bounces and throws jabs
    const e = bump(u, 0.12, 0.88), p = u * 7;
    const jr = Math.max(0, Math.sin(p * Math.PI)), jl = Math.max(0, -Math.sin(p * Math.PI));
    J.armR = { x: lerp(0.05, -0.9 - jr * 0.75, e), z: lerp(0.2, 0.18, e), bx: lerp(0.1, 1.7 - jr * 1.55, e), bz: 0 };
    J.armL = { x: lerp(0.05, -0.9 - jl * 0.75, e), z: lerp(0.2, 0.2, e), bx: lerp(0.1, 1.7 - jl * 1.55, e), bz: 0 };
    J.twist = (jl - jr) * 0.45 * e; J.bodyY += Math.abs(Math.sin(t * 9)) * 0.02 * e; J.crouch = 0.04 * e; J.legSplay = 0.03 + 0.12 * e;
    J.headX = 0.14 * e; J.mouth = 2; J.brow = -0.9 * e; J.lean = 0.12 * e;
  } },
  shrug: { dur: 2.2, fn(J, u) { // "what did you expect"
    const e = bump(u, 0.25, 0.75);
    bothArms(J, () => ({ x: -0.45 * e, z: lerp(0.2, 0.55, e), bx: 1.1 * e, bz: 0.35 * e }));
    J.shrug = 0.035 * e; J.headZ += 0.14 * e; J.mouth = 3; J.brow = 0.9 * e; J.headX += 0.05 * e;
  } },
  dance: { dur: 4.2, fn(J, u, t) { // raise the roof, hips going
    const e = bump(u, 0.12, 0.88), b = Math.sin(t * 9);
    bothArms(J, () => ({ x: -1.25 * e, z: 0.35 * e, bx: lerp(0.1, 1.9 + b * 0.55, e), bz: 0 }));
    J.bodyY += Math.abs(b) * 0.03 * e; J.sway = Math.sin(t * 4.5) * 0.12 * e; J.twist = Math.sin(t * 4.5) * 0.25 * e;
    J.legSplay = 0.03 + 0.1 * e; J.mouth = 1; J.headZ += Math.sin(t * 4.5) * 0.12 * e;
  } },
  wave: { dur: 2.6, fn(J, u, t) {
    const e = bump(u, 0.2, 0.82);
    J.armR = { x: -0.15 * e, z: lerp(0.2, 2.5, e), bx: 0, bz: Math.sin(t * 10) * 0.55 * e };
    J.mouth = 1; J.headZ += 0.08 * e; J.brow = -0.3 * e;
  } },
  thumbs: { dur: 2.4, fn(J, u) {
    const e = bump(u, 0.25, 0.8);
    J.armR = { x: -0.95 * e, z: 0.28, bx: 1.5 * e, bz: 0 };
    J.thumb = e > 0.5; J.headX += 0.06 * e; J.mouth = 1; J.blinkR = (u > 0.5 && u < 0.6) ? 1 : 0;
  } },
  spin: { dur: 2.0, fn(J, u) { // the smug spin
    J.yawExtra += ease(u) * Math.PI * 2; J.bodyY += Math.sin(u * Math.PI) * 0.09; J.mouth = 1;
    bothArms(J, () => ({ x: 0, z: 0.9 * Math.sin(u * Math.PI) + 0.2, bx: 0.3, bz: 0 }));
  } },
  lookAround: { dur: 3.0, fn(J, u) { // suspicious glances
    J.headY += Math.sin(u * Math.PI * 2) * 0.6; J.headX += 0.04; J.brow = 0.3; J.hat += Math.sin(u * 12) * 0.1;
    J.eyeX = Math.sin(u * Math.PI * 2 + 0.6);
  } },
  // Penalty Box goalie
  goalie: { dur: 1, fn(J, u, t) {
    J.crouch = 0.05 + Math.abs(Math.sin(t * 6)) * 0.01; J.legSplay = 0.25;
    bothArms(J, () => ({ x: -0.5, z: 1.15, bx: 0.2, bz: 0.1 }));
    J.mouth = 2; J.brow = -0.7; J.headX += 0.08;
  } },
  swat: { dur: 1, fn(J, u) {
    const sw = Math.sin(clamp01(u) * Math.PI);
    J.crouch = 0.05; J.legSplay = 0.25;
    bothArms(J, () => ({ x: -0.5 - sw * 0.9, z: 1.15 + sw * 0.2, bx: 0.2, bz: 0.1 }));
    J.bodyY += sw * 0.06; J.mouth = 3; J.brow = -0.9; J.twist = sw * 0.2;
  } }
};

// Per-chapter routines: the same gestures in a different order, facing and
// mood, so no two banners look alike. seed is the chapter index.
const ROUTINES = [
  ['stance', 'flex', 'wave', 'spin'],
  ['stance', 'shadowbox', 'hatTip', 'lookAround'],
  ['lookAround', 'shrug', 'flex', 'thumbs'],
  ['stance', 'dance', 'sideFlex', 'wave'],
  ['hatTip', 'sideFlex', 'stance', 'shadowbox'],
  ['stance', 'spin', 'shrug', 'flex'],
  ['dance', 'lookAround', 'flex', 'thumbs'],
  ['stance', 'sideFlex', 'dance', 'hatTip']
];
// Returns { action, actionT, yaw } for time t.
export function jacobActing(t, seed = 0) {
  const list = ROUTINES[((seed % ROUTINES.length) + ROUTINES.length) % ROUTINES.length];
  const rest = 1.2, yaw = ((seed % 3) - 1) * 0.12;
  const total = list.reduce((s, g) => s + GESTURES[g].dur + rest, 0);
  let k = (t + seed * 1.7) % total;
  for (const g of list) {
    const d = GESTURES[g].dur;
    if (k < d) return { action: g, actionT: k / d, yaw };
    k -= d;
    if (k < rest) return { action: 'idle', actionT: 0, yaw };
    k -= rest;
  }
  return { action: 'idle', actionT: 0, yaw };
}

// ---------- pose ----------
// pose: { t, yaw, look: [-1..1, -1..1], action, actionT 0..1, stride, hop, mask, still }
export function jacobPose(pose = {}) {
  const t = pose.still ? 0 : pose.t || 0;
  const look = pose.look || [0, 0];
  const action = pose.action || 'idle';
  const stride = pose.stride ?? (action === 'walk' ? t * 7 : 0);
  const walk = action === 'walk' || pose.stride != null ? Math.sin(stride) : 0;
  const arm = (side, swing) => ({ x: swing, z: 0.2 + Math.sin(t * 1.3 + (side === 'L' ? 0 : 1)) * 0.02, bx: 0.12, bz: 0.08 });
  const J = {
    yawExtra: 0, bodyY: Math.sin(t * 2.1) * 0.008 + (pose.hop || 0), crouch: 0, lean: 0, twist: 0, sway: 0, puff: Math.sin(t * 2.1) * 0.006,
    legSplay: 0.03, legL: walk * 0.55, legR: -walk * 0.55, shrug: 0,
    armL: arm('L', -walk * 0.5), armR: arm('R', walk * 0.5),
    headX: look[1] * 0.28 + 0.03, headY: look[0] * 0.5, headZ: Math.sin(t * 0.8) * 0.03,
    hat: Math.sin(t * 2) * 0.12, brow: 0, mouth: 0, eyeX: 0, thumb: false, sparkle: 0, blinkL: 0, blinkR: 0
  };
  // a blink every few seconds (smooth), independent of the gesture; winks add to it
  let blink = 0;
  if (!pose.still) { const ph = (t % 3.7) / 0.2; blink = ph < 1 ? Math.sin(ph * Math.PI) : 0; }
  const g = GESTURES[action];
  if (g) g.fn(J, clamp01(pose.actionT ?? 0), t);
  J.blinkL = Math.max(J.blinkL, blink); J.blinkR = Math.max(J.blinkR, blink);
  if (pose.mask && J.mouth === 0) J.mouth = 1;
  return J;
}

// ---------- the model ----------
export function buildJacob(sink, pose = {}, root = IDENT, detail = 2) {
  const C = COLORS, J = jacobPose(pose);
  const rig = new Rig(sink, transform({ rot: [0, J.yawExtra, 0] }, root), detail);
  const seg = rig.seg, hipY = 0.3 - J.crouch * 0.5;
  const look = pose.look || [0, 0];
  rig.at([0, J.bodyY, 0], [0, 0, J.sway * 0.3], () => {
    // legs: striped stockings, round boots with a jingle-bell toe
    for (const s of [-1, 1]) {
      const swing = s < 0 ? J.legL : J.legR;
      rig.at([s * 0.058, hipY, 0], [swing, 0, s * J.legSplay], () => {
        const bands = 6, len = hipY - 0.035, r = y => 0.046 - 0.012 * (y / -len);
        for (let k = 0; k < bands; k++) {
          const y0 = -len + k * len / bands, y1 = y0 + len / bands;
          rig.lathe([[r(y0), y0], [r(y1), y1]], k % 2 ? C.hat : C.trim, seg, false);
        }
        rig.orb(0, -len + 0.002, 0.026, 0.052, 0.033, 0.08, C.boot, 1);
        rig.orb(0, -len + 0.03, 0.105, 0.022, 0.024, 0.03, C.boot, 1);
        rig.orb(0, -len + 0.05, 0.13, 0.016, 0.016, 0.016, C.buckle, 1);
      });
    }
    rig.at([0, hipY, 0], [J.lean, J.twist, 0], () => {
      // tunic: narrow waist, barrel chest, wide shoulders, one smooth shell
      rig.lathe([[0.1, 0.0], [0.103, 0.07], [0.125, 0.15], [0.152, 0.22], [0.15, 0.275], [0.115, 0.31], [0.06, 0.325], [0, 0.33]], C.suit, seg);
      for (const s of [-1, 1]) rig.orb(s * 0.062, 0.21, 0.078, 0.07, 0.052, 0.06, C.suit, 1);
      rig.torus(0.104, 0.02, C.trim, 0.0); // cream hem
      rig.lathe([[0.1, 0.085], [0.106, 0.09], [0.106, 0.125], [0.1, 0.13]], C.belt, seg);
      rig.orb(0, 0.107, 0.104, 0.034, 0.028, 0.012, C.buckle, 0.6);
      rig.orb(0, 0.107, 0.114, 0.014, 0.012, 0.006, C.belt, 0.6);
      for (const [by, bz] of [[0.165, 0.128], [0.215, 0.148]]) rig.orb(0, by, bz, 0.012, 0.012, 0.01, C.trim);
      rig.torus(0.07, 0.022, C.trim, 0.318); // collar
      rig.lathe([[0.05, 0.3], [0.052, 0.42]], C.skin, seg); // thick neck
      // arms: shoulder cap, bulging bicep, forearm, mitten
      for (const s of [-1, 1]) {
        const A = s < 0 ? J.armL : J.armR;
        rig.at([s * 0.172, 0.255 + J.shrug, 0], [A.x, 0, s * A.z], () => {
          rig.orb(0, 0.003, 0, 0.058, 0.052, 0.054, C.suit, 1);
          rig.lathe([[0.034, -0.105], [0.046, -0.07], [0.054, -0.04], [0.05, -0.01]], C.skin, seg);
          rig.at([0, -0.1, 0], [-A.bx, 0, s * A.bz], () => {
            rig.orb(0, 0, 0, 0.043, 0.043, 0.043, C.skin, 1);
            rig.lathe([[0.03, -0.1], [0.04, -0.05], [0.043, -0.005]], C.skin, seg);
            rig.torus(0.034, 0.012, C.trim, -0.105);
            rig.orb(0, -0.14, 0, 0.044, 0.044, 0.044, C.hat, 1);
            if (s > 0 && J.thumb) rig.orb(0, -0.185, 0.012, 0.017, 0.032, 0.017, C.hat, 1);
            else rig.orb(s * 0.026, -0.152, 0.028, 0.016, 0.016, 0.016, C.hat, 1);
          });
        });
      }
      // head
      rig.at([0, 0.315, 0], [J.headX, J.headY, J.headZ], () => headAndHat(rig, J, pose, look, C, seg));
    });
  });
}

function headAndHat(rig, J, pose, look, C, seg) {
  rig.at([0, 0.128, 0], [0, 0, 0], () => {
    // a rounded, square-ish chiselled head: cranium, wide jaw, strong chin, cheekbones
    // one smooth shell: broad at the cheekbones, tapering to a square, forward chin
    rig.warpOrb(0, 0.0, 0, 0.125, 0.132, 0.118, C.skin, 0.78, (x, y, z) => {
      const k = Math.max(0, Math.min(1, (-y - 0.35) / 0.65)), sm = k * k * (3 - 2 * k);
      return [x * (1 - 0.42 * sm), y, z * (1 - 0.1 * sm) + (z > 0 ? 0.07 * sm : 0)];
    });
    // ears: short and soft, with a gentle point
    for (const s of [-1, 1]) rig.at([s * 0.118, 0.02, -0.01], [0.1, 0, s * -1.2], () => {
      rig.lathe([[0.03, 0], [0.034, 0.022], [0.026, 0.045], [0.012, 0.064], [0, 0.072]], C.skin, 8);
    });
    // eyes: white, a pupil that follows, and an eyelid that really closes
    const ex = (look[0] || 0) * 0.011 + J.eyeX * 0.012, ey = -(look[1] || 0) * 0.009;
    for (const s of [-1, 1]) {
      const b = s < 0 ? J.blinkL : J.blinkR, cx = s * 0.049, cy = 0.036;
      rig.orb(cx, cy, 0.1, 0.025, 0.028, 0.02, C.eye, 1);
      rig.orb(cx + ex, cy + ey, 0.117, 0.0125, 0.015, 0.009, C.pupil, 1, 8);
      rig.orb(cx + ex + 0.004, cy + ey + 0.005, 0.124, 0.0035, 0.0035, 0.003, C.eye, 1, 6);
      if (b > 0.02) rig.orb(cx, cy + 0.03 * (1 - b) + 0.004, 0.1, 0.0285, 0.031, 0.0225, C.skin, 1);
      // brow: a thick, rounded bar that frowns or lifts with the mood
      rig.at([s * 0.05, 0.072 + (J.brow > 0 ? J.brow * 0.012 : J.brow * 0.006), 0.103], [0, 0, s * (0.12 + J.brow * 0.24)], () => rig.orb(0, 0, 0, 0.031, 0.0085, 0.012, C.brow, 1, 8));
    }
    rig.orb(0, -0.002, 0.113, 0.019, 0.023, 0.022, C.skinShade, 1);
    mouth(rig, J.mouth, C);
    if (pose.mask) goalieMask(rig, C);
    // hat: a cream band, then a soft bendy cone that flops over, ending in a pom
    rig.at([0, 0.085, -0.004], [-0.12, 0, -0.1], () => {
      rig.torus(0.122, 0.019, C.trim, 0.0);
      const bends = [-0.2, -0.32, -0.42, -0.5, -0.58];
      const rec = (i, r) => {
        if (i >= bends.length) { rig.orb(0, 0.045, 0, 0.034, 0.034, 0.034, C.trim, 1); return; }
        const len = 0.055, r1 = r * (1 - 0.18 - i * 0.045);
        rig.at([0, 0, 0], [0, 0, bends[i] + J.hat * (0.05 + i * 0.06)], () => {
          rig.lathe([[r, 0], [r1, len]], C.hat, seg, false);
          rig.orb(0, len, 0, r1, r1 * 0.9, r1, C.hat, 1, Math.max(8, seg - 2));
          rig.at([0, len, 0], [0, 0, 0], () => rec(i + 1, r1));
        });
      };
      rec(0, 0.118);
    });
  });
}

// Mouth shapes: 0 smirk, 1 grin, 2 gritted teeth, 3 open ("oh")
function mouth(rig, kind, C) {
  const y = -0.066, z = 0.113;
  if (kind === 3) { rig.orb(0.004, y, z, 0.016, 0.02, 0.01, C.mouth, 1, 8); return; }
  if (kind === 2) {
    rig.orb(0, y, z, 0.04, 0.017, 0.012, C.teeth, 0.7, 10);
    for (const dx of [-0.02, -0.007, 0.007, 0.02]) rig.orb(dx, y, z + 0.011, 0.0025, 0.016, 0.002, C.mouth, 1, 5);
    return;
  }
  const n = 7, wide = kind === 1 ? 0.05 : 0.036, curl = kind === 1 ? 0.014 : 0.006;
  if (kind === 1) rig.orb(0.004, y + 0.004, z - 0.001, wide * 0.8, 0.012, 0.008, C.teeth, 0.8, 10);
  for (let k = 0; k < n; k++) {
    const u = k / (n - 1) * 2 - 1;
    rig.orb(0.006 + u * wide, y + 0.002 + u * u * curl + (kind === 0 && u > 0 ? u * 0.007 : 0), z + 0.002 - Math.abs(u) * 0.01, 0.0058, 0.0048, 0.005, C.mouth, 1, 6);
  }
}

// A hockey goalie mask: a cream cage over the face, with room for the eyes.
function goalieMask(rig, C) {
  const bars = (y, r) => {
    let prev = null;
    for (let k = 0; k <= 8; k++) {
      const a = -1.1 + k * 2.2 / 8, p = [Math.sin(a) * 0.14, y, Math.cos(a) * 0.13];
      if (prev) rig.rod(prev, p, r, C.bar);
      prev = p;
    }
  };
  bars(-0.06, 0.0065); bars(-0.012, 0.0065); bars(0.052, 0.0065);
  for (const dx of [-0.045, 0.045]) rig.rod([dx, 0.085, 0.133], [dx * 1.15, -0.11, 0.1], 0.006, C.bar);
  rig.torus(0.125, 0.014, C.trim, 0.075); // forehead band
  for (const s of [-1, 1]) rig.orb(s * 0.118, -0.03, 0.04, 0.012, 0.075, 0.075, C.trim, 0.7);
  rig.orb(0, -0.126, 0.07, 0.062, 0.02, 0.048, C.trim, 0.8);
}

// ---------- Canvas 2D renderer: depth-buffered, smooth-shaded ----------
const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); };
const KEY = norm([-0.5, 0.7, 0.7]), FILL = norm([0.85, 0.1, 0.45]), HALF = norm([-0.5, 0.7, 1.7]);
let scratch = null;

// Draws Jacob with his feet at (x, y), `size` pixels tall to the hat tip.
export function renderJacob(ctx, x, y, size, pose = {}) {
  const tilt = pose.tilt ?? 0.12, view = transform({ rot: [tilt, pose.yaw || 0, 0] });
  const ss = pose.supersample ?? (size < 340 ? 1.6 : 1.2);
  const tris = [];
  buildJacob({ tri(a, b, c, na, nb, nc, color) { tris.push(a, b, c, na, nb, nc, color); } }, pose, view, pose.detail ?? 2);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.28)'; // soft contact shadow
  ctx.beginPath(); ctx.ellipse(x + size * 0.03, y, size * 0.21, size * 0.045, 0, 0, Math.PI * 2); ctx.fill();
  const bw = Math.ceil(size * 1.3 * ss), bh = Math.ceil(size * 1.3 * ss), s = size * ss, D = 6;
  const ox = bw / 2, oy = bh - size * 0.1 * ss;
  if (!scratch || scratch.w !== bw || scratch.h !== bh) {
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bw, bh) : Object.assign(document.createElement('canvas'), { width: bw, height: bh });
    const c2 = cv.getContext('2d');
    scratch = { w: bw, h: bh, cv, c2, img: c2.createImageData(bw, bh), z: new Float32Array(bw * bh) };
  }
  const { img, z: zb } = scratch, px = img.data;
  px.fill(0); zb.fill(-1e9);
  const shadeAt = n => {
    const d1 = Math.max(0, n[0] * KEY[0] + n[1] * KEY[1] + n[2] * KEY[2]), d2 = Math.max(0, n[0] * FILL[0] + n[1] * FILL[1] + n[2] * FILL[2]);
    return 0.5 + 0.62 * d1 + 0.18 * d2 + Math.pow(1 - Math.max(0, n[2]), 3) * 0.12;
  };
  const specAt = n => Math.pow(Math.max(0, n[0] * HALF[0] + n[1] * HALF[1] + n[2] * HALF[2]), 22) * 0.16;
  const proj = p => { const k = D / (D - p[2]); return [ox + p[0] * s * k, oy - p[1] * s * k, p[2]]; };
  for (let i = 0; i < tris.length; i += 7) {
    const na = tris[i + 3], nb = tris[i + 4], nc = tris[i + 5];
    if ((na[2] + nb[2] + nc[2]) / 3 < -0.15) continue;
    const A = proj(tris[i]), B = proj(tris[i + 1]), Cc = proj(tris[i + 2]), col = tris[i + 6];
    const area = (B[0] - A[0]) * (Cc[1] - A[1]) - (Cc[0] - A[0]) * (B[1] - A[1]);
    if (Math.abs(area) < 1e-6) continue;
    const sa = shadeAt(na), sb = shadeAt(nb), sc = shadeAt(nc), pa = specAt(na), pb = specAt(nb), pc = specAt(nc);
    const minX = Math.max(0, Math.floor(Math.min(A[0], B[0], Cc[0]))), maxX = Math.min(bw - 1, Math.ceil(Math.max(A[0], B[0], Cc[0])));
    const minY = Math.max(0, Math.floor(Math.min(A[1], B[1], Cc[1]))), maxY = Math.min(bh - 1, Math.ceil(Math.max(A[1], B[1], Cc[1])));
    const inv = 1 / area;
    for (let yy = minY; yy <= maxY; yy++) for (let xx = minX; xx <= maxX; xx++) {
      const qx = xx + 0.5, qy = yy + 0.5;
      const w0 = ((B[0] - qx) * (Cc[1] - qy) - (Cc[0] - qx) * (B[1] - qy)) * inv;
      const w1 = ((Cc[0] - qx) * (A[1] - qy) - (A[0] - qx) * (Cc[1] - qy)) * inv;
      const w2 = 1 - w0 - w1;
      if (w0 < -0.001 || w1 < -0.001 || w2 < -0.001) continue;
      const zz = w0 * A[2] + w1 * B[2] + w2 * Cc[2], idx = yy * bw + xx;
      if (zz <= zb[idx]) continue;
      zb[idx] = zz;
      const sh = w0 * sa + w1 * sb + w2 * sc, sp = (w0 * pa + w1 * pb + w2 * pc) * 255, o = idx * 4;
      px[o] = Math.min(255, col[0] * sh + sp); px[o + 1] = Math.min(255, col[1] * sh + sp); px[o + 2] = Math.min(255, col[2] * sh + sp); px[o + 3] = 255;
    }
  }
  scratch.c2.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(scratch.cv, x - ox / ss, y - oy / ss, bw / ss, bh / ss);
  // sparkles on a flex
  const J = jacobPose(pose);
  if (J.sparkle > 0.05) {
    const t = pose.t || 0;
    for (const [dx, dy, ph] of [[-0.3, -0.64, 0], [0.31, -0.6, 1.7], [0.0, -0.98, 3.1]]) {
      const k = J.sparkle * (0.5 + 0.5 * Math.sin(t * 9 + ph)), r = size * 0.05 * k;
      if (r < 1) continue;
      const cx = x + dx * size, cy = y + dy * size;
      ctx.fillStyle = '#fff6c8';
      ctx.beginPath();
      for (let q = 0; q < 8; q++) { const a = q * Math.PI / 4, rr = q % 2 ? r * 0.28 : r; ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}
