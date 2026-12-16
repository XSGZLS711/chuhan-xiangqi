import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import Home from '@/app/page';
import { loadEndgames } from '@/lib/endgames';
import { LocaleProvider, useLocale } from '@/lib/use-locale';
import { changeDaily } from './puzzle-transition';

async function prepareDaily() {
  const [ui, library] = await Promise.all([
    import('@/app/daily-ui'),
    loadEndgames(),
  ]);
  return { Game: ui.default, library };
}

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

// A direct daily link still opens the isolated AI document. When the
// lobby itself is isolated we can swap the two roots without a page load.
export default function Club({ returning }: { returning: boolean }) {
  const [screen, setScreen] = useState({ daily: false, returning });
  const [ui, setUi] = useState<Awaited<
    ReturnType<typeof prepareDaily>
  > | null>();
  const leaving = useRef(false);
  const requested = useRef(false);
  const enabled =
    window.crossOriginIsolated &&
    !new URLSearchParams(location.search).has('room');
  useEffect(() => {
    if (enabled && ui === undefined)
      void prepareDaily().then(setUi, () => setUi(null));
  }, [enabled, ui]);
  function show(daily: boolean) {
    requested.current = daily;
    changeDaily(daily, () => {
      flushSync(() => setScreen({ daily, returning: true }));
      window.scrollTo(0, 0);
      if (!daily)
        document
          .querySelector<HTMLElement>('.lobby-daily')
          ?.focus({ preventScroll: true });
    });
  }
  useEffect(() => {
    const follow = () => {
      leaving.current = false;
      const daily =
        location.pathname === '/ai/' &&
        new URLSearchParams(location.search).has('daily');
      if (daily || requested.current || screen.daily) show(daily);
    };
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, [screen.daily]);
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
    <LocaleProvider page={screen.daily ? 'ai' : 'home'}>
      {!screen.daily ? (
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
