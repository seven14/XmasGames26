// Cookie Cutter Court. Ported from the uploaded demo; rules from its
// integration prompt. See index.html for what changed for XG26.

import { CENTER, dist, rotate, outline, CookiePad, finishLoop, loadCookie, saveCookie } from '../../src/art/cookie.js';
import { XAudio } from '../../src/core/audio.js';
import { profileFor } from '../../src/core/decay.js';

const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
const ctxInfo = XG?.context || { decay: 0, settings: {} };
const look = profileFor(ctxInfo.decay || 0);
const audio = new XAudio({ decay: look.decay, muted: !!ctxInfo.settings?.muted, musicVolume: 0 });

const get = id => document.getElementById(id);
const board = get('board');
const ctx = board.getContext('2d');
const TAU = Math.PI * 2;

const order = [
  { name: 'Reindeer', angle: 30, points: [[135,65],[158,65],[176,77],[195,62],[190,94],[173,108],[180,133],[203,154],[197,179],[170,189],[143,181],[125,166],[120,143],[129,110],[107,99],[88,77],[111,80],[96,53],[108,45],[126,68],[125,42],[139,42]] },
  { name: 'Tree', angle: -40, points: [[150,44],[193,106],[174,106],[211,155],[184,155],[222,202],[166,202],[166,229],[134,229],[134,202],[78,202],[116,155],[89,155],[126,106],[107,106]] },
  { name: 'Gingerbread', angle: 50, points: [[150,48],[171,55],[182,75],[176,98],[220,112],[232,130],[222,145],[207,147],[179,137],[182,166],[202,207],[196,229],[177,235],[163,224],[150,193],[137,224],[123,235],[104,229],[98,207],[118,166],[121,137],[93,147],[78,145],[68,130],[80,112],[124,98],[118,75],[129,55]] },
  { name: 'Your Cookie', angle: -60, points: [], samples: [] }
];
order.forEach(c => c.samples = outline(c.points));

const LEVELS = {
  // Points are ★ list points. Harder settings pay more per cookie and per second,
  // so the hardest tops out near 1000 and the easiest near 480 (no farming easy runs).
  gentle: { label: 'Dough Not Panic', seconds: 120, tolerance: 21, pass: 62, stretch: 16, multiplier: 0.9, perSecond: 1 },
  normal: { label: 'In Crumbtempt', seconds: 95, tolerance: 16, pass: 72, stretch: 25, multiplier: 1.4, perSecond: 1.5 },
  hard: { label: 'No Crumbs for Appeals', seconds: 70, tolerance: 13, pass: 80, stretch: 34, multiplier: 2.1, perSecond: 2.3 }
};
const NAUGHTY = { perReject: 50, perUnboxed: 100, cap: 500 };
// Most nice points a timed run could earn: four perfect cookies plus the full time bonus.
const bestPossible = level => Math.round(400 * level.multiplier + level.perSecond * level.seconds);

let difficulty = 'normal';
let rules = LEVELS.normal;
let custom = [];
const pad = new CookiePad();
let strokeOrigin = null;
let points = 0, cookiePoints = 0, finishBonus = 0;
let stage = 'idle', completed = 0, rotation = 0, deadline = 0, practice = false;
let trace = [], pointer = null, previous = null, remaining = 95, rejects = 0, accepted = false, stress = 0, strokeTravel = 0;
let paused = false, pausedAt = 0, startAfterDesign = false, verdictAge = 0, lastScore = 0;
let view = { scale: 1, x: 0, y: 0 };
// Touch help (fingers hide the line): the cutter tip floats above the
// fingertip, held at the offset the finger had from the START pin when the
// stroke began, and touch gets a wider match tolerance than a mouse.
// Lifting the finger still restarts the cut; that part is the challenge.
const TOUCH = { reach: 64, lift: 38, tolerance: 1.35 };
let tipOffset = [0, 0], touchStroke = false;

