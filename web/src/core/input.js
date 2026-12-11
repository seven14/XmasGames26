// Unified input for phones (touch + motion sensors) and desktop (keys + mouse).
// Based on the EULA game's SensorBridge.
//
//   const input = new XInput({ target: canvas });
//   startButton.onclick = () => { input.requestSensors(); ... }  // inside the gesture
//   input.axis()        -> { x, y } in -1..1 from WASD/arrows, else tilt
//   input.held('sprint'), input.held('crouch')
//   input.pointer       -> { x, y (0..1 in target), down, type } or null
//   input.tilt          -> { pitch, roll } smoothed degrees, or null
//   input.on('shake' | 'rotation' | 'zoom' | 'action', fn)
//
// iOS needs DeviceOrientationEvent.requestPermission() from a user gesture.
// Android grants it without asking. Every sensor use must have a manual
// fallback (buttons, sliders or keys), because permission can be denied.

const ACTIONS = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], crouch: ['KeyC', 'ControlLeft'],
  action: ['Space', 'Enter'], pause: ['Escape', 'KeyP']
};

export class XInput extends EventTarget {
  constructor({ target = window, actions = ACTIONS } = {}) {
    super();
    this.target = target;
    this.actions = actions;
    this.keys = new Set();
    this.virtual = new Set(); // on-screen buttons call press()/release()
    this.pointer = null;
    this.tilt = null;
    this.permission = 'idle';
    this.lastShake = -1e9;
    this.abort = new AbortController();
    const opts = { signal: this.abort.signal };
    const passive = { signal: this.abort.signal, passive: true };

    window.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!e.repeat && this.actions.action.includes(e.code)) this.emit('action');
      this.keys.add(e.code);
    }, opts);
    window.addEventListener('keyup', e => this.keys.delete(e.code), opts);
    window.addEventListener('blur', () => this.reset(), opts);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); }, opts);

    const point = e => {
      const el = this.target === window ? document.documentElement : this.target;
      const r = el.getBoundingClientRect();
      this.pointer = {
        x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
        y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
        down: e.type === 'pointerdown' ? true : e.type === 'pointerup' ? false : (this.pointer?.down ?? false),
        type: e.pointerType
      };
    };
    for (const name of ['pointerenter', 'pointermove', 'pointerdown', 'pointerup']) this.target.addEventListener(name, point, passive);
    this.target.addEventListener('pointerleave', e => { if (e.pointerType !== 'touch') this.pointer = null; }, passive);
    this.target.addEventListener('pointercancel', () => { this.pointer = null; }, passive);

    this.landscapeQuery = matchMedia('(orientation: landscape)');
    this.landscapeQuery.addEventListener('change', () => { this.tilt = null; this.previous = null; this.emit('rotation'); }, opts);
    window.visualViewport?.addEventListener('resize', () => this.emit('zoom'), opts);
  }

  emit(name) { this.dispatchEvent(new Event(name)); }
  on(name, fn, options) { this.addEventListener(name, fn, options); return this; }

  get landscape() { return this.landscapeQuery.matches; }
  get zoom() { return window.visualViewport?.scale || 1; }

  held(action) {
    if (this.virtual.has(action)) return true;
    return (this.actions[action] || []).some(code => this.keys.has(code));
  }
  press(action) { this.virtual.add(action); if (action === 'action') this.emit('action'); }
  release(action) { this.virtual.delete(action); }

  axis() {
    const x = (this.held('right') ? 1 : 0) - (this.held('left') ? 1 : 0);
    const y = (this.held('down') ? 1 : 0) - (this.held('up') ? 1 : 0);
    if (x || y) return { x, y, source: 'keys' };
    if (this.tilt) {
      return {
        x: Math.max(-1, Math.min(1, this.tilt.roll / 25)),
        y: Math.max(-1, Math.min(1, (this.tilt.pitch - 35) / 25)),
        source: 'tilt'
      };
    }
    return { x: 0, y: 0, source: 'none' };
  }

  reset() { this.keys.clear(); this.virtual.clear(); if (this.pointer) this.pointer.down = false; }

  // Call synchronously from a tap/click. Do not await before calling.
  requestSensors() {
    if (this.permission !== 'idle') return Promise.resolve(this.permission);
    this.permission = 'pending';
    const DOE = window.DeviceOrientationEvent;
    let request;
    try {
      request = typeof DOE?.requestPermission === 'function'
        ? DOE.requestPermission()
        : Promise.resolve(DOE ? 'granted' : 'unavailable');
    } catch (_) {
      request = Promise.resolve('denied');
    }
    return Promise.resolve(request).then(r => this.activate(r), () => this.activate('denied'));
  }

  activate(permission) {
    this.permission = permission;
    if (permission !== 'granted') return permission;
    window.addEventListener('deviceorientation', ({ beta, gamma }) => {
      if (!Number.isFinite(beta) || !Number.isFinite(gamma)) return;
      const now = performance.now();
      const prev = this.previous;
      this.previous = { beta, gamma, time: now };
      const db = prev ? ((beta - prev.beta + 540) % 360) - 180 : 0;
      if (prev && now - prev.time < 220 && now - this.lastShake > 650 && Math.hypot(db, gamma - prev.gamma) > 12) {
        this.lastShake = now;
        this.emit('shake');
      }
      const angle = screen.orientation?.angle ?? window.orientation ?? 90;
      const dir = angle === 270 || angle === -90 ? -1 : 1;
      const pitch = this.landscape ? -gamma * dir : beta;
      const roll = this.landscape ? beta * dir : gamma;
      const old = this.tilt;
      this.tilt = {
        pitch: old ? old.pitch * 0.76 + pitch * 0.24 : pitch,
        roll: old ? old.roll * 0.76 + roll * 0.24 : roll,
        time: now
      };
    }, { passive: true, signal: this.abort.signal });
    return permission;
  }

  dispose() { this.abort.abort(); this.reset(); }
}
