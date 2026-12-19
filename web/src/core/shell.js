// The storybook shell. Reads the storyline (story.js), applies the decay
// dial for the chapter on screen, launches games by page navigation and
// collects their results when the player comes back.

import { STORY, BOOK, EXTRAS, GAME_ENDINGS, PENALTY, chapterDecay, chapterIndex, isExtra, isOpen, homeIndex, nightmareFor, nightmareLine, nightmareStake, endingLine } from './story.js';
import { GAMES, game } from './games.js';
import { profileFor, applyToDocument } from './decay.js';
import { KEYS, read, write, remove, profile, displayName, chapterName, storageWorks, exportSave, importSave, progress, saveProgress, settings, saveSettings } from './store.js';
import { XAudio } from './audio.js';
import { Pen, Snow, PRESENT_STYLES, patternQuad, rng } from '../art/kit.js';
import { SantaPuppet } from '../art/santa.js';
import { renderJacob, jacobActing } from '../art/jacob3d.js';
import { qrEncode, drawQr } from './qr.js';
import * as net from './net.js';
import { mountTable, goToSanta, renderTableGuide } from './table.js';
import { fillCast, loadCast } from './cast.js';
import { standing, recordEnding, recordScenes, ACHIEVEMENTS, achievement, NICE_LINE } from './endings.js';
import { prestigeBadge, achievementBadge, ticketBadge, listIcon, PRESTIGE } from '../art/badges.js';
import * as narrate from './narrate.js';
import '../slang.js';   // sets window.XG26_SLANG

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const unlockAll = params.has('unlockall');

const state = {
  view: 'story',
  chapter: 0,
  page: 0,
  room: null,
  table: null
};

const audio = new XAudio({ muted: settings().muted, musicVolume: settings().musicVolume ?? 0.3 });

// ---------- results coming back from a game ----------
function absorbResult() {
  const launch = read(KEYS.launch);
  if (!launch?.id || read('xg26.launchHandled') === launch.id) return null;
  write('xg26.launchHandled', launch.id);
  let result = read(KEYS.result);
  if (!result || result.launchId !== launch.id) {
    // Back in the book with no result for the last launch: the player quit.
    if (Date.now() - (launch.at || 0) > 6 * 3600 * 1000) return null;
    result = { gameId: launch.gameId, chapterId: launch.chapterId, quit: true, nice: 0, naughty: 0 };
    logLeave(launch);
  }
  const p = progress();
  const index = chapterIndex(result.chapterId ?? launch.chapterId, BOOK);
  if (index < 0) return null;
  const chapter = BOOK[index];
  if (result.practice) {
    // Practice never completes a chapter or wakes the nightmare.
    state.chapter = index;
    state.page = chapter.pages.length;
    return { chapter, practice: true, result };
  }
  // Finishing the last chapter decides the ending, every time (replays included).
  let ending = null;
  if (!result.quit && result.gameId === STORY.at(-1).game && chapter === STORY.at(-1)) ending = recordEnding(p, standing(p.total));
  if (p.pending && result.gameId === p.pending.game && result.chapterId === p.pending.chapterId) {
    // The nightmare was played to the end: count it, so the next one is harder.
    // Quitting a nightmare leaves it pending.
    if (!result.quit) { p.nightmares += 1; p.pending = null; }
  } else if (result.gameId === chapter.game) {
    if (!result.quit) p.completed[chapter.id] = true;
    if (!result.quit && isExtra(index)) ending = recordScenes(p, EXTRAS);
    const before = p.naughtyTally;
    p.naughtyTally += result.naughty || 0;
    const due = nightmareFor(chapter, result, game(chapter.game), p, before);
    if (due) {
      if (due.reason !== 'pairing') p.penalized[result.gameId] = true;
      // The toll stake: this run's points or your best on the game, whichever is more.
      p.pending = { chapterId: chapter.id, ...due, stake: nightmareStake(result, p.best[result.gameId]), stakeFrom: game(chapter.game)?.title || chapter.game };
    }
  }
  saveProgress(p);
  state.chapter = index;
  state.page = chapter.pages.length; // land on the segue/result page
  return result.quit ? { chapter, quit: true, ending } : { result, chapter, ending };
}

// Usage for the Games tab and the admin view (never points): a player who
// started a run and came back without a result quit; one who opened the game
// and never pressed Start bounced. The bridge writes xg26.runMeta at Start.
function logLeave(launch) {
  const meta = read('xg26.runMeta');
  const started = meta && meta.launchId === launch.id && meta.gameId === launch.gameId;
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const outbox = read(KEYS.outbox, []);
  const list = Array.isArray(outbox) ? outbox : [];
  list.push({ runId: id, gameId: launch.gameId, kind: started ? 'quit' : 'bounce', at: Date.now(),
    difficulty: started ? meta.difficulty || null : null, ms: started ? Date.now() - meta.startedAt : null });
  write(KEYS.outbox, list.slice(-50));
  remove('xg26.runMeta');
}

// ---------- totals and verdict ----------
// The standing: every run added up, final score against the nice line.
function totals() {
  return standing(progress().total);
}

function renderHeader() {
  // The chip shows this chapter's spelling; its tooltip keeps the filed name.
  $('#player-name').textContent = nameHere();
  $('#player-chip').title = `Your name, as filed by the Department: ${displayName()}`;
  const t = totals();
  const v = $('#verdict');
  v.className = 'badge verdict-' + t.verdict;
  v.textContent = t.verdict === 'nice' ? 'Nice (provisionally)' : 'Naughty';
  $('#totals').textContent = `★ ${t.nice} nice · ◆ ${t.naughty} naughty · score ${t.score}`;
}

// ---------- decay ----------
function applyDecay() {
  $('#player-name').textContent = nameHere();
  const look = profileFor(decayHere());
  applyToDocument(look);
  // Wear and tear between the polished and cardboard tiers (src/wear.js).
  document.querySelectorAll('.view.panel').forEach(el => window.XG26Wear?.apply(el, look.decay, 'book:' + el.id));
  return look;
}

// ---------- story view ----------
let lastResultInfo = null;

// Story text can say {name}: the player's (mangled) name from the EULA, as text.
// {@role} is a family cast member (cast.js); the real names come from the Worker.
// [[slang|plain]] shows the slang, or the plain words in Unc mode.
function nameHere() {
  return chapterName(homeIndex(state.chapter), decayHere());
}
// A deleted scene wears the decay of the chapter it was cut from.
function decayHere() {
  return chapterDecay(homeIndex(state.chapter));
}
function fillName(text) {
  const unc = !!settings().unc;
  return fillCast(text).replaceAll('{name}', nameHere())
    .replace(/\[\[([^|\]]*)\|([^\]]*)\]\]/g, (_, slang, plain) => unc ? plain : slang);
}

function openSlang() {
  const list = $('#slang-list');
  list.replaceChildren();
  [...(window.XG26_SLANG || [])].sort((a, b) => a.term.localeCompare(b.term)).forEach(w => {
    const dt = document.createElement('dt'); dt.textContent = w.term;
    const dd = document.createElement('dd'); dd.textContent = w.unc;
    if (w.example) { const em = document.createElement('em'); em.textContent = ` “${w.example}”`; dd.append(em); }
    list.append(dt, dd);
  });
  $('#slang-dialog').showModal();
}

function renderStory() {
  const chapter = BOOK[state.chapter];
  const extra = isExtra(state.chapter);
  const look = applyDecay();
  const p = progress();
  const unlocked = unlockAll || isOpen(state.chapter, p.completed);
  const totalPages = chapter.pages.length + 1; // last page: segue + play
  state.page = Math.max(0, Math.min(totalPages - 1, state.page));
  const onLast = state.page === totalPages - 1;
  $('#chapter-kicker').textContent = extra ? 'Deleted Scenes · from the back of the book' : `Chapter ${state.chapter + 1} of ${STORY.length}`;
  $('#chapter-title').textContent = chapter.title;
  const text = $('#chapter-text');
  text.replaceChildren();
  state.pageRaw = '';
  if (!unlocked) {
    const para = document.createElement('p');
    para.textContent = extra
      ? `This scene opens when you finish ${BOOK[homeIndex(state.chapter)].title}.`
      : 'This chapter is still being bound. Finish the chapter before it first.';
    text.append(para);
  } else if (!onLast) {
    const para = document.createElement('p');
    state.pageRaw = fillName(pageText(chapter.pages[state.page]));
    setParagraph(para, state.pageRaw.replace(FX_MARK, ''));
    text.append(para);
  }
  narrate.stop();
  fitDropCap();
  turnPage();
  const g = game(chapter.game);
  const pending = p.pending && p.pending.chapterId === chapter.id ? p.pending : null;
  const nightmareOffer = !!pending && onLast;
  const segue = $('#chapter-segue');
  segue.hidden = !(unlocked && onLast);
  segue.textContent = nightmareOffer ? nightmareSegue(pending, p.nightmares, chapter) : fillName(chapter.segue);
  const res = $('#chapter-result');
  res.hidden = !(lastResultInfo && lastResultInfo.chapter === chapter && onLast);
  if (!res.hidden) {
    const r = lastResultInfo.result;
    res.textContent = lastResultInfo.quit ? 'You left before the end. The book noticed.'
      : lastResultInfo.result?.doOver ? 'Do-Over Voucher: that run did not beat your best, so the book did not count it. Try again.'
      : lastResultInfo.practice ? 'That was practice. The book did not count it.'
      : r?.skipped ? `${game(r.gameId)?.title || r.gameId}: skipped. Your phone sat this one out, and the book let it slide.`
      : [game(r.gameId)?.maxNice === 0 ? '' : `${game(r.gameId)?.title || r.gameId}: ★ ${r.nice} nice · ◆ ${r.naughty} naughty.`,
        lastResultInfo.ending].filter(Boolean).join(' ');
    for (const id of lastResultInfo.verdict?.unlocked || []) {
      const a = achievement(id);
      const line = document.createElement('p');
      line.className = 'achievement';
      line.dataset.ui = 'achievement';
      line.textContent = `🏅 Achievement unlocked: ${a.icon} ${a.title}. ${fillName(a.line)}`;
      res.append(line);
    }
  }
  const play = $('#play');
  const nm = nightmareOffer ? game(pending.game) : null;
  play.hidden = !(unlocked && onLast && (g || nm));
  // Play / Play again always sits on its own centered row below Back and Next.
  $('#play-row').hidden = play.hidden;
  play.textContent = nm ? `Dream: ${nm.title}` : g ? (p.completed[chapter.id] ? `Play again: ${g.title}` : `Play: ${g.title}`) : '';
  play.dataset.game = nm ? nm.id : g ? g.id : '';
  // Read to me (beta): only when switched on in Settings and the story page has text.
  $('#read-row').hidden = !(settings().narrate && narrate.supported() && unlocked);
  setReadLabel(false);
  $('#prev').disabled = (state.chapter === 0 || extra) && state.page === 0;
  // A deleted scene ends back at Contents rather than running on into the next one.
  const canAdvance = !onLast || (!nightmareOffer && (extra || (state.chapter < STORY.length - 1 && (unlockAll || !chapter.game || p.completed[chapter.id]))));
  $('#next').hidden = !canAdvance;
  $('#next').textContent = onLast ? (extra ? 'Back to Contents ▶' : 'Next chapter ▶') : 'Turn the page ▶';
  // "The glowing rectangle is a button": exactly one button glows as the way
  // on (css/glow.css). Next when it is showing, otherwise Play (or the
  // nightmare's Dream). A replay beside Next gets its own Play again glow.
  glow($('#next'), canAdvance ? 'next' : null);
  glow(play, play.hidden ? null : !canAdvance ? 'next' : (g && !nm && p.completed[chapter.id]) ? 'replay' : null);
  if (onLast && !chapter.game && !extra && state.chapter < STORY.length - 1 && !p.completed[chapter.id]) {
    p.completed[chapter.id] = true; // story-only chapters complete when read
    saveProgress(p);
  }
  $('#page-number').textContent = `— ${state.page + 1} of ${totalPages} —`;
  // Which way up this page plays best: the book is upright; the last page
  // switches to the way the coming game wants to be held.
  const slot = $('#orient-slot');
  slot.replaceChildren();
  const ob = unlocked && window.XG26Orient?.badge(window.XG26Orient.best(onLast && (g || nm) ? (nm || g).id : 'book'));
  if (ob) slot.append(ob);
  // The title page offers to continue a book from another device.
  $('#have-book-row').hidden = !(state.chapter === 0 && state.page === 0);
  drawIllustration(look, nightmareOffer ? 'chase' : g?.nightmare ? 'alert' : 'patrol', state.chapter);
}

