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

Best-per-game (not sum of all runs) means grinding one game does not win.

## API

| Method | Path | |
| --- | --- | --- |
| POST | `/api/scores` | `{ device, name, results: [{ runId, gameId, nice, naughty, at }] }` |
| GET | `/api/leaderboard?device=` | `{ nice: [...], naughty: [...], me, place }`: the top 5 on each list |
| GET | `/api/lists?list=nice\|naughty&page=&device=` | `{ list, page, pages, per, total, rows: [{ rank, ... }], me, mine }`: the complete list, 50 per page; `mine` is your position and page |
| GET | `/api/stats` | `{ games: [{ id, title, runs, players }], kiosk: { tickets, players }, nightmare: { runs, players, survived } }`: anonymous popularity for the Games tab, most played first |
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
→ `results`, or `santa` while the lowest scorer is in Santa After Hours
(at most 150 s) → back to the vote.

Messages to the Room (JSON, `type` field): `ping`, `cookie {points}`,
`options {santa}` (host), `vote-open` (host), `vote {game, mode, difficulty}`,
`ready`, `loaded {round}`, `score {nice, naughty}` (live, about once a
second), `result {round, nice, naughty, failed, bestPossible}`,
`walkout {round}`, `pause` / `resume` (host), `kick {seat}` (host, once per
game), `santa-done`, and `message {data}` (the bell, passed on as is).

From the Room: `welcome {seat, state}`, `state {state}` on every change,
`pong`, `start {round, startAt, now}`, `score {seat, ...}`, `pause`,
`resume`, `results {last}`, `kicked`, `error {error, fatal?}`.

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
