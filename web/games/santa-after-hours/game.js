// Santa After Hours: nightmare sequence.
// Ported from the hallway demo. Gameplay numbers follow the integration
// prompt. Art and audio are procedural (src/art/santa.js, src/core/audio.js).
//
// GOAL: the Nightmare toll (chosen by the project owner). This plays straight after the
// game it is paired with in the story. The points you just earned there are
// the stake. Survive until dawn (45 s) to keep them; every catch, Santa takes
// a quarter of the stake and you earn naughty points. Lose all four quarters
// and you wake up early with nothing. The kept stake pays out as Santa After
// Hours points, so the paired game's own score is never rewritten.
//
// You are stuck in the hallway: stand in Santa's sight too long and he
// chases; while he chases you back away; crouch behind presents to break his
// line of sight. Hide in one spot too long and he comes to check.

import { Pen, PRESENT_STYLES, patternQuad } from '../../src/art/kit.js';
import { SantaPuppet, EMOTES, ROUTINE, dancePose } from '../../src/art/santa.js';
import { XAudio } from '../../src/core/audio.js';
import { XInput } from '../../src/core/input.js';
import { TouchStick } from '../../src/core/stick.js';
import { profileFor } from '../../src/core/decay.js';

const XG = window.XG26;
const ctxInfo = XG?.context || { decay: Number(new URLSearchParams(location.search).get('decay')) || 0, displayName: 'Unregistered Elf', standalone: true };
const look = profileFor(ctxInfo.decay);

const GOAL = {
  dawn: 45,             // seconds to survive
  cut: 0.25,            // share of the stake Santa takes per catch
  naughtyPerCatch: 25,  // four catches reach the 100 cap
  defaultStake: 1000,   // stake when played on its own
  maxNaughty: 100,      // naughty cap per visit (games.js, bridge.js, worker)
  maxStake: 1500,       // this game's nice cap (games.js)
  suspicious: 6         // seconds hidden in one spot before Santa checks
};
// ESCALATION. Santa After Hours is a penalty that can repeat. `level` is how
// many times this player has had the nightmare (1 = first). Every repeat is
// harder; the numbers flatten out at level 6 so it stays beatable with sprint.
const level = Math.max(1, Math.floor(Number(ctxInfo.level ?? new URLSearchParams(location.search).get('level')) || 1));
const L = Math.min(level, 6) - 1;   // 0..5
const HARDER = {
  dawn: 45,                             // the storyline promises 45 s every time
  notice: Math.max(0.25, 0.6 - 0.07 * L),  // how fast he spots you
  santaChase: Math.min(5.9, 4.95 + 0.2 * L), // chase speed (sprint is 6.2)
  patrol: 1 + 0.15 * L,                  // patrol speed multiplier
  cut: L >= 4 ? 0.5 : L >= 2 ? 0.34 : 0.25, // share of the stake per catch
  suspicious: Math.max(2.5, 6 - 0.7 * L),   // seconds hidden before he checks
  blackouts: L >= 2,                     // the lamps start failing
  // Present patterns slide, in cells per second [x, y]. Nightmare #1 is still;
  // each repeat sets another pattern moving (the dots first). `plain` is the
  // yellow box: its ribbon's two bands wander independently [x, y] rad/s.
  motion: [
    {},
    { dots: [0.6, 0], plain: [0.9, 0.6] },
    { dots: [0.6, 0], stripes: [-0.5, 0], plain: [0.9, 0.6] },
    { dots: [0.6, 0], stripes: [-0.5, 0], stars: [0, 0.5], plain: [1.1, 0.75] },
    { dots: [0.9, 0.3], stripes: [-0.8, 0], stars: [0.3, 0.7], plain: [1.5, 1.0] },
    { dots: [1.3, 0.5], stripes: [-1.2, 0], stars: [0.5, 1], plain: [2.0, 1.4] }
  ][L]
};
GOAL.dawn = HARDER.dawn;
GOAL.cut = HARDER.cut;
GOAL.suspicious = HARDER.suspicious;

const stake = Math.max(0, Math.min(GOAL.maxStake, Math.round(Number(ctxInfo.stake ?? GOAL.defaultStake)) || 0));
const stakeFrom = ctxInfo.stakeFrom || null;

// Numbers from the integration prompt.
const N = {
  patrolDepth: 5.7, notice: HARDER.notice, retreat: 4.35, santaChase: HARDER.santaChase, sprint: 6.2, crouchRetreat: 2.5,
  catchDepth: 1.35, catchLateral: 0.58, coverSpacing: 7.4, coverHeight: 1.38, standEye: 1.65, crouchEye: 0.68,
  scareLength: 1.05, catchGrace: 1.25, hallHalf: 3.4, ceiling: 3.4, near: 0.24, bay: 2.35
};

