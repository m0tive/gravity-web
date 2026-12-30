# Online play: plan

Marks used below: **[M]** measured now, **[D]** read in documentation or code, **[A]** assumed, not checked.

## 0. What is being built first

These decisions came after the plan below and win where they differ.

- **Two players (1v1) first.** It is what the first version offers and what gets tried on real phones. The sim, rooms and rollback also handle 2v2, which is the same thing with four seats; the menu offers it once 1v1 has proved itself.
- **Screens.** The title screen has Single player, Host game and Join game; there is no page in between. Host game opens the room at once. The host picks the map in the waiting room (The Bowl or Dust Up), with or without a guest, and changes it between matches with "Change map". A `level` message tells the guests; `welcome` tells a newcomer; `start` is what counts.
- **A bot to test against.** A host alone in the waiting room can add one. It is a real guest in the same page over an in-memory link, so the whole protocol is exercised. See DESIGN.md §7.
- **No relay and no server of our own for now.** Phones meet through the public PeerJS broker, for the introduction only, then connect straight to each other. Some pairs of networks won't connect; the game says so and suggests a hotspot or mobile data. The list of connection servers sits in one place (`src/net/ice.ts`), so a relay can be added later.
- When two guests can't reach each other but both reach the host, the host passes their inputs on.
- Without our own server, "full" is answered by the host's page, and a wrong and an expired code get the same message. Rejoining is not in the first version: a player who is gone too long is out, and the match carries on without them.
- **The game data runs on its own channel** (`ordered: false, maxRetransmits: 0`) beside PeerJS's reliable one.
- **Never ask for the microphone** in the game. The one exception is a button in the throwaway connection test (`#/netlab`), as an experiment only.

### Rules of 2v2

- Seats 0 and 2 are the left team, 1 and 3 the right. A 1v1 uses seats 0 and 1.
- The score belongs to the team. A lost ship, however it was lost, is a point for the other team. First to 5 in 1v1, 10 in 2v2; level at the target in the same step is a draw.
- **Friendly fire:** a bomb blast hurts everyone near it. Bullets pass through a team-mate.
- Each team owns one long pad, which both its ships use at once.

### Who owns which files

| Part | Folder |
|---|---|
| The exact, fair sim, snapshots and hashes | `src/game/sim/` |
| Rollback: inputs, guesses, rewinding, desync checks. Pure, no network | `src/game/netplay/` |
| Rooms, codes, links between phones. Knows nothing about the game | `src/net/` |
| Screens | `src/pages/` |

### Later: watching

Not in the first version. For a TV or other large screen, and for a player who sits out a round. It builds on the 1v1 match and comes in its own pull request.

- **A watcher runs the same game from everybody's buttons** and sends none of its own. It is never waited for, so a slow TV can't hold up a match.
- **It runs about a second behind,** on certain ticks only. So it never has to rewind, plays no sounds that didn't happen, and is little use for peeking at the other player.
- **Only the host sends to it:** all players' certain buttons over the reliable channel, a few hundred bytes a second. Someone who joins in mid-match first gets the whole world (the repair snapshot, about 10 to 25 KB), then the buttons.
- **The screen:** the whole map in the middle, tall as it is, with a close view of each player beside it: one each side for 1v1, two each side for 2v2. Score and clock large enough to read from a sofa. On a phone: the whole map, or one player's view, tap to change.
- **Joining:** the same code or link. A room with a free seat offers "Play" or "Watch"; a full one or a match under way offers "Watch" instead of turning people away. Watchers don't count as players, at most four to a room.
- **Taking turns:** in the waiting room between rounds a player can step out to watch and a watcher can take the free seat.
- **The TV opens the room (second step):** it shows a big QR and code, and everyone scans it from the sofa. That needs a host without a seat, and hands the start to the players. If the TV is switched off, players linked to each other carry on.
- **To find out:** which TV browsers can make these connections and keep up. A laptop on an HDMI cable, or a cast browser tab, is the safe way.

Order: watch a 1v1 by code; join in mid-match; swap seats between rounds; the TV as host.

### Later: chat in the waiting room

Not in the first version. For talking about maps and the like before a match and between matches.

