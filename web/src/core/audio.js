// Shared procedural audio. No sound files: every cue and every bar of music
// is synthesized with Web Audio. Based on the EULA game's ProceduralAudio.
//
// Decay makes everything sound cheaper: notes drift out of tune and, near
// the end of the story, a bit-crusher eats the top end.
//
//   const audio = new XAudio({ decay: 0.3 });
//   button.onclick = () => audio.unlock();     // must run inside a gesture
//   audio.cue('buzzer'); audio.music.play('carol');

const AC = () => window.AudioContext || window.webkitAudioContext;

export class XAudio {
  constructor({ decay = 0, muted = false, musicVolume = 0.3, effectsVolume = 0.45 } = {}) {
    this.decay = decay;
    this.muted = muted;
    this.musicVolume = musicVolume;
    this.effectsVolume = effectsVolume;
    this.ctx = null;
    this.music = new Sequencer(this);
  }

  // Call synchronously from a user gesture (iOS requirement).
  unlock() {
    try {
      if (!this.ctx) {
        const Ctx = AC();
        if (!Ctx) return false;
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 1;
        this.out = this.master;
        if (this.decay > 0.7) this.out = this.crusher(this.master, (this.decay - 0.7) / 0.3);
        this.master.connect(this.ctx.destination);
        this.fx = this.ctx.createGain();
        this.fx.gain.value = this.effectsVolume;
        this.fx.connect(this.out === this.master ? this.master : this.out);
        this.musicBus = this.ctx.createGain();
        this.musicBus.gain.value = this.musicVolume;
        this.musicBus.connect(this.out === this.master ? this.master : this.out);
      }
      this.ctx.resume().catch(() => {});
      return true;
    } catch (_) {
      return false; // games stay playable without audio
    }
  }

