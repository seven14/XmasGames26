// Game registry. This says WHAT each game is. It says nothing about order:
// the storyline in story.js decides order, unlocks and the decay level.
//
// Fields
//   id            stable id, also used for scores and the leaderboard
//   title         shown in the storybook
//   path          page that runs the game (top-level navigation, same origin)
//   maxNice       cap on nice points for one run (the server enforces it too)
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
    maxNaughty: 1000,
    multiplayer: 'none',
    sensors: ['orientation', 'zoom', 'shake'],
    nativePolish: 0.9
  },
  'orientation': {
    id: 'orientation',
    title: 'Welcome Orientation',
    path: 'games/orientation/',
    maxNice: 0,         // a welcome, not a contest: builds the cookie and ornament
    maxNaughty: 0,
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
    multiplayer: 'none',
    sensors: [],
    nativePolish: 0.8
  },
  'cookie-cutter': {
    id: 'cookie-cutter',
    title: 'Cookie Cutter Court',
    path: 'games/cookie-cutter/',
    maxNice: 1000,      // a perfect No Crumbs for Appeals order is about 940
    maxNaughty: 600,    // 50 per rejected cookie, 100 per unboxed cookie at timeout
    multiplayer: 'none',
    sensors: [],
    nativePolish: 0.75
  },
  'santa-after-hours': {
    id: 'santa-after-hours',
    title: 'Santa After Hours',
    path: 'games/santa-after-hours/',
    maxNice: 1500,
    maxNaughty: 600,
    multiplayer: 'none',
    sensors: ['orientation'],
    nativePolish: 0.8,
    nightmare: true
  }
};

export function game(id) { return GAMES[id] || null; }
