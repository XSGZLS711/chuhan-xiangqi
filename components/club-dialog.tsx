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
    const measure = () => {
      const box = tile.getBoundingClientRect();
      dialog.style.setProperty('--tile-x', `${box.left + box.width / 2}px`);
      dialog.style.setProperty('--tile-y', `${box.top + box.height / 2}px`);
      dialog.style.setProperty('--tile-width', `${box.width}px`);
      dialog.style.setProperty('--tile-height', `${box.height}px`);
      const style = getComputedStyle(tile);
      dialog.style.setProperty('--tile-radius', style.borderTopLeftRadius);
      // The dialog is portalled outside the lobby's responsive grid.
      for (const prop of ['--unit', '--inset', '--arrow', '--club-time'])
        dialog.style.setProperty(prop, style.getPropertyValue(prop));
      dialog.style.setProperty('--menu-height', `${menu.offsetHeight}px`);
    };
    // The dialog library may mount already open if its import finished
    // after the tap. Give even that first visit a frame at the tile's size.
    dialog.setAttribute('data-from-tile', '');
    tile.setAttribute('data-morphing', '');
    measure();
    // Keep the birds and the chip's light at the same point in their loops.
    const art = tile.querySelector('.lobby-art');
    const copy = dialog.querySelector('.lobby-art');
    const loops = (el: Element | null) =>
      el
        ?.getAnimations?.({ subtree: true })
        .filter((a) => a.effect?.getTiming().iterations === Infinity) ?? [];
    const playing = loops(art);
    loops(copy).forEach((animation, index) => {
      const time = playing[index]?.currentTime;
      if (time != null) animation.currentTime = time;
    });
    const frame = requestAnimationFrame(() =>
      dialog.removeAttribute('data-from-tile'),
    );
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(measure);
    observer?.observe(menu);
    observer?.observe(tile);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(frame);
      dialog.removeAttribute('data-from-tile');
      tile.removeAttribute('data-morphing');
      observer?.disconnect();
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
