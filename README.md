# XG26 · A Christmas Storybook of Games

A collection of ragebait Christmas mini-games for a family White Elephant,
wrapped in a Dickens-style bedtime storybook ("A Christmas Carol", give or
take). Mobile browser first (iPhone, iPad and Android), desktop for
development. Every game plays offline, single player; the online side adds a
Naughty/Nice leaderboard and an admin console, with multiplayer rooms to come.

The joke that runs through the whole thing: the book is a noble idea built
with ever less effort as the Christmas deadline approaches. Art, UI and sound
visibly **devolve** chapter by chapter, from gold-trimmed stationery to
cardboard and crayon. Only Jacob Shelfley, the shelf elf, gets better.



## Status

Beta, single player. All twelve chapters are in and playable end to end:
every game earns nice and naughty points, a bad run can wake the Santa After
Hours nightmare, and finishing a chapter unlocks the next.

| # | Chapter | Game |
| --- | --- | --- |
| 1 | The Terms of Reading | Welcome Orientation, interrupted by the End User License Agreement |
| 2 | Stave One: The Glass Ornament | Fragile, in All Caps |
| 3 | Stave Two: The Pickle | Grandma's Good Ornaments |
| 4 | Stave Three: The Photograph | Family Photo Hostage |
| 5 | Stave Four: The Hall That Would Not End | Santa's Coming (WebGPU) |
| 6 | Stave Five: The First of the Three Spirits | Carol of the Skill Issues |
| 7 | Stave Six: Old Fuzzywig's | Cookie Cutter Court |
| 8 | Stave Seven: The Second of the Three Spirits | Lost in the Tinsel |
| 9 | Stave Eight: The Sorting | Ornament Sorting Arena (WebGPU) |
| 10 | Stave Nine: The Last of the Spirits | Gift Receipt Required |
| 11 | Stave Ten: The End of It | Santa's Dubstep Credits |
| – | Penalty nightmare | Santa After Hours: plays after a failed, low, naughty or abandoned run, harder each visit |
| – | Deleted Scenes | At the bottom of Contents, outside the story order: Festively Unstable (opens after Stave One) and Sleigh Parallel Parking (opens after Stave Five). They score like chapters. Playing both unlocks The Director's Cut |
| – | Scratch-Off Kiosk | Every scored run earns a scratch ticket. Prizes are perks and nightmare pardons, offered on a game's start card. The Confession Booth spends naughty points. Ticket achievements are on the Lists page, in Your file |

Chapters 1 and 2 of the storyline run as one book chapter, so the shell
shows 11. The order lives in `web/src/core/story.js`; the story text comes
from the storyline draft.

Phones without WebGPU get a snarky "your phone is on the naughty list" card
with a free skip for the two WebGPU games. A skip scores nothing, never
wakes the nightmare, and is logged to the admin view ("Crusty phones").

### Still to come

- **Santa's Coming:** new objectives and a bigger map (bells already
  regenerate and room changes are cleaner).
- **Multiplayer after the beta:** rooms on each player's own phone, joined by
  short code and an annoying QR, coordinated by the Cloudflare Worker. The
  room and QR plumbing is in `worker/` and `web/src/core/qr.js`; every game
  ships single player for now.
- **Jacob in real 3D:** he turns "3D" at Stave Four, but today that is a lit,
  animated Canvas 2D drawing; the plan is a true 3D Jacob.
- Ads between rounds (at most three per session, always closable), and
  point-value tuning after family play-testing.

## Run it

```sh
npm install
npm run serve          # static only, offline features: http://localhost:8080
# or, with the online API (rooms, lists, admin):
printf 'ADMIN_TOKEN=pick-a-long-secret\nIP_SALT=anything\n' > .dev.vars
npx wrangler dev       # http://localhost:8787  ·  admin: /admin.html
npm test               # unit tests; API tests run when wrangler dev is up
```

There is no build step, and `npm run serve` is enough to play the whole book. Add
`?unlockall` to the storybook URL to open every chapter while testing, and
`?decay=0..1` to a game's own URL to see it at any point in the decay.

**Full screen:** the Menu in every game and the storybook's Settings have a
Full screen button. Android and desktop get real full screen. iPhone Safari
cannot make a page full screen, so there the button shows the Add to Home
Screen steps; opened from the Home Screen icon, XG26 runs with no browser
bars (`web/manifest.webmanifest` and `web/src/fullscreen.js`). The icon is
drawn in code (`web/src/core/icon.js`) by `npm run icons`, which `serve`,
`dev` and the deploy run first; the PNGs in `web/icons/` are not committed.

**Orientation:** touch devices see a one-time "Pre-Orientation Orientation"
page before the book (Add to Home Screen for full screen, and turning on
auto-rotate). It is plain on purpose; only the title is the pun. Settings
reopens it. A small badge on the story pages and on each game's start card
says which way up that part plays best: it glitters (✦ marks, dashed edge,
words "Turn sideways") while the phone is the wrong way round and sits still
with a tick once it is right. Which games want landscape is the `BEST` table
in `web/src/orient.js`.

