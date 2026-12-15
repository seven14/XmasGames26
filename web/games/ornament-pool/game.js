// Ornament Sorting Arena (WebGPU). Gameplay from the uploaded demo; see index.html.

import { Pen } from '../../src/art/kit.js';
import { SantaPuppet, dancePose } from '../../src/art/santa.js';

const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
const IDS = ['trees-company', 'double-the-baubles', 'catch-me-if-yule-can', 'merry-little-meltdown'];
const LABELS = ['Tree’s Company', 'Double the Baubles', 'Catch Me If Yule Can', 'Have Yourself a Merry Little Meltdown'];
// Naughty: 15 per ornament thrown into the wrong pipe.
const NAUGHTY = { perWrong: 15, cap: 500 };
let wrongPipes = 0, muted = !!XG?.context?.settings?.muted;
XG?.on('mute', m => { muted = m; if (m) audio?.suspend?.(); else audio?.resume?.().catch(() => {}); });
const SYMBOLS = ['◆', '▲', '★', '☾', '♪', '✻'];
const MOTIFS = ['diagonal bands', 'chevrons', 'dots', 'wavy bands', 'checks', 'spokes'];
const canvas = document.querySelector('#pit');
const status = document.querySelector('#status');
const enter = document.querySelector('#enter');
const resetButton = document.querySelector('#reset');
const overlay = document.querySelector('#overlay');
const overlayTitle = document.querySelector('#overlay-title');
const reticle = document.querySelector('#reticle');
const meter = document.querySelector('#fps');
const controlHelp = document.querySelector('#control-help');
const touchControls = document.querySelector('#touch-controls');
const joystick = document.querySelector('#joystick');
const lookPad = document.querySelector('#look-pad');
const touchMenu = document.querySelector('#touch-menu');

const difficulties = [
  {count: 25, clearBonus: 50, seconds: 210, runners: 0, blinkers: 0, cycle: false},
  {count: 50, clearBonus: 100, seconds: 390, runners: 0, blinkers: 0, cycle: true},
  {count: 65, clearBonus: 150, seconds: 520, runners: 5, blinkers: 3, cycle: true},
  {count: 80, clearBonus: 200, seconds: 660, runners: 9, blinkers: 6, cycle: true}
];
// Points are ★ list points: clearing the pit is worth about 300, 600, 800 or 1000 by difficulty.
const POINTS_PER_SORT = 10;
const MAX_COUNT = Math.max(...difficulties.map(level => level.count));
const difficulty = document.querySelector('#difficulty');
const difficultyDetails = document.querySelector('#difficulty-details');
const daylightNode = document.querySelector('#daylight');
const sleigh = document.querySelector('#sleigh');
let level = difficulties[0];
const HALF = 8.2;
const FLOOR_SECONDS = 18;
const PIPE_RADIUS = .84;
const PIPE_HEIGHT = .73;
const names = ['Cranberry', 'Evergreen', 'Sapphire', 'Plum', 'Gold', 'Pearl'];
const hexColors = ['b92237','177347','255acb','8f3aac','e2a321','f0e8d9'];
const floorNames = ['Normal', 'Ice', 'Mud', 'Snow'];
const floorSymbols = ['◆', '🧊', '💧', '❄'];
const floorDescriptions = ['Regular footing', 'Momentum carries you', 'Slower movement', 'Shivering changes your aim'];
const floorBanner = document.querySelector('#floor-banner');
const floorWord = document.querySelector('#floor-word');
const floorSymbol = document.querySelector('#floor-symbol');
const floorDetail = document.querySelector('#floor-detail');
const powerNames = ['Sprint', 'Sticky Feet', 'Lucky Shot'];
const scoreNode = document.querySelector('#score');
const timerNode = document.querySelector('#timer');
const floorNode = document.querySelector('#floor');
const powerNode = document.querySelector('#power');
const noticeNode = document.querySelector('#notice');
const objective = document.querySelector('#objective');
const labels = document.querySelector('#pipe-labels');
const pipes = names.map((name, index) => {
  const angle = index * Math.PI / 3;
  const label = document.createElement('span');
  label.className = 'pipe-label';
  label.style.setProperty('--pipe', '#' + hexColors[index]);
  label.dataset.ui = 'pipe-label';
  label.dataset.category = name.toLowerCase();
  label.innerHTML = '<b></b>';
  label.firstChild.textContent = SYMBOLS[index];
  label.append(name);
  labels.append(label);
  return {index, name, x: Math.sin(angle) * 2.15, z: Math.cos(angle) * 2.15, label};
});
const WALL = 1.22;
const MAX_RADIUS = .37;
const PLAYER_RADIUS = .43;
const FIXED_STEP = 1 / 120;
const FRICTION = Math.exp(-1.35 * FIXED_STEP);
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
const lookSpeedInput = document.querySelector('#horizontal-look');
const lookSpeedOutput = document.querySelector('#horizontal-look-value');
const lookSpeedKey = 'xg26.sortingArena.horizontalLook';
let horizontalLookSpeed = 1;
try {
  const saved = localStorage.getItem(lookSpeedKey);
  if (saved !== null && Number.isFinite(Number(saved))) {
    lookSpeedInput.value = String(clamp(Number(saved), .25, 3));
    horizontalLookSpeed = Number(lookSpeedInput.value);
  }
} catch {
  // Storage can be unavailable for local files and embedded previews.
}
lookSpeedOutput.value = horizontalLookSpeed.toFixed(2) + '×';
lookSpeedInput.addEventListener('input', () => {
  horizontalLookSpeed = Number(lookSpeedInput.value);
  lookSpeedOutput.value = horizontalLookSpeed.toFixed(2) + '×';
  try { localStorage.setItem(lookSpeedKey, String(horizontalLookSpeed)); } catch {}
});
const colors = hexColors.map(hex =>
  hex.match(/../g).map(pair => (parseInt(pair, 16) / 255) ** 2.2));
