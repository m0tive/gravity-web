/**
 * What each game event sounds like, as plain data. Pure: no Web Audio here.
 * The recipes aim at Paula-era chunk: square and triangle waves, and noise with a low sample rate.
 */
import type { GameEvent, ShotKind, World } from '../types.ts';

export type Wave = 'square' | 'triangle' | 'sawtooth' | 'noise';

export interface Layer {
  wave: Wave;
  /** Seconds after the voice starts. */
  at: number;
  dur: number;
  /** Peak level. */
  gain: number;
  /** Pitch in Hz. For noise, how often a new random value is drawn: lower is rougher. */
  freq: number;
  /** Pitch slides here over the layer's length. */
  to?: number;
  /** Fraction of `dur` held at full level before the decay. */
  hold?: number;
  filter?: { type: 'lowpass' | 'highpass' | 'bandpass'; freq: number; to?: number };
}

export type VoiceKind =
  | 'gun'
  | 'bombDrop'
  | 'turretShot'
  | 'explosion'
  | 'thud'
  | 'tick'
  | 'bump'
  | 'grind'
  | 'shipHit'
  | 'shipLost'
  | 'turretLost'
  | 'respawn'
  | 'land'
  | 'pickup'
  | 'deliver'
  | 'fuelLow'
  | 'won'
  | 'lost';

export interface Voice {
  kind: VoiceKind;
  /** -1 (left) to 1 (right). */
  pan: number;
  /** Higher survives when the voice cap is reached. */
  priority: number;
  /** The same kind on the same side is dropped if it comes again sooner than this. */
  minInterval: number;
  layers: Layer[];
  /** 0 to 1: how loud, by how far off it is. Full when not said. */
  level?: number;
}

export interface Heard {
  pan: number;
  level: number;
}

/** A sound this far to one side is all the way over; this far off, about half as loud. */
const SIDE = 400;
const HALF = 300;
const FAINTEST = 0.12;

/** Where a sound at `at` comes from, for a listener at `ear`. Pan in steps of a tenth. */
export function hear(ear: { x: number; y: number }, at: { x: number; y: number }): Heard {
  const dx = at.x - ear.x;
  const far = Math.hypot(dx, at.y - ear.y) / HALF;
  return {
    pan: Math.round(Math.max(-1, Math.min(1, dx / SIDE)) * 8) / 10,
    level: Math.max(FAINTEST, 1 / (1 + far * far)),
  };
}

export const DUEL_PAN = 0.35;

export function panFor(player: number, duel: boolean): number {
  if (!duel) return 0;
  return player % 2 === 0 ? -DUEL_PAN : DUEL_PAN;
}

/** Seconds from the start of a voice to its last sample. */
export function voiceDuration(voice: Voice): number {
  return voice.layers.reduce((end, l) => Math.max(end, l.at + l.dur), 0);
}

const PRIORITY: Record<VoiceKind, number> = {
  gun: 1,
  turretShot: 1,
  tick: 0,
  thud: 0,
  bombDrop: 1,
  bump: 2,
  grind: 1,
  shipHit: 2,
  explosion: 3,
  turretLost: 3,
  respawn: 3,
  land: 2,
  pickup: 3,
  deliver: 4,
  fuelLow: 4,
  shipLost: 4,
  won: 5,
  lost: 5,
};

const MIN_INTERVAL: Partial<Record<VoiceKind, number>> = {
  gun: 0.07,
  turretShot: 0.08,
  tick: 0.06,
  thud: 0.06,
  bump: 0.15,
  grind: 0.25,
  shipHit: 0.08,
  explosion: 0.09,
  turretLost: 0.09,
  land: 0.3,
  fuelLow: 1,
};

function voice(kind: VoiceKind, layers: Layer[], pan = 0): Voice {
  return { kind, pan, priority: PRIORITY[kind], minInterval: MIN_INTERVAL[kind] ?? 0.03, layers };
}

/** A run of square-wave notes, the last one held longer. */
function jingle(
  notes: readonly number[],
  step: number,
  gain: number,
  start = 0,
  wave: Wave = 'square',
): Layer[] {
  return notes.map((freq, i) => {
    const last = i === notes.length - 1;
    return {
      wave,
      at: start + i * step,
      dur: last ? step * 3 : step * 1.1,
      gain,
      freq,
      hold: last ? 0.3 : 0.7,
      filter: { type: 'lowpass', freq: 3500 },
    };
  });
}

