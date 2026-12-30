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
**Missions (solo).** Take off from your pad, fly into the cave, pick up every pod and bring them home. Each pod on board makes the ship heavier, so take them one by one (safe, burns fuel) or all at once (quick, sluggish). Turrets guard the caves. Fuel is short; landing on your pad refuels, repairs and rearms. Three ships per mission. There is no time limit: a mission ends when every pod is home or no ships are left. The clock counts up and gives a best time to beat.

**Duel (two players, split screen): shelved.** Owner's call. Two players on one keyboard can need six keys at once, and many keyboards drop keys beyond two or three, which no code can fix. It comes back with gamepad support. The rules, arena and split screen stay in the code and under test; `src/game/levels/index.ts` leaves the arenas out of the game. Each player has a pad. First to five. The arena is mostly dirt, so it falls apart as you play.

## 4. Flight and fighting
- Turning is direct (no angular momentum); velocity is not. That is where the skill is.
- Slow bumps are forgiven, fast ones cost shield in proportion to the speed above a safe limit. The limit is higher when the legs take the hit, so a slightly hard landing costs slightly, not suddenly a lot. No instant death from a graze: phones are less precise than an Amiga joystick. (Gravity Force seems to have killed on contact; Gravity Force 2 had a shield.)
- **Landing works on any stable ground,** not only pads: low speed, roughly upright, and ground under both feet that is close to level. The legs absorb a harder touch than the hull does. Pads also refuel, repair and rearm; open ground is only a place to rest and take stock.
- **Ground can stop being stable.** Dig it away under a landed ship and the ship drops. Bombing a ledge flat makes a landing spot.
- Hard hits on rock or metal knock a hole in the dirt around them, and a lost ship leaves a crater.
- **The ship digs: one law for dirt** (`PLOUGH` in the config, after Gravity Force 2 but gentler), whatever the size of the dirt:
  - Met gently (into it under 38 px/s, engine not pushing at it) it stops the ship, free. On its legs a ship lands or takes off as anywhere, up to 60.
  - Anything else cuts in. What goes is the outline exactly as drawn at that heading (`shipShape.ts`), and shield and speed go per cell cut, nothing else: a stray pixel taken at speed costs almost nothing, a wall costs by depth, and a crash leaves a print of the ship.
  - Gentle is judged by the speed into the surface all the way: a graze scrapes off only that and slides on (130 px/s at 70 degrees from head-on costs about 4). A crash thuds and shakes once, then dust and grinding.
  - In a match ships fly over the ground as it was when the step began; what each cut goes once all have moved, and two that cut the same cells both pay. So seats and sides don't matter.
  - The engine pushing at dirt always digs, so a ship with fuel is never held fast: a crawl of about 30 px/s, and about 39 px of tunnel on a full shield. Backing out is free; turning in there carves more.
  - Once it has dug, and until it is well clear of dirt, dirt counts only where the outline touches it (`sim/print.ts`); shots, other ships, rock and metal go by the circle. A live ship never has rock or metal inside its circle, and has no dirt inside its circle or else none inside its outline.
  - Rock, metal and pads bounce and hurt it, also where it touches them and dirt at once. The gun is the better digger.
