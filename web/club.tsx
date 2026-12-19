import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  findEndgame,
  loadEndgames,
  loadedEndgames,
  type Endgame,
} from '@/lib/endgames';
import { LocaleProvider, useLocale } from '@/lib/use-locale';
import { changeCard, changeDaily, setAiTableReady } from './puzzle-transition';
import { changeTable, tableTurn } from './table-transition';
import {
  backTo,
  moveTo,
  navigate,
  routeOf,
  servable,
  serve,
  type How,
  type Route,
} from './router';

type GameModule = typeof import('@/app/daily-ui');
type HomeModule = typeof import('@/app/home-ui');
/** What the entry brought, ready for the first render (web/start.tsx). */
export type Screens = { home?: HomeModule; game?: GameModule };

/** Whether the browser loaded this document again in place (a reload, a page
 * the phone had put away, a step through history) rather than by a link. */
function loadedAgain() {
  const entry = performance.getEntriesByType?.('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  return entry?.type === 'reload' || entry?.type === 'back_forward';
}

/** A module or the library: undefined until it arrives, null if it failed. */
type Loaded<T> = { current: T | null | undefined };

function Waiting({
  back,
  failed,
  page,
}: {
  back?: () => void;
  failed: boolean;
  /** daily-loading in the lobby's styles, puzzle-loading in the game's. */
  page: string;
}) {
  const { t } = useLocale();
  return (
    <main className={`app-shell ${page}`}>
      {back && (
        <button className="text-button game-top-back" onClick={back}>
          {t('ai.back')}
        </button>
      )}
      <output>{t(failed ? 'err.network-unstable' : 'recent.loading')}</output>
      {failed && (
        <button className="secondary-button" onClick={() => location.reload()}>
          {t('ai.retry')}
        </button>
      )}
    </main>
  );
}

/** The one root of both addresses (web/router.ts). The lobby, its map, the
 * daily board and every page of /ai/ are its screens: following a link
 * between them, or going back, changes the screen without a page load, and
 * a card grows into its page and the page shrinks back into it. */
export default function App({
  first,
  returning,
}: {
  first: Screens;
  returning: boolean;
}) {
  const [booted] = useState(() => routeOf(location));
  const [view, setView] = useState({
    screen: booted,
    returning,
    // A page drawn again starts afresh.
    visit: 0,
  });
  const shown = useRef<Route>(booted);
  const home: Loaded<HomeModule> = useRef(first.home);
  const game: Loaded<GameModule> = useRef(first.game);
  const library: Loaded<readonly Endgame[]> = useRef(
    loadedEndgames() ?? undefined,
  );
  const [, setArrived] = useState(0);
  const loads = useRef(new Map<object, Promise<void>>());
  // A screen change in progress: what arrives meanwhile is drawn after it,
  // so the incoming picture holds still.
  const settling = useRef<Promise<unknown>>(Promise.resolve());
  function bring<T>(into: Loaded<T>, load: () => Promise<T>) {
    if (into.current !== undefined) return Promise.resolve();
    let pending = loads.current.get(into);
    if (!pending) {
      pending = load().then(
        (value) => {
          into.current = value;
        },
        () => {
          into.current = null;
        },
      );
      loads.current.set(into, pending);
      void pending
        .then(() => settling.current)
        .then(() => setArrived((n) => n + 1));
    }
    return pending;
  }
  const need = (route: Route) =>
    Promise.all(
      route === 'home'
        ? [bring(home, () => import('@/app/home-ui'))]
        : [
            bring(game, () => import('@/app/daily-ui')),
            ...(route === 'daily' ? [bring(library, loadEndgames)] : []),
          ],
    );
  const ready = (route: Route) =>
    route === 'home'
      ? home.current !== undefined
      : game.current !== undefined &&
        (route !== 'daily' || library.current !== undefined);
  useEffect(() => {
    // Once this screen is up: from the lobby, what its cards open; from a
    // page, the lobby it goes back to (the engine's files come first there).
    // The screen itself first: /ai/ also shows the lobby's map, and the
    // daily board, which wait for their code here.
    void need(booted);
    const later = window.setTimeout(() => {
      if (booted === 'home') void need('daily');
      else void need('home');
    }, 0);
    return () => clearTimeout(later);
  }, [booted]);

  // The page a turn is heading for until it is drawn; a page's editor holding
  // history entries of its own; the lobby's scroll when a page opened over
  // it; and how the page being shown was opened.
  const turning = useRef<Route | null>(null);
  const held = useRef(false);
  const lobbyScroll = useRef(0);
  const opener = useRef({ link: '', bare: false });
  const leavingDaily = useRef(false);
  const waiting = useRef(0);
  // Screen changes drawn so far, and the visit a history step drew.
  const drawn = useRef(0);
  const restoredVisit = useRef(-1);

  /** `traversal`: drawn by a step through history, as a page the browser
   * keeps would come back. */
  function draw(traversal = false) {
    turning.current = null;
    held.current = false;
    leavingDaily.current = false;
    drawn.current++;
    // Back may have come before the snapshot: draw what the URL says.
    const now = routeOf(location);
    const lobby = now === 'home' && shown.current !== 'home';
    shown.current = now;
    flushSync(() =>
      setView((v) => {
        if (traversal) restoredVisit.current = v.visit + 1;
        return { screen: now, returning: true, visit: v.visit + 1 };
      }),
    );
    // The map scrolls to its level itself.
    if (now !== 'home') window.scrollTo(0, 0);
    else if (lobby && location.pathname === '/')
      window.scrollTo(0, lobbyScroll.current);
  }
  // The row or card a page shrinks back into, once the lobby is drawn: the
  // link that opened it, for a mate drill (which moves on from puzzle to
  // puzzle) its mate's row, which the lobby's URL still names, and for an AI
  // game its card in the lobby.
  function pageCard() {
    const mate = new URLSearchParams(location.search).get('mate');
    const pattern =
      mate && library.current && findEndgame(library.current, mate)?.pattern;
    return (
      (pattern &&
        document.querySelector(
          `.mate-themes a[data-pattern="${CSS.escape(pattern)}"]`,
        )) ||
      [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].find(
        (link) => link.href === opener.current.link,
      ) ||
      (opener.current.bare && location.pathname === '/' && !location.search
        ? document.querySelector('.lobby-mode-ai')
        : null)
    );
  }
  function showDaily(daily: boolean, from: Route) {
    // Between the daily board and another page: no card to grow from.
    if (from === 'page' || routeOf(location) === 'page') return draw();
    const turn = changeDaily(daily, () => {
      draw();
      if (!daily)
        document
          .querySelector<HTMLElement>('.lobby-daily')
          ?.focus({ preventScroll: true });
    });
    if (turn) settling.current = turn;
  }
  /** Shows the screen the address now names. */
  function change(how: How = {}, link?: Element, traversal = false) {
    const next = routeOf(location);
    const from = turning.current ?? shown.current;
    const show = () => draw(traversal);
    if (next === from) {
      // The editor moves between its own entries by itself; the lobby follows
      // its own tabs and map.
      if (next === 'page' && turning.current === null && !held.current) show();
      return;
    }
    // The daily board opens at once, waiting in place for its code; another
    // screen keeps the current one until it can be drawn.
    if (next !== 'daily' && !ready(next)) {
      const wait = ++waiting.current;
      void need(next).then(() => {
        if (wait === waiting.current && routeOf(location) === next)
          change(how, link, traversal);
      });
      return;
    }
    waiting.current++;
    if (next === 'daily') void need('daily');
    if (next === 'daily' || from === 'daily')
      return showDaily(next === 'daily', from);
    const opening = next === 'page';
    turning.current = next;
    // A turn dropped before it drew (another one took its place) still
    // leaves the screen the address names.
    const before = drawn.current;
    const settle = (turn: Promise<unknown> | undefined) => {
      settling.current = turn ?? Promise.resolve();
      void settling.current.finally(() => {
        if (drawn.current === before && turning.current === next) show();
      });
    };
    if (opening && how.table) {
      // The setup dialog becomes the table. The game opens its sound once the
      // turn is over: opening the audio device can stall the animation.
      const animated =
        !!document.startViewTransition &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches;
      let done = () => {};
      if (animated)
        setAiTableReady(new Promise<void>((resolve) => (done = resolve)));
      void changeTable(true, show);
      const finished = tableTurn() ?? Promise.resolve();
      settle(finished);
      void finished.finally(() => {
        if (animated) setAiTableReady(undefined);
        done();
      });
      return;
    }
    const card = how.card ?? (opening ? () => link : pageCard);
    const kind =
      how.kind ??
      (link?.closest('[data-level], .endgame-disc') ? 'level' : 'card');
    settle(changeCard(opening, card, show, kind));
  }
  /** Takes a navigation to a screen of this program; false for another
   * document. */
  function take(to: URL, how: How, link?: Element) {
    if (!servable(to)) return false;
    // A second tap while a screen is still turning waits for it (relative
    // links would also resolve against the new address).
    if (turning.current !== null) return true;
    const from = shown.current;
    const next = routeOf(to);
    // Code still on its way: the address changes once the screen can be
    // drawn, and taps wait meanwhile.
    if (next !== 'daily' && !ready(next)) {
      const wait = ++waiting.current;
      turning.current = from;
      void need(next).then(() => {
        if (wait !== waiting.current) return;
        turning.current = null;
        take(to, how, link);
      });
      return true;
    }
    if (from === 'home' && next !== 'home') {
      lobbyScroll.current = window.scrollY;
      opener.current = {
        link: link instanceof HTMLAnchorElement ? link.href : '',
        bare: !to.search,
      };
    }
    moveTo(to, how.replace);
    if (from === 'home' && next === 'home')
      // The lobby moves between its tabs and map by history (app/page.tsx).
      window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    else change(how, link);
    return true;
  }
  // The listeners below outlive renders; they call this render's functions.
  const latest = useRef({ take, change });
  latest.current = { take, change };
  useEffect(() => serve((to, how) => latest.current.take(to, how)), []);
  useEffect(() => {
    const follow = () => {
      leavingDaily.current = false;
      // A step through history drops a navigation still waiting for code.
      if (turning.current === shown.current) {
        waiting.current++;
        turning.current = null;
      }
      latest.current.change({}, undefined, true);
    };
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, []);
  // Links between the screens stay in this document.
  useEffect(() => {
    const click = (event: MouseEvent) => {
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
      const link = event.target.closest<HTMLAnchorElement>('a[href]');
      if (!link || link.target || link.hasAttribute('download')) return;
      if (latest.current.take(new URL(link.href), {}, link))
        event.preventDefault();
    };
    document.addEventListener('click', click);
    return () => document.removeEventListener('click', click);
  }, []);
  function dailyBack() {
    if (leavingDaily.current || routeOf(location) !== 'daily') return;
    leavingDaily.current = true;
    // Back to the lobby or its map, whichever opened the board.
    backTo('/', (url) => routeOf(url) === 'home');
  }

  const { screen, visit } = view;
  // The styles the document loaded on are surely here.
  const waitingStyle = first.home ? 'daily-loading' : 'puzzle-loading';
  const Game = game.current?.default;
  const Home = home.current?.default;
  return (
    <LocaleProvider page={screen === 'home' ? 'home' : 'ai'}>
      {screen === 'home' ? (
        Home ? (
          <Home
            returning={view.returning}
            onDaily={() => navigate('/ai/?daily')}
          />
        ) : (
          <Waiting page={waitingStyle} failed={home.current === null} />
        )
      ) : screen === 'daily' ? (
        Game && library.current ? (
          <Game dailyEntry={{ library: library.current, back: dailyBack }} />
        ) : (
          <Waiting
            page={waitingStyle}
            back={dailyBack}
            failed={game.current === null || library.current === null}
          />
        )
      ) : Game ? (
        <Game
          key={visit}
          hosted={{
            leave: (to) => navigate(to),
            hold: (on) => {
              held.current = on;
            },
            // The page this document loaded on again, or one reached by a step
            // through history, goes on from where it was.
            restored:
              visit === restoredVisit.current ||
              (booted === 'page' && visit === 0 && loadedAgain()),
          }}
        />
      ) : (
        <Waiting
          page={waitingStyle}
          back={() => navigate('/')}
          failed={game.current === null}
        />
      )}
    </LocaleProvider>
  );
}
