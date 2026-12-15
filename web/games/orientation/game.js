// Welcome Orientation. See index.html for what this page is for.
//
// Visit 1 (no profile): the welcome screen. Reaching for anything stamps
// STOP and hands the player to the EULA, which writes the (mangled) name.
// Visit 2 (profile on file): the name is locked, and the player builds the
// cookie cutter and the ornament that come back later in the book.

import { CENTER, CookiePad, finishLoop, loadCookie, saveCookie, drawCookie } from '../../src/art/cookie.js';
import { traits, colorMarks, DEFAULT_ORNAMENT, randomOrnament, FREE_DRAW, drawOrnament, loadOrnament, saveOrnament } from '../../src/art/ornament.js';
import { drawJacob } from '../../src/art/jacob.js';
import { XAudio } from '../../src/core/audio.js';
import { GAME_ENDINGS, endingLine } from '../../src/core/story.js';

const XG = window.XG26;
const info = XG?.context || { settings: {}, displayName: 'Unregistered Elf' };
const $ = id => document.getElementById(id);
const words = t => (XG?.words ? XG.words(t) : String(t).replace(/\[\[([^|\]]*)\|([^\]]*)\]\]/g, '$1'));
// Slang lines in the page ([[slang|plain]] in data-slang): Unc mode shows the plain side.
document.querySelectorAll('[data-slang]').forEach(el => { el.textContent = words(el.dataset.slang); });
const TYPED_KEY = 'xg26.typedName';
const SEGUE = 'Please calibrate your eyeballs. And your ears. And your phone\'s opinion of which way is up. Your profile will be right here when you get back. [[Probably, no cap.|Probably. Honestly.]]';

let reduceMotion = !!info.settings?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
let tutorialOpened = false;

XG?.frame?.({ title: 'Welcome Orientation', intro: false, results: false, replay: false });

// ---------- music: the musicbox, after the first tap ----------
const audio = new XAudio({ decay: 0, muted: !!info.settings?.muted, musicVolume: info.settings?.musicVolume ?? 0.3 });
function startMusic() {
  audio.unlock();
  if (!audio.muted) audio.music.play('musicbox');
}
document.addEventListener('pointerdown', startMusic, { once: true });
document.addEventListener('keydown', startMusic, { once: true });
XG?.on('mute', m => { audio.setMuted(m); if (m) audio.music.stop(); else startMusic(); });
XG?.on('music', v => audio.setMusicVolume(v));
XG?.on('motion', r => { reduceMotion = r; });
XG?.on('pause', () => audio.music.stop());
XG?.on('resume', () => { if (!audio.muted) audio.music.play('musicbox'); });

// ---------- which visit is this? ----------
const back = info.handedBack;   // the EULA's result, if we just came back from it

function firstVisit() {
  $('first').hidden = false;
  const typed = $('typed-name');
  try { typed.value = localStorage.getItem(TYPED_KEY) || ''; } catch (_) {}
  const interrupt = () => {
    try { if (typed.value.trim()) localStorage.setItem(TYPED_KEY, typed.value.trim().slice(0, 32)); } catch (_) {}
    $('stop-segue').textContent = words(SEGUE);
    $('stop').hidden = false;
    if (!reduceMotion) { document.querySelector('main').classList.add('shake'); }
    audio.unlock();
    audio.music.stop();
    audio.cue('buzzer');
    $('calibrate').focus();
  };
  document.querySelectorAll('#first [data-action]').forEach(b => b.addEventListener('click', interrupt));
  typed.addEventListener('keydown', e => { if (e.key === 'Enter') interrupt(); });
  $('calibrate').addEventListener('click', () => {
    if (XG?.handoff) XG.handoff('eula', '../eula/');
    else location.href = '../eula/';
  });
  // Came back without signing: the paperwork is still waiting.
  if (back?.quit) {
    $('stop-title').textContent = 'STOP. Still.';
    interrupt();
  }
}

