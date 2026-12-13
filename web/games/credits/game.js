// Santa's Dubstep Credits: the end-of-book finale. No score, no failure.
// The audio engine below is the uploaded demo's, kept as is apart from a
// level setter and pause/resume for the shared Menu (marked XG26).

import { Pen, Snow } from '../../src/art/kit.js';
import { SantaPuppet, dancePose, routineMove, EMOTES, RIG } from '../../src/art/santa.js';
import { profileFor } from '../../src/core/decay.js';
import { GAMES } from '../../src/core/games.js';
import { STORY, EXTRAS } from '../../src/core/story.js';
import { castCards, andList } from '../../src/core/cast.js';

const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
const ctxInfo = XG?.context || { decay: 0, settings: {}, displayName: 'Unregistered Elf' };

// ==========================================
// 1. PROCEDURAL DUBSTEP WEB AUDIO ENGINE (from the demo)
// ==========================================
class SantaDubstepEngine {
  constructor(onBeatCallback = () => {}) {
    this.ctx = null;
    this.isPlaying = false;
    this.bpm = 140;
    this.step = 0;
    this.timerID = null;
    this.nextNoteTime = 0;
    this.onBeat = onBeatCallback;
    this.beatEvents = [];
    this.masterGain = null;
    this.compressor = null;
    this.level = 0.75;   // XG26: follows the shared Sound and Music settings
  }

