// "Read to me" (beta): the story read aloud by the device's own built-in voice
// (Web Speech API). Nothing is downloaded and nothing leaves the phone.
//
// By request the voice is a male Russian or Chinese system voice, pitched up or
// down. The browser does not report gender, so male voices are found by the names
// the common systems give them (iOS, Android, Windows, macOS). Where no Russian or
// Chinese voice is installed, the best other voice is used instead.
//
// iPhone only starts speech after a tap and cuts off long passages, so the text is
// spoken a sentence group at a time, started from the Read to me button.

const MALE_HINTS = /\b(male|yuri|pavel|dmitri|dmitry|maxim|nikolai|yury|artem|ivan|yu-?shu|li-?mu|kangkang|yunyang|yunxi|yunjian|danny|bin|lee|google русский|google 普通话)\b/i;
const FEMALE_HINTS = /\b(female|milena|katya|irina|svetlana|alina|ekaterina|tatyana|anna|ting-?ting|mei-?jia|sin-?ji|huihui|yaoyao|xiaoxiao|xiaoyi|yating|hanhan|zhiwei|tracy)\b/i;

// Words the system voices stumble on, spelled the way they should sound.
const SOUNDS = [[/\bUnc\b/g, 'Unk'], [/\brizz\b/gi, 'rits'], [/\bgyatt\b/gi, 'gee yat'], [/\bsigma\b/gi, 'sigma'], [/\bskibidi\b/gi, 'skibbidy'], [/\bJacob Shelfley\b/g, 'Jacob Shelf-lee'], [/★/g, 'stars'], [/◆/g, 'naughty points'], [/—/g, ', ']];

export const PITCHES = { low: 'Deeper', high: 'Higher' };
const FX = /\{fx:[a-z0-9]+\}/;
const FX_G = /\{fx:([a-z0-9]+)\}/g;
const PITCH = { low: 0.6, high: 1.6 };

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window ? window.speechSynthesis : null;

export function supported() { return !!synth; }

function lang(v) { return (v.lang || '').toLowerCase().replace('_', '-'); }

