# TODO

Working list of threads. Milestones are in [DESIGN.md §9](DESIGN.md).

## In progress
- **Less heat, battery and memory** (see DESIGN.md §7) is built; tried only in headless Chromium.
  - **To check on a phone:** fly for ten minutes: is it cooler, and does the battery last longer? On a 90 or 120 Hz screen, is the scrolling even enough at 60? In Low Power Mode (iPhone) or Energy Saver (Chrome), is the game at full speed? Pause, turn the phone, resume. In a match between a 120 Hz phone and a 60 Hz one, is it as smooth as before on both. Mute and unmute in flight and from the pause menu: does the sound come back, also on iPhone after a call or another app? Restart many times: does the page stay alive?
- **Online 1v1** is playable: host from the title screen, choose a map (The Bowl, Dust Up, Snow Wall, Eyrie), share, ready, fly, result, play again or change map. 2v2 waits until two players works well on real phones (hidden by `OFFER_TEAMS`). Plan: [docs/multiplayer.md](docs/multiplayer.md).
  - **To try on two phones:** on each, "Check this phone" (the codes should match). The QR scanned by the other camera, the share sheet, the code keyboard, a link opened from a chat app. A match on the same Wi-Fi, one with mobile data, one through a hotspot. Do your own controls feel as quick as solo; does the other ship jump; is "You" and the arrow enough to find both ships; sound from the other ship. Play again from both sides. Change map after a match. Can the pads of Dust Up be landed on by hand. Lock one phone for a few seconds, then for longer than ten; take a call; turn a phone on its side mid match. Does the screen stay on.
  - **To check on a phone, for battery and heat:** leave a phone on the end screen: does it go dark after a minute or so; does "Play again" still feel quick, and is there sound in the next match (iPhone above all); is a match on mobile data as smooth as before.
  - **Testing alone:** "Play against a bot" in the waiting room. The first one was better than a new player; the gentler one scores about a third as often. Is it right now? Its settings are at the top of `src/game/bot.ts`. It now flies through crumbs, gets about far better and keeps moving round its enemy; its pauses are longer to make up for being harder to hit. Does it still feel beatable?
  - **Phones that won't connect** (some mesh Wi-Fi): the host now waits longer, the messages say more and "Share log" records how the attempt went. To try on the two phones that failed: press "Share log" on both afterwards. 
    - **Connection test** (`#/netlab`, linked from "Check this phone"), about five minutes with both phones on the Wi-Fi that failed: press Start on one, type its code (or scan it) on the other, keep both screens on and wait for the automatic tests (up to a minute). If they fail, press in turn, on one phone: "Try that address" (the other phone's last number, from its Wi-Fi settings), "Scan my network", "Use the microphone"; then the same on the other phone if all failed. Press "Copy result" and "Share log" on both.
    - **Then remove it:** `src/net/netlab/`, `src/pages/online/netlab/`, the `/netlab` route in `routes.tsx`, the line on `CheckPage.tsx`, and the notes about it here, in `DESIGN.md` and in `docs/multiplayer.md`.
  - **Later:** a relay for networks that won't connect, with a "Hide my address" switch, compulsory before strangers are ever matched (plan in `docs/multiplayer.md`); rejoining; seats swapping on a rematch.
- **Leaving a game by accident** is closed two ways: end screens wait until the thumbs have rested, and Back during play works the menu.
  - **To check on a phone:** tap on through the end of a match and of a mission; does the menu feel dead once you stop? Swipe Back from each edge while flying, on Android and on iPhone (Safari shows the page sliding before it stays), in the Claude viewer too, and in full screen. A match joined from the QR: does Back still open the menu?
- **Full screen** (menu line, iPhone home screen note, manifest and icons) is built, and works in Firefox on a phone.
  - **To check on a phone:** Chrome and Firefox on Android: does "Full screen: on" hide both bars, and do Start, Resume and Restart go back in? Turn the phone while in it. With thumbs on the controls, does an edge swipe leave by accident, and is the game then paused? iPad: the same, with the swipe down and the close button. iPhone, Safari and Chrome: add to the Home Screen from the note, open it there: no bars, gauges and buttons clear of the notch, icon right. A laptop: one Escape press ends up paused.
- **Six missions** on a ladder (DESIGN.md §6), all playable; being tuned.
  - **To fly by hand:** does each one feel harder than the one before? The Burrows: is digging to the pods fun or a grind, and is it clear where to start? The Vise: are the tunnels too tight on a phone, can the crossing guns be got past, can the heavy pod be flown home? Rock Bottom: is the fuel enough, and is it too long for one sitting (the autopilot takes nine minutes)?
  - **To feel for on a phone (the ship digs):** does a stray pixel still annoy when met slowly? Does a crash into dirt read as a crash (a thud and shake, no crater)? Do scrapes along walls feel gentle? Is half a second of BURN into a wall (about 15 shield) forgivable? Is the crawl right? Is the grinding too much? Do turret misses wear cover away too fast?
  - **To check on a phone:** buttons, stick left or stick right (switch on the front page or in the in-game menu); is the ship too floaty or too heavy; is it clear which ground can be landed on; do the controls hide too much, either way up; sound levels.
  - **To feel for on a phone (landing):** is 0.22 rad square enough to hit; is falling back off one leg clear and quick enough; is 2.5 s on your side time enough to get up.
  - **To feel for in a match:** any pad now serves any ship. Is sitting on the enemy's pad, safe from turrets, too good?

- **The reset during a bot game** (mid-flight, third or fourth game, in the Claude app's viewer). The debug log is built for it: when it happens again, press "Share log" on the title screen before reloading twice.
  - **To check in the viewer:** does "Share log" say "Log copied" or show the box; does the log after a reload list the earlier run.

## Next
- **Repository settings for security** (owner, on GitHub): require the `ci` and `security-lint` checks on `main`, turn on secret scanning with push protection and Dependabot alerts, require actions pinned to a full commit SHA.
- **Race mode** (next feature). As in Gravity Power: fly through numbered gates in order, three laps, against the clock.
  1. A `race` mode for levels: gates, lap count, best total and best lap. Dying costs time (20 seconds in the original), not a ship.
  2. An arrow to the next gate, and the lap and its time in the gauge strip.
  3. Two maps, one per world, tall and 48 tiles wide like `first-descent`, with soft ground worth blasting: a shortcut dug on lap one is there for laps two and three.
  4. Later, with gamepads: two players at once, and a tournament of duels.
- **Special weapons** (after race mode). The bomb button becomes a "special" slot: one weapon at a time, picked up in the cave or chosen at your pad. The free-fall bomb stays the default. The arenas, Green Hollow, The Burrows, The Vise and Rock Bottom already mark one or two crate spots (`level.crates`); a crate there gives a semi-random weapon. In this order:
  1. The slot itself, with its gauge, and crates drawn and picked up at the marked spots; the bomb moved into the slot.
  2. Homing missile: strong against turrets, tense in a duel. As in Gravity Power, it flies straight until a target is close enough, then follows it by itself. It turns slowly enough to dodge or to lure into a wall.
  3. Mines: for blocking tunnels in a duel.
  4. Airburst bomb: clears a wide area of soft ground.
- Smaller review points: one `dig()` that also drops turrets (the online work brings this); a browser smoke test for the session, renderer and pages; key bindings listed once.
- More worlds, one palette and a few decorations each.
- Nobody has flown `watchtower`, `the-burrows`, `the-vise` or `rock-bottom` by hand yet; only the autopilot has. The guns of `watchtower` may be too kind: an autopilot that ignores them still wins about three flights in four.
- The sloppy autopilot does badly on the last two maps: on The Vise it loses all three ships in one flight of three, on Rock Bottom in two of three, partly by grinding itself away while digging.
- Later:
  - **Gamepad support, and with it the two-player duel.** The duel is shelved, not deleted: many keyboards can't send both players' keys at once. Read pads through the browser's Gamepad API, let each player pick a pad or the keys, then add `ARENAS` back in `src/game/levels/index.ts` and fly the arena by hand. A pad should work in solo too.
  - Teams of two (2v2) on the arenas, whose pads are long enough for two ships each.
  - Level editor (M3), online duel (M4).

## Done (recent)
- Three more missions, `the-burrows`, `the-vise` and `rock-bottom`, each with a playtest; heavy pods; missions numbered in the menu.
- `watchtower` redrawn at 48 by 132 tiles: towers of snow, five guns, four pods and two fuel pads, with its own playtest.
- Explosion fragments that chip the terrain: ragged pits around craters and under girder pads.
- Architecture and readability review, main findings fixed: tests that can fail for each rule, one table per concern for each kind of shot, events that say who, what and why, stranded ships lost in duels too.
- Balance pass with an autopilot (`src/game/playtest/`): less fuel, stronger turret, shorter gun range, heavier pods. A careful, a sloppy and a greedy pilot all win, and all feel it.
- Look and level design after Gravity Power: soft diggable ground in themed worlds, blue blocks and girders for what can't be dug, gauge strip, pixel font, list menus.
- `green-hollow`, the first single player map, drawn for learning to fly, and four arenas of their own, all drawn big and tall (DESIGN.md §6).
- **To try by hand, on the big maps:** is finding the other player fun or a chore; is Green Hollow still easy for someone who has never flown (the autopilot takes about three minutes and refuels on the way); do players find the places to break through the Snow Wall; do players meet the guns; do both ends of Eyrie feel as good to people as to the bot; how long does a map take to load on an old phone.
- **The bot does not dig its way through walls,** so it never takes a short cut.
- **The bot treats left and right alike** since its route search stopped taking the leftmost of two equal ways. It can still weave in one place, for up to a minute in rare cases, where the route sees a way past a ledge that the flying does not.
- `first-descent` redrawn as a tall map, 48 by 132 tiles, after Gravity Power, with the zoom to match: digging is a real shortcut, a turret guards the third pod.
