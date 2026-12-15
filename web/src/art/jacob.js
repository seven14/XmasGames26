// Jacob Shelfley, the book's shelf elf (and its Marley ghost).
//
// He goes the opposite way to everything else: the book decays, Jacob gets
// better. He starts as a flat paper cutout ('2d') and, from Stave Four on,
// becomes a lit, animated 3D character ('3d'). He ignores the decay dial on
// purpose: never pass him a Pen or a look.
//
//   drawJacob(ctx, x, y, size, { form: '2d', t, look: [dx, dy], flap })
//     x, y   his feet; size  his height in pixels
//     look   where his eyes point, -1..1 on each axis (follow a finger)
//     flap   0..1, how much the paper flutters (2d only)
//
// The 3D form lives in jacob3d.js. Its extra options are the pose fields:
// action ('idle' | 'goalie' | 'swat' | 'spin' | 'thumbs' | 'wave' | 'walk'),
// actionT (0..1 progress of a one-shot action), yaw, mask, still.

import { renderJacob } from './jacob3d.js';

const SKIN = '#f3c9a2', SUIT = '#2f6d4f', SUIT_DARK = '#1f4a36', HAT = '#b8323a', TRIM = '#fff6e2', BELT = '#3a2416', BUCKLE = '#ffd76a';

export function drawJacob(ctx, x, y, size, opts = {}) {
  if (opts.form === '3d') renderJacob(ctx, x, y, size, opts);
  else drawPaper(ctx, x, y, size, opts);
}