// ---------- table play (XG26.context.table, see src/core/table.js) ----------
// Every seated player's own cookie joins the stock cutters, in one seeded
// order that is the same on every phone. Sibling Rivalry (Bake-Off): cut the
// whole order, scored per cookie so a longer order pays the same as four.
// Family Effort (Bake Sale Rush): box as many as you can before the kitchen
// closes; the queue goes round again.
const table = ctxInfo.table || null;
const rush = table?.mode === 'effort';
const RUSH = { perCookie: 0.75 };   // Bake Sale Rush: each boxed cookie pays 75% of a solo cookie, no time bonus
let perCookieScale = 1;
// White Elephant Rules and the Secret Grinch (bridge.js sends 'trick'):
// Flour Cloud covers the board, Judge's Cousin adds 5% to the next
// inspection, Butter Fingers wobbles the cutter. A cookie boxed at 85% or
// better earns a trick.
const trick = { flourUntil: 0, butterUntil: 0, cousin: false };
let lastMatch = 0;
const passNeeded = () => rules.pass + (trick.cousin ? 5 : 0);
function onTrick({ id }) {
  const now = performance.now();
  if (id === 'flour') trick.flourUntil = now + 4000;
  if (id === 'butter') trick.butterUntil = now + 4000;
  if (id === 'cousin') { trick.cousin = true; if (stage === 'judge') alignment(); }
  draw();
}
function flour() {
  const left = (trick.flourUntil - performance.now()) / 4000;
  if (left <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, left * 3) * 0.9;
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996, r = 20 + (i * 37) % 120, drift = (1 - left) * 18;
    ctx.fillStyle = i % 2 ? '#fffaf0' : '#f3ead8';
    ctx.beginPath(); ctx.arc(150 + r * Math.cos(a) + drift, 150 + r * Math.sin(a) - drift * .5, 26 + (i * 13) % 22, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
const STAR = Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 48 : 105, a = -Math.PI / 2 + i * Math.PI / 5; return [Math.round(150 + r * Math.cos(a)), Math.round(150 + r * Math.sin(a))]; });
function tableRng(seed) {
  let x = seed >>> 0;
  return () => { x = (x + 0x6D2B79F5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function setUpTable() {
  const random = tableRng(table.seed);
  const stock = order.slice(0, 3).map(c => ({ name: c.name, angle: c.angle, points: c.points }));
  const theirs = (table.players || []).map(p => {
    const pts = table.cookies?.[p.seat];
    const name = (p.seat === table.seat ? 'Your' : p.name + '’s') + ' Cookie';
    return pts?.length >= 8 ? { name, points: pts.map(q => rotate(q, 90)), maker: p.seat } : { name: name + ' (stand-in star)', points: STAR, maker: p.seat };
  });
  const all = stock.concat(theirs);
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  all.forEach(c => { c.angle = c.angle ?? (Math.round(random() * 16) - 8) * 10; c.samples = outline(c.points); });
  order.splice(0, order.length, ...all);
  perCookieScale = rush ? RUSH.perCookie : 4 / order.length;
}
if (table) setUpTable();

const current = () => order[rush ? completed % order.length : Math.min(completed, order.length - 1)];
const nearest = (p, samples) => Math.sqrt(samples.reduce((best, q) => Math.min(best, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2), Infinity));

function useCookie(shape) {
  custom = shape;
  if (table) return;   // at a table the order comes from the table (setUpTable)
  const finale = order.at(-1);
  finale.points = custom.map(p => rotate(p, 90));
  finale.samples = outline(finale.points);
}
const saved = loadCookie();
if (saved) useCookie(saved);

function quality() {
  if (trace.length < 3) return 0;
  const relative = rotation - current().angle;
  const turned = trace.map(p => rotate(p, relative));
  const guide = current().samples;
  const tolerance = rules.tolerance * (touchStroke ? TOUCH.tolerance : 1);
  const coverage = guide.filter(p => nearest(p, turned) <= tolerance).length / guide.length;
  const precision = turned.filter(p => nearest(p, guide) <= tolerance).length / turned.length;
  return Math.round(100 * coverage * precision);
}

// ---------- drawing ----------
function path(pts, close) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  if (close) ctx.closePath();
}

// Start pin: a bullseye with a flag, so it reads without colour.
function startPin([x, y]) {
  ctx.save();
  ctx.lineWidth = 2.5;
  ctx.fillStyle = '#fff6df'; ctx.strokeStyle = '#2b2320';
  ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#2b2320'; ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x, y - 9); ctx.lineTo(x, y - 26); ctx.stroke();
  ctx.fillStyle = '#1f4e8c'; ctx.beginPath(); ctx.moveTo(x, y - 26); ctx.lineTo(x + 16, y - 21); ctx.lineTo(x, y - 16); ctx.closePath(); ctx.fill();
  ctx.font = 'bold 9px ui-monospace, monospace'; ctx.fillStyle = '#2b2320'; ctx.textAlign = 'left';
  ctx.fillText('START', x + 12, y + 4);
  ctx.restore();
}

// Where to put a finger so the floating tip lands on the START pin.
const coarse = () => matchMedia('(pointer: coarse)').matches;
const spotFor = ([x, y]) => [x, y > 300 - TOUCH.lift - 24 ? y - TOUCH.lift : y + TOUCH.lift];
function fingerSpot(pin) {
  const [x, y] = spotFor(pin);
  ctx.save();
  ctx.setLineDash([3, 4]); ctx.lineWidth = 2; ctx.strokeStyle = '#2b2320';
  ctx.beginPath(); ctx.moveTo(pin[0], pin[1] + (y > pin[1] ? 10 : -10)); ctx.lineTo(x, y + (y > pin[1] ? -15 : 15)); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 15, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  ctx.font = 'bold 8px ui-monospace, monospace'; ctx.fillStyle = '#2b2320'; ctx.textAlign = 'center';
  ctx.fillText('FINGER', x, y + 3);
  ctx.restore();
}
// The floating cutter tip and a thin tether back to the finger.
function cutterTip([x, y]) {
  const [fx, fy] = [x - tipOffset[0], y - tipOffset[1]];
  ctx.save();
  if (Math.hypot(tipOffset[0], tipOffset[1]) > 8) {
    ctx.setLineDash([2, 4]); ctx.lineWidth = 1.5; ctx.strokeStyle = '#2b232099';
    ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
  }
  ctx.lineWidth = 2; ctx.strokeStyle = '#1f4e8c';
  ctx.beginPath(); ctx.arc(x, y, 7, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 11, y); ctx.lineTo(x - 4, y); ctx.moveTo(x + 4, y); ctx.lineTo(x + 11, y);
  ctx.moveTo(x, y - 11); ctx.lineTo(x, y - 4); ctx.moveTo(x, y + 4); ctx.lineTo(x, y + 11); ctx.stroke();
  ctx.restore();
}

// Verdict stamp: shape and words carry the meaning, colour only backs it up.
function stamp(ok) {
  const t = Math.min(1, verdictAge / 0.18);
  const scale = reducedMotion() ? 1 : 1.6 - 0.6 * t;
  ctx.save();
  ctx.translate(150, 236); ctx.rotate(-0.16); ctx.scale(scale, scale);
  ctx.globalAlpha = 0.92;
  ctx.lineWidth = 3;
  ctx.strokeStyle = ctx.fillStyle = ok ? '#1f4e8c' : '#2b2320';
  ctx.strokeRect(-70, -18, 140, 36);
  ctx.lineWidth = 1.2; ctx.strokeRect(-65, -13, 130, 26);
  ctx.font = 'bold 17px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(ok ? '✓ APPROVED' : '✗ REJECTED', 0, 1);
  ctx.restore();
}

function draw() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, board.width, board.height);
  ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
  const dough = ctx.createRadialGradient(125, 100, 15, 150, 155, 150);
  dough.addColorStop(0, '#ffe6b3'); dough.addColorStop(1, '#e3af71');
  ctx.fillStyle = look.flatFill ? '#efc58c' : dough;
  ctx.beginPath(); ctx.ellipse(150, 150, 139, 135, -.3, 0, TAU); ctx.fill();
  const specks = look.detail < 0.5 ? 50 : 160;
  for (let i = 0; i < specks; i++) {
    const radius = 129 * Math.sqrt(((i * 71) % 163) / 163);
    ctx.fillStyle = i % 3 ? '#fff3da99' : '#ad6b3839';
    ctx.beginPath(); ctx.arc(150 + radius * Math.cos(i * 2.4), 150 + radius * Math.sin(i * 2.4), i % 4 * .35 + .5, 0, TAU); ctx.fill();
  }
  const judging = stage === 'judge' || stage === 'verdict';
  const designing = stage === 'design' || stage === 'idle' || stage === 'ready';
  const shape = designing ? (pad.points.length ? pad.points : custom) : current().points;
  const guide = judging ? shape.map(p => rotate(p, current().angle)) : shape;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (guide.length) {
    path(guide, stage !== 'design' || pointer === null);
    ctx.fillStyle = '#fff6df55'; ctx.fill();
    ctx.setLineDash(stage === 'design' ? [] : [4, 5]); ctx.lineWidth = stage === 'design' ? 4 : 2;
    ctx.strokeStyle = '#795034'; ctx.stroke(); ctx.setLineDash([]);
  }
  if (trace.length && (stage === 'trace' || judging)) {
    const ink = judging ? trace.map(p => rotate(p, rotation)) : trace;
    path(ink, judging);
    if (judging) { ctx.fillStyle = '#96532455'; ctx.fill(); }
    const stretching = stress > .42 && !judging;
    // Stretching: a thick jagged dash, not just a colour.
    ctx.setLineDash(stretching ? [3, 4] : []);
    ctx.strokeStyle = stretching ? '#5a1f14' : '#884021';
    ctx.lineWidth = stretching ? 6 : 4; ctx.stroke(); ctx.setLineDash([]);
    if (judging) {
      path(guide, true); ctx.setLineDash([4, 5]); ctx.lineWidth = 2; ctx.strokeStyle = '#663c29'; ctx.stroke(); ctx.setLineDash([]);
    }
  }
  if (stage === 'trace' && !trace.length) { startPin(shape[0]); if (coarse()) fingerSpot(shape[0]); }
  if (stage === 'trace' && pointer !== null && touchStroke && previous) cutterTip(previous.point);
  flour();
  if (stage === 'verdict') stamp(accepted);
  if (stage === 'end' && !framed) {
    ctx.fillStyle = '#183c34ed'; ctx.fillRect(16, 112, 268, 76);
    ctx.textAlign = 'center'; ctx.font = 'bold 24px Georgia'; ctx.fillStyle = '#fff1d7';
    ctx.fillText(completed === order.length ? 'Order filled!' : 'Kitchen closed!', 150, 146);
    ctx.font = '15px system-ui'; ctx.fillText(points + ' points · ' + completed + ' / ' + order.length + ' cookies', 150, 170);
  }
}

