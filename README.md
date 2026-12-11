# XG26 · A Christmas Storybook of Games

A collection of ragebait Christmas mini-games for a family White Elephant,
wrapped in a Dickens-style bedtime storybook. Mobile browser first (iPhone,
iPad and Android), desktop for development. Everything plays offline single
player; the online side adds multiplayer rooms, a Naughty/Nice leaderboard and
an admin console.

The joke that runs through the whole thing: the book is a noble idea built
with ever less effort as the Christmas deadline approaches. Art, UI and sound
visibly **devolve** chapter by chapter.

## Run it

```sh
npm install
npm run serve          # static only, offline features: http://localhost:8080
# or, with the online API (rooms, lists, admin):
printf 'ADMIN_TOKEN=pick-a-long-secret\nIP_SALT=anything\n' > .dev.vars
npx wrangler dev       # http://localhost:8787  ·  admin: /admin.html
npm test               # unit tests; API tests run when wrangler dev is up
```

Deploy: `npx wrangler deploy`, then `npx wrangler secret put ADMIN_TOKEN` and
`npx wrangler secret put IP_SALT`. See [docs/ONLINE.md](docs/ONLINE.md).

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
- **Ragebait stays out of the frame.** Menu, Settings, Exit, How to play and
  results are plain and honest. The trolling lives in gameplay and the story.

## Games so far

| Game | Chapter | Notes |
| --- | --- | --- |
| End User License Agreement | Stave One (placeholder name) | The source of the shared UI. Exempt from the nightmare. |
| Cookie Cutter Court | Stave Six: Old Fuzzywig's | Traces the player's own cookie as the finale (saved in `xg26.cookie`, shared with Orientation). |
| Santa After Hours | Penalty nightmare | Plays after a failed, low, naughty or abandoned run; harder each time. |

Adding a game: [docs/ADDING_A_GAME.md](docs/ADDING_A_GAME.md).
