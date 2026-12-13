// Floating virtual thumb stick for touch movement, shared by the games.
// Same feel as Santa's Coming: put a thumb down and the stick appears under
// it; drag to move; lift to stop. A faint resting stick shows where to put
// the thumb before the first touch.
//
//   const stick = new TouchStick({ area: canvas, layer: stage });
//   stick.x, stick.y   -> -1..1 (y is +1 when pulled toward the player)
//   stick.active       -> a thumb is on it
//   stick.enabled = false while paused; stick.reset() after a scare etc.
//
// Only touch and pen start the stick; the mouse is left to each game.

const CSS = `
.xg-stick{position:absolute;width:112px;height:112px;margin:-56px 0 0 -56px;border-radius:50%;
  border:2px solid #f3e4ceb0;background:radial-gradient(circle,#0000 46%,#e3bf7726 47%,#120c1480 64%);
  display:grid;place-items:center;pointer-events:none;z-index:3}
.xg-stick[data-resting]{opacity:.55}
.xg-stick[hidden]{display:none}
.xg-stick b{width:42px;height:42px;border-radius:50%;background:#e3bf77d9;border:2px solid #fff4dd;
  box-shadow:0 2px 6px #0009}
.xg-stick small{position:absolute;bottom:-22px;font:700 12px/1 system-ui,sans-serif;color:#f3e4ce;
  text-shadow:0 1px 3px #000,0 0 8px #000;white-space:nowrap}`;

export class TouchStick {
  constructor({ area, layer = area.parentElement, radius = 46, label = 'Move', rest = { left: 84, bottom: 150 } } = {}) {
    this.area = area;
    this.radius = radius;
    this.rest = rest;
    this.x = 0; this.y = 0;
    this.id = null;
    this.enabled = true;
    if (!document.getElementById('xg-stick-css')) {
      const style = document.createElement('style');
      style.id = 'xg-stick-css';
      style.textContent = CSS;
      document.head.append(style);
    }
    this.el = document.createElement('div');
    this.el.className = 'xg-stick';
    this.el.setAttribute('aria-hidden', 'true');
    this.el.innerHTML = `<b></b><small>${label}</small>`;
    this.nub = this.el.firstChild;
    layer.append(this.el);
    this.abort = new AbortController();
    const opts = { signal: this.abort.signal };
    const touchy = e => e.pointerType === 'touch' || e.pointerType === 'pen';

    area.addEventListener('pointerdown', e => {
      if (!this.enabled || !touchy(e)) return;
      // A new thumb always takes the stick over: Android can drop the old
      // finger's pointerup, and a stick bound to a ghost finger freezes.
      this.grab(e);
    }, opts);
    area.addEventListener('pointermove', e => {
      if (!this.enabled || !touchy(e)) return;
      if (this.id === null) this.grab(e);   // its pointerdown never reached us
      if (e.pointerId === this.id) this.drag(e);
    }, opts);
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      area.addEventListener(name, e => { if (e.pointerId === this.id) this.reset(); }, opts);
    }
    for (const name of ['blur', 'fullscreenchange', 'webkitfullscreenchange']) {
      (name === 'blur' ? window : document).addEventListener(name, () => this.reset(), opts);
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); }, opts);
    this.reset();
  }

  get active() { return this.id !== null; }

  grab(e) {
    try { this.area.setPointerCapture(e.pointerId); } catch (_) {}
    const r = this.el.parentElement.getBoundingClientRect();
    this.id = e.pointerId;
    this.cx = e.clientX; this.cy = e.clientY;
    this.x = 0; this.y = 0;
    this.el.style.left = (e.clientX - r.left) + 'px';
    this.el.style.top = (e.clientY - r.top) + 'px';
    this.el.removeAttribute('data-resting');
    this.nub.style.transform = 'none';
  }

  drag(e) {
    const dx = (e.clientX - this.cx) / this.radius, dy = (e.clientY - this.cy) / this.radius;
    const k = Math.max(1, Math.hypot(dx, dy));
    this.x = dx / k; this.y = dy / k;
    this.nub.style.transform = `translate(${this.x * this.radius * 0.9}px,${this.y * this.radius * 0.9}px)`;
  }

  // Back to the resting spot (bottom left), thumb released.
  reset() {
    this.id = null;
    this.x = 0; this.y = 0;
    this.el.style.left = `calc(${this.rest.left}px + env(safe-area-inset-left))`;
    this.el.style.top = `calc(100% - ${this.rest.bottom}px - env(safe-area-inset-bottom))`;
    this.el.setAttribute('data-resting', '');
    this.nub.style.transform = 'none';
  }

  show(on) { this.el.hidden = !on; if (!on) this.reset(); this.enabled = on; }

  dispose() { this.abort.abort(); this.el.remove(); }
}
