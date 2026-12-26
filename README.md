# Gravity Web

https://m0tive.github.io/gravity-web/

Gravity Web is a web-based game inspired by the classic Amiga cave flyers (Gravity Force and Thrust). A small ship, too much gravity and not enough cave. It runs in the browser on a laptop or a phone.

Note. this began by being muddled together using GitHub on a mobile + chatgpt, so is not the most elegant project ever conceived.

## Features

- Thrust, turn and fall, with gravity that never lets go
- Destructible dirt: shoot or bomb your way through (rock stays put)
- Collision damage in proportion to how hard you hit
- Safe landings on pads or any flat, stable ground; pads refuel, repair and rearm
- Missions with pods to bring home, turrets, fuel to watch and best times
- A duel for two on one keyboard, split screen
- Keyboard controls on a laptop, thumb controls on a phone

## Controls

|        | Keyboard (solo)   | Duel player 1 | Duel player 2 | Touch: buttons (default)  | Touch: stick                       |
| ------ | ----------------- | ------------- | ------------- | ------------------------- | ---------------------------------- |
| Turn   | A/D or Left/Right | A/D           | Left/Right    | two turn buttons          | point the stick where you want it  |
| Thrust | W or Up           | W             | Up            | BURN                      | push the stick past its inner ring |
| Fire   | Space             | Space or F    | Enter or `/`  | FIRE (roll to BURN+FIRE)  | FIRE                               |
| Bomb   | S, Down or Shift  | S             | Down          | BOMB                      | BOMB                               |

The touch scheme can be changed on the front page and in the pause menu.

P or Escape pauses. R restarts from the pause and end screens. Enter or Space starts.

To land, come down slowly and upright. The speed read-out under the shield gauge says when you are slow enough.

## Development

Needs Node 26 (see `.nvmrc`).

```bash
npm ci
npm run dev
```

Checks:

```bash
npx prettier --check .
npm run lint
npx tsc -b
npm test
npm run build
```

Add `?debug` to the address for a console on the phone and `window.__gravity` for automated testing.

The design is in [DESIGN.md](DESIGN.md) and the open threads are in [TODO.md](TODO.md).

## Deployment

The project is deployed on GitHub Pages from `main`. Check the [GitHub repository](https://github.com/m0tive/gravity-web) for more information.