  // XG26: shared settings, pause and resume
  setLevel(level) {
    this.level = level;
    if (this.ctx && this.masterGain) this.masterGain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.03);
  }
  pause() { if (this.ctx && this.ctx.state === 'running') { clearTimeout(this.timerID); return this.ctx.suspend(); } }
  async resume() {
    if (!this.ctx || !this.isPlaying) return;
    await this.ctx.resume();
    clearTimeout(this.timerID);
    this.scheduler();
  }

  async init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        throw new Error("Web Audio is unavailable");
      }
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -12;
      this.compressor.knee.value = 10;
      this.compressor.ratio.value = 8;
      this.compressor.attack.value = 0.005;
      this.compressor.release.value = 0.15;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.level;

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state !== 'running') {
      await this.ctx.resume();
    }
  }

  async start() {
    if (this.isPlaying) return;
    await this.init();
    this.isPlaying = true;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this.beatOrigin = this.nextNoteTime;
    this.scheduler();
  }

  stop() {
    this.isPlaying = false;
    clearTimeout(this.timerID);
    this.beatEvents.length = 0;
    if (this.ctx) {
      this.masterGain?.disconnect();
      void this.ctx.close().catch(console.error);
      this.ctx = null;
    }
  }

  scheduler() {
    const secondsPerBeat = 60.0 / this.bpm;
    const sixteenthNoteTime = secondsPerBeat / 4;

    if (this.nextNoteTime < this.ctx.currentTime - 0.1) {
      this.nextNoteTime = this.ctx.currentTime + 0.05;
      this.beatOrigin = this.nextNoteTime - this.step * sixteenthNoteTime;
      this.beatEvents.length = 0;
    }

    while (this.nextNoteTime < this.ctx.currentTime + 0.1) {
      this.scheduleStep(this.step, this.nextNoteTime, sixteenthNoteTime);
      this.nextNoteTime += sixteenthNoteTime;
      this.step = (this.step + 1) % 160;
    }
    if (this.isPlaying) {
      this.timerID = setTimeout(() => this.scheduler(), 25);
    }
  }

  scheduleStep(step, time, stepDur) {
    if (step >= 96) {
      this.scheduleDrop(step - 96, time, stepDur);
      return;
    }

    if (step >= 64) {
      this.scheduleBuild(step - 64, time, stepDur);
      return;
    }

    const barStep = step % 16;

    // Introduce the holiday melody over a lighter half-time beat.
    if (barStep === 0 || step === 26) {
      this.triggerKick(time);
      this.triggerAnimationHook(time, 'KICK');
    }
    if (barStep === 8) {
      this.triggerSnare(time);
      this.triggerAnimationHook(time, 'SNARE');
    }

    // 2. Sleigh Bell Shimmer
    if (barStep % 2 === 1) {
      this.triggerSleighBell(time, barStep % 4 === 3 ? 0.18 : 0.08);
    }

    // 3. Jingle Bells Chime Lead
    const melodyMap = {
      0: 659.25, 2: 659.25, 4: 659.25,
      8: 659.25, 10: 659.25, 12: 659.25,
      16: 659.25, 18: 783.99, 20: 523.25, 23: 587.33, 24: 659.25,
      32: 698.46, 34: 698.46, 36: 698.46, 38: 698.46,
      40: 698.46, 42: 659.25, 44: 659.25, 46: 659.25,
      48: 783.99, 50: 783.99, 52: 698.46, 54: 587.33, 56: 523.25
    };

    if (melodyMap[step]) {
      this.triggerChime(time, melodyMap[step], stepDur * 1.8);
    }

  }

  scheduleBuild(step, time, stepDur) {
    if (step < 30) {
      const spacing = step < 8 ? 4 : step < 20 ? 2 : 1;
      if (step % spacing === 0) {
        this.triggerSnare(time, 0.24 + step * 0.019, 0.11);
        this.triggerSleighBell(time, 0.05 + step * 0.004);
      }
    }

    if (step === 0) this.triggerRiser(time, stepDur * 31);

    if (step === 30) {
      // Duck the riser and any drum tails for one sixteenth before the drop.
      const master = this.masterGain.gain;
      master.setValueAtTime(this.level, time);
      master.linearRampToValueAtTime(0, time + stepDur);
      master.setValueAtTime(0, time + stepDur * 2 - 0.005);
      master.linearRampToValueAtTime(this.level, time + stepDur * 2);
    }
  }

  scheduleDrop(step, time, stepDur) {
    const barStep = step % 16;
    const phraseStep = step % 32;
    if (barStep === 0 || barStep === 6 || phraseStep === 27) {
      this.triggerKick(time);
      this.triggerAnimationHook(time, step === 0 ? 'DROP' : 'KICK');
    }
    if (barStep === 8) {
      this.triggerSnare(time);
      this.triggerAnimationHook(time, 'SNARE');
    }

    // Leave room for the snare and answer the first bass phrase with a higher fill.
    const bass = {
      0: [65.41, 4, 4], 4: [65.41, 12, 2], 6: [77.78, 8, 2],
      9: [65.41, 8, 3], 12: [98, 16, 3],
      16: [65.41, 6, 5], 21: [77.78, 12, 2],
      25: [87.31, 8, 2], 27: [65.41, 16, 3], 30: [98, 12, 2]
    }[phraseStep];
    if (bass) {
      const [frequency, rate, length] = bass;
      this.triggerWobbleBass(time, frequency, rate, stepDur * length);
    }
    if (phraseStep === 14 || phraseStep === 29) {
      this.triggerChime(time, phraseStep === 14 ? 783.99 : 523.25, stepDur);
    }
  }

  triggerRiser(time, duration) {
    const oscillator = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    oscillator.type = 'sawtooth';
    oscillator.frequency.setValueAtTime(130.81, time);
    oscillator.frequency.exponentialRampToValueAtTime(1046.5, time + duration);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, time);
    filter.frequency.exponentialRampToValueAtTime(4800, time + duration);
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.exponentialRampToValueAtTime(0.14, time + duration - 0.04);
    gain.gain.linearRampToValueAtTime(0, time + duration);

    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(this.compressor);
    oscillator.start(time);
    oscillator.stop(time + duration);
  }

  triggerKick(time) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.08);
    osc.frequency.exponentialRampToValueAtTime(30, time + 0.35);

    gain.gain.setValueAtTime(1.0, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.38);

    osc.connect(gain);
    gain.connect(this.compressor);
    osc.start(time);
    osc.stop(time + 0.4);
  }

  triggerSnare(time, volume = 1, duration = 0.28) {
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, time);
    osc.frequency.exponentialRampToValueAtTime(110, time + duration * 0.43);
    oscGain.gain.setValueAtTime(0.6 * volume, time);
    oscGain.gain.exponentialRampToValueAtTime(0.01, time + duration * 0.54);
    osc.connect(oscGain);
    oscGain.connect(this.compressor);
    osc.start(time);
    osc.stop(time + duration * 0.57);

    const bufferSize = Math.round(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 900;

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(0.75 * volume, time);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, time + duration * 0.93);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(this.compressor);
    noise.start(time);
  }

  triggerSleighBell(time, volume) {
    const freqs = [2200, 3100, 4300, 5600];
    freqs.forEach(f => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f + (Math.random() * 60 - 30), time);

      gain.gain.setValueAtTime(volume / freqs.length, time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);

      osc.connect(gain);
      gain.connect(this.compressor);
      osc.start(time);
      osc.stop(time + 0.1);
    });
  }

  triggerChime(time, freq, duration) {
    const carrier = this.ctx.createOscillator();
    const modulator = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const outGain = this.ctx.createGain();

    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(freq, time);

    modulator.type = 'sine';
    modulator.frequency.setValueAtTime(freq * 2.5, time);
    modGain.gain.setValueAtTime(freq * 0.8, time);
    modGain.gain.exponentialRampToValueAtTime(1, time + 0.12);

    outGain.gain.setValueAtTime(0.001, time);
    outGain.gain.linearRampToValueAtTime(0.28, time + 0.01);
    outGain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.3);

    modulator.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(outGain);
    outGain.connect(this.compressor);

    carrier.start(time);
    modulator.start(time);
    carrier.stop(time + duration + 0.35);
    modulator.stop(time + duration + 0.35);
  }

  triggerWobbleBass(time, freq, lfoRateHz, duration) {
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();

    osc1.type = 'sawtooth';
    osc2.type = 'sawtooth';
    sub.type = 'sine';

    osc1.frequency.setValueAtTime(freq, time);
    osc2.frequency.setValueAtTime(freq * 1.012, time);
    sub.frequency.setValueAtTime(freq * 0.5, time);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(950, time);
    filter.Q.value = 5;

    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(lfoRateHz, time);
    lfoGain.gain.setValueAtTime(820, time);

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const bassGain = this.ctx.createGain();
    bassGain.gain.setValueAtTime(0.01, time);
    bassGain.gain.linearRampToValueAtTime(0.45, time + 0.02);
    bassGain.gain.setValueAtTime(0.45, time + duration - 0.03);
    bassGain.gain.linearRampToValueAtTime(0.001, time + duration);
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(bassGain);
    sub.connect(bassGain);
    bassGain.connect(this.compressor);
    osc1.start(time);
    osc2.start(time);
    sub.start(time);
    lfo.start(time);
    osc1.stop(time + duration + 0.02);
    osc2.stop(time + duration + 0.02);
    sub.stop(time + duration + 0.02);
    lfo.stop(time + duration + 0.02);
  }
  triggerAnimationHook(audioTime, eventType, param = 0) {
    this.beatEvents.push({ audioTime, eventType, param });
  }

  updateAnimation() {
    if (!this.isPlaying) return;
    while (this.beatEvents.length && this.beatEvents[0].audioTime <= this.ctx.currentTime) {
      const { eventType, param } = this.beatEvents.shift();
      this.onBeat(eventType, param);
    }
  }
}

