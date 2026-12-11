/* XG26 slang dictionary, shown from Menu > Slang dictionary.
 *
 * Source of truth: the storyline's slang dictionary (project file
 * story/slang-dictionary.md, "In use" table). Regenerate this list from it
 * when the story adds or bans a word. Words "in reserve" are not shown.
 *
 * Story text marks a slangy line as [[slang|plain]]. The left side shows
 * normally; Unc mode (Settings) shows the right side instead.
 *
 * A classic script on purpose: bridge.js loads it on demand into any game
 * page, and the storybook imports it for its side effect. It only sets
 * window.XG26_SLANG = [{ term, unc, example }].
 */
window.XG26_SLANG = [
  {
    "term": "mid",
    "unc": "Average, nothing special, overrated.",
    "example": "Christmas is mid."
  },
  {
    "term": "no cap",
    "unc": "Honestly, no lie.",
    "example": "Probably, no cap."
  },
  {
    "term": "aura",
    "unc": "Confidence, cool factor. People joke about earning or losing \"aura points.\"",
    "example": "a great deal of aura and no experience"
  },
  {
    "term": "cooked",
    "unc": "In big trouble, done for.",
    "example": "He is so cooked."
  },
  {
    "term": "glazing",
    "unc": "Praising someone way too much. Glazing yourself is bragging.",
    "example": "He was glazing himself quite a lot."
  },
  {
    "term": "peak",
    "unc": "The best, wonderful. (Opposite of mid.)",
    "example": "it was peak."
  },
  {
    "term": "Unc",
    "unc": "Short for uncle. What young people call anyone older who is a bit out of touch. Affectionate, mostly.",
    "example": "It's Christmas Day, Unc."
  },
  {
    "term": "lowkey",
    "unc": "A little bit, secretly, quietly.",
    "example": "The elves are lowkey jealous."
  },
  {
    "term": "locked in",
    "unc": "Totally focused.",
    "example": "He is locked in."
  },
  {
    "term": "fr",
    "unc": "\"For real.\" Seriously, truly.",
    "example": "disappointed, fr."
  },
  {
    "term": "L / massive L",
    "unc": "A loss. (A W is a win.)",
    "example": "Massive L."
  },
  {
    "term": "caught in 4K",
    "unc": "Caught on camera with clear proof.",
    "example": "you've got him in 4K"
  },
  {
    "term": "crash out",
    "unc": "Lose your cool, panic or rage, usually loudly.",
    "example": "crashing out for ten minutes"
  },
  {
    "term": "built different",
    "unc": "Unusually good at something, made of tougher stuff.",
    "example": "you're built different"
  },
  {
    "term": "ratioed",
    "unc": "Beaten or out-voted, originally when a reply gets more likes than the post it answers.",
    "example": "Ratioed by retail."
  },
  {
    "term": "don't make it weird",
    "unc": "Don't make things awkward. Used for Jacob's eye-contact warning.",
    "example": "Whatever you do, don't make it weird."
  }
];
