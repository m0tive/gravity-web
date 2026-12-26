import { NO_INPUT } from '../types.ts';
import { ButtonState, hitButton } from './buttons.ts';
import type { ButtonName, Square } from './buttons.ts';
import { createOverlay, el } from './overlay.ts';
import type { InputSource } from './source.ts';
import { moveStick, startStick, STICK } from './stick.ts';
import type { Bounds, Stick } from './stick.ts';
import './input.css';

function size(div: HTMLElement, radius: number): void {
  div.style.width = div.style.height = `${radius * 2}px`;
}

/** A floating stick under one thumb, FIRE and BOMB under the other. */
export function createStickTouch(host: HTMLElement, side: 'left' | 'right'): InputSource {
  let stick: Stick | null = null;
  let stickId: number | null = null;
  const buttons = new ButtonState();

  const overlay = createOverlay(host, {
    down(e) {
      if (e.target === buttonZone) {
        buttons.set(e.pointerId, hitButton(e.clientX, e.clientY, squares()));
        drawButtons();
        return true;
      }
      if (e.target !== stickZone || stickId !== null) return false;
      const p = locate(e);
      stickId = e.pointerId;
      stick = startStick(p.x, p.y, p.bounds);
      root.classList.add('gw-touch--used');
      drawStick();
      return true;
    },
    move(e) {
      if (e.pointerId === stickId && stick) {
        const p = locate(e);
        stick = moveStick(stick, p.x, p.y, p.bounds);
        drawStick();
      } else if (buttons.has(e.pointerId)) {
        buttons.set(e.pointerId, hitButton(e.clientX, e.clientY, squares()));
        drawButtons();
      }
    },
    lift(id) {
      if (id === stickId) {
        stickId = null;
        stick = null;
        drawStick();
      }
      buttons.lift(id);
      drawButtons();
    },
  });
  const { root, safe } = overlay;
  root.classList.toggle('gw-touch--mirrored', side === 'right');
  const stickZone = el(root, 'gw-touch__zone gw-touch__zone--stick');
  const buttonZone = el(root, 'gw-touch__zone gw-touch__zone--buttons');
  // Above the zones, so the buttons it holds are drawn over them.
  root.appendChild(safe);
  const hint = el(safe, 'gw-touch__hint');
  size(hint, STICK.outer);
  size(el(hint, 'gw-touch__hint-inner'), STICK.inner);
  const ring = el(root, 'gw-touch__ring');
  size(ring, STICK.outer);
  size(el(ring, 'gw-touch__ring-inner'), STICK.inner);
  const knob = el(root, 'gw-touch__knob');
  const faces: Record<ButtonName, HTMLDivElement> = {
    fire: el(safe, 'gw-touch__button gw-touch__button--fire', 'FIRE'),
    bomb: el(safe, 'gw-touch__button gw-touch__button--bomb', 'BOMB'),
  };

  /** Pointer position and safe bounds, both relative to the overlay. */
  const locate = (e: PointerEvent): { x: number; y: number; bounds: Bounds } => {
    const r = root.getBoundingClientRect();
    const s = safe.getBoundingClientRect();
    return {
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      bounds: {
        left: s.left - r.left,
        top: s.top - r.top,
        right: s.right - r.left,
        bottom: s.bottom - r.top,
      },
    };
  };

  const squares = (): Square[] =>
    (['fire', 'bomb'] as const).map((name) => {
      const r = faces[name].getBoundingClientRect();
      return { name, x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 };
    });

  const drawStick = () => {
    root.classList.toggle('gw-touch--steering', stick !== null);
    ring.classList.toggle('gw-touch--thrust', stick?.thrust ?? false);
    knob.classList.toggle('gw-touch--thrust', stick?.thrust ?? false);
    if (!stick) return;
    const dx = stick.x - stick.baseX;
    const dy = stick.y - stick.baseY;
    const k = stick.armed ? Math.min(1, STICK.outer / (Math.hypot(dx, dy) || 1)) : 0;
    ring.style.transform = `translate(${stick.baseX}px, ${stick.baseY}px) translate(-50%, -50%)`;
    knob.style.transform = `translate(${stick.baseX + dx * k}px, ${stick.baseY + dy * k}px) translate(-50%, -50%)`;
  };

  const drawButtons = () => {
    for (const name of ['fire', 'bomb'] as const) {
      faces[name].classList.toggle('gw-touch--down', buttons.isDown(name));
    }
  };

  return {
    read(player) {
      if (player !== 0) return { ...NO_INPUT };
      return {
        turn: 0,
        heading: stick?.heading ?? null,
        thrust: stick?.thrust ?? false,
        fire: buttons.take('fire'),
        bomb: buttons.take('bomb'),
      };
    },
    dispose: overlay.dispose,
  };
}