function resize() {
  const { width, height } = board.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  board.width = Math.round(width * dpr); board.height = Math.round(height * dpr);
  const side = Math.min(board.width, board.height);
  view = { scale: side / 300, x: (board.width - side) / 2, y: (board.height - side) / 2 };
  draw();
}
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || 'reduceMotion' in document.documentElement.dataset;

// ---------- stages ----------
function button(label, action, primary = false, name = null) {
  const b = document.createElement('button');
  b.type = 'button'; b.textContent = label;
  if (name) b.dataset.action = name;
  if (primary) b.className = 'primary';
  b.onclick = () => { audio.unlock(); action(); };
  get('actions').append(b);
}

function setStage(next, message) {
  stage = next; pointer = null; verdictAge = 0;
  const note = get('hint');
  const settingUp = stage === 'design' || stage === 'ready' || stage === 'idle';
  get('label').textContent = settingUp ? 'Cutter design' : ['judge', 'verdict'].includes(stage) ? 'Inspector’s bench' : 'Order ticket';
  get('cookie').textContent = settingUp ? 'Your Cookie' : current().name;
  get('settings').hidden = framed || stage !== 'ready';
  get('points').textContent = points + ' pts';
  get('count').textContent = rush ? completed + ' boxed' : completed + ' / ' + order.length;
  get('actions').replaceChildren();
  get('feedback').textContent = message || '';
  if (next === 'idle') {
    note.textContent = custom.length ? 'Your cookie is ready. Open Start when you are.' : 'You will draw your own cookie first.';
  } else if (next === 'design') {
    note.textContent = 'Draw one big, closed outline in the dough. Lift your finger where you started.';
    button('Clear', () => { pad.clear(); setStage('design'); }, false, 'clear-design');
    if (pad.points.length) button('Use this cutter', saveCutter, true, 'save-design');
    if (custom.length) button('Back', () => { pad.clear(); startAfterDesign ? start(practice) : setStage(framed ? 'idle' : 'ready'); }, false, 'back');
  } else if (next === 'ready') {
    describeLevel();
    button('Start order', () => start(false), true, 'start');
    button('Practice', () => start(true), false, 'practice');
    button('Redraw', () => { pad.clear(); setStage('design'); }, false, 'redraw');
  } else if (next === 'trace') {
    note.textContent = table ? 'Up next: ' + current().name + '. Start at the START pin and trace it in one stroke.'
      : completed === order.length - 1
      ? 'Surprise! Cut out the cookie you drew. Start at the START pin.'
      : coarse() ? 'Put your finger on the FINGER ring. The cutter tip floats above it. Trace the whole outline in one stroke.' : 'Start at the START pin. Follow the whole dashed outline in one stroke.';
  } else if (next === 'judge') {
    note.textContent = 'Rotate your cookie until it fits the inspector’s dashed outline.';
    button('↶ 10°', () => turn(-10), false, 'rotate-left');
    button('↷ 10°', () => turn(10), false, 'rotate-right');
    button('Submit', inspect, true, 'submit');
    alignment();
  } else if (next === 'verdict') {
    note.textContent = accepted ? '✓ Approved. Box it before the clock runs out.' : '✗ Rejected. Redraw the cookie or adjust its angle and resubmit.';
    if (accepted) button('Box cookie · +' + cookiePoints + ' pts', box, true, 'box-cookie');
    else { button('Retry cut', () => resetCut(), true, 'retry-cut'); button('Rotate again', () => setStage('judge'), false, 'rotate-again'); }
  } else if (next === 'end') {
    note.textContent = rush ? 'The kitchen is closed. ' + completed + ' boxed.' : completed === order.length ? 'All ' + order.length + ' passed inspection.' : 'Time’s up. Your order needed ' + order.length + ' approved cookies.';
    get('feedback').textContent = (finishBonus ? '+' + finishBonus + ' time bonus · ' : '') + rejects + ' rejected ' + (rejects === 1 ? 'submission' : 'submissions');
    if (!framed) { button('Play again', () => start(practice), true, 'play-again'); button('Menu', () => setStage('ready'), false, 'menu'); }
  }
  draw(); clock();
}