const $ = s => document.querySelector(s);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const pen = new Pen(ctx, look);
const puppet = new SantaPuppet(pen);
const settings = (() => { try { return JSON.parse(localStorage.getItem('xg26.settings')) || {}; } catch (_) { return {}; } })();
const audio = new XAudio({ decay: look.decay, muted: true, musicVolume: 0.3 });
const input = new XInput({ target: canvas });
// Touch moves with the shared thumb stick, like the other games.
const stick = new TouchStick({ area: canvas, layer: $('#stage') });
stick.show(false);
const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
// The shared Settings can also ask for reduced motion (bridge sets html[data-reduce-motion]).
const reducedMotion = { get matches() { return motionQuery.matches || 'reduceMotion' in document.documentElement.dataset; } };
// With the bridge, the shared frame draws the intro, menu and results cards.
const framed = typeof XG?.frame === 'function';
const coarse = matchMedia('(any-pointer: coarse)');

let width = 0, height = 0;
let running = false, started = false, finished = false;
let time = 0, previous, runTime = 0;
let effectsOn = false;
let styleRun = [];
const S = {};
function reset() {
  Object.assign(S, {
    player: { x: 0, z: 0 }, santa: { x: -1.35, z: N.patrolDepth }, eye: N.standEye,
    facing: 1, patrolTarget: 1.75, stride: 0, effort: 0, retreatSpeed: 0,
    sightTime: -1.5 /* a moment for your eyes to adjust */, catchGrace: 0, scareAge: -1,  hidden: false, catches: 0, budget: delay(), hiddenTime: 0,
    emote: null, nextEmote: 4, emoteIndex: 0, blinkAt: 2, blocked: false, mood: null, crouchToggle: false, sprintToggle: false,
    forgive: 0, forgiven: 0   // Nightmare Head Start perk: catches Santa lets go
  });
  runTime = 0;
  finished = false;
  styleRun = [];
  XG?.newRun();
}
reset();