/** C major pentatonic from C5, for deliveries. */
const SCALE = [523, 659, 784, 1047, 1175, 1319, 1568, 2093] as const;

function deliverNotes(count: number): number[] {
  const length = Math.min(SCALE.length, Math.max(3, count + 2));
  return SCALE.slice(0, length);
}

const FIRING: Record<ShotKind, (pan: number) => Voice> = {
  bullet: (pan) =>
    voice(
      'gun',
      [
        {
          wave: 'square',
          at: 0,
          dur: 0.07,
          gain: 0.24,
          freq: 880,
          to: 220,
          filter: { type: 'lowpass', freq: 3200 },
        },
      ],
      pan,
    ),
  bomb: (pan) =>
    voice('bombDrop', [{ wave: 'triangle', at: 0, dur: 0.22, gain: 0.3, freq: 420, to: 130 }], pan),
  turret: (pan) =>
    voice(
      'turretShot',
      [
        { wave: 'sawtooth', at: 0, dur: 0.13, gain: 0.18, freq: 330, to: 110 },
        { wave: 'noise', at: 0, dur: 0.05, gain: 0.12, freq: 5000 },
      ],
      pan,
    ),
};

/** A small shot ending: a thud in dirt, a tick off anything else. */
function smallImpact(dug: boolean): Voice {
  if (dug) {
    return voice('thud', [
      {
        wave: 'noise',
        at: 0,
        dur: 0.08,
        gain: 0.3,
        freq: 2500,
        to: 900,
        filter: { type: 'lowpass', freq: 800 },
      },
    ]);
  }
  return voice('tick', [
    { wave: 'square', at: 0, dur: 0.03, gain: 0.16, freq: 2100, to: 1700 },
    { wave: 'noise', at: 0, dur: 0.02, gain: 0.14, freq: 8000 },
  ]);
}

const IMPACTS: Record<ShotKind, (dug: boolean) => Voice> = {
  bullet: smallImpact,
  bomb: () =>
    voice('explosion', [
      {
        wave: 'noise',
        at: 0,
        dur: 0.7,
        gain: 0.6,
        freq: 6000,
        to: 700,
        filter: { type: 'lowpass', freq: 2600, to: 180 },
      },
      { wave: 'triangle', at: 0, dur: 0.45, gain: 0.5, freq: 150, to: 38 },
    ]),
  turret: smallImpact,
};

const actor = (event: GameEvent): number | null =>
  'player' in event ? event.player : event.type === 'shot' ? event.owner : null;

/**
 * The voices of an event as heard from seat `ear`'s ship: its own in the middle and in full, the
 * rest by where they are. The end is a win or a loss by that ship's team.
 */
export function voicesHeard(event: GameEvent, world: World, ear: number): Voice[] {
  const ship = world.ships[ear];
  if (!ship) return [];
  if (event.type === 'end') {
    const won = event.winner === ship.team;
    return voicesFor({ ...event, status: won ? 'won' : 'lost' }, world);
  }
  if (event.type === 'fuelLow' && event.player !== ear) return [];
  const mine = actor(event) === ear;
  const at = 'x' in event ? event : world.ships[actor(event) ?? ear];
  const heard = mine || !at ? { pan: 0, level: 1 } : hear(ship, at);
  return voicesFor(event, world).map((v) => ({ ...v, ...heard }));
}

