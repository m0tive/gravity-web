import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { itemProps } from '../menu.ts';

type Tone = 'green' | 'blue' | 'cyan' | 'magenta' | 'white' | 'yellow' | 'red';

/** One line of a menu that does something. */
export default function Line(
  props: ButtonHTMLAttributes<HTMLButtonElement> & { tone: Tone; children: ReactNode },
) {
  const { tone, children, ...button } = props;
  return (
    <li className={`tone-${tone}`}>
      <button type="button" {...button} {...itemProps}>
        {children}
      </button>
    </li>
  );
}
