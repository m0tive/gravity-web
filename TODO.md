# TODO

Working list of threads. Milestones are in [DESIGN.md §9](DESIGN.md).

## In progress
- **M1**: one playable mission: digging, collision damage, landing on pads and open ground, controls. Playable; being tuned.
  - **To check on a phone:** buttons or stick (switch on the front page or in the pause menu); is the ship too floaty or too heavy; is it clear which ground can be landed on; do the landscape controls hide too much; sound levels.

## Next
- **Special weapons** (next feature, after the first pull request is merged). The bomb button becomes a "special" slot: one weapon at a time, picked up in the cave or chosen at your pad. The free-fall bomb stays the default. In this order:
  1. The slot itself, with its gauge and pickups, and the bomb moved into it.
  2. Homing missile: strong against turrets, tense in a duel. As in Gravity Power, it flies straight until a target is close enough, then follows it by itself. It turns slowly enough to dodge or to lure into a wall.
  3. Mines: for blocking tunnels in a duel.
  4. Airburst bomb: clears a wide area of soft ground.
- Try: pushing into dirt digs it and costs shield, as in Gravity Force 2, so you can force your way through.
- More worlds, one palette and a few decorations each.
- Fly `watchtower` and the duel by hand; only their geometry is tested.
- Later: level editor (M3), online duel (M4).

## Done (recent)
- Balance pass with an autopilot (`src/game/playtest/`): less fuel, stronger turret, shorter gun range, heavier pods. A careful, a sloppy and a greedy pilot all win, and all feel it.
- Look and level design after Gravity Power: soft diggable ground in themed worlds, blue blocks and girders for what can't be dug, gauge strip, pixel font, list menus.
- `first-descent` redrawn: digging is a real shortcut, a turret guards the third pod.
