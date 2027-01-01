/**
 * The in-game read-outs. React builds the elements once; after that they are written here, and
 * only when a value changes, so that nothing re-renders while flying.
 */
import { DT, DUEL_KILLS, IMPACT, LANDING, SHIP } from '../game/config.ts';
import { liesOnHard } from '../game/sim/ship.ts';
import type { World } from '../game/types.ts';
import { clockText, percent, shieldTone, speedReadout, type Readout } from './format.ts';

/** At or below this share, the warning shows. */
const LOW_FUEL = 20;
/** The speed's number is written at most this often: a tenth of a second, as the clock shows. */
const SPEED_STEPS = Math.round(0.1 / DT);

/** `own` is your seat online: your ship alone, read out as when flying alone. */
export function createHudWriter(
  root: HTMLElement,
  own?: number,
): (world: World, seconds: number, settled?: boolean) => void {
  const written = new Map<string, string>();
  const elements = new Map<string, HTMLElement | null>();

  const put = (
    player: number,
    name: string,
    value: string,
    apply: (element: HTMLElement) => void = (element) => (element.textContent = value),
  ) => {
    const key = `${player}:${name}`;
    if (written.get(key) === value) return;
    let element = elements.get(key);
    if (element === undefined) {
      element = root.querySelector<HTMLElement>(`[data-player="${player}"] [data-hud="${name}"]`);
      elements.set(key, element);
    }
    if (!element) return;
    written.set(key, value);
    apply(element);
  };

  const shields = new Map<number, number>();
  /** What the speed last said, apart from its number, and in which tenth it was written. */
  const speeds = new Map<number, { saying: string; tenth: number }>();
  /** Flash the shield gauge when it has taken damage since the last frame. */
  const hit = (player: number, shield: number) => {
    const before = shields.get(player);
    shields.set(player, shield);
    if (before === undefined || shield > before - 0.5) return;
    // The bar and its plate flash white, then red, and are done: flat steps, nothing moves.
    elements
      .get(`${player}:shield`)
      ?.animate([{ backgroundColor: '#ffffff' }, { backgroundColor: '#ff6655' }], {
        duration: 500,
        easing: 'steps(2, jump-none)',
      });
  };

  const gauge = (player: number, name: string, share: number, tone: string) => {
    put(player, name, `${share}:${tone}`, (element) => {
      element.style.setProperty('--share', String(share / 100));
      element.setAttribute('data-tone', tone);
      element.setAttribute('aria-valuenow', String(share));
    });
  };

  return (world, seconds, settled = false) => {
    const tenth = Math.floor(world.tick / SPEED_STEPS);
    for (const ship of world.ships) {
      const p = ship.player;
      const fuel = percent(ship.fuel, SHIP.fuel);
      const shield = percent(ship.shield, SHIP.shield);
      gauge(p, 'fuel', fuel, fuel <= LOW_FUEL ? 'red' : 'blue');
      gauge(p, 'shield', shield, shieldTone(shield));
      hit(p, ship.shield);
      const duel = own === undefined && world.level.mode === 'duel';
      const resting = !ship.alive || ship.landed;
      const lying = !resting && liesOnHard(world, ship);
      const readout: Readout = lying
        ? { text: 'On its side', tone: 'red' }
        : speedReadout(Math.hypot(ship.vx, ship.vy), IMPACT.safeSpeed, LANDING.maxSpeed);
      const word = ship.landed ? 'Landed' : readout.text;
      // In a duel the label between the two sides says "Speed".
      const text = !ship.alive ? '' : resting || lying || duel ? word : `Speed ${word}`;
      const tone = resting ? 'green' : readout.tone;
      // A new word or tone shows at once; a new number waits for the next tenth.
      const saying = `${tone}:${text.replace(/\d+/, '')}`;
      const said = speeds.get(p);
      if (settled || said?.saying !== saying || said.tenth !== tenth) {
        speeds.set(p, { saying, tenth });
        put(p, 'speed', text, (element) => {
          element.textContent = text;
          element.setAttribute('data-tone', tone);
        });
      }
      // Bombs refill on a pad a fraction at a time; only whole ones can be dropped.
      const bombs = Math.floor(ship.bombs);
      put(p, 'bombs', String(bombs), (element) => {
        element.style.setProperty('--share', String(bombs / SHIP.bombs));
        element.setAttribute('aria-valuenow', String(bombs));
      });
      const low = ship.alive && fuel <= LOW_FUEL && world.status === 'playing';
      put(p, 'warning', low ? (fuel === 0 ? 'Out of fuel' : 'Low fuel') : '');
      if (duel) {
        const score = world.scores[ship.team] ?? 0;
        put(p, 'kills', String(score), (element) => {
          element.textContent = String(score);
          element.setAttribute('aria-label', `${score} of ${DUEL_KILLS}`);
        });
      } else if (own !== undefined) {
        put(p, 'clock', clockText(seconds));
      } else {
        const delivered = world.pods.filter((pod) => pod.state === 'delivered').length;
        put(p, 'lives', String(Math.max(0, ship.lives)));
        put(p, 'pods', `${delivered}/${world.pods.length}`);
        const aboard = world.pods.filter((pod) => pod.state === 'carried');
        const heavy = ship.cargo > aboard.length;
        const load = heavy ? 'Heavy' : `${aboard.length} aboard`;
        put(p, 'cargo', ship.cargo > 0 ? load : '');
        put(p, 'clock', clockText(seconds));
      }
    }
  };
}