function secondVisit() {
  for (const id of ['welcome', 'cookie-card', 'ornament-card', 'finish-card']) $(id).hidden = false;
  const name = info.profile?.futureDisplayName || info.displayName;   // the filed name, not this chapter's slip
  $('name-inline').textContent = name;
  $('locked-name').value = name;
  const notes = [];
  let typed = '';
  try { typed = localStorage.getItem(TYPED_KEY) || ''; } catch (_) {}
  if (typed && typed.toLowerCase() !== name.toLowerCase()) notes.push(`You typed “${typed}”. The Department filed “${name}”.`);
  if (back && !back.quit && back.gameId === 'eula') {
    const line = endingLine(back, null, GAME_ENDINGS.eula);
    if (line) notes.push(words(line).replaceAll('{name}', name));
  }
  if (notes.length) { $('department').textContent = notes.join(' '); $('department').hidden = false; }
  fixTypoWhenSeen();
  cookieBuilder();
  ornamentBuilder();
  $('tut').addEventListener('click', () => { tutorialOpened = true; $('help').hidden = false; $('help-ok').focus(); });
  $('help-ok').addEventListener('click', () => { $('help').hidden = true; $('finish').focus(); });
  $('finish').addEventListener('click', finish);
}

// Sign of things to come #3: the narrator fixes a typo, on screen.
function fixTypoWhenSeen() {
  const el = $('typo');
  const fix = () => setTimeout(() => {
    el.replaceChildren(Object.assign(document.createElement('s'), { textContent: 'yaers' }), ' ', Object.assign(document.createElement('ins'), { textContent: 'years' }));
  }, reduceMotion ? 0 : 1600);
  if (!('IntersectionObserver' in window)) return fix();
  const io = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting)) { io.disconnect(); fix(); }
  }, { threshold: 0.5 });
  io.observe(el);
}

// ---------- cookie cutter ----------
let cookie = loadCookie();
function cookieBuilder() {
  const c = $('dough'), g = c.getContext('2d');
  const pad = new CookiePad();
  let drawing = null;
  const status = (text, ok) => { $('cookie-status').textContent = text; $('cookie-status').dataset.ok = ok == null ? '' : ok ? 'yes' : 'no'; };
  const paint = () => {
    g.setTransform(c.width / 300, 0, 0, c.height / 300, 0, 0);
    g.clearRect(0, 0, 300, 300);
    g.fillStyle = '#f4ddb4'; g.beginPath(); g.arc(CENTER, CENTER, 128, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#d1ab74'; g.lineWidth = 2; g.setLineDash([6, 6]); g.stroke(); g.setLineDash([]);
    if (drawing !== null) {
      g.strokeStyle = '#5a3a24'; g.lineWidth = 4; g.lineCap = 'round'; g.lineJoin = 'round';
      g.beginPath(); pad.points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
      if (pad.points.length) { g.fillStyle = '#2c4f9e'; g.beginPath(); g.arc(pad.points[0][0], pad.points[0][1], 6, 0, Math.PI * 2); g.fill(); }
    } else if (cookie) {
      drawCookie(g, cookie, { icing: true, width: 4 });
    }
  };
  const at = e => {
    const r = c.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * 300, (e.clientY - r.top) / r.height * 300];
  };
  c.addEventListener('pointerdown', e => {
    if (drawing !== null || e.button > 0) return;
    drawing = e.pointerId; c.setPointerCapture(drawing);
    pad.begin(at(e)); status('Keep going. Come back to the blue dot.'); paint();
  });
  c.addEventListener('pointermove', e => { if (e.pointerId === drawing) { pad.add(at(e)); paint(); } });
  const up = e => {
    if (e.pointerId !== drawing) return;
    drawing = null;
    const res = finishLoop(pad.points);
    if (res.ok) {
      cookie = res.points; saveCookie(cookie); audio.cue('success');
      status(words(['Lovely. Truly.', 'That is a cookie. Legally.', 'Shaped exactly like your heart. Bold.'][Math.floor(Math.random() * 3)]), true);
    } else { audio.cue('click'); status(res.reason, false); }
    pad.clear(); paint();
  };
  c.addEventListener('pointerup', up);
  c.addEventListener('pointercancel', up);
  $('cookie-clear').addEventListener('click', () => { pad.clear(); drawing = null; cookie = null; status('The dough is clean. Draw again.'); paint(); });
  // Keyboard players (and anyone who cannot draw today) get the house heart.
  c.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    cookie = finishLoop(heart()).points; saveCookie(cookie);
    status('The house heart, cut for you. Nobody needs to know.', true); paint();
  });
  if (cookie) status('Your cookie is on file. Draw again to replace it.', true);
  paint();
}
function heart() {
  const pts = [];
  for (let i = 0; i < 64; i++) {
    const t = i / 64 * Math.PI * 2;
    pts.push([150 + 6 * 16 * Math.sin(t) ** 3, 150 - 6 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]);
  }
  return pts;
}

