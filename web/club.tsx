import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { findEndgame, loadEndgames } from '@/lib/endgames';
import { LocaleProvider, useLocale } from '@/lib/use-locale';
import { changeCard, changeDaily } from './puzzle-transition';

type GameModule = typeof import('@/app/daily-ui');
type HomeModule = typeof import('@/app/home-ui');
/** What the entry brought, ready for the first render (web/start.tsx). */
export type Screens = { home?: HomeModule; game?: GameModule };

async function prepareDaily(game?: GameModule) {
  const [ui, library] = await Promise.all([
    game ?? import('@/app/daily-ui'),
    loadEndgames(),
  ]);
  return { Game: ui.default, library };
}

type DailyUI = Awaited<ReturnType<typeof prepareDaily>> | null;

function dailyUrl() {
  return (
    location.pathname === '/ai/' &&
    new URLSearchParams(location.search).has('daily')
  );
}
// 摆棋·导入 and the mate drills open in the lobby too, out of their card or
// row, instead of loading the AI document; their way back shrinks into it.
// The editor's own history entries keep the /ai/ path.
function pageUrl(url: { pathname: string; search: string }) {
  const query = new URLSearchParams(url.search);
  return (
    url.pathname === '/ai/' && !query.has('daily') && !query.has('endgames')
  );
}
const hostable = (url: URL) =>
  url.pathname === '/ai/' &&
  ['mate', 'edit', 'game', 'opening'].some((key) => url.searchParams.has(key));

function Waiting({ back, failed }: { back: () => void; failed: boolean }) {
  const { t } = useLocale();
  return (
    <main className="app-shell daily-loading">
      <button className="text-button game-top-back" onClick={back}>
        {t('ai.back')}
      </button>
      <output>{t(failed ? 'err.network-unstable' : 'recent.loading')}</output>
      {failed && (
        <button className="secondary-button" onClick={() => location.reload()}>
          {t('ai.retry')}
        </button>
      )}
    </main>
  );
}

/** The one root of both addresses. A visit that starts on /ai/ still shows
 * only the game there; links between the two load the other address. */
export default function App({
  first,
  returning,
}: {
  first: Screens;
  returning: boolean;
}) {
  if (first.game)
    return (
      <LocaleProvider page="ai">
        <first.game.default />
      </LocaleProvider>
    );
  return <Club Home={first.home!.default} returning={returning} />;
}

