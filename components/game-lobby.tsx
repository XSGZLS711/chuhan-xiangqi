'use client';
/* oxlint-disable next/no-html-link-for-pages -- Keep real links for new tabs and browsers without isolation. */
import { Fragment, useState, useEffect, useRef, type MouseEvent } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { useLocale } from '@/lib/use-locale';
import { AI_LEVELS } from '@/lib/ai-game';
import { zhMessages } from '@/lib/locales/zh';
import {
  currentLevel,
  findEndgame,
  isOpen,
  levelPlace,
  loadEndgames,
  readLast,
  readStars,
  type Endgame,
} from '@/lib/endgames';
import { onEndgamesSynced, useEndgameSync } from '@/lib/endgame-sync';
import { streak, trainingDays, trainingStorage } from '@/lib/training';
import { useTrainingDay } from '@/lib/use-training-day';
import { Fan, Chip, Mountains, Coins, Spark } from './lobby-art';
import { showDeparture } from '@/web/club-motion';
import { usePuzzleTitle } from './puzzle-title';

function Welcome() {
  const { locale, t } = useLocale();
  const headline = t('lobby.title');
  // Keep whole words together for the Latin scripts.
  const parts = locale === 'zh' ? Array.from(headline) : headline.split(' ');
  return (
    <div className="lobby-welcome">
      <div className="club-wood" aria-hidden="true" />
      <div className="club-pair" aria-hidden="true">
        {(['black', 'red'] as const).map((side) => (
          <div key={side} className={`club-piece club-${side}`}>
            <div className="club-lift">
              <div className="club-man">
                <div>{zhMessages[`piece.${side}.k`]}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
      <h1 id="lobby-title" aria-label={headline}>
        <span aria-hidden="true">
          {parts.map((part, i) => (
            <Fragment key={i}>
              {locale === 'zh' ? i === 3 && <br /> : i > 0 && ' '}
              <b style={{ animationDelay: `${120 + i * 32}ms` }}>{part}</b>
            </Fragment>
          ))}
        </span>
      </h1>
    </div>
  );
}

export function Challenge({
  onDaily,
  day,
  days,
}: {
  day: number;
  days: ReturnType<typeof trainingDays>;
  onDaily?: () => void;
}) {
  const { t } = useLocale();
  const n = streak(days, day);
  const solved = days.get(day);
  return (
    <a
      href="./ai/?daily"
      className="lobby-daily"
      onClick={(event) => {
        if (
          !onDaily ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onDaily();
      }}
      data-complete={solved ? '' : undefined}
      aria-label={[
        t('growth.daily'),
        t('growth.streak', { n }),
        solved ? t('growth.replay', { n: solved.stars }) : t('club.challenge'),
      ].join(' · ')}
    >
      <span className="club-calendar" aria-hidden="true">
        <b>{new Date(day * 86400000).getUTCDate()}</b>
      </span>
      <strong>{t('growth.daily')}</strong>
      <span className="club-fire">
        <Spark />
        {t('club.days', { n })}
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </a>
  );
}

function progress() {
  const store = trainingStorage();
  return {
    last: readLast(store),
    stars: readStars(store),
    days: trainingDays(store),
  };
}

export type LobbyCard = 'create' | 'ai' | 'leisure';

function followHere(event: MouseEvent<HTMLAnchorElement>, open: () => void) {
  // A modified click still opens the link in its own tab or window.
  if (
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  event.preventDefault();
  open();
}

export function LobbyMap({
  signedIn,
  ui,
}: {
  signedIn: boolean;
  ui: typeof import('@/app/map-ui') | null | undefined;
}) {
  const { t } = useLocale();
  const leaving = useRef(false);
  useEndgameSync(signedIn);
  const back = (event: MouseEvent<HTMLAnchorElement>) =>
    followHere(event, () => {
      if (leaving.current) return;
      leaving.current = true;
      window.addEventListener(
        'popstate',
        () => {
          leaving.current = false;
        },
        { once: true },
      );
      history.back();
    });
  if (!ui)
    return (
      <main className="app-shell map-loading">
        <a className="text-button game-top-back" href="../" onClick={back}>
          {t('ai.back')}
        </a>
        <output>
          {t(ui === null ? 'err.network-unstable' : 'recent.loading')}
        </output>
        {ui === null && (
          <button
            className="secondary-button"
            onClick={() => location.reload()}
          >
            {t('ai.retry')}
          </button>
        )}
      </main>
    );
  return (
    <ui.EndgameList
      onBack={back}
      onPick={(puzzle) => {
        // As on the AI page, the chosen level takes the map's history entry.
        if (!leaving.current && location.pathname === '/ai/')
          location.replace('/ai/?endgame=' + encodeURIComponent(puzzle.id));
      }}
    />
  );
}

export function CardFace({ card }: { card: LobbyCard }) {
  const { t } = useLocale();
  if (card === 'leisure')
    return (
      <>
        <Coins />
        <strong>{t('lobby.leisure')}</strong>
      </>
    );
  const friend = card === 'create';
  return (
    <>
      {friend ? <Fan /> : <Chip />}
      <strong>{t(friend ? 'lobby.friend' : 'lobby.ai')}</strong>
      <small>
        {friend
          ? t('dialog.create')
          : t('lobby.levels', { n: Object.keys(AI_LEVELS).length })}
      </small>
      <span className="lobby-arrow">
        <ArrowRight size={19} />
      </span>
    </>
  );
}

export default function GameLobby({
  signedIn,
  friendDisabled,
  onDaily,
  openCard,
  leisureRef,
  onOpen,
  onMap,
}: {
  signedIn: boolean;
  friendDisabled: boolean;
  onDaily?: () => void;
  openCard: LobbyCard | null;
  leisureRef?: React.RefObject<HTMLButtonElement | null>;
  onOpen: (card: LobbyCard, tile: HTMLElement) => void;
  onMap: () => void;
}) {
  const { t } = useLocale();
  const title = usePuzzleTitle();
  const day = useTrainingDay();
  const [{ last, stars, days }, setProgress] = useState(progress);
  const [list, setList] = useState<readonly Endgame[]>([]);
  useEndgameSync(signedIn);
  useEffect(() => {
    let live = true;
    void loadEndgames()
      .then((data) => {
        if (live) setList(data);
      })
      .catch(() => {
        /* The map and daily links still work after a reload. */
      });
    const refresh = () => setProgress(progress());
    const stop = onEndgamesSynced(refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      live = false;
      stop();
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  const saved = findEndgame(list, last);
  const level =
    saved && isOpen(list, stars, saved.id) ? saved : currentLevel(list, stars);
  const place = level && levelPlace(list, level);
  const resume = saved || stars.size > 0;
  return (
    <section className="game-lobby" aria-labelledby="lobby-title">
      <div className="club-halo" aria-hidden="true" />
      <Welcome />
      <div className="lobby-choices">
        <button
          className="lobby-mode lobby-mode-friend"
          disabled={friendDisabled}
          aria-haspopup="dialog"
          aria-expanded={openCard === 'create'}
          onClick={(event) => onOpen('create', event.currentTarget)}
          aria-label={t('lobby.friend')}
        >
          <CardFace card="create" />
        </button>
        <a
          className="lobby-mode lobby-mode-ai"
          href="./ai/"
          aria-label={t('lobby.ai')}
          aria-haspopup="dialog"
          aria-expanded={openCard === 'ai'}
          onClick={(event) =>
            followHere(event, () => onOpen('ai', event.currentTarget))
          }
        >
          <CardFace card="ai" />
        </a>
        <div className="lobby-endgames">
          <Mountains />
          <a
            className="lobby-endgames-map"
            href="./ai/?endgames"
            onClick={(event) => followHere(event, onMap)}
          >
            <strong>{t('lobby.endgames')}</strong>
            {!(resume && level && place) && (
              <span className="lobby-arrow">
                <ArrowRight size={19} />
              </span>
            )}
          </a>
          {resume && level && place && (
            <a
              className="lobby-endgames-go"
              onClick={(event) => {
                if (
                  !event.metaKey &&
                  !event.ctrlKey &&
                  !event.shiftKey &&
                  !event.altKey &&
                  event.button === 0
                )
                  showDeparture(event.currentTarget);
              }}
              href={`./ai/?endgame=${encodeURIComponent(level.id)}`}
              aria-label={`${t('lobby.endgames.go')} · ${t('endgames.levelShort', place)} ${title(level)}`}
            >
              {t('lobby.endgames.go')}
              <ArrowRight size={16} />
            </a>
          )}
        </div>
        <Challenge day={day} days={days} onDaily={onDaily} />
        <button
          ref={leisureRef}
          className="lobby-leisure"
          disabled={friendDisabled}
          aria-haspopup="dialog"
          aria-expanded={openCard === 'leisure'}
          onClick={(event) => onOpen('leisure', event.currentTarget)}
        >
          <CardFace card="leisure" />
        </button>
      </div>
    </section>
  );
}
