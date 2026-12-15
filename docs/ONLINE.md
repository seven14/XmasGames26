# Online: rooms, lists and the admin console

One Cloudflare Worker (`worker/index.js`, config in `wrangler.toml`) serves
the static site and the API. Two Durable Objects hold state:

- **Registry** (one instance, SQLite): players, runs, best scores, bans,
  rate limits, room directory, admin event log, kill switches.
- **Room** (one per code): a table of up to 4 players, the referee for votes, rounds and the pot split (Hibernation API WebSockets).

## Deploy

Every merge to `main` deploys automatically through
`.github/workflows/deploy.yml` to its own Worker, `xg26`, at
`https://xg26.<account>.workers.dev` (admin view: `/admin.html`). It needs four
repository secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
`ADMIN_TOKEN` and `IP_SALT`; the last two are uploaded as Worker secrets on
each deploy. The workflow refuses to deploy if `wrangler.toml` is renamed
away from `xg26` or gains routes, so it can't touch other Workers on the account.
You can also run it by hand from the Actions tab.

Manual deploy:

```sh
npx wrangler login
npx wrangler deploy
npx wrangler secret put ADMIN_TOKEN   # long random string, used by /admin.html
npx wrangler secret put IP_SALT       # random string; IPs are stored only as salted hashes
```

Durable Objects with SQLite storage are available on the Workers Free plan.

## Leaderboard: Naughty and Nice

Every run reports ★ nice and ◆ naughty points. For each player the server
keeps the best nice and best naughty per game, then sums across games:

- **Nice List**: top total nice points.
- **Naughty List**: top total naughty points.
- A player's badge reads Nice while nice ≥ naughty, otherwise Naughty.

