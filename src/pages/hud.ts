/**
 * The in-game read-outs. React builds the elements once; after that they are written here, and
 * only when a value changes, so that nothing re-renders while flying.
 */
import { DUEL_KILLS, IMPACT, LANDING, SHIP } from '../game/config.ts';
import type { World } from '../game/types.ts';
import { clockText, percent } from './format.ts';

/** At or below this share, the warning shows. */
const LOW_FUEL = 20;
const LOW_SHIELD = 30;

export function createHudWriter(root: HTMLElement): (world: World, seconds: number) => void {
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
  /** Flash the shield gauge when it has taken damage since the last frame. */
  const hit = (player: number, shield: number) => {
    const before = shields.get(player);
    shields.set(player, shield);
    if (before === undefined || shield > before - 0.5) return;
    elements
      .get(`${player}:shield`)
      ?.parentElement?.animate(
        [{ backgroundColor: '#ff7a7a' }, { backgroundColor: 'rgb(255 122 122 / 0%)' }],
        { duration: 500, easing: 'ease-in' },
      );
  };

  const gauge = (player: number, name: string, share: number, low: boolean) => {
    put(player, name, `${share}${low ? '!' : ''}`, (element) => {
      element.style.setProperty('--share', String(share / 100));
      element.toggleAttribute('data-low', low);
      element.setAttribute('aria-valuenow', String(share));
    });
  };

  return (world, seconds) => {
    for (const ship of world.ships) {
      const p = ship.player;
      const fuel = percent(ship.fuel, SHIP.fuel);
      const shield = percent(ship.shield, SHIP.shield);
      gauge(p, 'fuel', fuel, fuel <= LOW_FUEL);
      gauge(p, 'shield', shield, shield <= LOW_SHIELD);
      hit(p, ship.shield);
      const speed = Math.round(Math.hypot(ship.vx, ship.vy));
      const fast = speed > LANDING.maxSpeed;
      const text = !ship.alive
        ? ''
        : ship.landed
          ? 'Landed'
          : // Below the first limit nothing hurts; below the second only the legs can take it.
            `Speed ${speed} ${fast ? 'fast' : speed > IMPACT.safeSpeed ? 'ok to land' : 'safe'}`;
      put(p, 'speed', text, (element) => {
        element.textContent = text;
        element.toggleAttribute('data-fast', fast && ship.alive && !ship.landed);
      });
      // Bombs refill on a pad a fraction at a time; only whole ones can be dropped.
      put(p, 'bombs', String(Math.floor(ship.bombs)));
      const low = ship.alive && fuel <= LOW_FUEL && world.status === 'playing';
      put(p, 'warning', low ? (fuel === 0 ? 'Out of fuel' : 'Low fuel') : '');
      if (world.level.mode === 'duel') {
        put(p, 'kills', `${ship.kills}/${DUEL_KILLS}`);
      } else {
        const delivered = world.pods.filter((pod) => pod.state === 'delivered').length;
        put(p, 'lives', String(Math.max(0, ship.lives)));
        put(p, 'pods', `${delivered}/${world.pods.length}`);
        put(p, 'cargo', ship.cargo > 0 ? `${ship.cargo} aboard` : '');
        put(p, 'clock', clockText(seconds));
      }
    }
  };
}
