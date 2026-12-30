/** Plays the known matches here and says whether this browser gets what everybody else gets. */
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { checkCode, KNOWN, playing, RUNS } from '../../game/sim/known.ts';
import { useMenuKeys } from '../useMenuKeys.ts';
import Line from './Line.tsx';
import Page from './Page.tsx';

/** Work this long, then let the page breathe. */
const SLICE_MS = 30;

interface Outcome {
  code: string;
  same: boolean;
  seconds: number;
}

/** Runs the matches a slice at a time. Returns the way to stop. */
function check(done: (outcome: Outcome) => void): () => void {
  const answers: string[] = [];
  const begun = performance.now();
  let run = playing(RUNS[0]!);
  const work = () => {
    const until = performance.now() + SLICE_MS;
    while (performance.now() < until) {
      const next = run.next();
      if (!next.done) continue;
      answers.push(next.value);
      const following = RUNS[answers.length];
      if (following) run = playing(following);
      else {
        return done({
          code: checkCode(answers),
          same: RUNS.every((r, i) => KNOWN[r.name] === answers[i]),
          seconds: (performance.now() - begun) / 1000,
        });
      }
    }
    timer = setTimeout(work, 0);
  };
  // A moment first, so that the page is on screen.
  let timer = setTimeout(work, 50);
  return () => clearTimeout(timer);
}

export default function CheckPage() {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const navigate = useNavigate();
  const back = useCallback(() => void navigate('/join'), [navigate]);
  const menu = useMenuKeys(back);
  useEffect(() => check(setOutcome), []);

  return (
    <Page title="Check this phone">
      <div role="status">
        {outcome ? (
          <>
            <p className="check-code">{outcome.code}</p>
            <p>
              {outcome.same ? 'Same game as everybody else' : 'This browser plays a different game'}
            </p>
            <p className="note">Took {outcome.seconds.toFixed(1)} seconds.</p>
          </>
        ) : (
          <p>Playing the test matches...</p>
        )}
      </div>
      <ul className="menu" ref={menu} data-menu>
        <Line tone="cyan" onClick={() => void navigate('/netlab')}>
          Connection test
        </Line>
        <Line tone="yellow" onClick={back}>
          Back
        </Line>
      </ul>
    </Page>
  );
}
