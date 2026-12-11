// The storybook shell. Reads the storyline (story.js), applies the decay
// dial for the chapter on screen, launches games by page navigation and
// collects their results when the player comes back.

import { STORY, GAME_ENDINGS, PENALTY, chapterDecay, chapterIndex, isUnlocked, nightmareFor, nightmareLine, endingLine } from './story.js';
import { GAMES, game } from './games.js';
import { profileFor, applyToDocument } from './decay.js';
import { KEYS, read, write, remove, profile, displayName, chapterName, storageWorks, exportSave, importSave, progress, saveProgress, settings, saveSettings } from './store.js';
import { XAudio } from './audio.js';
import { Pen, Snow, PRESENT_STYLES, patternQuad } from '../art/kit.js';
import { SantaPuppet } from '../art/santa.js';
import { qrEncode, drawQr } from './qr.js';
import * as net from './net.js';
import { standing, recordEnding, ACHIEVEMENTS, achievement } from './endings.js';
import '../slang.js';   // sets window.XG26_SLANG

const $ = s => document.querySelector(s);
const params = new URLSearchParams(location.search);
const unlockAll = params.has('unlockall');

const state = {
  view: 'story',
  chapter: 0,
  page: 0,
  room: null,
  isHost: false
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
  }
  const p = progress();
  const index = chapterIndex(result.chapterId ?? launch.chapterId);
  if (index < 0) return null;
  const chapter = STORY[index];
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
    const before = p.naughtyTally;
    p.naughtyTally += result.naughty || 0;
    const due = nightmareFor(chapter, result, game(chapter.game), p, before);
    if (due) {
      if (due.reason !== 'pairing') p.penalized[result.gameId] = true;
      // The toll stake is the points this run just earned.
      p.pending = { chapterId: chapter.id, ...due, stake: result.nice || 0, stakeFrom: game(chapter.game)?.title || chapter.game };
    }
  }
  saveProgress(p);
  state.chapter = index;
  state.page = chapter.pages.length; // land on the segue/result page
  return result.quit ? { chapter, quit: true, ending } : { result, chapter, ending };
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
  const look = profileFor(chapterDecay(state.chapter));
  applyToDocument(look);
  // Wear and tear between the polished and cardboard tiers (src/wear.js).
  document.querySelectorAll('.view.panel').forEach(el => window.XG26Wear?.apply(el, look.decay, 'book:' + el.id));
  return look;
}

// ---------- story view ----------
let lastResultInfo = null;

// Story text can say {name}: the player's (mangled) name from the EULA, as text.
// [[slang|plain]] shows the slang, or the plain words in Unc mode.
function nameHere() {
  return chapterName(state.chapter, chapterDecay(state.chapter));
}
function fillName(text) {
  const unc = !!settings().unc;
  return String(text || '').replaceAll('{name}', nameHere())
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
  const chapter = STORY[state.chapter];
  const look = applyDecay();
  const p = progress();
  const unlocked = unlockAll || isUnlocked(state.chapter, p.completed);
  const totalPages = chapter.pages.length + 1; // last page: segue + play
  state.page = Math.max(0, Math.min(totalPages - 1, state.page));
  const onLast = state.page === totalPages - 1;
  $('#chapter-kicker').textContent = `Chapter ${state.chapter + 1} of ${STORY.length}`;
  $('#chapter-title').textContent = chapter.title;
  const text = $('#chapter-text');
  text.replaceChildren();
  if (!unlocked) {
    const para = document.createElement('p');
    para.textContent = 'This chapter is still being bound. Finish the chapter before it first.';
    text.append(para);
  } else if (!onLast) {
    const para = document.createElement('p');
    para.textContent = fillName(pageText(chapter.pages[state.page]));
    text.append(para);
  }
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
  play.textContent = nm ? `Dream: ${nm.title}` : g ? (p.completed[chapter.id] ? `Play again: ${g.title}` : `Play: ${g.title}`) : '';
  play.dataset.game = nm ? nm.id : g ? g.id : '';
  $('#prev').disabled = state.chapter === 0 && state.page === 0;
  const canAdvance = !onLast || (!nightmareOffer && state.chapter < STORY.length - 1 && (unlockAll || !chapter.game || p.completed[chapter.id]));
  $('#next').hidden = !canAdvance;
  $('#next').textContent = onLast ? 'Next chapter ▶' : 'Turn the page ▶';
  if (onLast && !chapter.game && state.chapter < STORY.length - 1 && !p.completed[chapter.id]) {
    p.completed[chapter.id] = true; // story-only chapters complete when read
    saveProgress(p);
  }
  $('#page-number').textContent = `— ${state.page + 1} of ${totalPages} —`;
  drawIllustration(look, nightmareOffer ? 'chase' : g?.nightmare ? 'alert' : 'patrol');
}

