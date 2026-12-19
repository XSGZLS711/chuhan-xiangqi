import { useCallback, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { changeCard, skipPuzzle } from './puzzle-transition';

const tabs = ['home', 'practice', 'me'];

type Page = { tab: string; detail: string | null };

// Details that grew out of their card shrink back into it.
const grown = new Set<string>();
// A later visit supersedes a card change still waiting for its snapshot.
let visits = 0;
let cardPending = false;

function changePage(
  previous: Page,
  next: Page,
  moving: { current: ViewTransition | null },
  update: () => void,
  after?: () => void,
) {
  // The scroll waits for the new page, so the old one is captured where it was.
  const draw = () => {
    flushSync(update);
    after?.();
  };
  const visit = ++visits;
  if (cardPending) {
    cardPending = false;
    skipPuzzle();
  }
  const from = tabs.indexOf(previous.tab);
  const to = tabs.indexOf(next.tab);
  const root = document.documentElement;
  const clear = () => {
    moving.current = null;
    delete root.dataset.clubTurn;
    delete root.dataset.clubTabs;
  };
  if (moving.current) {
    const old = moving.current;
    clear();
    old.skipTransition();
  }
  if (
    from < 0 ||
    to < 0 ||
    (from === to && previous.detail === next.detail) ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    update();
    after?.();
    return;
  }

  // A practice or profile card grows into its page, as the lobby's cards do.
  const detail = next.detail ?? previous.detail;
  if (
    from === to &&
    !previous.detail !== !next.detail &&
    detail &&
    'startViewTransition' in document
  ) {
    const card = () => document.querySelector(`[data-detail="${detail}"]`);
    if (next.detail ? card() : grown.has(detail)) {
      cardPending = true;
      void changeCard(!!next.detail, card, () => {
        cardPending = false;
        if (visit !== visits) return;
        if (next.detail) grown.add(detail);
        else grown.delete(detail);
        draw();
      });
      return;
    }
  }
  const forward = from === to ? !!next.detail : to > from;
  if (!document.startViewTransition) {
    draw();
    document.querySelector('.game-lobby, .profile-page')?.animate?.(
      [
        { opacity: 0.3, transform: `translateX(${forward ? 12 : -12}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 230, easing: 'ease-out' },
    );
    return;
  }
  root.dataset.clubTurn = forward ? 'next' : 'back';
  if (!previous.detail && !next.detail) root.dataset.clubTabs = '';
  const turn = document.startViewTransition(() => {
    // A second tap can arrive before the first snapshot has been taken.
    if (moving.current === turn) draw();
  });
  moving.current = turn;
  void turn.ready.catch(() => {});
  const finish = () => {
    if (moving.current === turn) clear();
  };
  void turn.finished.then(finish, finish);
}

/** Share the same direction and cancellation rules between taps and history.
 * Only the three club pages participate. A puzzle has its own transition. */
export function useClubPages<T extends Page>(initial: () => T) {
  const [page, setPage] = useState(initial);
  const current = useRef(page);
  const moving = useRef<ViewTransition | null>(null);
  const visit = useCallback((next: T, after?: () => void) => {
    const previous = current.current;
    changePage(
      previous,
      next,
      moving,
      () => {
        current.current = next;
        setPage(next);
      },
      after,
    );
  }, []);
  return [page, visit] as const;
}

/** The screen a control opens may wait for its code, or load as another
 * document when the router can't take it (web/router.ts). Give the original
 * control feedback and keep it usable if navigation is cancelled. */
export function showDeparture(button: HTMLElement) {
  if (button.hasAttribute('aria-busy')) return;
  button.setAttribute('aria-busy', 'true');
  const clear = () => {
    button.removeAttribute('aria-busy');
    window.removeEventListener('pageshow', clear);
    window.removeEventListener('keydown', clear);
    clearTimeout(timer);
  };
  const timer = setTimeout(clear, 12000);
  window.addEventListener('pageshow', clear);
  window.addEventListener('keydown', clear);
}
