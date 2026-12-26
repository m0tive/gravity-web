import { useCallback } from 'react';
import { Link, useNavigate } from 'react-router';
import { LEVELS } from '../game/levels/index.ts';
import { getBest } from '../storage.ts';
import Emblem from './Emblem.tsx';
import { clockText } from './format.ts';
import { itemProps } from './menu.ts';
import { useMenuKeys } from './useMenuKeys.ts';

/** One colour a line, as long as there are lines. */
const TONES = ['tone-green', 'tone-blue', 'tone-cyan', 'tone-magenta'];

/** Choosing what to play. */
export default function Maps() {
  const navigate = useNavigate();
  const menu = useMenuKeys(useCallback(() => void navigate('/'), [navigate]));
  return (
    <main className="screen maps">
      <Emblem />
      <h1>Choose a map</h1>
      <nav aria-label="Maps">
        <ul className="menu" ref={menu} data-menu>
          {LEVELS.map((level, index) => {
            const best = getBest(level.id);
            return (
              <li key={level.id} className={TONES[index % TONES.length]}>
                <Link {...itemProps} to={`/play/${level.id}`}>
                  {level.name}
                </Link>
                {best !== null && <span className="level-note">Best {clockText(best)}</span>}
              </li>
            );
          })}
          <li className="tone-orange">
            <Link {...itemProps} to="/online">
              Play together
            </Link>
          </li>
          <li className="tone-yellow">
            <Link {...itemProps} to="/">
              Back
            </Link>
          </li>
        </ul>
      </nav>
    </main>
  );
}