const player = {x: 0, z: 5.1, yaw: 0, pitch: -.28, vx: 0, vz: 0};
const balls = [];
const keys = new Set();
let held = false;
let touchMode = window.matchMedia('(pointer: coarse)').matches;
const stick = {id: null, side: 0, forward: 0};
const look = {id: null, x: 0, y: 0};
const help = {
  touch: 'Use the left joystick to walk. Aim the white dot at a nearby ornament, then touch the right side to grab it. Drag to aim and lift your thumb to throw. Swipe the right side to look around. Tap ↶ 180° with your left thumb to turn while holding an ornament.',
  mouse: controlHelp.textContent
};
if (touchMode) controlHelp.textContent = help.touch;
let locked = false;
let ready = false;
let clock = 0;
let carried = null;
let elapsed = 0, sorted = 0, points = 0, floor = 0, power = -1, powerEnd = 0;
let nextPower = 0, warmUntil = 0, noticeUntil = 0, roundOver = false, nextSlop = 0;
let floorBannerUntil = 0;
let nextFlyby = 26;
let flyby = null;
let nextSanta = 0;
let santaVisit = null;
let reducedMotion = !!XG?.context?.settings?.reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
XG?.on('motion', r => { reducedMotion = r; });
function updateSanta() {
  if (santaVisit && elapsed - santaVisit.start >= 3.05) santaVisit = null;
  if (santaVisit || elapsed < nextSanta) return;
  if (flyby) return;
  const edge = HALF + .80;
  const yawX = Math.sin(player.yaw), yawZ = -Math.cos(player.yaw);
  const walls = [
    {x: 0, z: -edge, ax: 8, az: 0}, {x: 0, z: edge, ax: -8, az: 0},
    {x: edge, z: 0, ax: 0, az: 8}, {x: -edge, z: 0, ax: 0, az: -8}
  ];
  let best = .50;
  let selected;
  for (const wall of walls) {
    const dx = wall.x - player.x, dz = wall.z - player.z;
    const distance = Math.hypot(dx, dz);
    if (distance < 5) continue;
    const score = (dx * yawX + dz * yawZ) / distance;
    if (score > best) {
      best = score;
      selected = wall;
    }
  }
  if (!selected) return;
  santaVisit = {...selected, start: elapsed};
  nextSanta = elapsed + 55 + Math.random() * 32;
}
function santaPose(age) {
  const frame = age < 1.28 ? 0 : age < 1.62 ? 1 : age < 2.05 ? 2 : 3;
  if (reducedMotion) return {frame, height: 5.9};
  const reveal = clamp(age / .48, 0, 1) * clamp((3.05 - age) / .42, 0, 1);
  return {frame, height: -4.2 + 10.1 * (1 - (1 - reveal) ** 2)};
}
const JINGLE_BEAT = .22;
// Jingle Bells chorus opening and closing cadence, in MIDI notes and beats.
let melodyBeat = 0;
const jingle = [
  [64,1],[64,1],[64,2],[64,1],[64,1],[64,2],[64,1],[67,1],[60,1],[62,1],[64,4],
  [65,1],[65,1],[65,1],[65,1],[65,1],[64,1],[64,1],[64,1],[67,1],[67,1],[65,1],[62,1],[60,4]
].map(([note, beats]) => {
  const cue = {time: melodyBeat * JINGLE_BEAT, length: beats * JINGLE_BEAT, pitch: 440 * 2 ** ((note - 69) / 12)};
  melodyBeat += beats;
  return cue;
});
let sky = {sun: [0, .37, -.93, 1], moon: [0, -1, 0, 0]};
function updateSky() {
  const phase = elapsed % 100;
  const dayLength = 58;
  const daylight = level.cycle
    ? clamp(Math.min(phase / 7, (dayLength - phase) / 7), 0, 1)
    : 1;
  const arc = clamp(phase / dayLength, 0, 1);
  const azimuth = level.cycle ? -1.05 + arc * 2.10 : -.50 + elapsed * .032;
  const altitude = level.cycle ? Math.sin(arc * Math.PI) * .70 - .018 : .32 + .21 * Math.sin(elapsed * .029);
  const moonArc = clamp((phase - 66) / 29, 0, 1);
  const moonAltitude = Math.sin(moonArc * Math.PI) * .57;
  const moonAzimuth = 1.05 - moonArc * 2.1;
  const moonlight = level.cycle ? clamp(moonAltitude * 5, 0, 1) * (1 - daylight) : 0;
  sky = {
    sun: [Math.sin(azimuth) * Math.cos(altitude), Math.sin(altitude), -Math.cos(azimuth) * Math.cos(altitude), daylight],
    moon: [Math.sin(moonAzimuth) * Math.cos(moonAltitude), Math.sin(moonAltitude), -Math.cos(moonAzimuth) * Math.cos(moonAltitude), moonlight]
  };
  daylightNode.textContent = daylight > .79 ? 'Daylight' : daylight > 0 ? 'Twilight' : moonlight > .18 ? 'Moonlight' : 'Dark night';
}
function updateFlyby() {
  if (elapsed >= nextFlyby) {
    flyby = {start: elapsed, bearing: Math.random() * Math.PI * 2, noteIndex: 0};
    nextFlyby = elapsed + 30 + Math.random() * 16;
  }
  if (!flyby) return;
  const t = elapsed - flyby.start;
  if (t >= 7.5) { flyby = null; return; }
  const along = (t - 3.75) * 10;
  const across = 23;
  const a = flyby.bearing;
  flyby.x = Math.cos(a) * along + Math.sin(a) * across;
  flyby.z = Math.sin(a) * along - Math.cos(a) * across;
  flyby.y = 10 + Math.sin(t / 7.5 * Math.PI) * 3;
  while (flyby.noteIndex < jingle.length && jingle[flyby.noteIndex].time < t - .15) flyby.noteIndex++;
  const cue = jingle[flyby.noteIndex];
  if (!cue || t < cue.time || !audio || audio.state !== 'running') return;
  flyby.noteIndex++;
  const dx = flyby.x - player.x, dz = flyby.z - player.z;
  const distance = Math.hypot(dx, dz, flyby.y);
  const radialSpeed = 10 * (dx * Math.cos(a) + dz * Math.sin(a)) / distance;
  const shift = 230 / (230 + radialSpeed);
  const now = audio.currentTime;
  const gain = audio.createGain();
  const duration = Math.max(.12, cue.length * .92);
  gain.gain.setValueAtTime(.0001, now);
  gain.gain.linearRampToValueAtTime(.10 * (23 / distance) ** 2, now + .008);
  gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
  const pan = audio.createStereoPanner?.();
  if (pan) {
    pan.pan.value = clamp((dx * Math.cos(player.yaw) + dz * Math.sin(player.yaw)) / distance, -1, 1);
    gain.connect(pan).connect(audio.destination);
  } else gain.connect(audio.destination);
  for (const [ratio, amplitude] of [[1,1], [2.01,.26], [3.98,.09]]) {
    const tone = audio.createOscillator();
    const partial = audio.createGain();
    partial.gain.value = amplitude;
    tone.frequency.value = cue.pitch * ratio * shift;
    tone.connect(partial).connect(gain);
    tone.start(now);
    tone.stop(now + duration + .02);
  }
}
let audio;
const intro = objective.textContent;
function nextPowerDelay() { return 12 + 8 * Math.random(); }
function notify(message) {
  noticeNode.textContent = message;
  noticeUntil = elapsed + 2.1;
}
function updateHud() {
  const left = Math.max(0, Math.ceil(level.seconds - elapsed));
  timerNode.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  floorNode.textContent = `${floorNames[floor]} · ${Math.ceil(FLOOR_SECONDS - elapsed % FLOOR_SECONDS)}s`;
  const warm = floor === 3 && warmUntil > elapsed ? ` · Warm ${Math.ceil(warmUntil - elapsed)}s` : '';
  powerNode.textContent = (power >= 0 ? `${powerNames[power]} · ${Math.ceil(powerEnd - elapsed)}s` : 'No power-up') + warm;
  scoreNode.textContent = `${points} pts · ${sorted}/${level.count} sorted`;
  const heldText = carried ? `Holding ${SYMBOLS[carried.colorIndex]} ${names[carried.colorIndex]}` : 'Empty hands';
  if (heldNode.textContent !== heldText) heldNode.textContent = heldText;
}
const heldNode = document.querySelector('#held');
function endRound() {
  if (roundOver) return;
  roundOver = true;
  const cleared = sorted === level.count;
  if (cleared) points += level.clearBonus;
  updateHud();
  changeControl(false);
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  const index = difficulties.indexOf(level);
  XG?.end({
    nice: points,
    naughty: Math.min(NAUGHTY.cap, wrongPipes * NAUGHTY.perWrong),
    title: cleared ? 'Arena cleared!' : 'Time is up',
    summary: cleared ? 'Every ornament in its proper pipe. The floor is already planning its revenge.' : 'The pit still has ornaments in it. The pipes are judging you.',
    lines: [
      ['Sorted', sorted + ' / ' + level.count],
      ['Sorting points', sorted + ' × ' + POINTS_PER_SORT + ' = ' + sorted * POINTS_PER_SORT],
      ['Clear bonus', cleared ? String(level.clearBonus) : 'not cleared'],
      ['Wrong pipes', String(wrongPipes)],
      ['★ Nice points', String(points)]
    ],
    details: { gameId: 'ornament-pool', difficulty: IDS[index], outcome: cleared ? 'clear' : 'timeout', failed: !cleared,
      sorted, target: level.count, base: sorted * POINTS_PER_SORT, bonus: cleared ? level.clearBonus : 0, wrongPipes,
      elapsedMs: Math.round(elapsed * 1000), bestPossible: level.count * POINTS_PER_SORT + level.clearBonus }
  });
}
function updateRound(delta) {
  elapsed = Math.min(level.seconds, elapsed + delta);
  if (elapsed >= level.seconds) {
    endRound();
    return;
  }
  const nextFloor = Math.floor(elapsed / FLOOR_SECONDS) % floorNames.length;
  if (nextFloor !== floor) {
    floor = nextFloor;
    floorBanner.dataset.floor = String(floor);
    floorSymbol.textContent = floorSymbols[floor];
    floorWord.textContent = floorNames[floor];
    floorDetail.textContent = floorDescriptions[floor];
    floorBannerUntil = elapsed + 2.8;
    floorBanner.hidden = false;
  }
  if (elapsed >= floorBannerUntil) floorBanner.hidden = true;
  if (power >= 0 && elapsed >= powerEnd) power = -1;
  if (elapsed >= nextPower) {
    power = Math.floor(Math.random() * powerNames.length);
    powerEnd = elapsed + 9;
    nextPower = powerEnd + nextPowerDelay();
    notify(powerNames[power] + ' activated');
  }
  updateSky();
  updateFlyby();
  updateSanta();
  if (elapsed >= noticeUntil) noticeNode.textContent = '';
  updateHud();
}
function slopSound() {
  if (!audio || audio.state !== 'running') return;
  const samples = audio.createBuffer(1, Math.floor(audio.sampleRate * .14), audio.sampleRate);
  const wave = samples.getChannelData(0);
  for (let i = 0; i < wave.length; i++) wave[i] = (Math.random() - .5) * (1 - i / wave.length) ** 2;
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(800, audio.currentTime);
  filter.frequency.exponentialRampToValueAtTime(170, audio.currentTime + .13);
  gain.gain.value = .30;
  source.buffer = samples;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start();
}
const REACH = 3.25;
const THROW_SPEED = 8.8;