**Desktop controls:** WASD or the arrow keys to move, mouse to aim, drag or
click; Esc opens each game's Menu, which pauses. Each game's How to play card
lists its own keys.

## Deploy

Merging to `main` deploys automatically: the
[Deploy to Cloudflare](.github/workflows/deploy.yml) workflow runs the tests,
checks that it is deploying the Worker named `xg26` and nothing else, then
runs `wrangler deploy` with the Worker secrets. It needs these repository
secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ADMIN_TOKEN`,
`IP_SALT`. The admin console (`/admin.html`) asks for `ADMIN_TOKEN`; it is
never stored in the repo.

The story's family cast is private too. Story text names cast members by
role (`{@teammate}`), the repo ships stand-in names
([web/src/core/cast.js](web/src/core/cast.js)), and the optional `CAST_NAMES`
repository secret holds the real ones as JSON (`{"teammate": "Name", ...}`),
plus an optional `"_families"` list of credits blocks
(`[{"name": "The ... Family", "members": ["teammate", ...]}]`).
The deploy uploads it as a Worker secret, `/api/cast` serves it, and the
storybook keeps it on the device. Without it, the book uses the stand-ins.

Manual deploy: `npx wrangler deploy`, then `npx wrangler secret put ADMIN_TOKEN`
and `npx wrangler secret put IP_SALT`. See [docs/ONLINE.md](docs/ONLINE.md). API spec: [docs/API.md](docs/API.md) (keep it updated with every API change).

Phone sensors (tilt, iOS motion permission) need HTTPS, so test on a phone
with the deployed Worker or a tunnel, not plain `http://` on your LAN.

## Layout

| Path | What |
| --- | --- |
| `web/src/core/story.js` | **The storyline. The only place that sets game order**, unlocks and decay. |
| `web/src/core/games.js` | Game registry: id, path, point caps, multiplayer, native polish. |
| `web/src/bridge.js` | The per-game contract (`window.XG26`) and the shared game frame: top bar, honest menu, intro, How to play and results. |
| `web/src/core/decay.js` | The devolving-quality dial and the "lift" for low-polish demos. |
| `web/css/theme.css` | Shared UI from the EULA game, in five decay tiers. |
| `web/css/glow.css` | The glowing buttons: one way-on glow per screen, plus Kiosk and Play again glows, decaying with the book. |
| `web/src/core/audio.js` | Procedural sound effects and music. No audio files. |
| `web/src/core/input.js` | Touch, keys, mouse, tilt, shake, iOS permission. |
| `web/src/art/` | Procedural art kit, the shared Santa puppet and the player's cookie (`cookie.js`). No image files. |
| `web/src/core/qr.js` | Dependency-free QR encoder for room codes. |
| `web/index.html` | The storybook shell. |
| `web/admin.html` | Admin console. |
| `web/games/<id>/` | One folder per game. `_template/` is a starting point. |
| `worker/index.js` | Cloudflare Worker: API, Registry and Room Durable Objects. |
| `web/dev/art.html` | Art sheet: every Santa expression at any decay (`?decays=0,0.5,1`). |

## Rules that apply everywhere

- **Colorblind-safe.** Never use red vs green alone. Pair color with an icon,
  pattern or words. Nice is blue with ★, naughty is coal with ◆. Presents
  carry stripes, dots or stars as well as color.
- **No static assets.** Art and music are generated in code. The original
  Santa After Hours atlas, laugh and music recordings are not in this repo;
  Santa is redrawn procedurally in `web/src/art/santa.js`.
- **Public repo.** Nothing private, no secrets, nothing unlicensed.
- **Offline first.** A game must never need the network to play or score.
- **Ragebait budget.** The trolling lives in gameplay, story text, ads and
  the room QR. The frame never trolls: Menu, Settings, Exit, How to play,
  permission prompts and the points on the results card are plain, honest and
  work first time. Ads appear only between rounds, at most three a session,
  and are always closable.
- **Readable at every decay.** The decay shows in paper, tape and crayon art,
  never in the reading text: body text keeps WCAG AA contrast in every tier.
  Games scope their own CSS class names so the shared theme cannot repaint
  them.

## Adding a game

1. Put the page in `web/games/<id>/` (copy `web/games/_template/`).
2. Include `src/bridge.js` and call `XG26.frame({...})` for the shared top
   bar, menu, intro, How to play and results; report points with
   `XG26.emit('score', …)` and `XG26.end({ nice, naughty, details })`.
3. Register it in `web/src/core/games.js` (id, path, point caps, scale).
4. Place it in a chapter in `web/src/core/story.js`, with pages, a segue and
   ending lines keyed by the game's `details.outcome`.
5. Check it is colorblind-safe, readable at decay 0 and 1, and works on a
   phone in portrait and landscape.

Full guide: [docs/ADDING_A_GAME.md](docs/ADDING_A_GAME.md).
