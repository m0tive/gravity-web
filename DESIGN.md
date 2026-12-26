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
- Slow bumps are forgiven, fast ones cost shield in proportion to the speed above a safe limit. The limit is higher when the legs take the hit, so a slightly hard landing costs slightly, not suddenly a lot. No instant death from a graze: phones are less precise than an Amiga joystick. (Gravity Force seems to have killed on contact; Gravity Force 2 had a shield.)
- **Landing works on any stable ground,** not only pads: low speed, roughly upright, and ground under both feet that is close to level. The legs absorb a harder touch than the hull does. Pads also refuel, repair and rearm; open ground is only a place to rest and take stock.
- **Ground can stop being stable.** Dig it away under a landed ship and the ship drops. Bombing a ledge flat makes a landing spot.
- Hard hits knock a hole in dirt as well as in the ship, and a lost ship leaves a crater.
- Gun: quick, light, and each shot digs a hole just wider than the ship, so you can tunnel. Bomb: few, falls under gravity, digs a big hole. No bombs while landed: they would only hurt you.
- A ship that comes to rest on its side on good ground rights itself, slowly, and is then landed.
- The engine must be off to land. A soft touch under power costs nothing.
- Rock and metal can't be destroyed; dirt can. Tools for the player: shortcuts, cover removed from turrets.
- All numbers are in `src/game/config.ts`.
- What the originals did, with numbers from the Gravity Force 2 source: [docs/research/gravity-force.md](docs/research/gravity-force.md). We take rules and proportions from it, never code or artwork.

## 5. Controls
| | Solo keyboard | Duel player 1 | Duel player 2 |
|---|---|---|---|
| Turn | A/D or Left/Right | A/D | Left/Right |
| Thrust | W or Up | W | Up |
| Fire | Space | Space or F | Enter or `/` |
| Bomb | S, Down or Shift | S | Down |

Escape or P pauses; R restarts from the pause and end screens. Everything works from the keyboard alone, with no trackpad. W and S share a finger, so thrust and bomb together is what Shift is for.

**Touch has two schemes,** chosen in a setting, until a real phone tells us which one wins:
- **Buttons (default):** left thumb has two turn zones; right thumb has a pad with FIRE above, BURN below and a strip between that does both, so the thumb rolls. BOMB sits up and to the left. Turning never starts the engine, which matters when landing.
- **Stick:** a floating stick points the nose, and pushing it further thrusts. Right thumb has FIRE and BOMB. Quicker to learn, but turning without burning is a narrow band.

In portrait the controls have their own band under the play field, so thumbs don't cover the ground you are landing on. In landscape they lie over it.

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

Ships start resting at the middle of their own pad. The compiler roughens tile edges with seeded noise so caves don't look like tiles. Floors get only a quarter of the noise that walls and ceilings get, so a flat run of floor in the text is ground you can land on. Pads, turret mounts and pods stay exactly where they were written.

## 7. Technology
- **Own simulation, no engine.** The first prototype used Phaser with Matter physics. Destructible, pixel-exact caves are awkward in a polygon physics engine, and the engine was most of a 1.7 MB bundle. The sim here is one circle per ship against a grid of bytes.
- **Pure, fixed-step sim** (`src/game/sim/`): no DOM, no clock, no `Math.random`. Same inputs, same result. That makes it testable in Node and leaves room for online play later (lockstep or replayed inputs).
- **Canvas 2D** (`src/game/render/`): the world is drawn into a low-resolution canvas and scaled up by a whole number, for chunky Amiga pixels and low cost on phones.
- **React** only for pages, menus and overlays. The game loop runs outside React; never set React state per frame.
- **Sound** is synthesised with Web Audio; no audio files.
- `types.ts` is the contract between the parts; events flow one way, from sim to renderer and sound.

## 8. Look
Retro and flat, in the manner of the Amiga originals (studied for style only; every pixel here is our own). Very few colours, flat areas, black space, one small repeating texture per material and hard jagged edges. No gradients, glow, soft light, transparency or parallax in the game world.

- **One palette** of 20 colours in `src/game/render/palette.ts`; every world pixel comes from it, and a test holds the renderer to that.
- **Ship:** a small triangle, nose up, with a notch in its base so that the two rear corners read as legs, `LANDING.legSpan` apart. Light 1px edge, flat body (cyan for player 1, orange for player 2), white nose. 32 headings from five hand-drawn ones (`shipArt.ts`), mirrored and turned.
- **Terrain:** brown clods for dirt, grey-blue angular stones for rock, each a 16x16 tile. A 1px cream line marks ground flat enough to land on; fresh craters get a 1px dark edge. A few small plants on flat dirt, gone once dug.
- **Objects:** pads are a flat metal line with a lamp at each end in the owner's colour; pods are square canisters with a blinking core. Explosions are flat discs and rings stepping white, yellow, orange, red, with square debris.
- **HUD, menus and touch controls:** black panels, solid single-colour bars, 1px borders, square corners.

## 9. Milestones
- **M1 (now):** one mission, start to finish, that is worth replaying (owner's call: a single playable loop first). It has to prove four things: digging through scenery, collision damage, landing on pads and open ground, and controls on a laptop and in a phone browser. The local duel, more missions and further sound work wait.
- **M2:** feel, tuned on real phones and by playing: gravity, thrust, touch stick, difficulty.
- **M3:** level editor in the browser, sharing levels by link.
- **M4:** online duel (WebRTC, built on Two Beat's research and documentation for WebRTC, PeerJS and TURN; don't repeat that research here).
