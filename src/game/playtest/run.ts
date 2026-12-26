/** Flies a mission with the autopilot and counts what happened. */
import { DT, SHIP, TURRET } from '../config.ts';
import { compileLevel, findLevel } from '../levels/index.ts';
import { createWorld, stepWorld } from '../sim/index.ts';
import type { GameEvent, Level, World } from '../types.ts';
import { createPilot, type PilotStyle } from './autopilot.testing.ts';

export interface Report {
  status: World['status'];
  seconds: number;
  livesLost: number;
  delivered: number;
  /** Shield lost to walls and to turret shots. */
  wallDamage: number;
  turretDamage: number;
  turretHits: number;
  /** Seconds of engine burnt between visits to the home pad. */
  fuelPerTrip: number[];
  lowestShield: number;
  lowestFuel: number;
  openLandings: number;
  openLandingDamage: number;
  neutralLandings: number;
  dirtDug: number;
  shotsDug: number;
  turretLost: boolean;
  /** Times the ship sat still without counting as landed. */
  stuckHops: number;
  log: string[];
}

export function play(
  style: PilotStyle,
  change: (level: Level) => void = () => {},
  limit = 400,
  id = 'first-descent',
): Report {
  const level = compileLevel(findLevel(id)!);
  change(level);
  const world = createWorld(level);
  const pilot = createPilot(style);
  const dirt = () => level.terrain.cells.reduce((n, m) => n + (m === 1 ? 1 : 0), 0);
  const dirtBefore = dirt();
  const report: Report = {
    status: 'playing',
    seconds: 0,
    livesLost: 0,
    delivered: 0,
    wallDamage: 0,
    turretDamage: 0,
    turretHits: 0,
    fuelPerTrip: [],
    lowestShield: SHIP.shield,
    lowestFuel: SHIP.fuel,
    openLandings: 0,
    openLandingDamage: 0,
    neutralLandings: 0,
    dirtDug: 0,
    shotsDug: 0,
    turretLost: false,
    stuckHops: 0,
    log: [],
  };
  let burnt = 0;
  let previous: GameEvent[] = [];
  const ship = world.ships[0]!;
  const note = (text: string) =>
    report.log.push(
      `${(world.tick * DT).toFixed(1)}s ${text} @${Math.round(ship.x)},${Math.round(ship.y)} fuel ${ship.fuel.toFixed(0)} shield ${ship.shield.toFixed(0)}`,
    );
  while (world.status === 'playing' && world.tick * DT < limit) {
    const input = pilot.control(world);
    const fuel = ship.fuel;
    const shield = ship.shield;
    stepWorld(world, [input]);
    if (ship.fuel < fuel) burnt += fuel - ship.fuel;
    if (ship.alive) {
      report.lowestShield = Math.min(report.lowestShield, ship.shield);
      report.lowestFuel = Math.min(report.lowestFuel, ship.fuel);
    }
    const hit = world.events.some((e) => e.type === 'shipHit');
    for (const e of world.events) {
      if (e.type === 'shipHit') {
        report.turretHits += 1;
        report.turretDamage += Math.min(shield, TURRET.damage);
        note('turret hit');
      } else if (e.type === 'bump' && e.damage > 0 && !hit) {
        report.wallDamage += Math.min(shield, e.damage);
        note(`knock ${e.damage.toFixed(0)} while ${pilot.status()}`);
      } else if (e.type === 'land') {
        if (e.pad === null) {
          report.openLandings += 1;
          report.openLandingDamage += Math.max(0, shield - ship.shield);
        } else if (level.pads[e.pad]!.owner === null) report.neutralLandings += 1;
        note(`land ${e.pad === null ? 'open ground' : `pad ${e.pad}`}`);
      } else if (e.type === 'shipLost') {
        report.livesLost += 1;
        note(`SHIP LOST while ${pilot.status()} ${previous.map((p) => p.type).join()}`);
      } else if (e.type === 'deliver') {
        report.fuelPerTrip.push(Math.round(burnt * 10) / 10);
        burnt = 0;
        note(`deliver ${e.count}`);
      } else if (e.type === 'pickup') note('pickup');
      else if (e.type === 'turretLost') {
        report.turretLost = true;
        note('turret destroyed');
      } else if (e.type === 'impact' && e.dug && e.kind === 'bullet') report.shotsDug += 1;
    }
    previous = world.events;
  }
  report.status = world.status;
  report.stuckHops = pilot.hops();
  report.seconds = Math.round(world.tick * DT * 10) / 10;
  report.delivered = world.pods.filter((p) => p.state === 'delivered').length;
  report.dirtDug = dirtBefore - dirt();
  return report;
}
