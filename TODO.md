# TODO

Working list of threads. Milestones are in [DESIGN.md §9](DESIGN.md).

## In progress
- **M1**: one playable mission: digging, collision damage, landing on pads and open ground, controls. Playable; being tuned.
  - **To check on a phone:** buttons or stick (switch on the front page or in the pause menu); is the ship too floaty or too heavy; is it clear which ground can be landed on; do the landscape controls hide too much; sound levels.

## Next
- Try: pushing into dirt digs it and costs shield, as in Gravity Force 2, so you can force your way through.
- More worlds, one palette and a few decorations each.
- Fly `watchtower` and the duel by hand; only their geometry is tested.
- Later: level editor (M3), online duel (M4).

## Done (recent)
- Balance pass with an autopilot (`src/game/playtest/`): less fuel, stronger turret, shorter gun range, heavier pods. A careful, a sloppy and a greedy pilot all win, and all feel it.
- Look and level design after Gravity Power: soft diggable ground in themed worlds, blue blocks and girders for what can't be dug, gauge strip, pixel font, list menus.
- `first-descent` redrawn: digging is a real shortcut, a turret guards the third pod.
