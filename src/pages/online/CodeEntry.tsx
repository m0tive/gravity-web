import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { CODE_LENGTH, parseCode } from '../../net/code.ts';
import { itemProps } from '../menu.ts';
import { useMenuKeys } from '../useMenuKeys.ts';
import { createRoom, lobbyPath, type Intent } from './currentRoom.ts';
import Line from './Line.tsx';
import Page from './Page.tsx';
import { ADDRESS_NOTE } from './text.ts';

const WRONG = `A code is ${CODE_LENGTH} letters and numbers. Check it and try again.`;

/** Typing a code, or pasting a link. `bad` is a link's code that could not be one. */
export default function CodeEntry({ bad = '' }: { bad?: string }) {
  const navigate = useNavigate();
  const back = useCallback(() => void navigate('/online'), [navigate]);
  const menu = useMenuKeys<HTMLFormElement>(back);
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState(bad);
  const [wrong, setWrong] = useState(bad !== '');
  // After the menu has taken focus for itself.
  useEffect(() => field.current?.focus(), []);

  const join = (event: FormEvent) => {
    event.preventDefault();
    const code = parseCode(text);
    if (!code) {
      setWrong(true);
      field.current?.focus();
      return;
    }
    const intent: Intent = { kind: 'join', code };
    createRoom(intent);
    void navigate(lobbyPath(intent));
  };

  return (
    <Page title="Enter the code">
      <p className="online-note">{ADDRESS_NOTE}</p>
      <form ref={menu} data-menu onSubmit={join} noValidate>
        <input
          ref={field}
          className="online-field online-entry"
          aria-label="Game code"
          placeholder="_____"
          aria-invalid={wrong}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setWrong(false);
          }}
          autoCapitalize="characters"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <p className="online-error" role="alert">
          {wrong && WRONG}
        </p>
        <ul className="menu">
          <li className="tone-green">
            <button type="submit" {...itemProps}>
              Join
            </button>
          </li>
          <Line tone="yellow" onClick={back}>
            Back
          </Line>
        </ul>
      </form>
    </Page>
  );
}