  crusher(destination, amount) {
    // A waveshaper that quantizes amplitude. Cheap, and it sounds cheap.
    const shaper = this.ctx.createWaveShaper();
    const steps = Math.round(64 - amount * 56);
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = i / 511.5 - 1;
      curve[i] = Math.round(x * steps) / steps;
    }
    shaper.curve = curve;
    shaper.connect(destination);
    return shaper;
  }

  get ready() { return !!(this.ctx && this.ctx.state === 'running' && !this.muted); }
  get now() { return this.ctx ? this.ctx.currentTime : 0; }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, 0.03);
  }
  setMusicVolume(v) {
    this.musicVolume = v;
    if (this.musicBus) this.musicBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }

  detuned(frequency) {
    const cents = (Math.random() * 2 - 1) * this.decay * this.decay * 45;
    return frequency * Math.pow(2, cents / 1200);
  }

  tone(type, frequency, offset, duration, volume, { cutoff, bus, glideTo } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + offset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(this.detuned(frequency), start);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    let node = osc;
    if (cutoff) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      node = osc.connect(filter);
    }
    node.connect(gain).connect(bus || this.fx);
    osc.start(start);
    osc.stop(start + duration + 0.05);
  }

  noise(offset, duration, volume, { cutoff = 8000, highpass = 0, bus } = {}) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + offset;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = cutoff;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = highpass;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(lp).connect(hp).connect(gain).connect(bus || this.fx);
    src.start(start);
  }

  // Named cues shared across games.
  cue(name, arg = 1) {
    switch (name) {
      case 'buzzer': {
        const pitch = Math.min(2, 1 + (arg - 1) * 0.12);
        this.tone('sawtooth', 110 * pitch, 0, 0.34, 0.24, { cutoff: 650 });
        this.tone('sawtooth', 116 * pitch, 0, 0.34, 0.2, { cutoff: 650 });
        break;
      }
      case 'alert':
        for (const [o, f] of [[0, 880], [0.18, 659], [0.36, 880], [0.54, 659]]) {
          this.tone('sine', f, o, 0.14, 0.38);
          this.tone('triangle', f * 2, o, 0.12, 0.11);
        }
        break;
      case 'success':
        [523.25, 659.25, 783.99].forEach((f, i) => this.tone('triangle', f, i * 0.1, 0.13, 0.23));
        this.tone('sine', 130, 0.29, 0.21, 0.33);
        break;
      case 'static':
        if (this.now - (this.lastStatic ?? -1) < 0.025) return;
        this.lastStatic = this.now;
        this.noise(0, 0.02, 0.14);
        break;
      case 'jingle':
        for (let i = 0; i < 6; i++) {
          const f = 2600 + Math.random() * 900;
          this.tone('sine', f, i * 0.045, 0.22, 0.06);
          this.tone('sine', f * 1.5, i * 0.045, 0.12, 0.03);
        }
        break;
      case 'click':
        this.tone('square', 1800, 0, 0.03, 0.05, { cutoff: 3000 });
        break;
      case 'page':
        this.noise(0, 0.25, 0.08, { cutoff: 3000, highpass: 600 });
        break;
      case 'sting':
        for (const f of [173, 237, 311]) this.tone('triangle', f, 0.02, 0.58, 0.09, { glideTo: f * 0.58 });
        break;
      case 'laugh':
        this.laugh(arg);
        break;
      case 'parp':
        // `arg` defaults to 1 above, which would pin the variant: only pass one that was given.
        this.parp(arguments.length > 1 ? arg : undefined);
        break;
    }
  }

  // A small, deniable "brrrp": a low sawtooth with a rubbery flutter and a
  // sagging pitch, through a soft low-pass. `variant` 0..3 picks length and
  // pitch; anything else is random.
  parp(variant) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const v = Number.isInteger(variant) && variant >= 0 && variant < 4 ? variant : Math.floor(Math.random() * 4);
    const dur = [0.32, 0.45, 0.58, 0.4][v];
    const base = [104, 88, 76, 120][v];
    const start = ctx.currentTime + 0.02;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(this.detuned(base * 1.1), start);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, start + dur);
    const flutter = ctx.createOscillator();
    const flutterDepth = ctx.createGain();
    flutter.frequency.value = 26 + v * 4;
    flutterDepth.gain.value = 0.45;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(0.5, start + 0.03);
    env.gain.setValueAtTime(0.5, start + dur * 0.7);
    env.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    const flutterGain = ctx.createGain();
    flutterGain.gain.value = 0.55;
    flutter.connect(flutterDepth).connect(flutterGain.gain);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 2;
    osc.connect(lp).connect(flutterGain).connect(env).connect(this.fx);
    this.noise(0.02, dur * 0.8, 0.05, { cutoff: 1200, highpass: 200 });
    osc.start(start); flutter.start(start);
    osc.stop(start + dur + 0.05); flutter.stop(start + dur + 0.05);
  }

  // A synthesized "ho ho ho": a falling sawtooth through vowel formants.
  laugh(creepiness = 1) {
    if (!this.ready) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + 0.02;
    const bus = ctx.createGain();
    bus.gain.value = 0.5;
    bus.connect(this.fx);
    for (let i = 0; i < 3; i++) {
      const start = t0 + i * 0.36;
      const base = (118 - i * 9) * (1 - 0.18 * creepiness);
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(this.detuned(base * 1.15), start);
      osc.frequency.exponentialRampToValueAtTime(base * 0.82, start + 0.3);
      const vib = ctx.createOscillator();
      const vibGain = ctx.createGain();
      vib.frequency.value = 5.5 + creepiness * 3;
      vibGain.gain.value = 3 + creepiness * 7;
      vib.connect(vibGain).connect(osc.frequency);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(0.9, start + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
      // "o" vowel formants
      for (const [f, q, g] of [[450, 6, 1], [800, 8, 0.5], [2830, 10, 0.12 + 0.2 * creepiness]]) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
        const fg = ctx.createGain();
        fg.gain.value = g;
        osc.connect(bp).connect(fg).connect(env);
      }
      env.connect(bus);
      // breathy "h"
      this.noise(start - ctx.currentTime - 0.01, 0.06, 0.05, { cutoff: 2500, highpass: 900, bus });
      osc.start(start); vib.start(start);
      osc.stop(start + 0.36); vib.stop(start + 0.36);
    }
  }

  dispose() {
    this.music.stop();
    try { this.ctx?.close(); } catch (_) { /* ignore */ }
    this.ctx = null;
  }
}

