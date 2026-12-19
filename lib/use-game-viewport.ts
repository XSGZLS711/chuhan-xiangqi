'use client';
import { useEffect, useState, type CSSProperties } from 'react';
import { nextGameViewport, type GameViewport } from './game-viewport';

function measure(previous?: GameViewport) {
  const visible = window.visualViewport;
  // A page arriving through a view transition keeps the height of the page
  // it came from until the transition ends (web/viewport.ts).
  const held = Number(document.documentElement.dataset.heldHeight);
  const seen = visible?.height ?? window.innerHeight;
  const height = Math.min(seen, held > 0 ? held : Infinity);
  const top = visible?.offsetTop ?? 0;
  const focused = document.activeElement;
  const editing =
    focused instanceof HTMLElement &&
    (focused.matches('input, textarea') || focused.isContentEditable);
  const layout = nextGameViewport(
    previous,
    {
      width: document.documentElement.clientWidth,
      height,
      top,
    },
    editing,
  );
  const style = {
    '--game-height': `${layout.height}px`,
    '--game-top': `${layout.top}px`,
    '--game-visible-height': `${height}px`,
    '--game-keyboard-inset': `${Math.max(0, window.innerHeight - seen - top)}px`,
  } as Record<string, string>;
  return { layout, style };
}

const same = (
  a: Record<string, string> | undefined,
  b: Record<string, string>,
) => !!a && Object.keys(b).every((key) => a[key] === b[key]);

/** Address bars resize the board; the keyboard only repositions the overlay. */
export function useGameViewport(active: boolean): CSSProperties | undefined {
  // Measure before the first paint as well. Variables set on the table after
  // it mounts restyle every element in it, in the frame the game opens.
  const [viewport, setViewport] = useState(() =>
    active ? measure().style : undefined,
  );
  useEffect(() => {
    if (!active) return;
    const visible = window.visualViewport;
    let frame = 0;
    let layout: GameViewport | undefined;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const next = measure(layout);
        layout = next.layout;
        setViewport((style) => (same(style, next.style) ? style : next.style));
      });
    };
    update();
    visible?.addEventListener('resize', update);
    visible?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      cancelAnimationFrame(frame);
      visible?.removeEventListener('resize', update);
      visible?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, [active]);
  return active ? (viewport as CSSProperties | undefined) : undefined;
}
