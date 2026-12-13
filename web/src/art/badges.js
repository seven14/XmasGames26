// Code-drawn badges for the Lists page: prestige badges for the top three on
// each list, and one badge per achievement. Everything is inline SVG built
// here; there are no image files.
//
// Colorblind rule: Nice and Naughty never differ by colour alone.
//   Nice    round rosette, a star in the middle, ribbon tails, blue and gold
//   Naughty six-sided shield, a lump of coal in the middle, smoke, coal and ember
// Rank is shown by size, by detail (crown, laurels, rays) and by the words
// "1st", "2nd", "3rd" printed on the badge and next to it.
//
// The SVG strings contain no player text, so they are safe to insert as markup.

let uid = 0;
const id = name => `xgb-${name}-${++uid}`;

const star = (cx, cy, r, inner = 0.45, points = 5) => {
  const pts = [];
  for (let i = 0; i < points * 2; i++) {
    const a = -Math.PI / 2 + i * Math.PI / points;
    const rr = i % 2 ? r * inner : r;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return pts.join(' ');
};
const poly = (cx, cy, r, sides, turn = -Math.PI / 2) => Array.from({ length: sides }, (_, i) => {
  const a = turn + i * 2 * Math.PI / sides;
  return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
}).join(' ');
// A lumpy coal shape around (cx, cy).
const coal = (cx, cy, r) => {
  const bumps = [1, 0.82, 0.95, 0.78, 1.05, 0.86, 0.97, 0.8];
  return bumps.map((k, i) => {
    const a = i * 2 * Math.PI / bumps.length + 0.3;
    return `${(cx + Math.cos(a) * r * k * 1.1).toFixed(1)},${(cy + Math.sin(a) * r * k * 0.9).toFixed(1)}`;
  }).join(' ');
};
const svg = (size, body, label) =>
  `<svg class="xg-badge" viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${label}"><title>${label}</title>${body}</svg>`;

const ORDINAL = ['1st', '2nd', '3rd'];
export const PRESTIGE = {
  nice: ['Santa’s Favourite', 'Head Elf’s Pick', 'Certified Good Egg'],
  naughty: ['Coal Baron', 'Chief Mischief Officer', 'Lump Collector']
};

// Prestige badge for rank 1..3 on a list ('nice' | 'naughty').
export function prestigeBadge(list, rank, size) {
  const r = Math.max(1, Math.min(3, rank));
  const px = size || [72, 60, 50][r - 1];
  const label = `${ORDINAL[r - 1]} on the ${list === 'nice' ? 'Nice' : 'Naughty'} List: ${PRESTIGE[list][r - 1]}`;
  return svg(px, list === 'nice' ? niceBadge(r) : naughtyBadge(r), label);
}

// Metal by rank, chosen to read apart in greyscale too (light, mid, dark).
const METAL = [
  { hi: '#fff1b8', mid: '#e3bf77', lo: '#9a6a22', ink: '#3d2a06' },   // gold
  { hi: '#ffffff', mid: '#c9d1d8', lo: '#6e7a85', ink: '#20262c' },   // silver
  { hi: '#f6d2a8', mid: '#c48a55', lo: '#6d4120', ink: '#2c180a' }    // bronze
];

function niceBadge(rank) {
  const m = METAL[rank - 1], g = id('n');
  let s = `<defs><radialGradient id="${g}" cx="40%" cy="35%" r="70%"><stop offset="0" stop-color="${m.hi}"/><stop offset=".6" stop-color="${m.mid}"/><stop offset="1" stop-color="${m.lo}"/></radialGradient></defs>`;
  // ribbon tails
  s += `<path d="M34 62 L24 96 L34 90 L40 98 L48 66Z" fill="#1f4e8c" stroke="#0d2547" stroke-width="1.5"/>`;
  s += `<path d="M66 62 L76 96 L66 90 L60 98 L52 66Z" fill="#1f4e8c" stroke="#0d2547" stroke-width="1.5"/>`;
  if (rank === 1) {   // rays behind the rosette
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      s += `<line x1="${50 + Math.cos(a) * 34}" y1="${46 + Math.sin(a) * 34}" x2="${50 + Math.cos(a) * 46}" y2="${46 + Math.sin(a) * 46}" stroke="${m.lo}" stroke-width="2.4" stroke-linecap="round"/>`;
    }
  }
  // scalloped rosette: more petals for higher rank
  const petals = [20, 16, 12][rank - 1];
  for (let i = 0; i < petals; i++) {
    const a = i * 2 * Math.PI / petals;
    s += `<circle cx="${(50 + Math.cos(a) * 30).toFixed(1)}" cy="${(46 + Math.sin(a) * 30).toFixed(1)}" r="${rank === 3 ? 8 : 7}" fill="#1f4e8c" stroke="#0d2547" stroke-width="1"/>`;
  }
  s += `<circle cx="50" cy="46" r="30" fill="#1f4e8c"/>`;
  s += `<circle cx="50" cy="46" r="25" fill="url(#${g})" stroke="${m.lo}" stroke-width="2"/>`;
  if (rank <= 2) s += `<circle cx="50" cy="46" r="21" fill="none" stroke="${m.lo}" stroke-width="1" stroke-dasharray="2 2"/>`;
  s += `<polygon points="${star(50, 42, 14)}" fill="#fffdf4" stroke="${m.ink}" stroke-width="1.6" stroke-linejoin="round"/>`;
  s += `<text x="50" y="65" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="9" fill="${m.ink}">${ORDINAL[rank - 1]}</text>`;
  if (rank === 1) {   // a little crown on top
    s += `<path d="M36 14 L40 4 L45 11 L50 1 L55 11 L60 4 L64 14Z" fill="${m.mid}" stroke="${m.lo}" stroke-width="1.5" stroke-linejoin="round"/>`;
    s += `<circle cx="50" cy="9" r="2" fill="#1f4e8c"/>`;
  }
  return s;
}

