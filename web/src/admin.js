// Admin console: monitor use and stop abuse. Talks to /api/admin/* with a
// bearer token. Everything user-supplied is rendered as text, never HTML.

import { describeDevice } from './core/device-info.js';

const $ = s => document.querySelector(s);
const API = new URL('api/admin/', location.href.replace(/admin\.html.*$/, '')).href;
let token = sessionStorage.getItem('xg26.admin') || '';

async function call(path, body) {
  const res = await fetch(API + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  if (res.status === 401) { lock(); throw new Error('unauthorized'); }
  return res.json();
}

const when = t => t ? new Date(t).toLocaleString() : '';
function cell(tr, content) {
  const td = document.createElement('td');
  if (content instanceof Node) td.append(content); else td.textContent = content ?? '';
  tr.append(td);
  return td;
}
function table(el, headers, rows, render) {
  el.replaceChildren();
  const head = document.createElement('tr');
  for (const h of headers) { const th = document.createElement('th'); th.textContent = h; head.append(th); }
  el.append(head);
  for (const row of rows) {
    const tr = document.createElement('tr'); render(tr, row);
    [...tr.cells].forEach((td, i) => { if (headers[i]) td.dataset.label = headers[i]; }); // for the narrow card layout
    el.append(tr);
  }
  if (!rows.length) { const tr = document.createElement('tr'); cell(tr, 'Nothing here.').colSpan = headers.length; el.append(tr); }
}
function button(label, onClick, cls = 'secondary') {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'button ' + cls; b.textContent = label;
  b.onclick = async () => { b.disabled = true; try { await onClick(); } finally { b.disabled = false; } refresh(); };
  return b;
}
function tag(text, good) {
  const s = document.createElement('span');
  s.className = 'tag ' + (good ? 'good' : 'bad');
  s.textContent = text;
  return s;
}

// One badge per player, icon + word, so the state never rests on colour alone.
function stateBadge(p) {
  const s = document.createElement('span');
  const [kind, icon, text] = p.banned ? ['banned', '✕', p.hidden ? 'Banned, hidden' : 'Banned']
    : p.hidden ? ['hidden', '◌', 'Hidden'] : ['ok', '✓', 'OK'];
  s.className = 'state state-' + kind;
  const i = document.createElement('span');
  i.setAttribute('aria-hidden', 'true');
  i.textContent = icon;
  s.append(i, text);
  return s;
}
// Short "Dec 14, 1:09 PM" for tight columns; the full time is in the tooltip.
const short = t => t ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

async function refresh() {
  const data = await call('overview');
  const stats = $('#stats');
  stats.replaceChildren();
  for (const [label, value] of [['Players', data.counts.players], ['Active 24 h', data.counts.activePlayers24h], ['Runs 24 h', data.counts.runs24h],
    ['Rejected 24 h', data.counts.rejected24h], ['Open rooms', data.counts.openRooms], ['Banned', data.counts.banned]]) {
    const d = document.createElement('div');
    d.className = 'stat';
    const b = document.createElement('b'); b.textContent = value;
    d.append(b, label);
    stats.append(d);
  }
  $('#scoresOpen').checked = data.settings.scoresOpen;
  $('#roomsOpen').checked = data.settings.roomsOpen;
  const w = data.wipe || {};
  $('#wipeEnabled').checked = w.enabled !== false;
  $('#wipe-info').textContent = (w.scheduledFor ? `Scheduled: ${w.scheduledFor.split(',').map(t => when(Date.parse(t.trim()))).join(' and ')} (your clock). ` : 'No wipe scheduled. ')
    + (w.enabled === false ? 'CANCELLED: scheduled wipes will not run. ' : '')
    + (w.doneAt ? `Last wipe: ${when(w.doneAt)}.` : 'Nothing has been wiped yet.')
    + ' A wipe removes every player, score, ticket, perk, room and usage row, and every device starts over as new.';
  table($('#rooms'), ['Code', 'Players', 'Created', 'Last activity', ''], data.rooms, (tr, r) => {
    cell(tr, r.code); cell(tr, r.players); cell(tr, when(r.created)); cell(tr, when(r.seen));
    cell(tr, button('Close room', () => call(`rooms/${r.code}/close`, {}), 'danger'));
  });
  table($('#runs'), ['When', 'Player', 'Game', '★ Nice', '◆ Naughty', 'Status', ''], data.runs, (tr, r) => {
    cell(tr, when(r.received)); cell(tr, r.name || r.player.slice(0, 8)); cell(tr, r.game); cell(tr, r.nice); cell(tr, r.naughty);
    cell(tr, tag(r.status, r.status === 'ok'));
    cell(tr, r.status === 'ok' ? button('Void', () => call(`runs/${r.id}/void`, {})) : '');
  });
  const skips = (data.skips || []).map(e => { try { return { at: e.at, ...JSON.parse(e.detail) }; } catch (_) { return { at: e.at }; } });
  table($('#skips'), ['When', 'Player', 'Game', 'Phone', 'Browser'], skips, (tr, k) => {
    cell(tr, when(k.at)); cell(tr, k.name || String(k.device || '').slice(0, 8)); cell(tr, k.game || '');
    cell(tr, [k.model, k.platform].filter(Boolean).join(' · ') || 'not reported'); cell(tr, k.ua || '');
  });
  table($('#events'), ['When', 'Kind', 'Detail'], data.events, (tr, e) => { cell(tr, when(e.at)); cell(tr, e.kind); cell(tr, e.detail); });
  await players();
  await games();
}

const mins = ms => ms == null ? '–' : `${Math.floor(ms / 60000)}:${String(Math.round(ms / 1000) % 60).padStart(2, '0')}`;
const pct = x => x == null ? '–' : Math.round(x * 100) + '%';
async function games() {
  const { games } = await call('games');
  table($('#games'), ['Game', 'Runs', 'Players', 'Came back', 'Last 7 d', 'Quits', 'Bounces', 'Practice', 'Failed', 'Median time', 'Avg ★ / ◆', 'Best ★', 'Last played', 'By difficulty'], games, (tr, g) => {
    const name = document.createElement('span');
    name.textContent = g.title + (g.kiosk ? ' (kiosk)' : g.nightmare ? ' (nightmare)' : '');
    cell(tr, name);
    cell(tr, g.kiosk ? `${g.tickets} tickets` : g.runs);
    cell(tr, g.players);
    cell(tr, g.repeatPlayers ? `${g.repeatPlayers} replayed` : '–');
    cell(tr, g.kiosk ? '–' : g.runs7d);
    cell(tr, g.quits ? `${g.quits} (${pct(g.quitRate)})` : '0');
    cell(tr, g.bounces);
    cell(tr, g.practice);
    cell(tr, g.runs ? `${g.failed} (${pct(g.failed / g.runs)})` : '–');
    cell(tr, mins(g.medianMs) + (g.avgMs != null ? ` (avg ${mins(g.avgMs)})` : ''));
    cell(tr, g.avgNice == null ? '–' : `★ ${g.avgNice} / ◆ ${g.avgNaughty}`);
    cell(tr, g.maxNice ?? '–');
    cell(tr, when(g.lastPlayed));
    if (!g.difficulties.length) { cell(tr, '–'); return; }
    const d = document.createElement('details');
    const sum = document.createElement('summary');
    sum.textContent = g.difficulties.map(x => `${x.id}: ${x.runs}`).join(' · ');
    d.append(sum);
    for (const x of g.difficulties) {
      const line = document.createElement('small');
      line.textContent = `${x.id}: ${x.runs} runs, ${x.failed} failed, ★ ${x.avgNice} / ◆ ${x.avgNaughty} avg, median ${mins(x.medianMs)}`;
      d.append(line);
    }
    cell(tr, d);
  });
}

async function players() {
  const q = encodeURIComponent($('#search').value.trim());
  const { players } = await call('players?q=' + q);
  selected.clear(); updateDelete();
  table($('#players'), ['', 'Name', 'Id', '★', '◆', 'Runs', 'Devices', 'Phone / browser', 'Last seen', 'State', 'Actions'], players, (tr, p) => {
    const box = document.createElement('input');
    box.type = 'checkbox'; box.className = 'pick'; box.setAttribute('aria-label', 'Select ' + p.name);
    box.onchange = () => { if (box.checked) selected.set(p.id, p.name); else selected.delete(p.id); updateDelete(); };
    cell(tr, box);
    cell(tr, p.name); cell(tr, p.id.slice(0, 8)); cell(tr, p.nice); cell(tr, p.naughty); cell(tr, p.runs);
    cell(tr, devicesCell(p));
    cell(tr, deviceLabel(p.info));
    cell(tr, short(p.seen)).title = when(p.seen);
    cell(tr, stateBadge(p));
    const actions = document.createElement('div');
    actions.className = 'actions row-actions';
    actions.append(
      button(p.hidden ? 'Unhide' : 'Hide from lists', () => call(`players/${p.id}`, { hidden: !p.hidden })),
      button(p.banned ? 'Unban' : 'Ban', () => call(`players/${p.id}`, { banned: !p.banned }), p.banned ? 'secondary' : 'danger'),
      button('Rename', async () => {
        const name = prompt('New display name', p.name);
        if (name) await call(`players/${p.id}`, { name });
      }),
      button('Recovery code', () => recoveryCode(p)),
      button('Reset scores', async () => { if (confirm('Reset this player\'s scores? Their game also clears its points, bests and achievements the next time it goes online. Chapters, name and tickets are kept.')) await call(`players/${p.id}`, { resetScores: true }); })
    );
    cell(tr, actions);
  });
}

// Phone model, OS and browser for a device, with the honest note when the
// browser hides the model (every iPhone and iPad).
function deviceLabel(info, long) {
  const d = describeDevice(info);
  const box = document.createElement('small');
  box.textContent = [d.phone, d.os, d.browser, d.screen].filter(Boolean).join(' · ');
  if (long && info?.ua) box.title = info.ua;
  if (d.note) { const n = document.createElement('em'); n.textContent = ' (' + d.note + ')'; box.append(n); }
  return box;
}

// Devices: how many devices play this book. Open it to see them and unlink
// one that got the book by mistake (that device starts over as someone new).
function devicesCell(p) {
  const d = document.createElement('details');
  const sum = document.createElement('summary');
  sum.textContent = `${p.devices || 1} device${(p.devices || 1) === 1 ? '' : 's'}`;
  d.append(sum);
  d.addEventListener('toggle', async () => {
    if (!d.open || d.dataset.loaded) return;
    d.dataset.loaded = '1';
    const { devices = [], codes = [] } = await call(`players/${p.id}/devices`);
    for (const dev of devices) {
      const line = document.createElement('small');
      line.textContent = `${dev.short} · ${dev.first ? 'first device' : dev.via === 'recovery' ? 'recovery code' : 'link code'}${dev.linked && !dev.first ? ', linked ' + when(dev.linked) : ''}${dev.seen ? ', seen ' + when(dev.seen) : ''} `;
      if (!dev.first) line.append(button('Unlink', async () => {
        if (!confirm(`Unlink device ${dev.short} from ${p.name}? That device's book starts over as a new player. The book stays on the other devices.`)) return;
        await call(`devices/${dev.id}/unlink`, {});
      }, 'danger'));
      d.append(line);
      d.append(deviceLabel(dev.info, true));
    }
    for (const c of codes) {
      const line = document.createElement('small');
      line.textContent = `${c.kind} code made ${when(c.created)}: ${c.used_at ? '✓ used ' + when(c.used_at) : c.expires < Date.now() ? 'expired' : 'waiting, ends ' + when(c.expires)}`;
      d.append(line);
    }
  });
  return d;
}

// Old phone gone: an 8-character recovery code for the player to type into
// "I already have a book". Works once, for 24 hours. Every code is logged.
async function recoveryCode(p) {
  if (!confirm(`Make a recovery code for ${p.name}? Only do this when you know who is asking. Whoever types it in gets this book on their device.`)) return;
  const r = await call(`players/${p.id}/recovery`, {});
  const box = $('#recovery');
  box.hidden = false;
  if (!r.ok) { box.textContent = '✗ ' + (r.error || 'No code was made.'); return; }
  box.replaceChildren();
  const head = document.createElement('p');
  head.textContent = `Recovery code for ${r.name || p.name}. Pass it on in person or by text. Works once, until ${when(r.expires)}.`;
  const code = document.createElement('p');
  code.className = 'code';
  code.textContent = r.code.slice(0, 4) + ' ' + r.code.slice(4);
  box.append(head, code);
}

// Delete: removes players and everything they posted, for good. Their game
// starts over as a new player the next time it goes online.
const selected = new Map(); // id -> name
function updateDelete() {
  $('#delete-selected').disabled = !selected.size;
  $('#delete-selected').textContent = selected.size ? `✕ Delete ${selected.size} selected` : '✕ Delete selected';
}
$('#select-all').onclick = () => {
  const boxes = [...document.querySelectorAll('#players input.pick')];
  const all = boxes.length && boxes.every(b => b.checked);
  for (const b of boxes) { b.checked = !all; b.onchange(); }
};
$('#delete-selected').onclick = async () => {
  const names = [...selected.values()];
  if (!names.length) return;
  const list = names.slice(0, 10).join(', ') + (names.length > 10 ? ` and ${names.length - 10} more` : '');
  const typed = prompt(`Delete ${names.length} player${names.length === 1 ? '' : 's'} for good: ${list}?\n\nTheir runs, scores and usage are removed from the lists, ranks and stats. This cannot be undone. Their game starts over as a new player.\n\nType DELETE to confirm.`);
  if (typed?.trim().toUpperCase() !== 'DELETE') { $('#delete-status').textContent = 'Not deleted.'; return; }
  const btn = $('#delete-selected');
  btn.disabled = true;
  try {
    const r = await call('players/delete', { ids: [...selected.keys()] });
    $('#delete-status').textContent = r.ok ? `✓ Deleted ${r.removed} player${r.removed === 1 ? '' : 's'}.` : '✗ ' + (r.error || 'Delete failed.');
  } finally { await refresh(); }
};

$('#wipeEnabled').onchange = e => call('wipe/enabled', { enabled: e.target.checked }).then(refresh);
$('#wipe-backups').onclick = async () => {
  const r = await call('wipe/backups');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' }));
  a.download = 'xg26-wipe-backups.json';
  a.click();
};
$('#wipe-now').onclick = async () => {
  const typed = prompt('Wipe EVERYTHING now?\n\nEvery player, score, list place, ticket, perk, room and usage row is removed and every device starts over as new. This cannot be undone.\n\nType WIPE to confirm.');
  if (typed?.trim() !== 'WIPE') { $('#wipe-status').textContent = 'Not wiped.'; return; }
  const btn = $('#wipe-now');
  btn.disabled = true;
  try {
    const r = await call('wipe', { confirm: 'WIPE' });
    $('#wipe-status').textContent = r.ran ? `✓ Wiped ${r.players} player${r.players === 1 ? '' : 's'}.` : '✗ ' + (r.error || 'Wipe failed.');
  } finally { btn.disabled = false; await refresh(); }
};

function lock() {
  token = '';
  sessionStorage.removeItem('xg26.admin');
  $('#console').hidden = true;
  $('#login').hidden = false;
}

$('#login').addEventListener('submit', async e => {
  e.preventDefault();
  token = $('#token').value.trim();
  try {
    await refresh();
    sessionStorage.setItem('xg26.admin', token);
    $('#login').hidden = true;
    $('#console').hidden = false;
  } catch (_) {
    alert('That token was not accepted.');
  }
});
$('#refresh').onclick = refresh;
$('#logout').onclick = lock;
$('#search').addEventListener('input', () => { clearTimeout(players.t); players.t = setTimeout(players, 300); });
for (const key of ['scoresOpen', 'roomsOpen']) $('#' + key).onchange = e => call('settings', { [key]: e.target.checked });
if (token) refresh().then(() => { $('#login').hidden = true; $('#console').hidden = false; }).catch(lock);