function describeLevel() {
  const choice = LEVELS[get('level').value];
  get('hint').textContent = choice.seconds + ' seconds · ' + choice.pass + '% match to pass · ' + choice.multiplier + '× cookie points. Practice is untimed and awards 1× points.';
}
get('level').addEventListener('change', () => { describeLevel(); clock(); });

function resetCut(message) {
  trace = []; stress = 0; rotation = 0; accepted = false;
  setStage('trace', message);
}

function start(untimed) {
  if (!custom.length && !table) { startAfterDesign = true; practice = untimed; pad.clear(); setStage('design'); return; }
  startAfterDesign = false;
  practice = untimed; completed = 0; rejects = 0; points = 0; finishBonus = 0; lastScore = -1;
  if (!framed) difficulty = get('level').value;
  rules = { ...LEVELS[difficulty] };
  if (practice) rules.multiplier = 1;
  deadline = performance.now() + rules.seconds * 1000;
  paused = false;
  XG?.newRun();
  emitScore();
  resetCut();
}

function alignment() {
  get('feedback').textContent = 'Match ' + quality() + '% · Inspector requires ' + passNeeded() + '%' + (trick.cousin ? ' (the judge’s cousin is watching)' : '');
}
function turn(delta) { rotation = (rotation + delta) % 360; alignment(); draw(); }

