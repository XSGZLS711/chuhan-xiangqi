import '../app/puzzle-transition.css';
import { loadedEndgames, seedEndgames, type Endgame } from '../lib/endgames';
import { handPageHeight, holdPageHeight, releasePageHeight } from './viewport';

// The map needs no engine. Within the lobby document we can take both
// snapshots here, using the same card and viewport as a real page change.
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

// A level opened from the lobby's map gets the library the lobby has read, so
// the new page draws the level at once and the disc grows into its board
// instead of into a loading line. One hand-over, for the next page only.
const LIBRARY = 'chuhan-endgames-handoff';
function handEndgames() {
  const list = loadedEndgames();
  try {
    if (list) sessionStorage.setItem(LIBRARY, JSON.stringify(list));
  } catch {
    // Full or blocked storage: the level page loads the library itself.
  }
}
export function takeEndgames() {
  try {
    const text = sessionStorage.getItem(LIBRARY);
    if (text === null) return;
    sessionStorage.removeItem(LIBRARY);
    if (!new URLSearchParams(location.search).has('endgame')) return;
    const list: unknown = JSON.parse(text);
    if (Array.isArray(list) && list.length)
      seedEndgames(list as readonly Endgame[]);
  } catch {
    // Unreadable: the page loads the library itself.
  }
}

// Corners, in pixels, for the page as it leaves or reaches the card. A circle
// (a map level) says 50%. The other document reads them from the session.
const CORNERS = 'chuhan-card-corners';
function corners(card: Element) {
  const radius = getComputedStyle(card).borderTopLeftRadius;
  const n = parseFloat(radius) || 0;
  return radius.endsWith('%')
    ? (card.getBoundingClientRect().width * n) / 100
    : n;
}
function setCorners(px: number | string | null) {
  const style = document.documentElement.style;
  if (px === null || px === '') style.removeProperty('--puzzle-radius');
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
  kind: 'daily' | 'endgames' | 'card' | 'level',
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

type HistoryEntry = {
  url: string | null;
  index: number;
  sameDocument: boolean;
};
type Navigation = {
  currentEntry: HistoryEntry | null;
  entries(): HistoryEntry[];
};
/** A link back to the page the player has just come from goes back in
 * history instead, so the browser can show that page again from its
 * back-forward cache rather than load and draw it afresh: from a level's
 * map, the lobby took twice as long to come back as from the lobby's own. */
export function returnTo(href: string) {
  const nav = (window as Window & { navigation?: Navigation }).navigation;
  const current = nav?.currentEntry;
  if (!nav || !current || current.index < 1) return false;
  const previous = nav.entries()[current.index - 1];
  if (
    !previous ||
    previous.sameDocument ||
    previous.url !== new URL(href, location.href).href
  )
    return false;
  history.back();
  return true;
}
/** Leave for another page, going back to it if it is the previous one. */
export function leaveFor(href: string) {
  if (!returnTo(href)) location.assign(href);
}
/** The same for the links on this page that a click follows. */
export function returnByLinks() {
  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      !(event.target instanceof Element)
    )
      return;
    const link = event.target.closest('a[href]');
    if (
      link instanceof HTMLAnchorElement &&
      (!link.target || link.target === '_self') &&
      !link.hasAttribute('download') &&
      returnTo(link.href)
    )
      event.preventDefault();
  });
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

// Direct visits still have their own document. Keep the real links, and pair only
// the lobby and the puzzle that the player is entering or leaving.
function card(href?: string | null) {
  if (!href) return;
  const url = new URL(href);
  if (url.origin !== location.origin || url.pathname !== '/ai/') return;
  if (url.searchParams.has('daily')) return 'daily';
  if (url.searchParams.has('endgames') || url.searchParams.has('endgame'))
    return 'endgames';
}
function lobby(href?: string | null) {
  if (!href) return false;
  const url = new URL(href);
  return (
    url.origin === location.origin &&
    url.pathname === '/' &&
    !['room', 'practice', 'me'].some((key) => url.searchParams.has(key))
  );
}

// Only the lobby's AI setup enters a new document with an active table turn.
export let aiTableReady: Promise<void> | undefined;

