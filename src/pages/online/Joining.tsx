import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useMenuKeys } from '../useMenuKeys.ts';
import { leaveRoom } from './currentRoom.ts';
import Line from './Line.tsx';
import Page from './Page.tsx';

/** How long before we suggest what may be wrong. */
const SLOW_MS = 4000;

/** Waiting for the host to answer, or for our own room to open. */
export default function Joining(props: { role: 'host' | 'guest'; code: string }) {
  const navigate = useNavigate();
  const menu = useMenuKeys();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  const guest = props.role === 'guest';
  return (
    <Page title={guest ? 'Joining' : 'Your game'}>
      {guest && <p className="online-code">{props.code}</p>}
      <div role="status">
        <p>{guest ? 'Looking for the game...' : 'Setting up the game...'}</p>
        {slow && guest && <p>Ask your friend to keep the game open.</p>}
      </div>
      <ul className="menu" ref={menu} data-menu>
        <Line
          tone="red"
          onClick={() => {
            leaveRoom();
            void navigate('/online', { replace: true });
          }}
        >
          Cancel
        </Line>
      </ul>
    </Page>
  );
}
