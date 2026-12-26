# Gravity Force research (compiled 2026-12-26)

## How this was gathered (read first)
- Page fetching failed for every non-GitHub host tried (not in the session's allowed network domains):
  en.wikipedia.org, www.lysator.liu.se, amiga.abime.net, www.mobygames.com, www.lemonamiga.com, gamesnostalgia.com.
  Allow these (plus amr.abime.net, www.kultboy.com, swabbleflange.blogspot.com, www.amigapd.com) to read them.
  No "web-fetch" agent type was available; WebFetch was used directly.
- Web claims below come from WebSearch result summaries, NOT from reading the page. Treat them as weak.
- GF2 rules come from reading the released source on GitHub (strong). No code was copied into the project.

Labels: CONFIRMED (source code, or 2+ independent sources) / SINGLE / MEMORY / NOT FOUND.

## Sources
- SRC = GF2 source, mirror: https://github.com/videogamepreservation/gravityforce2 (commit 647b7a1).
  code/GFap.S (game; routines check_land, kolla_land, check_collision, check_coll, styr, check_x, check_y, fix_air),
  code/menyer.S (in-game help texts), gfx/fuelammo.dat. This build identifies itself as "Gravity Power v1.20 950406".
- WP https://en.wikipedia.org/wiki/Gravity_Force
- DZ https://www.dazeland.com/en/Amiga/Gravity_Force.html
- OR https://openretro.org/game/27279c20-fc72-52df-b034-4206590e22bf
- MB https://muzboz.blogspot.com/2012/03/gravity-force.html
- EAB https://eab.abime.net/showthread.php?t=25715&page=3
- LA https://www.lemonamiga.com/game/gravity-force
- APD https://www.amigapd.com/july-2011-reviews-by-amigapd.html
- MG1 https://www.mobygames.com/game/8100/gravity-force/ (original)
- MG2 https://www.mobygames.com/game/39213/gravity-force/ (NOT the original: a 2000 remake by Jens Hassler)
- KB https://www.kultboy.com/testbericht-uebersicht/606/
- PY https://www.pyra-handheld.com/boards/threads/gravity-force.64807/page-2
- LA2 https://www.lemonamiga.com/game/gravity-force-2
- DM https://amr.abime.net/review_33093
- AF https://www.amigafuture.de/app.php/kb/viewarticle?a=2737

## Licence and maps (checked 2026-12-26)
- Gravity Force 2 source, screenshots and the game itself (v1.10, v1.20): CC BY-SA 4.0. From search summaries of the
  authors' homepage and Wikipedia, not from opening those pages; no licence file was found in the GitHub mirror.
  Released in 2008 without a licence, clarified in 2017. Fan-made levels are not covered as far as we know.
- CC BY-SA is share-alike: anything adapted from it needs credit and the same licence. This project is MIT, so such
  files would have to be kept apart and labelled. We use facts only, which needs neither.
- Maps in the mirror: gfx/iffbanor.lha holds two race tracks as Amiga pictures (Race0, and TwoPlrRace0 in four parts).
  No ready game levels (.GFB) found. The playable ones ship with the game disks.

## Gravity Force (1989)
- Stephan Wenzler, published by Kingsoft, Amiga. CONFIRMED (OR, https://amiga.abime.net/games/view/gravity-force). Lemon spells it "Stephen".
- Loop: fly a small ship through cave mazes, collect cargo containers, bring them back to base. CONFIRMED (OR, MB).
  49 solo mazes; password every 5 levels; cheat code RND. SINGLE (DZ).
  Also Race, Two Pilot Race, Dogfight modes. SINGLE (OR).
- Second by second: rotate, pulse the one thruster against gravity, shoot, pick up, return. CONFIRMED in outline (DZ, OR).
- Controls: joystick left/right rotate, UP fires, FIRE BUTTON thrusts. SINGLE for GF1 (DZ); CONFIRMED for GF2 (SRC).
  Keyboard: LAlt/LAmiga rotate, RShift thrust, Return fire. SINGLE (EAB; may be the WHDLoad install, not the game).
- Flight: gravity + inertia; ship turns, thrusts along nose. CONFIRMED (WP, DZ). Numbers: NOT FOUND.
  Cargo weighs the ship down and costs more fuel. SINGLE (a MobyGames screenshot caption, MG1 or MG2 unclear; a
  second search found no support).
- Collision: hitting cave walls destroys the ship. SINGLE (WP). Conflict: a fan says the original is "a little
  more forgiving than most" on landing (PY). Shield in GF1: NOT FOUND.
- Ship vs ship: NOT FOUND.
- Landing: base is where cargo returns (MB). Speed/angle limits, refuel/repair on landing: NOT FOUND.
- Destructible scenery: NOT FOUND for GF1. WP says destroyable walls were new in GF2, implying none in GF1. SINGLE.
  A forum post mentions crashing on the debris of destroyed green tanks (PY). SINGLE.
- Fuel is limited; thrust sparingly. SINGLE (APD, partly about Thrust). Lives, time limit, scoring: NOT FOUND.
- Hazards: robots (DZ); moving ships, tanks, wall turrets (player recollection, forum). SINGLE.
- Scrolling: multi-directional (OR/LA genre tag "Multi-Scrolling"). View size, ship size, HUD: NOT FOUND.
- Reception: ASM 1989 75/100, Power Play 1989 72/100 (SINGLE, WP; KB columns are ambiguous). MobyGames critics
  73% from 3 (SINGLE, attribution between MG1/MG2 unclear). Lemon users about 8.2 (LA).
  Praise: "Gravity-Force gets something right that other games don't: controls." (LA)
  Complaint/difficulty: "any mistake leads to a crash which means time loss" (LA); solo "a bit repetitive" (DZ).
  Two-player is the remembered strength (DZ, MB, APD). CONFIRMED.

## Gravity Force 2 / Gravity Power (from SRC unless noted)
Units: 50 frames/s (PAL; main loop waits for the raster once per frame). Speeds 16.16 px/frame. Level 336 x 1008 px,
4 bitplanes. Pixel values below are converted to per-second.

- Authors Jens Andersson, Jan Kronqvist, 1994; source CC BY-SA (SINGLE, lysator page via search:
  https://www.lysator.liu.se/~jensa/gf2). Made with Wenzler's permission (WP).
- Modes (in-game help text, `code/menyer.S`): duel; race, added "to make it possible to play on your own", for one or
  two players: numbered gates in order, 3 laps, 20 s penalty per death, records saved, and marked "Unfair" if the
  settings were changed; tournament, a league of duels for up to 8 players, 3 points a win and 1 a draw.
- Goal: "kill the other player". Solo play is Race levels (numbered gates, 3 laps, 20 s death penalty). No solo
  cargo missions in this build. CONFLICT: a search summary of WP says GF2 added single-player missions.
- Controls: left/right rotate; up/space/joy up fire; down held about 0.3 s = special weapon; Shift/Return/fire = thrust.
- Turning: 32 headings (11.25 deg), one step per 2 frames: 1.28 s per turn, about 4.9 rad/s. No angular momentum.
- Gravity: about 29 px/s^2 while falling, 39 while rising. Thrust: about 112 px/s^2 (2.9-3.8 x gravity).
- Drag: horizontal loses about 0.93% per frame (about 37% per second); vertical none at default.
- Speed caps: 87.5 px/s sideways and up, 137 px/s down. Gravity stops adding at 75 px/s fall.
- Water: slows and floats the ship (gravity reversed); upside-down landing on ceilings is allowed.
- Cargo: none. Pickup pods instead: fuel, ammo, shield, weapon, extra life (max 9).
- Shield: 28 units. Each frame the ship overlaps terrain: -4 units and -1/8 of velocity; on hard material speed is
  also halved. Death on the 8th such frame from full. Soft terrain under the ship is erased, so a glance costs one
  hit and ploughing deeper costs more. Damage is therefore roughly proportional to how far you plough, not to a
  speed formula.
- Ship vs ship: menu choice of both explode / tackle (damage) / bounce (swap velocities). Default not determined.
- Landing test: heading within one step of upright (+-11.25 deg); a 6 px wide solid span directly below the ship
  (13 px below its top); downward speed under 25 px/s. Sideways speed is not tested and is zeroed.
  Too fast (but otherwise valid): bounce at half vertical speed reversed, half sideways, NO shield loss.
- Landing anywhere solid works. A base is a particular palette colour (in the indestructible plane); only there do
  you get service. No owner check, so either player can use any base. Landed with no thrust, the ship levels itself.
  If the ground is shot away the test fails and the ship falls.
- Base service: fuel full in 3 s, gun ammo 1.5 s, special ammo about 2.5 s, shield 0 to full about 15 s.
- Destruction: ship contact, explosions and (by setting) shots erase soft terrain; hard plane survives. Level bitmap
  is changed in place, so it persists for the round. "No-Effect shots" and "Exploding shots" are options. Bomb blasts
  are footprint up to about 48x27 px (ship about 16 px); bullet chips about 4 px high. Footprints inferred from blit sizes.
- Weapons: cannon (reload 5 frames), about 234 bullets; specials: free-fall bomb (about 6), missile, guided missile,
  16-way burst, rear cannon, remote bomb, airburst bomb, mines. Blast pressure pushes and damages ships.
  The guided missile followed the other player by itself once it got close enough (the owner's memory of playing it).
  It was asked for by Amiga Power, and was almost too deadly (developer interview, seen as a search
  summary: https://www.amigapd.com/interview-jens-andersson--jan-kronquist.html).
- Fuel: 37.5 s of thrust. Lives: 5. Respawn about 1.2 s at start with all tanks full.
- Hazards: target-seeking cannons (some indestructible), magnets (indestructible), hidden mines, water.
- View: split screen; level is barely wider than the screen, so scrolling is essentially vertical. HUD: bars for
  shield, cannon heat, fuel (flashes when low), ammo, special ammo; lives.
- Score/time/passwords: kills, race lap times, tournament; no passwords seen.
- GP's help text says its defaults are "not the same as the standard Gravity-Force settings"; GF1 shots have no
  weight; GF1's cannon was semi-automatic ("Standard GF Cannon. Shake!").
- Reception: C&VG 85 (SINGLE, ratings database via search), Amiga Future 85% (AF), Datormagazin 4/5 (DM),
  "Great 2 player fun, even though it's relatively simple stuff" (LA2).

## Thrust / Gravity Power
- Thrust (1986): pod on a rigid tow bar that swings; shield burns fuel (https://en.wikipedia.org/wiki/Thrust_(video_game)).
  GF1 carries boxes instead and adds two-player (APD).
- Gravity Power (1995): enhanced GF2 on Amiga Power #50 cover disk (WP; SRC).

## What this means for our game (by importance)
1. Soften the failed landing. Our touchdown is free at speed 60 but at 61 the hit is scored from IMPACT.safeSpeed 38,
   about 17 shield (sim/move.ts, sim/ship.ts). GF2 bounces a too-fast but upright touchdown for free. Bounce with
   no or ramped damage (charge from LANDING.maxSpeed when upright over flat ground).
2. Keep land-anywhere, service on pads only, ship drops when ground is dug, indestructible pads. This matches GF2
   almost exactly. Keep LANDING.maxAngle 0.5 (GF2 0.2 rad) and the two-foot slope test; phones need the slack.
3. Slow and damp flight: SHIP.maxSpeed 230 is far above GF2's 88-137; try 140. Try SHIP.drag 0.25 (GF2 about 0.46/s
   sideways). Keep GRAVITY 42, thrust 130, turnRate 4.4: all close to GF2.
4. Keep destructible dirt persistent; it is the GF2 inheritance, not GF1's. Consider CRASH.minSpeed 90 -> about 60 so
   scrapes visibly dig (GF2's ship digs on any contact).
5. Keep the shield (GF1 reportedly one-touch; GF2 has a shield). Tune so a few moderate hits kill, not dozens.
6. Keep Up = thrust, Space = fire for laptop, a departure from the original (up = fire, button = thrust) that is
   wise for new players; add the old layout as an option (Shift/Enter = thrust), which means Shift should not be bomb.
7. Keep pods with SHIP.podMass 0.25 and return-to-pad: this is GF1's loop. Show the weight clearly. Cargo effect
   rests on one weak source.
8. Keep fuel 45 s and quick PAD_SERVICE (GF2 fuel 37.5 s, 3 s refill). Repair could be slower (GF2 15 s) once
   there is pressure; not for M1. Skip passwords; remember progress and best time locally.
