'use client';
/* oxlint-disable next/no-html-link-for-pages -- The AI entry is a separate document with its own browser isolation. */
import {
  useEffect,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import RecentGames from './recent-games';
import SiteLinks from './site-links';
import { useLocale } from '@/lib/use-locale';
import { readLast, readStars, starTotals } from '@/lib/endgames';
import { onEndgamesSynced, useEndgameSync } from '@/lib/endgame-sync';
import {
  ArrowRight,
  Bot,
  GitBranch,
  LayoutGrid,
  Swords,
  Users,
} from 'lucide-react';

function lobbyLevels() {
  try {
    return starTotals(readStars(window.localStorage));
  } catch {
    return { passed: 0, stars: 0 };
  }
}
function goOnLink() {
  try {
    const last = readLast(window.localStorage);
    return last
      ? `./ai/?endgame=${encodeURIComponent(last)}`
      : './ai/?endgames';
  } catch {
    return './ai/?endgames';
  }
}

export default function GameLobby({
  signedIn,
  friendDisabled,
  onCreate,
  onExplore,
}: {
  signedIn: boolean;
  friendDisabled: boolean;
  onCreate: () => void;
  onExplore: () => void;
}) {
  const { t } = useLocale();
  // The art leans towards the pointer, its layers at different depths; a mouse only, so a
  // finger scrolling the page does not tip it.
  const lean = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect(),
      x = ((event.clientX - box.left) / box.width) * 2 - 1,
      y = ((event.clientY - box.top) / box.height) * 2 - 1,
      style = event.currentTarget.style;
    style.setProperty('--px', x.toFixed(3));
    style.setProperty('--py', y.toFixed(3));
    style.setProperty('--lean', `${(Math.hypot(x, y) * 9).toFixed(2)}deg`);
  };
  const settle = (event: PointerEvent<HTMLElement>) => {
    const style = event.currentTarget.style;
    for (const name of ['--px', '--py', '--lean']) style.removeProperty(name);
  };
  // The cards carry a soft light where the pointer is.
  const light = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty(
      '--mx',
      `${event.clientX - box.left}px`,
    );
    event.currentTarget.style.setProperty(
      '--my',
      `${event.clientY - box.top}px`,
    );
  };
  const title = t('lobby.title');
  // 残局闯关's progress as this device has it, the account's merged in when signed in.
  useEndgameSync(signedIn);
  const [levels, setLevels] = useState(lobbyLevels);
  // 继续 opens the level last played, or the next once it is passed; the map until then.
  const [goOn, setGoOn] = useState(goOnLink);
  useEffect(
    () =>
      onEndgamesSynced(() => {
        setLevels(lobbyLevels());
        setGoOn(goOnLink());
      }),
    [],
  );
  return (
    <section className="game-lobby" aria-labelledby="lobby-title">
      <div
        className="lobby-welcome"
        onPointerMove={lean}
        onPointerLeave={settle}
      >
        <div className="lobby-art" aria-hidden="true">
          <div className="lobby-grid" />
          <span className="lobby-river">
            <span>楚 河</span>
            <span>汉 界</span>
          </span>
          <span className="lobby-piece lobby-piece-back">馬</span>
          <span className="lobby-piece lobby-piece-black">将</span>
          <span className="lobby-piece lobby-piece-red">帅</span>
        </div>
        <div className="lobby-intro">
          {/* The question is inked in a character at a time; it reads as one line. */}
          <h1 id="lobby-title" aria-label={title}>
            {Array.from(title).map((ch, i) => (
              <span
                key={`${title}:${i}`}
                aria-hidden="true"
                style={{ '--i': i } as CSSProperties}
              >
                {ch}
              </span>
            ))}
          </h1>
        </div>
      </div>
      <div className="lobby-choices">
        <button
          className="lobby-mode lobby-mode-friend"
          disabled={friendDisabled}
          onClick={onCreate}
          onPointerMove={light}
        >
          <span className="lobby-mode-icon">
            <Users size={25} />
          </span>
          <span className="lobby-mode-copy">
            <strong>{t('lobby.friend')}</strong>
          </span>
          <ArrowRight size={21} />
        </button>
        <a
          className="lobby-mode lobby-mode-ai"
          href="./ai/"
          onPointerMove={light}
        >
          <span className="lobby-mode-icon">
            <Bot size={25} />
          </span>
          <span className="lobby-mode-copy">
            <strong>{t('lobby.ai')}</strong>
          </span>
          <ArrowRight size={21} />
        </a>
        {/* The card opens the map; only 继续 goes straight into the level. */}
        <div
          className="lobby-mode lobby-mode-ai lobby-endgames"
          onPointerMove={light}
        >
          <span className="lobby-mode-icon">
            <Swords size={22} />
          </span>
          <span className="lobby-mode-copy">
            <a className="lobby-endgames-map" href="./ai/?endgames">
              <strong>{t('lobby.endgames')}</strong>
            </a>
            <span>
              {levels.passed
                ? t('lobby.endgames.progress', levels)
                : t('lobby.endgames.start')}
            </span>
          </span>
          <a className="lobby-endgames-go" href={goOn}>
            {t(levels.passed ? 'lobby.endgames.go' : 'lobby.endgames.begin')}
          </a>
        </div>
        <div className="lobby-extras">
          <button className="lobby-explore" onClick={onExplore}>
            <GitBranch size={16} /> {t('lobby.explore')}
          </button>
          <a className="lobby-setup" href="./ai/?edit">
            <LayoutGrid size={16} /> {t('lobby.setup')}
          </a>
        </div>
      </div>
      <RecentGames signedIn={signedIn} />
      <SiteLinks />
    </section>
  );
}
