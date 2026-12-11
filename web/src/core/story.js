// THE STORYLINE. This array is the only place that sets game order.
//
// Reorder chapters by moving entries in this array. Everything else follows:
//   - unlocks: a chapter opens when the chapter before it is finished
//   - decay:   art and UI polish degrade with the chapter's position
//   - nightmare: a chapter can name a nightmare game that plays after its
//     main game ("that night..."), e.g. Santa After Hours.
//
// Text is placeholder until Mr Steve writes the Dickens-style storyline.
// Keep the tone: an innocent bedtime story that lurches, without warning,
// into each game.
//
// Chapter fields
//   id         stable id (progress is stored per chapter id)
//   title      stave heading
//   pages      array of paragraphs, one storybook page each
//   segue      the abrupt line that drops the reader into the game
//   game       game id from games.js, or null for a story-only chapter
//   nightmare  optional game id played straight after `game`
//   decay      optional override 0..1; otherwise derived from position

export const STORY = [
  {
    id: 'prologue',
    title: 'Prologue',
    pages: [
      'Placeholder. Snow was falling, to begin with. There is no doubt whatever about that.',
      'The elves of the North Pole had a noble idea: a book of Christmas games, lovingly made, delivered to every child by the twenty-fifth.'
    ],
    segue: 'They started early. That was their first mistake.',
    game: null
  },
  {
    id: 'stave-1',
    title: 'Stave One: The Paperwork',
    pages: [
      'Placeholder. Before any child could be told a story, the Department required a signature.',
      'The forms were very old and very long, and nobody at the North Pole had read them since the Middle Ages.'
    ],
    segue: 'Sign here. And here. And, regrettably, here.',
    game: 'eula',
    penalty: false
  },
  {
    // From story/storyline-draft-v1.md (Stave Six). Chapters between the EULA
    // and this one slot in as their games arrive.
    id: 'stave-6',
    title: "Stave Six: Old Fuzzywig's",
    pages: [
      'Next the Ghost showed {name} a warehouse, warm and bright, with a fiddler in the corner and a long table white with flour. "Why, it\'s old Fuzzywig\'s!" said the Ghost. "Your Grandma worked here one Christmas, when she was younger than you."',
      'Old Fuzzywig ran the finest cookie-cutting and parcel concern north of the Arctic Circle. Every cookie was cut by hand, exactly along the line, and packed nose-up for shipping so that it arrived the way it was meant to. "Not crumbs," said Fuzzywig. "We do not ship crumbs."',
      'And there on the table lay a stencil that {name} knew at once: the very cookie from the first page of this book. (Editor\'s note: callback!! readers will love this. delete this note before printing)'
    ],
    segue: '"No more work tonight!" cried Fuzzywig. Then: "Kidding. Trace these. Two thousand of them. Ships at dawn."',
    game: 'cookie-cutter'
  },
  {
    id: 'epilogue',
    title: 'Epilogue',
    pages: [
      'Placeholder. And so the book was delivered, a little late and held together with tape, and it was, in its way, perfect.'
    ],
    segue: 'Merry Christmas. Probably.',
    game: null
  }
];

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
  naughtyEvery: 100,
  quit: true,
  oncePerGame: true,
  // Interrupt line per visit (1st, 2nd, ...). The last one repeats. Placeholder
  // until the storyline text lands.
  lines: [
    'That night, the hallway was very long and very dark…',
    'Again. That night, the hallway was longer. And darker.',
    'Again. He remembers you now.',
    'Again. He has been practising his Griddy. And his running.'
  ]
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

export function nightmareLine(visit) {
  return PENALTY.lines[Math.min(PENALTY.lines.length - 1, Math.max(0, visit - 1))];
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
