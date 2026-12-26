import { describe, expect, it } from 'vitest';
import type { GameEvent, World } from '../types.ts';
import { DUEL_PAN, voiceDuration, voicesFor } from './voices.ts';
import type { Voice } from './voices.ts';

function world(mode: 'solo' | 'duel'): Pick<World, 'level' | 'ships'> {
  return {
    level: { mode } as World['level'],
    ships: [
      { player: 0, x: 0, y: 0 },
      { player: 1, x: 500, y: 0 },
    ] as World['ships'],
  };
}

function one(event: GameEvent, mode: 'solo' | 'duel' = 'solo'): Voice {
  const voices = voicesFor(event, world(mode));
  expect(voices).toHaveLength(1);
  return voices[0]!;
}

const at = { x: 0, y: 0 };

describe('voicesFor', () => {
  it('tells the three shots apart', () => {
    expect(one({ type: 'shot', kind: 'bullet', ...at }).kind).toBe('gun');
    expect(one({ type: 'shot', kind: 'bomb', ...at }).kind).toBe('bombDrop');
    expect(one({ type: 'shot', kind: 'turret', ...at }).kind).toBe('turretShot');
  });

  it('picks the impact by weapon and by what was hit', () => {
    expect(one({ type: 'impact', kind: 'bomb', dug: false, ...at }).kind).toBe('explosion');
    expect(one({ type: 'impact', kind: 'bullet', dug: true, ...at }).kind).toBe('thud');
    expect(one({ type: 'impact', kind: 'bullet', dug: false, ...at }).kind).toBe('tick');
  });

  it('makes a harder bump louder', () => {
    const level = (damage: number) =>
      one({ type: 'bump', player: 0, damage, ...at }).layers[0]!.gain;
    expect(level(20)).toBeGreaterThan(level(2));
    expect(level(1000)).toBe(level(100));
  });

  it('plays a longer arpeggio for more pods, up to a limit', () => {
    const length = (count: number) =>
      voiceDuration(one({ type: 'deliver', player: 0, count, ...at }));
    expect(length(3)).toBeGreaterThan(length(1));
    expect(length(50)).toBe(length(8));
  });

  it('pans the players apart in a duel only', () => {
    expect(one({ type: 'fuelLow', player: 0 }, 'duel').pan).toBe(-DUEL_PAN);
    expect(one({ type: 'fuelLow', player: 1 }, 'duel').pan).toBe(DUEL_PAN);
    expect(one({ type: 'fuelLow', player: 1 }, 'solo').pan).toBe(0);
    expect(one({ type: 'shot', kind: 'bullet', x: 495, y: 3 }, 'duel').pan).toBe(DUEL_PAN);
    expect(one({ type: 'shot', kind: 'bomb', x: 4, y: 3 }, 'duel').pan).toBe(-DUEL_PAN);
  });

  it('has a different jingle for winning and losing', () => {
    expect(one({ type: 'end', status: 'won', winner: null }).kind).toBe('won');
    expect(one({ type: 'end', status: 'lost', winner: null }).kind).toBe('lost');
  });
});