function naughtyBadge(rank) {
  const m = METAL[rank - 1], g = id('c'), e = id('e');
  let s = `<defs><radialGradient id="${g}" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#6b625c"/><stop offset=".55" stop-color="#2b2320"/><stop offset="1" stop-color="#0d0a09"/></radialGradient>`
    + `<radialGradient id="${e}" cx="50%" cy="60%" r="60%"><stop offset="0" stop-color="#ffd36a"/><stop offset=".5" stop-color="#e07a2a"/><stop offset="1" stop-color="#e07a2a" stop-opacity="0"/></radialGradient></defs>`;
  // smoke curls: more for higher rank
  const curls = [3, 2, 1][rank - 1];
  for (let i = 0; i < curls; i++) {
    const x = 50 + (i - (curls - 1) / 2) * 16;
    s += `<path d="M${x} 22 q-6 -6 0 -11 q6 -5 0 -11" fill="none" stroke="#9a948f" stroke-width="2.4" stroke-linecap="round"/>`;
  }
  // hexagonal shield in the rank's metal
  s += `<polygon points="${poly(50, 56, 38, 6)}" fill="${m.mid}" stroke="${m.lo}" stroke-width="3" stroke-linejoin="round"/>`;
  s += `<polygon points="${poly(50, 56, 31, 6)}" fill="#2b2320" stroke="${m.lo}" stroke-width="1.5" stroke-linejoin="round"/>`;
  if (rank === 1) s += `<ellipse cx="50" cy="62" rx="24" ry="14" fill="url(#${e})" opacity=".75"/>`;   // ember glow
  s += `<polygon points="${coal(50, 55, rank === 3 ? 14 : 17)}" fill="url(#${g})" stroke="#000" stroke-width="1"/>`;
  s += `<path d="M42 49 l5 -3 M55 52 l4 2" stroke="#a49a94" stroke-width="1.6" stroke-linecap="round"/>`;   // facets
  s += `<rect x="36" y="74" width="28" height="11" rx="2" fill="${m.mid}" stroke="${m.lo}" stroke-width="1"/>`;
  s += `<text x="50" y="82.5" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="8.5" fill="${m.ink}">${ORDINAL[rank - 1]}</text>`;
  if (rank === 1) {   // a crown of coal lumps, with little horns
    s += `<path d="M30 30 L34 18 L41 26 L50 14 L59 26 L66 18 L70 30Z" fill="#2b2320" stroke="${m.mid}" stroke-width="2" stroke-linejoin="round"/>`;
    s += `<circle cx="50" cy="24" r="2.4" fill="#ffb347"/>`;
  }
  if (rank <= 2) {   // corner rivets
    for (const [x, y] of [[50, 21], [80, 38], [80, 74], [50, 91], [20, 74], [20, 38]]) s += `<circle cx="${x}" cy="${y}" r="2" fill="${m.hi}" stroke="${m.lo}" stroke-width=".8"/>`;
  }
  return s;
}

