// THE STORYLINE. This array is the only place that sets game order.
//
// Reorder chapters by moving entries in this array. Everything else follows:
//   - unlocks: a chapter opens when the chapter before it is finished
//   - decay:   art and UI polish degrade with the chapter's position
//   - nightmare: a chapter can name a nightmare game that plays after its
//     main game ("that night..."), e.g. Santa After Hours.
//
// Text comes from the storyline draft (project file story/storyline-draft-v1.md),
// which the storyline owns. [[slang|plain]] marks a slangy phrase (Unc mode
// shows the plain side) and {name} is the player's mangled EULA name.
// A page can be { nice, naughty } to pick by the player's verdict.
//
// Chapter fields
//   id         stable id (progress is stored per chapter id)
//   title      stave heading
//   pages      array of paragraphs, one storybook page each
//   segue      the abrupt line that drops the reader into the game
//   game       game id from games.js, or null for a story-only chapter
//   nightmare  optional game id played straight after `game`
//   decay      optional override 0..1; otherwise derived from position
//   penalty    false: this chapter's game never sends you to the nightmare
//   endings    { key: [lines] } ending lines after the game (see endingKey)

export const STORY = [
  {
    // Chapters 1 and 2 of the storyline draft run as one: the book opens on
    // Orientation, the EULA interrupts it, and Orientation resumes with the
    // mangled name (games/orientation hands off to the EULA and back).
    id: 'terms',
    title: 'The Terms of Reading',
    pages: [
      'Snow was falling, to begin with. There is no doubt whatever about that.',
      'This is a story for bedtime, and a bedtime story must be read to someone. So, before we begin: who are you? The book would like to know. It has a form.'
    ],
    segue: 'The glowing rectangle is a button. You press it with your finger. Your finger is the long bit at the end of your hand. We believe in you.',
    game: 'orientation',
    penalty: false,
    decay: 0,
    endings: {
      done: [
        'Profile saved. The elves have hung your ornament somewhere very safe. (Remember that.)',
        'Lovely cookie. Truly. The elves are [[lowkey|a little bit]] jealous.',
        'You are now officially a character in this book. There is no un-charactering. We checked.'
      ],
      tutorial: [
        "You needed the tutorial for the tutorial. That's okay. We made it just for you.",
        'Well done, [[Unc|sir or madam]]. You pressed the button. We are all very proud.'
      ]
    }
  },
  {
    // Stave Six of the storyline draft. Chapters between slot in as their
    // games arrive; `decay` holds this chapter's place in the 12-chapter arc.
    id: 'stave-6',
    title: "Stave Six: Old Fuzzywig's",
    pages: [
      'Next the Ghost showed {name} a warehouse, warm and bright, with a fiddler in the corner and a long table white with flour. "Why, it\'s old Fuzzywig\'s!" said the Ghost. "Your Grandma worked here one Christmas, when she was younger than you."',
      'Old Fuzzywig ran the finest cookie-cutting and parcel concern north of the Arctic Circle. Every cookie was cut by hand, exactly along the line, and packed nose-up for shipping so that it arrived the way it was meant to. "Not crumbs," said Fuzzywig. "We do not ship crumbs."',
      'And there on the table lay a stencil that {name} knew at once: the very cookie from the first page of this book. (Editor\'s note: callback!! readers will love this. delete this note before printing)'
    ],
    segue: '"No more work tonight!" cried Fuzzywig. Then: "Kidding. Trace these. Two thousand of them. Ships at dawn."',
    game: 'cookie-cutter',
    decay: 7 / 11,
    endings: {
      good: [
        'Two thousand cookies, nose-up and shipshape. Fuzzywig did a little jig. It went on too long.',
        "Not one crumb shipped. Fuzzywig says you can come back next Christmas. And the next. Forever. It's a contract now."
      ],
      poor: [
        'Crumbs. We shipped crumbs. Fuzzywig has gone for a lie down.',
        'Your cookies arrived upside down and in pieces. The customer review just says "[[mid|average]]."',
        'You traced those like you were on a moving train. During an earthquake. In mittens.'
      ]
    }
  },
  {
    id: 'stave-10',
    title: 'Stave Ten: The End of It',
    pages: [
      '{name} woke. Sunlight. The bedroom was just a bedroom, and the shelf was just a shelf. Jacob was back on it, still magnificently three-dimensional, the only thing in the room with proper lighting. He looked, perhaps, a little smug.',
      '{name} threw open the window and shouted to a kid going past on a scooter. "What day is it?" "It\'s Christmas Day, [[Unc|sir]]," said the kid.',
      '{name} ran downstairs and hugged Grandma, and found the pickle (it had been in her cardigan pocket all along), and took one more family photo in which nearly everyone was looking at the camera. Biscuit was in the chair. Nobody minded.',
      'and {name} kept christmas well ever after, if anyone alive did. bah, [[mid|humbug]]? never again. it was [[peak|wonderful]]. "merry christmas everybody," said Cousin Max, through a cookie.',
      { nice: 'and up on the shelf, jacob gave a small, perfectly rendered thumbs up.',
        naughty: 'and in the stocking was one lump of coal, beautifully modeled. second best looking thing in the book.' },
      'THE END. book delivered 11:58pm dec 24. 2 min early. elves on vacation. do not contact'
    ],
    segue: 'Roll the credits. It starts with Jingle Bells. It does not stay Jingle Bells.',
    game: 'credits',
    penalty: false,
    decay: 1,
    endings: {
      any: [
        'Thanks for playing. The elves are now legally allowed to sleep.',
        "Post-credits scene: there isn't one. We spent the budget on Jacob.",
        'DJ Krampus will be back next year. Nobody asked him to be.',
        'Your final naughty score has been sent to the Department. They replied "lol."'
      ],
      stayed: ['You stayed for the whole credits. Nobody does that. Santa noticed. That last Floss was for you.']
    }
  }
];

