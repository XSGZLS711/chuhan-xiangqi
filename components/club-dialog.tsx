import { useLayoutEffect, useRef, type RefObject, type ReactNode } from 'react';
import { CardFace, type LobbyCard } from './game-lobby';
import { DialogContent } from './ui/dialog';

type CardProps = {
  card: LobbyCard;
  source: RefObject<HTMLElement | null>;
  children: ReactNode;
};

const panels = {
  create: 'chess-dialog create-dialog',
  ai: 'ai-setup',
  leisure: 'leisure-panel',
};

/** The panel keeps its final size while the dialog grows around it. The
 * original tile keeps its place in the grid until the return trip ends. */
function CardBody({ card, source, children }: CardProps) {
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = panel.current;
    const dialog = menu?.parentElement;
    const tile = source.current;
    if (!menu || !dialog || !tile) return;
    const bounds = (kind: 'tile' | 'press', box: DOMRect) => {
      const style = dialog.style;
      style.setProperty(`--${kind}-x`, `${box.left + box.width / 2}px`);
      style.setProperty(`--${kind}-y`, `${box.top + box.height / 2}px`);
      style.setProperty(`--${kind}-width`, `${box.width}px`);
      style.setProperty(`--${kind}-height`, `${box.height}px`);
    };
    // Read the tile first and write after, so the opening tap lays out the
    // page twice (the press, then the menu), not once for every value.
    const restingTile = () => {
      const style = getComputedStyle(tile);
      return {
        box: tile.getBoundingClientRect(),
        radius: style.borderTopLeftRadius,
        // The dialog is portalled outside the lobby's responsive grid.
        props: ['--unit', '--inset', '--arrow', '--club-time'].map(
          (prop) => [prop, style.getPropertyValue(prop)] as const,
        ),
      };
    };
    const fitMenu = ({
      box,
      radius,
      props,
    }: ReturnType<typeof restingTile>) => {
      bounds('tile', box);
      dialog.style.setProperty('--tile-radius', radius);
      for (const [prop, value] of props) dialog.style.setProperty(prop, value);
      const height = menu.offsetHeight;
      dialog.style.setProperty('--menu-height', `${height}px`);
      // Fit the whole menu inside the tile. With one easing for both sizes
      // the heading stays inside the moving edge, even on short screens.
      const fit = Math.min(
        box.width / menu.offsetWidth,
        box.height / height,
        1,
      );
      dialog.style.setProperty('--menu-fit', String(fit));
    };
    const measure = () => fitMenu(restingTile());
    // The dialog library may mount already open if its import finished
    // after the tap. Give even that first visit a frame at the tile's size.
    // Pick up the actual press or unfinished rise. Always measure the
    // return trip at rest, even after a resize.
    const press = tile.getBoundingClientRect();
    tile.setAttribute('data-morphing', '');
    // Only the tile's transform changed since the press: no second layout.
    const resting = restingTile();
    // Keep the birds and the chip's light at the same point in their loops.
    const art = tile.querySelector('.lobby-art');
    const copy = dialog.querySelector('.lobby-art');
    const loops = (el: Element | null) =>
      el
        ?.getAnimations?.({ subtree: true })
        .filter((a) => a.effect?.getTiming().iterations === Infinity) ?? [];
    const playing = loops(art).map((animation) => animation.currentTime);
    bounds('press', press);
    // Returning from a table already animates from the larger surface.
    if (
      document.documentElement.dataset.tableTurn !== 'close' &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      dialog.setAttribute('data-from-tile', '');
    fitMenu(resting);
    loops(copy).forEach((animation, index) => {
      const time = playing[index];
      if (time != null) animation.currentTime = time;
    });
    let openingTimer = 0;
    let mounted = true;
    const finishOpening = () => {
      if (!mounted) return;
      dialog.removeAttribute('data-opening');
      dialog.removeAttribute('data-fit-viewport');
    };
    const visible = window.visualViewport;
    const visibleHeight = () =>
      Math.min(window.innerHeight, visible?.height ?? window.innerHeight);
    let previousHeight = visibleHeight();
    const fitOpening = () => {
      if (visible && Math.abs(visible.scale - 1) > 0.01) return;
      const height = visibleHeight();
      if (height <= 0) return;
      if (height < previousHeight && dialog.hasAttribute('data-opening'))
        dialog.setAttribute('data-fit-viewport', '');
      previousHeight = height;
    };
    const frame = requestAnimationFrame(() => {
      if (!dialog.hasAttribute('data-from-tile')) return;
      dialog.setAttribute('data-opening', '');
      dialog.removeAttribute('data-from-tile');
      const transitions = dialog.getAnimations?.();
      if (transitions)
        void Promise.allSettled(transitions.map((a) => a.finished)).then(
          finishOpening,
        );
      else openingTimer = window.setTimeout(finishOpening, 400);
    });
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(measure);
    observer?.observe(menu);
    observer?.observe(tile);
    visible?.addEventListener('resize', fitOpening);
    window.addEventListener('resize', fitOpening);
    window.addEventListener('resize', measure);
    return () => {
      mounted = false;
      clearTimeout(openingTimer);
      cancelAnimationFrame(frame);
      dialog.removeAttribute('data-opening');
      dialog.removeAttribute('data-fit-viewport');
      dialog.removeAttribute('data-from-tile');
      tile.removeAttribute('data-morphing');
      observer?.disconnect();
      visible?.removeEventListener('resize', fitOpening);
      window.removeEventListener('resize', fitOpening);
      window.removeEventListener('resize', measure);
    };
  }, [source]);
  return (
    <>
      <div
        className={`club-origin ${card === 'leisure' ? 'leisure-origin' : 'lobby-mode'}`}
        data-card={card}
        aria-hidden="true"
      >
        <CardFace card={card} />
      </div>
      <div className={`club-panel ${panels[card]}`} ref={panel}>
        {children}
      </div>
    </>
  );
}

export default function ClubDialogContent({
  card,
  source,
  children,
  className,
}: {
  card: LobbyCard | null;
  source: RefObject<HTMLElement | null>;
  children: ReactNode;
  className: string;
}) {
  const dialog = useRef<HTMLDivElement>(null);
  if (!card)
    return (
      <DialogContent className={className} showCloseButton={false}>
        {children}
      </DialogContent>
    );
  return (
    <DialogContent
      ref={dialog}
      initialFocus={dialog}
      finalFocus={source}
      className={`club-dialog ${card === 'create' ? 'friend' : card}-dialog translate-x-0 translate-y-0`}
      showCloseButton={false}
    >
      <CardBody card={card} source={source}>
        {children}
      </CardBody>
    </DialogContent>
  );
}
