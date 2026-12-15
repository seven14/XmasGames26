// Ornament Sorting Arena (WebGPU). Gameplay from the uploaded demo; see index.html.

import { Pen } from '../../src/art/kit.js';
import { SantaPuppet, dancePose } from '../../src/art/santa.js';
import { Props, PROP_STRIDE, present, coalBin, pipeSign, roomba as drawRoomba, elf, jacobFigure } from './props.js';

const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
const IDS = ['trees-company', 'double-the-baubles', 'catch-me-if-yule-can', 'merry-little-meltdown'];
const LABELS = ['Tree’s Company', 'Double the Baubles', 'Catch Me If Yule Can', 'Have Yourself a Merry Little Meltdown'];
// Naughty: 15 per ornament thrown into the wrong pipe.
const NAUGHTY = { perWrong: 15, cap: 500 };   // also per fake thrown in a pipe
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
const RING = 2.15;
const difficulty = document.querySelector('#difficulty');
const difficultyDetails = document.querySelector('#difficulty-details');
const daylightNode = document.querySelector('#daylight');
const sleigh = document.querySelector('#sleigh');
let level = difficulties[0], levelNo = 0;
// Table play (XG26.context.table): everyone in one bigger pit. See the
// "table play" section further down.
const TABLE = XG?.context?.table || null;
const AT_TABLE = !!TABLE && TABLE.game === 'ornament-pool';
const TABLE_SEATS = AT_TABLE ? Math.max(2, (TABLE.players || []).length) : 1;
// Assembly Line (Family Effort): pipes have owners and ornaments get passed.
const EFFORT = AT_TABLE && TABLE.mode === 'effort';
// Text for the Assembly Line How to play and objective.
const ASSEMBLY_TEXT = 'Assembly Line: one team, one pit. Each of you owns at least 2 pipes, marked with your seat shape; yours glow. You can only sort into your own pipes, so aim at whoever owns the right one to pass it. A pass they catch and sort pays 5 to both of you. Every 3rd wrong pipe, or a fake in a pipe, is a 10 second time-out in the middle.';
const PIT_SCALE = !AT_TABLE ? 1 : TABLE_SEATS <= 2 ? 1.2 : 1.4;
const COUNT_SCALE = !AT_TABLE ? 1 : TABLE_SEATS <= 2 ? 1.5 : 2;
const HALF = 8.2 * PIT_SCALE;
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
// Power-ups arrive as presents in the pit; walk into one to open it.
// Double Stuffing is not timed: it doubles your next 3 sorts.
// Gift Receipt and Earmuffs are counters, and only turn up at a table.
const powerNames = ['Sprint', 'Sticky Feet', 'Lucky Shot', 'Magnet Mitts', 'Double Stuffing', 'Wildcard', 'Gift Receipt', 'Earmuffs'];
const powerSymbols = ['»', '⚓', '◎', '⊂⊃', '×2', '🃏', '🧾', '🎧'];
const powerDetails = ['Run faster for 9 s', 'Ice and mud can’t slow you for 9 s', 'Wide throw help to the right pipe for 9 s', 'Grab from twice as far for 9 s', 'Your next 3 sorts count double', 'For 9 s every ornament you throw counts in any pipe (fakes still clog)',
  'Kept until a trick comes at you: it goes back to whoever sent it', 'For 9 s nobody can Yoink from you or bump you'];