- **Quick phrases first:** a row to tap, such as "Another map?", "Dust Up?", "Ready?", "One moment", "Good game". Quick on a phone and no keyboard over the screen. Then a line to type in.
- **Where:** in the waiting room, the last few lines above the menu, with a way to open the rest. Not during a match, where nobody has a hand free. On the end screen the quick phrases only.
- **How:** over the reliable channel the room already has, straight between the phones. Nothing is kept: it is gone when the room closes. A newcomer sees only what is said from then on.
- **Care:** plain text only, never markup or live links; at most about 120 characters and a few messages in ten seconds, checked by the one who receives; a way to mute a player.
- **To settle:** who is talking. There are no names yet, only "Player 2"; a short name kept on the phone would serve the score and the watchers too.

### Later: a relay, and "Hide my address"

Friends stay on direct links, which are quickest, with the warning there is now. A relay passes the traffic on through a server in the middle, for two reasons:

- **Networks that won't connect directly.** The relay is then the fallback, tried by itself. How many need it is not known for us: a video service measured 17.7% in 2017.
- **Players who don't want the other to see their internet address.** A switch, "Hide my address: off / on", remembered on the phone, on the host and join pages. On means relay only (`iceTransportPolicy: 'relay'`). It hides your own address; the other player's stays visible to you unless they switch it on too.
- **Always on for strangers.** If the game ever matches people who don't know each other, or lists open rooms, the relay is compulsory there.

What it takes:

- **Service:** Cloudflare Realtime TURN. 1,000 GB a month free, then $0.05 per GB sent out to players (their pricing page, December 2026).
- **Data:** about 70 to 120 MB for an hour of 1v1, so roughly 8,000 hours a month free. Worked out, not measured.
- **A small server function** that keeps the secret and hands out passwords that soon run out, since a public page can't keep one. Limit how often it can be asked, or others will use up the allowance.
- **Delay:** vendors quote 20 to 80 ms more. Measure it, and check with the fairness tests that a relayed player is not at a disadvantage.
- **Also to settle:** the matchmaking service still sees addresses. With the switch on, say "hidden from the other player", not "hidden".

## 1. Decisions

| Question | Recommendation | What would change my mind |
|---|---|---|
| Network model | **Rollback.** Every phone runs the whole game, sends only its buttons, guesses the others' and quietly re-plays a few ticks when a guess was wrong. Own controls wait a fixed 2 ticks (33 ms) | Phones that can't agree tick for tick after our own maths is in: then one host decides |
| Exact maths | Replace `sin`, `cos`, `atan2`, `hypot`, `**` in the sim by our own, built from `+ - * /`, `floor` and `sqrt` | The real-phone test failing: then fixed point |
| 2v2 links | Everyone connects to everyone (6 links); the host passes inputs on for a pair that can't connect | Four phones often failing to link up |
| Meeting up | Our own small Cloudflare Worker with a room per code, not the public PeerJS broker | The owner not wanting Cloudflare: then PeerJS's broker, without rejoin or tidy "full" and "expired" |
| Relay (TURN) | Needed from the first two-phone test | Nothing: see §5 |
| Code and QR | 5 characters, link `#/join/K7TQM`, QR from `uqr` (MIT, no dependencies) | - |
| Order | Exact maths, then fair collisions, then two phones, then sharing, then 2v2 | - |

**Why not the others.** Plain lockstep needs the same exact maths, but the delay must cover the slowest packet: about 6 to 8 ticks (100 to 130 ms) on a 60 ms link **[A]**, heavy for landing a ship. A host in charge needs no exact maths, but it favours the host, must send the dug terrain, stops if the host's phone locks, and still needs rewinding for a fair hit. This sim is unusually cheap to rewind, which settles it.

## 2. What was measured

Machine: a 2.1 GHz server core. "Slow" is Chromium with its processor throttled 4 times, a rough stand-in for a mid-range phone, **not a phone**. Random pilots, not people.

