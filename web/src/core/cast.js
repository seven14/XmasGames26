// THE FAMILY CAST: the cousins, aunts and uncles who appear in the story.
//
// The real family's names are private and never live in this repo. Story
// text names a cast member with a role token such as {@teammate}; the
// storybook fills it from the names the beta Worker serves at /api/cast
// (the CAST_NAMES secret), and falls back to the stand-in names below
// when offline or when no names are set.
//
// The stand-ins keep each part's aunt/uncle and he/she, since the story's
// pronouns are written for the real family. Keys are story roles, so they
// say nothing about who plays the part. Order here is the credits order.

import { read, write } from './store.js';

export const CAST_KEY = 'xg26.cast';

export const CAST = [
  // The cousins
  { key: 'teammate',    group: 'cousin', standIn: 'Holly' },     // keeps asking you to play; saves you a seat
  { key: 'helper',      group: 'cousin', standIn: 'Jasper' },    // loudest "LET ME GET THAT"
  { key: 'organiser',   group: 'cousin', standIn: 'Clementine' },// lines everyone up by height, then by vibes
  { key: 'champ',       group: 'cousin', standIn: 'Marigold' },  // reigning pickle champion
  { key: 'cookie',      group: 'cousin', standIn: 'Teddy' },     // the cookie bandit
  { key: 'decoy',       group: 'cousin', standIn: 'Rupert' },    // helped Grandma hide the decoy pickles
  { key: 'scooter',     group: 'cousin', standIn: 'Archie' },    // always sent to find you
  { key: 'toast',       group: 'cousin', standIn: 'Felix' },     // gives the too-long toast
  { key: 'photobomb',   group: 'cousin', standIn: 'Posy' },      // never in a photo the normal way
  { key: 'sheep',       group: 'cousin', standIn: 'Barnaby' },   // the pageant sheep
  { key: 'dog',         group: 'cousin', standIn: 'Ollie' },     // holds Biscuit (Biscuit wins)
  { key: 'storyteller', group: 'cousin', standIn: 'Rory' },      // tells the hallway story, falls asleep
  { key: 'snorer',      group: 'cousin', standIn: 'Monty' },     // snores like a very small tractor
  { key: 'papercraft',  group: 'cousin', standIn: 'Noelle' },    // made you a paper ornament
  { key: 'scorekeeper', group: 'cousin', standIn: 'Hugo' },      // keeps score, writes you in "just in case"
  { key: 'stocking',    group: 'cousin', standIn: 'Tilly' },     // hangs your stocking, name spelled right
  // The aunts and uncles
  { key: 'candle',      group: 'uncle',  standIn: 'Bertie' },    // lit the candle nobody can put out
  { key: 'narrator',    group: 'uncle',  standIn: 'Clive' },     // reads the bedtime story, does the voices
  { key: 'oven',        group: 'uncle',  standIn: 'Reg' },       // argues about the oven
  { key: 'photo',       group: 'aunt',   standIn: 'Prue' },      // "one quick family photo"
  { key: 'cutters',     group: 'aunt',   standIn: 'Mabel' },     // owns the good cookie cutters
  { key: 'bin',         group: 'aunt',   standIn: 'Dot' },       // keeper of the ornament box
  { key: 'garage',      group: 'uncle',  standIn: 'Alfie' },     // hides in the garage with Grandpa
  { key: 'carols',      group: 'aunt',   standIn: 'Hattie' },    // hums every carol a little early
  { key: 'gingerbread', group: 'uncle',  standIn: 'Percy' },     // builds the leaning gingerbread
  { key: 'milk',        group: 'aunt',   standIn: 'Winnie' },    // leaves a cookie out for the elf
  { key: 'cocoa',       group: 'aunt',   standIn: 'Lottie' },    // makes the best cocoa in the family
  { key: 'lights',      group: 'uncle',  standIn: 'Basil' }      // up a ladder fixing the outside lights
];

const KNOWN = new Set(CAST.map(c => c.key));

const plain = (value, max) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f<>{}[\]]/g, '').trim().slice(0, max) : '';

// Family blocks for the credits, also private: the secret's optional
// "_families" list, [{ "name": "The ... Family", "members": ["role", ...] }].
// Each role lands in one block at most; unknown roles are dropped.
export function cleanFamilies(list) {
  if (!Array.isArray(list)) return [];
  const placed = new Set(), out = [];
  for (const f of list.slice(0, 16)) {
    const name = plain(f?.name, 40);
    const members = (Array.isArray(f?.members) ? f.members : [])
      .filter(k => KNOWN.has(k) && !placed.has(k));
    members.forEach(k => placed.add(k));
    if (name && members.length) out.push({ name, members });
  }
  return out;
}

// What the Worker serves and the device keeps: the names, plus the blocks.
export function cleanCastData(data) {
  const out = cleanCast(data);
  const families = cleanFamilies(data?._families);
  if (families.length) out._families = families;
  return out;
}

// Keep only known roles with short, plain-text names.
export function cleanCast(data) {
  const out = {};
  if (!data || typeof data !== 'object' || Array.isArray(data)) return out;
  for (const [key, value] of Object.entries(data)) {
    if (!KNOWN.has(key)) continue;
    const name = plain(value, 24);
    if (name) out[key] = name;
  }
  return out;
}

// The name for a role: the real one if this device has it, else the stand-in.
export function castName(key) {
  const real = cleanCast(read(CAST_KEY, {}))[key];
  return real || CAST.find(c => c.key === key)?.standIn || key;
}

// Fill every {@role} in a piece of text. {@role.lc} is lower case, for
// pages where the book's capital letters have given up.
export function fillCast(text) {
  return String(text || '').replace(/\{@([a-z]+)(\.lc)?\}/g, (all, key, lc) =>
    !KNOWN.has(key) ? all : lc ? castName(key).toLowerCase() : castName(key));
}

// The credits' family cards: [{ title, elders, kids }], each drawn as one
// block. With private family blocks, one card per family, as listed, and
// anyone left over last. Without them: the cousins, then the aunts and uncles.
export function castCards() {
  const families = cleanFamilies(read(CAST_KEY, {})?._families);
  const byKey = new Map(CAST.map(c => [c.key, c]));
  const card = (title, keys) => ({
    title,
    elders: keys.filter(k => byKey.get(k).group !== 'cousin').map(castName),
    kids: keys.filter(k => byKey.get(k).group === 'cousin').map(castName)
  });
  if (families.length) {
    const placed = new Set(families.flatMap(f => f.members));
    const rest = CAST.filter(c => !placed.has(c.key)).map(c => c.key);
    return [...families.map(f => card(f.name, f.members)), ...(rest.length ? [card('And also', rest)] : [])];
  }
  return [
    card('The Cousins', CAST.filter(c => c.group === 'cousin').map(c => c.key)),
    card('The Aunts and Uncles', CAST.filter(c => c.group !== 'cousin').map(c => c.key))
  ];
}

// "A", "A & B", "A, B & C"
export function andList(names) {
  return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' & ' + names.at(-1);
}

// Fetch the names from the Worker and keep them on this device.
// Fails soft. Resolves true when the names changed.
export async function loadCast(fetchJson) {
  try {
    const data = cleanCastData(await fetchJson());
    const before = JSON.stringify(cleanCastData(read(CAST_KEY, {})));
    if (JSON.stringify(data) === before) return false;
    write(CAST_KEY, data);
    return true;
  } catch (_) {
    return false;
  }
}
