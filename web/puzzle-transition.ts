import '../app/puzzle-transition.css';

// The map needs no engine. Within the lobby document we can take both
// snapshots here, using the same card and viewport as a real page change.
let moving: ViewTransition | undefined;
export function changeMap(from: boolean, to: boolean, draw: () => void) {
  void changePuzzle('endgames', from, to, draw);
}
export function changeDaily(opening: boolean, draw: () => void) {
  return changePuzzle('daily', !opening, opening, draw);
}
function changePuzzle(
  kind: 'daily' | 'endgames',
  from: boolean,
  to: boolean,
  draw: () => void,
) {
  const root = document.documentElement;
  const clear = () => {
    delete root.dataset.puzzleTile;
    delete root.dataset.puzzlePage;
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
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    draw();
    return;
  }
  const name = (map: boolean) => (map ? 'puzzlePage' : 'puzzleTile');
  root.dataset[name(from)] = kind;
  const transition = document.startViewTransition(() => {
    // A rapid back/forward can supersede even a pending snapshot.
    if (moving !== transition) return;
    delete root.dataset[name(from)];
    root.dataset[name(to)] = kind;
    draw();
  });
  moving = transition;
  void transition.ready.catch(() => {});
  const finish = () => {
    if (moving === transition) clear();
  };
  return transition.finished.then(finish, finish);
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

export function puzzleTransitions(page: 'home' | 'ai') {
  if (!('onpageswap' in window && 'onpagereveal' in window)) return false;
  const nav = (
    window as Window & {
      navigation?: { activation?: NavigationActivation };
    }
  ).navigation;
  const previous = () => nav?.activation?.from?.url || document.referrer;
  const pair = (other?: string | null) =>
    page === 'home'
      ? lobby(location.href) && card(other)
      : lobby(other) && card(location.href);
  function prepare(transition: ViewTransition | null, other?: string | null) {
    if (!transition) return;
    // A second navigation may interrupt the browser before the first frame.
    void transition.ready.catch(() => {});
    const name = pair(other);
    if (!name || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      transition.skipTransition();
      return;
    }
    const root = document.documentElement;
    const attr = page === 'home' ? 'data-puzzle-tile' : 'data-puzzle-page';
    root.setAttribute(attr, name);
    const reset = () => root.removeAttribute(attr);
    void transition.finished.then(reset, reset);
  }
  window.addEventListener('pageswap', (event) =>
    prepare(event.viewTransition, event.activation?.entry.url),
  );
  window.addEventListener('pagereveal', (event) =>
    prepare(event.viewTransition, previous()),
  );
  return page === 'home' && !!pair(previous());
}
