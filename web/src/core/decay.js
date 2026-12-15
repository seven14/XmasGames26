// The global "devolving quality" dial.
//
// decay is 0..1. 0 is the polished first chapter, 1 is the rushed last one.
// Five tiers mirror the EULA game's own five visual stages:
//   0 Stationery   evergreen and burgundy, gold double borders, serif type
//   1 Flicker      fluorescent flicker, Arial creeps in, misaligned panels
//   2 Budget cuts  native browser buttons, wonky tape on notices
//   3 Cardboard    corrugated card, duct tape, staples, torn edges
//   4 Crayon       handwriting, torn paper, sticky-note TODOs
//
// Lift: demos arrive with different native polish. Before decay applies,
// a game is lifted to the shared baseline, so a scrappy demo in chapter 1
// still looks like chapter 1. `lift` tells a game (or the bridge) how much
// of the shared theme and art to layer over its own look.

export const TIERS = ['stationery', 'flicker', 'budget', 'cardboard', 'crayon'];
export const BASELINE_POLISH = 0.85;

export function clamp01(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}

export function profileFor(decay, nativePolish = BASELINE_POLISH) {
  const d = clamp01(decay);
  const tier = Math.min(TIERS.length - 1, Math.floor(d * TIERS.length));
  return {
    decay: d,
    tier,
    tierName: TIERS[tier],
    lift: Math.max(0, BASELINE_POLISH - clamp01(nativePolish)),
    // Knobs for procedural art (see art/kit.js)
    wobble: d * d * 9,                       // px of line jitter at 1x scale
    boil: d > 0.35 ? 6 + d * 6 : 0,          // redraws per second of the jitter
    shading: d < 0.6,                        // gradients and soft shadows
    detail: 1 - d * 0.8,                     // fraction of small details drawn
    palette: d < 0.75 ? 'full' : 'crayon',
    outline: 1 + d * 5,                      // outline width multiplier
    // Knobs for audio (see core/audio.js)
    detune: d * d * 45,                      // cents of random detune per note
    crush: d > 0.7 ? (d - 0.7) / 0.3 : 0     // 0..1 bit-crush amount
  };
}

// Apply the tier to a document so css/theme.css can style it.
export function applyToDocument(profile, root = document.documentElement) {
  root.dataset.decayTier = String(profile.tier);
  root.dataset.decayName = profile.tierName;
  root.style.setProperty('--decay', profile.decay.toFixed(3));
  root.style.setProperty('--wobble', profile.wobble.toFixed(2) + 'px');
  // First stretch of cardboard (Stave Six): the gift edition is still half
  // there, so the book keeps its serif, fleuron and gold-ish rule on card.
  if (profile.tier === 3 && profile.decay < 0.7) root.dataset.decayBlend = 'on';
  else delete root.dataset.decayBlend;
  if (profile.lift > 0.1) root.dataset.lift = 'on';
  else delete root.dataset.lift;
}