function launch(gameId, { room = null } = {}) {
  const g = game(gameId);
  if (!g) return;
  const chapter = STORY[state.chapter];
  write(KEYS.launch, {
    id: Math.random().toString(36).slice(2) + Date.now().toString(36),
    gameId: g.id,
    chapterId: chapter.id,
    decay: chapterDecay(state.chapter),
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
const snow = new Snow(60);
let illoLook = null, illoMood = 'patrol';
function drawIllustration(look, mood) { illoLook = look; illoMood = mood; }
function illustrationFrame(t) {
  const c = $('#illustration');
  if (!c.offsetParent || !illoLook) return;
  const r = c.getBoundingClientRect();
  const ratio = Math.min(2, devicePixelRatio || 1);
  if (c.width !== Math.round(r.width * ratio)) { c.width = Math.round(r.width * ratio); c.height = Math.round(r.height * ratio); }
  const ctx = c.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const w = r.width, h = r.height;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, illoLook.shading ? '#0b1a2e' : '#10203a');
  g.addColorStop(1, '#173c31');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const pen = new Pen(ctx, illoLook);
  pen.tick(t);
  // presents along the bottom, told apart by pattern as well as color
  PRESENT_STYLES.forEach((s, i) => {
    const x = w * 0.08 + i * 58, y = h - 46, bw = 46, bh = 40 - (i % 2) * 8;
    const q = [[x, y + 40 - bh], [x + bw, y + 40 - bh], [x + bw, y + 40], [x, y + 40]];
    ctx.fillStyle = s.body;
    ctx.fillRect(x, y + 40 - bh, bw, bh);
    patternQuad(ctx, q, s.pattern, '#ffffff50', 0.6);
    ctx.fillStyle = s.ribbon;
    ctx.fillRect(x + bw / 2 - 4, y + 40 - bh, 8, bh);
  });
  // Santa peeks in from the right
  const santa = new SantaPuppet(pen);
  const peek = illoMood === 'chase' ? 0.8 : 0.55 + 0.05 * Math.sin(t * 1.3);
  santa.head(w - 70, h + 60 - peek * 120, 0.24, illoMood, { tilt: -0.25 + 0.05 * Math.sin(t), blink: t % 5 < 0.15 });
  snow.draw(ctx, w, h, t, illoLook.decay);
}
function loop(now) {
  illustrationFrame(now / 1000);
  requestAnimationFrame(loop);
}

// ---------- contents ----------
function renderContents() {
  applyDecay();
  const p = progress();
  const list = $('#contents');
  list.replaceChildren();
  STORY.forEach((chapter, i) => {
    const li = document.createElement('li');
    const left = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = `${i + 1}. ${chapter.title}`;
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
    const unlocked = unlockAll || isUnlocked(i, p.completed);
    const done = !!p.completed[chapter.id];
    status.className = 'state ' + (done ? 'done' : unlocked ? 'open' : 'locked');
    status.textContent = done ? 'Done' : unlocked ? 'Open' : 'Locked';
    const go = document.createElement('button');
    go.type = 'button';
    go.className = 'button secondary';
    go.textContent = 'Read';
    go.disabled = !unlocked;
    go.onclick = () => { state.chapter = i; state.page = 0; show('story'); };
    li.append(left, status, go);
    list.append(li);
  });
}

// ---------- leaderboard ----------
async function renderLeaderboard() {
  applyDecay();
  const p = progress();
  const table = $('#bests');
  table.innerHTML = '<tr><th>Game</th><th>★ Nice</th><th>◆ Naughty</th></tr>';
  for (const g of Object.values(GAMES)) {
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
  } catch (e) {
    status.textContent = settings().online === false
      ? 'Online lists are turned off in Settings. Your scores are kept on this device.'
      : 'The lists are offline right now. Your scores are saved on this device and will be sent later.';
    $('#nice-list').replaceChildren();
    $('#naughty-list').replaceChildren();
  }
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
  try { await net.flushOutbox().catch(() => 0); rankNews((await net.leaderboard()).place); } catch (_) {}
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
    const li = document.createElement('li');
    li.className = got ? 'ach-got' : 'ach-locked';
    const title = document.createElement('strong');
    title.textContent = got ? `${a.icon} ${a.title}` : a.hidden ? '🔒 ???' : `🔒 ${a.title}`;
    const how = document.createElement('span');
    how.textContent = got ? ' ✓ ' + fillName(a.line) : a.hidden ? ' A hidden one.' : ' ' + a.how;
    li.append(title, how);
    list.append(li);
  }
}

function fillBoard(list, rows = [], key, me) {
  list.replaceChildren();
  for (const row of rows) {
    const li = document.createElement('li');
    if (me && row.id === me) li.className = 'me';
    const name = document.createElement('span');
    name.textContent = row.name + (me && row.id === me ? ' (you)' : '');
    const pts = document.createElement('span');
    pts.className = 'pts';
    // Score = nice − naughty. The Naughty List shows how far below the line.
    const score = Number.isFinite(row.score) ? row.score : row[key];
    pts.textContent = key === 'nice' ? `★ ${score}` : `◆ ${Math.abs(score)}`;
    pts.title = `★ ${row.nice} nice, ◆ ${row.naughty} naughty` + (row.runs ? `, ${row.runs} runs` : '');
    li.append(name, pts);
    list.append(li);
  }
  if (!rows.length) {
    const li = document.createElement('li');
    li.textContent = 'Nobody yet. Be the first.';
    list.append(li);
  }
}

// ---------- multiplayer room ----------
let rudolph = null;
function renderRoom() {
  applyDecay();
  const live = !!state.room;
  $('#room-lobby').hidden = live;
  $('#room-live').hidden = !live;
  $('#room-offline').hidden = navigator.onLine !== false;
  const select = $('#room-game');
  const multi = Object.values(GAMES).filter(g => g.multiplayer !== 'none');
  select.replaceChildren(...multi.map(g => Object.assign(document.createElement('option'), { value: g.id, textContent: g.title })));
  select.hidden = !state.isHost || !multi.length;
  $('#room-start').hidden = !state.isHost || !multi.length;
  $('#room-hint').textContent = multi.length ? '' : 'No multiplayer games are in the book yet. The room works, and the bell is a fine test.';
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
  const frame = now => {
    drawQr(ctx, qr, 0, 0, moduleSize, { quiet });
    if (!$('#consent').hidden) { rudolph.frame = requestAnimationFrame(frame); return; }
    if (now > rudolph.holdUntil) {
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

function renderPlayers(players = []) {
  const ul = $('#room-players');
  ul.replaceChildren();
  for (const pl of players) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = '👤 ' + pl.name + (pl.id === state.room?.self ? ' (you)' : '');
    if (pl.host) name.className = 'host';
    li.append(name);
    ul.append(li);
  }
}

function enterRoom(code, isHost) {
  state.room?.close();
  const room = new net.Room(code);
  state.room = room;
  state.isHost = isHost;
  $('#room-code').textContent = room.code;
  room.on('status', s => setRoomStatus({ connecting: 'Connecting…', open: 'Connected.', reconnecting: 'Reconnecting…',
    offline: 'Lost the connection. Try again in a moment.', closed: 'The room has closed.' }[s] || s));
  room.on('players', renderPlayers);
  room.on('error', e => toast(String(e)));
  room.on('message', ({ from, data }) => {
    const sender = room.players.find(p => p.id === from)?.name || 'Someone';
    if (data?.kind === 'bell') {
      audio.unlock();
      audio.cue('jingle');
      navigator.vibrate?.([60, 40, 60]);
      setRoomStatus(`🔔 ${sender} rang the bell.`);
      $('#view-room').classList.remove('bell-flash');
      void $('#view-room').offsetWidth;
      $('#view-room').classList.add('bell-flash');
    }
    if (data?.kind === 'launch' && GAMES[data.gameId]) launch(data.gameId, { room: room.code });
  });
  if (isHost) showQr(room.code); else $('#qr-wrap').hidden = true;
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
  $('#set-music').value = String(Math.round((s.musicVolume ?? 0.3) * 100));
  $('#set-online').checked = s.online !== false;
  renderFullscreen();
}

// Full screen: real full screen where the browser has it; on iPhone Safari
// (no page full screen) the Add to Home Screen steps. See src/fullscreen.js.
function renderFullscreen() {
  const FS = window.XG26FS, box = $('#fs-actions'), steps = $('#fs-steps');
  if (!FS || !box) return;
  box.replaceChildren();
  const mode = FS.mode();
  if (mode === 'standalone') {
    const note = document.createElement('p'); note.className = 'small';
    note.textContent = 'Full screen: on. You opened XG26 from your Home Screen.';
    box.append(note); steps.hidden = true; return;
  }
  const button = (text, action, onclick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'button secondary'; b.dataset.action = action; b.textContent = text; b.onclick = onclick;
    box.append(b); return b;
  };
  if (mode === 'api') {
    const b = button(FS.label(), 'fullscreen', () => FS.toggle().then(() => { b.textContent = FS.label(); }));
    document.addEventListener('fullscreenchange', () => { b.textContent = FS.label(); });
  }
  if (mode === 'homescreen' || FS.ios || FS.android) {
    button(mode === 'homescreen' ? 'Full screen: Add to Home Screen' : 'Add to Home Screen (stays full screen)', 'homescreen', () => {
      $('#fs-why').textContent = mode === 'homescreen'
        ? 'Safari on iPhone cannot make a web page full screen. Added to your Home Screen, XG26 opens like an app, with no browser bars.'
        : 'Full screen ends each time the page changes. Added to your Home Screen, XG26 stays full screen.';
      $('#fs-list').replaceChildren(...FS.steps().map(t => { const li = document.createElement('li'); li.textContent = t; return li; }));
      steps.hidden = !steps.hidden;
    });
  }
}

// ---------- navigation ----------
const renderers = { story: renderStory, contents: renderContents, leaderboard: renderLeaderboard, room: renderRoom, settings: renderSettings };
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
    const chapter = STORY[state.chapter];
    if (state.page < chapter.pages.length) state.page++;
    else if (state.chapter < STORY.length - 1) { state.chapter++; state.page = 0; lastResultInfo = null; }
    renderStory();
  };
  $('#prev').onclick = () => {
    audio.unlock(); audio.cue('page');
    if (state.page > 0) state.page--;
    else if (state.chapter > 0) { state.chapter--; state.page = STORY[state.chapter].pages.length; }
    renderStory();
  };
  $('#play').onclick = () => launch($('#play').dataset.game);
  $('#host').onclick = async () => {
    audio.unlock();
    setRoomStatus('');
    try {
      const { code } = await net.createRoom();
      enterRoom(code, true);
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
    enterRoom(code, false);
  });
  $('#join-code').addEventListener('input', e => { e.target.value = net.normalizeCode(e.target.value); });
  $('#consent-accept').onclick = acceptConsent;
  $('#consent-manage').onclick = managePrefs;
  $('#hold-rudolph').onclick = () => { if (rudolph) rudolph.holdUntil = performance.now() + 3000; };
  $('#bell').onclick = () => { audio.unlock(); audio.cue('jingle'); state.room?.send({ kind: 'bell' }); };
  $('#room-start').onclick = () => {
    const id = $('#room-game').value;
    state.room?.send({ kind: 'launch', gameId: id });
    launch(id, { room: state.room.code });
  };
  $('#leave').onclick = () => { state.room?.close(); state.room = null; cancelAnimationFrame(rudolph?.frame); renderRoom(); };
  $('#set-muted').onchange = e => { saveSettings({ muted: e.target.checked }); audio.setMuted(e.target.checked); };
  $('#set-tilt').onchange = e => saveSettings({ tilt: e.target.checked });
  $('#set-motion').onchange = e => { saveSettings({ reduceMotion: e.target.checked }); applyMotion(); };
  $('#set-unc').onchange = e => saveSettings({ unc: e.target.checked });
  $('#open-slang').onclick = openSlang;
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
  window.addEventListener('online', () => net.flushOutbox().catch(() => {}));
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
  const absorbed = absorbResult();
  if (absorbed?.chapter) {
    lastResultInfo = absorbed;
    absorbed.verdict = absorbed.ending || null;
    absorbed.ending = absorbed.result && !absorbed.quit && !absorbed.practice ? endingFor(absorbed.result, absorbed.chapter) : null;
  }
  const fromQuery = chapterIndex(params.get('chapter'));
  if (!absorbed?.chapter && fromQuery >= 0) state.chapter = fromQuery;
  if (!absorbed?.chapter && fromQuery < 0) {
    // Open at the first chapter that is not finished yet.
    const p = progress();
    const firstOpen = STORY.findIndex(c => !p.completed[c.id]);
    state.chapter = firstOpen < 0 ? STORY.length - 1 : firstOpen;
  }
  const join = net.normalizeCode(params.get('join'));
  if (join.length === 4) {
    $('#join-code').value = join;
    show('room');
    enterRoom(join, false);
  } else {
    show('story');
  }
  if (!profile()) $('#footer').textContent = 'You have not signed the End User License Agreement yet. The Department has noticed.';
  checkPlace();
  // While the book is open, look again every two minutes and when it comes back into view.
  setInterval(checkPlace, 120_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkPlace(); });
  $('#rank-news button').onclick = () => { $('#rank-news').hidden = true; };
  requestAnimationFrame(loop);
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url), { scope: new URL('../../', import.meta.url).pathname }).catch(() => {});
  }
}

init();