// Ending lines for games that are not a chapter's main game (the EULA runs
// inside Orientation; Santa After Hours is the penalty). Same shape as a
// chapter's `endings`.
export const GAME_ENDINGS = {
  'eula': {
    certified: [
      'Compliance Certified. The Department is shocked. The Department has opened an investigation into how.',
      'Your certificate has been issued in the name of {name}. The Department regrets nothing.',
      'Certified. Frame it. You will never be this compliant again.'
    ],
    provisional: [
      'Provisional Clearance. Temporary default settings will apply until proper calibration can be achieved. It will not be achieved.',
      'You bypassed a step. The Department noticed. The Department notices everything, {name}.',
      'Cleared, technically. Like a cookie picked up off the floor inside five seconds.'
    ]
  },
  'santa-after-hours': {
    clean: [
      'You held your breath behind a present until the jingling stopped. Points kept. Santa wrote something down anyway.',
      "Forty-five seconds, not a scratch. Santa does a slow clap from somewhere you can't see. That's somehow worse.",
      'Survived. The Department has downgraded you from "Referral" to "Person of Interest."'
    ],
    caught: [
      "He found you. He didn't say a word. He just did the Floss, very slowly, and took {cut} points.",
      'Caught {catches} times. Santa took {cut} points "for the elves." The elves have not seen a penny.',
      'You survived, mostly. Your points did not, mostly.'
    ],
    rent: [
      'Santa has stopped chasing you and started charging rent. {cut} points.',
      'Visit {visits}, caught again. Santa is on first-name terms with you now. He still calls you {name}. He knows what he did.'
    ]
  }
};

// Pick an ending line for a finished run. Keys: details.ending if the
// chapter has it, else good/poor (poor = failed or under par), else any.
export function endingKey(result, game, endings) {
  if (!endings || !result) return null;
  const own = result.details?.ending;
  if (own && endings[own]) return own;
  if (endings.good || endings.poor) {
    const best = bestPossible(result, game);
    const poor = result.details?.failed === true || (best && result.nice < PENALTY.belowShare * best);
    return poor ? (endings.poor ? 'poor' : 'any') : (endings.good ? 'good' : 'any');
  }
  return endings.any ? 'any' : Object.keys(endings)[0] || null;
}

export function endingLine(result, game, endings, rand = Math.random) {
  const key = endingKey(result, game, endings);
  const list = key && endings[key];
  return list?.length ? list[Math.floor(rand() * list.length)] : null;
}