function cameraEyeHeight() {
  return 1.56 + (Math.hypot(player.vx, player.vz) > .1 ? Math.sin(clock * 9) * .024 : 0);
}
function aimAngles() {
  const shiver = floor === 3 ? (elapsed < warmUntil ? .0025 : .009) : 0;
  return {
    yaw: player.yaw + shiver * Math.sin(elapsed * 11),
    pitch: player.pitch + shiver * .72 * Math.sin(elapsed * 16)
  };
}
function aimDirection() {
  const {yaw, pitch} = aimAngles();
  return {
    x: Math.sin(yaw) * Math.cos(pitch),
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * Math.cos(pitch)
  };
}
function grabOrnament() {
  const dir = aimDirection();
  const eyeY = cameraEyeHeight();
  let nearest = REACH;
  for (const b of balls) {
    if (b.sorted) continue;
    const x = b.x - player.x;
    const y = b.y - eyeY;
    const z = b.z - player.z;
    const projection = x * dir.x + y * dir.y + z * dir.z;
    const discriminant = b.r * b.r - (x * x + y * y + z * z - projection * projection);
    if (discriminant < 0) continue;
    const root = Math.sqrt(discriminant);
    const exit = projection + root;
    const hit = Math.max(0, projection - root);
    if (exit > 0 && hit < nearest) {
      nearest = hit;
      carried = b;
    }
  }
  if (carried) carriedYaw = player.yaw;
}
function throwOrnament() {
  if (!carried) return;
  const b = carried;
  const dir = aimDirection();
  b.vx = dir.x * THROW_SPEED + player.vx * .35;
  b.vy = dir.y * THROW_SPEED + .8;
  b.vz = dir.z * THROW_SPEED + player.vz * .35;
  const target = throwTarget(b, dir);
  if (target) {
    const shot = arcTo(b, target);
    b.vx = shot.vx;
    b.vy = shot.vy;
    b.vz = shot.vz;
  } else {
    // A free throw still lifts over a pipe rim right in front of it.
    const lift = rimLift(b, b.vx, b.vy, b.vz);
    if (lift > 0) b.vy += lift;
  }
  b.twist += 6;
  carried = null;
}
// Which pipe a throw is helped into, if any. The matching pipe wins whenever
// it is roughly in line, even behind another pipe; otherwise a close pipe in
// line is helped as before. Lucky Shot widens the help for the matching pipe.
const HELP_RANGE = 7.5;
const NEAR_HELP_RANGE = 3.5;
function throwTarget(b, dir) {
  const flat = Math.hypot(dir.x, dir.z);
  if (flat < .05 || dir.y < -.85) return null;
  const fx = dir.x / flat, fz = dir.z / flat;
  let best = null, bestScore = Infinity;
  for (const pipe of pipes) {
    const dx = pipe.x - player.x, dz = pipe.z - player.z;
    const along = dx * fx + dz * fz;
    const lateral = Math.abs(dx * fz - dz * fx);
    const matching = pipe.index === b.colorIndex;
    const lucky = matching && power === 2;
    const range = matching ? (lucky ? 9 : HELP_RANGE) : NEAR_HELP_RANGE;
    const width = lucky ? 2.6 : matching ? .95 + along * .04 : .34 * along;
    if (along < .5 || along > range || lateral > width) continue;
    // Matching pipes always beat other pipes; then the best lined up.
    const score = (matching ? 0 : 100) + lateral;
    if (score < bestScore) { best = pipe; bestScore = score; }
  }
  return best;
}
// Velocity that drops the ornament into the middle of the pipe, with an arc
// high enough to clear every pipe rim on the way.
function arcTo(b, target) {
  const dx = target.x - b.x, dz = target.z - b.z;
  const distance = Math.hypot(dx, dz);
  const entry = PIPE_HEIGHT + b.r;
  let flight = clamp(distance / 6.7, .65, 1.25);
  for (let tries = 0; tries < 30; tries++, flight += .05) {
    const vx = dx / flight, vz = dz / flight;
    const vy = (entry - b.y + 4.905 * flight * flight) / flight;
    if (clearsPipes(b, vx, vy, vz, flight, target)) return {vx, vy, vz};
  }
  return {vx: dx / flight, vz: dz / flight, vy: (entry - b.y + 4.905 * flight * flight) / flight};
}
// Does a flight of `time` seconds pass over every pipe but the target?
function clearsPipes(b, vx, vy, vz, time, target) {
  const steps = 40;
  for (let i = 1; i <= steps; i++) {
    const t = time * i / steps;
    const x = b.x + vx * t, z = b.z + vz * t;
    const y = b.y + vy * t - 4.905 * t * t;
    for (const pipe of pipes) {
      if (pipe === target) continue;
      if (Math.hypot(x - pipe.x, z - pipe.z) < PIPE_RADIUS + b.r && y - b.r < PIPE_HEIGHT + .06) return false;
    }
  }
  return true;
}
// Extra upward speed a free throw needs to clear a pipe rim it would clip.
function rimLift(b, vx, vy, vz) {
  for (let lift = 0; lift <= 3; lift += .25) {
    const flat = Math.hypot(vx, vz);
    if (flat < .1) return 0;
    // Only look at the first metre and a half of flight: far misses stay misses.
    if (clearsPipes(b, vx, vy + lift, vz, Math.min(.6, 1.5 / flat), null)) return lift;
  }
  return 0;
}
// A held ornament is locked in your hands: it does not spin or get pushed
// around, and only turns as your view turns.
let carriedYaw = 0;
const HOLD_EASE = 1 - Math.exp(-40 * FIXED_STEP);
function guideCarriedOrnament(snap = false) {
  if (!carried) return;
  const dir = aimDirection();
  const b = carried;
  const carryDistance = 1.24;
  const edge = HALF - b.r;
  const x = clamp(player.x + carryDistance * dir.x, -edge, edge);
  const y = Math.max(b.r + .025, cameraEyeHeight() + carryDistance * dir.y);
  const z = clamp(player.z + carryDistance * dir.z, -edge, edge);
  // Glide into the hands over a few frames instead of popping there.
  const ease = snap ? 1 : HOLD_EASE;
  b.x += (x - b.x) * ease;
  b.y += (y - b.y) * ease;
  b.z += (z - b.z) * ease;
  b.vx = b.vy = b.vz = 0;
  b.twist = 0;
  const turn = player.yaw - carriedYaw;
  carriedYaw = player.yaw;
  if (Math.abs(turn) > 1e-6) spinBall(b, 0, -turn, 0, 1);
}

