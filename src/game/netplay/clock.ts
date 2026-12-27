/** Round trips to the others, and how far ahead of or behind them this phone is. */
import { DT } from '../config.ts';
import type { Packet } from './wire.ts';

export const TICK_MS = DT * 1000;
const SAMPLES = 9;
/** At most this much faster or slower. */
const LIMIT = 0.04;

interface Peer {
  trips: number[];
  /** Their clock, to be sent back, and when it came in. */
  time: number | null;
  heardAt: number;
  tick: number;
  still: boolean;
  /** Smoothed ticks that this phone is ahead of them. */
  ahead: number;
}

export interface Clock {
  hear(seat: number, packet: Packet, now: number, myTick: number): void;
  echo(seat: number, now: number): { echo: number | null; hold: number };
  /** Round trip in ms, or null if not measured yet. */
  trip(seat: number): number | null;
  samples(seat: number): number;
  /** How fast to run, near 1: the phone ahead runs slower, the one behind faster. */
  rate(seats: readonly number[]): number;
  /** Ticks behind the others right now, by their latest word. */
  behind(seats: readonly number[], now: number, myTick: number): number;
}

export function createClock(seats: number): Clock {
  const peers: Peer[] = Array.from({ length: seats }, () => ({
    trips: [],
    time: null,
    heardAt: 0,
    tick: 0,
    still: true,
    ahead: 0,
  }));

  const trip = (seat: number) => {
    const sorted = [...peers[seat]!.trips].sort((a, b) => a - b);
    return sorted.length ? sorted[Math.floor(sorted.length / 2)]! : null;
  };

  /** The tick a peer has probably reached by now. */
  const reached = (seat: number, now: number) => {
    const peer = peers[seat]!;
    if (peer.still) return peer.tick;
    return peer.tick + (now - peer.heardAt + (trip(seat) ?? 0) / 2) / TICK_MS;
  };

  const average = (list: readonly number[]) =>
    list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0;

  return {
    hear(seat, packet, now, myTick) {
      const peer = peers[seat]!;
      if (packet.echo !== null) {
        const sample = ((Math.floor(now) - packet.echo) >>> 0) - packet.hold;
        if (sample >= -2 && sample < 5000) {
          peer.trips.push(Math.max(0, sample));
          if (peer.trips.length > SAMPLES) peer.trips.shift();
        }
      }
      peer.time = packet.time;
      peer.heardAt = now;
      // Packets may overtake each other: a tick never goes back.
      peer.tick = Math.max(peer.tick, packet.tick);
      peer.still = packet.still;
      if (!packet.still) peer.ahead += (myTick - reached(seat, now) - peer.ahead) * 0.1;
    },
    echo(seat, now) {
      const { time, heardAt } = peers[seat]!;
      return { echo: time, hold: now - heardAt };
    },
    trip,
    samples: (seat) => peers[seat]!.trips.length,
    rate(others) {
      const ahead = average(others.map((seat) => peers[seat]!.ahead));
      return 1 - Math.min(LIMIT, Math.max(-LIMIT, ahead * 0.02));
    },
    behind: (others, now, myTick) => average(others.map((seat) => reached(seat, now))) - myTick,
  };
}