- **Explosions throw fragments** (a lost ship, a turret, a bomb; not bullets). They are part of the sim: each digs a tiny ragged pit where it lands in dirt, rock and steel stop it, and it falls through the slab of a pad, so a bare girder lets it past. They hurt nobody. Pits are small enough that flat ground can still be landed on, and a test holds that.
- Turrets fire the same kind of shot: a miss digs the same hole, so they wear the cave away too. A shot flies out from its own wall, so a turret does not undermine itself (it can undermine another).
- Gun: quick, light, and each shot digs a hole just wider than the ship, so you can tunnel. Bomb: few, falls under gravity, digs a big hole. No bombs while landed: they would only hurt you.
- A ship that comes to rest on its side on good ground rights itself, slowly, and is then landed.
- The engine must be off to land. A soft touch under power costs nothing, unless the engine points into dirt.
- **Stranded ships are lost,** solo and duel alike: no fuel, at rest, and not on a pad that can refuel you, for 2.5 seconds. In a duel the other player scores, as for any loss. A duel is decided after everything in a step has happened; if both reach the target together it is a draw.
- **A low bomb hurts its owner.** It can't hit you directly for the first 0.3 seconds, but its blast still reaches you.
- Rock and metal can't be destroyed; dirt can. Tools for the player: shortcuts, cover removed from turrets.
- **Teams.** A duel is one against one or two against two; seats 0 and 2 are the left team, 1 and 3 the right. The score is the team's: a ship lost, however it was lost, is a point for the other. First to 5, or 10 with four ships; level at the target in the same step is a draw. A team's two ships share its pad and start side by side. Bullets pass through a team-mate; bomb blasts hurt everyone near. A player who leaves is out for good and scores nobody a point.
- **Nobody goes first.** Each step runs in phases: all ships move over the same ground, then crash holes and damage, then collisions between every pair, then all shots find their hits, and only then damage, digging, turrets and fragments. Exact ties (nearest pod or turret target) take turns by tick.
- The numbers that tune the game are in `src/game/config.ts`; those that matter to one file only sit in that file.
- What the originals did, with numbers from the Gravity Force 2 source: [docs/research/gravity-force.md](docs/research/gravity-force.md). We take rules and proportions from it, never code or artwork.

## 5. Controls
| | Solo keyboard | Duel player 1 (shelved) | Duel player 2 (shelved) |
|---|---|---|---|
| Turn | A/D or Left/Right | A/D | Left/Right |
| Thrust | W or Up | W | Up |
| Fire | Space | Space or F | Enter or `/` |
| Bomb | S, Down or Shift | S | Down |

The menu button in the corner, Escape or P opens a small menu over the cave, which stays in sight: frozen in single player, going on in an online match. R restarts from it and from the end screens. Everything works from the keyboard alone, with no trackpad. In every menu a red arrow marks one line: Up/Down or W/S move it (the mouse and a finger take it too) and Enter or Space takes that line. W and S share a finger, so thrust and bomb together is what Shift is for.

**Back during play works the menu.** Android's back gesture starts within a finger's width of the edges, where the pads are, so while a game is on the browser's Back opens the in-game menu (solo pauses; an online match goes on) and, with the menu open, closes it, as Escape does. It is the router's blocker on history steps only (`useBackGuard.ts`): a reload or closing the tab asks nothing. A page opened straight from a link gets a second copy of its history entry when play starts, or there would be nothing to come back from. Everywhere else, the end screens included, Back does what it always did. The Leave and Quit lines walk the history back to where they lead (`history.ts`), so that Back from there never returns to a game that is over. On Android in full screen the first Back only leaves full screen.

**An end screen waits for the hands to rest.** It appears where the thumbs are, so no line takes a touch, click or key until nothing has been held or pressed for 0.7 s, and it has been up for 0.6 s (`quiet.ts`, solo and online alike). Someone who keeps tapping keeps it shut; someone who is not touching never waits longer than that.

**Touch has two schemes,** the second in a left and a right version, chosen in a setting, until a real phone tells us which one wins:
- **Buttons (default):** left thumb has two turn zones; right thumb has a pad with FIRE above, BURN below and a strip between that does both, so the thumb rolls. BOMB sits up and to the left. Turning never starts the engine, which matters when landing.
- **Stick:** a floating stick points the nose, and pushing it further thrusts. The other thumb has FIRE and BOMB. The stick can be on the left or the right. Quicker to learn, but turning without burning is a narrow band.

Whichever way the phone is held, the gauges sit at the very bottom and the controls lie over the cave just above them, see-through, so that the cave gets the whole screen. The camera may go past the bottom of a map so that the ground there clears the controls.