function randomSource(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function spinBall(ball, wx, wy, wz, dt) {
  const [x, y, z, w] = ball.q;
  const h = .5 * dt;
  const a = x + h * (wx * w + wy * z - wz * y);
  const b = y + h * (wy * w + wz * x - wx * z);
  const c = z + h * (wz * w + wx * y - wy * x);
  const d = w - h * (wx * x + wy * y + wz * z);
  const norm = Math.hypot(a, b, c, d);
  ball.q[0] = a / norm;
  ball.q[1] = b / norm;
  ball.q[2] = c / norm;
  ball.q[3] = d / norm;
}
function resetPit() {
  level = difficulties[difficulty.selectedIndex] || difficulties[0];
  difficultyDetails.textContent = `${level.count} ornaments · ${Math.floor(level.seconds / 60)}:${String(level.seconds % 60).padStart(2, '0')} · ${level.cycle ? 'Day and night' : 'Daylight only'} · ${level.count * POINTS_PER_SORT + level.clearBonus} max pts` +
    (level.runners ? ` · ${level.runners} rollers and ${level.blinkers} teleporters` : '');
  const random = randomSource(15431);
  Object.assign(player, {x: 0, z: 5.1, yaw: 0, pitch: -.28, vx: 0, vz: 0});
  clock = 0;
  elapsed = sorted = points = floor = warmUntil = powerEnd = nextSlop = wrongPipes = 0;
  nextPower = nextPowerDelay();
  power = -1;
  nextFlyby = 22 + Math.random() * 13;
  flyby = null;
  santaVisit = null;
  nextSanta = 44 + Math.random() * 28;
  updateSky();
  roundOver = false;
  noticeNode.textContent = '';
  floorBanner.hidden = true;
  floorBannerUntil = 0;
  objective.textContent = intro;
  overlayTitle.textContent = 'Sort the ornaments';
  enter.textContent = 'Start round';
  updateHud();
  carried = null;
  balls.length = 0;
  const slots = Array.from({length: 256}, (_, index) => index);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [slots[i], slots[j]] = [slots[j], slots[i]];
  }
  for (let i = 0; i < level.count; i++) {
    let slot = slots.pop();
    while (Math.abs(slot % 16 - 7.5) < 3.5 && Math.abs(Math.floor(slot / 16) - 7.5) < 3.5) slot = slots.pop();
    const r = .275 + random() * (MAX_RADIUS - .275);
    const x = (slot % 16 - 7.5) * .91 + (random() - .5) * .10;
    const z = (Math.floor(slot / 16) - 7.5) * .91 + (random() - .5) * .10;
    const ball = {
      x, y: r + random() * .08, z, r, inv: (.32 / r) ** 3,
      vx: 0, vy: 0, vz: 0, twist: 0, evadeAt: 0, rollUntil: 0,
      behavior: i < level.blinkers ? 'teleport' : i < level.blinkers + level.runners ? 'roll' : 'normal',
      q: [0, 0, 0, 1], sorted: false, colorIndex: i % colors.length, color: colors[i % colors.length], finish: Math.floor(i / colors.length) % 3 + 10 * (i % colors.length)
    };
    spinBall(ball, (random() - .5) * 1.6, (random() - .5) * 2, (random() - .5) * 1.6, 1);
    balls.push(ball);
  }
}
function boundaries(b) {
  if (b.y < b.r) {
    b.y = b.r;
    if (b.vy < 0) b.vy = b.vy < -.65 ? -b.vy * .36 : 0;
  }
  const limit = HALF - b.r;
  for (const axis of ['x', 'z']) {
    if (Math.abs(b[axis]) > limit) {
      const edge = Math.sign(b[axis]);
      const velocity = axis === 'x' ? 'vx' : 'vz';
      b[axis] = edge * limit;
      if (b[velocity] * edge > 0) b[velocity] *= -.53;
    }
  }
}
function pushByPlayer(b) {
  if (b === carried) return;
  const dx = b.x - player.x;
  const dz = b.z - player.z;
  const limit = b.r + PLAYER_RADIUS;
  const distanceSquared = dx * dx + dz * dz;
  if (distanceSquared >= limit * limit || b.y - b.r > 1.43) return;
  const distance = Math.sqrt(distanceSquared);
  const nx = distance > 1e-6 ? dx / distance : 1;
  const nz = distance > 1e-6 ? dz / distance : 0;
  const penetration = limit - distance;
  b.x += nx * penetration;
  b.z += nz * penetration;
  const impact = (player.vx - b.vx) * nx + (player.vz - b.vz) * nz;
  if (impact > 0) {
    b.vx += nx * impact * 1.13;
    b.vz += nz * impact * 1.13;
    b.vy += .23 * impact;
    b.twist += .56 * (player.vx * nz - player.vz * nx);
  }
}
function collide(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const limit = a.r + b.r;
  const squared = dx * dx + dy * dy + dz * dz;
  if (squared >= limit * limit) return;
  const distance = Math.sqrt(squared);
  const nx = distance > 1e-6 ? dx / distance : 1;
  const ny = distance > 1e-6 ? dy / distance : 0;
  const nz = distance > 1e-6 ? dz / distance : 0;
  // A held ornament is immovable: it pushes others and is never pushed.
  const ai = a === carried ? 0 : a.inv, bi = b === carried ? 0 : b.inv;
  const invMass = ai + bi;
  if (!invMass) return;
  const correction = .83 * Math.max(0, limit - distance - .001) / invMass;
  a.x -= nx * correction * ai;
  a.y -= ny * correction * ai;
  a.z -= nz * correction * ai;
  b.x += nx * correction * bi;
  b.y += ny * correction * bi;
  b.z += nz * correction * bi;
  const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny + (b.vz - a.vz) * nz;
  if (relative >= 0) return;
  const bounce = relative < -.65 ? .48 : 0;
  const impulse = -(1 + bounce) * relative / invMass;
  a.vx -= nx * impulse * ai;
  a.vy -= ny * impulse * ai;
  a.vz -= nz * impulse * ai;
  b.vx += nx * impulse * bi;
  b.vy += ny * impulse * bi;
  b.vz += nz * impulse * bi;
}

