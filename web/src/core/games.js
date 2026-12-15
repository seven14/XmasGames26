// Game registry. This says WHAT each game is. It says nothing about order:
// the storyline in story.js decides order, unlocks and the decay level.
//
// Fields
//   id            stable id, also used for scores and the leaderboard
//   title         shown in the storybook
//   path          page that runs the game (top-level navigation, same origin)
//   maxNice       cap on nice points for one run (the server enforces it too)
//   scale         1 for every game. Games count in ★ list points directly, so
//                 every number a player sees is on the same scale as the
//                 totals: a near-perfect run on the hardest difficulty is
//                 about 1000, easier difficulties top out lower (see
//                 docs/ADDING_A_GAME.md). The bridge still multiplies by it.
//   maxNaughty    cap on naughty points for one run
//   multiplayer   'none' | 'optional' | 'required'
//   players       [min, max] when multiplayer is not 'none'
//   table         games a table can vote for (see table-rules.js): players
//                 [min, max] (a table seats 4), modes (ids in MODES),
//                 difficulties [{ id, label }] and the default difficulty
//   sensors       sensors the game can use; all must have a manual fallback
//   nativePolish  0..1, how polished the imported demo looks on its own.
//                 The storybook lifts low-polish games up to the shared
//                 baseline before applying the decay dial (see decay.js).
//   nightmare     true for games that are only played as a nightmare
//                 sequence after another game (Santa After Hours)
//   unscored      true while a game has no agreed scoring rule
//   pointsNice    plain words: what earns nice, in ★ list points.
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
    pointsNice: 'Each boxed cookie’s match %, times 0.9, 1.4 or 2.1 by difficulty, plus 1, 1.5 or 2.3 per second left once all four are boxed. Best: about 480, 700 or 1000',
    pointsNaughty: '50 per rejected cookie, 100 per cookie still unboxed when time runs out',
    title: 'Cookie Cutter Court',
    path: 'games/cookie-cutter/',
    maxNice: 1000,      // a perfect No Crumbs for Appeals order is about 940
    maxNaughty: 500,    // 50 per rejected cookie, 100 per unboxed cookie at timeout
    scale: 1,
    multiplayer: 'optional',
    players: [2, 4],
    table: {
      players: [2, 4], modes: ['rivalry', 'effort', 'sabotage'], difficulty: 'normal', grinch: true,
      difficulties: [{ id: 'gentle', label: 'Dough Not Panic' }, { id: 'normal', label: 'In Crumbtempt' }, { id: 'hard', label: 'No Crumbs for Appeals' }],
      twist: { rivalry: 'Bake-Off: every player’s own cookie is in the order, the same order on every phone.', effort: 'Bake Sale Rush: box as many cookies as the team can before the kitchen closes. Every player’s cookie is in the queue.', sabotage: 'Bake-Off with tricks: box a cookie at 85% or better to earn a trick, then flour someone’s board.' },
      earn: 'Box a cookie at 85% or better.',
      tricks: [
        { id: 'flour', name: 'Flour Cloud', line: 'A cloud of flour drifts over their board for 4 seconds.' },
        { id: 'cousin', name: 'Judge’s Cousin', line: 'Their next cookie needs 5% more to pass.' },
        { id: 'butter', name: 'Butter Fingers', line: 'Their cutter wobbles for 4 seconds.' }
      ]
    },
    sensors: [],
    nativePolish: 0.75
  },
  'fragile': {
    id: 'fragile',
    pointsNice: 'Gold bows, decoyed guests, and a delivery bonus for glass, time and decoys left. Best: about 400, 600, 800 or 1000 by difficulty',
    pointsNaughty: '5 per 1% of glass lost, 100 more if it shatters',
    title: "Fragile, in All Caps",
    path: 'games/fragile/',
    maxNice: 1000,
    maxNaughty: 500,    // 5 per integrity point lost, 100 if the glass shatters
    scale: 1,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.8
  },
  'grandmas-good-ornaments': {
    id: 'grandmas-good-ornaments',
    pointsNice: '7 per bauble and 20 per fake pickle binned, then a bonus and 1.5 per second left for finding the real pickle. Best: about 440, 590, 780 or 1000',
    pointsNaughty: '10 per toss that misses the basket, 150 if time runs out',
    title: "Grandma's Good Ornaments",
    path: 'games/grandmas-good-ornaments/',
    maxNice: 1000,
    maxNaughty: 500,    // 10 per missed toss, 150 at timeout
    scale: 1,
    multiplayer: 'optional',
    players: [2, 4],
    table: {
      players: [2, 4], modes: ['rivalry', 'effort', 'sabotage'], difficulty: 'helper', grinch: true,
      difficulties: [{ id: 'helper', label: 'Grandma’s Little Helper' }, { id: 'tinsel', label: 'Quit Rattling the Tinsel' }, { id: 'laundry', label: 'That’s the Good Laundry Basket' }, { id: 'woke-grandma', label: 'You Woke Grandma' }],
      twist: {
        rivalry: 'Pickle Rights: the same pit on every phone. The first to tap the real pickle takes the bonus, and the round ends for everyone.',
        effort: 'Attic Clean-out: everyone digs their own pit, and the one real pickle is in just one of them. Jiggling rattles it on whichever phone has it. Find it and bin every fake.',
        sabotage: 'Pickle Rights with tricks: bin 2 fake pickles to earn a trick, then make a mess of someone else’s pit.'
      },
      earn: 'Bin 2 fake pickles.',
      badge: 'pickle',   // the pickle finder gets 🥒 on their seat (BADGES in table-rules.js)
      tricks: [
        { id: 'junk', name: 'Toss Junk', line: '3 extra baubles land on top of their pit.' },
        { id: 'plant', name: 'Plant a Pickle', line: '2 extra fake pickles appear in their pit.' },
        { id: 'watching', name: 'Grandma’s Watching', line: 'Their drags move in slow motion for 3 seconds.' }
      ]
    },
    sensors: [],
    nativePolish: 0.8
  },
  'fam-photo': {
    id: 'fam-photo',
    pointsNice: 'For everyone in frame, each visible face, each person facing forward and the sleigh; 475, 38, 19 and 238 on We’re Leaving, less on easier settings. Best: about 420, 630, 840 or 1000',
    pointsNaughty: '40 per hidden or turned face, 100 per retake',
    title: "Family Photo Hostage",
    path: 'games/fam-photo/',
    maxNice: 1000,
    maxNaughty: 500,    // 40 per hidden or turned face, 100 per retake
    scale: 1,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.9
  },
  'santas-coming': {
    id: 'santas-coming',
    pointsNice: '60 × your danger multiplier (1× to 5×) per Golden Bell, plus 300 for escaping, plus 100 to 200 for each of the three objectives you complete. Up to 1000',
    pointsNaughty: '100 per trap, 250 if caught. Edit the List takes 50 off',
    title: "Santa's Coming",
    path: 'games/santas-coming/',
    maxNice: 1000,
    maxNaughty: 500,    // 100 per trap, 250 if caught
    scale: 1,
    multiplayer: 'none',   // single player for the beta
    // Table play: one shared manor, live positions (XG26.pos). Santa After
    // Hours' Santa Cam comes next.
    table: {
      players: [2, 4], modes: ['rivalry', 'effort', 'sabotage'], difficulty: 'manor', grinch: true, needs: 'webgpu',
      difficulties: [{ id: 'manor', label: 'The Manor · 4 min' }],
      twist: {
        rivalry: 'Last Elf Standing: one manor, one Santa, everyone at once. Ring the most bells and get out; caught elves come back as Snitches.',
        effort: 'The Heist: ring 3 bells per player as a team, then everyone gets out. A caught elf waits in Santa’s sack until a teammate frees them. The escape bonus pays only if the whole team gets out.',
        sabotage: 'Last Elf Standing with tricks: every 2 bells you ring earns a trick to throw at another elf.'
      },
      earn: 'Ring 2 Golden Bells.',
      tricks: [
        { id: 'snitchbell', name: 'Snitch Bell', line: 'A bell rings in their room, and Santa heads straight for it.' },
        { id: 'creaky', name: 'Creaky Board', line: 'Their next 3 steps creak as loudly as a sprint.' },
        { id: 'bump', name: 'Bell Bump', line: 'Their next bell pickup slips back onto its stand.' }
      ]
    },
    sensors: [],
    nativePolish: 0.85
  },
  'parallel-parking': {
    id: 'parallel-parking',
    pointsNice: 'Parking (250 to 450 by difficulty), 1.5 to 3 per second left, and the difficulty bonus, minus 60 per bump. Not parked scores 0. Best: about 400, 600, 790 or 1000',
    pointsNaughty: '60 per bump',
    title: "Sleigh Parallel Parking",
    path: 'games/parallel-parking/',
    maxNice: 1000,
    maxNaughty: 500,    // 60 per bump
    scale: 1,
    multiplayer: 'none',   // single player for the beta
    sensors: [],
    nativePolish: 0.8
  },
  'carol-skill-issues': {
    id: 'carol-skill-issues',
    pointsNice: 'Your share of a perfect performance: up to 400, 600, 800 or 1000 by difficulty. Timing, combo, holds, survived modifiers, finishing and a full combo all count',
    pointsNaughty: '5 per missed note, 3 per wrong tap, 8 per early release, 15 per coal note, 20 for button mashing, 100 for a failed performance',
    title: 'Carol of the Skill Issues',
    path: 'games/carol-skill-issues/',
    maxNice: 1000,
    maxNaughty: 500,    // capped in the game too
    scale: 1,
    multiplayer: 'optional',   // table play; the bot modes stay standalone only
    players: [2, 4],
    table: {
      players: [2, 4], modes: ['rivalry', 'effort', 'sabotage'], difficulty: 'medium', grinch: true,
      difficulties: [{ id: 'easy', label: 'Participation Trophy' }, { id: 'medium', label: 'Festively Delusional' }, { id: 'hard', label: 'Certified Sleigh Wreck' }, { id: 'expert', label: 'Biblically Accurate Caroler' }],
      twist: { rivalry: 'Battle of the Bands: the same carol and chart for everyone, scores live at the top.', effort: 'Choir Practice: the carol is shared out note by note, so each of you sings a different part. A teammate’s miss sounds sour on every phone.', sabotage: 'Battle of the Bands with tricks: every 15 notes in a row earns a trick to throw into someone else’s chart.' },
      earn: 'Hit 15 notes in a row.',
      tricks: [
        { id: 'coal', name: 'Coal Note', line: 'Three coal notes drop into their chart. Don’t hit them.' },
        { id: 'key', name: 'Key Change', line: 'Their lanes swap places for 4 seconds.' },
        { id: 'tempo', name: 'Tempo Wobble', line: 'Their notes speed up for 4 seconds.' }
      ]
    },
    sensors: [],
    nativePolish: 0.85
  },
  // Deleted Scenes (story.js EXTRAS): playable outside the story order.
  'festively-unstable': {
    id: 'festively-unstable',
    pointsNice: 'Your share of a perfect run: reaching the star, time left, gifts, no falls or resets, the challenge certificate, the pickle and checkpoints. Up to 400, 600, 800 or 1000 by difficulty',
    pointsNaughty: '50 per fall, 25 per checkpoint reset, 40 per gravity reset, 25 for the challenge certificate, 15 per trap hit, 150 if time runs out',
    title: 'Festively Unstable',
    path: 'games/festively-unstable/',
    maxNice: 1000,
    maxNaughty: 500,
    scale: 1,
    multiplayer: 'none',
    sensors: ['orientation'],   // tilt, with a touch pad and WASD/arrows as fallback
    nativePolish: 0.8
  },
  'hidden-find': {
    id: 'hidden-find',
    pointsNice: 'Points for every find (more per find on harder tables); 25% more if you finish in the first half of the clock, 10% less after that. Best: about 400, 700 or 1000',
    pointsNaughty: '40 per hint, 50 per missed item',
    title: "Lost in the Tinsel",
    path: 'games/hidden-find/',
    maxNice: 1000,
    maxNaughty: 500,    // 40 per hint, 50 per missed item
    scale: 1,
    multiplayer: 'optional',
    players: [2, 4],
    table: {
      players: [2, 4], modes: ['effort', 'sweep', 'rivalry', 'sabotage'], difficulty: 'cozy', grinch: true,
      difficulties: [{ id: 'cozy', label: 'Cozy · 2 min' }, { id: 'festive', label: 'Festive · 3 min' }, { id: 'chaos', label: 'North Pole Chaos · 4 min' }],
      twist: {
        effort: 'Search Party: everyone’s own ornament is hidden in one shared table, plus a few bonus items. Any find ticks the list off for everyone. Press and hold to drop an “over here” ping.',
        sweep: 'Clean Sweep: the whole table is sets of 3 matching pieces. Tap a piece into your 3-slot tray; three of a kind clears them. Clear the table together before the clock runs out.',
        rivalry: 'Finders Keepers: the same table and list for everyone. The first tap claims each find, and you can’t claim your own ornament, so watch the others hunt for it.',
        sabotage: 'Finders Keepers with tricks: every 2 finds earns a trick to send.'
      },
      earn: 'Find 2 items (Clean Sweep: clear 2 sets).',
      tricks: [
        { id: 'decoy', name: 'Decoy Ping', line: 'A fake “over here” ping lands on a lookalike on their screen.' },
        { id: 'tinsel', name: 'Extra Tinsel', line: 'Strands of tinsel drift over their view for 5 seconds.' },
        { id: 'rehide', name: 'Re-hide', line: 'Their camera zooms all the way out (Clean Sweep: their tray spills back onto the table).' }
      ]
    },
    sensors: [],
    nativePolish: 0.9
  },
  'ornament-pool': {
    id: 'ornament-pool',
    pointsNice: '10 per ornament sorted (20 with Double Stuffing), 5 per fake in the Coal Bin, plus 50 to 200 for clearing the pit. Best: about 300, 600, 800 or 1000',
    pointsNaughty: '15 per wrong pipe or fake thrown in a pipe',
    title: "Ornament Sorting Arena",
    path: 'games/ornament-pool/',
    maxNice: 1000,
    maxNaughty: 500,    // 15 per wrong pipe or fake in a pipe
    scale: 1,
    multiplayer: 'none',   // single player for the beta
    // Table play: one shared, bigger pit. Ornaments run on the host's phone
    // and go out through XG26.pit; grabs, throws and sorts are moves.
    table: {
      players: [2, 4], modes: ['rivalry', 'effort', 'sabotage'], difficulty: 'double-the-baubles', grinch: true, needs: 'webgpu', pit: true, maxActs: 3000,
      difficulties: [{ id: 'trees-company', label: 'Tree’s Company · 3:30' }, { id: 'double-the-baubles', label: 'Double the Baubles · 6:30' },
        { id: 'catch-me-if-yule-can', label: 'Catch Me If Yule Can · 8:40' }, { id: 'merry-little-meltdown', label: 'Merry Little Meltdown · 11:00' }],
      twist: {
        rivalry: 'Free-for-All Sort: everyone in one bigger pit at once. Your sorts are yours. Yoink ornaments out of other hands, and do time in the Penalty Box as goalie.',
        effort: 'Assembly Line: one team. Each player owns at least 2 pipes (yours glow), so pass ornaments to whoever owns the right one. A caught pass that gets sorted pays 5 to both.',
        sabotage: 'Pit Fight: Free-for-All Sort with tricks. Sort 4 in a row without a wrong pipe, or make a goalie save, to earn one.'
      },
      earn: 'Sort 4 in a row without a wrong pipe, or make a save in the Penalty Box. Counter a trick with a Gift Receipt present, or tap “Not today” with empty hands before it lands.',
      tricks: [
        { id: 'outoforder', name: 'Out of Order', line: 'One pipe is shut for them for 5 seconds: their throws bounce off it.' },
        { id: 'mislabel', name: 'Mislabel', line: 'Two of their pipe labels swap for 5 seconds, with a “relabelled” sticker.' },
        { id: 'glitter', name: 'Glitter Bomb', line: '3 fake ornaments land around them.' },
        { id: 'butter', name: 'Butterfingers', line: 'They drop what they hold and can’t grab for 2 seconds.' },
        { id: 'globe', name: 'Snow Globe', line: 'Frost creeps over the edges of their screen for 5 seconds.' },
        { id: 'shrink', name: 'Shrink Ray', line: 'Every ornament on their screen shrinks for 6 seconds. Harder to grab.' }
      ]
    },
    sensors: [],
    nativePolish: 0.85
  },
  'gift-receipt-required': {
    id: 'gift-receipt-required',
    pointsNice: '48 per pair, 12 per streak match, 2.4 per second left, minus 12 per extra miss. Best: about 410, 590, 800 or 1000',
    pointsNaughty: '50 per miss beyond one free miss per pair',
    title: "Gift Receipt Required",
    path: 'games/gift-receipt-required/',
    maxNice: 1000,
    maxNaughty: 500,    // 50 per mismatch past the free ones
    scale: 1,
    multiplayer: 'optional',
    players: [2, 4],
    table: {
      players: [2, 4], modes: ['rivalry', 'effort', 'sabotage'], difficulty: 'store-credit-only', grinch: true,
      difficulties: [{ id: 'gift-receipt-enclosed', label: 'Gift Receipt Enclosed' }, { id: 'store-credit-only', label: 'Store Credit Only' }, { id: 'manager-override', label: 'Manager Override' }, { id: 'you-bought-this-where', label: 'You Bought This Where?' }],
      twist: { rivalry: 'Straight Race: the same deal on every phone. Clear it first and best.', effort: 'Returns Desk: the receipts and gifts are split across your phones. Put a receipt on the desk, and whoever has its gift hands it over. One team score.', sabotage: 'Straight Race with tricks: every 3 matches in a row earns a trick to mess with someone else’s shelf.' },
      earn: 'Make 3 matches in a row.',
      tricks: [
        { id: 'restock', name: 'Restock', line: 'Their shelf gets reshuffled at the next safe moment.' },
        { id: 'fog', name: 'Fogged Glasses', line: 'Their screen blurs for 4 seconds.' }
      ]
    },
    sensors: [],
    nativePolish: 0.9
  },
  'santa-after-hours': {
    id: 'santa-after-hours',
    pointsNice: 'None of its own: it decides how much of the stake you keep',
    pointsNaughty: '25 per catch, 100 at most per visit',
    title: 'Santa After Hours',
    path: 'games/santa-after-hours/',
    maxNice: 1500,
    maxNaughty: 100,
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
