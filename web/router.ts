// Moving between the site's screens without loading another document. The
// lobby (/, and its map at /ai/?endgames), the daily board (/ai/?daily) and
// every other page of /ai/ are screens of one program (web/club.tsx), which
// serves the navigations below. Without it they load the address as a link.

export type Route = 'home' | 'daily' | 'page';

/** Which screen an address of this site shows. */
// The service worker also answers /ai and /ai/index.html with the /ai/ page.
const aiPath = (path: string) => /^\/ai(\/|\/index\.html)?$/.test(path);

export function routeOf(url: { pathname: string; search: string }): Route {
  if (!aiPath(url.pathname)) return 'home';
  const query = new URLSearchParams(url.search);
  if (query.has('endgames')) return 'home';
  return query.has('daily') ? 'daily' : 'page';
}

export type How = {
  /** Take the place of the current history entry. */
  replace?: boolean;
  /** What the incoming page grows out of, or the outgoing one shrinks into. */
  card?: () => Element | null | undefined;
  /** A level's disc grows into its board, and back. */
  kind?: 'card' | 'level';
  /** The AI setup dialog becomes the table. */
  table?: boolean;
};

type Serve = (to: URL, how: How) => boolean;
let serving: Serve | null = null;
// Whether this document has added a history entry of its own.
let pushed = false;

/** Changes the address for a screen change, as a new entry or in place. */
export function moveTo(to: URL, replace = false) {
  const path = to.pathname + to.search + to.hash;
  if (replace) history.replaceState(null, '', path);
  else {
    history.pushState(null, '', path);
    pushed = true;
  }
}

/** The program takes the navigations it can show itself. */
export function serve(handler: Serve) {
  serving = handler;
  return () => {
    if (serving === handler) serving = null;
  };
}

/** Whether `to` is a screen of this program, rather than another document
 * (the privacy page, the engine's files, a friend room, another site). */
export function servable(to: URL) {
  return (
    to.origin === location.origin &&
    (to.pathname === '/' || aiPath(to.pathname)) &&
    // A room owns its socket, seat and clock: crossing into or out of one
    // still loads the page.
    !to.searchParams.has('room') &&
    !new URLSearchParams(location.search).has('room')
  );
}

export function navigate(to: string, how: How = {}) {
  const url = new URL(to, location.href);
  if (serving?.(url, how)) return;
  if (how.replace) location.replace(url.href);
  else location.assign(url.href);
}

type HistoryEntry = { url: string | null; sameDocument: boolean };
type Navigation = {
  currentEntry?: { index: number } | null;
  entries?: () => HistoryEntry[];
};

/** Back to `to`: through history when the entry before this one is that
 * screen in this document (its scroll and state come back with it), else as a
 * new entry. Browsers without the Navigation API go back whenever this
 * document has history of its own. */
export function backTo(to: string) {
  const target = new URL(to, location.href);
  const nav = (window as Window & { navigation?: Navigation }).navigation;
  const at = nav?.currentEntry?.index;
  const entries = nav?.entries?.();
  if (entries && at !== undefined) {
    const before = entries[at - 1];
    const url = before?.url ? new URL(before.url) : null;
    if (
      before?.sameDocument &&
      url &&
      url.pathname === target.pathname &&
      url.search === target.search
    )
      return history.back();
  } else if (history.length > 1 && pushed) return history.back();
  navigate(target.href);
}
