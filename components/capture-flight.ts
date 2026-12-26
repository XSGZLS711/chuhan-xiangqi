import { useSyncExternalStore } from 'react';
import {
  captureFlight,
  type FaceLight,
  type FlightFrame,
  type FlightMaterial,
} from '@/lib/capture-flight';
import {
  label,
  opposite,
  type Kind,
  type Piece,
  type Side,
} from '@/lib/xiangqi';

/**
 * A taken piece flies from its square into its captor's tray (lib/capture-flight.ts has
 * the motion). The trays read `useArriving` and keep a place for each piece still in the
 * air, so its chip appears only as it lands. The flight is drawn over the whole page, so
 * it finds the tray wherever the seats are laid out.
 */
type Arrival = { id: number; side: Side; kind: Kind };
let arriving: readonly Arrival[] = [];
let next = 0;
const listeners = new Set<() => void>();
function publish(list: readonly Arrival[]) {
  arriving = list;
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const none: readonly Arrival[] = [];
/** Pieces on their way to a tray, for the trays to hold their chips back. */
export function useArriving() {
  return useSyncExternalStore(
    subscribe,
    () => arriving,
    () => none,
  );
}

const cover = new URL('../assets/leisure-back.svg', import.meta.url).href;

/** The tray the taken piece goes to: the one holding its colour, as laid out now.
 * `opening`: an empty tray that its seat shows once it holds a chip counts too. */
function trayFor(piece: Piece, opening = false) {
  const shown = (element: Element | null) => {
    const box = element?.getBoundingClientRect();
    return !!box && box.width > 0 && box.height > 0;
  };
  // The box the tray sits in: a parent laid out as `display: contents` has none.
  const holder = (tray: Element) => {
    let parent = tray.parentElement;
    while (parent && getComputedStyle(parent).display === 'contents')
      parent = parent.parentElement;
    return parent;
  };
  for (const tray of document.querySelectorAll<HTMLElement>(
    `.captured-tray[data-side="${opposite(piece.side)}"]`,
  ))
    if (
      shown(tray) ||
      (opening && !tray.childElementCount && shown(holder(tray)))
    )
      return tray;
  return null;
}

function light(face: HTMLElement) {
  const dark = document.createElement('b');
  dark.className = 'flight-dark';
  const shine = document.createElement('b');
  shine.className = 'flight-shine';
  const band = document.createElement('i');
  shine.appendChild(band);
  face.appendChild(dark);
  face.appendChild(shine);
  return { dark, shine, band };
}

/**
 * Send `piece` from `from` (its face on the board, in viewport px) to the tray, starting
 * `delay` ms from now with the blow. `back`: what is on its underside, the cover of a
 * covered set or plain paint. Returns a cancel function, or null when there is no tray on
 * screen to fly to, in which case the board shows the capture its own way.
 */
export function launchCapture({
  piece,
  from,
  delay,
  hidden = false,
  back,
  font,
  letter = label(piece),
  attacker,
}: {
  piece: Piece;
  from: DOMRect;
  delay: number;
  hidden?: boolean;
  back: 'cover' | 'plain';
  /** The board's font size for the piece's letter. */
  font?: string;
  /** The letter as the board writes it. */
  letter?: string;
  /** The attacker's disc, by the element its CSS animation moves. The browser starts that a few
   * frames after it is asked for, and the flight counts from there: otherwise the piece is
   * in the air, over the attacker, before the attacker has landed. */
  attacker?: Element | null;
}): (() => void) | null {
  if (
    from.width <= 0 ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    !trayFor(piece, true)
  )
    return null;
  const id = ++next;
  publish([...arriving, { id, side: piece.side, kind: piece.kind }]);
  const started = performance.now();
  let layer: HTMLElement | null = null;
  let animations: Animation[] = [];
  let done = false;
  let safety: ReturnType<typeof setTimeout> | undefined;
  const finish = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    clearTimeout(safety);
    animations.forEach((animation) => animation.cancel());
    layer?.remove();
    publish(arriving.filter((flight) => flight.id !== id));
  };
  // Measure once the tray has made room for the chip.
  let frame = requestAnimationFrame(() => {
    const tray = trayFor(piece);
    // A tab that was hidden at the blow does not replay it when it comes back.
    if (!tray || performance.now() - started > delay + 300) return finish();
    const chip =
      tray.querySelector<HTMLElement>(
        `.capture-chip[data-kind="${piece.kind}"] .mini-piece`,
      ) ?? tray;
    const to = chip.getBoundingClientRect();
    const size = from.width;
    const material = (document.documentElement.dataset.boardTheme ??
      'wood') as FlightMaterial;
    const plan = captureFlight({
      dx: to.left + to.width / 2 - (from.left + size / 2),
      dy: to.top + to.height / 2 - (from.top + from.height / 2),
      size,
      endScale: Math.min(1, to.width / size),
      hidden,
      material: ['wood', 'jade', 'ink'].includes(material) ? material : 'wood',
    });

    layer = document.createElement('div');
    layer.className = 'capture-flight';
    layer.setAttribute('aria-hidden', 'true');
    const place = (element: HTMLElement) =>
      Object.assign(element.style, {
        left: from.left + 'px',
        top: from.top + 'px',
        width: size + 'px',
        height: size + 'px',
      });
    const shadow = document.createElement('i');
    shadow.className = 'flight-shadow';
    place(shadow);
    const body = document.createElement('div');
    body.className = 'flight-piece';
    body.dataset.side = piece.side;
    place(body);
    body.style.setProperty('--u', size / 56 + 'px');
    body.style.fontSize = font ?? size * 0.762 + 'px';
    const rim = document.createElement('span');
    rim.className = 'flight-rim';
    for (let i = 0; i < 24; i++) {
      const facet = document.createElement('i');
      facet.style.transform = `rotateZ(${i * 15}deg) translateY(${-0.495 * size}px) rotateX(90deg)`;
      rim.appendChild(facet);
    }
    const face = document.createElement('span');
    face.className = `leisure-face flight-front ${piece.side}`;
    const glyph = document.createElement('span');
    glyph.textContent = letter;
    face.appendChild(glyph);
    const underside = document.createElement('span');
    underside.className = 'flight-back';
    if (back === 'cover') {
      const art = document.createElement('span');
      art.className = 'leisure-cover';
      const img = document.createElement('img');
      img.src = cover;
      img.alt = '';
      art.appendChild(img);
      underside.appendChild(art);
    } else {
      const paint = document.createElement('span');
      paint.className = `leisure-face ${piece.side}`;
      underside.appendChild(paint);
    }
    const lights = [light(face), light(underside)];
    body.appendChild(rim);
    body.appendChild(face);
    body.appendChild(underside);
    layer.appendChild(shadow);
    layer.appendChild(body);
    document.body.appendChild(layer);

    const timing: KeyframeAnimationOptions = {
      duration: plan.duration,
      delay: Math.max(0, delay - (performance.now() - started)),
      easing: 'linear',
      fill: 'backwards',
    };
    const run = (element: Element, frames: FlightFrame[]) =>
      element.animate(frames as Keyframe[], timing);
    const lit = (parts: ReturnType<typeof light>, plan: FaceLight) => [
      run(parts.dark, plan.dark),
      run(parts.shine, plan.shine),
      run(parts.band, plan.band),
    ];
    animations = [
      // Unseen until the blow: the piece itself still stands on the board till then.
      layer.animate([{ visibility: 'visible' }, { visibility: 'visible' }], {
        duration: plan.duration,
        delay: timing.delay,
      }),
      run(body, plan.piece),
      run(shadow, plan.shadow),
      ...lit(lights[0], plan.front),
      ...lit(lights[1], plan.back),
    ];
    // The attacker stands on the square from the blow, so the piece comes out from under it:
    // until the two are clear, the attacker's disc is cut out of the flight, followed frame
    // by frame, as it settles, shakes with the board or turns over.
    const [knock] = animations;
    const disc = attacker?.querySelector('.leisure-roll, .leisure-face');
    const under = () => {
      const age = Number(knock.currentTime) - Number(timing.delay);
      if (done || !layer || age >= plan.clear) {
        layer?.style.removeProperty('clip-path');
        return;
      }
      const box = age >= 0 && (disc ?? attacker)?.getBoundingClientRect();
      if (box && box.width) {
        const { left, top, width, height } = box;
        const arc = `a${width / 2} ${height / 2} 0 1 0`;
        layer.style.clipPath = `path(evenodd, "M0 0H9999V9999H0ZM${left} ${top + height / 2}${arc} ${width} 0${arc} ${-width} 0Z")`;
      }
      frame = requestAnimationFrame(under);
    };
    if (attacker && plan.clear) frame = requestAnimationFrame(under);
    animations[0].onfinish = finish;
    const beat = attacker?.getAnimations?.()[0];
    void beat?.ready.then(
      () => {
        if (done || beat.startTime === null) return;
        const start = Number(beat.startTime) + delay - Number(timing.delay);
        for (const animation of animations) animation.startTime = start;
      },
      () => {},
    );
    safety = setTimeout(finish, Number(timing.delay) + plan.duration + 1000);
  });
  return finish;
}