// ---------- ornament ----------
let design = { ...(loadOrnament() || randomOrnament()) };
function ornamentBuilder() {
  const c = $('bauble'), g = c.getContext('2d');
  const fields = { shape: 'o-shape', color: 'o-color', pattern: 'o-pattern', accent: 'o-accent' };
  for (const [key, id] of Object.entries(fields)) {
    const sel = $(id);
    const list = key === 'pattern' && design.pattern === FREE_DRAW ? [...traits.pattern, FREE_DRAW] : traits[key];
    for (const v of list) {
      // Colours carry a symbol as well as a name, as they do on the ornament's tag.
      const label = key === 'color' ? `${colorMarks[v].glyph} ${v}` : v;
      sel.append(new Option(label, v, false, design[key] === v));
    }
    sel.addEventListener('change', () => { design[key] = sel.value; saveOrnament(design); audio.cue('click'); paint(); });
  }
  function paint() {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    const glow = g.createRadialGradient(160, 190, 10, 160, 190, 170);
    glow.addColorStop(0, '#fff3cf'); glow.addColorStop(1, '#fff3cf00');
    g.fillStyle = glow; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = '#b98a32'; g.lineWidth = 2; g.beginPath(); g.moveTo(160, 0); g.lineTo(160, 70); g.stroke();
    g.translate(160, 200); g.scale(118, 118);
    try { drawOrnament(g, design); } catch (e) { console.error(e); }
  }
  paint();
}

// ---------- done ----------
function finish() {
  if (!cookie) {
    $('cookie-status').textContent = 'Draw your cookie cutter first. The elves insist.';
    $('cookie-status').dataset.ok = 'no';
    $('cookie-card').scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
    $('dough').focus({ preventScroll: true });
    return;
  }
  saveOrnament(design);
  audio.cue('jingle');
  try { localStorage.removeItem(TYPED_KEY); } catch (_) {}
  if (XG) {
    XG.end({ nice: 10, naughty: 0, details: { ending: tutorialOpened ? 'tutorial' : 'done', cookie: true, ornament: design.shape } });
    setTimeout(() => XG.returnToBook(), reduceMotion ? 0 : 450);
  }
}

// ---------- stage: curtain, gold, spotlight; and Jacob in the corner ----------
const stage = $('stage'), sg = stage.getContext('2d');
const jc = $('jacob'), jg = jc.getContext('2d');
const motes = Array.from({ length: 40 }, (_, i) => ({ x: (i * 97) % 100 / 100, y: (i * 53) % 100 / 100, r: 0.6 + (i % 5) * 0.35, s: 0.01 + (i % 7) * 0.004 }));
let pointer = null;
addEventListener('pointermove', e => { pointer = [e.clientX, e.clientY]; }, { passive: true });
addEventListener('pointerdown', e => { pointer = [e.clientX, e.clientY]; }, { passive: true });

function fit(c, w, h) {
  const ratio = Math.min(2, devicePixelRatio || 1);
  if (c.width !== Math.round(w * ratio) || c.height !== Math.round(h * ratio)) { c.width = Math.round(w * ratio); c.height = Math.round(h * ratio); }
  return ratio;
}

