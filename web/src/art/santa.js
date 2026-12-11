// Procedural Santa puppet, shared by every game that needs Santa.
//
// A vintage printed-cutout Santa on brass rivets, redrawn in code from the
// Santa After Hours demo (no atlas images). The rig keeps the demo's joint
// layout and proportions so its walk cycle, emotes and scare close-up work
// unchanged: the body origin is the neck line, feet land 1023 units below,
// the head rotates on the brass rivet at the base of the beard.
//
// Expressions (same as the demo's face atlas):
//   patrol  small open smile
//   alert   lowered eyebrows and a tight scowl
//   chase   wide toothy grin, one eye wider
//   scare   bulging eyes, teeth and tongue
//
//   const santa = new SantaPuppet(pen);
//   santa.draw({ x, y, scale, phase, effort, facing, look, expression, dance, scaring, shades });
//   santa.head(x, y, scale, 'scare');     // cameo use in other games

export const EXPRESSIONS = ['patrol', 'alert', 'chase', 'scare'];
export const RIG = { height: 1510, groundOffset: 1023, headScale: 0.87 };

const THIGH = 235, SHIN = 207, STANCE = 0.6, REACH = 106;

export function footfall(phase) {
  const cycle = ((phase % 1) + 1) % 1;
  if (cycle < STANCE) return { x: REACH * (1 - 2 * cycle / STANCE), lift: 0, pitch: 0 };
  const swing = (cycle - STANCE) / (1 - STANCE);
  const ease = swing * swing * (3 - 2 * swing);
  const lift = Math.sin(Math.PI * swing);
  return { x: REACH * (2 * ease - 1), lift: 119 * lift, pitch: 0.34 * Math.sin(2 * Math.PI * swing) * lift };
}

// Santa's dance moves. The Credits dance them on the beat and Santa After
// Hours uses them as his emotes, so both come from this one list.
// dancePose(index, age): index into DANCES, age in bars (one sway per bar).
export const DANCES = [
  { name: 'Sleigh Shuffle' },
  { name: 'Chimney Punch' },
  { name: 'Reindeer Hop' },
  { name: 'Bass Drop Sway' }  // the original credits move: one mitten up, relaxed sway
];
export const EMOTES = DANCES.map(d => d.name);
// The order the Credits run through them, one move every MOVE_BARS bars.
export const ROUTINE = [3, 0, 1, 2];
export const MOVE_BARS = 4;

export function routineMove(age) {
  return ROUTINE[Math.floor(Math.max(0, age) / MOVE_BARS) % ROUTINE.length];
}

export function dancePose(index, age) {
  index = ((index % DANCES.length) + DANCES.length) % DANCES.length;
  const t = age * Math.PI * 4;
  const wave = Math.sin(t / 2);
  const beat = Math.sin(t);
  if (index === 3) {
    const dip = (1 - Math.cos(t)) * 0.5;
    const feet = [-1, 1].map(side => ({ x: side * 70, lift: 0, pitch: 0 }));
    return { feet, sway: 40 * wave, jump: -14 * dip, nod: 0.08 * wave,
      shoulder: [2.45 + 0.14 * wave, -0.55 + 0.14 * wave], elbow: [-0.25 - 0.15 * beat, 0.45 + 0.10 * wave] };
  }
  const feet = [-1, 1].map(side => ({
    x: side * 35 + 65 * wave,
    lift: Math.max(0, side * beat) * (index === 0 ? 75 : 52),
    pitch: side * 0.16 * beat
  }));
  if (index === 0) return { feet, sway: 70 * wave, jump: 0, nod: 0.10 * wave,
    shoulder: [0.90 + 0.36 * wave, -0.90 + 0.36 * wave], elbow: [-0.65 - 0.30 * beat, 0.65 - 0.30 * beat] };
  if (index === 1) return { feet, sway: 46 * wave, jump: 0, nod: -0.12 * wave,
    shoulder: [1.05 + 0.74 * wave, -1.05 + 0.74 * wave], elbow: [-0.90 + 0.44 * wave, 0.90 + 0.44 * wave] };
  return { feet, sway: 30 * wave, jump: 95 * Math.max(0, beat), nod: 0.14 * wave,
    shoulder: [2.04 + 0.31 * wave, -2.04 + 0.31 * wave], elbow: [-0.75 - 0.35 * beat, 0.75 + 0.35 * beat] };
}