// Paper cutout: flat colours, a white paper border, a cast shadow, and a
// sway that pivots at the feet like a card leaning on a shelf.
function drawPaper(ctx, x, y, size, { t = 0, look = [0, 0], flap = 0.3 } = {}) {
  const s = size / 100;
  ctx.save();
  ctx.translate(x, y);
  // shadow on the shelf
  ctx.fillStyle = '#0000002e';
  ctx.beginPath(); ctx.ellipse(6 * s, 0, 26 * s, 4 * s, 0, 0, Math.PI * 2); ctx.fill();
  const sway = Math.sin(t * 1.7) * 0.025 * flap + Math.sin(t * 5.3) * 0.008 * flap;
  ctx.rotate(-0.06 + sway);
  // paper "thinness": squash a touch on the flap so he reads as flat card
  ctx.scale(1 - Math.abs(Math.sin(t * 0.9)) * 0.04 * flap, 1);
  ctx.scale(s, s);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const body = new Path2D();
  // legs
  body.rect(-11, -26, 8, 26); body.rect(3, -26, 8, 26);
  // tunic (zigzag hem)
  body.moveTo(-18, -24); body.lineTo(-12, -30); body.lineTo(-6, -24); body.lineTo(0, -30); body.lineTo(6, -24); body.lineTo(12, -30); body.lineTo(18, -24);
  body.lineTo(14, -58); body.lineTo(-14, -58); body.closePath();
  // arms
  body.rect(-24, -56, 9, 24); body.rect(15, -56, 9, 24);
  // head and hat
  body.moveTo(17, -72); body.arc(0, -72, 17, 0, Math.PI * 2);
  body.moveTo(-19, -82); body.lineTo(30, -110); body.lineTo(19, -82); body.closePath();
  // the paper border: a fat white stroke behind everything
  ctx.lineWidth = 9; ctx.strokeStyle = '#fffdf6'; ctx.stroke(body);
  ctx.lineWidth = 1; ctx.strokeStyle = '#00000022'; ctx.stroke(body);
  ctx.fillStyle = '#fffdf6'; ctx.fill(body);
  // legs, striped stockings
  for (const lx of [-11, 3]) {
    ctx.fillStyle = TRIM; ctx.fillRect(lx, -26, 8, 26);
    ctx.fillStyle = HAT; for (let k = 0; k < 4; k++) ctx.fillRect(lx, -24 + k * 6, 8, 3);
    ctx.fillStyle = BELT; ctx.beginPath(); ctx.ellipse(lx + 4 + (lx < 0 ? -3 : 3), -1, 7, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  }
  // tunic
  ctx.fillStyle = SUIT;
  ctx.beginPath(); ctx.moveTo(-18, -24); ctx.lineTo(-12, -30); ctx.lineTo(-6, -24); ctx.lineTo(0, -30); ctx.lineTo(6, -24); ctx.lineTo(12, -30); ctx.lineTo(18, -24);
  ctx.lineTo(14, -58); ctx.lineTo(-14, -58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = BELT; ctx.fillRect(-16, -40, 32, 5);
  ctx.fillStyle = BUCKLE; ctx.fillRect(-4, -41, 8, 7); ctx.fillStyle = BELT; ctx.fillRect(-2, -39, 4, 3);
  // arms and mittens
  ctx.fillStyle = SUIT_DARK; ctx.fillRect(-24, -56, 9, 20); ctx.fillRect(15, -56, 9, 20);
  ctx.fillStyle = HAT; ctx.beginPath(); ctx.arc(-19.5, -33, 5, 0, Math.PI * 2); ctx.arc(19.5, -33, 5, 0, Math.PI * 2); ctx.fill();
  // collar
  ctx.fillStyle = TRIM;
  ctx.beginPath(); for (let k = 0; k < 6; k++) { const a = -14 + k * 5.6; ctx.moveTo(a, -58); ctx.lineTo(a + 2.8, -52); ctx.lineTo(a + 5.6, -58); } ctx.fill();
  // face
  ctx.fillStyle = SKIN; ctx.beginPath(); ctx.arc(0, -72, 16, 0, Math.PI * 2); ctx.fill();
  // ears
  ctx.beginPath(); ctx.moveTo(-15, -74); ctx.lineTo(-25, -80); ctx.lineTo(-14, -68); ctx.fill();
  ctx.beginPath(); ctx.moveTo(15, -74); ctx.lineTo(25, -80); ctx.lineTo(14, -68); ctx.fill();
  // cheeks
  ctx.fillStyle = '#e8927c80'; ctx.beginPath(); ctx.arc(-9, -66, 3.5, 0, Math.PI * 2); ctx.arc(9, -66, 3.5, 0, Math.PI * 2); ctx.fill();
  // eyes that follow (painted-on pupils sliding inside painted-on whites)
  const [lx, ly] = [Math.max(-1, Math.min(1, look[0] || 0)), Math.max(-1, Math.min(1, look[1] || 0))];
  const blink = (t % 4.3) < 0.12;
  for (const ex of [-6, 6]) {
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(ex, -74, 4.2, blink ? 0.6 : 4.6, 0, 0, Math.PI * 2); ctx.fill();
    if (!blink) { ctx.fillStyle = '#1c1420'; ctx.beginPath(); ctx.arc(ex + lx * 2, -74 + ly * 2.4, 2.1, 0, Math.PI * 2); ctx.fill(); }
  }
  // a small, knowing smile
  ctx.strokeStyle = '#7a3b2c'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(1, -67, 5, 0.25, Math.PI - 0.6); ctx.stroke();
  // hat
  ctx.fillStyle = HAT;
  ctx.beginPath(); ctx.moveTo(-19, -82); ctx.quadraticCurveTo(8, -104, 30, -110); ctx.lineTo(19, -82); ctx.closePath(); ctx.fill();
  ctx.fillStyle = TRIM; ctx.fillRect(-20, -86, 40, 6);
  ctx.beginPath(); ctx.arc(30, -110, 4.5, 0, Math.PI * 2); ctx.fill();
  // fold crease: he has been in a drawer
  ctx.strokeStyle = '#00000014'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(-26, -48); ctx.lineTo(26, -44); ctx.stroke();
  ctx.restore();
}
