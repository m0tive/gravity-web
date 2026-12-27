import type { ReactNode } from 'react';
import Emblem from '../Emblem.tsx';
import './online.css';

/** A black screen with the planet behind and a heading. */
export default function Page(props: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <main className={`screen online${props.wide ? ' online--wide' : ''}`}>
      <Emblem />
      <h1>{props.title}</h1>
      {props.children}
    </main>
  );
}