| [M] | Node | Chromium, slow |
|---|---|---|
| One step, 2 ships (average, the-bowl) | 0.010 ms | 0.056 ms |
| One step, 4 ships | 0.019 ms | 0.093 ms |
| Copy the world without the grid, 2 / 4 ships | 0.001 / 0.002 ms | 0.008 / 0.009 ms |
| Copy the grid: the-bowl (0.93 M cells) / First Descent (1.62 M) | 0.03 / 0.12 ms | 0.26 / 0.75 ms |
| Hash the whole grid: same two maps | 0.8 / 1.2 ms | 13 / 21 ms |
| Re-play a 10-minute match from its inputs | 0.32 s | 1.3 s |
| Whole state after 10 minutes | 9 KB of dug cells, 1.1 KB of the rest | same |

- **Rewinding terrain:** keep a list of the cells dug and put them back; don't copy the grid. Fold each dug cell into a running hash; never hash the whole grid in play.
- **Budget:** the worst case, re-playing 12 ticks with 4 ships in every frame, is about 1.2 ms of a 16.7 ms frame on the slow setting (worked out from the table).
- **A throwaway rollback works.** 2 and 4 players in one process, up to 100 ms one way plus 40 ms jitter, 5% loss, 2% duplicates, reordering: both sides agreed on every tick, and matched a straight run of the same inputs. At 60 + 30 ms it re-played 3 ticks at a time (at most 5) and never stalled. The other ship was corrected by 0.4 px or less 95% of the time, its nose by up to 25°. Real thumbs change direction more often than these pilots, so expect more corrections.
- **Input message:** 2 bytes per tick (3 buttons, turn or a 12-bit heading). Each packet repeats recent unconfirmed ticks: about 48 bytes, sent with every frame just after a button changes and about 30 times a second otherwise (60 on a round trip over 200 ms). Chromium added 68 bytes a packet **[M]** plus about 28 for UDP and IP: at most about 70 kbit/s each way per link.
- **Two real pages over WebRTC here:** 600 of 600 messages came back on a no-retransmit channel, 1.5 ms round trip. It needed Chromium's hidden-address feature switched off.