const CELL = MAX_RADIUS * 2 + .02;
const CELLS = Math.ceil(2 * HALF / CELL);
const heads = new Int16Array(CELLS * CELLS);
const next = new Int16Array(MAX_COUNT);
const columns = new Int16Array(MAX_COUNT);
const rows = new Int16Array(MAX_COUNT);
function solveNeighbors() {
  heads.fill(-1);
  for (let i = 0; i < level.count; i++) {
    const b = balls[i];
    if (b.sorted) continue;
    const col = clamp(Math.floor((b.x + HALF) / CELL), 0, CELLS - 1);
    const row = clamp(Math.floor((b.z + HALF) / CELL), 0, CELLS - 1);
    columns[i] = col;
    rows[i] = row;
    const cell = row * CELLS + col;
    next[i] = heads[cell];
    heads[cell] = i;
  }
  for (let i = 0; i < level.count; i++) {
    if (balls[i].sorted) continue;
    for (let row = Math.max(0, rows[i] - 1); row <= Math.min(CELLS - 1, rows[i] + 1); row++) {
      for (let col = Math.max(0, columns[i] - 1); col <= Math.min(CELLS - 1, columns[i] + 1); col++) {
        for (let j = heads[row * CELLS + col]; j >= 0; j = next[j]) {
          if (j > i) collide(balls[i], balls[j]);
        }
      }
    }
  }
}
function checkPipe(b, previousY) {
  if (b === carried || b.sorted) return;
  for (const pipe of pipes) {
    const dx = b.x - pipe.x, dz = b.z - pipe.z;
    const d = Math.hypot(dx, dz);
    const entry = PIPE_HEIGHT + b.r;
    // The right pipe is forgiving; a wrong pipe only counts when the ornament
    // drops clearly inside it, so grazing a rim on the way past is just a bounce.
    const inside = b.colorIndex === pipe.index ? PIPE_RADIUS - b.r * .6 : PIPE_RADIUS - .085 - b.r * .85;
    if (d < inside && previousY >= entry && b.y <= entry && b.vy < 0) {
      if (b.colorIndex === pipe.index) {
        b.sorted = true;
        sorted++;
        points += POINTS_PER_SORT;
        if (floor === 3) warmUntil = elapsed + 6;
        XG?.emit('score', {nice: points, naughty: Math.min(NAUGHTY.cap, wrongPipes * NAUGHTY.perWrong)});
        notify(`✓ +${POINTS_PER_SORT} · ${floor === 3 ? 'Warming up' : SYMBOLS[pipe.index] + ' ' + pipe.name}`);
        if (sorted === level.count) endRound();
      } else {
        const direction = Math.atan2(dz, dx);
        b.vx = 4.1 * Math.cos(direction);
        b.vz = 4.1 * Math.sin(direction);
        b.vy = 3.7;
        wrongPipes++;
        XG?.emit('score', {nice: points, naughty: Math.min(NAUGHTY.cap, wrongPipes * NAUGHTY.perWrong)});
        notify(`✗ Wrong pipe · try ${SYMBOLS[b.colorIndex]} ${names[b.colorIndex]}`);
      }
      return;
    }
    if (d < PIPE_RADIUS + b.r && b.y - b.r < PIPE_HEIGHT && d > .0001) {
      const nx = dx / d, nz = dz / d;
      b.x = pipe.x + nx * (PIPE_RADIUS + b.r);
      b.z = pipe.z + nz * (PIPE_RADIUS + b.r);
      const incoming = b.vx * nx + b.vz * nz;
      if (incoming < 0) {
        b.vx -= 1.48 * incoming * nx;
        b.vz -= 1.48 * incoming * nz;
      }
    }
  }
}
function evadePlayer(b) {
  if (b === carried || b.sorted || b.behavior === 'normal' || b.y > b.r + .09) return;
  const dx = b.x - player.x, dz = b.z - player.z;
  const distance = Math.hypot(dx, dz);
  if (b.behavior === 'roll' && elapsed < b.rollUntil) {
    if (distance > .01 && distance < 3.6) {
      b.vx += dx / distance * 5.7 * FIXED_STEP;
      b.vz += dz / distance * 5.7 * FIXED_STEP;
    }
    return;
  }
  if (distance > 2.15 || elapsed < b.evadeAt) return;
  if (b.behavior === 'roll') {
    b.rollUntil = elapsed + .65;
    b.evadeAt = elapsed + 5;
    return;
  }
  // Choose a different sector and avoid spawning inside another ornament.
  const opposite = Math.atan2(b.z, b.x) + Math.PI;
  for (let attempt = 0; attempt < 16; attempt++) {
    const angle = opposite + (Math.random() - .5) * 1.55;
    const radius = 4.5 + Math.random() * 2.45;
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    if (Math.hypot(x - player.x, z - player.z) < 3.2 ||
        Math.hypot(x - b.x, z - b.z) < 4 ||
        balls.some(other => other !== b && !other.sorted && Math.hypot(other.x - x, other.z - z) < other.r + b.r + .1)) continue;
    Object.assign(b, {x, y: b.r + .03, z, vx: 0, vy: 0, vz: 0, evadeAt: elapsed + 10});
    notify('An ornament teleported!');
    return;
  }
}
function simulationStep() {
  const forward = stick.forward + Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
  const side = stick.side + Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  const running = keys.has('ShiftLeft') || keys.has('ShiftRight');
  const rate = (running ? 4.1 : 2.75) * (power === 0 ? 1.55 : 1) *
    (floor === 2 && power !== 1 ? .55 : 1) / Math.max(1, Math.hypot(forward, side));
  const vx = (Math.sin(player.yaw) * forward + Math.cos(player.yaw) * side) * rate;
  const vz = (-Math.cos(player.yaw) * forward + Math.sin(player.yaw) * side) * rate;
  const traction = floor === 1 && power !== 1 ? 1 - Math.exp(-4.2 * FIXED_STEP) : 1;
  let newX = clamp(player.x + (player.vx + (vx - player.vx) * traction) * FIXED_STEP, -HALF + PLAYER_RADIUS, HALF - PLAYER_RADIUS);
  let newZ = clamp(player.z + (player.vz + (vz - player.vz) * traction) * FIXED_STEP, -HALF + PLAYER_RADIUS, HALF - PLAYER_RADIUS);
  for (const pipe of pipes) {
    const dx = newX - pipe.x, dz = newZ - pipe.z, distance = Math.hypot(dx, dz);
    const clearance = PIPE_RADIUS + PLAYER_RADIUS;
    if (distance < clearance && distance > .0001) {
      newX = pipe.x + clearance * dx / distance;
      newZ = pipe.z + clearance * dz / distance;
    }
  }
  player.vx = (newX - player.x) / FIXED_STEP;
  player.vz = (newZ - player.z) / FIXED_STEP;
  player.x = newX;
  player.z = newZ;
  clock += Math.hypot(player.vx, player.vz) * FIXED_STEP;
  if (floor === 2 && Math.hypot(player.vx, player.vz) > .4 && elapsed >= nextSlop) {
    slopSound();
    nextSlop = elapsed + (running ? .27 : .44);
  }
  guideCarriedOrnament();
  for (const b of balls) {
    if (b.sorted) continue;
    evadePlayer(b);
    const previousY = b.y;
    if (b !== carried) b.vy -= 9.81 * FIXED_STEP;
    b.x += b.vx * FIXED_STEP;
    b.y += b.vy * FIXED_STEP;
    b.z += b.vz * FIXED_STEP;
    checkPipe(b, previousY);
    if (roundOver) return;
    boundaries(b);
  }
  for (let pass = 0; pass < 3; pass++) {
    for (const b of balls) { if (!b.sorted) { pushByPlayer(b); boundaries(b); } }
    solveNeighbors();
    for (const b of balls) { if (!b.sorted) boundaries(b); }
  }
  for (const b of balls) {
    if (b.sorted || b === carried) continue;
    const drag = floor === 1 ? .998 : floor === 2 ? .965 : FRICTION;
    const grounded = b.y < b.r + .035;
    if (grounded) {
      b.vx *= drag;
      b.vz *= drag;
    }
    b.twist *= FRICTION;
    if (Math.abs(b.vx) + Math.abs(b.vz) + Math.abs(b.twist) > .009) {
      spinBall(b, b.vz / b.r, b.twist, -b.vx / b.r, FIXED_STEP);
    }
  }
}

function addSurface(out, slices, bands, sample, surface) {
  function vertex(u, v) { out.push(...sample(u / slices, v / bands), surface); }
  for (let v = 0; v < bands; v++) {
    for (let u = 0; u < slices; u++) {
      vertex(u, v); vertex(u + 1, v); vertex(u, v + 1);
      vertex(u + 1, v); vertex(u + 1, v + 1); vertex(u, v + 1);
    }
  }
}
function ornamentMesh() {
  const mesh = [];
  addSurface(mesh, 24, 16, (u, v) => {
    const longitude = u * Math.PI * 2;
    const latitude = v * Math.PI;
    const p = [Math.cos(longitude) * Math.sin(latitude), Math.cos(latitude), Math.sin(longitude) * Math.sin(latitude)];
    return [...p, ...p];
  }, 0);
  const profile = [
    [.00, .945, 0, -1], [.17, .945, 0, -1], [.193, .956, 1, -.4],
    [.184, .98, 1, 0], [.184, 1.075, 1, 0], [.197, 1.085, 1, 0],
    [.192, 1.113, .5, .7], [.069, 1.121, 0, 1], [.065, 1.148, 1, 0], [.00, 1.148, 0, 1]
  ];
  addSurface(mesh, 48, profile.length - 1, (u, v) => {
    const [radius, height, radialNormal, yNormal] = profile[Math.round(v * (profile.length - 1))];
    const phi = u * Math.PI * 2;
    const c = Math.cos(phi), s = Math.sin(phi);
    const fluting = height >= .98 && height <= 1.075 ? .007 * Math.cos(16 * phi) : 0;
    return [(radius + fluting) * c, height, (radius + fluting) * s, radialNormal * c, yNormal, radialNormal * s];
  }, 1);
  addSurface(mesh, 20, 8, (u, v) => {
    const phi = u * 2 * Math.PI, theta = v * 2 * Math.PI;
    const c = Math.cos(phi), s = Math.sin(phi), radial = .102 + .015 * Math.cos(theta);
    return [c * radial, 1.236 + s * radial, .015 * Math.sin(theta), c * Math.cos(theta), s * Math.cos(theta), Math.sin(theta)];
  }, 1);
  const vertices = [];
  const indices = [];
  const lookup = new Map();
  for (let i = 0; i < mesh.length; i += 7) {
    const vertex = mesh.slice(i, i + 7);
    const key = vertex.map(value => Math.round(value * 1e6)).join(',');
    let index = lookup.get(key);
    if (index === undefined) {
      index = vertices.length / 7;
      lookup.set(key, index);
      vertices.push(...vertex);
    }
    indices.push(index);
  }
  return {vertices: new Float32Array(vertices), indices: new Uint16Array(indices)};
}
function quad(out, corners, normal, surface) {
  for (const index of [0, 1, 2, 0, 2, 3]) out.push(...corners[index], ...normal, surface);
}
function pipeMesh() {
  const mesh = [];
  for (let i = 0; i < 40; i++) {
    const a = i * Math.PI * 2 / 40, b = (i + 1) * Math.PI * 2 / 40;
    const normal = [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)];
    const p = (angle, radius, y) => [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
    const outer = PIPE_RADIUS, inner = PIPE_RADIUS - .085, top = PIPE_HEIGHT;
    quad(mesh, [p(a,outer,.016),p(b,outer,.016),p(b,outer,top),p(a,outer,top)], normal, 5);
    quad(mesh, [p(a,outer,top),p(b,outer,top),p(b,inner,top),p(a,inner,top)], [0,1,0], 5);
    quad(mesh, [p(a,inner,.02),p(b,inner,.02),p(b,inner,top),p(a,inner,top)], [-normal[0],0,-normal[2]], 6);
    mesh.push(0,.019,0,0,1,0,6, ...p(a,inner,.019),0,1,0,6, ...p(b,inner,.019),0,1,0,6);
  }
  return new Float32Array(mesh);
}
function roomMesh() {
  const room = [];
  const h = HALF;
  quad(room, [[-h,0,-h],[h,0,-h],[h,0,h],[-h,0,h]],[0,1,0],2);
  const edges = [[[-h,-h],[h,-h],[0,0,1]], [[h,-h],[h,h],[-1,0,0]],
    [[h,h],[-h,h],[0,0,-1]], [[-h,h],[-h,-h],[1,0,0]]];
  for (const [[ax,az],[bx,bz],normal] of edges) {
    quad(room, [[ax,0,az],[bx,0,bz],[bx,WALL,bz],[ax,WALL,az]],normal,3);
    const top = WALL + .08;
    quad(room, [[ax,WALL,az],[bx,WALL,bz],[bx,top,bz],[ax,top,az]],normal,1);
    quad(room, [[ax,top,az],[bx,top,bz],[bx - normal[0] * .12,top,bz - normal[2] * .12],
      [ax - normal[0] * .12,top,az - normal[2] * .12]], [0,1,0], 1);
  }
  return new Float32Array(room);
}