function inspect() {
  const score = quality();
  if (expired()) return;
  accepted = score >= passNeeded();
  trick.cousin = false;
  lastMatch = score;
  cookiePoints = accepted ? Math.round(score * rules.multiplier * perCookieScale) : 0;
  if (!accepted) rejects++;
  audio.cue(accepted ? 'success' : 'buzzer');
  setStage('verdict', score + '% match · ' + (accepted ? '✓ The court approves.' : '✗ This cookie is making a statement.'));
  emitScore();
}

function expired() {
  if (practice || paused || stage === 'end' || performance.now() < deadline) return false;
  clock();
  return true;
}

function box() {
  if (stage !== 'verdict' || !accepted || expired()) return;
  points += cookiePoints;
  completed++;
  if (table && lastMatch >= 85) XG?.earn?.();
  audio.cue('click');
  if (!rush && completed === order.length) {
    finishBonus = practice ? 0 : Math.round(rules.perSecond * Math.floor((deadline - performance.now()) / 1000));
    points += finishBonus;
    finish();
  } else { emitScore(); resetCut(); }
}

function naughty() {
  const unboxed = completed < order.length && !practice && !rush ? order.length - completed : 0;
  return Math.min(NAUGHTY.cap, rejects * NAUGHTY.perReject + unboxed * NAUGHTY.perUnboxed);
}
function emitScore() {
  if (points === lastScore && stage !== 'verdict') return;
  lastScore = points;
  XG?.emit('score', { nice: points, naughty: Math.min(NAUGHTY.cap, rejects * NAUGHTY.perReject) });
}