// --- Music --------------------------------------------------------------
// Patterns are tiny step sequences written in code. Original tunes only.
const NOTE = n => 440 * Math.pow(2, (n - 69) / 12);

export const SONGS = {
  // A small minor-key music-box loop for menus and the storybook.
  musicbox: {
    bpm: 92, steps: 8,
    tracks: [
      { wave: 'triangle', vol: 0.12, len: 0.5, notes: [69, 72, 76, 72, 74, 71, 67, 71, 69, 72, 76, 79, 77, 74, 71, 74] },
      { wave: 'sine', vol: 0.1, len: 1.6, every: 4, notes: [45, 43, 41, 40] }
    ]
  },
  // Sneaky patrol music: plucked bass and a ticking clock.
  patrol: {
    bpm: 84, steps: 8,
    tracks: [
      { wave: 'triangle', vol: 0.16, len: 0.35, notes: [45, null, 52, null, 48, null, 52, 51, 45, null, 52, null, 53, null, 52, 51] },
      { wave: 'sine', vol: 0.05, len: 0.05, notes: [93, 88, 93, 88, 93, 88, 93, 88] },
      { wave: 'sine', vol: 0.06, len: 1.2, every: 8, notes: [69, 68] }
    ]
  },
  // Chase: chugging distorted power chords and drums.
  chase: {
    bpm: 168, steps: 4,
    tracks: [
      { wave: 'sawtooth', vol: 0.09, len: 0.12, drive: true, chord: [0, 7, 12], notes: [40, 40, 40, 43, 40, 40, 46, 45] },
      { drum: 'kick', vol: 0.5, notes: [1, 0, 0, 1, 1, 0, 0, 0] },
      { drum: 'snare', vol: 0.25, notes: [0, 0, 1, 0, 0, 0, 1, 0] },
      { drum: 'hat', vol: 0.08, notes: [1, 1, 1, 1, 1, 1, 1, 1] }
    ]
  }
};

export class Sequencer {
  constructor(audio) {
    this.audio = audio;
    this.song = null;
    this.timer = null;
    this.step = 0;
    this.layers = {};
  }

  play(name) {
    if (this.song === name) return;
    this.stop();
    const song = SONGS[name];
    if (!song || !this.audio.ctx) return;
    this.song = name;
    this.step = 0;
    this.next = this.audio.now + 0.05;
    const tick = () => {
      const a = this.audio;
      if (!a.ctx) return;
      const stepLen = 60 / song.bpm / (song.steps / 4);
      while (this.next < a.now + 0.2) {
        if (a.ready) this.schedule(song, this.step, this.next - a.now, stepLen);
        this.next += stepLen;
        this.step++;
      }
    };
    tick();
    this.timer = setInterval(tick, 60);
  }

  schedule(song, step, offset, stepLen) {
    const a = this.audio;
    for (const track of song.tracks) {
      const every = track.every || 1;
      if (step % every) continue;
      const value = track.notes[Math.floor(step / every) % track.notes.length];
      if (!value) continue;
      if (track.drum) { this.drum(track.drum, offset, track.vol); continue; }
      const len = (track.len || 0.5) * stepLen * every;
      for (const interval of track.chord || [0]) {
        a.tone(track.wave, NOTE(value + interval), offset, len, track.vol, { bus: a.musicBus, cutoff: track.drive ? 1400 : undefined });
      }
    }
  }

  drum(kind, offset, vol) {
    const a = this.audio;
    if (kind === 'kick') a.tone('sine', 140, offset, 0.18, vol, { bus: a.musicBus, glideTo: 45 });
    if (kind === 'snare') a.noise(offset, 0.14, vol, { cutoff: 5000, highpass: 900, bus: a.musicBus });
    if (kind === 'hat') a.noise(offset, 0.03, vol, { cutoff: 12000, highpass: 7000, bus: a.musicBus });
  }

  stop() {
    clearInterval(this.timer);
    this.timer = null;
    this.song = null;
  }
}
