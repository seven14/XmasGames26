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
//   pointsNice    plain words: what earns nice (game points, before `scale`).
//   pointsNaughty plain words: what earns naughty. Both show in How points work.
//   hub           true for a page that is not a chapter game and earns no
//                 scratch ticket of its own (the Scratch-Off Kiosk)
//   maxConfession most naughty one entry can take OFF the total (the
//                 Confession Booth spends naughty points; the Worker allows it
//                 only for games that set this)

export const GAMES = {
  'eula': {
    id: 'eula',
    pointsNice: '1000 for a clean audit, 600 with a bypass, minus 60 per failure (never below 100)',
    pointsNaughty: '50 per failure, 150 per bypass',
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
    pointsNice: '10 for finishing',
    pointsNaughty: 'None',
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
    pointsNice: 'None',
    pointsNaughty: 'None',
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
    pointsNice: 'Accuracy on each boxed cookie, times the difficulty, plus 2 per second left once all four are boxed',
    pointsNaughty: '50 per rejected cookie, 100 per cookie still unboxed when time runs out',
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
    pointsNice: 'Gold bows, decoyed guests, and a delivery bonus for glass, time and decoys left',
    pointsNaughty: '5 per 1% of glass lost, 100 more if it shatters',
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
    pointsNice: '10 per bauble and 25 per fake pickle binned, then a bonus and 2 per second left for finding the real pickle',
    pointsNaughty: '10 per toss that misses the basket, 150 if time runs out',
    title: "Grandma's Good Ornaments",
    path: 'games/grandmas-good-ornaments/',
    maxNice: 1000,
    maxNaughty: 500,    // 10 per missed toss, 150 at timeout
    scale: 0.75,        // a perfect You Woke Grandma run is about 1000
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.8
  },
  'fam-photo': {
    id: 'fam-photo',
    pointsNice: '500 for everyone in frame, 40 per visible face, 20 per person facing forward, 250 for the sleigh',
    pointsNaughty: '40 per hidden or turned face, 100 per retake',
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
    pointsNice: '1,000 × your multiplier per Golden Bell, plus 4,000 for escaping',
    pointsNaughty: '100 per trap, 250 if caught',
    title: "Santa's Coming",
    path: 'games/santas-coming/',
    maxNice: 1000,
    maxNaughty: 500,    // 100 per trap, 250 if caught
    scale: 0.067,       // bells × multiplier, plus 4000 for escaping
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.85
  },
  'parallel-parking': {
    id: 'parallel-parking',
    pointsNice: '700 for parking, 4 per second left and the difficulty bonus, minus 90 per bump. Not parked scores 0',
    pointsNaughty: '60 per bump',
    title: "Sleigh Parallel Parking",
    path: 'games/parallel-parking/',
    maxNice: 1000,
    maxNaughty: 500,    // 60 per bump
    scale: 0.68,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.8
  },
  'carol-skill-issues': {
    id: 'carol-skill-issues',
    pointsNice: 'Your share of a perfect performance: up to 4,000 on Participation Trophy and 10,000 on Biblically Accurate Caroler. Timing, combo, holds, survived modifiers, finishing and a full combo all count',
    pointsNaughty: '5 per missed note, 3 per wrong tap, 8 per early release, 15 per coal note, 20 for button mashing, 100 for a failed performance',
    title: 'Carol of the Skill Issues',
    path: 'games/carol-skill-issues/',
    maxNice: 1000,
    maxNaughty: 500,    // capped in the game too
    scale: 0.1,         // a perfect Expert performance is 10,000 native
    multiplayer: 'none',   // single player for the beta; the bot modes are standalone only
    sensors: [],
    nativePolish: 0.85
  },
  // Deleted Scenes (story.js EXTRAS): playable outside the story order.
  'festively-unstable': {
    id: 'festively-unstable',
    pointsNice: '1,000 for reaching the star, up to 500 for time, 50 per gift, 250 for no falls or resets, 250 for the challenge certificate, 150 for the pickle, 100 for checkpoints; times 0.4 on easy up to 1 on Crash Out Christmas',
    pointsNaughty: '50 per fall, 25 per checkpoint reset, 40 per gravity reset, 25 for the challenge certificate, 15 per trap hit, 150 if time runs out',
    title: 'Festively Unstable',
    path: 'games/festively-unstable/',
    maxNice: 1000,
    maxNaughty: 500,
    scale: 0.4,         // the hardest maze, perfect, is 2,500 native
    multiplayer: 'none',
    sensors: ['orientation'],   // tilt, with a touch pad and WASD/arrows as fallback
    nativePolish: 0.8
  },
  'hidden-find': {
    id: 'hidden-find',
    pointsNice: 'Points for every find; 25% more if you finish in the first half of the clock, 10% less after that',
    pointsNaughty: '40 per hint, 50 per missed item',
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
    pointsNice: '25 per ornament sorted, plus a bonus for clearing the pit',
    pointsNaughty: '15 per wrong pipe',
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
    pointsNice: '100 per pair, 25 per streak match, 5 per second left, minus 25 per extra miss',
    pointsNaughty: '50 per miss beyond one free miss per pair',
    title: "Gift Receipt Required",
    path: 'games/gift-receipt-required/',
    maxNice: 1000,
    maxNaughty: 500,    // 50 per mismatch past the free ones
    scale: 0.48,        // a perfect You Bought This Where? run is about 1000
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.9
  },
  'santa-after-hours': {
    id: 'santa-after-hours',
    pointsNice: 'None of its own: it decides how much of the stake you keep',
    pointsNaughty: '150 per catch',
    title: 'Santa After Hours',
    path: 'games/santa-after-hours/',
    maxNice: 1500,
    maxNaughty: 500,
    scale: 1,
    multiplayer: 'none',
    sensors: ['orientation'],
    nativePolish: 0.8,
    nightmare: true
  },
  // Scratch tickets: earned by finishing any scored game run (see TICKETS in
  // src/bridge.js), scratched here. Prizes are perks and nightmare pardons,
  // offered on a game's intro card. Its own points are small: the ticket's
  // vibe check, and the Confession Booth, which spends naughty points.
  'scratch-off': {
    id: 'scratch-off',
    pointsNice: 'A Nice vibe check on a ticket, up to 40',
    pointsNaughty: 'A Naughty vibe check on a ticket, up to 40. The Confession Booth spends 50 naughty instead',
    title: 'Scratch-Off Kiosk',
    path: 'games/scratch-off/',
    maxNice: 40,
    maxNaughty: 40,
    maxConfession: 50,
    scale: 1,
    multiplayer: 'none',
    sensors: [],
    nativePolish: 0.85,
    hub: true
  }
};

export function game(id) { return GAMES[id] || null; }