// Best automatic voice: male Russian, then male Chinese, then any
// Russian or Chinese, then the device default.
export function pickVoice(voices = synth ? synth.getVoices() : []) {
  const want = ['ru', 'zh'];
  const score = v => (MALE_HINTS.test(v.name) ? 2 : 0) - (FEMALE_HINTS.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  for (const code of want) {
    const found = voices.filter(v => lang(v).startsWith(code)).sort((a, b) => score(b) - score(a));
    if (found.length) return found[0];
  }
  // No such voice installed: fall back to any male-sounding voice, then the default.
  return voices.filter(v => !FEMALE_HINTS.test(v.name)).sort((a, b) => score(b) - score(a))[0] || voices[0] || null;
}

// Pauses (milliseconds) after each kind of break, and how the voice bends for it.
// Easy to tune: the built-in voices rush through punctuation, so the gaps are ours.
export const PAUSE = { clause: 200, sentence: 480, question: 540, exclaim: 520, ellipsis: 750, paragraph: 900 };

// Split text into spoken pieces: one per clause, each with the pause after it and
// a small pitch and rate change (questions lift, exclamations push, sentence ends
// slow down). Lines (\n) are paragraphs and get the longest pause. Pieces stay
// short because iPhone drops long utterances.
export function chunks(text, max = 160) {
  const out = [];
  for (const para of String(text || '').split(/\n+/)) {
    let t = para;
    for (const [from, to] of SOUNDS) t = t.replace(from, to);
    const sentences = t.replace(/\s+/g, ' ').trim().match(/[^.!?…]+(?:[.!?…]+|$)["”’')\]]*\s*/g) || [];
    const first = out.length;
    for (const sentence of sentences) {
      const end = /(\.\.\.|…)["”’')\]\s]*$/.test(sentence) ? 'ellipsis' : /\?["”’')\]\s]*$/.test(sentence) ? 'question' : /!["”’')\]\s]*$/.test(sentence) ? 'exclaim' : 'sentence';
      const quoted = /^\s*["“‘]/.test(sentence);
      // Clauses end at a comma, semicolon or colon; tiny ones join the next.
      // A {fx:name} marker also ends a clause, so the effect lands right after its words.
      const parts = sentence.match(/[^,;:{]+(?:[,;:]+|\{fx:[a-z0-9]+\}[,;:.!?]*|$)\s*/g) || [sentence];
      const clauses = [];
      for (const part of parts) {
        const last = clauses[clauses.length - 1];
        if (last && !FX.test(last) && (last.length < 14 || (last + part).length <= 28)) clauses[clauses.length - 1] = last + part;
        else clauses.push(part);
      }
      clauses.forEach((c, i) => {
        const final = i === clauses.length - 1;
        let pieces = [c];
        while (pieces[pieces.length - 1].length > max) {   // very long clause: cut at a space
          const long = pieces.pop();
          const cut = long.lastIndexOf(' ', max);
          pieces.push(long.slice(0, cut > 0 ? cut : max), long.slice(cut > 0 ? cut : max));
        }
        pieces.forEach((piece, k) => {
          const last = final && k === pieces.length - 1;
          const bend = !last ? { pitch: 1, rate: 0.97 }
            : end === 'question' ? { pitch: 1.14, rate: 1.03 }
            : end === 'exclaim' ? { pitch: 1.18, rate: 1.06 }
            : { pitch: 1, rate: 0.92 };
          const fx = [...piece.matchAll(FX_G)].map(m => m[1]);
          out.push({ text: piece.replace(FX_G, '').trim(), fx, pause: last ? PAUSE[end] : k < pieces.length - 1 ? 0 : PAUSE.clause, pitch: bend.pitch * (quoted ? 1.06 : 1), rate: bend.rate });
        });
      });
    }
    if (out.length > first) out[out.length - 1].pause = PAUSE.paragraph;
  }
  return out.filter(c => /[\p{L}\p{N}]/u.test(c.text));
}

let token = 0;
let onChange = () => {};
let speaking = false;

export function isSpeaking() { return speaking; }
export function onState(fn) { onChange = fn || (() => {}); }
function set(v) { if (speaking !== v) { speaking = v; onChange(v); } }

export function stop() {
  token++;
  if (synth) synth.cancel();
  set(false);
}

// Speak text with { pitch, voiceURI } from Settings. Starts at once, so call it
// straight from a tap.
export function speak(text, { pitch = 'low', voiceURI = '', onFx = null } = {}) {
  if (!synth) return false;
  stop();
  const list = chunks(text);
  if (!list.length) return false;
  const mine = token;
  const voice = (voiceURI && synth.getVoices().find(v => v.voiceURI === voiceURI)) || pickVoice();
  set(true);
  let i = 0;
  const next = () => {
    if (mine !== token) return;
    if (i >= list.length) { set(false); return; }
    const piece = list[i++];
    const u = new SpeechSynthesisUtterance(piece.text);
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.pitch = Math.min(2, (PITCH[pitch] ?? PITCH.low) * piece.pitch);
    u.rate = 0.95 * piece.rate;
    u.onend = () => {
      if (mine !== token) return;
      for (const name of piece.fx || []) onFx?.(name);   // effects fire as the narration reaches them
      const gap = piece.fx?.length ? Math.max(piece.pause, 500) : piece.pause;   // let the effect finish
      if (gap > 0) setTimeout(next, gap); else next();
    };
    u.onerror = e => { if (e.error === 'interrupted' || e.error === 'canceled') return; set(false); };
    synth.speak(u);
  };
  next();
  return true;
}

// Every voice on the device, for the picker: Russian and Chinese first, then by language.
export function listVoices() {
  if (!synth) return [];
  const rank = v => (/^(ru|zh)/.test(lang(v)) ? 0 : 1);
  return synth.getVoices().slice().sort((a, b) => rank(a) - rank(b) || a.lang.localeCompare(b.lang) || a.name.localeCompare(b.name));
}
export function onVoices(fn) { if (synth) synth.addEventListener?.('voiceschanged', fn); }

// Voices load late on Chrome; nudge the list once so the first tap finds them.
if (synth) { synth.getVoices(); synth.addEventListener?.('voiceschanged', () => {}); }