export function voicesFor(event: GameEvent, world: Pick<World, 'level'>): Voice[] {
  const duel = world.level.mode === 'duel';
  const pan = 'player' in event ? panFor(event.player, duel) : 0;

  switch (event.type) {
    // Dozens at once, under the noise of the explosion that made them.
    case 'chip':
      return [];
    case 'shot':
      return [FIRING[event.kind](event.owner < 0 ? 0 : panFor(event.owner, duel))];
    case 'impact':
      return [IMPACTS[event.kind](event.dug)];
    case 'bump': {
      // 0 (a graze that costs nothing) to 1 (a third of the shield or more).
      const force = Math.min(1, Math.max(0, event.damage) / 33);
      return [
        voice(
          'bump',
          [
            {
              wave: 'triangle',
              at: 0,
              dur: 0.09 + 0.1 * force,
              gain: 0.18 + 0.42 * force,
              freq: 140,
              to: 55,
            },
            {
              wave: 'noise',
              at: 0,
              dur: 0.05 + 0.1 * force,
              gain: 0.08 + 0.27 * force,
              freq: 3000,
              to: 1000,
              filter: { type: 'lowpass', freq: 900 + 1200 * force },
            },
          ],
          pan,
        ),
      ];
    }
    case 'plough':
      return [
        voice(
          'grind',
          [
            {
              wave: 'noise',
              at: 0,
              dur: 0.22,
              gain: 0.26,
              freq: 1400,
              to: 700,
              hold: 0.5,
              filter: { type: 'lowpass', freq: 700 },
            },
            { wave: 'triangle', at: 0, dur: 0.12, gain: 0.22, freq: 90, to: 55 },
          ],
          pan,
        ),
      ];
    // The grind of digging, higher and thinner: metal on rock.
    case 'scrape':
      return [
        voice(
          'grind',
          [
            {
              wave: 'noise',
              at: 0,
              dur: 0.25,
              gain: 0.24,
              freq: 4200,
              to: 2600,
              hold: 0.5,
              filter: { type: 'lowpass', freq: 3200 },
            },
            { wave: 'square', at: 0, dur: 0.1, gain: 0.05, freq: 210, to: 160 },
          ],
          pan,
        ),
      ];
    case 'shipHit':
      return [
        voice(
          'shipHit',
          [
            { wave: 'square', at: 0, dur: 0.12, gain: 0.2, freq: 520, to: 130 },
            { wave: 'noise', at: 0, dur: 0.09, gain: 0.25, freq: 4500 },
          ],
          pan,
        ),
      ];
    case 'shipLost':
      return [
        voice(
          'shipLost',
          [
            {
              wave: 'noise',
              at: 0,
              dur: 1.2,
              gain: 0.65,
              freq: 7000,
              to: 500,
              hold: 0.1,
              filter: { type: 'lowpass', freq: 3500, to: 150 },
            },
            { wave: 'square', at: 0, dur: 0.6, gain: 0.22, freq: 320, to: 40 },
            { wave: 'triangle', at: 0.05, dur: 0.8, gain: 0.5, freq: 100, to: 30 },
          ],
          pan,
        ),
      ];
    case 'turretLost':
      return [
        voice('turretLost', [
          {
            wave: 'noise',
            at: 0,
            dur: 0.4,
            gain: 0.45,
            freq: 5000,
            to: 1200,
            filter: { type: 'lowpass', freq: 3000, to: 400 },
          },
          { wave: 'square', at: 0, dur: 0.25, gain: 0.18, freq: 260, to: 60 },
        ]),
      ];
    case 'respawn':
      return [voice('respawn', jingle([262, 392, 523, 784], 0.06, 0.16, 0, 'triangle'), pan)];
    case 'land':
      return [
        voice(
          'land',
          [
            { wave: 'triangle', at: 0, dur: 0.12, gain: 0.35, freq: 110, to: 60 },
            {
              wave: 'noise',
              at: 0,
              dur: 0.05,
              gain: 0.1,
              freq: 2000,
              filter: { type: 'lowpass', freq: 700 },
            },
          ],
          pan,
        ),
      ];
    case 'pickup':
      return [voice('pickup', jingle([660, 990], 0.08, 0.15), pan)];
    case 'deliver':
      return [voice('deliver', jingle(deliverNotes(event.count), 0.075, 0.14), pan)];
    case 'fuelLow':
      return [
        voice(
          'fuelLow',
          [0, 0.18].map((at) => ({
            wave: 'square',
            at,
            dur: 0.1,
            gain: 0.12,
            freq: 988,
            hold: 0.8,
          })),
          pan,
        ),
      ];
    case 'end':
      // Late enough to let the last explosion speak first.
      return event.status === 'won'
        ? [voice('won', jingle([523, 659, 784, 659, 784, 1047], 0.11, 0.16, 0.45))]
        : [voice('lost', jingle([392, 370, 349, 262], 0.2, 0.16, 0.45))];
  }
}
