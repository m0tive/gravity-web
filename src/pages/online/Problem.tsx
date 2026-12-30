import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import type { RoomProblem, RoomState } from '../../net/room.ts';
import { leaveTo } from '../history.ts';
import { useMenuKeys } from '../useMenuKeys.ts';
import { createRoom, getIntent, lobbyPath, playBotOffline, type Intent } from './currentRoom.ts';
import Line from './Line.tsx';
import Page from './Page.tsx';
import { CHOICE_LABEL, choices, PROBLEM_TEXT, showsCode, type Choice } from './text.ts';

const TONES = ['green', 'cyan', 'magenta', 'yellow'] as const;

export default function Problem(props: {
  problem: RoomProblem;
  role: RoomState['role'];
  code: string;
}) {
  const { problem, role, code } = props;
  const navigate = useNavigate();
  const back = useCallback(() => void leaveTo('/'), []);
  const menu = useMenuKeys(back);
  const run: Record<Choice, () => void> = {
    retry: () => {
      const intent = getIntent();
      if (intent) createRoom(intent);
    },
    reload: () => window.location.reload(),
    code: () => void navigate('/join', { replace: true }),
    start: () => {
      const intent: Intent = { kind: 'host', capacity: 2 };
      createRoom(intent);
      void navigate(lobbyPath(intent), { replace: true });
    },
    bot: () => {
      playBotOffline();
      void navigate('/online/host/2', { replace: true });
    },
    back,
  };
  return (
    <Page title="No luck">
      <p className="online-note" role="alert">
        {PROBLEM_TEXT[problem]}
      </p>
      {showsCode(problem, role) && (
        <p>
          Code <strong className="online-inline-code">{code}</strong>, or open the link in your
          browser.
        </p>
      )}
      <ul className="menu" ref={menu} data-menu>
        {choices(problem, role).map((choice, i) => (
          <Line key={choice} tone={TONES[i % TONES.length]!} onClick={run[choice]}>
            {CHOICE_LABEL[choice]}
          </Line>
        ))}
      </ul>
    </Page>
  );
}