function finish() {
  setStage('end');
  if (rush) return finishRush();
  const filled = completed === order.length;
  const outcome = practice ? 'practice' : filled ? 'completed' : 'timeout';
  const level = LEVELS[difficulty];
  XG?.emit('score', { nice: points, naughty: naughty() });
  XG?.end({
    nice: points,
    naughty: naughty(),
    practice,
    title: practice ? 'Practice over' : filled ? 'Order filled!' : 'Kitchen closed!',
    summary: filled
      ? (rejects ? `All ${order.length} cookies boxed, after ${rejects} rejected ${rejects === 1 ? 'submission' : 'submissions'}.` : `All ${order.length} cookies boxed. The court has no notes.`)
      : `Time ran out with ${completed} of ${order.length} cookies boxed. The rest went out as crumbs.`,
    lines: [
      ['Difficulty', practice ? `${level.label} (practice)` : level.label],
      ['Cookies boxed', `${completed} of ${order.length}`],
      ['Cookie points', String(points - finishBonus)],
      ['Time bonus', practice ? 'None in practice' : `+${finishBonus}`],
      ['Rejected submissions', String(rejects)]
    ],
    details: {
      outcome, difficulty, mode: practice ? 'practice' : 'timed', total: points, timeBonus: finishBonus,
      cookiesBoxed: completed, rejected: rejects, failed: outcome === 'timeout', bestPossible: bestPossible(level)
    }
  });
}

// Bake Sale Rush ends when the kitchen closes; whatever is boxed counts.
function finishRush() {
  const level = LEVELS[difficulty];
  const nice = Math.min(1000, points);
  XG?.emit('score', { nice, naughty: naughty() });
  XG?.end({
    nice, naughty: naughty(),
    title: completed ? 'Kitchen closed!' : 'Nothing boxed',
    summary: `You boxed ${completed} ${completed === 1 ? 'cookie' : 'cookies'} for the bake sale before the kitchen closed.`,
    lines: [['Difficulty', level.label], ['Cookies boxed', String(completed)], ['Cookie points', String(nice)], ['Rejected submissions', String(rejects)]],
    details: { outcome: 'rush', difficulty, mode: 'table-effort', total: nice, cookiesBoxed: completed, rejected: rejects, failed: completed === 0, bestPossible: bestPossible(level) }
  });
}