// ---------- achievements ----------
// One badge per achievement, drawn to match its spirit. Locked ones are a
// grey, dashed silhouette with a padlock (the words next to it say so too).
const DRAW = {
  'nice-certified': () => {
    // a blue rosette with a gold star and a tick: officially nice
    let s = `<path d="M38 64 L30 96 L40 90 L46 98 L50 68Z M62 64 L70 96 L60 90 L54 98 L50 68Z" fill="#1f4e8c" stroke="#0d2547" stroke-width="1.5"/>`;
    for (let i = 0; i < 14; i++) { const a = i * Math.PI / 7; s += `<circle cx="${50 + Math.cos(a) * 30}" cy="${44 + Math.sin(a) * 30}" r="8" fill="#1f4e8c"/>`; }
    s += `<circle cx="50" cy="44" r="27" fill="#e3bf77" stroke="#9a6a22" stroke-width="2"/>`;
    s += `<polygon points="${star(50, 44, 19)}" fill="#fffdf4" stroke="#3d2a06" stroke-width="1.6" stroke-linejoin="round"/>`;
    s += `<path d="M41 45 l6 6 l12 -13" fill="none" stroke="#1f4e8c" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
    return s;
  },
  'coal-connoisseur': () => {
    // one lump of coal on a velvet cushion, under a sparkle: beautifully modeled
    const g = id('cc');
    let s = `<defs><radialGradient id="${g}" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="#77706a"/><stop offset=".55" stop-color="#2b2320"/><stop offset="1" stop-color="#0d0a09"/></radialGradient></defs>`;
    s += `<path d="M14 74 Q50 56 86 74 Q90 86 50 90 Q10 86 14 74Z" fill="#641f2e" stroke="#3a0f18" stroke-width="2"/>`;
    s += `<path d="M18 76 Q50 62 82 76" fill="none" stroke="#e3bf77" stroke-width="1.5" stroke-dasharray="3 3"/>`;
    for (const [x, y] of [[14, 74], [86, 74]]) s += `<circle cx="${x}" cy="${y + 4}" r="4" fill="#e3bf77" stroke="#9a6a22"/>`;
    s += `<polygon points="${coal(50, 55, 20)}" fill="url(#${g})" stroke="#000" stroke-width="1"/>`;
    s += `<path d="M40 47 l6 -4 M56 50 l5 2" stroke="#b5aca6" stroke-width="2" stroke-linecap="round"/>`;
    s += `<polygon points="${star(76, 26, 9, 0.3, 4)}" fill="#ffe9a0" stroke="#9a6a22" stroke-width="1"/>`;
    s += `<polygon points="${star(26, 30, 5, 0.3, 4)}" fill="#ffe9a0" stroke="#9a6a22" stroke-width="1"/>`;
    return s;
  },
  'turnaround': () => {
    // coal on the left, a star on the right, and an arrow turning one into the other
    let s = `<circle cx="50" cy="50" r="44" fill="#f8edd6" stroke="#ab8349" stroke-width="2"/>`;
    s += `<path d="M24 58 A28 28 0 0 1 72 30" fill="none" stroke="#1f4e8c" stroke-width="6" stroke-linecap="round"/>`;
    s += `<polygon points="68,20 82,32 66,38" fill="#1f4e8c"/>`;
    s += `<polygon points="${coal(30, 66, 11)}" fill="#2b2320" stroke="#000" stroke-width="1"/>`;
    s += `<polygon points="${star(70, 64, 15)}" fill="#e3bf77" stroke="#3d2a06" stroke-width="1.6" stroke-linejoin="round"/>`;
    return s;
  },
  'relapse': () => {
    // a cracked star tumbling back down onto the coal
    let s = `<circle cx="50" cy="50" r="44" fill="#f8edd6" stroke="#ab8349" stroke-width="2"/>`;
    s += `<path d="M76 42 A28 28 0 0 1 28 70" fill="none" stroke="#2b2320" stroke-width="6" stroke-linecap="round" stroke-dasharray="10 5"/>`;
    s += `<polygon points="20,62 34,76 18,80" fill="#2b2320"/>`;
    s += `<g transform="rotate(25 66 30)"><polygon points="${star(66, 30, 15)}" fill="#e3bf77" stroke="#3d2a06" stroke-width="1.6" stroke-linejoin="round"/>`;
    s += `<path d="M62 18 l5 9 l-4 6 l6 10" fill="none" stroke="#3d2a06" stroke-width="2"/></g>`;
    s += `<polygon points="${coal(58, 74, 13)}" fill="#2b2320" stroke="#000" stroke-width="1"/>`;
    return s;
  },
  'ping-pong': () => {
    // two paddles, one marked ★ and one ◆, batting a sheet of paperwork
    let s = `<circle cx="50" cy="50" r="44" fill="#f8edd6" stroke="#ab8349" stroke-width="2"/>`;
    s += `<g transform="rotate(-30 26 56)"><rect x="23" y="62" width="6" height="18" rx="2" fill="#8b5a2b"/><circle cx="26" cy="52" r="14" fill="#1f4e8c" stroke="#0d2547" stroke-width="1.5"/>`;
    s += `<polygon points="${star(26, 52, 7)}" fill="#ffd76a"/></g>`;
    s += `<g transform="rotate(30 74 56)"><rect x="71" y="62" width="6" height="18" rx="2" fill="#8b5a2b"/><circle cx="74" cy="52" r="14" fill="#2b2320" stroke="#000" stroke-width="1.5"/>`;
    s += `<polygon points="${poly(74, 52, 7, 4)}" fill="#9a948f"/></g>`;
    s += `<path d="M30 30 Q50 8 70 30" fill="none" stroke="#6e7a85" stroke-width="1.6" stroke-dasharray="3 3"/>`;
    s += `<g transform="rotate(-12 50 22)"><rect x="43" y="13" width="14" height="18" fill="#fff" stroke="#242e25" stroke-width="1.2"/>`;
    s += `<path d="M46 18 h8 M46 22 h8 M46 26 h5" stroke="#242e25" stroke-width="1.2"/></g>`;
    return s;
  },
  'directors-cut': () => {
    // a strip of film with one frame snipped out by a pair of scissors
    let s = `<circle cx="50" cy="50" r="44" fill="#f8edd6" stroke="#ab8349" stroke-width="2"/>`;
    s += `<g transform="rotate(-14 50 50)"><rect x="14" y="34" width="72" height="28" fill="#2b2320"/>`;
    for (let x = 18; x < 86; x += 9) s += `<rect x="${x}" y="37" width="4" height="4" fill="#f8edd6"/><rect x="${x}" y="55" width="4" height="4" fill="#f8edd6"/>`;
    s += `<rect x="22" y="43" width="16" height="10" fill="#e3bf77"/><rect x="62" y="43" width="16" height="10" fill="#e3bf77"/>`;
    s += `<path d="M44 30 v36 M56 30 v36" stroke="#242e25" stroke-width="1.6" stroke-dasharray="3 2"/></g>`;
    s += `<g stroke="#242e25" stroke-width="2"><circle cx="40" cy="80" r="6" fill="#1f4e8c"/><circle cx="60" cy="80" r="6" fill="#1f4e8c"/>`;
    s += `<path d="M44 75 L58 60 M56 75 L42 60" fill="none" stroke-width="3" stroke-linecap="round"/></g>`;
    return s;
  },
  'both-lists': () => {
    // half star, half coal, with Santa's "???" scrawled across
    const c = id('bl');
    let s = `<defs><clipPath id="${c}"><rect x="0" y="0" width="50" height="100"/></clipPath></defs>`;
    s += `<circle cx="50" cy="50" r="44" fill="#f8edd6" stroke="#ab8349" stroke-width="2"/>`;
    s += `<polygon points="${coal(50, 52, 27)}" fill="#2b2320" stroke="#000" stroke-width="1"/>`;
    s += `<polygon clip-path="url(#${c})" points="${star(50, 50, 32)}" fill="#e3bf77" stroke="#3d2a06" stroke-width="1.8" stroke-linejoin="round"/>`;
    s += `<line x1="50" y1="12" x2="50" y2="90" stroke="#242e25" stroke-width="1.5" stroke-dasharray="3 2"/>`;
    s += `<text x="50" y="58" text-anchor="middle" font-family="'Comic Sans MS', 'Chalkboard SE', cursive" font-weight="700" font-size="20" fill="#fffdf4" stroke="#242e25" stroke-width="1.2" paint-order="stroke">???</text>`;
    return s;
  }
};

export function achievementBadge(achievementId, got, size = 56, title = '') {
  const draw = DRAW[achievementId];
  const label = (got ? 'Badge: ' : 'Locked badge: ') + (title || achievementId);
  if (!draw) return svg(size, `<circle cx="50" cy="50" r="44" fill="#f8edd6" stroke="#ab8349" stroke-width="2"/>`, label);
  if (got) return svg(size, draw(), label);
  // Locked: the same drawing, greyed out and dimmed, behind a dashed ring and a padlock.
  const f = id('lock');
  const body = `<defs><filter id="${f}"><feColorMatrix type="saturate" values="0"/></filter></defs>`
    + `<g filter="url(#${f})" opacity=".35">${draw()}</g>`
    + `<circle cx="50" cy="50" r="46" fill="none" stroke="#6e6258" stroke-width="2" stroke-dasharray="5 4"/>`
    + `<rect x="38" y="48" width="24" height="20" rx="3" fill="#4a3f37"/><path d="M42 48 v-6 a8 8 0 0 1 16 0 v6" fill="none" stroke="#4a3f37" stroke-width="4"/>`
    + `<circle cx="50" cy="57" r="2.6" fill="#f8edd6"/>`;
  return svg(size, body, label);
}

// Small inline list icons (star rosette vs coal shield) for the How points work page.
export function listIcon(list, size = 22) {
  return list === 'nice'
    ? svg(size, `<circle cx="50" cy="50" r="46" fill="#1f4e8c"/><polygon points="${star(50, 52, 34)}" fill="#ffd76a"/>`, 'Nice')
    : svg(size, `<polygon points="${poly(50, 50, 46, 6)}" fill="#2b2320"/><polygon points="${coal(50, 52, 22)}" fill="#6b625c"/>`, 'Naughty');
}

// Scratch ticket achievements (Scratch-Off Kiosk): a gold scratch ticket with
// a scratched window showing what the achievement is about. `kind` picks the
// symbol from a fixed set; the title is escaped because it is read back from
// the kiosk's saved file.
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const TICKET_SYMBOL = {
  count: () => `<path d="M38 40 h24 M38 50 h24 M38 60 h16" stroke="#3d2a06" stroke-width="5" stroke-linecap="round"/>`,
  streak: () => `<path d="M50 30 C60 42 64 48 60 60 C58 66 42 66 40 60 C37 50 46 46 44 38 C48 42 50 40 50 30Z" fill="#e3bf77" stroke="#3d2a06" stroke-width="2.5"/>`,
  cold: () => `<polygon points="${coal(50, 50, 14)}" fill="#2b2320" stroke="#000"/>`,
  nice: () => `<polygon points="${star(50, 50, 15)}" fill="#ffd76a" stroke="#1f4e8c" stroke-width="2.5" stroke-linejoin="round"/>`,
  naughty: () => `<polygon points="${poly(50, 50, 15, 6)}" fill="#2b2320" stroke="#000"/><polygon points="${coal(50, 51, 7)}" fill="#6b625c"/>`,
  day: () => `<rect x="35" y="36" width="30" height="28" rx="3" fill="#fffdf4" stroke="#3d2a06" stroke-width="2.5"/><path d="M35 44 h30 M42 32 v8 M58 32 v8" stroke="#3d2a06" stroke-width="2.5"/><text x="50" y="60" text-anchor="middle" font-family="monospace" font-weight="700" font-size="13" fill="#3d2a06">3</text>`,
  swap: () => `<path d="M36 44 h26 l-6 -6 M64 56 h-26 l6 6" fill="none" stroke="#3d2a06" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
  stamp: () => `<circle cx="50" cy="50" r="14" fill="none" stroke="#3d2a06" stroke-width="3" stroke-dasharray="4 2"/><path d="M43 50 l5 5 l10 -11" fill="none" stroke="#3d2a06" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  booth: () => `<path d="M36 64 V40 Q50 28 64 40 V64Z" fill="#3a2550" stroke="#1a0f24" stroke-width="2"/><path d="M50 36 V64" stroke="#e3bf77" stroke-width="2"/>`,
  pardon: () => `<circle cx="42" cy="50" r="8" fill="none" stroke="#3d2a06" stroke-width="4"/><path d="M50 50 h16 M60 50 v6 M66 50 v5" stroke="#3d2a06" stroke-width="4" stroke-linecap="round"/>`
};
export function ticketBadge(kind, got, size = 56, title = '') {
  const draw = TICKET_SYMBOL[kind] || TICKET_SYMBOL.nice;
  const label = esc((got ? 'Badge: ' : 'Locked badge: ') + (title || 'scratch ticket achievement'));
  const notch = 'M14 26 H86 V42 A8 8 0 0 0 86 58 V74 H14 V58 A8 8 0 0 0 14 42Z';
  let body = `<path d="${notch}" fill="#e3bf77" stroke="#8a6a22" stroke-width="2.5"/>`
    + `<rect x="30" y="31" width="40" height="38" rx="4" fill="#fffdf4" stroke="#8a6a22" stroke-width="1.5"/>`
    + `<path d="M22 32 v36 M78 32 v36" stroke="#8a6a22" stroke-width="1.5" stroke-dasharray="3 3"/>` + draw();
  if (!got) {
    const f = id('tlock');
    body = `<defs><filter id="${f}"><feColorMatrix type="saturate" values="0"/></filter></defs><g filter="url(#${f})" opacity=".35">${body}</g>`
      + `<rect x="38" y="48" width="24" height="20" rx="3" fill="#4a3f37"/><path d="M42 48 v-6 a8 8 0 0 1 16 0 v6" fill="none" stroke="#4a3f37" stroke-width="4"/><circle cx="50" cy="57" r="2.6" fill="#f8edd6"/>`;
  }
  return svg(size, body, label);
}