function setReadLabel(on) {
  const b = $('#read-aloud');
  b.textContent = on ? '⏹ Stop reading' : '🔊 Read to me';
  b.setAttribute('aria-pressed', on ? 'true' : 'false');
}
// Fill the voice picker with every voice this device has; voices can arrive late.
function fillVoices() {
  const sel = $('#set-narrate-voice');
  if (!sel) return;
  const chosen = settings().narrateVoice || '';
  sel.replaceChildren(new Option('Automatic (Russian or Chinese male)', ''));
  for (const v of narrate.listVoices()) sel.append(new Option(`${v.name} (${v.lang})`, v.voiceURI));
  sel.value = [...sel.options].some(o => o.value === chosen) ? chosen : '';
}
function readAloud() {
  if (narrate.isSpeaking()) { narrate.stop(); return; }
  const s = settings();
  const text = [state.page === 0 ? $('#chapter-title').textContent : '', state.pageRaw || $('#chapter-text').textContent, $('#chapter-segue').hidden ? '' : $('#chapter-segue').textContent].filter(Boolean).join('\n');
  audio.unlock();
  narrate.speak(text, { pitch: s.narratePitch, voiceURI: s.narrateVoice, onFx: playFx });
}

// Sound effects named in story text as {fx:parp0}; only Read to me plays them.
const FX_MARK = /\{fx:[a-z0-9]+\}/g;
function playFx(name) {
  const m = /^parp([0-3])$/.exec(name);
  if (m) audio.cue('parp', Number(m[1]));
}

// Mark (or unmark) a button with one of the shared glows in css/glow.css.
function glow(button, kind) {
  button.classList.toggle('xg-glow', !!kind);
  if (kind) button.dataset.glow = kind;
  else delete button.dataset.glow;
}