### Browsers disagree on maths today
- 200,000 random inputs, Node (V8) against Bun (JavaScriptCore, Safari's engine): `sin` and `cos` differ on 3%, `atan2` on 18%, `hypot` on 35%, always in the last digit. `sqrt` never differed. **[M]**
- **Even Chromium 159 and Node 22, both V8, differ** in `sin`, `cos` and `atan2`. So two Chrome versions may differ too. **[M]**
- The same match in Node and Bun came apart after 3 to 123 ticks, in 12 of 12 runs. **With rough versions of our own functions: identical for 12 runs of 6,000 ticks, terrain included.** **[M]**
- The language standard allows this for all of these and for `**`, but not for `sqrt`. **[D]** Firefox and WebKit are not on this machine. Bun on Linux is not Safari on an iPhone. The owner's phones must settle it (§4, test 9).

| Where to change | Uses |
|---|---|
| `ship.ts:62,63,69,80` | sin, cos, hypot |
| `move.ts:42,58,79`, `collide.ts:61`, `step.ts:17`, `pods.ts:9` | hypot |
| `shots.ts:92,96,101,172,173` | hypot, sin, cos |
| `ground.ts:68,71` | atan2, cos |
| `turrets.ts:20,22,50,56,57,79,80` | hypot, sin, cos, atan2 |
| `fragments.ts:46,47,77` | sin, cos, hypot |
| `levels/compile.ts:147` | `**`: write it as a product |

`hypot(x, y)` becomes `sqrt(x*x + y*y)`; the rest are short polynomials in `sim/math.ts`, with a lint rule against the originals. The stick's `atan2` (`input/stick.ts:84`) may stay: round the heading to 12 bits **before** both the local sim and the network use it. Playtests may shift slightly and need a re-run.

### Living with rollback
- **Sound and explosions** happen on a guess and may be undone. Play shots and bumps at once, never twice for the same event; hold lost ships, scores and the end screen until confirmed.
- **Clocks:** the phone that is ahead skips a tick now and then. `loop.ts` today drops time beyond 5 steps, which online must become catching up.
- **Limit:** after 12 ticks without word from a player everyone waits; after 1 s the screen says so.
- **Tab hidden or phone locked:** the page says "away", everybody pauses, and a 3-2-1 restarts play.
- **Lost player:** 2 minutes to come back. They get a snapshot (about 10 KB, on a second, reliable channel). (Care: JSON turns `lives: Infinity` into `null`.)
- **Desync:** hashes of confirmed ticks are swapped twice a second. On a mismatch, pause, take the snapshot of the phone that counts (the majority's lowest seat; with two, the lower seat), carry on and log it. Twice in a match: stop and say so.
- **Taking a snapshot** (`netplay/repairIn.ts`): only for a mismatch this phone has seen itself, only from the seat that counts, only if this phone differs, and only once. One that arrives early is held. Every number in it must be one the game could have produced (`netplay/snapshotCheck.ts`), and the score may have grown since the phones last agreed only by what could be scored in that time. So a changed copy of the game can spoil a match, but not freeze the others or hand out a result.
- **Score on screen:** the one on the last confirmed tick (`status().score`), never counted up from events.
- **Host advantage:** none in play. The host only opens the room and settles a desync.
- **Cheating:** a changed copy of the game falls out of step at once. Aim bots can't be stopped; among friends, leave it.

## 3. What "fair" means

1. **One truth.** Every confirmed tick is identical on all phones.
2. **Seats don't matter.** Swap the players and the same things happen, swapped.
3. **Sides don't matter.** Mirror the map and the controls and the result is mirrored.
4. **Same tick, same chance.** Two shots that both hit on a tick both count; nobody "goes first".
5. **Links don't matter.** Controls lag by the same 2 ticks for all, and equal bots win equally often on unequal links.

What can't be removed: on a 60 to 90 ms link the other player's new shot appears 2 to 4 ticks late, already 9 to 18 px on its way.

### Order bias found in the code

| Finding | Where | Effect |
|---|---|---|
| **Player 1 moves, fires and hits before player 2 moves** | `step.ts:62`, `ship.ts:117-127`, `shots.ts:189` | **[M]** Ships nearly touching (14.5 px), both about to die, both firing on one tick: player 1 always lives, whichever side they are on. From 15 px both die, as they should |
| The same for bombs dropped at close quarters | same | **[M]** 24 one-minute runs of forced close fighting, seats swapped: 7 came apart, all with a bomb dropped at a ship. It affects 2-player play today |
| A ship lost while moving digs its crater before player 2 moves | `ship.ts:74-75`, `damage.ts:34` | Read, not seen in a run. Ground can vanish a tick earlier for player 2 |
| Shots of one tick go in list order; the first digs, the second flies through | `shots.ts:155` | Read. Small, helps the later shot |
| Equal distance: a shot takes the higher player, a turret aims at the lower, a pod goes to the lower | `shots.ts:127`, `turrets.ts:37`, `ship.ts:115` | Read. Exact ties only |
| Left and right are not quite equal: a foot covers one pixel more to the right, a balanced ship tips right, exact overlap pushes player 1 left | `ground.ts:23-25`, `ground.ts:69`, `step.ts:20` | **[M]** Mirrored flights drifted over half a pixel in 2 of 40 minutes flown |
| The Bowl is not a mirror image: 6% of its open cell pairs differ (Dust Up 3%); the pads do match | `levels/training.ts` | **[M]** One side may be better |

Already fair: the end of a duel is decided after the whole step, and a double loss is a draw (`damage.ts:65`).

**With 4 ships it is wrong, not just biased [M]:** every kill goes to player 1, or to player 2 when player 1 dies (`damage.ts:55`), and ships 3 and 4 never collide with anyone (`step.ts:63`).

**Fix:** do each step in phases: move all ships; collide every pair; launch all shots; work out all hits against the same ground; then apply all damage; then all digging. Exact ties go by even or odd tick. Make the online arena a true mirror, noise included.

## 4. Tests

| # | Purpose | How | Pass | Where, time |
|---|---|---|---|---|
| 1 | Seats | Swap players, same map, forced close fights, ships, shots and ground compared each tick | 0 differences in 20 x 20 s | vitest, 1 s |
| 2 | Sides | Mirrored map and controls, fragments off | Within 0.01 px over 10 x 20 s; same deaths | vitest, 1 s |
| 3 | Same-tick cases | Table: point blank, double kill, shared pod, a shot through ground dug that tick, blast on two ships | Every row, both seat orders | vitest, 0.1 s |
| 4 | Undo equals never happened | Go on 1 to 12 ticks, rewind, compare with a copy, ground included | Exact, 2,000 rewinds | vitest, 1 s |
| 5 | Bad links | 2 and 4 sims in one process: 10 to 150 ms, uneven, jitter, 0 to 10% loss, reorder, duplicates | Every confirmed tick the same, equal to the straight run; no stall below 150 ms | vitest, 3 s |
| 6 | Late or lost inputs | Silence for 11, 13 and 300 ticks, then return | Waits past 12, never guesses on; same after | vitest, 0.5 s |
| 7 | Desync | Change one cell or one speed on one side | Found within 60 ticks; same again after the snapshot | vitest, 0.5 s |
| 8 | Known answers | Fixed inputs, stored hashes | Exact | vitest 0.5 s, also Chromium |
| 9 | **Engines** | A `#/check` page runs 20 matches and shows one short code | Same code on every phone and laptop | **Owner's phones**, 1 min each |
| 10 | Real channel | Two Playwright pages over WebRTC, scripted keys, a 60 s duel | Same final hash; no desync | Playwright, 90 s, by hand |
| 11 | Uneven links | Bots that react to what their own screen shows, one at 20 ms, one at 120 ms, seats swapped | 45 to 55% wins in 400 duels | Script, a few minutes |
| 12 | Feel | Two phones: same Wi-Fi, home to home, mobile data | No desync in 10 matches; owner calls it fair | Phones |

The vitest part is about 8 s of work (estimates). **But the present suite already takes 18 s here [M]**, so the total only stays under 20 s if these files run side by side with the rest and the 4 slowest existing playtests are trimmed.

## 5. Sharing a game

**From an earlier project of ours:** 5-character codes, a QR and a join link work well, with phones meeting through the public PeerJS broker. Some home networks don't let two phones on them talk to each other; a hotspot then works. That is what a relay would solve.

**Why not PeerJS here:** its "unreliable" mode only turns ordering off; it still re-sends lost packets **[D]**. We need `ordered: false, maxRetransmits: 0`, plus a second, reliable channel for the lobby and snapshots. With plain `RTCPeerConnection` that is little code.

- **Code:** 5 of `BCDFGHJKMNPQRTVWXY3479`: no vowels (no accidental words) and no pairs that look alike. 5.2 million codes; the Worker picks a free one.
- **Life:** 10 minutes waiting, then as long as the match plus 2 minutes, at most 2 hours. Guessing: 10 tries a minute per address; with 10 rooms open, a hit takes over a month on average.
- **Link:** `https://<site>/gravity-web/#/join/K7TQM`. The part after `#` is not sent to the web server. No names, no settings; the code means nothing once expired.
- **QR:** the link is 49 bytes: version 4, 33 modules, error correction M. Draw black on a **white** square with a 4-module margin, 6 px a module: 246 px. Never white on black; some scanners fail.
- **Share** opens the phone's own sheet where there is one (cancelling is not an error). **Copy link** is always there; if refused, show the link selected.

**Flow.** Title > `Play` > `Fly alone` or `Two players`. Host: choose map > waiting room > guest appears > both press Ready > 3-2-1. Guest: link or QR, or `Join with a code` > same waiting room. After the match: Rematch (both must press, seats swap) or Leave.

```
+----------------------------+ +----------------------------+
|        TWO PLAYERS         | |        YOUR GAME           |
|                            | |        The Bowl            |
|  > Start a game     green  | |       +----------+         |
|    Join with a code yellow | |       | QR, black|         |
|    Back             cyan   | |       | on white |         |
|                            | |       +----------+         |
|                            | |        K 7 T Q M           |
|  You connect straight to   | |  > Share link       green  |
|  each other, so the other  | |    Copy link        yellow |
|  phone can see your        | |    Cancel           red    |
|  internet address.         | |  Waiting for player 2...   |
+----------------------------+ +----------------------------+
+----------------------------+ +----------------------------+
|       ENTER THE CODE       | |          READY?            |
|                            | |         The Bowl           |
|       [K][7][T][_][_]      | |   PLAYER 1  you    READY   |
|                            | |   PLAYER 2         ...     |
|  > Join             green  | |   Link: good, 48 ms        |
|    Back             yellow | |  > Ready            green  |
|                            | |    Leave            red    |
|  (phone keyboard; capitals | |                            |
|   and spaces don't matter) | |   First to five kills      |
+----------------------------+ +----------------------------+
+----------------------------+ +----------------------------+
|      PLAYER 2 WINS         | |     LOST PLAYER 2          |
|         3 to 5             | |   Waiting for them: 1:42   |
|  > Rematch          green  | |  > Keep waiting     green  |
|    Leave            yellow | |    End the match    red    |
|  Player 2 wants a rematch  | |  They can open the same    |
|                            | |  link to come back.        |
+----------------------------+ +----------------------------+
```

| Trouble | What the player sees |
|---|---|
| Wrong or expired code | "No game with that code. Codes last 10 minutes." Try again / Start a game |
| Full | "That game already has two players." |
| Different builds | The Worker compares both commit stamps (`src/build.ts`). The older page says "There is a newer version" with Reload, which keeps the code |
| Opened inside a chat app | Usually works **[A]**. The code is always shown, with "If this fails, open it in your browser and type K7TQM" |
| Can't connect in 15 s | One retry (there is no relay yet), then "No luck": the host never answered (keep their screen on with the game open), or it answered and there is no path (same Wi-Fi, hotspot, VPN off, iPhone's Local Network setting). The host is told that someone tried and failed. The host gives a link 20 s to open, then 10 s to say hello |
| Closed or reloaded page | A random token kept in that tab gives the seat back for 2 minutes |

## 6. Privacy and cost

- **The Worker sees** each address in passing (for the rate limit), the code, build stamps and connection offers, which contain addresses. It keeps the room only while it lives and logs none of it. Match play never reaches the Worker.
- **Players see each other's internet address.** That is how direct links work; the first screen says so. The relay sees addresses and encrypted packets only **[D]**.
- **Cost, expected nothing:**

| Service [D] | Free | Our use |
|---|---|---|
| Worker | 100,000 requests a day | A few per match |
| Durable Objects (the room) | 100,000 requests and 13,000 GB-s a day; stops with errors, no bill | Tiny |
| Relay | 1,000 GB a month, then $0.05 per GB. Confirm in the dashboard | About 62 MB an hour for 2 players, 370 MB for 2v2, if every link is relayed. |

- **The owner sets up:** a Cloudflare account, a TURN key, an analytics-only token, one deploy and a $1 budget alert.

## 7. Milestones

| | What ships | Owner's part |
|---|---|---|
| **N1. Same game everywhere** | Own maths, the `#/check` page, tests 8 and 9 | Open the page on every phone and laptop to hand and compare the code |
| **N2. Fair step** | Phased step, tests 1 to 3, a mirrored Bowl | Fly solo; nothing should feel different |
| **N3. Two phones** | Rollback, Worker, typed code only, bare waiting room, tests 4 to 7 and 10 | Cloudflare setup; then a duel on Wi-Fi, a hotspot and mobile data |
| **N4. Sharing** | Link, QR, share, all trouble messages, rejoin, rematch, test 11 | Invite somebody by message, and by QR |
| **N5. 2v2** | N ships, teams, 4 seats, everyone-to-everyone links | Four phones; choose the rules |

**Shared with the gamepad duel:** N2 in full; N5's rules for more ships and teams; the end and rematch screens. Online needs neither split screen nor two-player keys: each player uses the solo controls and one camera, but touch and those keys are tied to `solo` mode today (`GamePage.tsx`, `keys.ts`).

**2v2 needs** changes where the sim says "two": `world.ts:66`, `step.ts:63`, `damage.ts:55,65`; pads owned by a team; a start per ship; two more ship colours.

**Co-op missions, later:** the network part is the same and the bigger map costs little. The work is in rules: one player out of ships now ends the mission for all (`damage.ts:52`), only player 1 owns the home pad, and guns and pods need balancing for two.

## 8. Doubts

- No Firefox, Safari or real phone was tested. The slow setting is a guess at a phone.
- How it feels on mobile data is unknown. The 2-tick delay may want to be 3.
- Single steps reached 1 to 4 ms at worst, probably memory clean-up: watch for hitches.
