import { useCallback } from 'react';
import { useNavigate } from 'react-router';
import { enterIfChosen } from '../fullscreen.ts';
import FullscreenLine from '../FullscreenLine.tsx';
import { useMenuKeys } from '../useMenuKeys.ts';
import Line from './Line.tsx';
import Page from './Page.tsx';
import { ADDRESS_NOTE } from './text.ts';

/** Nothing connects until the person has read the line and said so. */
export default function Gate(props: { title: string; go: string; code?: string; run: () => void }) {
  const navigate = useNavigate();
  const back = useCallback(() => void navigate('/'), [navigate]);
  const menu = useMenuKeys(back);
  return (
    <Page title={props.title}>
      {props.code && <p className="online-code">{props.code}</p>}
      <p className="online-fine">{ADDRESS_NOTE}</p>
      <ul className="menu" ref={menu} data-menu>
        <Line
          tone="green"
          onClick={() => {
            enterIfChosen();
            props.run();
          }}
        >
          {props.go}
        </Line>
        {/* Who comes by a link has not seen the title screen's options. */}
        <FullscreenLine />
        <Line tone="yellow" onClick={back}>
          Back
        </Line>
      </ul>
    </Page>
  );
}