function formatTime(seconds) { return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'); }

function clock() {
  const el = get('clock');
  if (stage === 'ready' || stage === 'design' || stage === 'idle') {
    el.textContent = stage === 'design' ? '—' : formatTime(LEVELS[framed ? difficulty : get('level').value].seconds);
    el.classList.remove('urgent'); return;
  }
  if (paused) return;
  if (stage !== 'end') remaining = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
  const urgent = !practice && remaining <= 10 && stage !== 'end';
  el.textContent = practice ? 'Untimed' : (urgent ? '⏰ ' : '') + formatTime(remaining);
  el.classList.toggle('urgent', urgent);
  el.setAttribute('aria-label', practice ? 'Untimed' : urgent ? `${remaining} seconds left` : `Time ${formatTime(remaining)}`);
  if (!practice && remaining === 0 && stage !== 'end') { audio.cue('buzzer'); finish(); }
}

// ---------- input ----------
function rawPosition(e) {
  const rect = board.getBoundingClientRect();
  return [((e.clientX - rect.left) * board.width / rect.width - view.x) / view.scale,
    ((e.clientY - rect.top) * board.height / rect.height - view.y) / view.scale];
}
function position(e) {
  const [x, y] = rawPosition(e);
  if (stage !== 'trace') return [x, y];
  // Butter Fingers: the cutter wobbles.
  const t = performance.now(), w = t < trick.butterUntil ? 7 : 0;
  return [x + tipOffset[0] + w * Math.sin(t / 70), y + tipOffset[1] + w * Math.cos(t / 90)];
}

board.addEventListener('pointerdown', e => {
  if (paused || !['trace', 'design'].includes(stage) || pointer !== null || e.button !== 0) return;
  audio.unlock();
  if (stage === 'design') {
    pointer = e.pointerId; board.setPointerCapture(pointer);
    pad.begin(position(e));
    get('feedback').textContent = ''; draw();
    return;
  }
  if (expired()) return;
  const pin = current().points[0];
  const finger = rawPosition(e);
  touchStroke = e.pointerType === 'touch';
  if (touchStroke ? dist(finger, pin) > TOUCH.reach : dist(finger, pin) > 22) {
    tipOffset = [0, 0];
    get('feedback').textContent = touchStroke ? 'Touch near the START pin. The cutter tip floats above your finger.' : 'Begin at the START pin.';
    return;
  }
  // Touch: the tip snaps to the pin and keeps that offset from the finger.
  tipOffset = touchStroke ? [pin[0] - finger[0], pin[1] - finger[1]] : [0, 0];
  const point = position(e);
  pointer = e.pointerId; board.setPointerCapture(pointer);
  previous = { point, time: e.timeStamp }; strokeOrigin = point; trace = [point]; stress = 0; strokeTravel = 0;
  get('feedback').textContent = ''; draw();
});

function sample(e) {
  const point = position(e);
  const [x, y] = point;
  const gap = dist(point, previous.point);
  if (gap < 1) return;
  const speed = gap / Math.max(4, e.timeStamp - previous.time);
  stress = .65 * stress + .35 * Math.min(1, Math.max(0, (speed - .30) / .65));
  const offset = stress * rules.stretch;
  const warped = [x + (x - CENTER) / 105 * offset + offset * .40, y + (y - CENTER) / 110 * offset - offset * .16];
  const last = trace.at(-1);
  const steps = Math.min(100, Math.ceil(dist(last, warped) / 4));
  for (let i = 1; i <= steps; i++) trace.push([last[0] + (warped[0] - last[0]) * i / steps, last[1] + (warped[1] - last[1]) * i / steps]);
  strokeTravel += gap;
  previous = { point, time: e.timeStamp };
}

function saveCutter() {
  const res = finishLoop(pad.points);
  if (!res.ok) { get('feedback').textContent = res.reason; return; }
  useCookie(res.points);
  saveCookie(res.points);
  pad.clear();
  if (startAfterDesign) start(practice);
  else setStage(framed ? 'idle' : 'ready');
}

board.addEventListener('pointermove', e => {
  if (e.pointerId !== pointer) return;
  const events = e.getCoalescedEvents?.();
  const list = events?.length ? events : [e];
  if (stage === 'design') { for (const ev of list) pad.add(position(ev)); draw(); return; }
  for (const ev of list) sample(ev);
  get('feedback').textContent = stress > .42 ? '⚠ Dough is stretching. Ease up!' : '';
  draw();
});

board.addEventListener('pointerup', e => {
  if (e.pointerId !== pointer) return;
  if (stage === 'design') { pad.add(position(e)); setStage('design'); return; }
  if (expired()) return;
  sample(e);
  if (strokeTravel < 100 || dist(position(e), strokeOrigin) > 30 || dist(position(e), current().points[0]) > 30) {
    resetCut('Close the outline back at the START pin.'); return;
  }
  setStage('judge');
});

function interrupt(e) {
  if (e.pointerId !== pointer) return;
  if (stage === 'design') { pad.clear(); setStage('design', 'Drawing interrupted. Start a new outline.'); }
  else if (stage === 'trace') resetCut('Tracing interrupted. Start again at the START pin.');
}
board.addEventListener('pointercancel', interrupt);
board.addEventListener('lostpointercapture', interrupt);

// ---------- pause ----------
function pause() {
  if (paused) return;
  paused = true; pausedAt = performance.now();
  if (pointer !== null) { try { board.releasePointerCapture(pointer); } catch (_) {} }
}
function resume() {
  if (!paused) return;
  deadline += performance.now() - pausedAt;   // the Menu never costs time
  paused = false;
  clock();
}

// ---------- shared frame ----------
if (framed) {
  XG.frame({
    title: 'Cookie Cutter Court',
    pitch: 'The North Pole Bake-Off is in session. Cut four cookies, line them up for the inspector, and box them before the kitchen closes.',
    difficulties: Object.entries(LEVELS).map(([id, l]) => ({ id, label: `${l.label} · ${l.seconds} s · ${l.pass}%` })),
    difficulty: 'normal',
    options: [
      { id: 'practice', label: 'Practice: untimed, 1× points, not saved', checked: false },
      ...(custom.length ? [{ id: 'redraw', label: 'Draw a new cookie first', checked: false }] : [])
    ],
    howTo: {
      steps: [
        'The order is Reindeer, Tree, Gingerbread, then your own cookie.',
        'Start at the START pin and trace the whole dashed outline in one stroke. Close it back at the pin.',
        'Go too fast and the dough stretches. The line turns thick and jagged and you will see a warning. Ease up.',
        'At the inspector’s bench, rotate your cookie 10° at a time until it matches the dashed outline, then Submit.',
        'Approved cookies still need boxing before the timer runs out. Rejected ones can be recut or rotated again.',
        'Points: each boxed cookie scores its match %, times the difficulty (0.9×, 1.4× or 2.1×), plus 1, 1.5 or 2.3 per second left when all four are boxed. Best possible: about 480, 700 or 1000. Naughty: 50 per rejected cookie, 100 per cookie still unboxed when time runs out.'
      ],
      phone: 'Put your finger on the FINGER ring below the START pin. The cutter tip floats above your finger so you can see the line. Lift only when the outline is closed: lifting early restarts the cut.',
      desktop: 'Trace with the mouse held down. Esc opens the Menu, which pauses the timer.',
      example(c, w, h) {
        const s = h / 300;
        c.save(); c.scale(s, s); c.translate((w / s - 300) / 2, 0);
        c.fillStyle = '#efc58c'; c.beginPath(); c.ellipse(150, 150, 139, 135, -.3, 0, TAU); c.fill();
        const tree = order[1].points;
        c.beginPath(); tree.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
        c.setLineDash([4, 5]); c.lineWidth = 2; c.strokeStyle = '#795034'; c.stroke(); c.setLineDash([]);
        c.beginPath(); tree.slice(0, 6).forEach(([x, y], i) => i ? c.lineTo(x + 2, y + 1) : c.moveTo(x + 2, y + 1));
        c.lineWidth = 4; c.strokeStyle = '#884021'; c.stroke();
        const [x, y] = tree[0];
        c.lineWidth = 2.5; c.fillStyle = '#fff6df'; c.strokeStyle = '#2b2320';
        c.beginPath(); c.arc(x, y, 9, 0, TAU); c.fill(); c.stroke();
        c.beginPath(); c.arc(x, y, 5, 0, TAU); c.stroke();
        c.font = 'bold 11px ui-monospace, monospace'; c.fillStyle = '#2b2320'; c.fillText('START', x + 13, y + 4);
        c.restore();
      }
    },
    tableNote: t => t.mode === 'effort'
      ? 'Bake Sale Rush: every player’s cookie is in the queue. Box as many as you can before the kitchen closes; the team shares the total.'
      : 'Bake-Off: ' + order.length + ' cookies, including every player’s own, in the same order on every phone.',
    onPrime: () => audio.unlock(),
    onStart: ({ difficulty: d, options }) => {
      audio.unlock();
      difficulty = LEVELS[d] ? d : 'normal';
      if (options.redraw) { custom = []; }
      start(!!options.practice);
    },
    onPause: pause,
    onResume: resume,
    onRestart: () => { setStage('idle'); }
  });
  XG.on('mute', m => audio.setMuted(m));
  XG.on('trick', onTrick);
  setStage('idle');
} else {
  setStage(custom.length ? 'ready' : 'design');
}

new ResizeObserver(resize).observe(board);
setInterval(clock, 100);
let lastFrame = performance.now();
(function tick(now) {
  const dt = (now - lastFrame) / 1000; lastFrame = now;
  if (stage === 'verdict' && verdictAge < 0.2) { verdictAge += dt; draw(); }
  else if (now < trick.flourUntil + 200) draw();
  requestAnimationFrame(tick);
})(lastFrame);

window.__ccc = { order, LEVELS, get stage() { return stage; }, get points() { return points; }, quality, finish, setTrace: t => { trace = t; }, setStage, box, inspect, turn,
  get paused() { return paused; }, get deadline() { return deadline; }, trick, onTrick }; // QA hooks