function clearStick() {
  stick.id = null;
  stick.side = 0;
  stick.forward = 0;
  joystick.style.setProperty('--stick-x', '0px');
  joystick.style.setProperty('--stick-y', '0px');
}
function clearInputs() {
  held = false;
  keys.clear();
  clearStick();
  look.id = null;
  carried = null;
}
function lookBy(dx, dy, sensitivity) {
  player.yaw += dx * sensitivity * horizontalLookSpeed;
  player.pitch = clamp(player.pitch - dy * sensitivity, -1.47, 1.47);
}
function updateStick(event) {
  const rect = joystick.getBoundingClientRect();
  const radius = rect.width * .38;
  const x = (event.clientX - rect.left - rect.width * .5) / radius;
  const y = (event.clientY - rect.top - rect.height * .5) / radius;
  const length = Math.hypot(x, y);
  const scale = length > .12 ? (Math.min(1, length) - .12) / (.88 * length) : 0;
  stick.side = x * scale;
  stick.forward = -y * scale;
  joystick.style.setProperty('--stick-x', `${stick.side * radius}px`);
  joystick.style.setProperty('--stick-y', `${-stick.forward * radius}px`);
}
joystick.addEventListener('pointerdown', event => {
  if (!locked || !touchMode || stick.id !== null) return;
  event.preventDefault();
  stick.id = event.pointerId;
  joystick.setPointerCapture(event.pointerId);
  updateStick(event);
});
joystick.addEventListener('pointermove', event => {
  if (event.pointerId === stick.id) updateStick(event);
});
lookPad.addEventListener('pointerdown', event => {
  if (!locked || !touchMode || look.id !== null) return;
  event.preventDefault();
  Object.assign(look, {id: event.pointerId, x: event.clientX, y: event.clientY});
  lookPad.setPointerCapture(event.pointerId);
  grabOrnament();
});
lookPad.addEventListener('pointermove', event => {
  if (event.pointerId !== look.id) return;
  lookBy(event.clientX - look.x, event.clientY - look.y, .004);
  look.x = event.clientX;
  look.y = event.clientY;
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  joystick.addEventListener(type, event => {if (event.pointerId === stick.id) clearStick();});
  lookPad.addEventListener(type, event => {
    if (event.pointerId !== look.id) return;
    look.id = null;
    if (type === 'pointerup') throwOrnament();
    else carried = null;
  });
}
function quickTurn() {
  if (!locked) return;
  player.yaw = (player.yaw + Math.PI) % (2 * Math.PI);
  guideCarriedOrnament(true);
}
const quickTurnButton = document.querySelector('#quick-turn');
quickTurnButton.addEventListener('pointerdown', event => {
  if (event.button !== 0) return;
  event.preventDefault();
  quickTurn();
});
quickTurnButton.addEventListener('click', event => {
  if (event.detail === 0) quickTurn();
});
touchMenu.addEventListener('click', () => { changeControl(false); XG?.pause?.(); });
enter.addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch') touchMode = true;
});
function changeControl(active) {
  locked = active;
  clearInputs();
  overlay.hidden = active;
  floorBanner.hidden = !active || elapsed >= floorBannerUntil;
  touchControls.hidden = !active || !touchMode;
  controlHelp.textContent = touchMode ? help.touch : help.mouse;
  reticle.hidden = !active;
  if (!active) {
    overlayTitle.textContent = roundOver ? (sorted === level.count ? 'Arena cleared!' : 'Time is up') : 'Round paused';
    enter.textContent = roundOver ? 'Play again' : 'Resume';
    if (roundOver) objective.textContent = `${sorted}/${level.count} sorted · ${points} points${sorted === level.count ? ` · includes ${level.clearBonus} clear bonus` : ''}`;
  }
}
enter.addEventListener('click', async () => {
  if (!ready) return;
  if (roundOver) return;
  if (!audio && window.AudioContext && !muted) {
    try { audio = new window.AudioContext(); } catch { /* Sound is optional. */ }
  }
  audio?.resume().catch(() => {});
  if (touchMode) {
    changeControl(true);
    return;
  }
  try {
    await canvas.requestPointerLock();
  } catch {
    status.textContent = 'Mouse capture is unavailable here. Drag to aim and use WASD to move.';
    changeControl(true);
    canvas.focus();
  }
});
document.addEventListener('pointerlockchange', () => changeControl(document.pointerLockElement === canvas));
document.addEventListener('pointerlockerror', () => {
  if (!ready) return;
  status.textContent = 'Using drag-to-look controls. Open the HTML directly to use mouse capture.';
  changeControl(true);
  canvas.focus();
});
resetButton.addEventListener('click', resetPit);
difficulty.addEventListener('change', resetPit);
window.addEventListener('blur', clearInputs);
document.addEventListener('visibilitychange', () => {if (document.hidden) clearInputs();});
document.addEventListener('mousedown', event => {
  if (!locked || touchMode || event.button !== 0) return;
  held = true;
  grabOrnament();
});
document.addEventListener('mouseup', event => {
  if (event.button !== 0 || !held) return;
  held = false;
  throwOrnament();
});
document.addEventListener('mousemove', event => {
  if (!locked || touchMode || (document.pointerLockElement !== canvas && !held)) return;
  lookBy(event.movementX, event.movementY, .0022);
});
document.addEventListener('keydown', event => {
  if (!locked) return;
  if (event.code === 'Escape' && document.pointerLockElement !== canvas) changeControl(false);
  if (event.code === 'KeyQ') {
    if (!event.repeat) quickTurn();
    event.preventDefault();
  }
  if (/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(event.code)) {
    keys.add(event.code);
    event.preventDefault();
  }
});
document.addEventListener('keyup', event => keys.delete(event.code));

function showRenderFailure(error) {
  console.error(error);
  ready = false;
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  changeControl(false);
  overlayTitle.textContent = 'Renderer unavailable';
  enter.disabled = true;
  resetButton.disabled = true;
  const detail = error?.message || String(error);
  status.textContent = detail;
  meter.textContent = 'Render error';
  meter.title = detail;
}

