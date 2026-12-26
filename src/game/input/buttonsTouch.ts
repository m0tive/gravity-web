import { NO_INPUT } from '../types.ts';
import { ButtonState } from './buttons.ts';
import { createOverlay, el } from './overlay.ts';
import type { InputSource } from './source.ts';
import { hitZone } from './zones.ts';
import type { Drawn, Zone } from './zones.ts';
import './input.css';

const SVG = 'http://www.w3.org/2000/svg';

/** A three-quarter circle with an arrowhead, turning anticlockwise; `mirror` makes it clockwise. */
function arrow(parent: HTMLElement, mirror: boolean): void {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'gw-touch__arrow');
  svg.setAttribute('aria-hidden', 'true');
  const g = document.createElementNS(SVG, 'g');
  if (mirror) g.setAttribute('transform', 'translate(24 0) scale(-1 1)');
  for (const d of ['M5 12a7 7 0 1 0 7-7H6', 'M10 1 6 5l4 4']) {
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    g.appendChild(path);
  }
  svg.appendChild(g);
  parent.appendChild(svg);
}

/** Rotate left and right under the left thumb; BURN, FIRE and BOMB under the right. */
export function createButtonsTouch(host: HTMLElement): InputSource {
  const zones = new ButtonState<Zone>();

  const press = (e: PointerEvent) => {
    zones.set(e.pointerId, hitZone(e.clientX, e.clientY, drawn()));
    draw();
  };
  const overlay = createOverlay(host, {
    down(e) {
      press(e);
      return true;
    },
    move: press,
    lift(id) {
      zones.lift(id);
      draw();
    },
  });
  const { safe } = overlay;

  const face = (name: Zone, text?: string) =>
    el(safe, `gw-touch__pad gw-touch__pad--${name}`, text);
  const faces: Record<Zone, HTMLDivElement> = {
    left: face('left'),
    right: face('right'),
    fire: face('fire', 'FIRE'),
    both: face('both', 'BURN+FIRE'),
    burn: face('burn', 'BURN'),
    bomb: face('bomb', 'BOMB'),
  };
  arrow(faces.left, false);
  arrow(faces.right, true);

  function drawn(): Drawn {
    const box = (zone: Zone) => faces[zone].getBoundingClientRect();
    return {
      left: box('left'),
      right: box('right'),
      fire: box('fire'),
      both: box('both'),
      burn: box('burn'),
      bomb: box('bomb'),
    };
  }

  function draw(): void {
    const both = zones.isDown('both');
    const burn = both || zones.isDown('burn');
    const fire = both || zones.isDown('fire');
    const lit: Record<Zone, boolean> = {
      left: zones.isDown('left'),
      right: zones.isDown('right'),
      burn,
      fire,
      both: burn && fire,
      bomb: zones.isDown('bomb'),
    };
    for (const [name, face] of Object.entries(faces)) {
      face.classList.toggle('gw-touch--down', lit[name as Zone]);
    }
  }

  return {
    read(player) {
      if (player !== 0) return { ...NO_INPUT };
      // Take every latch, so that none is left over for a later step.
      const both = zones.take('both');
      const fire = zones.take('fire');
      return {
        turn: Number(zones.isDown('right')) - Number(zones.isDown('left')),
        heading: null,
        thrust: both || zones.isDown('burn'),
        fire: both || fire,
        bomb: zones.take('bomb'),
      };
    },
    dispose: overlay.dispose,
  };
}