export function puzzleTransitions(page: 'home' | 'ai') {
  if (!('onpageswap' in window && 'onpagereveal' in window)) return false;
  // Lay the first render out at the height of the page this one replaced.
  holdPageHeight();
  const nav = (
    window as Window & {
      navigation?: { activation?: NavigationActivation };
    }
  ).navigation;
  const previous = () => nav?.activation?.from?.url || document.referrer;
  // The AI page consumes its setup fragment on mount. Remember the
  // destination before that happens, even if pagereveal comes later.
  const launch = (href?: string | null) => {
    if (!href) return false;
    const url = new URL(href);
    return (
      url.origin === location.origin &&
      url.pathname === '/ai/' &&
      url.hash.startsWith('#play=')
    );
  };
  const starting = page === 'ai' && launch(location.href);
  let incoming: ViewTransition | undefined;
  if (
    starting &&
    lobby(previous()) &&
    !matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    // React may mount on either side of pagereveal. The browser dispatches
    // it before the first animation frame, even when there is no transition.
    aiTableReady = new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve(incoming?.finished));
    });
  }
  const pair = (other?: string | null) =>
    page === 'home'
      ? lobby(location.href) && card(other)
      : lobby(other) && card(location.href);
  // Other links between the two documents: a practice or profile card, a
  // recent game, or a level on the lobby's map. The page grows out of the
  // card it was opened from, and shrinks back into it on the way home.
  let pressed: Element | null = null;
  if (page === 'home')
    window.addEventListener(
      'click',
      (event) => {
        pressed =
          event.target instanceof Element
            ? event.target.closest('a[href], [data-level]')
            : null;
      },
      true,
    );
  // The lobby document also shows the map at /ai/?endgames. A link there
  // loads this page again; only going back can reach the lobby's map.
  const homeDocument = (href: string | null | undefined, back: boolean) => {
    if (!href) return false;
    const url = new URL(href);
    return (
      url.origin === location.origin &&
      (url.pathname === '/' ||
        (back && url.pathname === '/ai/' && url.searchParams.has('endgames')))
    );
  };
  const aiPage = (href?: string | null) => {
    if (!href) return false;
    const url = new URL(href);
    return url.origin === location.origin && url.pathname === '/ai/';
  };
  const cardSource = (arriving: boolean, other?: string | null) => {
    if (!other) return;
    const url = new URL(other);
    if (arriving) {
      // An AI game goes back into its lobby card, a level into its disc.
      if (!url.search && lobby(location.href))
        return document.querySelector('.lobby-mode-ai');
      const level = url.searchParams.get('endgame');
      if (level)
        return document.querySelector(
          `[data-level="${CSS.escape(level)}"] .endgame-disc`,
        );
      return [...document.querySelectorAll('.profile-page a[href]')].find(
        (a) => (a as HTMLAnchorElement).href === url.href,
      );
    }
    if (pressed?.matches('[data-level]'))
      return url.searchParams.has('endgame')
        ? pressed.querySelector('.endgame-disc')
        : undefined;
    return (pressed as HTMLAnchorElement | null)?.href === url.href
      ? pressed
      : undefined;
  };
  // A level opened from the lobby's map: its disc grows into the board.
  const levelTurn = (arriving: boolean, other?: string | null) => {
    if (!other) return false;
    if (page === 'home')
      return (
        !arriving &&
        !!pressed?.matches('[data-level]') &&
        new URL(other).searchParams.has('endgame')
      );
    return (
      arriving &&
      new URL(other).searchParams.has('endgames') &&
      new URL(location.href).searchParams.has('endgame')
    );
  };
  // Without a card on screen the two pages still cross-fade, rather than
  // cutting through a blank frame while the other one loads.
  const cardTurn = (arriving: boolean, other?: string | null, back = false) =>
    page === 'home'
      ? aiPage(other) && !launch(other)
      : homeDocument(other, arriving || back) && !(arriving && starting);
  // A reset left from the transition this page went away with must not undo
  // the one it comes back with.
  let turns = 0;
  function prepare(
    transition: ViewTransition | null,
    arriving: boolean,
    other?: string | null,
    back = false,
  ) {
    const turn = ++turns;
    if (!transition) {
      if (arriving) releasePageHeight();
      return;
    }
    // A second navigation may interrupt the browser before the first frame.
    void transition.ready.catch(() => {});
    const name =
      pair(other) ||
      (cardTurn(arriving, other, back) &&
        (levelTurn(arriving, other) ? 'level' : 'card'));
    const byCard = name === 'card' || name === 'level';
    const setup =
      page === 'home'
        ? !arriving &&
          lobby(location.href) &&
          launch(other) &&
          !!document.querySelector('.ai-dialog')
        : arriving && starting && lobby(other);
    if (
      (!name && !setup) ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      transition.skipTransition();
      if (arriving) releasePageHeight();
      return;
    }
    if (arriving) releasePageHeight(transition.finished);
    const root = document.documentElement;
    const attr = page === 'home' ? 'data-puzzle-tile' : 'data-puzzle-page';
    if (byCard) {
      // This side names the card, or the whole page. The arriving document
      // draws the motion, so the corners travel with the session.
      const source = page === 'home' && cardSource(arriving, other);
      // A page restored from the back-forward cache may still carry a name.
      unnameCards();
      try {
        if (source && nameCard(source))
          sessionStorage.setItem(CORNERS, String(corners(source)));
        else if (arriving) setCorners(sessionStorage.getItem(CORNERS));
        else sessionStorage.removeItem(CORNERS);
      } catch {}
    }
    if (name) root.setAttribute(attr, name);
    else {
      if (arriving) incoming = transition;
      root.dataset.tableTurn = 'open';
      root.dataset.tableView = page === 'home' ? 'dialog' : 'table';
    }
    const reset = () => {
      if (turn !== turns) return;
      root.removeAttribute(attr);
      if (byCard) {
        unnameCards();
        setCorners(null);
      }
      if (setup) {
        delete root.dataset.tableTurn;
        delete root.dataset.tableView;
      }
    };
    void transition.finished.then(reset, reset);
  }
  window.addEventListener('pageswap', (event) => {
    handPageHeight();
    const to = event.activation?.entry.url;
    if (
      page === 'home' &&
      aiPage(to) &&
      new URL(to!).searchParams.has('endgame')
    )
      handEndgames();
    prepare(
      event.viewTransition,
      false,
      to,
      event.activation?.navigationType === 'traverse',
    );
  });
  window.addEventListener('pagereveal', (event) => {
    // A page back from the back-forward cache without a transition (a swipe
    // back) still carries the names it left with. Clear them first.
    const root = document.documentElement;
    for (const attr of [
      'puzzlePage',
      'puzzleTile',
      'tableTurn',
      'tableView',
    ] as const)
      delete root.dataset[attr];
    unnameCards();
    setCorners(null);
    // Back from the back-forward cache, this document ran no code before.
    holdPageHeight();
    prepare(event.viewTransition, true, previous());
  });
  // A page arriving through a card draws before the browser captures it, so
  // the card grows into the page itself, and the first render (hundreds of
  // ms on a phone) does not hold the motion still halfway.
  return page === 'home'
    ? !!pair(previous()) || aiPage(previous())
    : !!pair(previous()) || cardTurn(true, previous());
}