// THE PENALTY NIGHTMARE. Santa After Hours is a scary penalty that can fire
// after a chapter's game, and it gets harder every time it repeats (see
// games/santa-after-hours/game.js). The storyline owns these rules; tune
// them here. While a penalty is pending the book will not turn the page:
// you cannot skip a nightmare you earned.
//
// Triggers (any one):
//   failed       the game reported details.failed === true
//   belowShare   nice points under this share of the run's best possible score
//                (details.bestPossible for the chosen difficulty, else maxNice)
//   naughtyEvery the player's running naughty total crosses a multiple of this
//   quit         the player left a game without finishing it
// Limits:
//   oncePerGame  a game can trigger the penalty at most once
//   a chapter opts out with `penalty: false` (EULA, Orientation, Credits)
//   a chapter can force a nightmare every time with `nightmare: '<game id>'`
export const PENALTY = {
  game: 'santa-after-hours',
  failed: true,
  belowShare: 0.35,
  naughtyEvery: 500,
  quit: true,
  oncePerGame: true,
  // Interrupt line and segue per visit (1st, 2nd, ...). From the sixth visit
  // on, `later` rotates. {name} and {visits} are filled in.
  lines: [
    { line: 'Somewhere in the house, a bell rang that should not have. The Department has filed a Naughty List Referral in the name of {name}. Santa has been informed. Santa is on his way. Santa is, technically, off the clock.',
      segue: 'Stay out of his sight for 45 seconds and you keep your points.' },
    { line: 'The lamps down the hallway flicker on: amber, red, amber. Santa remembers you. He has brought a slightly bigger sack.',
      segue: 'Find cover. Crouch. Do not look at the face.' },
    { line: 'The story stops mid-sentence. The pages smell of cinnamon and something underneath the cinnamon. "Ho," says a voice down the hall. Just the one "ho." That is worse.',
      segue: "Forty-five seconds. You've done it before." },
    { line: 'Santa has cancelled his other appointments. [[He is locked in.|He is completely focused on you.]]',
      segue: "He's faster now. You are not." },
    { line: 'The narrator would like it on the record that the narrator warned you. The narrator is now also hiding behind a present. Scoot over.',
      segue: 'Shh.' }
  ],
  later: [
    'santa again. the elves wrote this one at 3am. run',
    '[INSERT SCARY LINE] (we used them all up)',
    "He's not even mad. He's just [[disappointed, fr.|disappointed. Truly.]]",
    'Visit number {visits}. Santa has started a loyalty card for you.'
  ],
  // "What Santa saw": one line in front of the interrupt, by the game that sent you.
  saw: {
    'fragile': 'Santa heard the glass.',
    'grandmas-good-ornaments': 'Santa found the pickle. He is keeping it.',
    'fam-photo': 'Santa is in the photo now. Santa was always in the photo.',
    'santas-coming': 'Out of the endless hall, into another one.',
    'parallel-parking': 'Santa saw the dent. It is his sleigh.',
    'cookie-cutter': 'Santa received your cookies. In crumbs.',
    'hidden-find': 'Santa found your ornament first.',
    'ornament-pool': 'Santa watched you throw a striped one into the dotted pipe.',
    'gift-receipt-required': 'Santa has your receipt.'
  }
};

// Should this finished (or quit) run send the player into the nightmare?
//   chapter  the story chapter the game belongs to
//   result   { gameId, nice, naughty, details } or { gameId, quit: true }
//   game     registry entry for result.gameId
//   p        progress() (uses p.penalized and p.naughtyTally)
//   naughtyBefore  running naughty total before this run
export function nightmareFor(chapter, result, game, p = {}, naughtyBefore = 0) {
  if (!chapter || !result || result.gameId !== chapter.game) return null;
  if (result.gameId === PENALTY.game) return null;
  // A free skip (phone too old for the game) never wakes the nightmare.
  if (result.skipped || result.details?.skipped) return null;
  if (chapter.nightmare) return { game: chapter.nightmare, reason: 'pairing' };
  if (chapter.penalty === false) return null;
  if (PENALTY.oncePerGame && p.penalized?.[result.gameId]) return null;
  let reason = null;
  if (PENALTY.quit && result.quit) reason = 'quit';
  else if (PENALTY.failed && result.details?.failed === true) reason = 'failed';
  else if (bestPossible(result, game) && result.nice < PENALTY.belowShare * bestPossible(result, game)) reason = 'low score';
  else if (PENALTY.naughtyEvery && Math.floor((naughtyBefore + (result.naughty || 0)) / PENALTY.naughtyEvery) > Math.floor(naughtyBefore / PENALTY.naughtyEvery)) reason = 'naughty';
  return reason ? { game: PENALTY.game, reason } : null;
}

// The low-score line scales with what this run could have earned. A game
// with difficulties reports details.bestPossible (the chosen difficulty's
// top score), so an easy mode is not punished twice. Otherwise the cap.
export function bestPossible(result, game) {
  const own = Number(result?.details?.bestPossible);
  if (Number.isFinite(own) && own > 0) return Math.min(own, game?.maxNice || own);
  return game?.maxNice || 0;
}

// The interrupt for a visit (1 = first): { line, segue }. From the sixth
// visit the `later` lines rotate. {visits} is filled in here; {name} by the book.
export function nightmareLine(visit) {
  const n = Math.max(1, Math.floor(visit) || 1);
  const entry = n <= PENALTY.lines.length
    ? PENALTY.lines[n - 1]
    : { line: PENALTY.later[(n - PENALTY.lines.length - 1) % PENALTY.later.length], segue: 'Forty-five seconds.' };
  return { line: entry.line.replaceAll('{visits}', String(n)), segue: entry.segue };
}

// Decay from the chapter's position: 0 = first chapter (full polish),
// 1 = last chapter (cardboard and crayon).
export function chapterDecay(index, story = STORY) {
  const chapter = story[index];
  if (Number.isFinite(chapter?.decay)) return Math.max(0, Math.min(1, chapter.decay));
  return story.length < 2 ? 0 : index / (story.length - 1);
}

export function chapterIndex(id, story = STORY) {
  return story.findIndex(chapter => chapter.id === id);
}

// A chapter is unlocked when every chapter before it is completed.
export function isUnlocked(index, completed, story = STORY) {
  for (let i = 0; i < index; i++) if (!completed[story[i].id]) return false;
  return true;
}
