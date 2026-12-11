// Game registry. This says WHAT each game is. It says nothing about order:
// the storyline in story.js decides order, unlocks and the decay level.
//
// Fields
//   id            stable id, also used for scores and the leaderboard
//   title         shown in the storybook
//   path          page that runs the game (top-level navigation, same origin)
//   maxNice       cap on nice points for one run, after scaling (the server enforces it too)
//   scale         converts the game's own points into list points, so a
//                 near-perfect hardest run is about 1000 nice (plan doc,
//                 "Point values"). The bridge applies it; games report native points.
//   maxNaughty    cap on naughty points for one run
//   multiplayer   'none' | 'optional' | 'required'
//   players       [min, max] when multiplayer is not 'none'
//   sensors       sensors the game can use; all must have a manual fallback
//   nativePolish  0..1, how polished the imported demo looks on its own.
//                 The storybook lifts low-polish games up to the shared
//                 baseline before applying the decay dial (see decay.js).
//   nightmare     true for games that are only played as a nightmare
//                 sequence after another game (Santa After Hours)
//   unscored      true while a game has no agreed scoring rule

export const GAMES = {
  'eula': {
    id: 'eula',
    title: 'End User License Agreement',
    path: 'games/eula/',
    maxNice: 1000,
    maxNaughty: 500,
    scale: 1,
    multiplayer: 'none',
    sensors: ['orientation', 'zoom', 'shake'],
    nativePolish: 0.9
  },
  'orientation': {
    id: 'orientation',
    title: 'Welcome Orientation',
    path: 'games/orientation/',
    maxNice: 10,         // a welcome, not a contest: builds the cookie and ornament
    maxNaughty: 0,
    scale: 1,
    multiplayer: 'none',
    sensors: [],
    nativePolish: 0.95
  },
  'credits': {
    id: 'credits',
    title: "Santa's Dubstep Credits",
    path: 'games/credits/',
    maxNice: 0,
    maxNaughty: 0,
    scale: 1,
    multiplayer: 'none',
    sensors: [],
    nativePolish: 0.8
  },
  'cookie-cutter': {
    id: 'cookie-cutter',
    title: 'Cookie Cutter Court',
    path: 'games/cookie-cutter/',
    maxNice: 1000,      // a perfect No Crumbs for Appeals order is about 940
    maxNaughty: 500,    // 50 per rejected cookie, 100 per unboxed cookie at timeout
    scale: 1.06,
    multiplayer: 'none',
    sensors: [],
    nativePolish: 0.75
  },
  'fragile': {
    id: 'fragile',
    title: "Fragile, in All Caps",
    path: 'games/fragile/',
    maxNice: 1000,
    maxNaughty: 500,    // 5 per integrity point lost, 100 if the glass shatters
    scale: 0.28,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.8
  },
  'grandmas-good-ornaments': {
    id: 'grandmas-good-ornaments',
    title: "Grandma's Good Ornaments",
    path: 'games/grandmas-good-ornaments/',
    maxNice: 1000,
    maxNaughty: 500,    // 10 per missed toss, 150 at timeout
    scale: 0.67,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.8
  },
  'fam-photo': {
    id: 'fam-photo',
    title: "Family Photo Hostage",
    path: 'games/fam-photo/',
    maxNice: 1000,
    maxNaughty: 500,    // 40 per hidden or turned face, 100 per retake
    scale: 0.95,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.9
  },
  'santas-coming': {
    id: 'santas-coming',
    title: "Santa's Coming",
    path: 'games/santas-coming/',
    maxNice: 1000,
    maxNaughty: 500,    // 100 per trap, 250 if caught
    scale: 0.067,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.85
  },
  'parallel-parking': {
    id: 'parallel-parking',
    title: "Sleigh Parallel Parking",
    path: 'games/parallel-parking/',
    maxNice: 1000,
    maxNaughty: 500,    // 60 per bump
    scale: 0.68,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.8
  },
  'hidden-find': {
    id: 'hidden-find',
    title: "Lost in the Tinsel",
    path: 'games/hidden-find/',
    maxNice: 1000,
    maxNaughty: 500,    // 40 per hint, 50 per missed item
    scale: 0.53,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.9
  },
  'ornament-pool': {
    id: 'ornament-pool',
    title: "Ornament Sorting Arena",
    path: 'games/ornament-pool/',
    maxNice: 1000,
    maxNaughty: 500,    // 15 per wrong pipe
    scale: 0.4,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.85
  },
  'gift-receipt-required': {
    id: 'gift-receipt-required',
    title: "Gift Receipt Required",
    path: 'games/gift-receipt-required/',
    maxNice: 1000,
    maxNaughty: 500,    // 50 per mismatch past the free ones
    scale: 0.43,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.9
  },
  'santa-after-hours': {
    id: 'santa-after-hours',
    title: 'Santa After Hours',
    path: 'games/santa-after-hours/',
    maxNice: 1500,
    maxNaughty: 500,
    scale: 1,
    multiplayer: 'none',
    sensors: ['orientation'],
    nativePolish: 0.8,
    nightmare: true
  }
};

export function game(id) { return GAMES[id] || null; }