// ==========================================
// 2. STAGE: snow, beat flash and the shared Santa in party shades
// ==========================================
const scene = document.getElementById('scene');
const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const look = profileFor(ctxInfo.decay || 0);
const pen = new Pen(ctx, look);
const santa = new SantaPuppet(pen);
const snow = new Snow(70);
let width = 0, height = 0;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || 'reduceMotion' in document.documentElement.dataset;

function resize() {
  const r = canvas.getBoundingClientRect();
  width = r.width; height = r.height;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
}
new ResizeObserver(resize).observe(canvas);
resize();

const rig = { flashAlpha: 0, hue: 0, dropped: false, move: -1 };
const status = document.getElementById('playback-status');
let captionTimer = 0;
function caption(text, ms = 1400) {
  status.textContent = text;
  clearTimeout(captionTimer);
  if (ms) captionTimer = setTimeout(() => { status.textContent = ''; }, ms);
}

const track = new SantaDubstepEngine(event => {
  if (still()) { if (event === 'DROP') caption('♪ The drop ♪'); return; }
  if (event === 'DROP' || event === 'KICK') {
    rig.flashAlpha = event === 'DROP' ? 0.55 : 0.25;
    rig.hue = (rig.hue + 45) % 360;
  } else if (event === 'SNARE') rig.flashAlpha = 0.4;
  if (event === 'DROP') {
    caption('♪ The drop ♪');
    if (!rig.dropped) { rig.dropped = true; XG?.emit('credits', { event: 'drop' }); }
  }
});

function applyLevel() {
  const s = XG?.context.settings || {};
  const music = s.musicVolume ?? 0.3;
  track.setLevel(s.muted ? 0 : Math.min(1, 0.75 * music / 0.3));
}
XG?.on('settings', applyLevel);

