# XG26 API specification

The contract between the storybook (`web/`) and the Worker (`worker/index.js`).
It covers the HTTP API, the table WebSocket, and the admin routes.

> **Keeping this current.** Any change to a route, a request or reply field, a
> WebSocket message, a limit or an error must update this file in the same
> pull request. Do not delete an old behaviour from this file: move it to
> [Deprecated and removed](#deprecated-and-removed) with the date, what
> replaced it and when it can go. Add a line to the [Changelog](#changelog).

Build described: `main` at commit `73c21e6` (December 2026). Version of this
spec: 2.

Related docs: [ONLINE.md](ONLINE.md) (how the online side works and is
deployed), [ADDING_A_GAME.md](ADDING_A_GAME.md), and `notes/scoring-mechanics.md`
(scoring and rewards).

## Conventions

- **Base URL:** `https://xg26.<account>.workers.dev`. The client builds it
  relative to the page (`web/src/core/net.js`), so local `wrangler dev` works
  unchanged.
- **Format:** JSON in and out, `content-type: application/json`. Every API
  reply carries `cache-control: no-store`.
- **Errors:** `{ "error": "<message>" }` with the status below. Unknown route
  or method: `404 { error: "not found" }`. Unhandled exception:
  `500 { error: "server error" }`. Bad body: `400 { error: "bad json" }`.
- **Soft failure:** the games never depend on the API. Clients treat every
  failure as "offline" and carry on (scores queue on the device).
- **Device id:** 32 lowercase hex characters, generated on the device. It
  identifies a device, not a person. A device is mapped to a *player* (see
  `devices`); linked devices share one player. Other players' ids are never
  returned in full (cut to 8 characters).
- **Run id:** 16 lowercase hex characters, unique per run.
- **Static files:** any path not under `/api/` is served from `web/`
  (Workers Assets). `run_worker_first = ["/api/*"]`.
- **Privacy:** IPs are stored only as salted SHA-256 hashes (first 8 bytes).
  Secrets (`ADMIN_TOKEN`, `IP_SALT`, `CAST_NAMES`) are Worker secrets and never
  appear in the repo.

### Replies that carry a "state of the player"

Several replies include some of these fields. A client must handle them on
every reply:

| Field | Meaning |
| --- | --- |
| `deleted` | Timestamp (ms). An admin deleted this player. The book wipes itself and starts over as a new player. Scores sent with a deleted id are dropped. |
| `reset` | Timestamp (ms) of the last admin score reset (0 = never). The book clears its own totals once per new value, then sends it back as `seen`. |
| `totals` | `{ nice, naughty }`: the server's running totals for this player, the truth the book adopts. `null` if the server has never seen the player. |

## Public endpoints

### `GET /api/health`
`200 { ok: true }`.

### `GET /api/cast`
The family's names for the story, from the `CAST_NAMES` secret, cleaned by
`cleanCastData` (`web/src/core/cast.js`). Returns `{}` when the secret is
missing or invalid JSON; the storybook then uses stand-in names.

### `POST /api/scores`
File finished runs and usage events.

Request:

```json
{ "device": "<32 hex>", "name": "Display name", "seen": 0,
  "results": [ { "runId": "<16 hex>", "gameId": "cookie-cutter", "nice": 800, "naughty": 120,
                 "at": 1765000000000, "toll": 0, "kind": "practice|quit|bounce|ticket",
                 "difficulty": "normal", "ms": 61000, "failed": false,
                 "detail": { }, "skip": { "reason": "", "model": "", "platform": "", "ua": "" } } ],
  "env": { "ua": "", "brands": "", "platform": "", "model": "", "osVersion": "", "lang": "",
           "screen": [390, 844], "dpr": 3, "touch": 5, "mem": 0, "cores": 0,
           "mobile": true, "gpu": false, "standalone": false } }
```

- `env` is optional: what the device is, sent with the scores call and with `POST /api/book` (no
  extra route; the book sync means a device reports even before it files a run). The Worker keeps only the fields above, caps their sizes
  (`cleanDeviceInfo` in `web/src/core/device-info.js`) and stores it on the device row, at
  most once an hour. Chromium on Android reports `model` and `osVersion`; Safari and Firefox
  (every iPhone and iPad) do not, so those show only "iPhone" or "iPad", an OS version and
  the screen size.

- `seen` is the last `reset` the book has applied.
- At most **20** results per call; extras are ignored. Entries with a bad
  `runId` are skipped silently.
- Result kinds:
  - *scored run* (no `kind`, no `skip`): counts toward the lists.
  - `kind` of `practice`, `quit`, `bounce` or `ticket`: usage only, never
    points (`practice` keeps its `nice` and `naughty` for the Games stats only).
  - `skip`: a free skip for a phone that can't run the game; logged for the
    admin, not scored.
- `toll`: for a nightmare game (Santa After Hours) the points Santa took,
  capped at the game's `maxNice`, taken off the nice total. For the kiosk
  (`maxConfession`) it is naughty spent in the Confession Booth, capped at
  `maxConfession`, taken off naughty. Ignored for other games.
- A run is **rejected** (stored with a status, not counted) when the game id is
  unknown (`unknown game`), a value is outside `0..maxNice` / `0..maxNaughty`
  (`over cap`, also logged as a flag) or the player is banned (`banned`).
  Repeating a `runId` is accepted idempotently.

Reply `200`:

```json
{ "accepted": ["<runId>"], "rejected": ["<runId>"], "reset": 0, "totals": { "nice": 0, "naughty": 0 } }
```

If the player was deleted: `{ accepted: [], rejected: [ids], deleted }`.
If an admin reset is newer than `seen`: everything sent is rejected and the
reply carries `reset` and `totals`.

Errors: `400 bad device`, `429 slow down`, `503 scores paused` (kill switch).
Limits: 60/min per network, 30/min per device, and more than 25 new devices from
one network in an hour is refused and flagged.

### `GET /api/leaderboard?device=<id>`
Top 5 on each list plus this player's place.

```json
{ "nice": [Row], "naughty": [Row], "me": "<player id>", "place": Place | null,
  "reset": 0, "totals": {}, "deleted": 0 }
```

`Row` = `{ rank, id, name, nice, naughty, score, runs }` (`id` is 8 characters
unless it is yours). `Place` = `{ list: "nice"|"naughty", rank, of, score, nice, naughty }`.

### `GET /api/lists?list=nice|naughty&page=1&device=<id>`
One page of the complete list, 50 per page.

```json
{ "list": "nice", "page": 1, "pages": 1, "per": 50, "total": 0, "rows": [Row],
  "me": "<player id>", "mine": { "position": 1, "page": 1 } | null,
  "reset": 0, "totals": {}, "deleted": 0 }
```

`page` is clamped to `1..pages`; anything other than `naughty` means `nice`.

**How the lists work.** Every accepted run adds up (replays count; nightmare
tolls and Confession Booth spend are subtracted). `score = nice − naughty`. A
player is on **Nice** when `score >= 0` and has any points, otherwise on
**Naughty** (lowest score first). Hidden and banned players are left out.
Ties go to whoever's first run arrived earlier.

### `GET /api/stats`
Anonymous popularity for the Lists page's Games tab.

```json
{ "games": [ { "id", "title", "runs", "players" } ],
  "kiosk": { "id", "title", "tickets", "players" } | null,
  "nightmare": { "id", "title", "runs", "players", "survived" } | null }
```

Most played first. The nightmare and kiosk games are reported separately.

### `POST /api/book`
Sync this device's copy of the book (merge rules in `web/src/core/sync.js`).

Request: `{ device, seen, book: { keys, stamps, own } }`. Body limit about
`MAX_BOOK_BYTES + 4000` (400,000 + 4,000 characters): over it is
`413 book too big`.

Reply: `{ book: { keys, stamps }, others, reset }` where `others` is the sum of the
other devices' running-total counters (`nice`, `naughty`, `runs`, `nightmares`,
`naughtyTally`).

Errors: `400 bad device`, `400 no book`, `413 book too big`, `429 slow down`
(20/min per device, 120/min per network). A deleted device gets `{ deleted }`.

### Linking a book to another device
All take `{ device, code }` (`code` ignored by `new`) and are limited as noted.

| Route | Reply | Notes |
| --- | --- | --- |
| `POST /api/link/new` | `{ code, expires }` | 6-character code, valid 10 minutes, once. A new code replaces the last. 10 per 10 min per device, 30 per network. `409` if the book has not reached the server yet, `403 banned`. |
| `POST /api/link/peek` | `{ kind: "link"\|"recovery", summary: { name, chapters, nice, naughty } }` | Shows whose book a code opens. |
| `POST /api/link/claim` | `{ book: { keys, stamps }, others }` | This device now plays that player's book. The device's old book is thrown away; if no other device plays it, its runs leave the lists. |

Codes use the alphabet `BCDFGHJKLMNPQRSTVWXZ23456789` (no vowels, 0/O, 1/I).
`peek` and `claim` share a limit of 100 tries per 10 min per network and 20
per device (`429`). A bad, used or expired code is `404`; the device already
having that book is `409`. Recovery codes (8 characters, 24 hours) come from the
admin console and work the same way.

### `POST /api/rooms`
Create a table. Body `{ device }`. Reply `{ code }`, 4 letters from
`BCDFGHJKLMNPQRSTVWXZ`. Errors: `503 rooms closed` (kill switch), `429 too many
rooms` (10 per 10 min per network), `403 banned`. Rooms close after 3 idle hours.

### `GET /api/rooms/<CODE>/ws?device=<id>&name=<name>` (WebSocket)
Upgrade required (else `426`). The Worker checks the room with the Registry
(30 joins/min per network) and hands the socket to the `Room` Durable Object.
Names are cleaned (control and bidi characters stripped, 32 characters,
crude-word filter) and default to `Unregistered Elf`. The first phone that
created the table is host.

Refusals arrive as `{ type: "error", error, fatal: true }` followed by a
close: `4004` room unavailable, banned, or bad device; `4003` table full (4 seats);
`4005` removed by the host for this vote. A new connection from the same device
closes the old socket with `4001 replaced`. Admin Close sends `{ type: "closed" }`
then `4000`.

See [Table protocol](#table-protocol-websocket).

## Table protocol (WebSocket)

Messages are JSON with a `type`. Rate limit: a bucket of 10 messages, refilling
about 10 per second, 2 KB per message; over it the Room replies
`{ type: "error", error: "slow down" }`. Constants are in
`web/src/core/table-rules.js`.

**Phases:** `lobby` → `voting` (20 s, or when all have voted) → `ready` (15 s, or
all ready) → `playing` (phones open the game; start 3 s after all report
`loaded`, or after 20 s) → `accuse` (Secret Grinch rounds, 30 s) → `results`, or
`santa` (up to 150 s) → back to the vote. Up to 4 seats. A dropped seat is kept
60 s; after 60 s without the host, the role moves to the longest-seated
connected player. After the first result the others get 120 s.

### Client → Room

| `type` | Fields | Who / when |
| --- | --- | --- |
| `ping` | `t` | any; reply `pong {t, now}` |
| `message` | `data` | any; relayed as is (the bell) |
| `cookie` | `points` | any; the player's Cookie Cutter shape |
| `ornament` | `design` | any; packed Orientation ornament (Lost in the Tinsel) |
| `caps` | `webgpu` | any; games with `table.needs: 'webgpu'` are on the vote only if all seats say yes |
| `options` | `santa` | host, in `lobby` or `results` |
| `vote-open` | | host, in `lobby` or `results`; needs 2 or more connected players |
| `vote` | `game, mode, difficulty, grinch` | any, while `voting`; invalid values fall back to the game's defaults |
| `ready` | | players of the round, while `ready` |
| `loaded` | `round` | players of the round; gets `charges`, `acts` and `start` if mid-round |
| `score` | `nice, naughty` | live score, about 1/s, clamped to the game's caps; relayed |
| `result` | `round, nice, naughty, failed, bestPossible, badge?` | once per player per round; over the game's caps is refused and flagged |
| `walkout` | `round, naughty` | once per player per round |
| `pause` / `resume` | | host, while playing |
| `kick` | `seat` | host, once per vote |
| `act` | `data` | a move in a shared round; numbered, sent to all including the sender. At most 800 per round (the game's `table.maxActs`, 3000 for Ornament Sorting Arena) |
| `pos` | `d` | Santa's Coming positions; relayed as `pos {round, from, d}`, never stored. Own bucket 12/s, 512 chars |
| `pit` | `d` | Ornament Sorting Arena runner's snapshot; relayed as `pit {round, from, d}`. Own bucket 10/s, 2000 chars, only for games with `table.pit` |
| `cam` | `d` | Santa Cam: the player in Santa After Hours sends their position and Santa's; relayed as `cam {from, d}`. Shares the `pos` bucket |
| `cam-act` | `kind: bell\|distract, target, x, z` | a watcher, while `santa`; 25 ◆ each, one per 10 s, at most 200 ◆ a trip |
| `earn` | | tricks: one per 8 s, 2 held |
| `trick` | `trick, target` | tricks; must be in the game's `table.tricks` |
| `accuse` | `seat` | Secret Grinch, while `accuse` |
| `santa-done` | | players on the Santa trip |

Modes are per game (`rivalry`, `effort`, `sabotage`, and `sweep` for Lost in the Tinsel).

### Room → client

`welcome {seat, state}`, `state {state}` (after every change), `pong`,
`start {round, startAt, now}`, `score {seat, nice, naughty}`, `pause`/`resume
{round, by}`, `results {last, runIds}`, `acts {round, list}`, `act {round, seq,
from, data}`, `pos`, `pit`, `cam`, `cam-act` (only to the targeted player),
`cam-note {kind, from, target}`, `charges {round, can, charges, grinch, earned?,
sent?}` (private), `trick {round, trick, from, landsAt, now, bounced}` (private;
`from` is null for the Grinch), `message`, `kicked {reason}`, `closed`,
`error {error, fatal?}`.

`state` (public) holds `code, phase, options, voteNo, now, seats[], vote, round,
last, santa, tally, kicksLeft`. It never contains the Grinch's identity or anyone's
charges.

### Pot split and filing

When all have finished, the Room splits the pot (`split()` in
`table-rules.js`) and files each player's share itself with the Registry, so a
phone can't claim a share it didn't get. Run id is derived from room code, round
and device, so filing twice counts once. Santa Cam spend is filed as naughty
on the round's game (`round + ':cam'`). A dropped player is left out of the split.

## Admin API

All routes are under `/api/admin/` and need `Authorization: Bearer <ADMIN_TOKEN>`
(constant-time compare). Missing or wrong token: `401 { error: "unauthorized" }`.
`POST` bodies are JSON; `GET` query strings are passed as `query`.
The console is `/admin.html`.

| Method | Path | Body | Effect / reply |
| --- | --- | --- | --- |
| GET | `overview` | | `{ settings, counts, rooms, runs, events, skips, games }` |
| GET | `games` | | `{ games: [per-game usage report] }` |
| GET | `players?q=` | | `{ players: [...] }`, up to 100, with devices count and `info` (the newest device's `env`, or `null`) |
| POST | `players/<id>` | any of `banned`, `hidden`, `name`, `resetScores` | Updates the player. `banned` also closes rooms they host. `name` marks the name as admin-set. `resetScores` stamps `reset_at`, voids their runs and clears bests and the server book's counters |
| POST | `players/delete` | `{ ids: [...] }` (max 200) | Removes players for good and their devices start over. `{ ok, removed }` |
| POST | `players/<id>/recovery` | | `{ ok, code, expires, name }` 8-character code, 24 hours, once, logged |
| GET | `players/<id>/devices` | | `{ devices, codes }`; each device has `info` (its `env`, or `null` until it reports) |
| POST | `devices/<id>/unlink` | | Unlinks a linked device (not a first device) |
| POST | `runs/<runId>/void` | | Voids a run and rebuilds that game's best |
| POST | `rooms/<CODE>/close` | | Closes the room and disconnects sockets |
| POST | `wipe` | `{ confirm: "WIPE" }` | Wipes the whole beta now: removes every player, run, best, usage row, room, link code and log entry, and marks every known device deleted so it starts over on its next contact (certificate, chapters, points, tickets and perks all go; only sound, motion and Unc settings stay). Anything else in `confirm`: `400`. `{ ran, players, devices, rooms }` |
| POST | `wipe/enabled` | `{ enabled }` | Switches every scheduled wipe on or off (default on). Off: the cron does nothing, and a time that passes while off is skipped when switched back on only if it is within 24 hours |
| GET | `wipe/backups` | | `{ backups: [{ at, reason, data: { players, runs, bests, devices, books } }] }`, the last 3 snapshots taken just before a wipe. Read-only: there is no restore |
| POST | `settings` | `{ scoresOpen?, roomsOpen? }` | Kill switches for new scores and new rooms |

Every change is written to the event log.

`overview` also returns `wipe: { scheduledFor, doneAt, doneFor }`.

### Scheduled wipe

`wrangler.toml` sets `WIPE_AT` (one or more ISO times with offset, comma separated) and a Cron Trigger that
runs every 10 minutes. Once a `WIPE_AT` time has passed, the next run takes a backup and does the same
wipe as `POST wipe`, once per time, and only within 24 hours after
it (a stale date never wipes a live game; it is logged and skipped). The beta
wipes are set for 2026-12-16 00:00 (a test) and 2026-12-25 00:00 New York time. A device that never
reached the server before the wipe is unknown to it and keeps its local book;
it joins as a new player on its first sync.

## Games and limits

Caps come from `web/src/core/games.js` and are the single source for client and
server.

| id | Max ★ nice | Max ◆ naughty | Notes |
| --- | --- | --- | --- |
| eula | 1000 | 500 | |
| orientation | 10 | 0 | |
| credits | 0 | 0 | |
| cookie-cutter | 1000 | 500 | table |
| fragile | 1000 | 500 | |
| grandmas-good-ornaments | 1000 | 500 | table |
| fam-photo | 1000 | 500 | |
| santas-coming | 1000 | 500 | table, needs WebGPU |
| parallel-parking | 1000 | 500 | |
| carol-skill-issues | 1000 | 500 | table |
| festively-unstable | 1000 | 500 | |
| hidden-find | 1000 | 500 | table (modes effort, sweep, rivalry, sabotage) |
| ornament-pool | 1000 | 500 | table, needs WebGPU, pit relay |
| gift-receipt-required | 1000 | 500 | table |
| santa-after-hours | 1500 | 100 | nightmare: `toll` comes off nice |
| scratch-off | 40 | 40 | kiosk: `toll` is Confession Booth spend (max 50) off naughty |

Rate limits, in one place:

| What | Limit |
| --- | --- |
| Scores | 60/min per network, 30/min per device |
| Book sync | 20/min per device, 120/min per network |
| Link codes (new) | 10 per 10 min per device, 30 per network |
| Link codes (peek, claim) | 20 per 10 min per device, 100 per network |
| Rooms created | 10 per 10 min per network |
| Room joins | 30/min per network |
| Room messages | about 10/s, 2 KB each |

## Deprecated and removed

Nothing has been removed from the API yet. This list records behaviours that
older docs or older clients may still assume.

| Item | Status | Replaced by | Notes |
| --- | --- | --- | --- |
| Santa After Hours naughty cap of 500 per run | Removed (v2) | Cap of 100 per run | Server `maxNaughty` now 100 for `santa-after-hours`; a run above it is `over cap`. |
| Lists ranked by **best score per game, summed** (the original leaderboard rule, described in older `ONLINE.md`) | Superseded | Running totals: every accepted run adds up, ranked by `nice − naughty` | The `bests` table is still written and rebuilt on void, but no list, rank or `totals` reads it. The admin Players view still shows its sums. Safe to drop once the admin view moves to running totals. |
| Top-5-by-column lists with a combined "badge" (Nice while nice ≥ naughty) | Superseded | One list per player, set by the sign of `nice − naughty` | Same running-totals change. |
| Clients that ignore `totals` and keep their own header numbers | Not supported | `net.adoptServerTotals` | Server totals are the truth; local numbers drift after resets, voids or lost uploads. |
| Scores accepted from a book that has not caught up with a reset | Removed | `seen` handshake | Everything sent is dropped until `seen >= reset`. |

When something is deprecated or removed, add a row here with the date, what
replaces it and when it can be removed.

## Changelog

- **v5 (December 2026):** `env` is also accepted on `POST /api/book`, so devices report without needing a run to file.
- **v4 (December 2026):** added optional `env` on `POST /api/scores` and `info` on admin `players` and `players/<id>/devices`, so the admin view shows each device's browser, OS and phone model.
- **v3 (December 2026):** added `wipe/enabled`, `wipe/backups`, a snapshot before each wipe, and more than one `WIPE_AT` time. Added `POST /api/admin/wipe`, the scheduled beta wipe (`WIPE_AT`, Cron Trigger) and `wipe` in the admin overview.
- **v2 (December 2026):** Santa After Hours naughty cap per run lowered from 500 to 100 (25 per catch in the game).
- **v1 (December 2026):** first spec, written against `main` at `73c21e6`.
