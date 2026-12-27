import { describe, expect, it } from 'vitest';
import type { GameEvent, World } from '../types.ts';
import { DUEL_PAN, hear, voiceDuration, voicesFor, voicesHeard } from './voices.ts';
import type { Voice } from './voices.ts';

const world = (mode: 'solo' | 'duel') => ({ level: { mode } as World['level'] });

function one(event: GameEvent, mode: 'solo' | 'duel' = 'solo'): Voice {
  const voices = voicesFor(event, world(mode));
  expect(voices).toHaveLength(1);
  return voices[0]!;
}

const at = { x: 0, y: 0 };

describe('voicesFor', () => {
  it('tells the three shots apart', () => {
    expect(one({ type: 'shot', kind: 'bullet', owner: 0, ...at }).kind).toBe('gun');
    expect(one({ type: 'shot', kind: 'bomb', owner: 0, ...at }).kind).toBe('bombDrop');
    expect(one({ type: 'shot', kind: 'turret', owner: -1, ...at }).kind).toBe('turretShot');
  });

  it('picks the impact by weapon and by what was hit', () => {
    expect(one({ type: 'impact', kind: 'bomb', owner: 0, dug: false, ...at }).kind).toBe(
      'explosion',
    );
    expect(one({ type: 'impact', kind: 'bullet', owner: 0, dug: true, ...at }).kind).toBe('thud');
    expect(one({ type: 'impact', kind: 'bullet', owner: 0, dug: false, ...at }).kind).toBe('tick');
  });

  it('makes a harder bump louder', () => {
    const level = (damage: number) =>
      one({ type: 'bump', player: 0, damage, dug: false, ...at }).layers[0]!.gain;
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
    expect(one({ type: 'shot', kind: 'bullet', owner: 1, ...at }, 'duel').pan).toBe(DUEL_PAN);
    expect(one({ type: 'shot', kind: 'bomb', owner: 0, ...at }, 'duel').pan).toBe(-DUEL_PAN);
  });

  it('has a different jingle for winning and losing', () => {
    expect(one({ type: 'end', status: 'won', winner: null }).kind).toBe('won');
    expect(one({ type: 'end', status: 'lost', winner: null }).kind).toBe('lost');
  });
});

describe('heard from one ship', () => {
  const at = (x: number, player: number, team: number) => ({ x, y: 100, player, team });
  const world = {
    level: { mode: 'duel' },
    ships: [at(100, 0, 0), at(900, 1, 1)],
  } as unknown as World;
  const shot = (owner: number, x: number): GameEvent => ({
    type: 'shot',
    kind: 'bullet',
    owner,
    x,
    y: 100,
  });

  it('puts your own in the middle and in full, from either seat', () => {
    expect(voicesHeard(shot(1, 900), world, 1)[0]).toMatchObject({ pan: 0, level: 1 });
  });

  it('pans the other by side, quieter the further off', () => {
    const near = voicesHeard(shot(1, 250), world, 0)[0]!;
    const far = voicesHeard(shot(1, 900), world, 0)[0]!;
    expect(near.pan).toBeGreaterThan(0);
    expect(far.pan).toBeGreaterThan(near.pan);
    expect(far.level!).toBeLessThan(near.level!);
    expect(voicesHeard(shot(0, 100), world, 1)[0]!.pan).toBeLessThan(0);
    expect(hear({ x: 0, y: 0 }, { x: 99999, y: 0 })).toEqual({ pan: 0.8, level: 0.12 });
  });

  it('ends in a win or a loss by your team', () => {
    const end: GameEvent = { type: 'end', status: 'won', winner: 1 };
    expect(voicesHeard(end, world, 1)[0]!.kind).toBe('won');
    expect(voicesHeard(end, world, 0)[0]!.kind).toBe('lost');
  });
});