// ==========================================
// 3. CREDITS: real text, rolled by transform
// ==========================================
const reelList = document.getElementById('credits');
const reelBox = reelList.parentElement;
// Featured games in story order, then the ones outside it; Deleted Scenes get their own heading.
const inStory = [...new Set(['eula', ...STORY.map(c => c.game)])].filter(id => id && id !== 'credits');
const scenes = EXTRAS.map(c => c.game).filter(id => GAMES[id]);
const playable = [...inStory, ...Object.keys(GAMES).filter(id => id !== 'credits' && !inStory.includes(id) && !scenes.includes(id))]
  .map(id => GAMES[id]).filter(Boolean);
const family = castCards();   // private family blocks and names if fetched, else stand-ins
const CREDITS = [
  ['big', 'Game over'],
  ['name', '— thank you for playing —'],
  ['role', 'Starring'], ['name', ctxInfo.displayName || 'Unregistered Elf'],
  ['big', 'And the family'],
  ...family.map(card => ['family', card]),
  ['role', 'With'], ['name', 'Grandpa, and Biscuit the dog'],
  ['role', 'Executive producer'], ['name', 'Saint Nicholas'],
  ['role', 'Lead audio & wobble design'], ['name', 'DJ Krampus'],
  ['role', 'Naughty list compliance'], ['name', 'North Pole Legal Dept.'],
  ['role', 'Paperwork'], ['name', 'The Department of Yuletide Compliance'],
  ['role', 'Haunting, part-time'], ['name', 'Jacob Shelfley'],
  ['role', 'Pickle placement'], ['name', 'Grandma'],
  ['role', 'Featuring'], ...playable.map(g => ['name', g.title]),
  ...(scenes.length ? [['role', 'Deleted Scenes'], ...scenes.map(id => ['name', GAMES[id].title])] : []),
  ['role', 'Art and music'], ['name', 'Drawn and composed in code. No assets were harmed.'],
  ['role', 'Special thanks'], ['name', 'The Reindeer & You'],
  ['big', 'Merry Christmas!']
];
for (const [kind, text] of CREDITS) {
  const li = document.createElement('li');
  li.className = kind;
  if (kind === 'family') {
    // One framed block per family: its name, the grown-ups, then the kids.
    const part = (cls, words) => { if (!words) return; const d = document.createElement('div'); d.className = cls; d.textContent = words; li.append(d); };
    part('fam-title', text.title);
    part('fam-elders', andList(text.elders));
    part('fam-kids', text.kids.join(' · '));
  } else {
    li.textContent = text;   // names are text, never markup
  }
  reelList.append(li);
}
let reelY = 0, loops = 0;   // loops: full passes of the credits list
function resetReel() { reelY = reelBox.clientHeight * 0.55; place(); }
function place() { reelList.style.transform = still() ? 'none' : `translateY(${reelY.toFixed(1)}px)`; }