const SOLO_POWERS = 6;
const RECEIPT = 6, EARMUFFS = 7;
const PRESENT_LIFE = 15;
// Fake ornaments (the two hardest levels): they look real, except that the cap
// has no hanging loop and there's a hairline seam round the middle.
// They go in the Coal Bin for 5; in a pipe they clog it for 3 s and cost 15 ◆.
const FAKES = [0, 0, 3, 6];
const FAKE_POINTS = 5;
const MAX_BALLS = Math.ceil(80 * COUNT_SCALE) + Math.ceil(6 * COUNT_SCALE) + 2 + 12;   // + Glitter Bomb fakes
const G = 9.81;
let gravity = G;
const BIN = {x: 0, z: -(HALF - .8), r: .58, h: .62};
// Hazards: one at a time, every 25 to 40 s, from the level they're listed at (0 = first level).
const HAZARDS = {
  out: {name: 'Out of Order', symbol: '🚫', from: 0, seconds: 5, detail: 'One pipe is shut. Ornaments bounce off it.'},
  gust: {name: 'Gust', symbol: '➤', from: 1, seconds: 6, detail: 'Wind pushes flying ornaments.'},
  roomba: {name: 'Rogue Roomba', symbol: '◉', from: 1, seconds: 12, detail: 'A robot vacuum is loose in the pit.'},
  size: {name: 'Size Swap', symbol: '↕', from: 1, seconds: 8, detail: ''},
  float: {name: 'Eggnog Float', symbol: '☁', from: 2, seconds: 6, detail: 'Low gravity. Throws fly higher.'},
  shuffle: {name: 'Pipe Shuffle', symbol: '↻', from: 2, seconds: 2.2, detail: 'The pipes turn one place round.'},
  tilt: {name: 'Tilt', symbol: '↘', from: 3, seconds: 6, detail: 'The pit tips. Loose ornaments roll downhill.'}
};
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
  return {index, name, x: Math.sin(angle) * RING, z: Math.cos(angle) * RING, label, closedUntil: 0, closedWhy: ''};
});
// Assembly Line: which seats own each pipe (by its colour, so it follows a
// Pipe Shuffle). Everyone gets at least 2; with 4 players two pipes are shared.
const pipeOwners = pipes.map(() => []);
const owns = (seat, index) => !EFFORT || pipeOwners[index].includes(seat);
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
let ownSorts = 0, doubleLeft = 0, doubled = 0, fakesBinned = 0, fakeClogs = 0, ringAngle = 0;
const presents = [];
let hazard = null, nextHazard = 0, roomba = null, jacob = null, sizeFactor = 1, sizeTarget = 1;
const levelIndex = () => levelNo;
const naughtyNow = () => Math.min(NAUGHTY.cap, (wrongPipes + fakeClogs) * NAUGHTY.perWrong + yoinks * YOINK_NAUGHTY);
// Table play: goalie saves and Yoinks (steals).
const SAVE_POINTS = 5, YOINK_NAUGHTY = 5, PASS_POINTS = 5;
let saves = 0, yoinks = 0, passes = 0, receipt = false, earmuffsUntil = 0;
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
  if (t >= 3.75 && !flyby.dropped) { flyby.dropped = true; if (!presents.length && Math.random() < .5) dropPresent(true); }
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
  const stuffing = doubleLeft ? `${power >= 0 ? ' · ' : ''}×2 Double Stuffing · ${doubleLeft} left` : '';
  const counters = (receipt ? ' · 🧾 Gift Receipt' : '') + (earmuffsUntil > elapsed ? ` · 🎧 Earmuffs ${Math.ceil(earmuffsUntil - elapsed)}s` : '');
  powerNode.textContent = (power >= 0 ? `${powerSymbols[power]} ${powerNames[power]} · ${Math.ceil(powerEnd - elapsed)}s` : doubleLeft || counters ? '' : 'No power-up') + stuffing + counters + warm;
  scoreNode.textContent = `${points} pts · ${sorted}/${level.count} sorted`;
  const heldText = !carried ? 'Empty hands' : `Holding ${SYMBOLS[carried.colorIndex]} ${names[carried.colorIndex]}`;
  if (heldNode.textContent !== heldText) heldNode.textContent = heldText;
  const hazardText = hazard ? `${HAZARDS[hazard.kind].symbol} ${hazardTitle()} · ${Math.max(1, Math.ceil(hazard.end - elapsed))}s` : '';
  if (hazardNode.textContent !== hazardText) hazardNode.textContent = hazardText;
  hazardNode.hidden = !hazard;
}
const hazardNode = document.querySelector('#hazard');
const hazardBanner = document.querySelector('#hazard-banner');
const hazardSymbol = document.querySelector('#hazard-symbol');
const hazardWord = document.querySelector('#hazard-word');
const hazardDetail = document.querySelector('#hazard-detail');
let hazardBannerUntil = 0;
function hazardTitle() {
  if (!hazard) return '';
  if (hazard.kind === 'size') return hazard.factor < 1 ? 'Size Swap: tiny' : 'Size Swap: huge';
  if (hazard.kind === 'out') return 'Out of Order: ' + SYMBOLS[hazard.pipe.index] + ' ' + hazard.pipe.name;
  return HAZARDS[hazard.kind].name;
}
function showBanner(symbol, word, detail) {
  hazardSymbol.textContent = symbol;
  hazardWord.textContent = word;
  hazardDetail.textContent = detail;
  hazardBanner.hidden = false;
  hazardBannerUntil = elapsed + 2.8;
}
const heldNode = document.querySelector('#held');
function endRound() {
  if (roundOver) return;
  roundOver = true;
  const cleared = sorted === level.count;
  // At a table the clear bonus is shared out evenly; so is the best possible.
  const share = AT_TABLE ? TABLE_SEATS : 1;
  const bonus = cleared ? Math.round(level.clearBonus / share) : 0;
  points += bonus;
  // Extras (Double Stuffing, fakes binned, saves) can't take a run past the game's cap.
  points = Math.min(1000, points);
  updateHud();
  changeControl(false);
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  const index = levelNo;
  XG?.end({
    nice: points,
    naughty: naughtyNow(),
    title: cleared ? 'Arena cleared!' : 'Time is up',
    summary: cleared ? 'Every ornament in its proper pipe. The floor is already planning its revenge.' : 'The pit still has ornaments in it. The pipes are judging you.',
    lines: [
      AT_TABLE ? ['Sorted by you', ownSorts + ' (the table sorted ' + sorted + ' / ' + level.count + ')'] : ['Sorted', sorted + ' / ' + level.count],
      ['Sorting points', ownSorts + ' × ' + POINTS_PER_SORT + ' = ' + ownSorts * POINTS_PER_SORT],
      ['Clear bonus', cleared ? String(bonus) + (AT_TABLE ? ' (your share)' : '') : 'not cleared'],
      ...(doubled ? [['Double Stuffing extra', '+' + doubled * POINTS_PER_SORT]] : []),
      ...(fakesBinned ? [['Fakes in the Coal Bin', fakesBinned + ' × ' + FAKE_POINTS + ' = ' + fakesBinned * FAKE_POINTS]] : []),
      ...(saves ? [['Goalie saves', saves + ' × ' + SAVE_POINTS + ' = ' + saves * SAVE_POINTS]] : []),
      ...(passes ? [['Clean passes', passes + ' × ' + PASS_POINTS + ' = ' + passes * PASS_POINTS]] : []),
      ['Wrong pipes', String(wrongPipes)],
      ...(fakeClogs ? [['Fakes in a pipe', String(fakeClogs)]] : []),
      ...(yoinks ? [['Yoinks', yoinks + ' × ' + YOINK_NAUGHTY + ' ◆']] : []),
      ['★ Nice points', String(points)]
    ],
    details: { gameId: 'ornament-pool', difficulty: IDS[index], outcome: cleared ? 'clear' : 'timeout', failed: !cleared,
      sorted: ownSorts, pitSorted: sorted, target: level.count, base: ownSorts * POINTS_PER_SORT, bonus, wrongPipes,
      doubled, fakesBinned, fakeClogs, saves, yoinks, passes,
      elapsedMs: Math.round(elapsed * 1000), bestPossible: Math.round((level.count * POINTS_PER_SORT + level.clearBonus) / share) }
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
    dropPresent();
    nextPower = elapsed + nextPowerDelay();
  }
  for (let i = presents.length - 1; i >= 0; i--) if (elapsed >= presents[i].until) presents.splice(i, 1);
  updateHazard();
  updateJacob(delta);
  if (elapsed >= hazardBannerUntil) hazardBanner.hidden = true;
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
// A short chime when an ornament drops in: each pipe has its own note, so a
// sort can be heard without looking.
function chime(index, wrong = false) {
  if (!audio || audio.state !== 'running') return;
  const now = audio.currentTime;
  const gain = audio.createGain();
  gain.gain.setValueAtTime(.0001, now);
  gain.gain.linearRampToValueAtTime(wrong ? .05 : .08, now + .01);
  gain.gain.exponentialRampToValueAtTime(.0001, now + (wrong ? .25 : .5));
  gain.connect(audio.destination);
  const tone = audio.createOscillator();
  tone.type = wrong ? 'square' : 'sine';
  tone.frequency.value = wrong ? 140 : 523.25 * 2 ** ([0, 2, 4, 7, 9, 12][index] / 12);
  tone.connect(gain);
  tone.start(now);
  tone.stop(now + .55);
}

// Presents: one waits in the pit at a time and vanishes after 15 s.
function freeSpot(clearance = .6) {
  for (let attempt = 0; attempt < 40; attempt++) {
    const x = (Math.random() * 2 - 1) * (HALF - 1), z = (Math.random() * 2 - 1) * (HALF - 1);
    if (Math.hypot(x, z) < RING + PIPE_RADIUS + .8) continue;
    if (Math.hypot(x - BIN.x, z - BIN.z) < BIN.r + 1) continue;
    if (Math.hypot(x - player.x, z - player.z) < 1.8) continue;
    if (balls.some(b => !b.sorted && Math.hypot(b.x - x, b.z - z) < b.r + clearance)) continue;
    return {x, z};
  }
  return {x: HALF - 1.2, z: HALF - 1.2};
}
let presentId = 0;
function dropPresent(fromSky = false) {
  if (presents.length) return;
  if (AT_TABLE && !isRunner()) return;
  const spot = freeSpot();
  const gift = {...spot, y: fromSky ? 7 : 0, kind: Math.floor(Math.random() * (AT_TABLE ? powerNames.length : SOLO_POWERS)), id: ++presentId, sky: fromSky};
  if (AT_TABLE) XG.act({k: 'gift', id: gift.id + me() * 1000, x: Math.round(gift.x * 100), z: Math.round(gift.z * 100), kind: gift.kind, sky: fromSky ? 1 : 0});
  else addPresent(gift);
}
function addPresent(gift) {
  presents.push({...gift, vy: 0, until: elapsed + PRESENT_LIFE, spin: Math.random() * 6});
  notify(gift.sky ? 'Santa dropped a present!' : 'A present appeared. Grab it to open it.');
}
function updatePresents() {
  for (let i = presents.length - 1; i >= 0; i--) {
    const gift = presents[i];
    if (gift.y > 0) {
      gift.vy -= gravity * FIXED_STEP;
      gift.y = Math.max(0, gift.y + gift.vy * FIXED_STEP);
    }
    gift.spin += FIXED_STEP * .8;
  }
}
function openPresent(kind) {
  if (kind === 4) doubleLeft = 3;
  else if (kind === RECEIPT) receipt = true;
  else if (kind === EARMUFFS) earmuffsUntil = elapsed + 9;
  else {
    power = kind;
    powerEnd = elapsed + 9;
  }
  showBanner(powerSymbols[kind], powerNames[kind], powerDetails[kind]);
}

// Hazards.
function updateHazard() {
  if (hazard && elapsed >= hazard.end) endHazard();
  for (const pipe of pipes) if (pipe.closedUntil && elapsed >= pipe.closedUntil) { pipe.closedUntil = 0; pipe.closedWhy = ''; }
  // Out of Order belongs to the hazard alone: whichever pipe the sign is on is
  // the one that's shut, so a sign that moves or ends can never leave another
  // pipe blocked.
  if (hazard?.kind === 'shuffle') {
    const t = clamp((elapsed - hazard.start) / HAZARDS.shuffle.seconds, 0, 1);
    setRing(hazard.from + (Math.PI / 3) * (t * t * (3 - 2 * t)));
  }
  if (!hazard && elapsed >= nextHazard && (!AT_TABLE || isRunner())) {
    if (AT_TABLE) {
      nextHazard = elapsed + 25 + Math.random() * 15;
      XG.act({k: 'hz', ...pickHazard()});
    } else startHazard();
  }
}
// Why a pipe is shut right now: 'out' (the Out of Order hazard's sign is on it),
// 'clog' (a fake is stuck in it), or '' when it's open.
function pipeShut(pipe) {
  if (hazard?.kind === 'out' && hazard.pipe === pipe && elapsed < hazard.end) return 'out';
  return pipe.closedUntil && elapsed < pipe.closedUntil ? 'clog' : '';
}
// The hazard and its dice, so every phone at a table plays the same one.
function pickHazard(kind) {
  const pool = Object.keys(HAZARDS).filter(k => HAZARDS[k].from <= levelIndex());
  kind ||= pool[Math.floor(Math.random() * pool.length)];
  const open = pipes.filter(p => !pipeShut(p));
  return {kind, pipe: (open[Math.floor(Math.random() * open.length)] || pipes[0]).index,
    angle: Math.round(Math.random() * 628) / 100, big: Math.random() < .5 ? 1 : 0};
}
function startHazard(kind, dice = pickHazard(kind)) {
  kind = dice.kind;
  if (hazard) endHazard();
  const info = HAZARDS[kind];
  if (!info) return;
  hazard = {kind, start: elapsed, end: elapsed + info.seconds};
  let detail = info.detail;
  if (kind === 'out') {
    hazard.pipe = pipes[dice.pipe] || pipes[0];
    detail = `The ${SYMBOLS[hazard.pipe.index]} ${hazard.pipe.name} pipe is shut for 5 s.`;
  } else if (kind === 'gust' || kind === 'tilt') {
    const angle = dice.angle;
    hazard.dx = Math.cos(angle);
    hazard.dz = Math.sin(angle);
    detail = `${info.detail} ${kind === 'gust' ? 'It blows' : 'Downhill is'} ${relativeWay(hazard.dx, hazard.dz)}.`;
  } else if (kind === 'roomba') {
    const spot = freeSpot(.9);
    roomba = {x: spot.x, z: spot.z, heading: dice.angle};
  } else if (kind === 'size') {
    hazard.factor = dice.big ? 1.85 : .45;
    sizeTarget = hazard.factor;
    detail = hazard.factor < 1 ? 'Every ornament shrinks to baseball size.' : 'Every ornament swells to beach-ball size.';
  } else if (kind === 'float') {
    gravity = G * .35;
  } else if (kind === 'shuffle') {
    hazard.from = ringAngle;
  }
  showBanner(info.symbol, hazardTitle(), detail);
}
function endHazard() {
  if (hazard.kind === 'roomba') roomba = null;
  if (hazard.kind === 'size') sizeTarget = 1;
  if (hazard.kind === 'float') gravity = G;
  if (hazard.kind === 'shuffle') setRing(hazard.from + Math.PI / 3);
  hazard = null;
  nextHazard = elapsed + 25 + Math.random() * 15;
}
// Which way a direction points from where the player is facing, in words.
function relativeWay(dx, dz) {
  const fx = Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  const ahead = dx * fx + dz * fz, side = dx * -fz + dz * fx;
  if (Math.abs(ahead) > Math.abs(side)) return ahead > 0 ? 'away from you' : 'towards you';
  return side > 0 ? 'to your right' : 'to your left';
}
function setRing(angle) {
  ringAngle = angle % (Math.PI * 2);
  for (const pipe of pipes) {
    const a = pipe.index * Math.PI / 3 + ringAngle;
    pipe.x = Math.sin(a) * RING;
    pipe.z = Math.cos(a) * RING;
  }
}
function hazardForces(b) {
  if (!hazard || b === carried || b.sorted) return;
  const airborne = b.y > b.r + .05;
  if (hazard.kind === 'gust' && airborne) {
    b.vx += hazard.dx * 3.4 * FIXED_STEP;
    b.vz += hazard.dz * 3.4 * FIXED_STEP;
  } else if (hazard.kind === 'tilt' && !airborne) {
    b.vx += hazard.dx * 1.8 * FIXED_STEP;
    b.vz += hazard.dz * 1.8 * FIXED_STEP;
  }
}
function updateSize() {
  if (sizeFactor === sizeTarget) return;
  const step = 1.6 * FIXED_STEP;
  sizeFactor = sizeTarget > sizeFactor ? Math.min(sizeTarget, sizeFactor + step) : Math.max(sizeTarget, sizeFactor - step);
  for (const b of balls) b.r = b.baseR * sizeFactor;
}
const ROOMBA_RADIUS = .45;
function updateRoomba() {
  if (!roomba) return;
  const r = roomba;
  if (AT_TABLE && !isRunner()) { pushPlayerFrom(r); return; }
  r.heading += (Math.random() - .5) * 5 * FIXED_STEP;
  const speed = 1.4;
  r.vx = Math.cos(r.heading) * speed;
  r.vz = Math.sin(r.heading) * speed;
  r.x += r.vx * FIXED_STEP;
  r.z += r.vz * FIXED_STEP;
  const edge = HALF - ROOMBA_RADIUS;
  if (Math.abs(r.x) > edge) { r.x = Math.sign(r.x) * edge; r.heading = Math.PI - r.heading; }
  if (Math.abs(r.z) > edge) { r.z = Math.sign(r.z) * edge; r.heading = -r.heading; }
  for (const o of [...pipes.map(p => ({x: p.x, z: p.z, r: PIPE_RADIUS})), {x: BIN.x, z: BIN.z, r: BIN.r}]) {
    const dx = r.x - o.x, dz = r.z - o.z, d = Math.hypot(dx, dz), limit = o.r + ROOMBA_RADIUS;
    if (d < limit && d > 1e-4) {
      r.x = o.x + dx / d * limit;
      r.z = o.z + dz / d * limit;
      r.heading = Math.atan2(dz, dx) + (Math.random() - .5);
    }
  }
  for (const b of balls) {
    if (b.sorted || b === carried || b.y - b.r > .25) continue;
    const dx = b.x - r.x, dz = b.z - r.z, d = Math.hypot(dx, dz), limit = b.r + ROOMBA_RADIUS;
    if (d >= limit || d < 1e-4) continue;
    const nx = dx / d, nz = dz / d;
    b.x = r.x + nx * limit;
    b.z = r.z + nz * limit;
    const push = (r.vx - b.vx) * nx + (r.vz - b.vz) * nz;
    if (push > 0) { b.vx += nx * push * 1.25; b.vz += nz * push * 1.25; }
  }
  pushPlayerFrom(r);
}
function pushPlayerFrom(r) {
  if (earmuffsUntil > elapsed) return;
  const dx = player.x - r.x, dz = player.z - r.z, d = Math.hypot(dx, dz), limit = PLAYER_RADIUS + ROOMBA_RADIUS;
  if (d < limit && d > 1e-4) {
    player.x = r.x + dx / d * limit;
    player.z = r.z + dz / d * limit;
  }
}

// Jacob Shelfley in the Penalty Box (the two hardest levels, solo): on for
// 15 s at a time, he swats roughly one shot in three that passes him.
const BOX_RADIUS = 1.05;
const JACOB_GOALIE = true;
const JACOB_ODDS = 1 / 3;
function updateJacob(delta) {
  // At a table the players themselves play goalie (the Penalty Box).
  if (!JACOB_GOALIE || levelIndex() < 2 || AT_TABLE) { jacob = null; return; }
  jacob ||= {x: 0, z: 0, yaw: 0, stride: 0, active: false, nextAt: 30, until: 0, hop: 0, saves: 0};
  if (!jacob.active && elapsed >= jacob.nextAt) {
    Object.assign(jacob, {active: true, until: elapsed + 15, x: 0, z: 0});
    showBanner('🥅', 'Jacob in goal', 'Jacob Shelfley guards the middle for 15 s. Shots over the middle can get swatted.');
  } else if (jacob.active && elapsed >= jacob.until) {
    jacob.active = false;
    jacob.nextAt = elapsed + 25 + Math.random() * 10;
    notify(`Jacob leaves the box (${jacob.saves} ${jacob.saves === 1 ? 'save' : 'saves'})`);
    jacob.saves = 0;
  }
}
function stepJacob() {
  if (!jacob?.active) return;
  // Move under the most threatening shot in the air; otherwise drift back to the middle.
  let tx = 0, tz = 0, best = Infinity;
  for (const b of balls) {
    if (b.sorted || b === carried || !b.thrownAt || elapsed - b.thrownAt > 2.5 || b.swatted) continue;
    const d = Math.hypot(b.x, b.z);
    if (d < best && b.y > b.r + .1) { best = d; tx = b.x; tz = b.z; }
  }
  const reach = Math.hypot(tx, tz);
  if (reach > BOX_RADIUS) { tx *= BOX_RADIUS / reach; tz *= BOX_RADIUS / reach; }
  const dx = tx - jacob.x, dz = tz - jacob.z, d = Math.hypot(dx, dz);
  const move = Math.min(d, 2.6 * FIXED_STEP);
  if (d > 1e-4) {
    jacob.x += dx / d * move;
    jacob.z += dz / d * move;
    jacob.stride += move * 9;
  }
  jacob.yaw = Math.atan2(player.x - jacob.x, -(player.z - jacob.z));
  jacob.hop = Math.max(0, jacob.hop - FIXED_STEP * 2);
  for (const b of balls) {
    if (b.sorted || b === carried || !b.thrownAt || b.swatted || elapsed - b.thrownAt > 2.5) continue;
    const ex = b.x - jacob.x, ez = b.z - jacob.z, e = Math.hypot(ex, ez);
    if (e > .55 + b.r || b.y > 2.4 || b.y < .3) continue;
    b.swatted = true;
    if (b.saveRoll >= JACOB_ODDS) continue;
    const out = Math.hypot(b.x, b.z) > .05 ? Math.atan2(b.z, b.x) : Math.random() * Math.PI * 2;
    b.vx = Math.cos(out) * 4.2;
    b.vz = Math.sin(out) * 4.2;
    b.vy = 2.6;
    jacob.hop = .35;
    jacob.saves++;
    notify('SAVED! Jacob Shelfley swats it away');
  }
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
// A present on the floor is grabbed like an ornament, and opens at once.
function grabPresent(dir, eyeY, reach) {
  for (let i = 0; i < presents.length; i++) {
    const gift = presents[i];
    if (gift.y > .1) continue;
    const x = gift.x - player.x, y = .3 - eyeY, z = gift.z - player.z;
    const along = x * dir.x + y * dir.y + z * dir.z;
    const miss = x * x + y * y + z * z - along * along;
    if (along > 0 && along < reach && miss < .42 * .42) return {i, along};
  }
  return null;
}
function grabOrnament() {
  const dir = aimDirection();
  const eyeY = cameraEyeHeight();
  let nearest = power === 3 ? REACH * 2 : REACH;
  if (AT_TABLE && (boxedNow(me()) || tricks.noGrabUntil > elapsed)) return;
  const shrink = AT_TABLE && tricks.shrinkUntil > elapsed ? .45 : 1;
  const gift = grabPresent(dir, eyeY, nearest);
  if (gift) nearest = gift.along;
  for (const b of balls) {
    if (b.sorted || (b.owner != null && b.owner !== me())) continue;
    const x = b.x - player.x;
    const y = b.y - eyeY;
    const z = b.z - player.z;
    const projection = x * dir.x + y * dir.y + z * dir.z;
    const discriminant = (b.r * shrink) ** 2 - (x * x + y * y + z * z - projection * projection);
    if (discriminant < 0) continue;
    const root = Math.sqrt(discriminant);
    const exit = projection + root;
    const hit = Math.max(0, projection - root);
    if (exit > 0 && hit < nearest) {
      nearest = hit;
      carried = b;
    }
  }
  if (gift && !carried) {
    if (AT_TABLE) {
      // First phone to claim it gets it.
      if (!presents[gift.i].claimed) XG.act({k: 'open', id: presents[gift.i].id});
      presents[gift.i].claimed = true;
      return;
    }
    const [opened] = presents.splice(gift.i, 1);
    openPresent(opened.kind);
    return;
  }
  if (carried) carriedYaw = player.yaw;
  // At a table the grab is only a claim until the Room's numbered move comes
  // back: whoever's claim is first keeps it.
  if (carried && AT_TABLE) XG.act({k: 'g', b: carried.id});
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
  b.thrownAt = elapsed;
  b.grounded = false;
  b.wild = power === 5;
  b.saveRoll = Math.random();
  b.swatted = false;
  carried = null;
  if (AT_TABLE) {
    b.owner = null;
    b.by = me();
    XG.act({k: 't', b: b.id, p: [b.x, b.y, b.z, b.vx, b.vy, b.vz].map(v => Math.round(v * 100)), ...(b.wild ? {w: 1} : {})});
  }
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
  // Assembly Line: holding an ornament for someone else's pipe? Aim near them and it's a pass.
  if (EFFORT && !b.fake && power !== 5 && !owns(me(), b.colorIndex)) {
    for (const e of arena.elves.values()) {
      if (!e.ready || boxedNow(e.seat) || !owns(e.seat, b.colorIndex)) continue;
      const dx = e.x - player.x, dz = e.z - player.z;
      const along = dx * fx + dz * fz, lateral = Math.abs(dx * fz - dz * fx);
      if (along < 1 || along > 18 || lateral > 1.3 + along * .12) continue;
      if (lateral < bestScore) { best = {x: e.x, z: e.z, top: 1.3 - b.r, pass: e.seat}; bestScore = lateral; }
    }
    if (best) return best;
  }
  if (b.fake) {
    const dx = BIN.x - player.x, dz = BIN.z - player.z;
    const along = dx * fx + dz * fz, lateral = Math.abs(dx * fz - dz * fx);
    if (along > .5 && along < HELP_RANGE && lateral < .95 + along * .04) return {x: BIN.x, z: BIN.z, top: BIN.h, bin: true};
  }
  for (const pipe of pipes) {
    const dx = pipe.x - player.x, dz = pipe.z - player.z;
    const along = dx * fx + dz * fz;
    const lateral = Math.abs(dx * fz - dz * fx);
    // A fake gets the same help as the real thing: the game doesn't give it away.
    const matching = (pipe.index === b.colorIndex && owns(me(), pipe.index)) || power === 5;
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
  const entry = (target.top ?? PIPE_HEIGHT) + b.r;
  const half = gravity / 2;
  let flight = clamp(distance / 6.7, .65, 1.25);
  for (let tries = 0; tries < 30; tries++, flight += .05) {
    const vx = dx / flight, vz = dz / flight;
    const vy = (entry - b.y + half * flight * flight) / flight;
    if (clearsPipes(b, vx, vy, vz, flight, target)) return {vx, vy, vz};
  }
  return {vx: dx / flight, vz: dz / flight, vy: (entry - b.y + half * flight * flight) / flight};
}
// Does a flight of `time` seconds pass over every pipe but the target?
function clearsPipes(b, vx, vy, vz, time, target) {
  const steps = 40;
  for (let i = 1; i <= steps; i++) {
    const t = time * i / steps;
    const x = b.x + vx * t, z = b.z + vz * t;
    const y = b.y + vy * t - gravity / 2 * t * t;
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
  levelNo = Math.max(0, difficulty.selectedIndex);
  const base = difficulties[levelNo] || difficulties[0];
  // At the table the pit holds more ornaments, and more fakes.
  level = AT_TABLE ? {...base, count: Math.round(base.count * COUNT_SCALE)} : base;
  difficultyDetails.textContent = `${level.count} ornaments · ${Math.floor(level.seconds / 60)}:${String(level.seconds % 60).padStart(2, '0')} · ${level.cycle ? 'Day and night' : 'Daylight only'} · ${level.count * POINTS_PER_SORT + level.clearBonus} max pts` +
    (level.runners ? ` · ${level.runners} rollers and ${level.blinkers} teleporters` : '') +
    (FAKES[levelNo] ? ` · ${FAKES[levelNo]} fakes` : '');
  const random = randomSource(15431);
  Object.assign(player, {x: 0, z: 5.1, yaw: 0, pitch: -.28, vx: 0, vz: 0});
  clock = 0;
  elapsed = sorted = points = floor = warmUntil = powerEnd = nextSlop = wrongPipes = 0;
  doubleLeft = doubled = fakesBinned = fakeClogs = ownSorts = saves = yoinks = passes = earmuffsUntil = 0;
  receipt = false;
  presents.length = 0;
  hazard = null;
  roomba = null;
  jacob = null;
  gravity = G;
  sizeFactor = sizeTarget = 1;
  setRing(0);
  for (const pipe of pipes) { pipe.closedUntil = 0; pipe.closedWhy = ''; }
  nextHazard = 20 + Math.random() * 10;
  hazardBanner.hidden = true;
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
  const fakes = Math.round((FAKES[levelNo] || 0) * COUNT_SCALE);
  for (let i = 0; i < level.count + fakes; i++) {
    let slot = slots.pop();
    // Keep clear of the pipes in the middle and the Coal Bin by the far wall.
    while ((Math.abs(slot % 16 - 7.5) < 3.5 && Math.abs(Math.floor(slot / 16) - 7.5) < 3.5) ||
      (Math.abs(slot % 16 - 7.5) < 1.6 && Math.floor(slot / 16) < 2)) slot = slots.pop();
    const r = .275 + random() * (MAX_RADIUS - .275);
    const x = (slot % 16 - 7.5) * .91 * PIT_SCALE + (random() - .5) * .10;
    const z = (Math.floor(slot / 16) - 7.5) * .91 * PIT_SCALE + (random() - .5) * .10;
    const ball = {
      id: i, owner: null, by: null, x, y: r + random() * .08, z, r, baseR: r, inv: (.32 / r) ** 3, fake: i >= level.count,
      vx: 0, vy: 0, vz: 0, twist: 0, evadeAt: 0, rollUntil: 0,
      behavior: i >= level.count ? 'normal' : i < level.blinkers ? 'teleport' : i < level.blinkers + level.runners ? 'roll' : 'normal',
      q: [0, 0, 0, 1], sorted: false, colorIndex: i % colors.length, color: colors[i % colors.length],
      finish: (i >= level.count ? 3 : 0) + Math.floor(i / colors.length) % 3 + 10 * (i % colors.length)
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

const CELL = MAX_RADIUS * 1.85 * 2 + .02;
const CELLS = Math.ceil(2 * HALF / CELL);
const heads = new Int16Array(CELLS * CELLS);
const next = new Int16Array(MAX_BALLS);
const columns = new Int16Array(MAX_BALLS);
const rows = new Int16Array(MAX_BALLS);
function solveNeighbors() {
  heads.fill(-1);
  for (let i = 0; i < balls.length; i++) {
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
  for (let i = 0; i < balls.length; i++) {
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
function popOut(b, dx, dz) {
  const direction = Math.hypot(dx, dz) > 1e-4 ? Math.atan2(dz, dx) : Math.random() * Math.PI * 2;
  b.vx = 4.1 * Math.cos(direction);
  b.vz = 4.1 * Math.sin(direction);
  b.vy = 3.7;
}
// What happens when an ornament drops into a pipe or the bin. The physical
// part happens at once; the points follow from credit(). At a table only the
// phone running the pit decides, and tells everyone with an 's' move; the
// others wait for it (see the table play section).
function resolve(kind, b, pipe, dx, dz) {
  if (kind === 'sort' || kind === 'bin') b.sorted = true;
  else popOut(b, dx, dz);
  if (kind === 'clog') { pipe.closedUntil = elapsed + 3; pipe.closedWhy = 'clog'; }
  if (!AT_TABLE) { credit(kind, b, pipe, true); return; }
  if (isRunner()) XG.act({k: 's', b: b.id, r: kind, p: pipe ? pipe.index : -1, by: b.by ?? -1});
  else if (b.sorted) b.pendingSort = elapsed;
}
function credit(kind, b, pipe, mine, by = mine ? me() : -1) {
  if (kind === 'sort') sorted++;
  // Assembly Line: a caught pass that gets sorted pays the passer and the catcher.
  if (kind === 'sort' && b.passFrom != null && b.passFrom !== by) {
    if (mine || b.passFrom === me()) {
      passes++;
      points += PASS_POINTS;
      if (!mine) {
        notify(`✓ +${PASS_POINTS} · Clean pass, sorted by ${seatName(by)}`);
        XG?.emit('score', {nice: Math.min(1000, points), naughty: naughtyNow()});
      }
    }
  }
  if (mine) earnStreak(kind);
  if (mine) {
    if (kind === 'sort') {
      ownSorts++;
      const gain = POINTS_PER_SORT * (doubleLeft ? 2 : 1);
      if (doubleLeft) { doubleLeft--; doubled++; }
      points += gain;
      if (floor === 3) warmUntil = elapsed + 6;
      chime(pipe.index);
      const pass = b.passFrom != null && b.passFrom !== me() ? ` · clean pass +${PASS_POINTS}` : '';
      notify(`✓ +${gain}${pass} · ${b.wild && b.colorIndex !== pipe.index ? '🃏 Wildcard · ' : ''}${floor === 3 ? 'Warming up' : SYMBOLS[pipe.index] + ' ' + pipe.name}`);
    } else if (kind === 'wrong') {
      wrongPipes++;
      chime(pipe.index, true);
      notify(`✗ Wrong pipe · try ${SYMBOLS[b.colorIndex]} ${names[b.colorIndex]}`);
      offence();
    } else if (kind === 'clog') {
      fakeClogs++;
      chime(pipe.index, true);
      notify(`✕ A fake! The ${SYMBOLS[pipe.index]} ${pipe.name} pipe is clogged for 3 s`);
      offence(true);
    } else if (kind === 'bin') {
      fakesBinned++;
      points += FAKE_POINTS;
      chime(0, true);
      notify(`✓ +${FAKE_POINTS} · Fake in the Coal Bin`);
    } else if (kind === 'binreal') notify('That one’s real. It goes in a pipe, not the bin.');
    else if (kind === 'theirs') notify(`That’s ${ownerText(pipe.index)}’s pipe. Pass it to them.`);
    XG?.emit('score', {nice: Math.min(1000, points), naughty: naughtyNow()});
  } else if (kind === 'clog' && pipe) notify(`✕ The ${SYMBOLS[pipe.index]} ${pipe.name} pipe is clogged for 3 s`);
  if (kind === 'sort') b.passFrom = null;
  if (sorted === level.count) endRound();
}
function checkPipe(b, previousY) {
  if (b === carried || b.sorted) return;
  for (const pipe of pipes) {
    const dx = b.x - pipe.x, dz = b.z - pipe.z;
    const d = Math.hypot(dx, dz);
    const entry = PIPE_HEIGHT + b.r;
    // A shut pipe (Out of Order, or clogged by a fake) has a board on top.
    // An Out of Order trick shuts a pipe only for the thrower it was sent at.
    const shut = pipeShut(pipe);
    if (shut || (AT_TABLE && b.by != null && shutFor(b.by, pipe.index))) {
      const lid = PIPE_HEIGHT + .07 + b.r;
      if (d < PIPE_RADIUS + b.r * .3 && previousY >= lid - .02 && b.y < lid && b.vy < 0) {
        b.y = lid;
        b.vy = Math.abs(b.vy) * .45 + 1.2;
        const out = d > 1e-4 ? 1.6 / d : 0;
        b.vx += dx * out;
        b.vz += dz * out;
        if (b.thrownAt && elapsed - b.thrownAt < 3) notify(shut === 'clog' ? '✕ That pipe is clogged' : '🚫 Out of order!');
        b.thrownAt = 0;
        return;
      }
    } else {
      // The right pipe is forgiving; a wrong pipe only counts when the ornament
      // drops clearly inside it, so grazing a rim on the way past is just a bounce.
      // Wildcard: any pipe is the right pipe for a real ornament.
      const right = (b.colorIndex === pipe.index || b.wild) && !b.fake;
      const inside = right ? PIPE_RADIUS - b.r * .6 : PIPE_RADIUS - .085 - b.r * .85;
      if (d < Math.max(.12, inside) && previousY >= entry && b.y <= entry && b.vy < 0) {
        // Assembly Line: the right pipe, but somebody else's. It pops back out, no harm done.
        const theirs = right && b.by != null && !b.wild && !owns(b.by, pipe.index);
        resolve(b.fake ? 'clog' : theirs ? 'theirs' : right ? 'sort' : 'wrong', b, pipe, dx, dz);
        return;
      }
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
  // The Coal Bin takes fakes; a real ornament is tossed back out.
  const dx = b.x - BIN.x, dz = b.z - BIN.z, d = Math.hypot(dx, dz);
  const entry = BIN.h + b.r;
  if (d < Math.max(.1, BIN.r - b.r * .5) && previousY >= entry && b.y <= entry && b.vy < 0) {
    resolve(b.fake ? 'bin' : 'binreal', b, null, dx, dz);
    return;
  }
  if (d < BIN.r + b.r && b.y - b.r < BIN.h && d > .0001) {
    const nx = dx / d, nz = dz / d;
    b.x = BIN.x + nx * (BIN.r + b.r);
    b.z = BIN.z + nz * (BIN.r + b.r);
    const incoming = b.vx * nx + b.vz * nz;
    if (incoming < 0) {
      b.vx -= 1.48 * incoming * nx;
      b.vz -= 1.48 * incoming * nz;
    }
  }
}
function evadePlayer(b) {
  if (b === carried || b.sorted || b.behavior === 'normal' || b.y > b.r + .09 || b.owner != null) return;
  // At a table only the phone running the pit moves runaways, away from whoever is closest.
  if (AT_TABLE && !isRunner()) return;
  let who = player;
  if (AT_TABLE) for (const p of everyone()) if (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(b.x - who.x, b.z - who.z)) who = p;
  const dx = b.x - who.x, dz = b.z - who.z;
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
    if (Math.hypot(x - who.x, z - who.z) < 3.2 ||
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
  for (const post of [...pipes, {x: BIN.x, z: BIN.z, bin: true}]) {
    const dx = newX - post.x, dz = newZ - post.z, distance = Math.hypot(dx, dz);
    const clearance = (post.bin ? BIN.r : PIPE_RADIUS) + PLAYER_RADIUS;
    if (distance < clearance && distance > .0001) {
      newX = post.x + clearance * dx / distance;
      newZ = post.z + clearance * dz / distance;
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
  updateSize();
  updatePresents();
  updateRoomba();
  tableStep();
  guideCarriedOrnament();
  for (const b of balls) {
    if (b.sorted) continue;
    evadePlayer(b);
    hazardForces(b);
    const previousY = b.y;
    if (b !== carried) b.vy -= gravity * FIXED_STEP;
    b.x += b.vx * FIXED_STEP;
    b.y += b.vy * FIXED_STEP;
    b.z += b.vz * FIXED_STEP;
    checkPipe(b, previousY);
    if (roundOver) return;
    boundaries(b);
  }
  stepJacob();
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
  dropCarried();
}
// Let go without throwing (a cancelled touch, a lost window).
function dropCarried() {
  const b = carried;
  if (!b) return;
  carried = null;
  b.vx = b.vy = b.vz = 0;
  if (AT_TABLE) {
    b.owner = null;
    XG.act({k: 't', b: b.id, p: [b.x, b.y, b.z, 0, 0, 0].map(v => Math.round(v * 100))});
  }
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
    else dropCarried();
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
document.addEventListener('pointerlockchange', () => {
  // At a table, losing the mouse doesn't pause anything: drag to look still works.
  if (document.pointerLockElement === canvas) changeControl(true);
  else if (!AT_TABLE) changeControl(false);
});
canvas.addEventListener('click', () => {
  if (AT_TABLE && locked && !touchMode && document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {});
});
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

async function start(probed) {
  if (!navigator.gpu) throw new Error('WebGPU is unavailable. Open this HTML in Chrome or Edge with graphics acceleration enabled.');
  // Reuse the adapter boot() already asked for: asking twice can lose the device.
  const adapter = probed || await navigator.gpu.requestAdapter();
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
  const propPipeline = device.createRenderPipelineAsync({
    layout: pipelineLayout,
    vertex: {module, entryPoint: 'propVertex', buffers: [{arrayStride: PROP_STRIDE * 4, attributes: [
      {shaderLocation: 0, offset: 0, format: 'float32x3'},
      {shaderLocation: 1, offset: 12, format: 'float32x3'},
      {shaderLocation: 2, offset: 24, format: 'float32x4'}
    ]}]},
    fragment: {module, entryPoint: 'fragmentMain', targets: [{format}]},
    primitive: {topology: 'triangle-list'},
    depthStencil: {format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less-equal'}
  });
  const [opaque, shadow, skyPipeline, santaPipeline, props] = await Promise.all([createPipeline(false), createPipeline(true),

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
    }),
    propPipeline
  ]);
  const scene = new Props(48000);
  const propBuffer = device.createBuffer({size: scene.data.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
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
  const pipeData = new Float32Array(pipes.length * 12);
  const pipeInstances = makeBuffer(pipeData, GPUBufferUsage.VERTEX);
  const roomInstance = makeBuffer(new Float32Array([0,0,0,1, 0,0,0,1, .16,.047,.065,0]), GPUBufferUsage.VERTEX);
  const shadowVertices = [];
  quad(shadowVertices, [[-1,0,-1],[1,0,-1],[1,0,1],[-1,0,1]], [0,1,0], 4);
  const shadowBuffer = makeBuffer(new Float32Array(shadowVertices), GPUBufferUsage.VERTEX);
  const instanceData = new Float32Array(MAX_BALLS * 12);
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
  function buildProps() {
    scene.clear();
    coalBin(scene, BIN);
    for (const gift of presents) present(scene, gift.x, gift.y, gift.z, gift.spin, gift.kind);
    for (const pipe of pipes) if (pipeShut(pipe)) pipeSign(scene, pipe, PIPE_HEIGHT, PIPE_RADIUS);
    if (roomba) drawRoomba(scene, roomba);
    drawElves(scene);
    // Assembly Line: your pipes glow, with a pulsing ring on the rim and one on the floor.
    if (EFFORT) for (const pipe of pipes) {
      if (!owns(me(), pipe.index) || pipeShut(pipe)) continue;
      const pulse = .5 + .5 * Math.sin(elapsed * 4), glow = [1, .93 * (.8 + .2 * pulse), .62 * (.8 + .2 * pulse)];
      scene.ring(pipe.x, pipe.z, PIPE_RADIUS + .01, PIPE_RADIUS + .1 + .05 * pulse, glow, 4, 40, PIPE_HEIGHT + .015);
      scene.ring(pipe.x, pipe.z, PIPE_RADIUS + .28 + .1 * pulse, PIPE_RADIUS + .4 + .1 * pulse, glow, 4, 40);
    }
    if (jacob?.active) {
      scene.ring(0, 0, BOX_RADIUS + .5, BOX_RADIUS + .62, [.9, .75, .2], 1);
      jacobFigure(scene, jacob.x, jacob.z, jacob.yaw, {stride: jacob.stride, mask: true, swat: jacob.hop > 0 ? Math.max(.01, 1 - jacob.hop / .35) : 0, t: elapsed});
    }
  }
  // Text tags over things in the pit, placed like the pipe labels.
  function screenOf(x, y, z) {
    const dx = x - cameraData[0], dy = y - cameraData[1], dz = z - cameraData[2];
    const depth = dx * cameraData[12] + dy * cameraData[13] + dz * cameraData[14];
    return {depth, x: (dx * cameraData[4] + dz * cameraData[6]) * cameraData[7] / depth,
      y: (dx * cameraData[8] + dy * cameraData[9] + dz * cameraData[10]) * cameraData[11] / depth};
  }
  const tags = new Map();
  function tag(key, text, x, y, z, kind = '') {
    let node = tags.get(key);
    if (!node) {
      node = document.createElement('span');
      node.className = 'tag ' + kind;
      labels.append(node);
      tags.set(key, node);
    }
    node.used = true;
    if (node.textContent !== text) node.textContent = text;
    const at = screenOf(x, y, z);
    node.hidden = !locked || at.depth < .4 || Math.abs(at.x) > .95 || Math.abs(at.y) > .8;
    if (!node.hidden) {
      node.style.left = `${50 + at.x * 50}%`;
      node.style.top = `${50 - at.y * 50}%`;
    }
  }
  function placeTags() {
    for (const node of tags.values()) node.used = false;
    tag('bin', '✕ Coal Bin · fakes', BIN.x, BIN.h + .35, BIN.z);
    presents.forEach((gift, i) => tag('gift' + i, '🎁 ' + powerSymbols[gift.kind] + ' ' + powerNames[gift.kind], gift.x, gift.y + 1.1, gift.z, 'present'));
    if (roomba) tag('roomba', '◉ Rogue Roomba', roomba.x, .65, roomba.z);
    if (jacob?.active) tag('jacob', '🥅 Jacob · ' + Math.max(1, Math.ceil(jacob.until - elapsed)) + 's', jacob.x, 2.15 + jacob.hop, jacob.z);
    if (AT_TABLE) for (const e of arena.elves.values()) if (e.ready)
      tag('elf' + e.seat, `${SYM[e.seat]} ${arena.names[e.seat] || 'Someone'}${arena.receipt?.[e.seat] ? ' 🧾' : ''}${boxedNow(e.seat) ? ' · 🥅 ' + Math.ceil(arena.boxed[e.seat] - elapsed) + 's' : ''}`, e.x, 2.35, e.z, 'elf');
    for (const node of tags.values()) if (!node.used) node.hidden = true;
    for (const pipe of pipes) {
      const shut = pipeShut(pipe);
      const why = shut ? (shut === 'clog' ? '✕ CLOGGED' : '🚫 OUT OF ORDER') : '';
      if (pipe.label.dataset.closed !== why) {
        pipe.label.dataset.closed = why;
        pipe.label.classList.toggle('closed', !!why);
        pipe.label.querySelector('.sign')?.remove();
        if (why) {
          const sign = document.createElement('span');
          sign.className = 'sign';
          sign.textContent = why;
          pipe.label.append(sign);
        }
      }
    }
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
    if (EFFORT) pointToMyPipes(cy, sy);
    pipes.forEach((pipe, i) => pipeData.set([pipe.x, 0, pipe.z, 1, 0, 0, 0, 1, ...colors[pipe.index], 0], i * 12));
    device.queue.writeBuffer(pipeInstances, 0, pipeData);
    buildProps();
    if (scene.count) device.queue.writeBuffer(propBuffer, 0, scene.data, 0, scene.count * PROP_STRIDE);
    placeTags();
    if (AT_TABLE) trickFrame();
    let visible = 0;
    for (const b of balls) {
      if (b.sorted) continue;
      const seen = AT_TABLE && tricks.shrinkUntil > elapsed ? b.r * .45 : b.r;
      instanceData.set([b.x, b.y - b.r + seen, b.z, seen, ...b.q, ...b.color, b.finish], visible++ * 12);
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
    if (scene.count) {
      pass.setPipeline(props);
      pass.setVertexBuffer(0, propBuffer);
      pass.draw(scene.count);
    }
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
  if (tableWaiting) tableBegin();
  status.textContent = '';
  enter.disabled = false;
  resetButton.disabled = false;
  let last = performance.now(), sampleStart = last, accumulator = 0, frames = 0, inFlight = 0;
  document.addEventListener('visibilitychange', () => { last = performance.now(); });
  function frame(now) {
    if (!active) return;
    const delta = (now - last) / 1000;
    last = now;
    // At a table the pit keeps going on the shared clock, menu open or not.
    const running = AT_TABLE ? arena.live && !roundOver && !arena.pausedAt : locked && !document.hidden;
    if (running) updateRound(AT_TABLE ? tableClock() - elapsed : delta);
    accumulator = running ? accumulator + Math.min(.08, delta) : 0;
    while (running && !roundOver && accumulator >= FIXED_STEP) {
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
  return start(adapter);
}
let frameApi = null;
if (framed) {
  frameApi = XG.frame({
    title: 'Ornament Sorting Arena',
    pitch: 'Throw every ornament into its matching pipe. The floor changes every 18 seconds, presents hold power-ups, and something goes wrong every half minute. Some ornaments run away. Some are fakes.',
    difficulties: IDS.map((id, i) => ({id, label: `${LABELS[i]} · ${difficulties[i].count} ornaments · ${Math.floor(difficulties[i].seconds / 60)}:${String(difficulties[i].seconds % 60).padStart(2, '0')}`})),
    difficulty: IDS[0],
    offset: false,
    howTo: {
      steps: [
        'Walk up to an ornament, aim the white dot at it, and hold to grab it.',
        `Aim at the pipe with the same symbol and name, then let go to throw. ${POINTS_PER_SORT} points per sort.`,
        'Each kind has its own symbol and pattern: ◆ bands, ▲ chevrons, ★ dots, ☾ waves, ♪ checks, ✻ spokes.',
        'The floor changes every 18 seconds: Ice slides, Mud slows, Snow makes your aim shiver.',
        'Clear the pit before time runs out for a bonus. Wrong pipes bounce the ornament back and cost 15 naughty.',
        'Presents land in the pit. Grab one to open its power-up: Sprint, Sticky Feet, Lucky Shot, Magnet Mitts, Double Stuffing or Wildcard (for 9 seconds, any ornament fits any pipe).',
        'Every half minute something goes wrong, with a banner that says what: a pipe goes Out of Order, ornaments shrink or swell, a gust, a Roomba, low gravity, the pipes shuffle, or the pit tilts.',
        'On the two hardest levels some ornaments are fakes. Look closely: a fake has no hanging loop on its cap and a thin seam round its middle. Fakes go in the Coal Bin for 5. A fake in a pipe clogs it and costs 15 naughty.'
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
    tableNote: () => EFFORT ? ASSEMBLY_TEXT : 'Free-for-All Sort: everyone in one bigger pit with more ornaments, at the same time. Your sorts are yours, and the clear bonus is shared. Run into someone holding an ornament to Yoink it (5 ◆). Every 3rd wrong pipe, or a fake in a pipe, puts you in the Penalty Box in the middle for 10 seconds, where you swat shots for 5 each.',
    onStart: ({difficulty: id}) => {
      difficulty.selectedIndex = Math.max(0, IDS.indexOf(id));
      XG.newRun?.();
      if (ready) resetPit();
      XG.emit('score', {nice: 0, naughty: 0});
      if (AT_TABLE) tableBegin();
    },
    onPause: () => {
      if (AT_TABLE && !arena.pausedAt) arena.pausedAt = Date.now();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      changeControl(false);
    },
    onResume: () => {
      if (AT_TABLE && arena.pausedAt) { arena.pausedMs += Date.now() - arena.pausedAt; arena.pausedAt = 0; }
      if (AT_TABLE && arena.live && !roundOver) changeControl(true);
    },
    onRestart: () => { if (ready) resetPit(); }
  });
}
if (AT_TABLE) { XG.on('act', tableAct); XG.on('pos', tablePos); XG.on('pit', tablePit); XG.on('trick', onTrick); XG.on('incoming', d => onIncoming(d)); }
// The round starts on the table's clock; the pit may still be loading.
let tableWaiting = false;
function tableBegin() {
  if (!ready) { tableWaiting = true; return; }
  tableWaiting = false;
  arenaReset();
  const you = document.getElementById('you');
  const mine = pipes.filter(pipe => EFFORT && owns(me(), pipe.index)).map(pipe => pipe.name).join(', ');
  you.textContent = `You are ${SYM[me()]} ${SYM_NAMES[me()]}` + (mine ? ` · pipes: ${mine}` : '');
  you.hidden = false;
  elapsed = tableClock();
  changeControl(true);
}
boot().catch(showRenderFailure);
// ---------- table play: Free-for-All Sort ----------
// Everyone stands in one bigger pit. Every phone simulates the whole pit so
// it feels instant, and one phone (the host, or the next seat if the host
// goes quiet for 3 s) runs it for real: it decides sorts, hazards and
// presents, and sends the true state of moving ornaments about 8 times a
// second (XG26.pit, never stored). Positions go out about 10 times a second
// (XG26.pos). Grabs, throws, sorts, presents, hazards, Yoinks and the Penalty
// Box are numbered moves (XG26.act), so every phone agrees who did what.
const SYM = ['●', '▲', '■', '◆'];
const BODY = [[.12, .36, .62], [.75, .42, .08], [.72, .62, .12], [.42, .26, .68]];
const STALE_MS = 3000;
const BOX_SECONDS = 10;
const arena = {seats: [], order: [], names: {}, elves: new Map(), sentPos: 0, sentPit: 0, pitFrom: 0,
  boxed: {}, immune: {}, offences: [], lastYoink: 0, t0: 0, pausedMs: 0, pausedAt: 0, live: false};
const me = () => AT_TABLE ? TABLE.seat : 0;
const SYM_NAMES = ['Circle', 'Triangle', 'Square', 'Diamond'];
const seatName = s => s === me() ? 'You' : SYM[s] + ' ' + (arena.names[s] || 'Someone');
const ownerText = index => pipeOwners[index].map(s => seatName(s)).join(' or ');
function boxedNow(seat) { return (arena.boxed[seat] || 0) > elapsed; }
function arenaReset() {
  if (!AT_TABLE) return;
  const players = (TABLE.players || []).slice().sort((a, b) => a.seat - b.seat);
  arena.seats = players.map(p => p.seat);
  if (!arena.seats.includes(me())) arena.seats.push(me());
  arena.names = Object.fromEntries(players.map(p => [p.seat, p.name]));
  const host = players.find(p => p.host)?.seat ?? (TABLE.host ? me() : arena.seats[0]);
  arena.order = [host, ...arena.seats.filter(s => s !== host)];
  arena.elves = new Map();
  for (const s of arena.seats) if (s !== me()) arena.elves.set(s, {seat: s, x: 0, z: 0, tx: 0, tz: 0, yaw: 0, pitch: 0, h: -1, seen: 0, stride: 0, ready: false});
  Object.assign(arena, {boxed: {}, immune: {}, offences: [], lastYoink: 0, t0: TABLE.startAt || Date.now(), pausedMs: 0, pausedAt: 0, live: true});
  // Each player starts at their own side of the pit, facing the pipes.
  const slot = arena.seats.indexOf(me());
  const angle = slot * Math.PI * 2 / Math.max(2, arena.seats.length);
  Object.assign(player, {x: Math.sin(angle) * (HALF - 2.6), z: Math.cos(angle) * (HALF - 2.6), yaw: angle + Math.PI, pitch: -.28, vx: 0, vz: 0});
  player.yaw = Math.atan2(-player.x, player.z);
  // Assembly Line: share the six pipes out so everyone has at least 2.
  pipeOwners.forEach(list => { list.length = 0; });
  const n = arena.seats.length;
  for (let k = 0; k < Math.max(6, 2 * n); k++) {
    const list = pipeOwners[k % 6], seat = arena.seats[k % n];
    if (!list.includes(seat)) list.push(seat);
  }
  Object.assign(arena, {receipt: {}, nope: new Set()});
  receipt = false;
  for (const pipe of pipes) {
    let tagNode = pipe.label.querySelector('.owners');
    if (!EFFORT) { tagNode?.remove(); pipe.label.classList.remove('mine'); continue; }
    if (!tagNode) { tagNode = document.createElement('span'); tagNode.className = 'owners'; pipe.label.append(tagNode); }
    const mine = owns(me(), pipe.index);
    // Names, not just seat shapes: a seat's ▲ would read like the Evergreen pipe's ▲.
    tagNode.textContent = pipeOwners[pipe.index].map(s => s === me() ? 'yours' : SYM[s] + ' ' + (arena.names[s] || 'Someone').slice(0, 9)).join(' · ');
    pipe.label.classList.toggle('mine', mine);
  }
  if (EFFORT) { objective.textContent = ASSEMBLY_TEXT; return; }
  objective.textContent = 'Free-for-All Sort: one pit, everyone at once. Your sorts are yours. Run into someone holding an ornament to Yoink it (5 ◆). Every 3rd wrong pipe, or a fake in a pipe, puts you in the Penalty Box in the middle for 10 seconds, where you can swat shots for 5 each.';
}
// Seconds since the table's shared start, not counting host pauses.
function tableClock() {
  const now = Date.now(), paused = arena.pausedMs + (arena.pausedAt ? now - arena.pausedAt : 0);
  return clamp((now - arena.t0 - paused) / 1000, 0, level.seconds);
}
function isRunner() {
  if (!AT_TABLE) return true;
  return runnerSeat() === me();
}
function runnerSeat() {
  const now = performance.now();
  for (const s of arena.order) {
    if (s === me()) return s;
    const e = arena.elves.get(s);
    if (e && e.ready && now - e.seen < STALE_MS) return s;
  }
  return me();
}
// Somebody's foot or hand near an ornament: me and every other elf.
function everyone() {
  const list = [{x: player.x, z: player.z, vx: player.vx, vz: player.vz, seat: me()}];
  for (const e of arena.elves.values()) if (e.ready) list.push({x: e.x, z: e.z, vx: e.vx || 0, vz: e.vz || 0, seat: e.seat});
  return list;
}
// The Penalty Box: every 3rd wrong pipe, or a fake thrown in a pipe.
function offence(serious = false) {
  if (!AT_TABLE || boxedNow(me())) return;
  arena.offences.push(elapsed);
  if (serious || arena.offences.length >= 3) {
    arena.offences = [];
    XG.act({k: 'box'});
  }
}
function tableAct({from, data: d}) {
  if (!AT_TABLE || !d || typeof d !== 'object') return;
  const b = Number.isInteger(d.b) ? balls[d.b] : null;
  switch (d.k) {
    case 'g': {   // grab: the first claim wins
      if (!b || b.sorted) return;
      if (b.owner == null) {
        b.owner = from;
        // A catch out of the air from a teammate's throw is a pass.
        b.passFrom = d.c && b.by != null && b.by !== from ? b.by : null;
        if (b.passFrom === me()) notify(`${seatName(from)} caught your pass`);
      }
      if (b.owner !== me() && carried === b) {
        carried = null;
        notify(`Too slow: ${seatName(b.owner)} grabbed it first`);
      }
      return;
    }
    case 't': {   // throw: every phone flies it the same way
      if (!b || b.sorted || !Array.isArray(d.p)) return;
      if (b.owner != null && b.owner !== from) return;
      b.owner = null;
      b.by = from;
      b.wild = !!d.w;
      if (from !== me()) {
        const [x, y, z, vx, vy, vz] = d.p.map(v => (Number(v) || 0) / 100);
        Object.assign(b, {x, y, z, vx, vy, vz, thrownAt: elapsed, swatted: false, grounded: false});
      }
      return;
    }
    case 's': {   // the runner's word on a pipe or the bin
      if (!b) return;
      const pipe = pipes[d.p] || null;
      if (d.r === 'sort' || d.r === 'bin') {
        b.sorted = true;
        b.pendingSort = 0;
        if (carried === b) carried = null;
      }
      if (d.r === 'clog' && pipe) { pipe.closedUntil = elapsed + 3; pipe.closedWhy = 'clog'; }
      if (b.counted && (d.r === 'sort' || d.r === 'bin')) return;
      if (d.r === 'sort' || d.r === 'bin') b.counted = true;
      credit(d.r, b, pipe, d.by === me(), d.by);
      if (d.r === 'sort' && d.by !== me() && d.by >= 0 && pipe) chime(pipe.index);
      return;
    }
    case 'gift': {
      if (presents.some(g => g.id === d.id)) return;
      addPresent({id: d.id, x: d.x / 100, z: d.z / 100, y: d.sky ? 7 : 0, kind: clamp(d.kind | 0, 0, powerNames.length - 1), sky: !!d.sky});
      return;
    }
    case 'open': {
      const i = presents.findIndex(g => g.id === d.id);
      if (i < 0) return;
      const [gift] = presents.splice(i, 1);
      if (gift.kind === RECEIPT) arena.receipt[from] = true;
      if (gift.kind === EARMUFFS) arena.immune[from] = Math.max(arena.immune[from] || 0, elapsed + 9);
      if (from === me()) openPresent(gift.kind);
      else notify(`${seatName(from)} opened ${powerSymbols[gift.kind]} ${powerNames[gift.kind]}`);
      return;
    }
    case 'hz': {
      if (!HAZARDS[d.kind]) return;
      startHazard(d.kind, {kind: d.kind, pipe: clamp(d.pipe | 0, 0, 5), angle: Number(d.angle) || 0, big: d.big ? 1 : 0});
      return;
    }
    case 'y': {   // Yoink: knock the ornament out of someone's hands
      if (!b || b.owner !== d.t || (arena.immune[d.t] || 0) > elapsed) return;
      arena.immune[d.t] = elapsed + 2;
      const by = from === me() ? player : arena.elves.get(from);
      const dx = b.x - (by?.x ?? b.x), dz = b.z - (by?.z ?? b.z), dist = Math.hypot(dx, dz) || 1;
      b.owner = null;
      b.vx = dx / dist * 3.2;
      b.vz = dz / dist * 3.2;
      b.vy = 2.2;
      if (carried === b) carried = null;
      if (d.t === me()) notify(`Yoinked by ${seatName(from)}!`);
      if (from === me()) {
        yoinks++;
        notify(`Yoink! +${YOINK_NAUGHTY} ◆`);
        XG.emit('score', {nice: Math.min(1000, points), naughty: naughtyNow()});
      }
      return;
    }
    case 'rcpt': {   // a Gift Receipt sent a trick back
      arena.receipt[from] = false;
      if (d.t === me() && TRICK_IDS.includes(d.id)) applyTrick(d.id, `${seatName(from)}’s Gift Receipt`, false);
      else if (from !== me() && d.t !== me() && d.t >= 0) notify(`🧾 ${seatName(from)} returned a trick to ${seatName(d.t)}`);
      return;
    }
    case 'oo': {   // Out of Order, for one seat
      tricks.shut[from + ':' + clamp(d.p | 0, 0, 5)] = elapsed + 5;
      return;
    }
    case 'glitter': {
      addGlitter(d.s);
      return;
    }
    case 'box': {
      arena.boxed[from] = elapsed + BOX_SECONDS;
      if (from === me()) enterBox();
      else notify(`${seatName(from)} is in the Penalty Box`);
      return;
    }
    case 'w': {   // a goalie's save
      if (!b || b.sorted || !Array.isArray(d.p)) return;
      const [vx, vy, vz] = d.p.map(v => (Number(v) || 0) / 100);
      Object.assign(b, {vx, vy, vz, swatted: true, by: null});
      arena.boxed[from] = Math.max(elapsed, (arena.boxed[from] || 0) - 2);
      if (from === me()) {
        saves++;
        points += SAVE_POINTS;
        XG.emit('score', {nice: Math.min(1000, points), naughty: naughtyNow()});
        notify(`SAVED! +${SAVE_POINTS}`);
        XG.earn?.();
      } else if (d.by === me()) notify(`SAVED by ${seatName(from)}!`);
      return;
    }
  }
}
function enterBox() {
  if (carried) throwOrnament();
  Object.assign(player, {x: 0, z: 0, vx: 0, vz: 0});
  if (EFFORT) showBanner('🥅', 'Time-out', '10 s in the middle. You can’t pick ornaments up.');
  else showBanner('🥅', 'Penalty Box', `10 s in the middle. You can't pick ornaments up, but you can swat shots for ${SAVE_POINTS} each.`);
}
function leaveBox() {
  const spot = freeSpot(.6);
  Object.assign(player, {x: spot.x, z: spot.z, vx: 0, vz: 0, yaw: Math.atan2(-spot.x, spot.z)});
  notify('Out of the Penalty Box');
}
function tablePos({from, data}) {
  if (!AT_TABLE || !data || from === me()) return;
  const e = arena.elves.get(from);
  if (!e) return;
  const x = Number(data.x) || 0, z = Number(data.z) || 0;
  if (!e.ready) { e.x = x; e.z = z; }
  e.vx = (x - e.tx) * 10;
  e.vz = (z - e.tz) * 10;
  Object.assign(e, {tx: x, tz: z, yaw: Number(data.y) || 0, pitch: Number(data.p) || 0, h: Number.isInteger(data.h) ? data.h : -1, seen: performance.now(), ready: true});
  if (Array.isArray(data.ro) && from === runnerSeat() && roomba) [roomba.x, roomba.z, roomba.heading] = data.ro.map(Number);
}
// The runner's snapshot of moving ornaments: [id, x, y, z, vx, vy, vz] × 100.
function tablePit({from, data}) {
  if (!AT_TABLE || !data || from === me() || from !== runnerSeat() || !Array.isArray(data.b)) return;
  const list = data.b;
  for (let i = 0; i + 6 < list.length; i += 7) {
    const b = balls[list[i]];
    if (!b || b === carried || (b.owner != null && b.owner !== from)) continue;
    if (b.pendingSort) { b.pendingSort = 0; b.sorted = false; }
    if (b.sorted) continue;
    const x = list[i + 1] / 100, y = list[i + 2] / 100, z = list[i + 3] / 100;
    const far = Math.hypot(x - b.x, y - b.y, z - b.z) > .5;
    const k = far ? 1 : .5;
    b.x += (x - b.x) * k;
    b.y += (y - b.y) * k;
    b.z += (z - b.z) * k;
    b.vx = list[i + 4] / 100;
    b.vy = list[i + 5] / 100;
    b.vz = list[i + 6] / 100;
  }
}
function tableStep() {
  if (!AT_TABLE) return;
  const now = performance.now();
  // Other elves glide toward their last reported spot, and carry what they hold.
  for (const e of arena.elves.values()) {
    if (!e.ready) continue;
    const k = 1 - Math.exp(-FIXED_STEP * 10);
    const before = Math.hypot(e.tx - e.x, e.tz - e.z);
    e.x += (e.tx - e.x) * k;
    e.z += (e.tz - e.z) * k;
    e.stride += before * k * 6;
    const held = e.h >= 0 ? balls[e.h] : null;
    if (held && held.owner === e.seat && !held.sorted) {
      const fx = Math.sin(e.yaw) * Math.cos(e.pitch), fy = Math.sin(e.pitch), fz = -Math.cos(e.yaw) * Math.cos(e.pitch);
      Object.assign(held, {x: e.x + fx * 1.1, y: Math.max(held.r, 1.45 + fy * 1.1), z: e.z + fz * 1.1, vx: 0, vy: 0, vz: 0});
    }
    // Elves are solid: walk into one and you stop. Walk into one holding an ornament fast enough and it's a Yoink.
    const dx = player.x - e.x, dz = player.z - e.z, d = Math.hypot(dx, dz), limit = PLAYER_RADIUS * 2;
    if (d < limit && d > 1e-4) {
      const speed = Math.hypot(player.vx, player.vz);
      if (!EFFORT && held && held.owner === e.seat && speed > 1.2 && !boxedNow(me()) && elapsed - arena.lastYoink > 1.5 && (arena.immune[e.seat] || 0) <= elapsed) {
        arena.lastYoink = elapsed;
        XG.act({k: 'y', t: e.seat, b: held.id});
      }
      player.x = e.x + dx / d * limit;
      player.z = e.z + dz / d * limit;
    }
  }
  // The Penalty Box: stay in the middle, and swat shots that come past.
  if (boxedNow(me())) {
    const r = Math.hypot(player.x, player.z);
    if (r > BOX_RADIUS) { player.x *= BOX_RADIUS / r; player.z *= BOX_RADIUS / r; }
    if (!EFFORT) for (const b of balls) {
      if (b.sorted || b.owner != null || !b.thrownAt || b.swatted || b.by === me() || elapsed - b.thrownAt > 2.5) continue;
      if (Math.hypot(b.x - player.x, b.z - player.z) > .75 + b.r || b.y > 2.4 || b.y < .3) continue;
      b.swatted = true;
      const out = Math.atan2(b.z, b.x);
      const v = [Math.cos(out) * 4.2, 2.6, Math.sin(out) * 4.2];
      Object.assign(b, {vx: v[0], vy: v[1], vz: v[2]});
      XG.act({k: 'w', b: b.id, by: b.by ?? -1, p: v.map(n => Math.round(n * 100))});
    }
  } else if (arena.wasBoxed) leaveBox();
  arena.wasBoxed = boxedNow(me());
  // Assembly Line: a teammate's throw that reaches you before it lands is caught.
  if (EFFORT) catchPasses();
  // A sort this phone guessed but the runner never confirmed: put it back.
  if (!isRunner()) for (const b of balls) if (b.pendingSort && elapsed - b.pendingSort > 2) {
    b.pendingSort = 0;
    b.sorted = false;
    b.y = PIPE_HEIGHT + b.r + .3;
  }
  if (now - arena.sentPos > 100) {
    arena.sentPos = now;
    const d = {x: +player.x.toFixed(2), z: +player.z.toFixed(2), y: +player.yaw.toFixed(2), p: +player.pitch.toFixed(2), h: carried ? carried.id : -1};
    if (isRunner() && roomba) d.ro = [+roomba.x.toFixed(2), +roomba.z.toFixed(2), +roomba.heading.toFixed(2)];
    XG.pos?.(d);
  }
  if (isRunner() && now - arena.sentPit > 125) {
    arena.sentPit = now;
    // Moving ornaments, plus one last word when each comes to rest, at most 40 a message.
    const list = [];
    const n = balls.length;
    for (let j = 0; j < n && list.length < 40 * 7; j++) {
      const b = balls[(arena.pitFrom + j) % n];
      if (b.sorted || b.owner != null) continue;
      const moving = Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.vz) > .06 || b.y > b.r + .03;
      if (!moving && !b.wasMoving) continue;
      b.wasMoving = moving;
      list.push(b.id, ...[b.x, b.y, b.z, b.vx, b.vy, b.vz].map(v => Math.round(v * 100)));
    }
    arena.pitFrom = (arena.pitFrom + 40) % Math.max(1, n);
    if (list.length) XG.pit?.({b: list});
  }
}
// Pit Fight (White Elephant Rules) tricks. Sorting 4 in a row without a
// wrong pipe, or a goalie save, earns a charge (XG26.earn); the Room checks
// and sends the trick to its target, whose phone plays it here. Mislabel,
// Snow Globe, Butterfingers and Shrink Ray only touch the target's own
// screen and hands. Out of Order and Glitter Bomb change the shared pit, so
// the target's phone turns them into moves everyone applies.
const tricks = {mislabelUntil: 0, globeUntil: 0, shrinkUntil: 0, noGrabUntil: 0, streak: 0, swap: [0, 1], shut: {}, glitter: 0};
const MAX_GLITTER = 4;   // Glitter Bombs a round, so the pit never overflows
function earnStreak(kind) {
  // In Assembly Line only the Secret Grinch can earn (the Room checks).
  if (!AT_TABLE || (TABLE.mode !== 'sabotage' && !EFFORT)) return;
  if (kind === 'wrong' || kind === 'clog') { tricks.streak = 0; return; }
  if (kind !== 'sort') return;
  if (++tricks.streak >= 4) { tricks.streak = 0; XG.earn?.(); }
}
const TRICK_IDS = ['mislabel', 'globe', 'butter', 'shrink', 'outoforder', 'glitter'];
function onTrick({id, from, bounced, at}) {
  if (!AT_TABLE || roundOver) return;
  const who = from == null ? 'Someone' : seatName(from);
  hideNope();
  // Counters: a "Not today" tap in time, or a Gift Receipt.
  if (at && arena.nope?.has(at)) { notify(`🙅 Not today: you blocked ${who}’s trick`); return; }
  if (receipt) {
    receipt = false;
    XG.act({k: 'rcpt', t: from ?? -1, id});
    notify(from == null ? '🧾 Gift Receipt: the trick had no name on it, so it’s simply cancelled' : `🧾 Gift Receipt: ${who}’s trick goes back to them`);
    return;
  }
  applyTrick(id, who, bounced);
}
function applyTrick(id, who, bounced) {
  if (roundOver) return;
  if (id === 'butter' && earmuffsUntil > elapsed) { notify('🎧 Earmuffs: Butterfingers slid right off'); return; }
  if (id === 'mislabel') {
    const a = Math.floor(Math.random() * 6), b = (a + 1 + Math.floor(Math.random() * 5)) % 6;
    tricks.swap = [a, b];
    tricks.mislabelUntil = elapsed + 5;
    showBanner('🏷', 'Mislabel', `${who} swapped two pipe labels for 5 s. Look for the “relabelled” sticker.`);
  } else if (id === 'globe') {
    tricks.globeUntil = elapsed + 5;
    showBanner('❄', 'Snow Globe', `${who} shook your snow globe. Frost on the edges for 5 s.`);
  } else if (id === 'butter') {
    if (carried) dropCarried();
    tricks.noGrabUntil = elapsed + 2;
    showBanner('🧈', 'Butterfingers', `${who} buttered your hands. No grabbing for 2 s.`);
  } else if (id === 'shrink') {
    tricks.shrinkUntil = elapsed + 6;
    showBanner('↘', 'Shrink Ray', `${who} shrank every ornament on your screen for 6 s. Harder to grab.`);
  } else if (id === 'outoforder') {
    const pipe = carried ? carried.colorIndex : Math.floor(Math.random() * 6);
    XG.act({k: 'oo', p: pipe});
    showBanner('🚫', 'Out of Order', `${who} shut the ${SYMBOLS[pipe]} ${pipes[pipe].name} pipe for you for 5 s.`);
  } else if (id === 'glitter') {
    // Three fakes land around you.
    const spots = [0, 1, 2].map(i => {
      const a = player.yaw + (i - 1) * .7;
      return [Math.round((player.x + Math.sin(a) * 1.6) * 100), Math.round((player.z - Math.cos(a) * 1.6) * 100), Math.floor(Math.random() * 6)];
    });
    XG.act({k: 'glitter', s: spots});
    showBanner('✨', 'Glitter Bomb', `${who} dropped 3 fakes around you. Look closely.`);
  }
  if (bounced) notify('It bounced back on them');
}
// "Not today": a trick shows 1 s before it lands. Tap the button (or press N)
// with empty hands to cancel it; it costs you that moment of sorting.
const nopeButton = document.createElement('button');
nopeButton.type = 'button';
nopeButton.className = 'nope';
nopeButton.dataset.action = 'not-today';
nopeButton.hidden = true;
document.body.append(nopeButton);
let nopeAt = 0, nopeTimer = 0;
function hideNope() { nopeButton.hidden = true; nopeAt = 0; clearTimeout(nopeTimer); }
function onIncoming({id, at, lands}) {
  if (!AT_TABLE || roundOver || !at) return;
  nopeAt = at;
  nopeButton.textContent = `🙅 Not today${touchMode ? '' : ' (N)'}`;
  nopeButton.hidden = false;
  clearTimeout(nopeTimer);
  nopeTimer = setTimeout(hideNope, Math.max(300, (lands || Date.now() + 1000) - Date.now() + 200));
}
function sayNope() {
  if (!nopeAt) return;
  if (carried) { notify('Hands full! Drop the ornament to block it.'); return; }
  arena.nope.add(nopeAt);
  hideNope();
}
nopeButton.addEventListener('pointerdown', event => { event.stopPropagation(); event.preventDefault(); sayNope(); });
addEventListener('keydown', event => { if (event.code === 'KeyN' && AT_TABLE) sayNope(); });
// Assembly Line catches: hands empty, a teammate's throw within arm's reach
// that hasn't touched the floor yet.
function catchPasses() {
  for (const b of balls) if (b.thrownAt && !b.grounded && b.y <= b.r + .04) b.grounded = true;
  if (carried || boxedNow(me()) || tricks.noGrabUntil > elapsed) return;
  for (const b of balls) {
    if (b.sorted || b.owner != null || b.grounded || !b.thrownAt || b.by == null || b.by === me() || elapsed - b.thrownAt > 3) continue;
    if (Math.hypot(b.x - player.x, b.z - player.z) > .95 || b.y < .5 || b.y > 2.5) continue;
    carried = b;
    carriedYaw = player.yaw;
    XG.act({k: 'g', b: b.id, c: 1});
    notify(`Caught ${SYMBOLS[b.colorIndex]} ${names[b.colorIndex]} from ${seatName(b.by)}`);
    return;
  }
}
// A pipe shut for one seat only: their throws into it bounce.
function shutFor(seat, pipeIndex) { return (tricks.shut[seat + ':' + pipeIndex] || 0) > elapsed; }
function addGlitter(spots) {
  if (tricks.glitter >= MAX_GLITTER || !Array.isArray(spots)) return;
  tricks.glitter++;
  for (const [x, z, c] of spots.slice(0, 3)) {
    const colorIndex = clamp(c | 0, 0, 5), r = .3;
    const ball = {id: balls.length, owner: null, by: null, x: clamp(x / 100, -HALF + r, HALF - r), y: 3, z: clamp(z / 100, -HALF + r, HALF - r), r, baseR: r,
      inv: (.32 / r) ** 3, fake: true, vx: 0, vy: 0, vz: 0, twist: 0, evadeAt: 0, rollUntil: 0, behavior: 'normal',
      q: [0, 0, 0, 1], sorted: false, colorIndex, color: colors[colorIndex], finish: 3 + 10 * colorIndex};
    ball.r = ball.baseR * sizeFactor;
    balls.push(ball);
  }
}
const frost = document.createElement('div');
frost.className = 'frost';
frost.hidden = true;
// Under the HUD, so the readouts stay readable through the frost.
document.querySelector('.hud').before(frost);
function trickFrame() {
  frost.hidden = !(tricks.globeUntil > elapsed);
  const swapping = tricks.mislabelUntil > elapsed;
  for (const pipe of pipes) {
    const shown = swapping && pipe.index === tricks.swap[0] ? pipes[tricks.swap[1]] : swapping && pipe.index === tricks.swap[1] ? pipes[tricks.swap[0]] : pipe;
    const key = shown.index + (swapping ? 's' : '') + (shutFor(me(), pipe.index) ? 'o' : '');
    if (pipe.label.dataset.shows === key) continue;
    pipe.label.dataset.shows = key;
    pipe.label.style.setProperty('--pipe', '#' + hexColors[shown.index]);
    pipe.label.firstChild.textContent = SYMBOLS[shown.index];
    pipe.label.childNodes[1].textContent = shown.name + (shown !== pipe ? ' · relabelled' : '') + (shutFor(me(), pipe.index) ? ' · 🚫 shut for you' : '');
  }
}
function drawElves(scene) {
  if (!AT_TABLE) return;
  for (const e of arena.elves.values()) {
    if (!e.ready) continue;
    elf(scene, e.x, e.z, e.yaw, {stride: e.stride, badge: e.seat, spin: elapsed * 1.6, body: BODY[e.seat % 4], mask: boxedNow(e.seat), arms: e.h >= 0});
  }
}

// Assembly Line: when none of your pipes is on screen, an arrow at the edge
// points the shorter way round to the nearest one.
const pipeArrow = document.createElement('div');
pipeArrow.className = 'pipe-arrow';
pipeArrow.dataset.ui = 'your-pipe-arrow';
pipeArrow.hidden = true;
document.body.append(pipeArrow);
function pointToMyPipes(cy, sy) {
  const mine = pipes.filter(pipe => owns(me(), pipe.index));
  let text = '';
  if (locked && !roundOver && mine.length && mine.every(pipe => pipe.label.hidden)) {
    const near = mine.reduce((a, b) => Math.hypot(a.x - player.x, a.z - player.z) <= Math.hypot(b.x - player.x, b.z - player.z) ? a : b);
    const dx = near.x - player.x, dz = near.z - player.z;
    const right = dx * cy + dz * sy > 0;
    text = right ? `your pipe ${SYMBOLS[near.index]} ▶` : `◀ ${SYMBOLS[near.index]} your pipe`;
    pipeArrow.classList.toggle('right', right);
  }
  if (pipeArrow.textContent !== text) pipeArrow.textContent = text;
  pipeArrow.hidden = !text;
}

// QA hooks for the browser tests.
window.__osa = { player, balls, pipes, get carried() { return carried; }, set carried(b) { carried = b; carriedYaw = player.yaw; },
  grab: grabOrnament, throw: throwOrnament, step: simulationStep, get sorted() { return sorted; }, get wrong() { return wrongPipes; },
  setFloor: f => { floor = f; }, setPower: p => { power = p; },
  startHazard: k => { if (hazard) endHazard(); startHazard(k); }, endHazard: () => hazard && endHazard(), get hazard() { return hazard; },
  dropPresent, get presents() { return presents; }, get jacob() { return jacob; }, set elapsed(t) { elapsed = t; }, get elapsed() { return elapsed; },
  update: updateRound, get points() { return points; }, get fakesBinned() { return fakesBinned; }, get fakeClogs() { return fakeClogs; },
  get doubleLeft() { return doubleLeft; }, shut: pipeShut, give: openPresent, pipeOwners, get passes() { return passes; }, get receipt() { return receipt; }, nope: sayNope, incoming: d => onIncoming(d), BIN, get ownSorts() { return ownSorts; }, get yoinks() { return yoinks; }, trick: d => onTrick(d), runner: () => AT_TABLE ? runnerSeat() : null,
  elves: () => AT_TABLE ? [...arena.elves.values()].map(e => ({seat: e.seat, ready: e.ready, x: +e.x.toFixed(1), z: +e.z.toFixed(1)})) : [], arena: () => arena, pick: i => { difficulty.selectedIndex = i; resetPit(); }, start: () => changeControl(true) };
