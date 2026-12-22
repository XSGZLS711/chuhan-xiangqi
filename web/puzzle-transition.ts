import { flushSync } from 'react-dom';
import '../app/puzzle-transition.css';

// Every screen of the site is in one document (web/club.tsx), so both
// snapshots are taken here.
let moving: ViewTransition | undefined;
export function changeMap(from: boolean, to: boolean, draw: () => void) {
  void changePuzzle('endgames', from, to, draw);
}
export function changeDaily(opening: boolean, draw: () => void) {
  return changePuzzle('daily', !opening, opening, draw);
}
/** Any other card grows into the page it opens, and the page shrinks back
 * into it. A level's disc grows into its board instead (both are square).
 * Without the card on screen the page just cuts. */
export function changeCard(
  opening: boolean,
  card: () => Element | null | undefined,
  draw: () => void,
  kind: 'card' | 'level' = 'card',
) {
  return changePuzzle(kind, !opening, opening, draw, card);
}

/** What was pressed inside a dialog grows into the page that takes the dialog's place, and
 * the page shrinks back into `card`, found once the page before is drawn again. */
export function changeStep(
  opening: boolean,
  card: () => Element | null | undefined,
  draw: () => void,
) {
  const dialog = document.querySelector(
    '[data-slot="dialog-content"]:not([data-closed])',
  );
  if (dialog) {
    const { borderTopLeftRadius, backgroundColor } = getComputedStyle(dialog);
    const { style } = document.documentElement;
    style.setProperty('--step-radius', borderTopLeftRadius);
    style.setProperty('--step-surface', backgroundColor);
  }
  void changePuzzle('step', !opening, opening, () => flushSync(draw), card);
}

// Corners, in pixels, for the page as it leaves or reaches the card. A circle
// (a map level) says 50%.
function corners(card: Element) {
  const radius = getComputedStyle(card).borderTopLeftRadius;
  const n = parseFloat(radius) || 0;
  return radius.endsWith('%')
    ? (card.getBoundingClientRect().width * n) / 100
    : n;
}
function setCorners(px: number | null) {
  const style = document.documentElement.style;
  if (px === null) style.removeProperty('--puzzle-radius');
  else style.setProperty('--puzzle-radius', `${px}px`);
}
const named = new Set<HTMLElement>();
function nameCard(card: Element | null | undefined) {
  if (!(card instanceof HTMLElement)) return false;
  card.style.setProperty('view-transition-name', 'puzzle');
  named.add(card);
  setCorners(corners(card));
  return true;
}
function unnameCards() {
  for (const card of named) card.style.removeProperty('view-transition-name');
  named.clear();
}

function changePuzzle(
  kind: 'daily' | 'endgames' | 'card' | 'level' | 'step',
  from: boolean,
  to: boolean,
  draw: () => void,
  card?: () => Element | null | undefined,
) {
  const root = document.documentElement;
  const clear = () => {
    delete root.dataset.puzzleTile;
    delete root.dataset.puzzlePage;
    unnameCards();
    setCorners(null);
    moving = undefined;
  };
  if (moving) {
    const previous = moving;
    clear();
    previous.skipTransition();
  }
  if (
    from === to ||
    !document.startViewTransition ||
    matchMedia('(prefers-reduced-motion: reduce)').matches ||
    (card && !from && !nameCard(card()))
  ) {
    draw();
    return;
  }
  const name = (map: boolean) => (map ? 'puzzlePage' : 'puzzleTile');
  root.dataset[name(from)] = kind;
  const transition = document.startViewTransition(() => {
    // A rapid back/forward can supersede even a pending snapshot.
    if (moving !== transition) return;
    // The card's screen changed before the snapshot: change without motion.
    // (The caller decides whether its page still opens.)
    if (card && !from && !card()) {
      clear();
      transition.skipTransition();
      draw();
      return;
    }
    unnameCards();
    delete root.dataset[name(from)];
    root.dataset[name(to)] = kind;
    draw();
    // No card to shrink into (still loading, or scrolled away): the page
    // fades out over the lobby rather than through the dark background.
    if (card && !to && !nameCard(card())) root.dataset[name(to)] = 'fade';
  });
  moving = transition;
  void transition.ready.catch(() => {});
  const finish = () => {
    if (moving === transition) clear();
  };
  return transition.finished.then(finish, finish);
}

/** Drop a pending card change: its page is no longer the one to show. */
export function skipPuzzle() {
  if (!moving) return;
  const previous = moving;
  delete document.documentElement.dataset.puzzleTile;
  delete document.documentElement.dataset.puzzlePage;
  unnameCards();
  setCorners(null);
  moving = undefined;
  previous.skipTransition();
}
