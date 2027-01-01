import type { TouchScheme } from '../game/input/index.ts';
import type { Mode } from '../game/types.ts';

const SOLO_KEYS = [
  ['Turn', 'A D or left right'],
  ['Thrust', 'W or up'],
  ['Fire', 'Space'],
  ['Bomb', 'S, down or Shift'],
  ['Menu', 'P or Escape'],
  ['Restart', 'R, when paused'],
] as const;

const SOLO_BUTTONS = [
  ['Turn', 'Left thumb: the two turn buttons'],
  ['Thrust', 'Right thumb: BURN'],
  ['Fire', 'Right thumb: FIRE, or roll between the two for both'],
  ['Bomb', 'Right thumb: BOMB'],
] as const;

const soloStick = (stick: string, other: string) => [
  ['Turn', `${stick} thumb: point the stick where the nose should go`],
  ['Thrust', 'Push the stick past its inner ring'],
  ['Fire', `${other} thumb: FIRE`],
  ['Bomb', `${other} thumb: BOMB`],
];

const SOLO_TOUCH: Record<TouchScheme, readonly (readonly string[])[]> = {
  buttons: SOLO_BUTTONS,
  'stick-left': soloStick('Left', 'Right'),
  'stick-right': soloStick('Right', 'Left'),
};

const DUEL_KEYS = [
  ['Turn', 'A D', 'Left right'],
  ['Thrust', 'W', 'Up'],
  ['Fire', 'Space or F', 'Enter or /'],
  ['Bomb', 'S', 'Down'],
] as const;

interface Props {
  mode: Mode;
  touch: boolean;
  scheme: TouchScheme;
  /** Before the start, say which keys start. */
  starting?: boolean;
}

export default function Controls({ mode, touch, scheme, starting = false }: Props) {
  if (mode === 'duel') {
    return (
      <>
        {touch && <p className="note">A duel needs a keyboard, shared by two players.</p>}
        <table className="controls">
          <thead>
            <tr>
              <td />
              <th scope="col" className="p1">
                Player 1
              </th>
              <th scope="col" className="p2">
                Player 2
              </th>
            </tr>
          </thead>
          <tbody>
            {DUEL_KEYS.map(([what, one, two]) => (
              <tr key={what}>
                <th scope="row">{what}</th>
                <td>{one}</td>
                <td>{two}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="note">P or Escape pauses.</p>
      </>
    );
  }
  const rows = touch ? SOLO_TOUCH[scheme] : SOLO_KEYS;
  return (
    <>
      <table className="controls">
        <tbody>
          {rows.map(([what, how]) => (
            <tr key={what}>
              <th scope="row">{what}</th>
              <td>{how}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">
        Land slow and upright on a pad or flat ground: lying on its side on anything hard wears the
        ship down. Pads refuel and repair.
        {starting && !touch && ' Enter or Space starts.'}
      </p>
    </>
  );
}
