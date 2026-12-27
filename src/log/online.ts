/** Watches an online room and its matches from outside: phases, scores and the heartbeat. */
import type { OnlineMatch } from '../game/online/match.ts';
import type { Match, Room } from '../net/room.ts';
import { createBeat } from './beat.ts';
import { usage } from './counts.ts';
import { note, noteLater } from './index.ts';

/** Seats as counts: no ids. Returns the undo. */
export function watchRoom(room: Room): () => void {
  let was = '';
  const look = () => {
    const { role, phase, problem, levelId, seats } = room.state();
    const links: Record<string, number> = {};
    for (const seat of seats) if (!seat.you) links[seat.link] = (links[seat.link] ?? 0) + 1;
    const now = {
      role,
      phase,
      ...(problem && { problem }),
      map: levelId,
      seats: seats.length,
      ready: seats.filter((seat) => seat.ready).length,
      links,
    };
    const text = JSON.stringify(now);
    if (text === was) return;
    was = text;
    note('room', now);
  };
  look();
  return room.subscribe(look);
}

export function watchMatch(game: OnlineMatch, room: Room, match: Match, bot: boolean): () => void {
  note('match start', {
    match: match.matchId,
    map: match.levelId,
    players: match.seats.length,
    yourShip: game.seat,
    bot,
    ...usage(),
  });
  const round = Math.round;
  const rtt = () => Math.max(0, ...room.state().seats.map((s) => (s.you ? 0 : (s.rtt ?? 0))));
  const beat = createBeat((frames) => {
    const { waited, desyncs, repairs, rewinds, maxRewind } = game.net.stats();
    note('beat', {
      tick: game.net.tick(),
      ...frames,
      net: game.net.status().phase,
      rtt: round(rtt()),
      waited,
      desyncs,
      repairs,
      rewinds,
      maxRewind,
      ...usage(),
    });
  });

  let { screen, menu, mine, theirs, slow } = game.state();
  const offState = game.subscribe(() => {
    const next = game.state();
    if (next.screen.kind !== screen.kind) {
      const { kind } = next.screen;
      note('match screen', {
        screen: kind,
        ...(next.screen.kind === 'end' && {
          ending: next.screen.ending,
          time: next.time && round(next.time),
          ...usage(),
        }),
        ...(next.screen.kind === 'broken' && { why: next.screen.why }),
        score: `${next.mine}-${next.theirs}`,
        tick: game.net.tick(),
      });
    }
    if (next.menu !== menu) note(next.menu ? 'menu opened' : 'menu closed');
    if (next.mine !== mine || next.theirs !== theirs) {
      noteLater('score', { you: next.mine, them: next.theirs });
    }
    if (next.slow !== slow) noteLater('slow connection', { rtt: next.slow });
    ({ screen, menu, mine, theirs, slow } = next);
  });
  const offFrames = game.onElapsed((seconds, { events }) => {
    for (const event of events) {
      if (event.type !== 'shipLost') continue;
      noteLater('ship lost', { ship: event.player, ...event.cause, tick: game.net.tick() });
    }
    const { kind } = screen;
    if (kind === 'end' || kind === 'broken') beat.reset();
    else beat.frame(seconds);
  });
  return () => {
    offState();
    offFrames();
    note('match closed', { screen: screen.kind, tick: game.net.tick(), ...usage() });
  };
}
