import { useCallback } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMenuKeys } from '../useMenuKeys.ts';
import { createRoom, lobbyPath, type Intent } from './currentRoom.ts';
import Line from './Line.tsx';
import { offerTeams } from './offer.ts';
import Page from './Page.tsx';
import { ADDRESS_NOTE } from './text.ts';

export default function OnlineMenu() {
  const navigate = useNavigate();
  const back = useCallback(() => void navigate('/maps'), [navigate]);
  const menu = useMenuKeys(back);
  const start = (capacity: 2 | 4) => {
    const intent: Intent = { kind: 'host', capacity };
    createRoom(intent);
    void navigate(lobbyPath(intent));
  };
  return (
    <Page title="Play together">
      <p className="online-note">{ADDRESS_NOTE}</p>
      <nav aria-label="Play together">
        <ul className="menu" ref={menu} data-menu>
          <Line tone="green" onClick={() => start(2)}>
            Start a game
          </Line>
          {offerTeams() && (
            <Line tone="cyan" onClick={() => start(4)}>
              Start 2 against 2
            </Line>
          )}
          <Line tone="magenta" onClick={() => void navigate('/join')}>
            Join with a code
          </Line>
          <Line tone="yellow" onClick={back}>
            Back
          </Line>
        </ul>
      </nav>
      <p className="online-small">
        <Link to="/check">Check this phone</Link>
      </p>
    </Page>
  );
}