export class SantaPuppet {
  constructor(pen) {
    this.pen = pen;
    this.scale = 1;
  }

  get ctx() { return this.pen.ctx; }
  get pal() { return this.pen.pal; }

  joint(x, y, angle, draw) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    draw();
    ctx.restore();
  }

  // ---- parts -----------------------------------------------------------
  roundRect(x0, y0, x1, y1, r, key) {
    const k = r * 0.45;
    this.pen.blob([
      [x0 + k, y0], [x1 - k, y0], [x1, y0 + k], [x1, y1 - k], [x1 - k, y1], [x0 + k, y1], [x0, y1 - k], [x0, y0 + k]
    ], key, this.scale);
  }

  coat() {
    const p = this.pen, pal = this.pal, s = this.scale;
    p.blob([[-150, -92], [150, -92], [215, -40], [236, 200], [255, 405], [0, 418], [-255, 405], [-236, 200], [-215, -40]], 11, s);
    p.paint(pal.red, { shade: pal.redDark, scale: s, light: [-0.4, -1], extent: 300 });
    // center fur placket
    if (p.detail(12)) { this.roundRect(-30, -60, 30, 405, 20, 12); p.paint(pal.fur, { shade: pal.furShade, scale: s, width: 4 }); }
    // fur hem
    p.blob([[-262, 360], [0, 372], [262, 360], [266, 420], [0, 432], [-266, 420]], 13, s);
    p.paint(pal.fur, { shade: pal.furShade, scale: s, width: 5 });
    // belt and buckle
    this.roundRect(-238, 225, 238, 282, 8, 14);
    p.paint(pal.belt, { scale: s, width: 3 });
    this.roundRect(-46, 214, 46, 292, 10, 15);
    p.paint(pal.brass, { shade: '#8a6420', scale: s, width: 4 });
    this.roundRect(-24, 236, 24, 270, 6, 16);
    p.paint(pal.belt, { scale: s, outline: false });
  }

  sleeve(i) {
    const p = this.pen;
    this.roundRect(-58, -48, 58, 222, 40, 20 + i);
    p.paint(this.pal.red, { shade: this.pal.redDark, scale: this.scale, light: [i ? 1 : -1, 0], extent: 60 });
  }

  forearm(i) {
    const p = this.pen;
    this.roundRect(-50, -36, 50, 160, 34, 22 + i);
    p.paint(this.pal.red, { shade: this.pal.redDark, scale: this.scale, light: [i ? 1 : -1, 0], extent: 50 });
    p.ellipse(0, 162, 64, 34, 24 + i, this.scale);
    p.paint(this.pal.fur, { shade: this.pal.furShade, scale: this.scale, width: 4 });
  }

  mitten(i) {
    const p = this.pen;
    p.ellipse(i ? 34 : -34, 46, 26, 40, 26 + i, this.scale, i ? -0.5 : 0.5);
    p.paint(this.pal.mitten, { scale: this.scale, width: 3 });
    p.ellipse(0, 78, 56, 76, 28 + i, this.scale);
    p.paint(this.pal.mitten, { shade: '#000', scale: this.scale, width: 3 });
  }

  thigh(i) {
    this.roundRect(-64, -50, 64, 270, 44, 30 + i);
    this.pen.paint(this.pal.red, { shade: this.pal.redDark, scale: this.scale, light: [1, 0], extent: 64 });
  }

  shin(i) {
    this.roundRect(-54, -40, 54, 236, 38, 32 + i);
    this.pen.paint(this.pal.red, { shade: this.pal.redDark, scale: this.scale, light: [1, 0], extent: 54 });
  }

  boot(i) {
    const p = this.pen;
    // positive x is forward: the toe points +x
    p.blob([[-66, -40], [64, -40], [70, 150], [150, 196], [168, 250], [150, 284], [-78, 284], [-84, 220], [-70, 150]], 34 + i, this.scale);
    p.paint(this.pal.boot, { shade: '#000', scale: this.scale, width: 4 });
    p.ellipse(0, -26, 80, 34, 36 + i, this.scale);
    p.paint(this.pal.fur, { shade: this.pal.furShade, scale: this.scale, width: 4 });
  }

  // ---- head ------------------------------------------------------------
  // Pivot (0,0) is the brass rivet. Units are pre-headScale.
  drawHead(expression = 'patrol', { blink = false, shades = false } = {}) {
    const p = this.pen, pal = this.pal, s = this.scale * RIG.headScale;
    const ctx = this.ctx;
    // hat: crown above the band, tail drooping down the viewer's left
    p.blob([[-185, -455], [-150, -560], [-40, -625], [90, -612], [170, -540], [186, -455]], 39, s);
    p.paint(pal.red, { shade: pal.redDark, scale: s, light: [1, -1], extent: 260 });
    p.blob([[-60, -615], [-170, -560], [-232, -420], [-246, -250], [-222, -120], [-182, -128], [-176, -300], [-150, -440], [-60, -520]], 40, s);
    p.paint(pal.red, { shade: pal.redDark, scale: s, light: [1, -1], extent: 260 });
    // scalloped beard
    const scallops = [];
    for (let i = 0; i <= 14; i++) {
      const a = Math.PI * (0.98 - i / 14 * 0.96);
      scallops.push([Math.cos(a) * 205, -250 + Math.sin(a) * 300]);
    }
    scallops.forEach(([x, y], i) => {
      p.ellipse(x, y, 52, 50, 100 + i, s);
      p.paint(pal.fur, { shade: pal.furShade, scale: s, width: 4, extent: 50 });
    });
    p.blob([[-200, -300], [0, -330], [200, -300], [195, -150], [130, 10], [0, 50], [-130, 10], [-195, -150]], 41, s);
    p.paint(pal.fur, { outline: false, scale: s });
    if (p.detail(42)) {
      ctx.save();
      for (let i = 0; i < 9; i++) {
        const x = -120 + (i % 3) * 120 + (i > 5 ? 0 : 20), y = -150 + Math.floor(i / 3) * 70;
        ctx.beginPath();
        ctx.arc(x, y, 24, 0.2 + i, 3.6 + i);
        p.stroke(pal.furShade, 4);
      }
      ctx.restore();
    }
    // face
    p.ellipse(0, -305, 152, 140, 43, s);
    p.paint(pal.skin, { shade: pal.skinShade, scale: s, width: 5, extent: 130 });
    // cheeks
    for (const side of [-1, 1]) {
      p.ellipse(side * 92, -255, 44, 34, 44 + side, s);
      p.paint(pal.cheek, { outline: false, scale: s });
    }
    if (p.detail(45)) { // forehead creases
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(-60, -392 + i * 12);
        ctx.quadraticCurveTo(0, -400 + i * 12 + (expression === 'alert' ? 8 : 0), 60, -392 + i * 12);
        p.stroke(pal.skinShade, 3);
      }
    }
    this.eyes(expression, blink, s);
    this.brows(expression, s);
    if (shades) this.shades(s);
    // nose
    p.ellipse(0, -262, 36, 30, 46, s);
    p.paint(pal.nose, { shade: '#a83a34', scale: s, width: 4, extent: 30 });
    this.mouth(expression, s);
    // mustache
    for (const side of [-1, 1]) {
      p.blob([[0, -238], [side * 60, -245], [side * 130, -230], [side * 165, -262], [side * 150, -210], [side * 90, -190], [side * 20, -200]], 47 + side, s);
      p.paint(pal.fur, { shade: pal.furShade, scale: s, width: 4, extent: 60 });
    }
    // fur band and hat crown
    p.blob([[-178, -470], [0, -488], [178, -470], [186, -410], [0, -398], [-186, -410]], 49, s);
    p.paint(pal.fur, { shade: pal.furShade, scale: s, width: 5, extent: 40 });
    // brass rivet
    p.ellipse(0, -30, 18, 18, 50, s);
    p.paint(pal.brass, { shade: '#8a6420', scale: s, width: 3, extent: 18 });
  }

  eyes(expression, blink, s) {
    const p = this.pen, pal = this.pal, ctx = this.ctx;
    for (const side of [-1, 1]) {
      const x = side * 58, y = -312;
      if (blink && expression !== 'scare') {
        ctx.beginPath(); ctx.moveTo(x - 22, y); ctx.quadraticCurveTo(x, y + 10, x + 22, y);
        p.stroke(pal.outline, 5);
        continue;
      }
      let rx = 24, ry = 15, iris = 11;
      if (expression === 'alert') { ry = 9; }
      if (expression === 'chase' && side === 1) { rx = 30; ry = 28; iris = 12; }
      if (expression === 'scare') { rx = 36; ry = 36; iris = 9; }
      p.ellipse(x, y, rx, ry, 60 + side, s);
      p.paint(pal.eyeWhite, { scale: s, width: 3 });
      p.ellipse(x, y + (expression === 'scare' ? 2 : 1), iris, Math.min(iris, ry), 62 + side, s);
      p.paint(pal.eye, { outline: false, scale: s });
      ctx.beginPath(); ctx.arc(x, y + 1, iris * 0.45, 0, Math.PI * 2); ctx.fillStyle = '#000'; ctx.fill();
      if (p.look.shading) { ctx.beginPath(); ctx.arc(x - 4, y - 4, 3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); }
    }
  }

  // Party sunglasses (the Credits afterparty). Dark lenses, light rim, so they
  // read on any background and in grayscale.
  shades(s) {
    const p = this.pen, ctx = this.ctx;
    for (const side of [-1, 1]) {
      p.blob([[side * 18, -340], [side * 100, -344], [side * 96, -300], [side * 66, -284], [side * 24, -296]], 70 + side, s);
      p.paint('#0d0f14', { outline: false, scale: s });
      ctx.lineWidth = 7; ctx.strokeStyle = '#f6efdc'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(side * 76, -330); ctx.lineTo(side * 52, -306);
      ctx.lineWidth = 6; ctx.strokeStyle = '#ffffff55'; ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(-20, -330); ctx.quadraticCurveTo(0, -342, 20, -330);
    ctx.lineWidth = 10; ctx.strokeStyle = '#0d0f14'; ctx.stroke();
  }

  brows(expression, s) {
    const p = this.pen;
    for (const side of [-1, 1]) {
      const x = side * 62;
      let inner = -350, outer = -356;
      if (expression === 'alert') { inner = -326; outer = -366; }
      if (expression === 'chase') { inner = side === 1 ? -372 : -338; outer = side === 1 ? -366 : -350; }
      if (expression === 'scare') { inner = -380; outer = -372; }
      p.blob([[side * 10, inner], [x, inner - 18 + (outer - inner) / 2], [side * 120, outer], [side * 110, outer + 18], [x, inner + 10 + (outer - inner) / 2], [side * 12, inner + 16]], 70 + side, s);
      p.paint(p.pal.brow, { shade: p.pal.furShade, scale: s, width: 3 });
    }
  }

  mouth(expression, s) {
    const p = this.pen, pal = this.pal, ctx = this.ctx;
    if (expression === 'patrol') {
      p.blob([[-40, -180], [0, -174], [40, -180], [26, -150], [0, -142], [-26, -150]], 80, s);
      p.paint(pal.mouth, { scale: s, width: 3 });
      p.ellipse(0, -154, 18, 8, 81, s);
      p.paint(pal.tongue, { outline: false, scale: s });
    } else if (expression === 'alert') {
      ctx.beginPath(); ctx.moveTo(-58, -154); ctx.quadraticCurveTo(0, -187, 58, -154);
      p.stroke(pal.mouth, 10);
    } else if (expression === 'chase') {
      p.blob([[-110, -188], [0, -178], [110, -188], [80, -122], [0, -100], [-80, -122]], 82, s);
      p.paint(pal.mouth, { scale: s, width: 4 });
      p.blob([[-98, -184], [0, -176], [98, -184], [86, -150], [0, -142], [-86, -150]], 83, s);
      p.paint(pal.teeth, { scale: s, width: 2 });
      if (p.detail(84)) for (let x = -70; x <= 70; x += 23) {
        ctx.beginPath(); ctx.moveTo(x, -180); ctx.lineTo(x, -146); p.stroke('#b8ab90', 2);
      }
    } else {
      p.ellipse(0, -132, 70, 92, 85, s);
      p.paint(pal.mouth, { scale: s, width: 5 });
      p.ellipse(0, -86, 46, 34, 86, s);
      p.paint(pal.tongue, { outline: false, scale: s });
      p.blob([[-60, -196], [60, -196], [52, -172], [-52, -172]], 87, s);
      p.paint(pal.teeth, { scale: s, width: 2 });
      p.blob([[-46, -58], [46, -58], [56, -78], [-56, -78]], 88, s);
      p.paint(pal.teeth, { scale: s, width: 2 });
    }
  }

  // ---- whole puppet ------------------------------------------------------
  leg(i, foot, bob, motion, scaring) {
    const side = i * 2 - 1;
    const x = (foot.x - side * 38) * motion;
    const y = 402 - bob - foot.lift * motion;
    const distance = Math.min(Math.hypot(x, y), THIGH + SHIN - 1);
    const hipBend = Math.acos((THIGH ** 2 + distance ** 2 - SHIN ** 2) / (2 * THIGH * distance));
    const kneeBend = Math.PI - Math.acos((THIGH ** 2 + SHIN ** 2 - distance ** 2) / (2 * THIGH * SHIN));
    const hipAngle = -Math.atan2(x, y) - hipBend;
    this.joint(side * 153 + x, 347 + y, foot.pitch * motion, () => this.boot(i));
    this.joint(side * 153, 347, hipAngle, () => {
      this.thigh(i);
      this.joint(0, THIGH, kneeBend, () => this.shin(i));
    });
  }

  draw({ x = 0, y = 0, scale = 1, phase = 0, effort = 0, facing = 1, look = 0,
         expression = 'patrol', dance = null, scaring = false, blink = false, shades = false } = {}) {
    const ctx = this.ctx;
    this.scale = scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale * (scaring || dance ? 1 : facing), scale);
    const motion = scaring ? 0 : dance ? 1 : effort;
    const bob = -18 * motion * Math.sin(2 * Math.PI * phase) ** 2;
    const feet = dance ? dance.feet : [footfall(phase), footfall(phase + 0.5)];
    ctx.translate(dance?.sway ?? 0, bob - (dance?.jump ?? 0));
    const order = feet[0].lift > feet[1].lift ? [0, 1] : [1, 0];
    for (const i of order) this.leg(i, feet[i], bob, motion, scaring);
    this.coat();
    for (let i = 1; i >= 0; i--) {
      const side = i * 2 - 1;
      const armDrive = Math.cos(2 * Math.PI * (phase + (1 - i) * 0.5 - 0.045)) * motion;
      const shoulder = dance ? dance.shoulder[i] : scaring ? -side * 1.12 : -side * 0.10 - 0.59 * armDrive;
      const elbow = dance ? dance.elbow[i] : scaring ? -side * 0.63 : -0.53 - 0.30 * armDrive;
      this.joint(i === 0 ? -177 : 171, 3, shoulder, () => {
        this.sleeve(i);
        this.joint(-side * 10, 192, elbow, () => {
          this.forearm(i);
          this.joint(0, 166, scaring ? side * 0.13 : 0.12 * armDrive, () => this.mitten(i));
        });
      });
    }
    this.joint(0, -11, dance?.nod ?? look, () => {
      ctx.scale(RIG.headScale, RIG.headScale);
      this.drawHead(expression, { blink, shades });
    });
    ctx.restore();
  }

  // Head only, for cameos. (x, y) is the brass rivet.
  head(x, y, scale, expression = 'patrol', { tilt = 0, blink = false } = {}) {
    const ctx = this.ctx;
    this.scale = scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    ctx.scale(scale * RIG.headScale, scale * RIG.headScale);
    this.drawHead(expression, { blink });
    ctx.restore();
  }
}
