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

export const ACCENTS = { auto: 'Russian or Chinese, whichever the phone has', ru: 'Russian', zh: 'Chinese' };
export const PITCHES = { low: 'Deeper', high: 'Higher' };
const PITCH = { low: 0.6, high: 1.6 };

const synth = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window ? window.speechSynthesis : null;

export function supported() { return !!synth; }

function lang(v) { return (v.lang || '').toLowerCase().replace('_', '-'); }

// Best voice for the chosen accent: male Russian, then male Chinese, then any
// Russian or Chinese, then the device default.
export function pickVoice(accent = 'auto', voices = synth ? synth.getVoices() : []) {
  const want = accent === 'ru' ? ['ru'] : accent === 'zh' ? ['zh'] : ['ru', 'zh'];
  const score = v => (MALE_HINTS.test(v.name) ? 2 : 0) - (FEMALE_HINTS.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
  for (const code of want) {
    const found = voices.filter(v => lang(v).startsWith(code)).sort((a, b) => score(b) - score(a));
    if (found.length) return found[0];
  }
  // No such voice installed: fall back to any male-sounding voice, then the default.
  return voices.filter(v => !FEMALE_HINTS.test(v.name)).sort((a, b) => score(b) - score(a))[0] || voices[0] || null;
}

// Split into short chunks at sentence ends; iPhone drops long utterances.
export function chunks(text, max = 160) {
  let t = String(text || '');
  for (const [from, to] of SOUNDS) t = t.replace(from, to);
  const sentences = t.replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]*["”’')\]]*\s*/g) || [];
  const out = [];
  let cur = '';
  for (const s of sentences) {
    if (cur && (cur + s).length > max) { out.push(cur.trim()); cur = ''; }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.filter(c => /[\p{L}\p{N}]/u.test(c));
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

// Speak text with { accent, pitch } from Settings. Starts at once, so call it
// straight from a tap.
export function speak(text, { accent = 'auto', pitch = 'low', voiceURI = '' } = {}) {
  if (!synth) return false;
  stop();
  const list = chunks(text);
  if (!list.length) return false;
  const mine = token;
  const voice = (voiceURI && synth.getVoices().find(v => v.voiceURI === voiceURI)) || pickVoice(accent);
  set(true);
  let i = 0;
  const next = () => {
    if (mine !== token) return;
    if (i >= list.length) { set(false); return; }
    const u = new SpeechSynthesisUtterance(list[i++]);
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.pitch = PITCH[pitch] ?? PITCH.low;
    u.rate = 0.95;
    u.onend = next;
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
