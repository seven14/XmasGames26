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
| `XG26.context` | `decay` (0..1), `tier` (0..4), `displayName` (the mangled EULA name, show as text), `profile`, `settings` (`muted`, `musicVolume`, `reduceMotion`, `tilt`), `mode` (`solo`/`multi`), `room`, `nightmare`, `stake`/`stakeFrom`/`level` (nightmare toll), `quitPenalty`, `standalone` |
| `XG26.frame({...})` | Wear the shared frame (below). |
| `XG26.end({ nice, naughty, details, title, summary, lines })` | Report a finished run, once. Points are clamped to the caps. Saved locally and queued for the leaderboard. With the frame, it also shows the results card; `lines` is `[[label, value], ...]` for the breakdown. |
| `details.failed: true` | Set it when the run counts as a failure (lost, crashed, broke the ornament). It can trigger the penalty nightmare (see `PENALTY` in `story.js`). Leaving the page without `end()` counts as quitting, which can too. |
| `details.bestPossible` | The most nice points this run could have earned at the chosen difficulty. The low-score penalty line is 35% of this (or of `maxNice` when missing), so easy modes are not punished twice. |
| `details.badge` | Table play only, optional. A seat badge from `BADGES` in `table-rules.js` that matches the game's `table.badge` (Grandma's sends `'pickle'` for whoever found the real pickle). The Room keeps the first one per round. |
| `details.ending` | Optional. Picks which ending line the book shows after the run, when the chapter's `endings` (or `GAME_ENDINGS` in `story.js`) has that key, e.g. `'certified'`, `'stayed'`, `'caught'`. Without it the book picks `good` or `poor` by score, else `any`. Santa After Hours also reports `cut` and `catches` for its lines. |
| `XG26.emit(name, value)` | Live updates. `emit('score', { nice, naughty })` fills the bar's score chip. Every emit is also a `xg26:<name>` window event. |
| `XG26.newRun()` | Allow another `end()` after a replay (the frame's Play again does this). |
| `XG26.pause()`, `XG26.resume()` | Open or close the menu from game code. |
| `XG26.returnToBook()` | Go back to the storybook. |
| `XG26.on(name, fn)` | `settings`, `mute`, `music`, `motion`, `tilt`, `pause`, `resume`, `end`. |

### The shared frame

Every game wears the same frame so the catalog feels like one app. The
framework owns everything a player touches between rounds; the game owns its
playfield, its in-play HUD and its jokes.

```js
XG26?.frame({
  title: 'Cookie Cutter Court',
  pitch: 'One line that sells the joke.',
  notes: ['Optional extra lines on the intro card.'],
  difficulties: [{ id: 'gentle', label: 'Dough Not Panic' }, { id: 'normal', label: 'In Crumbtempt' }],
  difficulty: 'normal',
  options: [{ id: 'practice', label: 'Practice (untimed)', checked: false }],
  howTo: { steps: ['...'], phone: '...', desktop: '...', example(ctx, w, h) { /* draw with the art kit */ } },
  intro: true,      // false when the game is its own opening (EULA)
  replay: true,     // false hides Play again on the results card
  offset: true,     // false when a full-screen game positions itself below var(--xg-frame-h)
  onStart({ difficulty, options }) {},   // runs inside the Start tap: unlock audio and sensors here
  onPause() {}, onResume() {}, onRestart() {}
});
```

What it draws:

1. **Top bar.** Menu button, chapter line and title, and the ★ nice / ◆
   naughty score chip once the game emits a score. Full-screen games keep
   their HUD below `var(--xg-frame-h)`.
2. **Intro card.** Title, pitch, difficulty, options, Start and How to play.
3. **How to play.** Shown automatically before the first Start, with a
   "Don't show this again" box. Always reopenable from Menu.
4. **Menu.** Opening it pauses the game (`onPause`). Resume, How to play,
   Settings (sound, music volume, reduce motion, tilt) and Exit to the
   storybook. Escape opens it; leaving the tab pauses.
5. **Honest exit.** Mid-run, Exit says exactly what leaving costs: nothing,
   a lost run, or (when `context.quitPenalty`) a trip to Santa After Hours.
6. **Results card.** ★ nice and ◆ naughty, a personal-best tag, the breakdown,
   Continue the story and Play again.

Remove the demo's own pause button, sound toggle, difficulty select, start
panel and results screen. Keep their behaviour in the callbacks. A game must
still run without the bridge, so keep a minimal fallback start if the demo has
one (Santa After Hours keeps its own overlay for that case).

### Scratch tickets and perks

Every scored run of a chapter game earns a scratch ticket. `end()` files a
voucher and the results card says which ticket it was: a rough run gets a
basic ticket, a solid run a standard one, a great run (70% of `bestPossible`
or the cap) a premium one with better odds. The Scratch-Off Kiosk
(`web/games/scratch-off/`) turns vouchers into tickets. Its prizes are
perks and nightmare pardons, stored in `xg26.perks`.

The intro card offers the perks that fit this run, before Start, and uses up
the ticked ones when Start is pressed (a practice run gives them back). The
bridge applies these itself, so every game gets them for free:

| Perk | Effect |
| --- | --- |
| `grandma-blessing` | ×2 nice this run (still capped) |
| `elf-insurance` | No naughty points this run |
| `do-over` | The run only counts if it beats your best; otherwise it is treated like practice |
| `double-blessing` | ×2 nice and no naughty |
| `nightmare-skip` | On a nightmare: it ends before it starts, nothing taken |

A perk with `own: true` in `PERKS` (`src/bridge.js`) needs the game to apply
it. List the ids the game supports in `frame({ perks: [...] })` and read them
from `onStart({ perks })` (or `XG26.context.perks`). Santa After Hours
applies `head-start` (forgives the first catch) and `short-shift` (dawn at 35
seconds). A new game-specific perk needs an entry in `PERKS`, a prize in the
kiosk's `PRIZES`, and the game's opt-in; `npm test` checks the two lists match.

Ticket achievements live on the Lists page, in Your file. The kiosk copies a
summary to `xg26.ticketFile` for it.

### Table play (multiplayer)

A game joins the table vote with a `table` entry in `games.js` (players,
modes, difficulties, a one-line `twist` per mode). The table screen then
launches it with `XG26.context.table` = `{ code, round, game, mode,
difficulty, seed, seat, host, santa, players: [{ seat, name }], cookies, ornaments }`.
Modes are `rivalry`, `effort`, `sabotage`, and `sweep` (a second team mode that pays like
`effort`; check `isTeam(mode)` from `table-rules.js` rather than `mode === 'effort'`).

- Use `table.seed` for anything random, so every phone gets the same round.
- `frame({ tableNote(table) {...} })`: one line on the waiting card about
  this mode. `frame({ onPrime() {...} })`: runs inside the player's *I'm
  ready* tap, the only moment a phone allows sound to start; unlock audio there.
- `frame({ onPreview({ difficulty, options }) {...} })` (optional, solo): called when the start card opens and whenever the player changes difficulty or an option. Use it to do slow work early (Carol renders its song here). It runs without a tap, so it can't start sound. Treat it as a hint: the final choice still arrives in `onStart`.
- `onStart({ difficulty, options, perks, table })` is called by the Room's
  clock, not by a tap. Difficulty comes from the vote; no options, no perks.
- Tricks (White Elephant Rules and the Secret Grinch): list them in
  `table.tricks` (`{ id, name, line }`) with an `earn` sentence and
  `modes: [..., 'sabotage']`, `grinch: true`. Call `XG26.earn()` when the
  player does the thing that earns one (the Room rate-limits it), and handle
  `XG26.on('trick', ({ id, from, bounced }) => ...)`, which fires when the
  trick lands (about 4 seconds of trouble, never a lost run). A trick with
  id `fog` is done by the frame for any game. The frame draws the 🎁 button,
  the send panel and the incoming warning.
- Shared rounds (Returns Desk): `XG26.act(data)` sends a small move to every
  phone in the round, yours too, and `XG26.on('act', ({ from, data, seq }) => ...)`
  receives them in one order on every phone. Apply moves only when they come
  back, never locally first, and every phone stays in step.
  `context.table.startAt` is the shared start on this phone's clock.
- Live positions (Santa's Coming): `XG26.pos(data)` sends a small object to
  the other phones about 8 times a second, and `XG26.on('pos', ({ from, data }) => ...)`
  receives them. They are not stored or numbered; only the latest counts, so
  smooth them on arrival. Anything that must be agreed (a bell, a catch) is
  still an `act`.
- A game that needs WebGPU sets `table.needs: 'webgpu'` in games.js; the vote
  offers it only when every seated phone can run it.
- Report the run with `end()` as usual. The bridge sends it to the table and
  shows the table results card (standings, the pot split, your share); the
  game shows nothing extra. The frame Menu doesn't pause a table game; only the
  host can pause it for everyone.

### Handing off to another game

`XG26.handoff('eula', '../eula/')` sends the player to another game and brings them back to this page when it ends (the other game's Continue returns here, not to the book). On return, `XG26.context.handedBack` holds the other game's result record, or `{ quit: true }` if they left without finishing, and this page's own launch is restored, so its `end()` still counts for the chapter. Orientation uses it for the EULA interruption.

### Hooks

One convention across the catalog, replacing each prompt's own names:

- the root: `data-xg26-game="<id>"` (the bridge sets it on `<html>`)
- surfaces and values: `data-ui="<role>"` (`board`, `timer`, `score`, `feedback`)
- controls: `data-action="<verb>"` (`start`, `submit`, `rotate-left`)

A prompt's `data-role`/`data-game` table maps straight across: keep its role
and action names, change only the attribute. The frame's own parts use the same
attributes inside an open shadow root (`data-ui="menu"`, `data-action="exit"`).

### Ragebait budget

Ragebait lives in gameplay, story text, ads and the room QR. It never touches
the frame: Menu, Settings, Exit, How to play, sensor permission prompts and
the points on the results card are plain, work first time and say what they
do. Ads (later) appear only between rounds, at most three per game session,
never over controls, and always closable.

WebGPU games (Ornament Pool, Santa's Coming) check for WebGPU first. On a
phone without it they show a snarky "needs a newer phone" card with a free
skip instead of a Canvas fallback. The skip completes the chapter with no
points and never counts as quitting, so it cannot trigger the nightmare.
The skip is also logged to the admin view (game, browser, and phone model
where the browser reports one) so the family can see whose phone was too old.

### Tokens

Use the `--xg-*` custom properties from `css/theme.css` (fonts, ink, paper,
accent, nice/naughty, radius, spacing, the type scale and `--xg-tap`) in place
of literal colours and sizes. The decay tiers restyle them for every game at
once. Gameplay category colours stay under the game's control, paired with
shape or text.

### Glowing buttons

The story tells players "the glowing rectangle is a button", so the frame's
next-step buttons glow (`css/glow.css`). The frame already marks Start,
Continue, Play again and Scratch it now. If a game has its own next-step
button, add `class="xg-glow" data-glow="next"` to it (one per screen) and link
`../../css/glow.css`. `data-glow="kiosk"` and `data-glow="replay"` are kept for
the Scratch-Off Kiosk and Play again. The three differ by ring pattern, corner
mark and motion, never by colour alone.

## 3. Register it

Add an entry to `web/src/core/games.js` (caps, multiplayer, sensors,
`nativePolish`) **and** mirror the caps and polish in `web/src/bridge.js`.
`npm test` fails if they drift. The Worker reads `games.js` directly to
enforce caps.

## 4. Place it in the story

Add or edit a chapter in `web/src/core/story.js`. Position in the array sets
order, unlocks and decay.

A game that is not in the story goes in `EXTRAS` (the Deleted Scenes at the
bottom of Contents) instead. A scene has the same fields as a chapter plus
`after`: the story chapter that unlocks it, and whose decay and spelling of
the player's name it borrows. Scenes score like chapters (points, tickets,
Santa After Hours). Moving a game between the story and the Deleted Scenes is
moving its entry from one array to the other.

Santa After Hours is a **penalty nightmare**: after a chapter's game, the
`PENALTY` rules in `story.js` (failed run, low score, every 500 naughty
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
- **One scale.** Count in ★ list points directly and keep `scale: 1`: every
  number a player sees (HUD, How to play, results) must be on the same scale
  as the totals. A near-perfect run on the hardest difficulty is about 1000;
  easier difficulties top out lower (about 400, 600, 800 and 1000 for four
  settings), so a quick, easy run is never the best way to farm points.
  Replays count in full. Add the game's best runs to the
  "every scored game explains its points" test.
- **Colorblind.** No red-vs-green meaning. Check every screen.
- **No asset files.** Draw it and synthesize it.

## Multiplayer games

Set `multiplayer: 'optional'` or `'required'` and `players: [min, max]`. The
host picks the game in the room view; everyone's phone launches it with
`XG26.context.room` set. In the game, open the room with
`new Room(code)` from `src/core/net.js` and use `room.send(data)` /
`room.on('message', ...)`. The Worker relays JSON (2 KB, about 10 per second
per player); game logic lives on the phones, usually the host's.
