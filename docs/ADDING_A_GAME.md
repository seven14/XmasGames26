# Adding a game

Games are imported from plain HTML/JS demos (project files
`games/<game>/demo` and `games/<game>/prompt`). Each game stays a normal page
that also runs on its own, plus a thin contract with the storybook.

## 1. Put the page in `web/games/<id>/`

Copy `web/games/_template/` or drop the demo in as `index.html`. The storybook
launches games by **navigating to the page** (not an iframe), so sensors,
pinch zoom, audio unlock and the iOS motion prompt behave exactly as they do
when the demo runs standalone.

## 2. Include the bridge

```html
<script src="../../src/bridge.js" data-game="<id>"></script>
```

Always call it guarded, so the page still runs without it:

| Call | Use |
| --- | --- |
| `XG26.context` | `decay` (0..1), `tier` (0..4), `displayName` (the mangled EULA name, show as text), `profile`, `muted`, `mode` (`solo`/`multi`), `room`, `nightmare`, `stake`/`stakeFrom` (nightmare toll), `standalone` |
| `XG26.end({ nice, naughty, details })` | Report a finished run, once. Points are clamped to the caps. Saved locally and queued for the leaderboard. |
| `details.failed: true` | Set it when the run counts as a failure (lost, crashed, broke the ornament). It can trigger the penalty nightmare (see `PENALTY` in `story.js`). Leaving the page without `end()` counts as quitting, which can too. |
| `XG26.newRun()` | Allow another `end()` after a replay. |
| `XG26.returnToBook()` | Go back to the storybook. |
| `XG26.setMuted(b)`, `XG26.on('mute', fn)` | Share the mute setting. |

## 3. Register it

Add an entry to `web/src/core/games.js` (caps, multiplayer, sensors,
`nativePolish`) **and** mirror the caps and polish in `web/src/bridge.js`.
`npm test` fails if they drift. The Worker reads `games.js` directly to
enforce caps.

## 4. Place it in the story

Add or edit a chapter in `web/src/core/story.js`. Position in the array sets
order, unlocks and decay.

Santa After Hours is a **penalty nightmare**: after a chapter's game, the
`PENALTY` rules in `story.js` (failed run, low score, every 100 naughty
points, quitting; once per game) can send the player into it, and it gets
harder each repeat. Set `penalty: false` on a chapter to exempt it, or
`nightmare: '<id>'` to force one every time.

## 5. Make it fit the catalog

- **Lift.** Set `nativePolish` honestly. A rough demo should use
  `css/theme.css` classes (`panel`, `button`, `notice`, `badge`) and the art
  kit so it starts at the collection's baseline.
- **Decay.** Read `XG26.context.decay`. Canvas games pass it to
  `new Pen(ctx, decay)` and get wobble, boiling lines, flat fills and the
  crayon palette for free. DOM games get the five CSS tiers from
  `html[data-decay-tier]`. `XAudio({ decay })` detunes and bit-crushes.
- **Input.** Use `XInput`: WASD/arrows, Shift, C, Space, mouse, touch, tilt.
  Call `input.requestSensors()` and `audio.unlock()` synchronously inside the
  first tap. Every sensor needs a manual fallback.
- **Points.** Every game pays ★ nice points and ◆ naughty points. Nice is for
  playing it properly. Naughty is for failures, catches, cheek and trolling.
- **Colorblind.** No red-vs-green meaning. Check every screen.
- **No asset files.** Draw it and synthesize it.

## Multiplayer games

Set `multiplayer: 'optional'` or `'required'` and `players: [min, max]`. The
host picks the game in the room view; everyone's phone launches it with
`XG26.context.room` set. In the game, open the room with
`new Room(code)` from `src/core/net.js` and use `room.send(data)` /
`room.on('message', ...)`. The Worker relays JSON (2 KB, about 10 per second
per player); game logic lives on the phones, usually the host's.
