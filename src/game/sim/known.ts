/**
 * A few fixed runs and the hashes they must give, on every engine. Used by the tests and by the
 * page at #/check. The pilots draw only on integer random numbers and plain arithmetic.
 */
import { compileLevel, findLevel } from '../levels/index.ts';
import { findArena } from '../levels/arenas.ts';
import { NO_INPUT, type ShipInput, type World } from '../types.ts';
import { generator } from './bits.ts';
import { createWorld, hashWorld, startRecording, stepWorld } from './index.ts';

/** Random thumbs for `players` ships, holding each choice for a while. */
export function randomPilots(seed: number, players: number): () => ShipInput[] {
  const random = generator(seed);
  const held: ShipInput[] = Array.from({ length: players }, () => ({ ...NO_INPUT }));
  return () =>
    held.map((input, i) => {
      if (random() > 0.06) return input;
      held[i] = {
        turn: random() * 2 - 1,
        heading: random() < 0.3 ? random() * 6 - 3 : null,
        thrust: random() < 0.55,
        fire: random() < 0.4,
        bomb: random() < 0.15,
      };
      return held[i];
    });
}

interface Run {
  name: string;
  level: string;
  players: number;
  seed: number;
}

export const RUNS: readonly Run[] = [
  { name: 'duel', level: 'the-bowl-duel', players: 2, seed: 1 },
  { name: 'two against two', level: 'the-bowl-duel', players: 4, seed: 2 },
  { name: 'turrets', level: 'watchtower', players: 1, seed: 3 },
];

const STEPS = 1500;

/** Ships that keep being put in the thick of it, so that the run has fights, losses and digging. */
function stir(world: World, random: () => number): void {
  const x = world.level.terrain.width / 2 - 100 + random() * 200;
  const y = 150 + random() * 300;
  world.ships.forEach((ship, i) => {
    if (!ship.alive) return;
    Object.assign(ship, { x: x + i * 30 - 45, y, vx: 0, vy: 0, landed: false, landedOn: null });
    ship.grace = 0;
  });
  // Nobody wins or runs out, however long it goes on.
  world.scores.fill(0);
  if (world.level.mode === 'solo') world.ships[0]!.lives = 3;
}

/** The answers. They change whenever the rules or a map do; check another engine when they do. */
export const KNOWN: Record<string, string> = {
  duel: '3lsyem 1glpgcx ikjfzn 40p0o3 4pxfat a60f1f j072p 15c34lh 1syeeqj pd5sc2 lymcjo 1kyw7bf vv1ynb ciip36 131gdot',
  'two against two':
    'iaor24 nr7goq 1wawyac 1d35vir w7g0c1 1q52tl zi7ktb 1awckcy 1vrj91f uue6fl 17rvqkt z4kood 2i8cpa 1yhcj4g owda5g',
  turrets:
    '1qvswpg 1bsu8mi u9mcc9 7eqk7y 10nc70n 8qq1hw gxnsar y0p591 1soggzi 1gksu83 qe4s10 v20slz 5p7xd1 111gh7y rp3r46',
};

/** One hash every 100 steps, folded into one string. Yields now and then, to share the thread. */
export function* playing({ level, players, seed }: Run): Generator<void, string> {
  const source = findArena(level) ?? findLevel(level)!;
  const world = createWorld(compileLevel(source), seed, players);
  startRecording(world);
  const pilots = randomPilots(seed * 31, players);
  const random = generator(seed * 77);
  const hashes: string[] = [];
  for (let i = 1; i <= STEPS; i++) {
    if (players > 1 && i % 150 === 0) stir(world, random);
    stepWorld(world, pilots());
    if (i % 100 === 0) {
      hashes.push(hashWorld(world).toString(36));
      yield;
    }
  }
  return hashes.join(' ');
}

export function play(run: Run): string {
  const steps = playing(run);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/** A short name for a set of answers, to compare by eye. */
export function checkCode(answers: readonly string[]): string {
  let hash = 0x811c9dc5;
  for (const char of answers.join('|')) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  }
  return (hash >>> 0).toString(36).toUpperCase().padStart(7, '0');
}
