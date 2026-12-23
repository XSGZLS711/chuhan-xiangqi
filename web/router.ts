// Moving between the site's screens without loading another document. The
// lobby (/, each language's /zh/, /en/ and /vi/, and its map at /ai/?endgames), the daily board (/ai/?daily) and
// every other page of /ai/ are screens of one program (web/club.tsx), which
// serves the navigations below. Without it they load the address as a link.

// Its popstate listener has to come before every screen's.
import './step-history';
import { forgetCanonical } from '../lib/canonical';
import { isHomePath } from '../lib/i18n';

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

/** Changes the address for a screen change, as a new entry or in place. */
export function moveTo(to: URL, replace = false) {
  forgetCanonical();
  const path = to.pathname + to.search + to.hash;
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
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
    (isHomePath(to.pathname) || aiPath(to.pathname)) &&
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
 * screen in this document (`accept` widens which screens count), so its
 * scroll and state come back with it; else as a new entry. Without the
 * Navigation API this document cannot see the entry before, so it always
 * adds one rather than risk leaving the site. `/` is the lobby at whichever
 * of its addresses the visit was on. */
export function backTo(to: string, accept?: (url: URL) => boolean) {
  const target = new URL(to, location.href);
  const nav = (window as Window & { navigation?: Navigation }).navigation;
  const at = nav?.currentEntry?.index;
  const before = at ? nav?.entries?.()[at - 1] : undefined;
  const url = before?.sameDocument && before.url ? new URL(before.url) : null;
  if (
    url &&
    url.origin === target.origin &&
    (accept
      ? accept(url)
      : url.search === target.search &&
        (url.pathname === target.pathname ||
          (target.pathname === '/' && isHomePath(url.pathname))))
  )
    return history.back();
  navigate(target.href);
}