// Opening quotes and brackets hang in the margin (their own out-of-flow span),
// so the drop cap is the first real letter, never a "(" or a quote mark.
function setParagraph(para, text) {
  const m = /^([("“‘'\[]+)([\s\S]+)$/.exec(text);
  if (m) {
    const lead = document.createElement('span');
    lead.className = 'lead-punct';
    lead.textContent = m[1];
    para.append(lead, m[2]);
  } else para.textContent = text;
}

// Drop cap: the first letter sinks as many lines as the paragraph can carry,
// so it always sits on a baseline of the text beside it. 3+ lines: a three
// line cap; 2 lines: a two line cap; 1 line: a raised cap on the first
// baseline (a sunk cap would leave a hole under a one-line page). Measured
// without the cap, at the current width, font and decay; refitted on resize.
function fitDropCap() {
  const para = $('#chapter-text p');
  if (!para) return;
  para.removeAttribute('data-cap');
  const lh = parseFloat(getComputedStyle(para).lineHeight) || 28;
  const lines = Math.round(para.getBoundingClientRect().height / lh);
  para.dataset.cap = lines >= 3 ? '3' : lines === 2 ? '2' : '1';
  // Chrome does not restyle ::first-letter on an attribute change alone.
  const last = para.lastChild;
  if (last) last.replaceWith(last.textContent);
}
let capWidth = 0;
new ResizeObserver(([entry]) => {
  const width = Math.round(entry.contentRect.width);
  if (width !== capWidth) { capWidth = width; fitDropCap(); }
}).observe(document.getElementById('chapter-text'));
document.fonts?.ready.then(fitDropCap);

// A gentle page turn. Late chapters "could not afford" it: a jump cut.
function turnPage() {
  const page = $('#view-story');
  page.classList.remove('turning');
  void page.offsetWidth;
  page.classList.add('turning');
}

function launch(gameId, { room = null } = {}) {
  const g = game(gameId);
  if (!g) return;
  const chapter = BOOK[state.chapter];
  write(KEYS.launch, {
    id: Math.random().toString(36).slice(2) + Date.now().toString(36),
    gameId: g.id,
    chapterId: chapter.id,
    decay: decayHere(),
    displayName: nameHere(),   // this chapter's spelling of the player's name
    ...nightmareLaunch(gameId, chapter),
    // Leaving this run early would start the nightmare: the game's Exit says so.
    quitPenalty: !!nightmareFor(chapter, { gameId: g.id, quit: true }, g, progress(), progress().naughtyTally),
    room,
    returnUrl: location.href.split('?')[0] + '?chapter=' + encodeURIComponent(chapter.id),
    at: Date.now()
  });
  audio.cue('page');
  location.href = new URL(g.path, location.href).href;
}

// Nightmare launch context: the toll stake and the repeat level (1 = first time).
function nightmareLaunch(gameId, chapter) {
  const p = progress();
  const pending = p.pending && p.pending.chapterId === chapter.id && p.pending.game === gameId ? p.pending : null;
  if (!pending && !game(gameId)?.nightmare) return { nightmare: false };
  return {
    nightmare: true,
    reason: pending?.reason || 'practice',
    level: p.nightmares + 1,
    stake: pending ? pending.stake : p.best[chapter.game]?.nice ?? 0,
    stakeFrom: pending ? pending.stakeFrom : game(chapter.game)?.title || null
  };
}

// The interrupt: what Santa saw (by the game that sent you), else why,
// then the visit's line and its segue.
function nightmareSegue(pending, count, chapter) {
  const why = { quit: 'Nobody quits on Christmas Eve.', failed: 'That did not go well.', 'low score': 'That was not your best work.',
    naughty: 'The naughty points were piling up.' }[pending.reason] || '';
  const saw = PENALTY.saw[chapter?.game] || why;
  const { line, segue } = nightmareLine(count + 1);
  return fillName([saw, line, segue].filter(Boolean).join(' '));
}

// A page can be { nice, naughty }: pick by the player's current verdict.
function pageText(page) {
  return page && typeof page === 'object' ? page[totals().verdict] ?? page.nice : page;
}

// One ending line for a finished run, picked once and kept for re-renders.
function endingFor(result, chapter) {
  const endings = result.gameId === chapter.game ? chapter.endings : GAME_ENDINGS[result.gameId];
  const line = endingLine(result, game(result.gameId), endings);
  if (!line) return '';
  const d = result.details || {};
  return fillName(line.replaceAll('{cut}', String(d.cut ?? 0)).replaceAll('{catches}', String(d.catches ?? 0))
    .replaceAll('{visits}', String(progress().nightmares || 1)));
}

// ---------- illustration ----------
// A small engraved "plate" for each chapter: night sky, the village roofline,
// a snowbank with presents resting on it, and Santa peeking over the drift.
// The roofline, moon and lit windows are seeded by chapter, so each chapter
// has its own plate; the decay look makes the lines wobble, drops the
// shading and swaps to the crayon palette, like the rest of the book.
const JACOB_3D_FROM = chapterIndex('stave-4', BOOK);
let jacobDetail = 1, jacobCost = 8, jacobPointer = null, jacobLast = 0;
addEventListener('pointermove', e => { jacobPointer = [e.clientX, e.clientY]; }, { passive: true });
const snow = new Snow(70);
const farSnow = new Snow(90, 31);
let illoLook = null, illoMood = 'patrol', illoSeed = 0;
function drawIllustration(look, mood, seed = 0) { illoLook = look; illoMood = mood; illoSeed = seed; }
function illustrationFrame(t) {
  const c = $('#illustration');
  if (!c.offsetParent || !illoLook) return;
  // Jacob's routine does not need 60 fps; redrawing the plate at about 30 keeps phones cool.
  if (illoSeed >= JACOB_3D_FROM && illoSeed < STORY.length && t - jacobLast < 0.032) return;
  jacobLast = t;
  const r = c.getBoundingClientRect();
  const ratio = Math.min(2, devicePixelRatio || 1);
  if (c.width !== Math.round(r.width * ratio) || c.height !== Math.round(r.height * ratio)) {
    c.width = Math.round(r.width * ratio); c.height = Math.round(r.height * ratio);
  }
  const ctx = c.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const w = r.width, h = r.height, look = illoLook, crayon = look.palette === 'crayon';
  const pen = new Pen(ctx, look);
  pen.tick(t);
  const rand = rng(1000 + illoSeed * 977);
  // sky
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, crayon ? '#10206a' : '#0a1626');
  sky.addColorStop(0.7, crayon ? '#10206a' : look.shading ? '#16334a' : '#112a40');
  sky.addColorStop(1, crayon ? '#10206a' : '#1d4256');
  ctx.fillStyle = look.shading ? sky : (crayon ? '#10206a' : '#122a40');
  ctx.fillRect(0, 0, w, h);
  // stars, twinkling
  for (let i = 0; i < 40; i++) {
    const sx = rand() * w, sy = rand() * h * 0.55, tw = 0.5 + 0.5 * Math.sin(t * (1 + rand() * 2) + i);
    ctx.fillStyle = `rgba(255,246,220,${(0.35 + 0.5 * tw) * pen.look.detail})`;
    ctx.fillRect(sx, sy, 1.4, 1.4);
  }
  // moon, a different phase each chapter
  const mx = w * (0.18 + rand() * 0.3), my = h * (0.2 + rand() * 0.1), mr = Math.max(9, h * 0.085);
  if (look.shading) {
    const glow = ctx.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 4);
    glow.addColorStop(0, 'rgba(255,240,200,0.28)'); glow.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
  }
  pen.ellipse(mx, my, mr, mr, 11);
  pen.paint(crayon ? '#ffe14a' : '#f6ecd0', { outline: crayon, width: 1.2 });
  const phase = (illoSeed % 5) / 5;
  if (phase > 0) {
    ctx.save(); pen.ellipse(mx, my, mr, mr, 11); ctx.clip();
    ctx.fillStyle = crayon ? '#10206a' : '#122a40';
    ctx.beginPath(); ctx.arc(mx + mr * (2.1 - phase * 1.4), my - mr * 0.2, mr * 1.05, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  farSnow.draw(ctx, w, h, t * 0.6, look.decay, 0.45);
  // the village roofline, with lit windows
  const horizon = h * 0.7;
  let x = -10, k = 0;
  while (x < w + 10) {
    const bw = 34 + rand() * 46, bh = h * (0.12 + rand() * 0.14), peak = bh * (0.3 + rand() * 0.3);
    const base = horizon + 6;
    pen.path([[x, base], [x, base - bh], [x + bw / 2, base - bh - peak], [x + bw, base - bh], [x + bw, base]], true, 40 + k, 1);
    pen.paint(crayon ? '#2a2a2a' : '#0c1f2a', { outline: crayon, width: 1.2 });
    if (rand() < 0.75) { // chimney
      const cx = x + bw * (0.6 + rand() * 0.2);
      pen.path([[cx, base - bh - peak * 0.5], [cx, base - bh - peak * 0.9], [cx + 7, base - bh - peak * 0.9], [cx + 7, base - bh - peak * 0.3]], true, 60 + k, 1);
      pen.paint(crayon ? '#2a2a2a' : '#0c1f2a', { outline: crayon, width: 1 });
    }
    const lit = rand();
    if (lit < 0.7 && pen.detail(70 + k)) { // a warm window
      const wx = x + bw * (0.25 + rand() * 0.4), wy = base - bh * 0.7, ws = Math.max(5, bh * 0.22);
      if (look.shading) {
        const g = ctx.createRadialGradient(wx + ws / 2, wy + ws / 2, 1, wx + ws / 2, wy + ws / 2, ws * 2);
        g.addColorStop(0, 'rgba(255,200,110,0.45)'); g.addColorStop(1, 'rgba(255,200,110,0)');
        ctx.fillStyle = g; ctx.fillRect(wx - ws * 2, wy - ws * 2, ws * 5, ws * 5);
      }
      ctx.fillStyle = crayon ? '#ffd000' : '#f3c46a';
      ctx.fillRect(wx, wy, ws, ws * 1.2);
      ctx.fillStyle = crayon ? '#2a2a2a' : '#0c1f2a';
      ctx.fillRect(wx + ws / 2 - 0.6, wy, 1.2, ws * 1.2);
      ctx.fillRect(wx, wy + ws * 0.6 - 0.6, ws, 1.2);
    }
    x += bw + 2 + rand() * 10; k++;
  }
  // Santa peeks over the drift from the right
  const santa = new SantaPuppet(pen);
  const peek = illoMood === 'chase' ? 0.85 : 0.6 + 0.05 * Math.sin(t * 1.3);
  const sScale = Math.min(0.25, h / 740);
  santa.head(w - Math.max(56, h * 0.42), h + 40 - peek * h * 0.7, sScale, illoMood, { tilt: -0.25 + 0.05 * Math.sin(t), blink: t % 5 < 0.15 });
  // the snowbank, drawn over Santa's chin and under the presents
  const ground = gx => h - h * 0.2 - Math.sin(gx / w * Math.PI * 1.4 + illoSeed) * h * 0.04;
  const pts = [[0, h]];
  for (let i = 0; i <= 16; i++) pts.push([i / 16 * w, ground(i / 16 * w)]);
  pts.push([w, h]);
  pen.path(pts, true, 90, 1);
  if (look.shading) {
    const sg = ctx.createLinearGradient(0, h * 0.75, 0, h);
    sg.addColorStop(0, '#eef3f4'); sg.addColorStop(1, '#bccbd3');
    ctx.fillStyle = sg; ctx.fill();
  } else pen.paint('#f2f4f4', { outline: crayon, width: 1.4 });
  // From Stave Four, Jacob has depth. He stands on the drift, lit, ignoring the decay, and
  // acts out a different routine in every chapter (see jacobActing). His own cost is
  // watched: if a frame takes too long he drops to a lighter model.
  if (illoSeed >= JACOB_3D_FROM && illoSeed < STORY.length && h > 90) {
    const jh = Math.min(h * 0.66, 160), jx = w - Math.max(125, h * 0.95), jy = ground(jx) + 4;
    const rm = document.documentElement.dataset.reduceMotion === 'on';
    const act = rm ? { action: 'stance', actionT: 0.5, yaw: 0 } : jacobActing(t, illoSeed);
    let look = [-0.45, -0.1];
    if (jacobPointer) { const r = c.getBoundingClientRect(), dx = jacobPointer[0] - (r.left + jx), dy = jacobPointer[1] - (r.top + jy - jh * 0.8), d = Math.hypot(dx, dy) || 1; look = [dx / d, dy / d]; }
    const t0 = performance.now();
    renderJacob(ctx, jx, jy, jh, { t, still: rm, ...act, look, detail: jacobDetail, supersample: 1.4 });
    const cost = performance.now() - t0;
    jacobCost = jacobCost * 0.9 + cost * 0.1;
    if (jacobCost > 14) jacobDetail = 0; else if (jacobCost < 5 && jacobDetail < 1) jacobDetail = 1;
  }
  // presents resting on the snow, told apart by pattern as well as colour
  const size = Math.max(22, Math.min(40, h * 0.2));
  PRESENT_STYLES.forEach((s, i) => {
    const bw = size * (1 - (i % 2) * 0.15), bh = size * (0.95 - (i % 2) * 0.2);
    const px = w * 0.06 + i * (size * 1.25);
    const py = ground(px + bw / 2) + 3;
    if (look.shading) { ctx.fillStyle = 'rgba(40,60,80,0.22)'; ctx.beginPath(); ctx.ellipse(px + bw / 2, py, bw * 0.62, 3.5, 0, 0, Math.PI * 2); ctx.fill(); }
    pen.path([[px, py - bh], [px + bw, py - bh], [px + bw, py], [px, py]], true, 100 + i, 1);
    pen.paint(s.body, { shade: s.side, outline: crayon || look.decay > 0.5, width: 1.2, extent: bh });
    patternQuad(ctx, [[px, py - bh], [px + bw, py - bh], [px + bw, py], [px, py]], s.pattern, '#ffffff55', 0.6);
    ctx.fillStyle = s.ribbon;
    ctx.fillRect(px + bw / 2 - 3, py - bh, 6, bh);
    ctx.fillRect(px, py - bh * 0.55 - 2.5, bw, 5);
    ctx.beginPath(); ctx.ellipse(px + bw / 2 - 5, py - bh - 3, 5, 3, -0.5, 0, Math.PI * 2);
    ctx.ellipse(px + bw / 2 + 5, py - bh - 3, 5, 3, 0.5, 0, Math.PI * 2); ctx.fill();
  });
  snow.draw(ctx, w, h, t, look.decay, Math.min(1, h / 260));
  // a soft vignette, while there is still a budget for vignettes
  if (look.shading) {
    const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.4, w / 2, h / 2, Math.max(w, h) * 0.75);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(4,10,18,0.45)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
  }
}
function loop(now) {
  illustrationFrame(now / 1000);
  requestAnimationFrame(loop);
}

// ---------- contents ----------
// Contents-row button icons: an open book (Read) and a play disc (Play).
// Inline SVG so they survive every decay tier, which strips button styling.
function btnIcon(kind) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '18'); svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'btn-ic');
  const add = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); svg.append(n); };
  if (kind === 'read') {
    add('path', { d: 'M2 5c3-1.2 6-1.2 10 1 4-2.2 7-2.2 10-1v14c-3-1.2-6-1.2-10 1-4-2.2-7-2.2-10-1z', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linejoin': 'round' });
    add('path', { d: 'M12 6v14', stroke: 'currentColor', 'stroke-width': '2' });
  } else {
    add('circle', { cx: '12', cy: '12', r: '10', fill: 'currentColor' });
    add('path', { d: 'M9.5 7.5v9l7-4.5z', class: 'btn-ic-cut' });
  }
  return svg;
}

function renderContents() {
  applyDecay();
  const p = progress();
  const list = $('#contents');
  list.replaceChildren();
  const scenes = $('#extras');
  scenes.replaceChildren();
  // Once the whole story is done, every chapter with a game gets a Play shortcut.
  const storyDone = unlockAll || !!p.completed[STORY.at(-1).id] || (Array.isArray(p.endings) && p.endings.length > 0);
  let lit = false; // the first open, unfinished story chapter's Read glows
  BOOK.forEach((chapter, i) => {
    const li = document.createElement('li');
    const left = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = isExtra(i) ? chapter.title : `${i + 1}. ${chapter.title}`;
    const meta = document.createElement('div');
    meta.className = 'meta';
    const g = game(chapter.game);
    const best = g && p.best[g.id];
    const extras = [g ? g.title : 'Story only'];
    if (chapter.nightmare) extras.push('then ' + (game(chapter.nightmare)?.title || chapter.nightmare));
    if (best) extras.push(`best ★${best.nice} ◆${best.naughty}`);
    meta.textContent = extras.join(' · ');
    left.append(title, meta);
    const status = document.createElement('span');
    const unlocked = unlockAll || isOpen(i, p.completed);
    const done = !!p.completed[chapter.id];
    status.className = 'state ' + (done ? 'done' : unlocked ? 'open' : 'locked');
    status.textContent = done ? 'Done' : unlocked ? 'Open' : 'Locked';
    if (isExtra(i) && !unlocked) meta.textContent += ` · opens after ${BOOK[homeIndex(i)].title}`;
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'button secondary read-btn';
    go.append(btnIcon('read'), document.createTextNode('Read'));
    go.disabled = !unlocked;
    go.onclick = () => { state.chapter = i; state.page = 0; show('story'); };
    if (!lit && unlocked && !done && !isExtra(i)) { lit = true; glow(go, 'next'); }
    const buttons = document.createElement('div');
    buttons.className = 'row-buttons';
    buttons.append(go);
    if (storyDone && unlocked && g && !g.hub) {
      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'button secondary play-btn';
      jump.append(btnIcon('play'), document.createTextNode('Play'));
      jump.setAttribute('aria-label', `Play ${g.title} without re-reading the chapter`);
      jump.onclick = () => { state.chapter = i; state.page = 0; lastResultInfo = null; launch(g.id); };
      buttons.append(jump);
    }
    li.append(left, status, buttons);
    (isExtra(i) ? scenes : list).append(li);
  });
}

// ---------- leaderboard ----------
// Three tabs: the global top 5 on each list, game popularity, and "Your
// file" (standing, achievements, personal bests), so nothing pushes the rest down.
const LISTS_TABS = ['board', 'games', 'file'];
let listsTab = 'board';
function showListsTab(which, focus = false) {
  listsTab = LISTS_TABS.includes(which) ? which : 'board';
  if (listsTab === 'games') renderGames();
  for (const key of LISTS_TABS) {
    const panel = '#lists-' + key;
    const tab = $('#lists-tab-' + key), on = key === listsTab;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $(panel).hidden = !on;
    if (on && focus) tab.focus();
  }
}

async function renderLeaderboard() {
  applyDecay();
  showListsTab(listsTab);
  const p = progress();
  const table = $('#bests');
  table.innerHTML = '<tr><th>Game</th><th>★ Nice</th><th>◆ Naughty</th></tr>';
  for (const g of Object.values(GAMES).filter(g => !g.hub)) {
    const best = p.best[g.id];
    const tr = document.createElement('tr');
    for (const v of [g.title, best ? best.nice : '–', best ? best.naughty : '–']) {
      const td = document.createElement('td');
      td.textContent = v;
      tr.append(td);
    }
    table.append(tr);
  }
  renderAchievements(p);
  renderTickets();
  const status = $('#lists-status');
  status.hidden = false;
  status.textContent = 'Fetching the lists from the North Pole…';
  try {
    await net.flushOutbox().catch(() => 0);
    const data = await net.leaderboard();
    rankNews(data.place);
    status.hidden = true;
    fillBoard($('#nice-list'), data.nice, 'nice', data.me);
    fillBoard($('#naughty-list'), data.naughty, 'naughty', data.me);
    myPlace(data);
  } catch (e) {
    status.textContent = settings().online === false
      ? 'Online lists are turned off in Settings. Your scores are kept on this device.'
      : 'The lists are offline right now. Your scores are saved on this device and will be sent later.';
    $('#nice-list').replaceChildren();
    $('#naughty-list').replaceChildren();
    $('#my-place').hidden = true;
  }
}

// Where you are when you are not in the top 5 (or not online yet).
function myPlace(data) {
  const el = $('#my-place'), place = data?.place;
  const inTop = [...(data?.nice || []), ...(data?.naughty || [])].some(r => data.me && r.id === data.me);
  if (!place || inTop) { el.hidden = true; return; }
  el.hidden = false;
  el.textContent = `You are #${place.rank} of ${place.of} on the ${LIST_NAME[place.list]} (score ${place.score}). Replay chapters to climb into the top 5.`;
}

// ---------- rank news: tell the player when their place on the lists moves ----------
const LIST_NAME = { nice: '★ Nice List', naughty: '◆ Naughty List' };
function rankNews(place) {
  if (!place) return;
  const before = read('xg26.place');
  write('xg26.place', { list: place.list, rank: place.rank, at: Date.now() });
  if (!before || (before.list === place.list && before.rank === place.rank)) return;
  const where = `#${place.rank} on the ${LIST_NAME[place.list]}`;
  let text;
  if (before.list !== place.list) text = place.list === 'nice' ? `You crossed over. You are now ${where}. The Department is reviewing this.` : `You slid onto the naughty side. You are now ${where}.`;
  else if (place.rank < before.rank) text = place.rank === 1 ? `You are #1 on the ${LIST_NAME[place.list]}. Everyone else is coming for you.` : `You moved up to ${where}.`;
  else text = `Someone passed you. You are now ${where}. Replay a chapter to take it back.`;
  const box = $('#rank-news');
  box.querySelector('span').textContent = (place.rank < before.rank && before.list === place.list ? '▲ ' : before.list === place.list ? '▼ ' : '⇄ ') + text;
  box.hidden = false;
}

async function checkPlace() {
  if (settings().online === false || document.hidden) return;
  try { await net.flushOutbox().catch(() => 0); await net.syncBook().catch(() => false); rankNews((await net.leaderboard()).place); } catch (_) {}
}

// ---------- carry the book between devices ----------
// Plain on purpose: Settings, codes and the choice of book carry no ragebait.
const link = { code: null, expires: 0, timer: 0, peeked: null };
const spaced = code => code.length === 8 ? code.slice(0, 4) + ' ' + code.slice(4) : code.slice(0, 3) + ' ' + code.slice(3);
function stopLinkCode(text = '') {
  clearInterval(link.timer);
  link.code = null;
  $('#link-panel').hidden = true;
  $('#link-show').textContent = 'Show a code for another device';
  $('#link-status').textContent = text;
}
async function showLinkCode() {
  const status = $('#link-status');
  if (settings().online === false) { status.textContent = 'This needs the online lists. Turn on “Send my scores to the online lists” first.'; return; }
  status.textContent = 'Asking the North Pole for a code…';
  try {
    const { code, expires } = await net.newLinkCode();
    link.code = code; link.expires = expires;
    $('#link-code').textContent = spaced(code);
    $('#link-code').setAttribute('aria-label', 'Code: ' + code.split('').join(' '));
    const qr = qrEncode(net.linkUrl(code), 'M');
    const canvas = $('#link-qr'), quiet = 4;
    const moduleSize = Math.max(2, Math.floor(240 / (qr.size + quiet * 2)));
    canvas.width = canvas.height = moduleSize * (qr.size + quiet * 2);
    drawQr(canvas.getContext('2d'), qr, 0, 0, moduleSize, { quiet });
    $('#link-panel').hidden = false;
    $('#link-show').textContent = 'Show a new code';
    status.textContent = '';
    const tick = () => {
      const left = Math.max(0, Math.round((link.expires - Date.now()) / 1000));
      if (!left) { stopLinkCode('That code has expired. Show a new one when the other device is ready.'); return; }
      $('#link-expiry').textContent = `Works once, for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} more.`;
    };
    clearInterval(link.timer);
    link.timer = setInterval(tick, 1000);
    tick();
  } catch (e) {
    stopLinkCode(e.status === 409 || e.status === 429 ? '✗ ' + (e.message || 'Not right now.') : '✗ The North Pole could not be reached. Check the connection and try again.');
  }
}

function openHaveBook(code = '') {
  $('#have-form').hidden = false;
  $('#have-confirm').hidden = true;
  $('#have-status').textContent = '';
  $('#have-code').value = net.normalizeLinkCode(code);
  link.peeked = null;
  if (!$('#have-dialog').open) $('#have-dialog').showModal();
  if (code) checkHaveCode(); else $('#have-code').focus();
}
const bookLine = s => `${s.name ? s.name + '’s book' : 'a book with no name yet'}: ${s.chapters === 1 ? '1 chapter' : s.chapters + ' chapters'} done, ★ ${Number(s.nice).toLocaleString()} nice · ◆ ${Number(s.naughty).toLocaleString()} naughty.`;
async function checkHaveCode() {
  const code = net.normalizeLinkCode($('#have-code').value);
  const status = $('#have-status');
  if (code.length !== 6 && code.length !== 8) { status.textContent = 'Codes are 6 characters, or 8 for a recovery code from the admin.'; return; }
  if (settings().online === false) { status.textContent = 'This needs the online lists. Turn on “Send my scores to the online lists” in Settings first.'; return; }
  status.textContent = 'Checking…';
  try {
    const { summary } = await net.peekLinkCode(code);
    link.peeked = code;
    status.textContent = '';
    $('#have-summary').textContent = 'This is ' + bookLine(summary);
    const p = progress();
    const here = net.hasLocalBook();
    const mine = { name: profile()?.futureDisplayName, chapters: Object.values(p.completed).filter(Boolean).length, nice: p.total.nice, naughty: p.total.naughty };
    // A device that already has a book keeps only one: the two are never added together.
    $('#have-choice').textContent = here
      ? `This device already has ${bookLine(mine)} You can keep only one here. If you continue the book from the code, the book on this device is thrown away and its points leave the lists.`
      : 'Continue this book on this device? Both devices keep working afterwards.';
    $('#have-take').textContent = here ? 'Keep the book from the code' : 'Continue this book';
    $('#have-keep').textContent = here ? 'Keep the book on this device' : 'Cancel';
    $('#have-form').hidden = true;
    $('#have-confirm').hidden = false;
    $('#have-take').focus();
  } catch (e) {
    status.textContent = '✗ ' + (e.status && e.message ? e.message : 'The North Pole could not be reached. Check the connection and try again.');
  }
}
async function takeHaveBook() {
  const status = $('#have-status');
  status.textContent = 'Opening your book…';
  $('#have-take').disabled = true;
  try {
    await net.claimLinkCode(link.peeked);
    status.textContent = '✓ Done. Opening your book…';
    setTimeout(() => location.replace(location.pathname), 500);
  } catch (e) {
    $('#have-take').disabled = false;
    status.textContent = '✗ ' + (e.status && e.message ? e.message : 'The North Pole could not be reached. Nothing changed on this device. Try again.');
  }
}

// Your standing and achievements. Hidden ones stay secret until earned.
function renderAchievements(p) {
  const t = totals();
  $('#standing').textContent = `Right now you are on the ${t.verdict === 'nice' ? '★ Nice' : '◆ Naughty'} List: ★ ${t.nice} − ◆ ${t.naughty} = ${t.score}.`
    + (p.endings.length ? ` You have finished the book ${p.endings.length === 1 ? 'once' : p.endings.length + ' times'}.` : ' Finish the book to make it official.');
  const list = $('#achievements');
  list.replaceChildren();
  for (const a of ACHIEVEMENTS) {
    const got = p.achievements[a.id];
    const secret = !got && a.hidden;
    const li = document.createElement('li');
    li.className = got ? 'ach-got' : 'ach-locked';
    const art = document.createElement('span');
    art.className = 'ach-art';
    // A hidden achievement keeps its drawing secret too until it is earned.
    art.innerHTML = secret ? achievementBadge('', false, 56, 'hidden achievement') : achievementBadge(a.id, !!got, 56, a.title);
    const text = document.createElement('span');
    text.className = 'ach-text';
    const title = document.createElement('strong');
    title.textContent = got ? a.title : secret ? '???' : a.title;
    const state = document.createElement('span');
    state.className = 'ach-state';
    state.textContent = got ? '✓ Unlocked' : '🔒 Locked';
    const how = document.createElement('span');
    how.className = 'ach-how';
    how.textContent = got ? fillName(a.line) : secret ? 'A hidden one.' : a.how;
    text.append(title, state, how);
    li.append(art, text);
    list.append(li);
  }
}

// Scratch ticket achievements and the collection book. The Scratch-Off Kiosk
// keeps the ticket ledger and copies a summary to xg26.ticketFile for here.
function renderTickets() {
  const file = read('xg26.ticketFile');
  const box = $('#ticket-file');
  const list = $('#ticket-achievements');
  list.replaceChildren();
  const vouchers = read('xg26.ticketVouchers');
  const waiting = (Array.isArray(vouchers) ? vouchers.length : 0) + (file?.waiting || 0);
  const perks = (read('xg26.perks') || []).filter(it => it && it.status !== 'used').length;
  const parts = [];
  parts.push(waiting ? `🎟 ${waiting} ticket${waiting === 1 ? '' : 's'} waiting to be scratched.` : '🎟 No tickets waiting. Finish a chapter game to earn one.');
  if (file) parts.push(`Collection book: ${file.stamps} of ${file.designs} stamps. Tickets scratched: ${file.scratched}.`);
  parts.push(`Perks and pardons ready: ${perks}.`);
  box.textContent = parts.join(' ');
  for (const a of file?.achievements || []) {
    const got = !!a.unlockedAt;
    const li = document.createElement('li');
    li.className = got ? 'ach-got' : 'ach-locked';
    const art = document.createElement('span');
    art.className = 'ach-art';
    art.innerHTML = ticketBadge(a.kind, got, 56, a.name);
    const text = document.createElement('span');
    text.className = 'ach-text';
    const title = document.createElement('strong');
    title.textContent = a.name;
    const state = document.createElement('span');
    state.className = 'ach-state';
    state.textContent = got ? '✓ Unlocked' : `🔒 ${Math.min(a.have, a.need)} of ${a.need}`;
    const how = document.createElement('span');
    how.className = 'ach-how';
    how.textContent = a.desc;
    text.append(title, state, how);
    if (!got && a.need > 1) {
      const bar = document.createElement('progress');
      bar.className = 'ach-progress';
      bar.max = a.need; bar.value = Math.min(a.have, a.need);
      bar.setAttribute('aria-label', `${a.name}: ${Math.min(a.have, a.need)} of ${a.need}`);
      text.append(bar);
    }
    li.append(art, text);
    list.append(li);
  }
  $('#ticket-achievements-empty').hidden = !!(file?.achievements || []).length;
}

// rows carry their rank from the server (the full list is paged); the top 5 count from 1.
function fillBoard(list, rows = [], key, me, limit = 5) {
  list.replaceChildren();
  rows.slice(0, limit).forEach((row, i) => {
    const rank = Number.isFinite(row.rank) ? row.rank : i + 1;
    const li = document.createElement('li');
    li.className = 'rank-' + rank + (me && row.id === me ? ' me' : '');
    const place = document.createElement('span');
    place.className = 'place';
    place.textContent = '#' + rank;
    li.append(place);
    if (rank <= 3) {
      const badge = document.createElement('span');
      badge.className = 'prestige';
      badge.innerHTML = prestigeBadge(key, rank);
      li.append(badge);
    }
    const who = document.createElement('span');
    who.className = 'who';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = row.name + (me && row.id === me ? ' (you)' : '');
    who.append(name);
    if (rank <= 3) {
      const title = document.createElement('span');
      title.className = 'honour';
      title.textContent = PRESTIGE[key][rank - 1];
      who.append(title);
    }
    const pts = document.createElement('span');
    pts.className = 'pts';
    // Score = nice − naughty. The Naughty List shows how far below the line.
    const score = Number.isFinite(row.score) ? row.score : row[key];
    pts.textContent = key === 'nice' ? `★ ${score}` : `◆ ${Math.abs(score)}`;
    pts.title = `★ ${row.nice} nice, ◆ ${row.naughty} naughty` + (row.runs ? `, ${row.runs} runs` : '');
    li.append(who, pts);
    list.append(li);
  });
  if (!rows.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Nobody yet. Be the first.';
    list.append(li);
  }
}

// ---------- game popularity (Games tab) ----------
// Anonymous counts from the Worker: finished runs per game, most to least
// played, plus the kiosk's tickets and the nightmare's runs. Plain, no ragebait.
const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
async function renderGames() {
  const board = $('#games-board'), status = $('#games-status');
  status.hidden = false;
  status.textContent = 'Counting plays at the North Pole…';
  try {
    await net.flushOutbox().catch(() => 0);
    const data = await net.stats();
    status.hidden = true;
    board.replaceChildren();
    const top = Math.max(1, ...data.games.map(g => g.runs));
    const played = data.games.filter(g => g.runs > 0);
    data.games.forEach((g, i) => {
      const li = document.createElement('li');
      const most = played.length > 1 && i === 0, least = played.length > 1 && g.runs > 0 && g === played.at(-1);
      li.className = most ? 'most' : least ? 'least' : '';
      const head = document.createElement('div');
      head.className = 'game-head';
      const name = document.createElement('span');
      name.className = 'game-name';
      name.textContent = `${i + 1}. ${g.title}`;
      head.append(name);
      if (most || least) {
        const t = document.createElement('span');
        t.className = 'pop-tag';
        t.textContent = most ? '▲ Most played' : '▼ Least played';
        head.append(t);
      }
      const bar = document.createElement('div');
      bar.className = 'pop-bar';
      bar.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('span');
      fill.style.width = (g.runs ? Math.max(2, Math.round(g.runs / top * 100)) : 0) + '%';
      bar.append(fill);
      const meta = document.createElement('div');
      meta.className = 'game-meta small';
      meta.textContent = g.runs ? `${plural(g.runs, 'run')} · ${plural(g.players, 'player')}` : 'Not played yet';
      li.append(head, bar, meta);
      board.append(li);
    });
    const k = data.kiosk, n = data.nightmare;
    $('#kiosk-count').textContent = k ? plural(k.tickets, 'ticket') + ' scratched' : '–';
    $('#kiosk-note').textContent = k ? (k.tickets ? `By ${plural(k.players, 'player')}, all together.` : 'Nobody has scratched a ticket yet.') : '';
    $('#nightmare-count').textContent = n ? plural(n.runs, 'run') : '–';
    $('#nightmare-note').textContent = n ? (n.runs ? `By ${plural(n.players, 'player')}. ${plural(n.survived, 'run')} made it to dawn.` : 'Nobody has been sent there yet.') : '';
  } catch (_) {
    status.textContent = settings().online === false
      ? 'Online lists are turned off in Settings, so game counts are not shown.'
      : 'The game counts are offline right now. Try again in a moment.';
    board.replaceChildren();
  }
}

// ---------- the complete lists ----------
// Every player on one list, 50 to a page, same rows and badges as the top 5.
const full = { list: 'nice', page: 1, pages: 1, mine: null };
async function openFullList(list, page = 1) {
  full.list = list === 'naughty' ? 'naughty' : 'nice';
  const dialog = $('#full-dialog'), board = $('#full-board'), count = $('#full-count');
  const title = $('#full-title');
  title.className = 'badge list-title verdict-' + full.list;
  title.textContent = full.list === 'nice' ? 'The full Nice List' : 'The full Naughty List';
  board.dataset.list = full.list;
  if (!dialog.open) dialog.showModal();
  count.textContent = 'Fetching the list from the North Pole…';
  for (const b of ['#full-prev', '#full-next', '#full-me']) $(b).disabled = true;
  try {
    await net.flushOutbox().catch(() => 0);
    const data = await net.fullList(full.list, page);
    Object.assign(full, { page: data.page, pages: data.pages, mine: data.mine });
    fillBoard(board, data.rows, full.list, data.me, data.per);
    const first = (data.page - 1) * data.per + 1, last = first + data.rows.length - 1;
    count.textContent = data.total
      ? `${data.total} ${data.total === 1 ? 'player' : 'players'} on this list. Showing #${first} to #${last}.`
      : 'Nobody on this list yet.';
    $('#full-page').textContent = `Page ${data.page} of ${data.pages}`;
    $('#full-prev').disabled = data.page <= 1;
    $('#full-next').disabled = data.page >= data.pages;
    const meBtn = $('#full-me');
    meBtn.hidden = !data.mine;
    meBtn.disabled = !data.mine;
    if (data.mine) meBtn.textContent = `Find me (#${data.mine.position})`;
    // Start at the top of the page, or at your own row when it is on this page.
    dialog.scrollTop = 0;
    board.querySelector('li.me')?.scrollIntoView?.({ block: 'center' });
  } catch (e) {
    board.replaceChildren();
    $('#full-page').textContent = '';
    count.textContent = settings().online === false
      ? 'Online lists are turned off in Settings. Your scores are kept on this device.'
      : 'The lists are offline right now. Try again in a moment.';
  }
}

// ---------- how points work ----------
// Plain and honest: no ragebait here. Built from the registry, the story
// order and the penalty rules, so it stays true when the numbers change.
function openPoints() {
  const body = $('#points-body');
  body.replaceChildren();
  const add = (tag, text, cls, parent = body) => { const el = document.createElement(tag); if (text != null) el.textContent = text; if (cls) el.className = cls; parent.append(el); return el; };
  const icons = add('p', null, 'points-icons');
  icons.innerHTML = `${listIcon('nice')} <span>★ Nice points are for doing it properly.</span> ${listIcon('naughty')} <span>◆ Naughty points are for mistakes, shortcuts and getting caught.</span>`;
  add('h3', 'Every run counts');
  const rules = add('ul', null, 'points-rules');
  const P = PENALTY;
  for (const line of [
    'Every finished run adds its ★ nice and ◆ naughty to your running totals, replays included. Practice runs do not count.',
    'Your score is ★ total nice minus ◆ total naughty. The lists rank everyone by that score.',
    'Every game counts in the same ★ points. A near-perfect run on a game’s hardest difficulty is worth about ★ 1000; easier difficulties top out lower, so no game is a shortcut. Replays count in full.',
    'One run can earn at most ★ 1000 nice and ◆ 500 naughty.',
    `The ending is decided every time you finish the last chapter. A score of ${NICE_LINE} or more gets the nice ending; below ${NICE_LINE} gets the naughty one. Switching between them unlocks achievements.`
  ]) add('li', line, null, rules);
  add('h3', 'Santa After Hours');
  const nm = add('ul', null, 'points-rules');
  const reasons = [
    P.quit && 'you leave a chapter’s game before the end',
    P.failed && 'you fail the game',
    P.belowShare && `you score under ${Math.round(P.belowShare * 100)}% of the best possible for your difficulty`,
    P.naughtyEvery && `your running naughty total passes another ${P.naughtyEvery}`
  ].filter(Boolean);
  for (const line of [
    'After a chapter’s game, Santa After Hours starts if ' + reasons.join(', or ') + '. You have to play it before the story goes on. It gets harder every visit.',
    `Points at stake: this run’s nice or your best on that game, whichever is more (at least ${P.minStake}).`,
    'Survive 45 seconds to keep them all. Each time Santa catches you, he takes a quarter of the stake off your nice total and adds ◆ 150. Four catches and you wake up early.',
    'The Welcome Orientation, the End User License Agreement and the Credits never send you there.'
  ]) add('li', line, null, nm);
  add('h3', 'Game by game');
  add('p', 'All numbers below are ★ nice and ◆ naughty points, the same points your totals use.', 'small');
  const dl = add('dl', null, 'points-games');
  const order = [...new Set(['eula', ...BOOK.map(c => c.game).filter(Boolean), PENALTY.game])];
  for (const id of order) {
    const g = game(id);
    if (!g || (!g.maxNice && !g.maxNaughty)) continue;
    const dt = document.createElement('dt'); dt.textContent = g.title;
    const n = document.createElement('dd'); n.className = 'nice-line'; n.textContent = '★ ' + g.pointsNice;
    const x = document.createElement('dd'); x.className = 'naughty-line'; x.textContent = '◆ ' + g.pointsNaughty;
    dl.append(dt, n, x);
  }
  $('#points-dialog').showModal();
}

// ---------- multiplayer room ----------
let rudolph = null;
function renderRoom() {
  applyDecay();
  const live = !!state.room;
  $('#room-lobby').hidden = live;
  $('#room-live').hidden = !live;
  $('#room-offline').hidden = navigator.onLine !== false;
  state.table?.render();
}

function showQr(code) {
  const wrap = $('#qr-wrap');
  wrap.hidden = false;
  $('#consent').hidden = false;
  $('#consent-prefs').hidden = true;
  $('#hold-rudolph').hidden = true;
  const qr = qrEncode(net.joinUrl(code), 'Q');
  const canvas = $('#qr');
  const ctx = canvas.getContext('2d');
  const quiet = 4;
  const moduleSize = Math.floor(300 / (qr.size + quiet * 2));
  canvas.width = canvas.height = moduleSize * (qr.size + quiet * 2);
  cancelAnimationFrame(rudolph?.frame);
  rudolph = { x: 0.3, y: 0.6, vx: 0.0021, vy: 0.0016, holdUntil: 0 };
  // The annoyance: Rudolph's nose bounces over the code like an old screensaver.
  // Error correction level Q survives it most of the time. Most.
  // After 15 seconds of bouncing he flies off for good, up and away to the
  // right, and the code is left clean.
  const BOUNCE_MS = 15_000;
  const frame = now => {
    drawQr(ctx, qr, 0, 0, moduleSize, { quiet });
    if (!$('#consent').hidden) { rudolph.frame = requestAnimationFrame(frame); return; }
    rudolph.since ??= now;
    if (!rudolph.leaving && now - rudolph.since > BOUNCE_MS) {
      rudolph.leaving = true;
      rudolph.vx = 0.006; rudolph.vy = -0.004;
      $('#hold-rudolph').hidden = true;
    }
    if (rudolph.leaving) {
      rudolph.vx *= 1.06; rudolph.vy *= 1.06;
      rudolph.x += rudolph.vx; rudolph.y += rudolph.vy;
      // Gone: the code stays clean and the animation stops.
      if (rudolph.x > 1.2 || rudolph.y < -0.2) return;
    } else if (now > rudolph.holdUntil) {
      rudolph.x += rudolph.vx; rudolph.y += rudolph.vy;
      if (rudolph.x < 0.08 || rudolph.x > 0.92) rudolph.vx *= -1;
      if (rudolph.y < 0.08 || rudolph.y > 0.92) rudolph.vy *= -1;
    }
    const r = canvas.width * 0.075;
    const x = rudolph.x * canvas.width, y = rudolph.y * canvas.height;
    ctx.fillStyle = '#7a4a2a';
    ctx.beginPath(); ctx.ellipse(x - r * 0.9, y - r * 1.5, r * 0.4, r * 0.8, -0.5, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x + r * 0.9, y - r * 1.5, r * 0.4, r * 0.8, 0.5, 0, 7); ctx.fill();
    const glow = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    glow.addColorStop(0, '#ff9a8a'); glow.addColorStop(1, '#c41e24');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    rudolph.frame = requestAnimationFrame(frame);
  };
  rudolph.frame = requestAnimationFrame(frame);
}

const COOKIES = ['Gingerbread (strictly necessary)', 'Shortbread (functional)', 'Sugar cookies (analytics)', 'Fruitcake (legitimate interest)',
  'Snickerdoodles (marketing)', 'Reindeer biscuits (third party)', 'Lebkuchen (performance)', 'Coal (naughty list)'];
function managePrefs() {
  const prefs = $('#consent-prefs');
  prefs.hidden = false;
  prefs.replaceChildren();
  COOKIES.forEach((name, i) => {
    const row = document.createElement('label');
    row.className = 'pref';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = true;
    if (i === 0 || i === 7) { box.disabled = true; }
    box.addEventListener('change', () => {
      // Unticking re-ticks a different one. Classic.
      audio.cue('static');
      const others = [...prefs.querySelectorAll('input:not(:disabled)')].filter(b => b !== box && !b.checked);
      if (others.length) others[Math.floor(Math.random() * others.length)].checked = true;
    });
    row.append(document.createTextNode(name + (box.disabled ? ' (required)' : '')), box);
    prefs.append(row);
  });
  const save = document.createElement('button');
  save.type = 'button';
  save.className = 'button';
  save.textContent = 'Save my preferences';
  save.onclick = acceptConsent;
  prefs.append(save);
}
function acceptConsent() {
  $('#consent').hidden = true;
  $('#hold-rudolph').hidden = false;
  audio.cue('jingle');
}

function setRoomStatus(text) { $('#room-status').textContent = text; }

// Take a seat at a table. The table screen itself is table.js; the QR (with
// its Rudolph) shows on the host's phone, and while seats are free.
function enterRoom(code) {
  state.room?.close();
  cancelAnimationFrame(rudolph?.frame);
  const room = new net.Room(code);
  state.room = room;
  $('#room-code').textContent = room.code;
  $('#qr-wrap').hidden = true;
  let qrShown = false;
  room.on('status', s => setRoomStatus({ connecting: 'Connecting…', open: 'Connected.', reconnecting: 'Reconnecting…',
    offline: 'Lost the connection. Try again in a moment.', closed: 'The table has closed.' }[s] || s));
  room.on('error', e => toast(String(e)));
  const qr = st => {
    const me = st?.seats.find(x => x.seat === room.seat);
    const want = !!me?.host && st.seats.length < 4;
    if (want && !qrShown) { showQr(room.code); qrShown = true; }
    if (!want && qrShown) { $('#qr-wrap').hidden = true; cancelAnimationFrame(rudolph?.frame); qrShown = false; }
  };
  room.on('welcome', ({ state: st }) => {
    qr(st);
    // Sent back from the game's results card to go to Santa After Hours.
    if (params.get('santa') === 'go' && st.phase === 'santa' && st.santa?.seats.includes(room.seat) && !st.santa.done.includes(room.seat)) goToSanta(st);
  });
  room.on('state', qr);
  state.table = mountTable(room, $('#table'), { toast, audio });
  renderRoom();
}

// ---------- settings ----------
function renderSettings() {
  applyDecay();
  const s = settings();
  $('#set-muted').checked = !!s.muted;
  $('#set-tilt').checked = s.tilt !== false;
  $('#set-motion').checked = !!s.reduceMotion;
  $('#set-unc').checked = !!s.unc;
  $('#set-narrate').checked = !!s.narrate;
  $('#set-narrate').disabled = !narrate.supported();
  $('#narrate-options').hidden = $('#narrate-note').hidden = !s.narrate;
  $('#set-narrate-pitch').value = s.narratePitch || 'low';
  fillVoices();
  $('#set-music').value = String(Math.round((s.musicVolume ?? 0.3) * 100));
  $('#set-online').checked = s.online !== false;
  renderFullscreen();
}

// Full screen: an on/off switch where the browser has real full screen
// (Android, iPad, desktop). Safari on iPhone has none for web pages, so there
// the switch is left out and a plain note offers the Add to Home Screen steps.
// The switch follows full screen however it ends (Esc, the back gesture).
let fsOff = null;
function renderFullscreen() {
  const FS = window.XG26FS, box = $('#fs-actions'), steps = $('#fs-steps');
  if (!FS || !box) return;
  box.replaceChildren();
  fsOff?.(); fsOff = null;
  const mode = FS.mode();
  const note = text => { const p = document.createElement('p'); p.className = 'small'; p.textContent = text; box.append(p); return p; };
  if (mode === 'standalone') { note('Full screen: on. You opened XG26 from your Home Screen.'); steps.hidden = true; return; }
  if (mode === 'api') {
    const label = document.createElement('label'); label.className = 'row';
    const sw = document.createElement('input');
    sw.type = 'checkbox'; sw.id = 'set-fullscreen'; sw.setAttribute('role', 'switch'); sw.dataset.action = 'fullscreen';
    sw.checked = FS.isOn();
    label.append(sw, ' Full screen');
    box.append(label);
    const status = note(''); status.setAttribute('role', 'status'); status.hidden = true;
    const sync = () => { sw.checked = FS.isOn(); };
    sw.onchange = () => {
      const want = sw.checked;
      status.hidden = true;
      (want ? FS.enter() : FS.leave()).then(ok => {
        sync();
        if (want && !ok) { status.textContent = 'Your browser did not allow full screen just now. Try the switch again.'; status.hidden = false; }
      });
    };
    fsOff = FS.on(sync);
  } else {
    note('Full screen is not available in Safari on iPhone. Add XG26 to your Home Screen to play without browser bars.');
  }
  if (mode === 'homescreen' || FS.ios || FS.android) {
    const row = document.createElement('div'); row.className = 'actions';
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'button secondary'; b.dataset.action = 'homescreen';
    b.textContent = mode === 'homescreen' ? 'How to add to Home Screen' : 'Add to Home Screen (stays full screen)';
    b.setAttribute('aria-expanded', 'false'); b.setAttribute('aria-controls', 'fs-steps');
    b.onclick = () => {
      $('#fs-why').textContent = mode === 'homescreen'
        ? 'Safari on iPhone cannot make a web page full screen. Added to your Home Screen, XG26 opens like an app, with no browser bars.'
        : 'Full screen ends each time the page changes. Added to your Home Screen, XG26 stays full screen.';
      $('#fs-list').replaceChildren(...FS.steps().map(t => { const li = document.createElement('li'); li.textContent = t; return li; }));
      steps.hidden = !steps.hidden;
      b.setAttribute('aria-expanded', String(!steps.hidden));
    };
    row.append(b); box.append(row);
  }
}

// ---------- device setup ("Pre-Orientation Orientation") ----------
// Shown once, before the book, on touch devices; always reachable from Settings.
const SETUP_KEY = 'xg26.setup';
function needsSetup() {
  const O = window.XG26Orient;
  try { return !!O?.wanted() && localStorage.getItem(SETUP_KEY) !== '1'; } catch { return false; }
}
function renderSetup() {
  const FS = window.XG26FS, O = window.XG26Orient;
  const fill = (ol, lines) => ol.replaceChildren(...lines.map(t => { const li = document.createElement('li'); li.textContent = t; return li; }));
  const status = $('#setup-fs-status'), steps = $('#setup-fs-steps');
  if (!FS) { status.textContent = 'Use your browser\'s full screen or install option.'; steps.replaceChildren(); }
  else if (FS.mode() === 'standalone') { status.textContent = 'Done. You opened XG26 from your Home Screen, so it is already full screen.'; steps.replaceChildren(); }
  else if (FS.ios || FS.android) {
    status.textContent = FS.ios
      ? 'Safari on iPhone cannot make a web page full screen. Added to your Home Screen, XG26 opens like an app with no browser bars.'
      : 'Full screen ends each time the page changes. Added to your Home Screen, XG26 stays full screen.';
    fill(steps, FS.steps());
  } else { status.textContent = 'On a computer you can use the Full screen switch in Settings.'; steps.replaceChildren(); }
  fill($('#setup-rotate-steps'), O ? O.autoRotate() : []);
  const test = $('#setup-rotate-test');
  test.replaceChildren();
  const b = O?.badge('landscape');
  if (b) test.append(b);
  $('#setup-rotate-note').textContent = b ? 'Test it: tip your phone sideways. The badge above changes to Landscape ✓ when rotation works. Then turn it back.' : '';
  glow($('#setup-done'), 'next');
}

// ---------- navigation ----------
const renderers = { story: renderStory, setup: renderSetup, contents: renderContents, leaderboard: renderLeaderboard, room: renderRoom, settings: renderSettings };
function show(view) {
  state.view = view;
  for (const v of Object.keys(renderers)) $('#view-' + v).hidden = v !== view;
  document.querySelectorAll('.tab').forEach(t => t.toggleAttribute('aria-current', t.dataset.view === view));
  document.querySelectorAll('.tab[aria-current]').forEach(t => t.setAttribute('aria-current', 'page'));
  renderHeader();
  renderers[view]();
}

function toast(text) {
  $('#toast-text').textContent = text;
  $('#toast-dialog').showModal();
}

function wire() {
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => { audio.unlock(); audio.cue('click'); show(t.dataset.view); }));
  $('#toast-ok').onclick = () => $('#toast-dialog').close();
  $('#next').onclick = () => {
    audio.unlock(); audio.cue('page');
    const chapter = BOOK[state.chapter];
    if (state.page < chapter.pages.length) state.page++;
    else if (isExtra(state.chapter)) { lastResultInfo = null; show('contents'); return; }
    else if (state.chapter < STORY.length - 1) { state.chapter++; state.page = 0; lastResultInfo = null; }
    renderStory();
  };
  $('#prev').onclick = () => {
    audio.unlock(); audio.cue('page');
    if (state.page > 0) state.page--;
    else if (state.chapter > 0 && !isExtra(state.chapter)) { state.chapter--; state.page = STORY[state.chapter].pages.length; }
    renderStory();
  };
  $('#play').onclick = () => launch($('#play').dataset.game);
  $('#host').onclick = async () => {
    audio.unlock();
    setRoomStatus('');
    try {
      const { code } = await net.createRoom();
      enterRoom(code);
    } catch (e) {
      toast(e.status === 429 ? 'Too many rooms from this phone. Try again in a few minutes.'
        : e.status === 503 ? 'Rooms are closed right now.' : 'Could not reach the North Pole. Multiplayer needs a connection.');
    }
  };
  $('#join-form').addEventListener('submit', e => {
    e.preventDefault();
    audio.unlock();
    const code = net.normalizeCode($('#join-code').value);
    if (code.length !== 4) { toast('Room codes are four letters.'); return; }
    enterRoom(code);
  });
  $('#join-code').addEventListener('input', e => { e.target.value = net.normalizeCode(e.target.value); });
  $('#consent-accept').onclick = acceptConsent;
  $('#consent-manage').onclick = managePrefs;
  $('#hold-rudolph').onclick = () => { if (rudolph) rudolph.holdUntil = performance.now() + 3000; };
  $('#bell').onclick = () => { audio.unlock(); audio.cue('jingle'); state.room?.send({ kind: 'bell' }); };
  $('#leave').onclick = () => { state.room?.close(); state.room = null; state.table = null; cancelAnimationFrame(rudolph?.frame); $('#table').replaceChildren(); renderRoom(); };
  $('#set-muted').onchange = e => { saveSettings({ muted: e.target.checked }); audio.setMuted(e.target.checked); };
  $('#set-tilt').onchange = e => saveSettings({ tilt: e.target.checked });
  $('#set-motion').onchange = e => { saveSettings({ reduceMotion: e.target.checked }); applyMotion(); };
  $('#set-unc').onchange = e => saveSettings({ unc: e.target.checked });
  $('#set-narrate').onchange = e => { saveSettings({ narrate: e.target.checked }); if (!e.target.checked) narrate.stop(); renderSettings(); };
  $('#set-narrate-pitch').onchange = e => saveSettings({ narratePitch: e.target.value });
  $('#set-narrate-voice').onchange = e => saveSettings({ narrateVoice: e.target.value });
  $('#narrate-test').onclick = () => {
    const s = settings();
    narrate.speak('Snow was falling, to begin with. There is no doubt whatever about that.', { pitch: s.narratePitch, voiceURI: s.narrateVoice });
  };
  narrate.onVoices(fillVoices);
  $('#read-aloud').onclick = readAloud;
  narrate.onState(setReadLabel);
  document.addEventListener('visibilitychange', () => { if (document.hidden) narrate.stop(); });
  $('#open-slang').onclick = openSlang;
  $('#open-setup').onclick = () => { audio.unlock(); show('setup'); };
  $('#setup-done').onclick = () => {
    audio.unlock(); audio.cue('page');
    try { localStorage.setItem(SETUP_KEY, '1'); } catch { /* the page just shows once more */ }
    show('story');
  };
  document.querySelectorAll('[data-action="how-points"]').forEach(b => { b.onclick = openPoints; });
  $('#points-ok').onclick = () => $('#points-dialog').close();
  document.querySelectorAll('[data-action="full-list"]').forEach(b => { b.onclick = () => { audio.cue('click'); openFullList(b.dataset.list); }; });
  $('#full-prev').onclick = () => openFullList(full.list, full.page - 1);
  $('#full-next').onclick = () => openFullList(full.list, full.page + 1);
  $('#full-me').onclick = () => full.mine && openFullList(full.list, full.mine.page);
  $('#full-ok').onclick = () => $('#full-dialog').close();
  document.querySelectorAll('.subtab').forEach(t => {
    t.addEventListener('click', () => { audio.cue('click'); showListsTab(t.dataset.sub); });
    t.addEventListener('keydown', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      const i = LISTS_TABS.indexOf(listsTab), n = LISTS_TABS.length;
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : (i + (e.key === 'ArrowRight' ? 1 : n - 1)) % n;
      showListsTab(LISTS_TABS[next], true);
    });
  });
  $('#slang-ok').onclick = () => $('#slang-dialog').close();
  $('#set-music').onchange = e => { saveSettings({ musicVolume: Number(e.target.value) / 100 }); audio.setMusicVolume(Number(e.target.value) / 100); };
  $('#set-online').onchange = e => saveSettings({ online: e.target.checked });
  // Redo the EULA: a new certificate (and so a new name). Progress and points
  // stay; the run scores like any replay and comes back to this chapter.
  // Two presses instead of confirm(): some viewers (the preview) block dialogs.
  const twoPress = (button, ask, act) => {
    const label = button.textContent;
    let armed = 0;
    button.onclick = () => {
      if (Date.now() - armed < 6000) { armed = 0; button.textContent = label; act(); return; }
      armed = Date.now(); button.textContent = ask;
      setTimeout(() => { if (armed && Date.now() - armed >= 6000) { armed = 0; button.textContent = label; } }, 6100);
    };
  };
  twoPress($('#redo-eula'), 'Press again: new certificate and new name', () => launch('eula'));
  // Save codes: carry progress between browsers, devices and sites.
  const saveStatus = text => { $('#save-status').textContent = text; };
  $('#save-copy').onclick = async () => {
    const code = exportSave();
    $('#save-code').value = code;
    try { await navigator.clipboard.writeText(code); saveStatus('✓ Copied. Paste it into Settings on the other device or site.'); }
    catch (_) { $('#save-code').select(); saveStatus('Your save code is in the box. Copy it from there.'); }
  };
  let loadArmed = false;
  $('#save-load').onclick = () => {
    const code = $('#save-code').value;
    if (!code.trim()) { saveStatus('Paste a save code into the box first.'); return; }
    // Two presses instead of confirm(), which some viewers block.
    if (!loadArmed) { loadArmed = true; $('#save-load').textContent = 'Press again to replace this book'; saveStatus('Loading replaces the name, chapters and points in this browser.'); return; }
    loadArmed = false; $('#save-load').textContent = 'Load this save code';
    if (!importSave(code)) { saveStatus('✗ That is not a save code this book can read.'); return; }
    saveStatus('✓ Loaded. Opening your book…');
    setTimeout(() => location.replace(location.pathname), 400);
  };
  twoPress($('#reset-progress'), 'Press again: clear chapters and bests here', () => {
    remove(KEYS.progress);
    state.chapter = 0; state.page = 0;
    show('story');
  });
  window.addEventListener('online', () => net.flushOutbox().catch(() => {}).then(() => net.syncBook().catch(() => {})));
  $('#link-show').onclick = showLinkCode;
  document.querySelectorAll('[data-action="have-book"]').forEach(b => { b.onclick = () => openHaveBook(); });
  $('#have-form').addEventListener('submit', e => { e.preventDefault(); checkHaveCode(); });
  $('#have-code').addEventListener('input', e => { e.target.value = net.normalizeLinkCode(e.target.value); });
  $('#have-cancel').onclick = () => $('#have-dialog').close();
  $('#have-keep').onclick = () => $('#have-dialog').close();
  $('#have-take').onclick = takeHaveBook;
}

