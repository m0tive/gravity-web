# Gravity Web

https://m0tive.github.io/gravity-web/

Gravity Web is a recreation of the Amiga cave flyer Gravity Power for the web browser, on a phone or a laptop. A small ship, too much gravity and not enough cave.

It keeps to the feel of the original, and of its relative Gravity Force, then builds on it with what a modern browser and phone allow, such as online play and much bigger maps. It is an unofficial fan project with its own code, art and maps, and is not affiliated with the makers of either game.

It is also an experiment in making a game with AI coding tools: first ChatGPT, with GitHub on a phone, and later Claude Code.

## Features

**From the classics**

- Thrust, turn and fall, with gravity that never lets go
- Destructible ground: shoot, bomb or grind your way through (blue blocks and girders stay put)
- Collision damage in proportion to how hard you hit
- Safe landings on pads or any flat, stable ground; pads refuel, repair and rearm
- Missions with pods to bring home, turrets, fuel to watch and best times

**Added for the web**

- Online one against one: share a code, link or QR, and the phones connect directly
- A computer opponent, for when there is nobody to play
- Big, deep maps that scroll both ways, made for finding each other
- Thumb controls on a phone, keyboard on a laptop

Ideas for what comes next, such as race mode and special weapons, are in the [issues](https://github.com/m0tive/gravity-web/issues).

## Controls

| | Keyboard | Touch: buttons (default) | Touch: stick |
|---|---|---|---|
| Turn | A/D or Left/Right | two turn buttons | point the stick where you want it |
| Thrust | W or Up | BURN | push the stick past its inner ring |
| Fire | Space | FIRE (roll to BURN+FIRE) | FIRE |
| Bomb | S, Down or Shift | BOMB | BOMB |

The touch scheme can be changed on the front page and in the pause menu: buttons, stick on the left or stick on the right.

P or Escape pauses. R restarts from the pause and end screens. Enter or Space starts.

To land, come down slowly and upright, on your base. A ship lying on its side on rock, metal or a pad loses shield: turn it up or lift off. The speed read-out in the panel says when you are slow enough: "safe" or "ok to land".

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

Add `?debug` to the address for `window.__gravity`, for automated testing. "Share log" on the title screen gives a log of what happened, on a phone too.

The design is in [DESIGN.md](DESIGN.md) and the open threads are in [TODO.md](TODO.md).

## Deployment

The project is deployed on GitHub Pages from `main`. Check the [GitHub repository](https://github.com/m0tive/gravity-web) for more information.
