// The ornament's design data, with no drawing: shared by ornament.js (the
// art), the table rules and the Room, which can't load canvas code.
//
//   design = { shape, color, pattern, accent, strokes? }

export const FREE_DRAW = 'Free Draw';

export const traits = {
  shape:['Sphere','Star','Snowflake','Bell'],
  color:['Red','Gold','Blue','Emerald','Purple'],
  pattern:['Stripes','Polka Dots','Zig-Zag','Solid'],
  accent:['None','Bow','Glitter','Holly']
};
export const colorMarks = {
  Red:{name:'Circle',glyph:'●'}, Gold:{name:'Diamond',glyph:'◆'},
  Blue:{name:'Square',glyph:'■'}, Emerald:{name:'Triangle',glyph:'▲'},
  Purple:{name:'Cross',glyph:'✚'}
};

export const DEFAULT_ORNAMENT = { shape: 'Sphere', color: 'Red', pattern: 'Stripes', accent: 'Bow' };

// A fresh random design, so a new player is not always shown the same combo.
export function randomOrnament(rnd = Math.random) {
  return Object.fromEntries(Object.keys(traits).map(k => [k, traits[k][Math.floor(rnd() * traits[k].length)]]));
}

export function validOrnament(d) {
  if (!d || typeof d !== 'object') return false;
  for (const key of Object.keys(traits)) {
    const allowed = key === 'pattern' ? [...traits.pattern, FREE_DRAW] : traits[key];
    if (!allowed.includes(d[key])) return false;
  }
  if (d.pattern === FREE_DRAW && !(Array.isArray(d.strokes) && d.strokes.every(s => Array.isArray(s) && s.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))))) return false;
  return true;
}

// A design small enough for one table message (the Room takes 2 KB): a
// free-drawn pattern keeps at most 100 points in all, to 2 decimals.
export const PACKED_POINTS = 100;
export function packOrnament(design) {
  if (!validOrnament(design)) return null;
  const d = { shape: design.shape, color: design.color, pattern: design.pattern, accent: design.accent };
  if (d.pattern !== FREE_DRAW) return d;
  const strokes = design.strokes.filter(s => s.length).slice(0, 20);
  const total = strokes.reduce((n, s) => n + s.length, 0);
  const step = Math.max(1, Math.ceil(total / PACKED_POINTS));
  const r = v => Math.max(-1.5, Math.min(1.5, Math.round(v * 100) / 100));
  d.strokes = strokes.map(s => s.filter((_, i) => i % step === 0 || i === s.length - 1).map(([x, y]) => [r(x), r(y)]));
  let n = 0;
  d.strokes = d.strokes.map(s => { const keep = s.slice(0, Math.max(0, PACKED_POINTS - n)); n += keep.length; return keep; }).filter(s => s.length);
  if (!d.strokes.length) return { ...d, pattern: 'Solid', strokes: undefined };
  return d;
}