function applyMotion() {
  if (settings().reduceMotion) document.documentElement.dataset.reduceMotion = 'on';
  else delete document.documentElement.dataset.reduceMotion;
}

function init() {
  $('#no-storage').hidden = storageWorks();
  applyMotion();
  // Coming back with the browser's Back button can restore a frozen page: reload to pick up the result.
  window.addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  wire();
  $('#table-guide')?.addEventListener('toggle', e => {
    const body = $('#table-guide-body');
    if (e.target.open && !body.childElementCount) renderTableGuide(body);
  });
  let storyFinished = false;
  const absorbed = absorbResult();
  if (absorbed?.chapter) {
    lastResultInfo = absorbed;
    absorbed.verdict = absorbed.ending || null;
    absorbed.ending = absorbed.result && !absorbed.quit && !absorbed.practice ? endingFor(absorbed.result, absorbed.chapter) : null;
  }
  const fromQuery = chapterIndex(params.get('chapter'), BOOK);
  if (!absorbed?.chapter && fromQuery >= 0) state.chapter = fromQuery;
  if (!absorbed?.chapter && fromQuery < 0) {
    // Open at the first chapter that is not finished yet.
    const p = progress();
    const firstOpen = STORY.findIndex(c => !p.completed[c.id]);
    state.chapter = firstOpen < 0 ? STORY.length - 1 : firstOpen;
    storyFinished = firstOpen < 0;
  }
  const join = net.normalizeCode(params.get('join'));
  const table = net.normalizeCode(params.get('table'));
  const linkCode = net.normalizeLinkCode(params.get('link'));
  if (linkCode) {
    // Opened from a "Continue on another device" QR code.
    history.replaceState(null, '', location.pathname);
    show('story');
    openHaveBook(linkCode);
  } else if (join.length === 4 || table.length === 4) {
    $('#join-code').value = join || table;
    show('room');
    enterRoom(join || table);
  } else if (params.get('view') === 'leaderboard') {
    // Deep link from the Scratch-Off Kiosk: ?view=leaderboard&sub=file
    listsTab = LISTS_TABS.includes(params.get('sub')) ? params.get('sub') : 'board';
    show('leaderboard');
  } else if (storyFinished) {
    // Everything is read and played: open on the Contents page, not the last chapter.
    show('contents');
  } else if (needsSetup()) {
    show('setup');
  } else {
    show('story');
  }
  if (!profile()) $('#footer').textContent = 'You have not signed the End User License Agreement yet. The Department has noticed.';
  checkPlace();
  // While the book is open, look again every two minutes and when it comes back into view.
  setInterval(checkPlace, 120_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkPlace(); });
  $('#rank-news button').onclick = () => { $('#rank-news').hidden = true; };
  // An admin reset this player's scores: the book has already cleared its
  // totals (store.applyReset). Say so plainly and redraw what is on screen.
  // An admin deleted this player: the book has wiped itself (store.startOver).
  // Open it again from the start, as a new player.
  window.addEventListener('xg26:deleted', () => { setTimeout(() => location.replace(location.pathname), 0); });
  // Another device moved the book on (a run, a chapter, a ticket): redraw.
  window.addEventListener('xg26:book', () => {
    renderHeader();
    if (state.view && state.view !== 'settings' && state.view !== 'room') show(state.view);
  });
  // The lists' totals came back different from the book's (net.adoptServerTotals):
  // redraw the header. When points went away, say so plainly, once, unless the
  // reset note above already explains it.
  let resetNoteAt = 0;
  window.addEventListener('xg26:totals', e => {
    renderHeader();
    const { before, after } = e.detail || {};
    if (!before || !after || Date.now() - resetNoteAt < 5000) return;
    if (after.nice >= before.nice && after.naughty >= before.naughty) return;
    const note = `Your totals now match the North Pole's lists: ★ ${after.nice} nice · ◆ ${after.naughty} naughty. Points the lists never counted were taken off this device.`;
    // After any rank news from the same reply, so both stay readable.
    setTimeout(() => {
      const box = $('#rank-news'), span = box.querySelector('span');
      span.textContent = box.hidden || span.textContent.includes('match the North Pole') ? note : span.textContent + ' ' + note;
      box.hidden = false;
    }, 0);
  });
  window.addEventListener('xg26:reset', () => {
    resetNoteAt = Date.now();
    const box = $('#rank-news');
    box.querySelector('span').textContent = 'Your scores were reset by the North Pole admin. Points, bests and achievements start again from zero. Your chapters stay open.';
    box.hidden = false;
    renderHeader();
    if (state.view) setTimeout(() => show(state.view), 0);
  });
  requestAnimationFrame(loop);
  // The family's real names arrive from the Worker; until then, stand-ins.
  loadCast(net.fetchCast).then(changed => { if (changed && state.view) show(state.view); });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url), { scope: new URL('../../', import.meta.url).pathname }).catch(() => {});
  }
}

init();
