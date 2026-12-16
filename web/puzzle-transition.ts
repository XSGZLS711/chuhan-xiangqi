import '../app/puzzle-transition.css';

let moving: ViewTransition | undefined;
export function changeDaily(opening: boolean, draw: () => void) {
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
    !document.startViewTransition ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return draw();

  const from = opening ? 'puzzleTile' : 'puzzlePage';
  const to = opening ? 'puzzlePage' : 'puzzleTile';
  root.dataset[from] = 'daily';
  const turn = document.startViewTransition(() => {
    if (moving !== turn) return;
    delete root.dataset[from];
    root.dataset[to] = 'daily';
    draw();
  });
  moving = turn;
  void turn.ready.catch(() => {});
  const finish = () => {
    if (moving === turn) clear();
  };
  return turn.finished.then(finish, finish);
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