function delay() { return 5 + Math.random() * 9; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const toward = (v, t, step) => v + clamp(t - v, -step, step);

// ---------- projection and scene ----------
const focal = () => Math.min(width * 0.92, height * 0.97);
const horizonY = () => height * 0.44;
function project(x, y, z) {
  const s = focal() / Math.max(N.near, z - S.player.z);
  return [width * 0.5 + (x - S.player.x) * s, horizonY() + (S.eye - y) * s];
}
function quad(points) { return points.map(p => project(...p)); }
function fillQuad(q, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  q.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fill();
  if (look.tier >= 3) { ctx.strokeStyle = '#000'; ctx.lineWidth = look.tier; ctx.stroke(); }
}

function hallway() {
  ctx.fillStyle = '#151015';
  ctx.fillRect(0, 0, width, height);
  const first = Math.floor((S.player.z + N.near) / N.bay);
  for (let bay = first + 20; bay >= first; bay--) {
    const z0 = Math.max(S.player.z + N.near, bay * N.bay), z1 = (bay + 1) * N.bay;
    const L = -N.hallHalf, R = N.hallHalf;
    const fog = clamp(1 - (z0 - S.player.z) / 48, 0, 1);
    const alt = bay % 2 === 0;
    const tone = (r, g, b) => `rgb(${Math.round(19 + r * fog)} ${Math.round(14 + g * fog)} ${Math.round(18 + b * fog)})`;
    fillQuad(quad([[L, 0, z0], [R, 0, z0], [R, 0, z1], [L, 0, z1]]), tone(alt ? 39 : 33, 19, 13));
    fillQuad(quad([[L, N.ceiling, z0], [R, N.ceiling, z0], [R, N.ceiling, z1], [L, N.ceiling, z1]]), tone(11, 7, 8));
    for (const w of [L, R]) {
      fillQuad(quad([[w, 0, z0], [w, 0, z1], [w, N.ceiling, z1], [w, N.ceiling, z0]]), tone(alt ? 43 : 33, 16, 21));
      fillQuad(quad([[w, 0, z0], [w, 0, z1], [w, 0.29, z1], [w, 0.29, z0]]), tone(25, 12, 10));
      fillQuad(quad([[w, 0.29, z0], [w, 0.29, z1], [w, 0.34, z1], [w, 0.34, z0]]), tone(65, 36, 26));
    }
    if (look.detail > 0.5) for (const seam of [-2.2, -1.1, 0, 1.1, 2.2]) {
      fillQuad(quad([[seam, 0, z0], [seam + 0.018, 0, z0], [seam + 0.018, 0, z1], [seam, 0, z1]]), tone(10, 6, 4));
    }
    const lampZ = bay * N.bay + 0.7;
    if (lampZ > S.player.z + N.near) {
      const [x, y] = project(0, N.ceiling - 0.12, lampZ);
      const r = Math.min(30, 0.075 * focal() / (lampZ - S.player.z));
      ctx.fillStyle = alt ? '#f5b86f' : '#c04942';
      if (look.shading) { ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = r * 2; }
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.6, r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  if (look.shading) {
    const haze = ctx.createRadialGradient(width / 2, horizonY(), 1, width / 2, horizonY(), Math.max(width, height) * 0.68);
    haze.addColorStop(0, '#100b1200');
    haze.addColorStop(1, '#100b1265');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, width, height);
  }
}

// Which present style sits at each slot is shuffled per run (never the same
// style twice in a row, so a neighbour is always a different pattern too).
function styleAt(i) {
  while (styleRun.length <= i) {
    const prev = styleRun[styleRun.length - 1];
    let k;
    do k = Math.floor(Math.random() * PRESENT_STYLES.length); while (k === prev && PRESENT_STYLES.length > 1);
    styleRun.push(k);
  }
  return PRESENT_STYLES[styleRun[i]];
}

function cover() {
  const first = Math.max(0, Math.ceil((-2.7 - S.santa.z - 15) / N.coverSpacing));
  const last = Math.floor((-2.7 - S.player.z + 0.96) / N.coverSpacing);
  const boxes = [];
  for (let i = first; i <= last; i++) {
    const x = i % 2 === 0 ? -1.45 : 1.45;
    const z = -2.7 - i * N.coverSpacing;
    boxes.push({ left: x - 0.92, right: x + 0.92, near: z - 0.56, far: z + 0.56, style: styleAt(i) });
  }
  return boxes;
}

function blocksSight(box) {
  let enter = 0, exit = 1;
  const axes = [[S.player.x, S.santa.x, box.left, box.right], [S.player.z, S.santa.z, box.near, box.far], [S.eye, 1.95, 0, N.coverHeight]];
  for (const [from, to, min, max] of axes) {
    const d = to - from;
    if (Math.abs(d) < 1e-5) { if (from < min || from > max) return false; continue; }
    const a = (min - from) / d, b = (max - from) / d;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return false;
  }
  return true;
}
const blockedAt = (x, z, boxes, r) => boxes.find(b => x > b.left - r && x < b.right + r && z > b.near - r && z < b.far + r);

function drawPresent(box) {
  const { left, right, far, style } = box;
  const near = Math.max(box.near, S.player.z + N.near);
  if (far <= near) return;
  const h = N.coverHeight, mid = (left + right) / 2;
  // Plain boxes: the vertical band and the horizontal band slide on their own,
  // so the bow's crossing wanders over the face.
  const slide = !reducedMotion.matches && style.pattern === 'plain' && HARDER.motion.plain;
  const c = slide ? mid + Math.sin(time * slide[0] + box.left * 3) * (right - left) * 0.36 : mid;
  const hy = slide ? Math.sin(time * slide[1] + 1.3 + box.left * 5) * h * 0.22 : 0;
  fillQuad(quad([[left, h, near], [right, h, near], [right, h, far], [left, h, far]]), style.top);
  fillQuad(quad([[c - 0.15, h, near], [c + 0.15, h, near], [c + 0.15, h, far], [c - 0.15, h, far]]), style.ribbon);
  if (S.player.x < left || S.player.x > right) {
    const side = S.player.x < left ? left : right;
    fillQuad(quad([[side, 0, near], [side, 0, far], [side, h, far], [side, h, near]]), style.side);
  }
  const front = quad([[left, 0, near], [right, 0, near], [right, h, near], [left, h, near]]);
  fillQuad(front, style.body);
  if (look.detail > 0.3) {
    const m = !reducedMotion.matches && HARDER.motion[style.pattern];
    patternQuad(ctx, front, style.pattern, '#ffffff40', 1, m ? { x: m[0] * time, y: m[1] * time } : null);
  }
  fillQuad(quad([[c - 0.15, 0, near], [c + 0.15, 0, near], [c + 0.15, h, near], [c - 0.15, h, near]]), style.ribbon);
  fillQuad(quad([[left, h * 0.685 + hy - h * 0.065, near], [right, h * 0.685 + hy - h * 0.065, near], [right, h * 0.685 + hy + h * 0.065, near], [left, h * 0.685 + hy + h * 0.065, near]]), style.ribbon);
}

function expression() {
  if (S.scareAge >= 0) return 'scare';
  if (!focusActive() || S.hidden) return 'patrol';
  return S.sightTime < N.notice ? 'alert' : 'chase';
}

function render() {
  pen.tick(time);
  hallway();
  const boxes = cover();
  for (const b of boxes) if (b.near >= S.santa.z) drawPresent(b);
  const depth = Math.max(N.near, S.santa.z - S.player.z);
  const [x, ground] = project(S.santa.x, 0, S.santa.z);
  const scale = (focal() / depth) * 2.5 / 1510;
  ctx.fillStyle = '#0008';
  ctx.beginPath();
  ctx.ellipse(x, ground, scale * 290, scale * 33, 0, 0, Math.PI * 2);
  ctx.fill();
  const dancing = !!S.emote && S.scareAge < 0;
  const pose = dancing ? dancePose(S.emote.index, reducedMotion.matches ? 0 : time - S.emote.start) : null;
  puppet.draw({
    x, y: ground - 1023 * scale, scale, phase: S.stride, effort: S.effort, facing: S.facing,
    look: clamp((S.player.x - S.santa.x) * 0.11, -0.26, 0.26) * S.facing,
    expression: expression(), dance: pose, blink: time % 4.2 < 0.12
  });
  $('#emote-name').hidden = !dancing;
  if (dancing) $('#emote-name').textContent = `💃 Santa: ${EMOTES[S.emote.index]}`;
  for (const b of boxes) if (b.near < S.santa.z) drawPresent(b);
  $('#hidden-chip').hidden = !S.hidden || S.scareAge >= 0;
  behindWarning(boxes);
  startHint();
  if (HARDER.blackouts && running) {
    // Failing lamps: short flickers, and the odd full second of dark.
    const t = time * (0.8 + L * 0.15);
    const flicker = Math.sin(t * 7.3) * Math.sin(t * 2.1) > 0.82 ? 0.75 : 0;
    const out = (time % (14 - L)) < 0.9 + L * 0.15 ? 0.93 : 0;
    const dark = Math.max(flicker, out);
    if (dark) { ctx.fillStyle = `rgba(6,3,6,${dark})`; ctx.fillRect(0, 0, width, height); }
  }
  if (S.scareAge >= 0) {
    const fade = clamp((N.scareLength - S.scareAge) / 0.25, 0, 1);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.fillStyle = '#180b10df';
    ctx.fillRect(0, 0, width, height);
    const zoom = reducedMotion.matches ? 1 : 0.72 + 0.28 * Math.min(S.scareAge / 0.14, 1);
    const close = Math.min(width / 365, height / 510) * zoom;
    puppet.draw({ x: width / 2, y: height * 0.41 + 242 * close, scale: close, scaring: true, expression: 'scare' });
    ctx.restore();
  }
  const left = Math.max(0, GOAL.dawn - runTime);
  $('#door-fill').style.width = (Math.min(1, runTime / GOAL.dawn) * 100).toFixed(1) + '%';
  $('#door-text').textContent = `☀ Dawn in ${Math.ceil(left)} s`;
  $('#strikes').textContent = `Toll: ★ ${kept()} of ${stake} kept`;
  $('#level-chip').textContent = `Nightmare #${level}`;
}

// ---------- simulation ----------
let focus = null; // lateral target 0..1 or null when the player is "not in the hallway"
function focusActive() { return focus !== null; }

// Stick or keys move you directly; the mouse steers by pointing.
let manual = null; // { x, y } in -1..1, y > 0 backs away from Santa
function moveIntent() {
  if (stick.active && Math.hypot(stick.x, stick.y) > 0.18) return { x: stick.x, y: stick.y };
  const x = (input.held('right') ? 1 : 0) - (input.held('left') ? 1 : 0);
  const y = (input.held('down') ? 1 : 0) - (input.held('up') ? 1 : 0);
  return x || y ? { x, y } : null;
}
function updateFocus() {
  manual = moveIntent();
  if (manual) focus = clamp(S.player.x / 4.6 + 0.5, 0, 1);
  else if (input.pointer && input.pointer.type === 'mouse') focus = input.pointer.x;
  else focus = focus ?? 0.5;
}

function step(dt) {
  S.catchGrace = Math.max(0, S.catchGrace - dt);
  const crouching = input.held('crouch') || S.crouchToggle;
  const sprinting = input.held('sprint') || S.sprintToggle;
  const boxes = cover();
  S.eye = toward(S.eye, crouching ? N.crouchEye : N.standEye, dt * 6);
  const side = crouching ? 2.3 : 3.7;
  const lateral = focus === null ? S.player.x : (focus - 0.5) * 4.6;
  const nx = manual
    ? clamp(S.player.x + manual.x * side * dt, -2.3, 2.3)
    : toward(S.player.x, lateral, dt * side);
  if (!blockedAt(nx, S.player.z, boxes, 0.18)) S.player.x = nx;
  const wasChasing = S.sightTime >= N.notice;
  S.hidden = boxes.some(blocksSight);
  if (S.hidden) { S.sightTime = 0; S.hiddenTime += dt; }
  else if (focus === null) { S.hiddenTime = 0; if ($('#random').checked) S.budget -= dt; }
  else { S.hiddenTime = 0; S.sightTime += dt; }
  const checking = S.hiddenTime > GOAL.suspicious;
  // Santa Cam: a watcher distracted him, so he stands still and stops watching.
  const distracted = time < (S.distractUntil || 0);
  if (distracted) S.sightTime = 0;
  const chasing = focus !== null && S.sightTime >= N.notice;
  if (chasing && !wasChasing && effectsOn) audio.cue('laugh', Math.min(1, 0.5 + look.decay * 0.3 + L * 0.1));
  if (!wasChasing && S.sightTime > 0 && S.sightTime - dt <= 0 && effectsOn) audio.tone('sawtooth', 65.4, 0, 0.55, 0.12, { cutoff: 490, bus: audio.musicBus, glideTo: 62 });
  const speed = crouching ? N.crouchRetreat : sprinting ? N.sprint : N.retreat;
  // You back away on your own once he chases. The stick (or S) backs you
  // away any time; pushing it up creeps toward him.
  const wanted = manual ? (manual.y > 0.25 ? manual.y * speed : manual.y < -0.25 ? manual.y * 1.6 : 0) : 0;
  S.retreatSpeed = toward(S.retreatSpeed, chasing ? Math.max(speed, wanted) : wanted, dt * 8);
  const nz = Math.min(S.player.z - S.retreatSpeed * dt, S.santa.z - N.catchDepth - 0.3);
  S.blocked = false;
  if (!blockedAt(S.player.x, nz, boxes, 0.18)) S.player.z = nz;
  else { S.blocked = S.retreatSpeed > 0.2 || chasing; S.retreatSpeed = 0; }

  if (S.emote && time - S.emote.start >= EMOTE.length) {
    S.emote = null;
    S.nextEmote = time + 7 + Math.random() * 4;
  }
  // Santa breaks into a move on his own now and then while he patrols.
  if (!S.emote && !chasing && time >= S.nextEmote && !reducedMotion.matches) startEmote();

  const ox = S.santa.x, oz = S.santa.z;
  const lure = S.lure && time < S.lure.until ? S.lure : null;
  if (distracted) {
    // Stood still by a watcher's distraction.
  } else if (lure && !chasing) {
    // Santa Cam: a watcher rang a bell, and he goes to look.
    const nsx = toward(S.santa.x, lure.x, dt * 2.4 * HARDER.patrol);
    const nsz = toward(S.santa.z, Math.max(lure.z, S.player.z + N.catchDepth + 0.3), dt * 2.6 * HARDER.patrol);
    if (!blockedAt(nsx, S.santa.z, boxes, 0.26)) S.santa.x = nsx;
    if (!blockedAt(S.santa.x, nsz, boxes, 0.26)) S.santa.z = nsz;
  } else if (S.emote) {
    // He can't resist the beat: he dances on the spot and stops watching.
    S.sightTime = Math.max(0, S.sightTime - dt * 2);
  } else if (chasing) {
    const nsz = toward(S.santa.z, S.player.z + N.catchDepth, dt * N.santaChase);
    const obstacle = blockedAt(S.santa.x, nsz, boxes, 0.26);
    const tx = obstacle ? (S.santa.x < (obstacle.left + obstacle.right) / 2 ? obstacle.left - 0.32 : obstacle.right + 0.32) : S.player.x;
    const nsx = toward(S.santa.x, tx, dt * 2.8);
    if (!blockedAt(nsx, S.santa.z, boxes, 0.26)) S.santa.x = nsx;
    if (!blockedAt(S.santa.x, nsz, boxes, 0.26)) S.santa.z = nsz;
  } else if (!S.emote && (focus === null || S.hidden)) {
    if (Math.abs(S.patrolTarget - S.santa.x) < 0.04) S.patrolTarget = -S.patrolTarget;
    // Hiding too long: Santa walks over to check behind the presents.
    const nsx = toward(S.santa.x, checking ? S.player.x + (S.player.x < 0 ? 1.6 : -1.6) : S.patrolTarget, dt * (checking ? 2 : 1.22) * HARDER.patrol);
    const nsz = toward(S.santa.z, S.player.z + (checking ? 2.2 : N.patrolDepth), dt * (checking ? 2.4 : 1.5) * HARDER.patrol);
    if (!blockedAt(nsx, S.santa.z, boxes, 0.26)) S.santa.x = nsx; else S.patrolTarget = -S.patrolTarget;
    if (!blockedAt(S.santa.x, nsz, boxes, 0.26)) S.santa.z = nsz;
  }
  const dx = S.santa.x - ox;
  if (Math.abs(dx) > 0.012) S.facing = Math.sign(dx);
  const travel = Math.hypot(dx, S.santa.z - oz);
  S.stride = (S.stride + travel / (chasing ? 1.6 : 0.78)) % 1;
  S.effort = toward(S.effort, travel > 1e-4 ? 1 : 0, dt * 7);

  const caught = chasing && !S.emote && S.santa.z - S.player.z <= N.catchDepth + 0.04 && Math.abs(S.santa.x - S.player.x) < N.catchLateral;
  if (S.catchGrace === 0 && (caught || (focus === null && !S.hidden && S.budget <= 0))) {
    S.scareAge = 0;
    S.emote = null;
    S.nextEmote = time + 6;
    if (caught && S.forgive > 0) { S.forgive--; S.forgiven++; }
    else if (caught) S.catches++;
    if (effectsOn) audio.cue('sting');
    navigator.vibrate?.(caught ? [80, 40, 160] : 60);
  }
  if (runTime >= GOAL.dawn && S.scareAge < 0) finish(true);
}

// Emotes are the Credits dance moves, in the same order (see ROUTINE in santa.js).
const EMOTE = { length: 2.5 };
function startEmote() {
  S.emote = { index: ROUTINE[S.emoteIndex], start: time };
  S.emoteIndex = (S.emoteIndex + 1) % ROUTINE.length;
}

// ---------- warnings and hints ----------
// The present right behind you, if one is close enough to stop you backing away.
function presentBehind(boxes) {
  const r = 0.18;
  return boxes.find(b => S.player.x > b.left - r && S.player.x < b.right + r && b.near < S.player.z && b.far > S.player.z - 2.4 - r);
}
let behindLabel = '';
function behindWarning(boxes) {
  const el = $('#behind');
  const box = running && S.scareAge < 0 ? presentBehind(boxes) : null;
  if (!box) { if (!el.hidden) { el.hidden = true; behindLabel = ''; } return; }
  // Which way around it: the nearer side that is still inside the hallway.
  const canLeft = box.left - 0.2 > -2.3, canRight = box.right + 0.2 < 2.3;
  const goRight = canRight && (!canLeft || box.right - S.player.x < S.player.x - box.left);
  const way = goRight ? 'step right ▶' : '◀ step left';
  const label = S.blocked ? `Blocked by a present behind you: ${way}` : `Present behind you: ${way}`;
  if (label !== behindLabel) {
    behindLabel = label;
    $('#behind-text').textContent = label;
    $('#behind .bi').textContent = S.blocked ? '⛔' : '▼';
    el.toggleAttribute('data-blocked', S.blocked);
  }
  el.hidden = false;
}
// A short reminder of the controls at the start of every run.
const HINT_TIME = 4.5;
let hintShown = null;
function startHint() {
  const el = $('#hint');
  const show = running && runTime < HINT_TIME && S.scareAge < 0;
  if (!show) { if (!el.hidden) el.hidden = true; hintShown = null; return; }
  const touch = coarse.matches;
  if (hintShown !== touch) {
    hintShown = touch;
    el.innerHTML = touch
      ? 'Thumb stick on the left: slide sideways, pull down to back away.<small>Crouch and Sprint on the right. Hide behind presents.</small>'
      : 'Mouse or A / D to step sideways, S to back away.<small>Shift to sprint, C to crouch. Hide behind presents.</small>';
  }
  el.hidden = false;
  el.style.opacity = runTime > HINT_TIME - 0.6 ? '0' : '1';
}

function updateMusic() {
  if (!audio.ctx) return;
  const mood = S.scareAge >= 0 ? 'scare' : !focusActive() || S.hidden ? 'patrol' : S.sightTime < N.notice ? 'alert' : 'chase';
  if (mood !== S.mood) {
    S.mood = mood;
    if (mood === 'patrol') audio.music.play('patrol');
    if (mood === 'chase') audio.music.play('chase');
    if (mood === 'scare') audio.music.stop();
  }
  if (mood === 'chase') {
    const pressure = clamp((4.4 - (S.santa.z - S.player.z)) / (4.4 - N.catchDepth), 0, 1);
    audio.setMusicVolume(Number($('#music').value) / 100 * (0.7 + 0.8 * pressure ** 1.45));
  }
}

function tick(now) {
  const dt = previous === undefined ? 0 : Math.min((now - previous) / 1000, 0.06);
  previous = now;
  if (running && !document.hidden) {
    time += dt;
    runTime += dt;
    updateFocus();
    if (S.scareAge >= 0) {
      S.scareAge += dt;
      if (S.scareAge >= N.scareLength) {
        S.scareAge = -1;
        S.budget = delay();
        S.catchGrace = N.catchGrace;
        S.sightTime = 0;
        S.retreatSpeed = 0;
        S.santa.z = S.player.z + N.patrolDepth;
        stick.reset();
        if (kept() <= 0) finish(false);
      }
    } else {
      step(dt);
    }
    camSend();
    updateMusic();
  }
  render();
  requestAnimationFrame(tick);
}

// ---------- Santa Cam (at a table) ----------
// The others at the table watch a live map of this hallway and can ring a
// bell (Santa goes to look) or distract him (he stops for 3 seconds). It
// costs them naughty points, never you, and never changes your stake.
const SEAT_SHAPES = ['●', '▲', '■', '◆'];
let camAt = 0, camNoteUntil = 0;
function camSend() {
  if (!XG?.camOn || !running || performance.now() - camAt < 200) return;
  camAt = performance.now();
  XG.cam({ px: +S.player.x.toFixed(2), pz: +S.player.z.toFixed(2), sx: +S.santa.x.toFixed(2), sz: +S.santa.z.toFixed(2),
    t: +runTime.toFixed(1), dawn: GOAL.dawn, c: S.catches, ch: S.sightTime >= N.notice ? 1 : 0, h: S.hidden ? 1 : 0, st: stake, k: kept() });
}
function camNote(text) {
  const n = $('#cam-note');
  if (!n) return;
  n.textContent = text; n.hidden = false;
  camNoteUntil = performance.now() + 3200;
  setTimeout(() => { if (performance.now() >= camNoteUntil) n.hidden = true; }, 3300);
}
XG?.on?.('cam-act', ({ kind, from, name, x, z }) => {
  if (finished || !started) return;
  const who = (SEAT_SHAPES[from] || '') + ' ' + (name || 'Someone');
  if (kind === 'distract') {
    S.distractUntil = time + 3;
    camNote(who + ' distracted Santa. He stops for 3 seconds.');
  } else if (kind === 'bell') {
    S.lure = { x: clamp(Number(x) || 0, -2.3, 2.3), z: Number(z) || S.player.z + N.patrolDepth, until: time + 4 };
    if (effectsOn) audio.cue('jingle');
    camNote(who + ' rang a bell in your hallway. Santa goes to look.');
  }
});

// ---------- results ----------
function kept() {
  return Math.max(0, Math.round(stake * (1 - GOAL.cut * S.catches)));
}

function score(survived) {
  return {
    nice: kept(),
    naughty: Math.min(GOAL.maxNaughty, S.catches * GOAL.naughtyPerCatch),
    details: { goal: 'nightmare-toll', survived, stake, stakeFrom, level, reason: ctxInfo.reason || null, catches: S.catches, forgiven: S.forgiven, seconds: Math.round(runTime),
      cut: stake - kept(), ending: !S.catches ? 'clean' : level >= 3 ? 'rent' : 'caught' }
  };
}

function finish(reachedBed) {
  if (finished) return;
  finished = true;
  const result = score(reachedBed);
  setRunning(false);
  if (framed) {
    XG.end({
      ...result,
      title: reachedBed ? 'Morning' : 'You woke up screaming',
      summary: reachedBed
        ? (S.catches ? `The sun came up. Santa kept ${stake - result.nice} of your points as a souvenir.` : 'The sun came up and Santa never laid a mitten on you. You keep everything.')
        : 'Santa took the lot. It was only a dream. Probably.',
      lines: [['Points kept', `${result.nice} of ${stake}`], ['Caught', `${S.catches} times`], ['Nightmare', `#${level}`]]
    });
    if (reachedBed && effectsOn) audio.cue('success');
    return;
  }
  XG?.end(result);
  audio.music.stop();
  if (reachedBed && effectsOn) audio.cue('success');
  $('#title').textContent = reachedBed ? 'Morning' : 'You woke up screaming';
  $('#pitch').textContent = reachedBed
    ? (S.catches ? `The sun came up. Santa kept ${stake - result.nice} of your points as a souvenir.` : 'The sun came up and Santa never laid a mitten on you. You keep everything.')
    : 'Santa took the lot. It was only a dream. Probably.';
  const r = $('#result');
  r.hidden = false;
  r.innerHTML = '';
  for (const [label, value] of [['★ Points kept', `${result.nice} of ${stake}`], ['◆ Naughty points', result.naughty], ['Caught', `${S.catches} times`]]) {
    const line = document.createElement('div');
    line.className = 'result-line';
    line.textContent = `${label}: ${value}`;
    r.append(line);
  }
  $('#primary').textContent = 'Play again';
  $('#book').hidden = !XG;
}

// ---------- UI ----------
function setRunning(value) {
  running = value;
  input.reset();
  S.crouchToggle = false;
  S.sprintToggle = false;
  for (const id of ['#crouch', '#sprint']) setPressed($(id), false);
  if (!framed) $('#overlay').hidden = value;
  $('#controls').hidden = !value;
  $('#pause').hidden = framed;
  $('#sprint').hidden = !coarse.matches;
  $('#crouch').hidden = !coarse.matches;
  stick.show(value && coarse.matches);
  if (!value) audio.music.stop();
  S.mood = null;
}

$('#primary').addEventListener('click', () => {
  audio.unlock();                // inside the gesture, for iOS
  if (finished || !started) {
    if (finished) reset();
    $('#result').hidden = true;
    $('#title').textContent = 'Santa After Hours';
  }
  started = true;
  $('#primary').textContent = 'Resume';
  setRunning(true);
});
$('#book').addEventListener('click', () => XG?.returnToBook());
$('#pause').addEventListener('click', () => setRunning(false));
$('#sound').addEventListener('click', () => {
  audio.unlock();
  effectsOn = !effectsOn;
  audio.setMuted(!effectsOn && Number($('#music').value) === 0);
  audio.fx && audio.fx.gain.setTargetAtTime(effectsOn ? 0.45 : 0, audio.now, 0.02);
  $('#sound').textContent = effectsOn ? 'Effects on' : 'Effects off';
  $('#sound').setAttribute('aria-pressed', String(effectsOn));
  XG?.setMuted(!effectsOn);
});
$('#music').addEventListener('input', () => {
  audio.unlock();
  audio.setMuted(false);
  audio.setMusicVolume(Number($('#music').value) / 100);
});
function setPressed(b, on) {
  b.setAttribute('aria-pressed', String(on));
  b.querySelector('.state').textContent = on ? '● on' : 'off';
}
// pointerdown, not click, so a tap lands even while the other thumb is on the stick.
for (const [id, key] of [['#crouch', 'crouchToggle'], ['#sprint', 'sprintToggle']]) {
  const b = $(id);
  b.addEventListener('pointerdown', e => {
    e.preventDefault();
    S[key] = !S[key];
    setPressed(b, S[key]);
  });
}
input.on('pause', () => {});
window.addEventListener('keydown', e => {
  if (framed) { if (e.code === 'KeyP' && running) XG.pause(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { if (running) setRunning(false); }
});
document.addEventListener('visibilitychange', () => { if (!framed && document.hidden && running) setRunning(false); });

function resize() {
  const r = canvas.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio || 1, 2);
  width = r.width; height = r.height;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

// Context from the storybook
$('#name-chip').textContent = '👤 ' + (ctxInfo.displayName || 'Unregistered Elf');
$('#kicker').textContent = level > 1 ? `Nightmare #${level} · it gets worse` : 'XG26 · Nightmare sequence';
$('#toll-line').textContent = stakeFrom
  ? `At stake: ★ ${stake} nice points from ${stakeFrom}.`
  : `At stake: ★ ${stake} nice points (practice toll).`;
if (ctxInfo.nightmare && level === 1) $('#kicker').textContent = 'That night…';
$('#howto').textContent = $('#howto').textContent
  .replace('45 seconds', `${GOAL.dawn} seconds`)
  .replace('a quarter of your points', GOAL.cut >= 0.5 ? 'half of your points' : GOAL.cut > 0.3 ? 'a third of your points' : 'a quarter of your points');
audio.fx = null;
audio.setMuted(false);
new ResizeObserver(resize).observe(canvas);
resize();
requestAnimationFrame(tick);
// effects start off (as in the demo); music starts at 30% once a tap unlocks audio
const origUnlock = audio.unlock.bind(audio);
audio.unlock = () => {
  const ok = origUnlock();
  if (ok && audio.fx && !effectsOn) audio.fx.gain.value = 0;
  if (ok && framed) audio.setMusicVolume(XG.context.settings.muted ? 0 : XG.context.settings.musicVolume ?? 0.3);
  return ok;
};
// ---------- shared frame ----------
if (framed) {
  $('#overlay').hidden = true;
  const st = ctxInfo.settings || {};
  effectsOn = !st.muted;
  const musicLevel = () => (XG.context.settings.muted ? 0 : XG.context.settings.musicVolume ?? 0.3);
  const applySound = () => {
    const s = XG.context.settings;
    effectsOn = !s.muted;
    audio.setMuted(!!s.muted);
    audio.setMusicVolume(musicLevel());
    audio.fx && audio.fx.gain.setTargetAtTime(effectsOn ? 0.45 : 0, audio.now, 0.02);
  };
  XG.on('settings', applySound);
  const cutWords = GOAL.cut >= 0.5 ? 'half' : GOAL.cut > 0.3 ? 'a third' : 'a quarter';
  XG.frame({
    title: 'Santa After Hours',
    offset: false,                  // #stage sits below the bar via --xg-frame-h
    pitch: level > 1 ? `Nightmare #${level}. It gets worse every time.` : 'You fell asleep with your points under the pillow. Santa wants a toll.',
    notes: [$('#toll-line').textContent, 'Contains sudden close-ups and sound. Sound and motion are in Menu, Settings.'],
    options: [{ id: 'random', label: 'Random scares', checked: false }],
    replay: !ctxInfo.nightmare || ctxInfo.reason === 'practice',
    howTo: {
      steps: [
        `Survive until dawn: ${GOAL.dawn} seconds.`,
        'If Santa sees you for too long he gives chase and you back away.',
        'Step sideways and crouch behind presents to break his line of sight.',
        "Don't hide in one spot too long. He comes to check.",
        `Every catch, Santa takes ${cutWords} of the points at stake off your nice total and adds ${GOAL.naughtyPerCatch} naughty.`,
        'Make it to dawn without being caught and you lose nothing. Four catches and you wake up early with nothing kept.'
      ],
      phone: 'Thumb stick on the left: slide sideways, pull down to back away. Crouch and Sprint on the right. A ▼ warning means a present is right behind you: step around it.',
      desktop: 'Mouse or A / D to step sideways, S to back away, Shift to sprint, C to crouch, Esc for Menu.'
    },
    // Pardons won on scratch tickets that this game applies itself (see PERKS in src/bridge.js).
    perks: ['head-start', 'short-shift'],
    onStart: ({ options, perks = [] }) => {
      audio.unlock();               // inside the gesture, for iOS
      applySound();
      $('#random').checked = !!options.random;
      if (finished) reset();
      // Perks last one run: Short Shift brings dawn forward, Head Start forgives the first catch.
      GOAL.dawn = perks.includes('short-shift') ? 35 : HARDER.dawn;
      S.forgive = perks.includes('head-start') ? 1 : 0;
      finished = false;
      started = true;
      setRunning(true);
    },
    onPause: () => setRunning(false),
    onResume: () => { audio.unlock(); setRunning(true); },
    onRestart: () => { reset(); finished = false; }
  });
}
window.__sah = { S, GOAL, HARDER, level, kept, finish, setFocus: v => { focus = v; }, cover };  // QA hooks