async function start() {
  if (!navigator.gpu) throw new Error('WebGPU is unavailable. Open this HTML in Chrome or Edge with graphics acceleration enabled.');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('The browser did not provide a WebGPU adapter.');
  const device = await adapter.requestDevice();
  let active = true;
  device.lost.then(() => {
    active = false;
    showRenderFailure(new Error('The graphics device disconnected. Reload the page to restart.'));
  });
  device.addEventListener('uncapturederror', event => {
    if (!active) return;
    active = false;
    showRenderFailure(event.error);
  });
  const context = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({device, format, alphaMode: 'opaque'});
  const module = device.createShaderModule({label: 'Ornament ball pit', code: document.querySelector('#shader').textContent});
  const compilation = await module.getCompilationInfo();
  const errors = compilation.messages.filter(message => message.type === 'error');
  if (errors.length) {
    throw new Error(errors.map(error => `Shader line ${error.lineNum}, column ${error.linePos} — ${error.message}`).join(' '));
  }
  // The vertex stage projects the scene, and fragment lighting reads the eye position.
  const layout = device.createBindGroupLayout({
    label: 'Camera binding for geometry and lighting',
    entries: [{
      binding: 0,
      visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      buffer: {type: 'uniform'}
    }]
  });
  const pipelineLayout = device.createPipelineLayout({bindGroupLayouts: [layout]});
  const santaLayout = device.createBindGroupLayout({entries: [
    {binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {type: 'uniform'}},
    {binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {sampleType: 'float'}},
    {binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: {type: 'filtering'}}
  ]});
  const santaPipelineLayout = device.createPipelineLayout({bindGroupLayouts: [layout, santaLayout]});
  const buffers = [
    {arrayStride: 28, attributes: [
      {shaderLocation: 0, offset: 0, format: 'float32x3'},
      {shaderLocation: 1, offset: 12, format: 'float32x3'},
      {shaderLocation: 2, offset: 24, format: 'float32'}
    ]},
    {arrayStride: 48, stepMode: 'instance', attributes: [
      {shaderLocation: 3, offset: 0, format: 'float32x4'},
      {shaderLocation: 4, offset: 16, format: 'float32x4'},
      {shaderLocation: 5, offset: 32, format: 'float32x4'}
    ]}
  ];
  function createPipeline(shadow) {
    const blend = shadow ? {
      color: {srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha'},
      alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha'}
    } : undefined;
    return device.createRenderPipelineAsync({
      layout: pipelineLayout,
      vertex: {module, entryPoint: 'vertexMain', buffers},
      fragment: {module, entryPoint: 'fragmentMain', targets: [{format, blend}]},
      primitive: {topology: 'triangle-list'},
      depthStencil: {format: 'depth24plus', depthWriteEnabled: !shadow, depthCompare: 'less-equal'}
    });
  }
  const [opaque, shadow, skyPipeline, santaPipeline] = await Promise.all([createPipeline(false), createPipeline(true),

    device.createRenderPipelineAsync({
      layout: pipelineLayout, vertex: {module, entryPoint: 'skyVertex'},
      fragment: {module, entryPoint: 'skyFragment', targets: [{format}]},
      depthStencil: {format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'always'}
    }),
    device.createRenderPipelineAsync({
      layout: santaPipelineLayout,
      vertex: {module, entryPoint: 'santaVertex'},
      fragment: {module, entryPoint: 'santaFragment', targets: [{format, blend: {
        color: {srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha'},
        alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha'}
      }}]},
      primitive: {topology: 'triangle-strip'},
      depthStencil: {format: 'depth24plus', depthWriteEnabled: false, depthCompare: 'less-equal'}
    })
  ]);
  function makeBuffer(data, usage) {
    const buffer = device.createBuffer({size: data.byteLength, usage: usage | GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(buffer, 0, data);
    return buffer;
  }
  const bitmap = await createImageBitmap(santaAtlas(), {premultiplyAlpha: 'none'});
  const santaTexture = device.createTexture({
    size: [bitmap.width, bitmap.height],
    format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT
  });
  device.queue.copyExternalImageToTexture({source: bitmap}, {texture: santaTexture}, [bitmap.width, bitmap.height]);
  bitmap.close();
  const santaData = new Float32Array(8);
  const santaBuffer = makeBuffer(santaData, GPUBufferUsage.UNIFORM);
  const santaBinding = device.createBindGroup({layout: santaLayout, entries: [
    {binding: 0, resource: {buffer: santaBuffer}},
    {binding: 1, resource: santaTexture.createView()},
    {binding: 2, resource: device.createSampler({magFilter: 'linear', minFilter: 'linear'})}
  ]});
  const mesh = ornamentMesh();
  const meshBuffer = makeBuffer(mesh.vertices, GPUBufferUsage.VERTEX);
  const meshIndices = makeBuffer(mesh.indices, GPUBufferUsage.INDEX);
  const room = roomMesh();
  const roomBuffer = makeBuffer(room, GPUBufferUsage.VERTEX);
  const pipeVertices = pipeMesh();
  const pipeBuffer = makeBuffer(pipeVertices, GPUBufferUsage.VERTEX);
  const pipeInstances = makeBuffer(new Float32Array(pipes.flatMap(pipe =>
    [pipe.x,0,pipe.z,1, 0,0,0,1, ...colors[pipe.index],0])), GPUBufferUsage.VERTEX);
  const roomInstance = makeBuffer(new Float32Array([0,0,0,1, 0,0,0,1, .16,.047,.065,0]), GPUBufferUsage.VERTEX);
  const shadowVertices = [];
  quad(shadowVertices, [[-1,0,-1],[1,0,-1],[1,0,1],[-1,0,1]], [0,1,0], 4);
  const shadowBuffer = makeBuffer(new Float32Array(shadowVertices), GPUBufferUsage.VERTEX);
  const instanceData = new Float32Array(MAX_COUNT * 12);
  const instances = makeBuffer(instanceData, GPUBufferUsage.VERTEX);
  const cameraData = new Float32Array(24);
  const cameraBuffer = makeBuffer(cameraData, GPUBufferUsage.UNIFORM);
  const binding = device.createBindGroup({layout, entries: [{binding: 0, resource: {buffer: cameraBuffer}}]});
  let depth;
  let depthView;
  function resize() {
    const scale = Math.min(devicePixelRatio, 1.5, (touchMode ? 1200 : 1600) / Math.max(canvas.clientWidth, canvas.clientHeight, 1));
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (depth && width === canvas.width && height === canvas.height) return;
    canvas.width = width;
    canvas.height = height;
    depth?.destroy();
    depth = device.createTexture({size: [width, height], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT});
    depthView = depth.createView();
  }
  function draw() {
    resize();
    const {yaw, pitch} = aimAngles();
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const sp = Math.sin(pitch), cp = Math.cos(pitch);
    const focal = 1 / Math.tan(Math.PI * .19);
    cameraData.set([
      player.x, cameraEyeHeight(), player.z, floor,
      cy, 0, sy, focal * canvas.height / canvas.width,
      -sy * sp, cp, cy * sp, focal,
      sy * cp, sp, -cy * cp, 0, ...sky.sun, ...sky.moon
    ]);
    let sleighVisible = false;
    if (flyby) {
      const x = flyby.x - player.x, y = flyby.y - cameraData[1], z = flyby.z - player.z;
      const depth = x * cameraData[12] + y * cameraData[13] + z * cameraData[14];
      const sx = (x * cameraData[4] + z * cameraData[6]) * cameraData[7] / depth;
      const sy = (x * cameraData[8] + y * cameraData[9] + z * cameraData[10]) * cameraData[11] / depth;
      sleighVisible = depth > 0 && Math.abs(sx) < 1.3 && sy > 0 && sy < 1.2;
      if (sleighVisible) {
        sleigh.style.left = `${50 + sx * 50}%`;
        sleigh.style.top = `${50 - sy * 50}%`;
        const flip = Math.cos(flyby.bearing - yaw) < 0 ? -1 : 1;
        sleigh.style.transform = `translate(-50%,-50%) scaleX(${flip})`;
      }
    }
    sleigh.style.display = sleighVisible ? 'block' : 'none';
    sleigh.toggleAttribute('hidden', !sleighVisible);
    for (const pipe of pipes) {
      const x = pipe.x - cameraData[0], y = PIPE_HEIGHT + .21 - cameraData[1], z = pipe.z - cameraData[2];
      const depth = x * cameraData[12] + y * cameraData[13] + z * cameraData[14];
      const screenX = (x * cameraData[4] + z * cameraData[6]) * cameraData[7] / depth;
      const screenY = (x * cameraData[8] + y * cameraData[9] + z * cameraData[10]) * cameraData[11] / depth;
      pipe.label.hidden = !locked || depth < .5 || Math.abs(screenX) > .9 || Math.abs(screenY) > .7;
      if (!pipe.label.hidden) {
        pipe.label.style.left = `${50 + screenX * 50}%`;
        pipe.label.style.top = `${50 - screenY * 50}%`;
      }
    }
    let visible = 0;
    for (const b of balls) {
      if (b.sorted) continue;
      instanceData.set([b.x, b.y, b.z, b.r, ...b.q, ...b.color, b.finish], visible++ * 12);
    }
    const showSanta = locked && santaVisit;
    if (showSanta) {
      const pose = santaPose(elapsed - santaVisit.start);
      santaData.set([santaVisit.x, pose.height, santaVisit.z, pose.frame, santaVisit.ax, 0, santaVisit.az, 0]);
      device.queue.writeBuffer(santaBuffer, 0, santaData);
    }
    device.queue.writeBuffer(cameraBuffer, 0, cameraData);
    device.queue.writeBuffer(instances, 0, instanceData);
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: {r: .23, g: .105, b: .10, a: 1}, loadOp: 'clear', storeOp: 'store'
      }],
      depthStencilAttachment: {
        view: depthView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard'
      }
    });
    pass.setPipeline(skyPipeline);
    pass.setBindGroup(0, binding);
    pass.draw(3);
    pass.setPipeline(opaque);
    pass.setVertexBuffer(0, roomBuffer);
    pass.setVertexBuffer(1, roomInstance);
    pass.draw(room.length / 7);
    pass.setPipeline(shadow);
    pass.setVertexBuffer(0, shadowBuffer);
    pass.setVertexBuffer(1, instances);
    pass.draw(6, visible);
    pass.setPipeline(opaque);
    pass.setVertexBuffer(0, pipeBuffer);
    pass.setVertexBuffer(1, pipeInstances);
    pass.draw(pipeVertices.length / 7, pipes.length);
    pass.setVertexBuffer(0, meshBuffer);
    pass.setVertexBuffer(1, instances);
    pass.setIndexBuffer(meshIndices, 'uint16');
    pass.drawIndexed(mesh.indices.length, visible);
    if (showSanta) {
      pass.setPipeline(santaPipeline);
      pass.setBindGroup(1, santaBinding);
      pass.draw(4);
    }
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  resetPit();
  ready = true;
  status.textContent = '';
  enter.disabled = false;
  resetButton.disabled = false;
  let last = performance.now(), sampleStart = last, accumulator = 0, frames = 0, inFlight = 0;
  document.addEventListener('visibilitychange', () => { last = performance.now(); });
  function frame(now) {
    if (!active) return;
    const delta = (now - last) / 1000;
    last = now;
    if (locked && !document.hidden) updateRound(delta);
    accumulator = locked && !document.hidden ? accumulator + Math.min(.08, delta) : 0;
    while (locked && accumulator >= FIXED_STEP) {
      simulationStep();
      accumulator -= FIXED_STEP;
    }
    if (inFlight < 2) {
      try {
        draw();
      } catch (error) {
        active = false;
        showRenderFailure(error);
        return;
      }
      frames++;
      inFlight++;
      const release = () => { inFlight--; };
      device.queue.onSubmittedWorkDone().then(release, release);
    }
    if (now - sampleStart >= 500) {
      meter.textContent = `${Math.round(frames * 1000 / (now - sampleStart))} FPS`;
      sampleStart = now;
      frames = 0;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
// Four peek frames in a 2 × 2 atlas (512 × 640 each), drawn with the shared
// procedural Santa: rising and looking, spotting you, arms up, waving off.
function santaAtlas() {
  const atlas = document.createElement('canvas');
  atlas.width = 1024; atlas.height = 1280;
  const ctx = atlas.getContext('2d');
  const pen = new Pen(ctx, 0);
  const santa = new SantaPuppet(pen);
  const frames = [
    {expression: 'patrol', look: .3},
    {expression: 'alert', look: 0},
    {expression: 'chase', dance: dancePose(2, .12)},
    {expression: 'patrol', dance: dancePose(1, .3)}
  ];
  frames.forEach((f, i) => {
    ctx.save();
    ctx.beginPath(); ctx.rect((i % 2) * 512, Math.floor(i / 2) * 640, 512, 640); ctx.clip();
    santa.draw({x: (i % 2) * 512 + 256, y: Math.floor(i / 2) * 640 + 255, scale: .36, phase: 0, effort: 0, facing: 1,
      look: f.look || 0, expression: f.expression, dance: f.dance || null, scaring: false, shades: false});
    ctx.restore();
  });
  return atlas;
}
const SKIP_TEXT = 'Ornament Sorting Arena runs on WebGPU, and this phone’s browser said no. Somewhere, a nephew is being told their phone is “fine”.';
async function boot() {
  let adapter = null;
  try { adapter = navigator.gpu ? await navigator.gpu.requestAdapter() : null; } catch { adapter = null; }
  if (!adapter) {
    if (framed) frameApi?.unsupported?.({need: 'WebGPU', reason: navigator.gpu ? 'no WebGPU adapter' : 'no WebGPU', text: SKIP_TEXT});
    else showRenderFailure(new Error('WebGPU is unavailable on this browser.'));
    return;
  }
  return start();
}
let frameApi = null;
if (framed) {
  frameApi = XG.frame({
    title: 'Ornament Sorting Arena',
    pitch: 'Throw every ornament into its matching pipe. The floor changes every 18 seconds. Some ornaments run away.',
    difficulties: IDS.map((id, i) => ({id, label: `${LABELS[i]} · ${difficulties[i].count} ornaments · ${Math.floor(difficulties[i].seconds / 60)}:${String(difficulties[i].seconds % 60).padStart(2, '0')}`})),
    difficulty: IDS[0],
    offset: false,
    howTo: {
      steps: [
        'Walk up to an ornament, aim the white dot at it, and hold to grab it.',
        `Aim at the pipe with the same symbol and name, then let go to throw. ${POINTS_PER_SORT} points per sort.`,
        'Each kind has its own symbol and pattern: ◆ bands, ▲ chevrons, ★ dots, ☾ waves, ♪ checks, ✻ spokes.',
        'The floor changes every 18 seconds: Ice slides, Mud slows, Snow makes your aim shiver.',
        'Clear the pit before time runs out for a bonus. Wrong pipes bounce the ornament back and cost 15 naughty.'
      ],
      phone: 'Left thumb on the stick to walk. Touch the right side to grab, drag to aim, lift to throw. ↶ 180° turns you around.',
      desktop: 'WASD to move, mouse to look, hold left click to grab and release to throw. Shift runs, Q turns around, Esc pauses.',
      example(c, w, h) {
        const s = Math.min(w / 220, h / 120);
        c.save(); c.translate((w - 220 * s) / 2, (h - 120 * s) / 2); c.scale(s, s);
        c.fillStyle = '#2a2320'; c.fillRect(0, 0, 220, 120);
        names.forEach((name, i) => {
          const x = 20 + i * 36, y = 52;
          c.fillStyle = '#' + hexColors[i]; c.beginPath(); c.arc(x + 8, y, 13, 0, Math.PI * 2); c.fill();
          c.fillStyle = i >= 4 ? '#111' : '#fff'; c.font = 'bold 13px system-ui'; c.textAlign = 'center'; c.fillText(SYMBOLS[i], x + 8, y + 5);
          c.fillStyle = '#f9eed9'; c.font = '8px system-ui'; c.fillText(name, x + 8, y + 28);
        });
        c.restore();
      }
    },
    onStart: ({difficulty: id}) => {
      difficulty.selectedIndex = Math.max(0, IDS.indexOf(id));
      XG.newRun?.();
      if (ready) resetPit();
      XG.emit('score', {nice: 0, naughty: 0});
    },
    onPause: () => { if (document.pointerLockElement === canvas) document.exitPointerLock(); changeControl(false); },
    onResume: () => {},
    onRestart: () => { if (ready) resetPit(); }
  });
}
boot().catch(showRenderFailure);
// QA hooks for the browser tests.
window.__osa = { player, balls, pipes, get carried() { return carried; }, set carried(b) { carried = b; carriedYaw = player.yaw; },
  grab: grabOrnament, throw: throwOrnament, step: simulationStep, get sorted() { return sorted; }, get wrong() { return wrongPipes; },
  setFloor: f => { floor = f; }, setPower: p => { power = p; } };
