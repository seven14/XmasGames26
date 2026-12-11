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
    nightmare: 'santa-after-hours'
  },
  {
    id: 'stave-2',
    title: 'Stave Two: Coming Soon',
    pages: [
      'Placeholder for the next game. Upload its demo and prompt and it will slot in here.'
    ],
    segue: 'The elves promised this chapter would be finished by Tuesday.',
    game: null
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
