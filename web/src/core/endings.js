// NICE AND NAUGHTY ENDINGS, AND ACHIEVEMENTS.
//
// The ending is picked by the player's final score when they finish the last
// chapter (the Credits). Chapters can be replayed and the leaderboard stays
// open, so the ending is re-checked every time they finish it again: a
// player can move from one list to the other and back. Each ending and each
// switch is an achievement. Rules and lines come from the storyline draft
// (project file story/storyline-draft-v1.md, "Nice and naughty endings").
//
//   final score = ★ nice − ◆ naughty over EVERY scored run: replaying a
//                 game adds to it (or takes away), so totals keep growing
//                 and big scores are there to be beaten. A nightmare run
//                 takes its toll off the nice total.
//   nice line   = NICE_LINE. Above it: nice ending. Below: naughty ending.
//                 Exactly on it: the nice ending plus a hidden achievement.

// To be set once point values are balanced across games (plan doc, "Point
// values"). 0 means "more nice than naughty".
export const NICE_LINE = 0;

export const ACHIEVEMENTS = [
  { id: 'nice-certified', title: 'Nice List, Certified', icon: '★',
    how: 'Finish the book above the nice line.',
    line: 'The Department has reviewed your file and found nothing. They are suspicious, but they have to let it go.' },
  { id: 'coal-connoisseur', title: 'Coal Connoisseur', icon: '◆',
    how: 'Finish the book below the nice line.',
    line: 'One lump of coal, beautifully modeled. Second best looking thing in the book.' },
  { id: 'turnaround', title: 'A Christmas Turnaround', icon: '↻',
    how: 'Get the naughty ending, then replay and get the nice ending.',
    line: 'Bah, [[mid|humbug]]? Not anymore. Jacob sheds a single, fully rendered tear.' },
  { id: 'relapse', title: 'Relapse', icon: '↺',
    how: 'Get the nice ending, then replay and get the naughty ending.',
    line: 'You were on the Nice List. You had it all. Santa has reopened your file and he is [[not happy, fr|really not happy]].' },
  { id: 'ping-pong', title: 'Paperwork Ping-Pong', icon: '⇄',
    how: 'Switch lists three or more times.',
    line: 'The Department has assigned you a dedicated clerk. She has quit.' },
  { id: 'directors-cut', title: "The Director's Cut", icon: '✂',
    how: 'Play every Deleted Scene at the back of the book.',
    line: 'You read the bit at the back. Nobody reads the bit at the back. The editor would like a word.' },
  { id: 'both-lists', title: 'Both Lists at Once', icon: '?', hidden: true,
    how: 'Finish exactly on the nice line.',
    line: 'Santa checked it twice. Then a third time. Then he gave up and wrote "???" next to your name.' }
];

export function achievement(id) { return ACHIEVEMENTS.find(a => a.id === id) || null; }

// The player's standing from their running total { nice, naughty }.
export function standing(total = {}, niceLine = NICE_LINE) {
  const nice = Math.max(0, Number(total?.nice) || 0);
  const naughty = Math.max(0, Number(total?.naughty) || 0);
  const score = nice - naughty;
  return { nice, naughty, score, onLine: score === niceLine, verdict: score >= niceLine ? 'nice' : 'naughty' };
}

// Record a finished book. Mutates p.endings (history of 'nice' | 'naughty')
// and p.achievements ({ id: unlockedAt }). Returns { ending, switched,
// unlocked: [ids newly unlocked] }.
export function recordEnding(p, st, now = Date.now()) {
  p.endings = Array.isArray(p.endings) ? p.endings : [];
  p.achievements = p.achievements && typeof p.achievements === 'object' ? p.achievements : {};
  const ending = st.verdict;
  const previous = p.endings.at(-1) || null;
  p.endings.push(ending);
  const switches = p.endings.reduce((n, e, i) => n + (i > 0 && e !== p.endings[i - 1] ? 1 : 0), 0);
  const earned = [];
  if (ending === 'nice') earned.push(st.onLine ? 'both-lists' : 'nice-certified');
  else earned.push('coal-connoisseur');
  if (previous === 'naughty' && ending === 'nice') earned.push('turnaround');
  if (previous === 'nice' && ending === 'naughty') earned.push('relapse');
  if (switches >= 3) earned.push('ping-pong');
  const unlocked = earned.filter(id => !p.achievements[id]);
  for (const id of unlocked) p.achievements[id] = now;
  return { ending, switched: !!previous && previous !== ending, switches, unlocked };
}

// Deleted Scenes (story.js EXTRAS): once every scene has been played to the
// end, unlock The Director's Cut. Mutates p.achievements. Returns { unlocked }.
export function recordScenes(p, scenes, now = Date.now()) {
  p.achievements = p.achievements && typeof p.achievements === 'object' ? p.achievements : {};
  const all = scenes.length > 0 && scenes.every(s => p.completed?.[s.id]);
  const unlocked = all && !p.achievements['directors-cut'] ? ['directors-cut'] : [];
  for (const id of unlocked) p.achievements[id] = now;
  return { unlocked };
}
