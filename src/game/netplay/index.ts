/**
 * Rollback: keeps 2 to 4 phones in the same game. Pure: the clock and the network are passed in.
 *
 * Making one: a fresh `createWorld(level, match.seed, players)` when the room starts, then
 *
 *   const net = createNetplay({ world, you, matchId, sendPacket, sendMessage, now });
 *   room.onPacket(net.packet); room.onApp(net.message); room.onGone(net.gone);
 *
 * Once per animation frame: `const { events, steps, alpha } = net.frame(elapsedMs, read)`. Then
 * play `events` (the renderer's onEvents and the sound's onStep read them from `world.events`),
 * and draw the world with each ship at `net.drawn(seat, alpha)`. Never step or change the world
 * yourself. Something must empty `level.terrain.dirty`, as the renderer does.
 *
 * `net.status()` is the same object until it changes, so it can feed React. Keep calling `frame`
 * and keep the room open on the result screen: the others may still need your last buttons.
 *
 * Own buttons take effect 2 ticks later. Missing buttons are guessed as the last known, and a
 * wrong guess is put right by rewinding, at most 12 ticks. Events from guesses (shots, impacts,
 * bumps, hits) come at once and may turn out not to have happened; lost ships, scores, respawns
 * and the end only come once certain.
 */
export { createNetplay, DELAY, MAX_AHEAD } from './engine.ts';
export { quantize } from './input.ts';
export type { Drawn } from './smoothing.ts';
export type { FrameResult, Netplay, NetplayOptions, NetStatus } from './types.ts';
