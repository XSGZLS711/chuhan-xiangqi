'use client';
/* oxlint-disable next/no-html-link-for-pages -- The AI entry is a separate document with its own browser isolation. */
import {
  useEffect,
  useState,
  type CSSProperties,
  type PointerEvent,
} from 'react';
import LobbyPosition from './lobby-position';
import { useLocale } from '@/lib/use-locale';
import { readLast, readStars, starTotals } from '@/lib/endgames';
import { onEndgamesSynced, useEndgameSync } from '@/lib/endgame-sync';
import { ArrowRight, TrendingUp, GitBranch, LayoutGrid } from 'lucide-react';

function ModeMark({ kind }: { kind: 'friend' | 'ai' | 'endgames' }) {
  return (
    <svg
      viewBox="0 0 32 32"
      className="lobby-mark"
      width="28"
      height="28"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === 'friend' ? (
        <>
          <path d="M10 21A9 9 0 1 1 21 10M8 12h8M12 8v8" />
          <circle cx="20" cy="20" r="9" />
          <path d="M16 20h8M20 16v8" />
        </>
      ) : kind === 'ai' ? (
        <>
          <path d="M5 6h22v20H5zM5 6l22 20M27 6L5 26M16 3v4m0 18v4M3 16h4m18 0h4" />
          <circle cx="16" cy="16" r="6" fill="var(--accent)" />
          <circle cx="16" cy="16" r="2" fill="currentColor" />
        </>
      ) : (
        <>
          <path d="M7 6h18v19H7zM4 4h3v23H4zM25 4h3v23h-3zM7 20l5-7 4 4 3-5 6 9" />
          <circle cx="13" cy="10" r="1" />
        </>
      )}
    </svg>
  );
}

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
  onGrowth,
}: {
  signedIn: boolean;
  friendDisabled: boolean;
  onCreate: () => void;
  onExplore: () => void;
  onGrowth: () => void;
}) {
  const { t } = useLocale();
  // The board leans towards the pointer with a mouse only, so a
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
          <LobbyPosition />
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
            <ModeMark kind="friend" />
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
            <ModeMark kind="ai" />
          </span>
          <span className="lobby-mode-copy">
            <strong>{t('lobby.ai')}</strong>
          </span>
          <ArrowRight size={21} />
        </a>
        {/* The card opens the map; only 继续 goes straight into the level. Its name alone, no
            line under it (Lucian's choice). */}
        <div
          className="lobby-mode lobby-mode-ai lobby-endgames"
          onPointerMove={light}
        >
          <span className="lobby-mode-icon">
            <ModeMark kind="endgames" />
          </span>
          <span className="lobby-mode-copy">
            <a className="lobby-endgames-map" href="./ai/?endgames">
              <strong>{t('lobby.endgames')}</strong>
            </a>
          </span>
          <a className="lobby-endgames-go" href={goOn}>
            {t(levels.passed ? 'lobby.endgames.go' : 'lobby.endgames.begin')}
          </a>
        </div>
        <div className="lobby-extras">
          <button className="lobby-explore" onClick={onExplore}>
            <GitBranch size={16} /> {t('lobby.explore')}
          </button>
          <button className="lobby-growth" onClick={onGrowth}>
            <TrendingUp size={16} />
            {t('growth.title')}
          </button>
          <a className="lobby-setup" href="./ai/?edit">
            <LayoutGrid size={16} /> {t('lobby.setup')}
          </a>
        </div>
      </div>
    </section>
  );
}
