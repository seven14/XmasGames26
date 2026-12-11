// The home-screen icon, drawn in code (no image files in this repo).
//
// iconPixels(size) paints a glass bauble on the book's forest green into an
// RGBA buffer, with 4x4 supersampling for smooth edges. iconPNG(size) wraps
// that in a PNG. The Worker serves it at /icons/<size>.png for the web app
// manifest and the iPhone apple-touch-icon; it runs anywhere that has
// CompressionStream (Workers, browsers, Node 18+).

export const ICON_SIZES = [180, 192, 512];

const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const FOREST = hex('#183c34'), FOREST_DEEP = hex('#0d231d'), GOLD = hex('#e3bf77'), GOLD_DARK = hex('#a9803b');
const BAUBLE = hex('#c8323a'), BAUBLE_DARK = hex('#7c1720'), WHITE = [255, 250, 240];
const SNOW = [[0.16, 0.2, 0.018], [0.82, 0.16, 0.014], [0.12, 0.62, 0.012], [0.88, 0.7, 0.016], [0.3, 0.9, 0.012], [0.74, 0.92, 0.013], [0.62, 0.08, 0.01]];

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// Colour at one point of the unit square (0..1, y down).
function paint(x, y) {
  const cx = 0.5, cy = 0.57, r = 0.3;
  const d = Math.hypot(x - 0.5, y - 0.5);
  let c = mix(FOREST, FOREST_DEEP, Math.min(1, d / 0.75));
  for (const [sx, sy, sr] of SNOW) if (Math.hypot(x - sx, y - sy) < sr) c = WHITE;
  // Hanging hook: a gold ring.
  const hook = Math.hypot(x - cx, y - 0.2);
  if (hook > 0.032 && hook < 0.05) c = GOLD;
  // Cap.
  if (x > 0.42 && x < 0.58 && y > 0.235 && y < 0.3) c = (Math.floor((x - 0.42) / 0.02) % 2) ? GOLD_DARK : GOLD;
  // The bauble: shaded sphere with a gold band of diamonds and a highlight.
  const bd = Math.hypot(x - cx, y - cy);
  if (bd < r) {
    const shade = Math.min(1, Math.hypot(x - (cx - 0.1), y - (cy - 0.1)) / (r * 1.5));
    c = mix(BAUBLE, BAUBLE_DARK, shade);
    const band = Math.abs(y - cy);
    if (band < 0.05) {
      c = mix(GOLD, GOLD_DARK, shade * 0.8);
      const u = ((x - cx + 1) / 0.06) % 1, v = band / 0.05;
      if (Math.abs(u - 0.5) * 2 + v < 0.7) c = mix(BAUBLE_DARK, BAUBLE, 0.3);
    } else if (band < 0.058) c = GOLD_DARK;
    const hl = Math.hypot((x - (cx - 0.12)) / 0.07, (y - (cy - 0.13)) / 0.045);
    if (hl < 1) c = mix(c, WHITE, 0.55 * (1 - hl * hl));
  }
  return c;
}

export function iconPixels(size) {
  const out = new Uint8Array(size * size * 4);
  const n = 4;
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const c = paint((px + (i + 0.5) / n) / size, (py + (j + 0.5) / n) / size);
      r += c[0]; g += c[1]; b += c[2];
    }
    const o = (py * size + px) * 4, k = n * n;
    out[o] = Math.round(r / k); out[o + 1] = Math.round(g / k); out[o + 2] = Math.round(b / k); out[o + 3] = 255;
  }
  return out;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = new Uint8Array(12 + data.length), view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
async function zlib(data) {
  const stream = new Blob([data]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function iconPNG(size) {
  const px = iconPixels(size);
  const raw = new Uint8Array(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; raw.set(px.subarray(y * size * 4, (y + 1) * size * 4), y * (size * 4 + 1) + 1); }
  const ihdr = new Uint8Array(13), v = new DataView(ihdr.buffer);
  v.setUint32(0, size); v.setUint32(4, size); ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', await zlib(raw)), chunk('IEND', new Uint8Array(0))];
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
