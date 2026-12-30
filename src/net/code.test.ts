import { describe, expect, it } from 'vitest';
import { CODE_ALPHABET, joinLink, makeCode, parseCode, randomText } from './code.ts';

describe('codes', () => {
  it('are five characters from the alphabet', () => {
    for (let i = 0; i < 200; i++) {
      expect(makeCode()).toMatch(new RegExp(`^[${CODE_ALPHABET}]{5}$`));
    }
    expect(CODE_ALPHABET).toHaveLength(22);
  });

  it('give every character the same chance', () => {
    // Each byte value in turn: those past the last whole round of 22 are thrown away.
    let next = 0;
    const text = randomText(242, CODE_ALPHABET, (b) => void (b[0] = next++ % 256));
    for (const c of CODE_ALPHABET) expect(text.split(c)).toHaveLength(12);
    next = 242;
    expect(randomText(1, CODE_ALPHABET, (b) => void (b[0] = next++ % 256))).toBe('B');
  });

  it('are read as people type and paste them', () => {
    for (const typed of [
      'K7TQM',
      ' k7tqm ',
      'k7t-qm',
      'K 7 T Q M',
      'https://example.org/gravity-web/#/join/K7TQM',
      'Join me: https://example.org/#/join/k7tqm?x=1 now',
    ]) {
      expect(parseCode(typed)).toBe('K7TQM');
    }
    for (const bad of ['', 'K7TQ', 'K7TQMM', 'AEIOU', 'https://example.org/', '#/join/']) {
      expect(parseCode(bad)).toBeNull();
    }
  });

  it('go into links on a sub-path, without anything else', () => {
    expect(joinLink('https://example.org/gravity-web/?debug=1#/maps', 'K7TQM')).toBe(
      'https://example.org/gravity-web/#/join/K7TQM',
    );
    expect(joinLink('http://localhost:5173/', 'K7TQM')).toBe('http://localhost:5173/#/join/K7TQM');
  });
});
