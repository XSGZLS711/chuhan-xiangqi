import { useCallback, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

const tabs = ['home', 'practice', 'me'];

type Page = { tab: string; detail: string | null };

function changePage(
  previous: Page,
  next: Page,
  moving: { current: ViewTransition | null },
  draw: () => void,
) {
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
  )
    return draw();

  const forward = from === to ? !!next.detail : to > from;
  if (!document.startViewTransition) {
    flushSync(draw);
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
    if (moving.current === turn) flushSync(draw);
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
  const visit = useCallback((next: T) => {
    const previous = current.current;
    changePage(previous, next, moving, () => {
      current.current = next;
      setPage(next);
    });
  }, []);
  return [page, visit] as const;
}

/** A real page navigation may wait for the other document. Give the
 * original control feedback and keep it usable if navigation is cancelled. */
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