*Superseded:* lists now rank running totals (every accepted run adds up; score = nice − naughty). See [API.md](API.md#deprecated-and-removed).

## API

The full, current API specification is [API.md](API.md); update it with every API change. The table below is a quick summary.

| Method | Path | |
| --- | --- | --- |
| POST | `/api/scores` | `{ device, name, seen, results: [{ runId, gameId, nice, naughty, at }] }` → `{ accepted, rejected, reset, totals }` |
| GET | `/api/leaderboard?device=` | `{ nice: [...], naughty: [...], me, place, reset, totals }`: the top 5 on each list |
| GET | `/api/lists?list=nice\|naughty&page=&device=` | `{ list, page, pages, per, total, rows: [{ rank, ... }], me, mine, reset, totals }`: the complete list, 50 per page; `mine` is your position and page |
| GET | `/api/stats` | `{ games: [{ id, title, runs, players }], kiosk: { tickets, players }, nightmare: { runs, players, survived } }`: anonymous popularity for the Games tab, most played first |
| POST | `/api/book` | `{ device, seen, book: { keys, stamps, own } }` → `{ book: { keys, stamps }, others, reset }`: send this device's copy of the book, get the merged one |
| POST | `/api/link/new` | `{ device }` → `{ code, expires }`: a 6-character link code, 10 minutes, once |
| POST | `/api/link/peek` | `{ device, code }` → `{ kind, summary: { name, chapters, nice, naughty } }`: whose book a code opens |
| POST | `/api/link/claim` | `{ device, code }` → `{ book, others }`: this device now plays that book |
| POST | `/api/rooms` | `{ device }` → `{ code }` |
| GET (WS) | `/api/rooms/<CODE>/ws?device=&name=` | a seat at the table (see Tables below) |
| * | `/api/admin/*` | Bearer `ADMIN_TOKEN` |

Room codes are four consonants (no vowels, so no accidental words), up to
four players, closed after three idle hours.

## Tables (multiplayer)

A room is a **table**: up to 4 seats, a vote on what to play, and one round
at a time. The `Room` Durable Object is the referee; every phone plays the
round on its own from the shared seed. Rules shared by the Worker, the table
screen and the tests live in `web/src/core/table-rules.js`; the screen is
`web/src/core/table.js`; a game's side is the bridge (`context.table`).

Phases: `lobby` → `voting` (20 s, or until everyone votes) → `ready`
(15 s, or until everyone taps ready) → `playing` (every phone opens the game;
it starts 3 s after everyone taps *I'm ready* on the game page, or after 20 s)
→ `accuse` (Secret Grinch rounds only: 30 s to name a suspect) → `results`, or `santa` while the lowest scorer is in Santa After Hours
(at most 150 s) → back to the vote.

Messages to the Room (JSON, `type` field): `ping`, `cookie {points}`, `ornament {design}` (the player's Orientation ornament, packed by `packOrnament`, for Lost in the Tinsel), `caps {webgpu}` (whether this phone can run WebGPU; a game with `table.needs: 'webgpu'` is on the vote only when every seat says yes),
`options {santa}` (host), `vote-open` (host), `vote {game, mode, difficulty, grinch}`,
`ready`, `loaded {round}`, `score {nice, naughty}` (live, about once a
second), `result {round, nice, naughty, failed, bestPossible, badge?}` (badge: a seat badge such as `pickle`, accepted only when it is the game's own `table.badge`, once per round; it shows on the seat and in the tally for the rest of the night),
`walkout {round}`, `act {data}` (a move in a shared round, numbered and sent
to every phone including the sender; a phone reopening the game gets
`acts {list}`; at most 800 a round, or the game's `table.maxActs`: 3000
for Ornament Sorting Arena), `pos {d}` (a live position for Santa's Coming: passed to the
other phones in the round as `pos {round, from, d}`, never stored or
numbered, with its own bucket of 12 a second and 512 characters, so it
never uses up the moves'; Ornament Sorting Arena uses it too), `pit {d}` (the
Ornament Sorting Arena runner's snapshot of moving ornaments, about 8 a
second: passed on as `pit {round, from, d}`, never stored, with its own
bucket of 10 a second and 2000 characters, and only for games with
`table.pit`), `cam {d}` (Santa Cam: the player in
Santa After Hours sends their spot and Santa's; passed on to the others,
same bucket, never stored), `cam-act {kind, target, x, z}` (a watcher's
Ring a Bell or Distract Santa: 25 ◆, one per 10 s, at most 200 ◆ a trip;
the player gets `cam-act {kind, from, name, x, z}` and everyone gets
`cam-note`; the spend is filed as naughty when the trip ends), `pause` / `resume` (host), `kick {seat}` (host, once per
game), `earn` and `trick {target, trick}` (tricks), `accuse {seat}` (Secret
Grinch), `santa-done`, and `message {data}` (the bell, passed on as is).

From the Room: `welcome {seat, state}`, `state {state}` on every change,
`pong`, `start {round, startAt, now}`, `score {seat, ...}`, `pause`,
`resume`, `results {last}`, `kicked`, `error {error, fatal?}`, and, only to
the phone concerned, `charges {round, can, charges, grinch, earned?, sent?}`
and `trick {round, trick, from, landsAt, bounced}` (`from` is null for the
Grinch).

**Tricks and the Secret Grinch.** In White Elephant Rules (`sabotage`) every
player can earn and send tricks; in Family Effort with a Secret Grinch only
the Grinch can. The Room is the referee: it checks the trick is in the
game's `table.tricks`, the sender has a charge, and the target is still
playing; it rate-limits earning (one per 8 s, 2 held), guards a just-tricked
player for 8 s (bounce, or refuse for the Grinch), and counts landed tricks
for the 25 ◆ each in the split. Who the Grinch is and everyone's charges are
never in the public `state`. Constants live in table-rules.js.

When everyone has finished (or two minutes after the first result), the
Room splits the pot (`split()` in table-rules.js) and files each player's
share with the Registry itself (`rooms/results`), so a phone can't claim a
share it didn't get. A run over the game's caps is refused and flagged. A
seat is kept for a minute after a dropped connection; a dropped player is
left out of the split; the host role moves on after a minute away.

## Abuse controls

- Scores over a game's cap, unknown games and banned players are rejected
  and logged. Caps come straight from `web/src/core/games.js`.
- Rate limits: scores 60/min per network and 30/min per device; rooms 10 per
  10 minutes per network; joins 30/min; room messages about 10/s, 2 KB each.
- Names: control and bidi characters stripped, 32 characters, crude-word
  filter (replaced with "Coal Recipient ###"). Admin can rename.
- Device ids from other players are never sent to clients in full.
- IP addresses are stored only as salted hashes.

## Admin console (`/admin.html`)

Counts (players, active, runs, rejected, rooms, bans), kill switches for new
scores and new rooms, open rooms with Close, players with Hide, Ban, Rename
and Reset scores, recent runs with Void, and an event log including flags
for over-cap scores and many new devices from one network.

Reset scores clears the player's runs and bests on the server and stamps
`players.reset_at`. The leaderboard, lists and scores replies carry that time
as `reset`; the book (`store.applyReset`) then clears its own totals, bests,
run count, endings, achievements, nightmare escalation, queued results and
remembered rank, once per reset. Opened chapters, the certificate name,
settings, and scratch tickets and perks are kept. Until the book reports the
reset as `seen`, `POST /api/scores` drops everything it sends, so runs queued
before the reset cannot come back.

**The server's totals are the truth.** The scores, leaderboard and lists
replies carry `totals: { nice, naughty }`: every accepted run for this player,
on every device, after the newest reset, counted exactly as the lists count
them (`null` for a player the server has never seen). The book
(`net.adoptServerTotals`) sets its header totals to that plus the results
still queued on the device (`net.pendingTotals`), and says so plainly when
points went away. So a reset (including one made before resets reached the
book), a voided run, a run the server turned down or lost uploads all show
up on the device by themselves: when the book opens, every two minutes while
it is open, when it comes back into view or online, and on the Lists page.
A device can never show more than the lists plus its own queue. Save codes
carry the online id too, so a restored backup is the same player.

Delete (tick players, then Delete selected, then type DELETE) removes players
for good: their row, runs, bests and usage rows, so they leave the lists,
ranks and stats; rooms they host close. Only the device id and time are kept
(`deleted` table). Replies to that device carry `deleted`; the book then
wipes itself (`store.startOver`, keeping only settings) and opens again as a
new player with a new device id. Scores sent with a deleted id are dropped.

The Games table (`GET /api/admin/games`) breaks usage down per game: runs,
players, players who came back, runs in the last 24 h and 7 days, quits
(started and left with no result), bounces (opened and left before Start),
practice runs, failed runs, median and average time per run, average ★ and ◆,
best ★, last played, and the same per difficulty. Usage rows live in the
`plays` table; `POST /api/scores` accepts entries with `kind` set to
`practice`, `quit`, `bounce` or `ticket`, which carry no points.

## Carry your profile between devices

No accounts, email or passwords. Every book is kept on the server
(`books` table, one row per player), so it can be continued elsewhere:

- **Settings → Continue on another device** shows a 6-character code and a
  plain QR code (no Rudolph). It works once, for 10 minutes; a new code
  replaces the last. Letters and digits without vowels, 0/O or 1/I.
- **I already have a book** (on the title page and in Settings, or opened
  by the QR's `?link=` address) shows whose book the code opens, then asks
  to continue it. If the device already has a book, the player keeps only
  one: taking the code's book throws the device's own away (its runs leave
  the lists when no other device plays it). Books are never added together.
- **Recovery code**: in the admin console, Recovery code on a player makes an
  8-character code, once, for 24 hours, for when the old phone is gone. It is
  written to the event log (`recovery`). The player types it into "I already
  have a book".

**One player, many devices.** The `devices` table points a device at its
player. A device with no row is its own player (the id it was born with);
`seenDevice` adds that row on the first score or book sync. Scores, the
lists, rank and resets look up the player, so they follow the player across
devices. Room code still uses the raw device id.

**The book on the server.** `web/src/core/sync.js` merges two copies of the
same book, on the server and in the book alike: chapters, achievements and
perks are a union (a perk used on one device is used on all), the kiosk
ledger keeps each ticket as far as either copy got and never issues an
earned ticket twice, and the certificate, settings, cookie and ornament go to
the newest change. The running totals are the sum of each device's own
share (`counters`), which a device only ever overwrites, so retries never add
twice. A waiting nightmare and the online switch stay on their own device.
The book syncs when it opens, every two minutes while open, when it comes
back into view, and before a link code is made. Two devices offline at once
can both use the same perk before they sync; after that it shows as used.

**Admin.** Players show a Devices count; open it to see each device, how it
joined (first device, link code, recovery code) and recent codes. Unlink
removes a linked device that got the book by mistake: that device starts
over as a new player, the book stays on the others. A first device can't be
unlinked (delete the player instead). Delete removes the book and every
linked device starts over; deleted players' codes stop working and can't be
reissued. Reset scores also resets the server's copy of the book, and a
device that has not caught up sends no points until it does.