## 6. Levels
Levels are text (`src/game/levels/`), one character per 16x16 tile, which keeps them easy to edit by hand, review in a diff and, later, write from an editor.

**Soft ground is organic, built things are square** (after Gravity Power). Nearly all ground is dirt, rounded and diggable. Whatever can't be destroyed looks constructed: square blocks, beams, girders. A player can tell at a glance what a shot will do. Since a gun can tunnel through dirt, beams are what stop one straight tunnel from solving a level.

| Char | Meaning |
|---|---|
| `#` | rock: an exact square block, never roughened. The outer border must be `#` |
| `+` | dirt: blurred into rounded blobs that fill into any block they touch; stray specks are tidied away |
| `.` | empty |
| `=` | home pad, a horizontal run of at least 3 (solo: player 1's). The pad surface is the top of the tile |
| `-` | neutral pad, anyone may refuel |
| `1` `2` | duel pads: a run of the owner's digit instead of `=` |
| `T` | turret; attaches to the solid neighbour, preferring the floor, then ceiling, then sides |
| `o` | pod |

A pad over empty tiles is a thin girder, best held by a block at one end; over ground it has that ground beneath it. Ships start resting at the middle of their own pad. Contours get seeded noise, much less of it on floors, so flat floor in the text is ground you can land on. Pads, turret mounts and pods stay exactly where they were written. A level's `theme` (`alien`, the default, `arctic` or `meadow`) only changes how it is painted.

**Green Hollow comes first** (56 by 130 tiles): a map for learning to fly and to look about. Loose land of odd shapes, with ways round both sides of most of it: hooks, hanging lumps, and a great old hill with an arch through it as the landmark. The three pods lie in three kinds of place: on a little island in sight of the pad, in a side cave under an overhang west of the hill, and in a hollow at the bottom, reached over a thin bank of earth or by shooting through it. No guns, wide openings, soft ground wherever a ship is likely to bump. It is too tall for one tank there and back, so a fuel tray near each end of the long way down teaches refuelling. It shares nothing with any arena, and has its own id so that times set on the old first map do not count.

**First Descent is tall** (48 by 132 tiles), after the upright maps of Gravity Power: you fall in and climb home with the weight. Nearly all of it is soil, with big islands to fly round and passages about 8 to 14 tiles wide; steel is kept for what has a job (short supports, turret mounts, thin beams buried in soil that stop a straight tunnel). Two fuel pads, about a third and two thirds down, make the climbs fair. The top third has no guns. The lower one watches the second fuel pad, so leaving it alive is costly.

**The Watchtower** is the hardest, the same size: towers of snow with guns on their heads, shafts between them, and cross passages, open or plugged, so that you choose between a watched way round and a slow dug one. Four pods, two fuel pads.

**Arenas** (`arenas.ts`, found with `findArena`; online only) are big: 48 to 64 tiles wide and 96 to 150 tall, where an upright phone shows 24 by about 52. The originals were as large as their machine allowed; we are not bound by that, and tall suits a phone. The cap is 255 rows, since the cave is painted on one canvas and some phones allow no side over 4096 px. A step, a rollback and what a joining player is sent cost about the same on any size; only loading grows with the area.

**Rules for a big map.**

- A chain of places, each a screen or two, joined by two ways or more at most heights, so that there are loops to chase and escape round. Each kind of place (a side cave with one mouth, a chimney beside a wide shaft, a shelf across most of the width, a sealed chamber, columns that nearly meet) comes only once or twice in a map. Bigger must not mean emptier, or more of the same.
- Finding the other player is part of the game: the arrow gives a direction, not the way. So give cover, blind corners, side pockets and places to double back.
- Every obstacle has a job: to block a sight line, narrow a passage, give cover or force a choice.
- Soft ground is the mass to fly round or cut; short cuts are at a few chosen places. Rock decides where you can dig: without it a soft wall is no wall. It is painted even when buried, so nobody finds it by surprise.
- Pads stand on girders tucked beside a wall or under cover. A fuel pad is within a third of a tank or so of every base.
- Nobody can be shot on their own pad from anywhere a ship can rest.
- No slit or pocket too thin for a ship opens onto the flying space.
- Guns (none on Dust Up) stand on rock and cover one approach to a cave, a passage or a crate, with another way out of their sight. None can see a ship on a pad of its own side or lifting off it, and the two sides are dealt the same distances.

**Only Dust Up is a mirror image,** pixel for pixel (`mirror: true`), as it was asked for. A copy is fair but dull to read, so the other two with level pads keep the pads mirrored, and vary the walls, ledges and soft places a little.

- **The Bowl** (`the-bowl-duel`, first and the default, 64 by 140): a great bell of snow hangs over a bowl, with rock at its heart and two soft necks. A gallery each side of it has a side cave with fuel, watched by a gun on a girder. The bases are at the outer walls; under the tip an open hall round an island with a fuel pad, between columns that hide a fuel tray behind each.
- **Dust Up** (48 by 96, the quick one): slanting walls. A wall leans out over each base and sweeps in under the middle fuel pad, rock beside the base and a soft place above and below its block; two arms make a V into the round heart; crossed strokes of soft ground with rock in them flank the lower island. No straight way through, though the open way is only about 1.8 times the straight line. No guns.
- **Snow Wall** (63 by 116): one great wall from the sky hall to the floor, with the bases at its foot. Short pieces of rock fill about a third of its height, with snow between, so there are many places to break through, low down too; one piece stands level with the pads, so no single hole gives a shot from one at the other. Or go over the top, where a fuel pad sits on the crown. Each shaft has a side cave with fuel, a girder, a chimney with a gun beside the wide way, and a shelf with a sealed chamber.
- **Eyrie** (60 by 150): a high nest on a tower, and a low one under the arch the tower stands on. A gun on the outer face of each leg looks across the side passage there, with a rock in the eastern one and the lobe of ground in the western one to get behind. It is not a mirror image in any part: what makes it even is the layout alone, with no rule or bonus for either side. It is checked with the computer opponent playing both sides, which cannot dig, so that says nothing about players who do.

**Measured** with the computer opponent playing both sides, 60 matches a map (20 on Dust Up), seats swapped every other one: each base of the four took 47 to 51% of the points, give or take 6. A match lasts 6 to 8 minutes, and the two first see each other after about 20 seconds. The bot does not dig its way through walls, so this says nothing yet about short cuts.

**Weapon crates.** A level may list `crates`: one or two spots (three on the tallest) for the special weapons to come. They are compiled to pixels and carried on the level, but not drawn, and nothing uses them. A spot costs something to reach (in a hollow, under the floor, out of the way), and each base is about as far from its nearest one.

**Views.** A phone on its side shows the whole width of a 48 tile map and one held upright half of it; the sizes are fixed numbers (`VIEW` in `config.ts`), so the ship is the same size on every map. A wide window rounds the scale up where rounding down would leave a small picture between broad walls. The touch controls lie over the foot of the view, so the camera may go past the bottom of a map by a quarter of the view height above 220 px, at most 140 px: a lot on an upright phone, little on its side or on a laptop. Keep the floor a few tiles above the bottom of the map. The ship is drawn a little above the middle, to show more of the ground below and to stay clear of the thumbs. Where a map is narrower than the view, the border rock carries on.

## 7. Technology
- **Own simulation, no engine.** The first prototype used Phaser with Matter physics. Destructible, pixel-exact caves are awkward in a polygon physics engine, and the engine was most of a 1.7 MB bundle. The sim here is one circle per ship against a grid of bytes.
- **Pure, fixed-step sim** (`src/game/sim/`): no DOM, no clock, no `Math.random`. Same inputs, same result, in every browser: engines differ in the last digit of `Math.sin` and friends, so the sim and level compiler use their own (`sim/math.ts`, held by a lint rule). That makes it testable in Node and lets online play send only buttons.
- **Rewinding** (`sim/snapshot.ts`): a save is everything but the grid; the cells dug are listed so that they can be put back, and hashed as they go.
- **Another phone is not taken on trust** (`netplay/repairIn.ts`, `snapshotCheck.ts`): its world is taken only to mend a mismatch seen here, and only if the game could have made it. It may spoil a match, never freeze a page or hand out a result.
- **Nothing runs while nothing changes.** Phones heat up and drain on work that shows nothing, so:
  - Solo, behind the briefing, pause and end screens, the game loop draws once and sleeps. It is woken by a change of phase or of size, by the page being shown again, and no otherwise.
  - At most 60 frames are drawn a second, spread evenly on faster screens (`createLimiter` in `loop.ts`, for solo and online alike; netplay sends on every frame it gets). Fewer callbacks are fine: the steps stay at 60, which covers iPhone's Low Power Mode and Chrome's Energy Saver. No browser tells a page that either is on, so there is no setting for it.
  - No endless CSS animation on a still page: the menu arrow nudges a few times, warnings flash only while play goes on in sight.
  - Sound is suspended when paused, muted, hidden or over.
  - A restart keeps the painted cave and puts back only what was dug; canvases are freed when a game is left.
  - Online the match goes on behind its menu, so it keeps drawing; behind its end screen it runs on a slow timer.
- **Canvas 2D** (`src/game/render/`): the world is drawn into a low-resolution canvas and scaled up by a whole number, for chunky Amiga pixels and low cost on phones.
- **React** only for pages, menus and overlays. The game loop runs outside React; never set React state per frame.
- **Sound** is synthesised with Web Audio; no audio files.
- **Debug log** (`src/log/`), to find out what happened on a phone we can't see. A ring of 300 entries or 60 KB for each run of the page, this run and the two before it, saved as it grows so that it is there after the page is killed: at once for what matters, within a second for what comes often, never per frame. It goes to `localStorage`, else `sessionStorage`, else `window.name`, else memory only; the report says which, whether an earlier run was found, whether it ended with `pagehide` or without warning, and whether the build changed (an update reloads the page in the Claude viewer). Each change of page says how it came about (a Back is `POP`), and a Back stopped during play is noted. If the title screen is where a run starts, and the run before stopped less than two minutes earlier with a game on, the title says in one small line that the page was reloaded, and whether there is a new version; it goes when a game is started. That is read from the saved log, with no marker of its own. It is watched from outside (`page.ts`, `solo.ts`, `online.ts`, and counters in `counts.ts` where things are made and disposed of); the sim knows nothing of it. It holds no addresses, ids, names or game codes (`scrub.ts`), and nothing leaves the phone unless "Share log" is pressed (title screen, and the "Something went wrong" page). Sharing falls from file to text to clipboard to download to a box to copy from by hand. Menus in the game don't have it: they stay lean.
- **Full screen** (`src/pages/fullscreen.ts`) is a remembered choice, off by default, on the title screen and in the in-game menu only, entered on the tap that starts play; if the browser takes it away the game pauses (an online match goes on). iPhone allows it for videos only, so there the same line says how to add the game to the Home Screen (manifest and icons in `public/`, no service worker). The orientation is never locked.
- **Content-Security-Policy** (`scripts/csp.ts`): a meta tag added to the built page only, as the dev server needs inline scripts. Scripts and styles come from the site's own files (no `'unsafe-inline'`, no `eval`), and the only other host is PeerJS's matchmaking server, `0.peerjs.com`; another broker means another `connect-src`. A meta tag can't forbid framing (`frame-ancestors`) and GitHub Pages sets no headers, so framing is left open. Browsers don't hold WebRTC to `connect-src`. `CSP=off npm run build` leaves the tag out, for a build that puts everything into one file. The `?debug` console (eruda) can't run under the policy and is not loaded there.
- **CI security** checks, and how to bump their pinned tools: [docs/ci-security.md](docs/ci-security.md).
- `types.ts` is the contract between the parts; events flow one way, from sim to renderer and sound.
- **The bot** (`src/game/bot.ts`, with `botRoute.ts`) is for trying a match alone, offered to a 1v1 host with a free seat. It is meant to be a little worse than a new player: slow to react, with about three seconds between bursts, so that there is time to get away or shoot back; a ship on its own pad often outlasts it. It flies at under half speed. It judges what is ahead by what hitting it would cost: rock and thick dirt it brakes for, coming close only when slow enough for a touch to be free; dirt under 5 px (crumbs after a fight) it flies straight through. Left sitting on a speck, it hops off. It finds its way on a coarse grid over the cave as it is now, where a speck does not close a cell and no route goes through a wall, soft or hard, and a step into a gun's sight costs as much as four elsewhere, so that it takes cover or the other way round where it reasonably can. In a gun's sight it picks no spot to fly to and does not hang about. It leaves guns standing on purpose: shooting them all down took them out of the game. It shoots in bursts with an aiming error that grows with the target's speed, while it sees its enemy it flies from spot to spot near it (chosen from its own luck, with sight of the enemy and a clear way there; a new one on arriving, after each burst or every few seconds), so that it circles, swoops and changes sides, keeps well above a ship that sits and fires long at it (a pad mends it), when low it makes for the nearest pad that serves it, its own side's or a neutral one, and never bombs. It is pure and takes its luck from the world.
  - It plays as an ordinary guest with its own room and match (`pages/online/botPlayer.ts`), joined to the host's room by an in-memory link with 40 ms one way, jitter and a little loss (`net/local.ts`), so rollback, rematch and map changes are all real. Its match has no sound and leaves the page alone, and the host's frames drive it. A hidden page stops both and the match waits; it is not given up, as nobody else is kept waiting. The menu does not pause a bot game: it goes on as against a person, by decision, so don't "optimise" that away.
  - When matchmaking can't be reached, "Play against a bot" on the problem screen opens a room that nobody else can join.

## 8. Look
Retro and flat, in the manner of the Amiga originals, closest to Gravity Power (studied for style only; every pixel here is our own). Few colours, flat areas, black space with a few stars, 1px world pixels. No gradients, glow, soft light, transparency or parallax in the game world.

- **One palette** of at most 32 colours in `src/game/render/palette.ts`; every world pixel comes from it, and a test holds the renderer to that.
- **Soft ground against built things** must be unmistakable at a glance.
  - Dirt (diggable) is one organic material per world: a small repeating 16x16 texture in tones of one hue, with a lighter rim 2px deep along its whole contour and a dark seam where it meets blocks. A fresh crater gets the same rim.
  - Rock and metal (indestructible) are built: blue cut blocks on the 16px grid, lit from the top left; metal is a cross-braced, riveted plate.
- **Themes** (`themes.ts`, chosen by `theme` in the level): a ground texture, its four tones, what stands on flat ground and what hangs from ceilings. `alien` (default) is red bubbly ground with small palms and drips; `arctic` is pale lilac speckled snow with snowy firs and icicles. `meadow` is speckled red-brown earth with flat-crowned trees, grey where the others are blue: rock is laid as bricks, with long stones where a wall ends, and pads are pale steel.
  - Its grass lies on earth that faced up, and ragged roots hang under ceilings, both painted into the terrain, so they cost nothing per frame. They grow only in the cave as it was made (`born` in `paint.ts`): a crater shows bare earth, and a column of grass dies when its surface is dug.
  - Ground to land on keeps the yellow line with a dark seam, and no blades stand above it, so it reads against the ragged green of a slope. Decorations are placed deterministically, have no collision, and go when their ground is dug (`decor.ts`).
- **Landable ground** carries a 1px yellow line, with a 1px dark seam under it on dirt so that it stands clear of the rim.
- **Ship:** a small triangle, nose up, with a notch in its base so that the two rear corners read as legs, `LANDING.legSpan` apart. A black edge above and beside sets it off from bright ground. Player 1 is white and grey with a cyan canopy and nose; player 2 is orange with a white nose. 32 headings from five hand-drawn ones (`shipArt.ts`), mirrored and turned.
- **Objects:** a pad is a girder (double blue rail with zigzag bracing, struts beneath, a post at each end with a lamp in the owner's colour), painted only on cells that really are solid. Turrets are a barrel on a swivel on a blue block. Pods are small outlined crates with a blinking core. Explosions are flat discs and rings stepping white, yellow, orange, red, with square debris in the colours of what was hit.
- **Screens:** the title screen has the ways to play (Single player, Host game, Join game) and then the settings. Single player leads to a list of maps, with best times once there are any. Leaving a map goes back to that list, and Escape there goes back to the title.
- **Online screens** (`src/pages/online/`): reached by "Host game" and "Join game" on the title screen. Two players first; 2 against 2 is behind `OFFER_TEAMS` (`pages/offer.ts`). "Host game" opens a room at once; a reload, an address or the back button only asks. No connection to the other player is made before each has read that the other phone can see their address: in small print in the host's waiting room, and on the page where the guest presses Join. "Check this phone" is linked from the code page. **Maps:** the host chooses from the arenas (`The Bowl`, `Dust Up`, `Snow Wall`, `Eyrie`), alone or not, from the "Map:" line of the waiting room; after a match, "Change map" takes both back there. The guest sees the name, stays ready through a change, and the last choice is remembered for the next room. A phone that is told of a map it lacks leaves and asks for a reload. One room at a time, held outside React (`currentRoom.ts`) from lobby to match; leaving those pages, by the back button too, leaves it. The pages and PeerJS are fetched only when first opened.
- **An online match** (`src/game/online/`) is the solo game seen by one player: one view of your own ship at the solo scale whichever seat you have, "YOU" over it at the start, an arrow to the other ship, the solo gauges and controls, and the score "You 3 - 2 Them" at the top (first to 5). A lost ship's view stays at the wreck. Sound is heard from your ship. There is no pause: behind the menu the game goes on, with your ship idle. 'Play again' is pressed once by each, then the next match starts by itself (the wishes travel as the room's own messages). A wait is only mentioned after half a second. A phone hidden for 10 s leaves the match, so that nobody waits for it; the screen is kept awake meanwhile. `#/check` ("Check this phone") plays the known matches of `sim/known.ts` to show that this browser computes what the others do. For development, `gravity-web:lag` = `100,40,5` gives a bad link (`devOnly.ts`).
  - **Sparing the battery.** An end screen is opaque, so behind it nothing is drawn; after 2 s the sound is suspended and the match runs four times a second on a timer (not at all on a hidden page), and after a minute the screen may go dark. Packets go with every frame for a moment after a button changes, and on a round trip over 200 ms; otherwise half as often, as the others already guess that a button is held; two a second once it is over, the last buttons having gone by the reliable message. A bot game compiles the map once and copies its ground for the second match.
- **HUD and menus:** a flat steel gauge strip under the cave, thin bars in one colour each, a big yellow number for ships left (kills in a duel). Menus are black with a faint emblem, one bright colour per line and a red arrow. Headings and labels use our own pixel font (`src/pages/pixelFont.ts`), built in code; longer text stays monospace. Touch controls are black with 1px borders.

## 9. Milestones
- **M1 (now):** one mission, start to finish, that is worth replaying (owner's call: a single playable loop first). It has to prove four things: digging through scenery, collision damage, landing on pads and open ground, and controls on a laptop and in a phone browser. The local duel, more missions and further sound work wait.
- **M2:** feel, tuned on real phones and by playing: gravity, thrust, touch stick, difficulty.
- **M3:** level editor in the browser, sharing levels by link.
- **M4:** online duel (WebRTC, built on Two Beat's research and documentation for WebRTC, PeerJS and TURN; don't repeat that research here).