// ==========================================
// 4. RENDER LOOP
// ==========================================
let lastTime = performance.now();
let playing = false, paused = false, snowTime = 0;
function render(now) {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  track.updateAnimation();
  rig.flashAlpha *= Math.pow(0.01, dt);
  const calm = still();
  scene.classList.toggle('still', calm);

  ctx.fillStyle = '#0b0d14';
  ctx.fillRect(0, 0, width, height);
  if (!calm && rig.flashAlpha > 0.01) {
    const grad = ctx.createRadialGradient(width / 2, height * 0.65, 0, width / 2, height * 0.65, width * 0.7);
    grad.addColorStop(0, `hsla(${rig.hue}, 90%, 50%, ${rig.flashAlpha})`);
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }
  if (!calm && !paused) snowTime += dt;
  snow.draw(ctx, width, height, snowTime, look.decay);

  // credits roll at the demo's ~42 px/s and loop on their own
  if (playing && !paused && !calm) {
    reelY -= 42 * dt;
    if (reelY < -reelList.scrollHeight - 40) { reelY = reelBox.clientHeight + 20; loops++; }
    place();
  }

  // One relaxed sway every four beats, from the audio clock (as in the demo)
  const elapsed = playing && track.ctx ? Math.max(0, track.ctx.currentTime - track.beatOrigin) : 0;
  const age = calm ? 0 : elapsed * (track.bpm / 60) / 4;
  // Landscape: Santa steps to the left of the credits and stands tall,
  // instead of shrinking under them.
  const wide = width > height * 1.25;
  const scale = wide ? Math.min(width * 0.3 / 900, height * 0.72 / RIG.height) : Math.min(width / 1500, height * 0.36 / RIG.height);
  const x = wide ? width * 0.19 : width / 2;
  const floorY = height * 0.97;
  // The decay jitter and outlines are screen sizes; on a small Santa they
  // swamp the drawing, so they shrink with him (full strength from ~300 px).
  const k = Math.max(0.3, Math.min(1, RIG.height * scale / 300));
  pen.look = { ...look, wobble: look.wobble * k, outline: 1 + (look.outline - 1) * k };
  ctx.fillStyle = `hsla(${rig.hue}, 80%, 55%, 0.22)`;
  ctx.beginPath(); ctx.ellipse(x, floorY - 6, Math.min(width * (wide ? 0.14 : 0.32), 160), 18, 0, 0, Math.PI * 2); ctx.fill();
  pen.tick(now / 1000);
  // The same moves Santa uses as emotes in Santa After Hours, a new one every few bars.
  const move = routineMove(age);
  if (playing && !calm && move !== rig.move) {
    if (rig.move >= 0 && status.textContent === '') caption(`Santa: ${EMOTES[move]}`, 1800);
    rig.move = move;
  }
  santa.draw({ x, y: floorY - RIG.groundOffset * scale, scale, dance: dancePose(move, age), expression: 'patrol', shades: true });
  requestAnimationFrame(render);
}
requestAnimationFrame(render);

// ==========================================
// 5. CONTROLS
// ==========================================
const exitBtn = document.getElementById('exit');
async function roll() {
  scene.dataset.state = 'loading';
  try {
    track.stop();                 // never two soundtracks
    applyLevel();
    await track.start();
    playing = true; paused = false; rig.dropped = false; rig.move = -1;
    Object.assign(rig, { flashAlpha: 0, hue: 0 });
    resetReel();
    scene.dataset.state = 'playing';
    caption('', 0);
    exitBtn.hidden = false;
    XG?.emit('credits', { event: 'started' });
  } catch (error) {
    track.stop();
    scene.dataset.state = 'error';
    caption('Sound could not start. Open Menu and try Resume, or read the credits with sound off.', 0);
    playing = true; resetReel(); exitBtn.hidden = false;
    XG?.emit('credits', { event: 'error' });
  }
}

function leave() {
  track.stop();
  playing = false;
  scene.dataset.state = 'idle';
  XG?.emit('credits', { event: 'exit' });
  if (XG) {
    XG.end({ nice: 0, naughty: 0, details: { credits: true, sawDrop: rig.dropped, loops, ending: rig.dropped || loops > 0 ? 'stayed' : 'any' } });
    XG.returnToBook();
  } else {
    document.getElementById('ui-overlay').hidden = false;
  }
}
exitBtn.addEventListener('click', leave);

if (framed) {
  XG.frame({
    title: "Santa's Dubstep Credits",
    offset: false,
    results: false,
    replay: false,
    pitch: 'The book is finished. Santa has put on his good sunglasses. Turn the sound up.',
    notes: ['No points, no penalties. Leave whenever you like with Continue or Menu.'],
    firstRunHowTo: false,   // nothing to learn: Start just rolls the credits
    howTo: {
      steps: ['Press Start to roll the credits.', 'Wait for it. Then wait a little more.', 'Press Continue when you have had enough.'],
      phone: 'Sound and music are in Menu, Settings.',
      desktop: 'Esc opens the Menu.'
    },
    onStart: () => { roll(); },
    onPause: () => { paused = true; track.pause(); },
    onResume: () => { paused = false; track.resume(); }
  });
} else {
  // Standalone: the demo's own opening card, Roll Credits and Stop.
  const overlay = document.getElementById('ui-overlay');
  const startBtn = document.getElementById('start-btn');
  const stopBtn = document.getElementById('stop-btn');
  overlay.hidden = false;
  startBtn.addEventListener('click', async () => { overlay.hidden = true; await roll(); stopBtn.hidden = false; });
  stopBtn.addEventListener('click', () => { leave(); stopBtn.hidden = true; });
}
window.__credits = { track, rig, CREDITS };   // QA hook