function drawStage(t) {
  const w = innerWidth, h = innerHeight;
  const ratio = fit(stage, w, h);
  sg.setTransform(ratio, 0, 0, ratio, 0, 0);
  // stage back wall and spotlight
  const wall = sg.createLinearGradient(0, 0, 0, h);
  wall.addColorStop(0, '#2a0910'); wall.addColorStop(1, '#14050a');
  sg.fillStyle = wall; sg.fillRect(0, 0, w, h);
  const spot = sg.createRadialGradient(w / 2, h * 0.42, 20, w / 2, h * 0.42, Math.max(w, h) * 0.62);
  spot.addColorStop(0, '#ffe7b055'); spot.addColorStop(1, '#ffe7b000');
  sg.fillStyle = spot; sg.fillRect(0, 0, w, h);
  // velvet curtains, gathered at the sides, with a slow breathing sway
  const cw = Math.min(w * 0.22, 150);
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? 0 : w;
    const folds = 6;
    for (let i = 0; i < folds; i++) {
      const sway = reduceMotion ? 0 : Math.sin(t * 0.7 + i) * 2;
      const fx = x0 - side * (i / folds) * cw;
      const fw = cw / folds + 2;
      const grad = sg.createLinearGradient(fx - side * fw, 0, fx, 0);
      grad.addColorStop(0, '#5c0f1c'); grad.addColorStop(0.5, '#a3243a'); grad.addColorStop(1, '#4a0a16');
      sg.fillStyle = grad;
      sg.beginPath();
      sg.moveTo(fx, 0); sg.lineTo(fx - side * fw, 0);
      sg.quadraticCurveTo(fx - side * (fw + 10 + sway), h * 0.55, fx - side * (fw * 0.6 + sway * 2), h);
      sg.lineTo(fx, h); sg.closePath(); sg.fill();
    }
    // gold tie-back rope
    sg.strokeStyle = '#d7aa4f'; sg.lineWidth = 4;
    sg.beginPath(); sg.moveTo(x0, h * 0.58); sg.quadraticCurveTo(x0 - side * cw * 0.6, h * 0.6, x0 - side * cw * 0.95, h * 0.55); sg.stroke();
    sg.fillStyle = '#ffd76a'; sg.beginPath(); sg.arc(x0 - side * cw * 0.95, h * 0.55, 6, 0, Math.PI * 2); sg.fill();
  }
  // valance with gold fringe
  const vh = Math.min(70, h * 0.09);
  sg.fillStyle = '#7a1424'; sg.fillRect(0, 0, w, vh);
  sg.fillStyle = '#7a1424';
  for (let x = 0; x < w + 40; x += 40) { sg.beginPath(); sg.arc(x + 20, vh, 20, 0, Math.PI); sg.fill(); }
  sg.strokeStyle = '#d7aa4f'; sg.lineWidth = 3;
  for (let x = 0; x < w + 40; x += 40) { sg.beginPath(); sg.arc(x + 20, vh, 20, 0, Math.PI); sg.stroke(); }
  // gold motes drifting in the light
  sg.fillStyle = '#ffd76a';
  for (const m of motes) {
    const y = ((m.y - (reduceMotion ? 0 : t * m.s)) % 1 + 1) % 1;
    const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + m.x * 9));
    sg.globalAlpha = tw * 0.7;
    sg.beginPath(); sg.arc(cw + m.x * (w - 2 * cw), vh + y * (h - vh), m.r, 0, Math.PI * 2); sg.fill();
  }
  sg.globalAlpha = 1;
}

function drawJacobCorner(t) {
  const r = jc.getBoundingClientRect();
  const ratio = fit(jc, r.width, r.height);
  jg.setTransform(ratio, 0, 0, ratio, 0, 0);
  jg.clearRect(0, 0, r.width, r.height);
  let look = [0.4, -0.2];
  if (pointer) {
    const cx = r.left + r.width / 2, cy = r.top + r.height * 0.3;
    const dx = pointer[0] - cx, dy = pointer[1] - cy, d = Math.hypot(dx, dy) || 1;
    look = [dx / d, dy / d];
  }
  drawJacob(jg, r.width * 0.42, r.height - 4, r.height * 0.86, { form: '2d', t: reduceMotion ? 0 : t, look, flap: reduceMotion ? 0 : 0.4 });
}

function frame(now) {
  const t = now / 1000;
  drawStage(t);
  drawJacobCorner(t);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Start last, once every builder's state above exists.
if (!info.profile) firstVisit();
else secondVisit();