// A direct daily link still opens the isolated AI document. When the
// lobby itself is isolated we can swap the two roots without a page load.
function Club({
  Home,
  returning,
}: {
  Home: HomeModule['default'];
  returning: boolean;
}) {
  const [screen, setScreen] = useState({
    daily: false,
    page: false,
    returning,
  });
  const [ui, setUi] = useState<DailyUI>();
  // A page drawn again from history starts afresh, and is drawn afresh at
  // each entry until its editor holds entries of its own again.
  const [visit, setVisit] = useState(0);
  const held = useRef(false);
  const ready = useRef<DailyUI | undefined>(undefined);
  const loading = useRef<Promise<void> | undefined>(undefined);
  const leaving = useRef(false);
  const requested = useRef(false);
  const enabled =
    window.crossOriginIsolated &&
    !new URLSearchParams(location.search).has('room');
  function load() {
    loading.current ??= prepareDaily().then(
      (loaded) => {
        ready.current = loaded;
      },
      () => {
        ready.current = null;
      },
    );
    return loading.current;
  }
  useEffect(() => {
    if (enabled) void load();
  }, [enabled]);
  // The row or card a page shrinks back into, once the lobby is drawn: the
  // link that opened it, or for a mate drill (which moves on from puzzle to
  // puzzle) its mate's row, which the lobby's URL still names.
  const opener = useRef('');
  function pageCard() {
    const mate = new URLSearchParams(location.search).get('mate');
    const pattern =
      mate &&
      ready.current &&
      findEndgame(ready.current.library, mate)?.pattern;
    return (
      (pattern &&
        document.querySelector(
          `.mate-themes a[data-pattern="${CSS.escape(pattern)}"]`,
        )) ||
      [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].find(
        (link) => link.href === opener.current,
      )
    );
  }
  // The page a turn is heading for until it is drawn, and where the lobby was
  // scrolled when a page opened over it.
  const turning = useRef<boolean | null>(null);
  const lobbyScroll = useRef(0);
  function showPage(page: boolean, link?: Element) {
    turning.current = page;
    void changeCard(page, page ? () => link : pageCard, () => {
      // Back may have come before the snapshot: draw what the URL says.
      const now = pageUrl(location);
      turning.current = null;
      held.current = false;
      flushSync(() => {
        setUi(ready.current);
        setScreen({ daily: false, page: now, returning: true });
      });
      window.scrollTo(0, now ? 0 : lobbyScroll.current);
    });
  }
  function leavePage(to: string) {
    if (turning.current !== null) return;
    history.pushState(null, '', to);
    showPage(false);
  }
  function show(daily: boolean) {
    requested.current = daily;
    const turn = changeDaily(daily, () => {
      flushSync(() => {
        setUi(ready.current);
        setScreen({ daily, page: false, returning: true });
      });
      window.scrollTo(0, 0);
      if (!daily)
        document
          .querySelector<HTMLElement>('.lobby-daily')
          ?.focus({ preventScroll: true });
    });
    // If the module was late, keep the picture stable for the whole turn.
    // Back changes the URL before the outgoing snapshot releases its UI.
    if (daily && ready.current === undefined) {
      void Promise.all([load(), turn]).then(() => {
        if (requested.current && !leaving.current && dailyUrl())
          flushSync(() => setUi(ready.current));
      });
    }
  }
  useEffect(() => {
    const follow = () => {
      leaving.current = false;
      const daily = dailyUrl();
      const page = pageUrl(location);
      const shown = turning.current ?? screen.page;
      // The editor moves between its own entries by itself.
      if (page && shown) {
        if (turning.current === null && !held.current) setVisit((n) => n + 1);
        return;
      }
      if (page !== shown && !daily) {
        if (!page || ready.current) showPage(page);
        else location.reload();
        return;
      }
      if (daily || requested.current || screen.daily) show(daily);
    };
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, [screen.daily, screen.page]);
  // Links into those pages, and from them back to the lobby, stay here.
  useEffect(() => {
    if (!enabled) return;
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
      const url = new URL(link.href);
      if (url.origin !== location.origin) return;
      const { page, daily } = screen;
      // A second tap while a page is still opening or closing waits for it
      // (the lobby's relative links would also resolve against the new URL).
      if (turning.current !== null) {
        event.preventDefault();
        return;
      }
      if (!page && !daily && hostable(url) && ready.current) {
        event.preventDefault();
        opener.current = link.href;
        lobbyScroll.current = window.scrollY;
        history.pushState(null, '', url.pathname + url.search);
        showPage(true, link);
      } else if (page && url.pathname === '/' && !url.search.includes('room')) {
        event.preventDefault();
        leavePage(url.pathname + url.search);
      }
    };
    document.addEventListener('click', click);
    return () => document.removeEventListener('click', click);
  }, [enabled, screen]);
  function enter() {
    if (location.pathname === '/ai/') return;
    history.pushState(null, '', '/ai/?daily');
    show(true);
  }
  function back() {
    if (leaving.current || location.pathname !== '/ai/') return;
    leaving.current = true;
    history.back();
  }
  return (
    <LocaleProvider page={screen.daily || screen.page ? 'ai' : 'home'}>
      {screen.page && ui ? (
        <ui.Game
          key={visit}
          hosted={{
            leave: leavePage,
            hold: (on) => {
              held.current = on;
            },
          }}
        />
      ) : !screen.daily ? (
        <Home
          returning={screen.returning}
          onDaily={enabled ? enter : undefined}
        />
      ) : ui ? (
        <ui.Game dailyEntry={{ library: ui.library, back }} />
      ) : (
        <Waiting back={back} failed={ui === null} />
      )}
    </LocaleProvider>
  );
}
