# Gravity Web: Design Doc

*Living document. Record design decisions here; day-to-day threads are in [TODO.md](TODO.md).*

## 1. Pitch
A small ship, too much gravity and not enough cave. Gravity Web is a browser game in the spirit of the Amiga cave flyers (Gravity Force, Gravity Force 2, Thrust): turn, burn, and try not to touch the walls. It runs from a link on a phone or a desktop, with nothing to install.

## 2. Goals
From the original README, in order:
1. A ship with thrust and gravity that is fun to fly by itself.
2. Levels with solid collisions, and terrain you can blow holes in.
3. Multiplayer.
4. A level editor.

## 3. Core loop
**Missions (solo).** Take off from your pad, fly into the cave, pick up every pod and bring them home. Each pod on board makes the ship heavier, so take them one by one (safe, burns fuel) or all at once (quick, sluggish). Turrets guard the caves. Fuel is short; landing on your pad refuels, repairs and rearms. Three ships per mission. The clock gives a best time to beat.

**Duel (two players, one keyboard, split screen).** Each player has a pad. First to five kills. The arena is mostly dirt, so it falls apart as you play.

## 4. Flight and fighting
- Turning is direct (no angular momentum); velocity is not. That is where the skill is.
- Slow bumps are forgiven, fast ones cost shield in proportion to speed. No instant death from a graze: phones are less precise than an Amiga joystick.
- Landing needs a pad, a low speed and a roughly upright ship. The ship then settles upright by itself.
- Gun: quick, light, chips dirt. Bomb: few, falls under gravity, digs a big hole.
- Rock and metal can't be destroyed; dirt can. Tools for the player: shortcuts, cover removed from turrets.
- All numbers are in `src/game/config.ts`.

## 5. Controls
| | Solo keyboard | Duel player 1 | Duel player 2 | Touch |
|---|---|---|---|---|
| Turn | A/D or Left/Right | A/D | Left/Right | left thumb: point the stick where the nose should go |
| Thrust | W or Up | W | Up | push the stick past its inner ring |
| Fire | Space | Space or F | Enter or `/` | right thumb: FIRE |
| Bomb | S, Down or Shift | S | Down | right thumb: BOMB |

Escape or P pauses. The stick floats: it appears where the left thumb lands. Turning and thrusting share one thumb so that the other is free to shoot. **To judge on a phone.**

## 6. Levels
Levels are text (`src/game/levels/`), one character per 16x16 tile, which keeps them easy to edit by hand, review in a diff and, later, write from an editor.

| Char | Meaning |
|---|---|
| `#` | rock |
| `+` | dirt |
| `.` | empty |
| `=` | home pad, a horizontal run of at least 3 (solo: player 1's). The pad surface is the top of the tile |
| `-` | neutral pad, anyone may refuel |
| `1` `2` | duel pads: a run of the owner's digit instead of `=` |
| `T` | turret; attaches to the solid neighbour, preferring the floor, then ceiling, then sides |
| `o` | pod |

Ships start resting at the middle of their own pad. The compiler roughens tile edges with seeded noise so caves don't look like tiles. Pads, turret mounts and pods stay exactly where they were written.

## 7. Technology
- **Own simulation, no engine.** The first prototype used Phaser with Matter physics. Destructible, pixel-exact caves are awkward in a polygon physics engine, and the engine was most of a 1.7 MB bundle. The sim here is one circle per ship against a grid of bytes.
- **Pure, fixed-step sim** (`src/game/sim/`): no DOM, no clock, no `Math.random`. Same inputs, same result. That makes it testable in Node and leaves room for online play later (lockstep or replayed inputs).
- **Canvas 2D** (`src/game/render/`): the world is drawn into a low-resolution canvas and scaled up by a whole number, for chunky Amiga pixels and low cost on phones.
- **React** only for pages, menus and overlays. The game loop runs outside React; never set React state per frame.
- **Sound** is synthesised with Web Audio; no audio files.
- `types.ts` is the contract between the parts; events flow one way, from sim to renderer and sound.

## 8. Look
Amiga demo colours: near-black violet background with a copper-bar gradient, orange-brown dirt, cold blue-grey rock. Palette from the first landing page: `#1E1E2C` background, `#E5E5E5` text, `#C37FFA` violet, `#E78F59` orange, `#00FFD1` cyan. Player 1 is cyan, player 2 orange.

## 9. Milestones
- **M1 (now):** solo missions and a local duel, playable in a browser on desktop and phone.
- **M2:** feel, tuned on real phones and by playing: gravity, thrust, touch stick, difficulty.
- **M3:** level editor in the browser, sharing levels by link.
- **M4:** online duel (WebRTC, reusing what Two Beat learned about PeerJS and TURN).
