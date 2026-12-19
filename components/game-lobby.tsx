'use client';
/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: plain links between the site's screens stay in this document (web/router.ts) and still open in a new tab. */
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
  unsavedStars,
  type Endgame,
} from '@/lib/endgames';
import { onEndgamesSynced, useEndgameSync } from '@/lib/endgame-sync';
import { streak, trainingDays, trainingStorage } from '@/lib/training';
import { lobbyHour, lobbyMood } from '@/lib/lobby-life';
import { gameArchive } from '@/lib/archive-storage';
import type { ArchivedGame } from '@/lib/archive';
import type { Side } from '@/lib/xiangqi';
import { useTrainingDay } from '@/lib/use-training-day';
import { Fan, Chip, Mountains, Coins, Spark } from './lobby-art';
import { showDeparture } from '@/web/club-motion';
import { backTo, navigate } from '@/web/router';
import { usePuzzleTitle } from './puzzle-title';

/** How long the generals keep moving with nobody touching the page. */
const LIFE_REST_MS = 60000;
const VISITED = 'chuhan-lobby-visited';
let visitedBefore: number | null | undefined;
/** When the lobby was opened before this page load, read once and then moved to now. */
function lastVisit() {
  if (visitedBefore === undefined) {
    visitedBefore = null;
    try {
      const saved = Number(localStorage.getItem(VISITED));
      if (saved > 0) visitedBefore = saved;
      localStorage.setItem(VISITED, String(Date.now()));
    } catch {
      /* Without storage every visit is a first one. */
    }
  }
  return visitedBefore;
}

function Welcome({ day, days }: { day: number; days: TrainingDays }) {
  const { locale, t } = useLocale();
  const headline = t('lobby.title');
  // Keep whole words together for the Latin scripts.
  const parts = locale === 'zh' ? Array.from(headline) : headline.split(' ');
  const [hour, setHour] = useState(() => lobbyHour(new Date()));
  // Unknown until the archive is read: no mood flickers in before it.
  const [games, setGames] = useState<ArchivedGame[] | null>(null);
  const [visited] = useState(lastVisit);
  const [awake, setAwake] = useState(false);
  const [rest, setRest] = useState(false);
  const [hop, setHop] = useState<{ side: Side; n: number } | null>(null);
  const black = useRef<HTMLDivElement>(null);
  const mood =
    games &&
    lobbyMood({
      games,
      days: days.keys(),
      streak: streak(days, day),
      visited,
      now: new Date(),
    });
  const dozing = mood === 'away' && !awake;
  useEffect(() => {
    let live = true;
    const read = () =>
      void gameArchive()
        .list()
        .then((list) => {
          if (live) setGames(list);
        })
        .catch(() => {
          // Without the archive the generals still know the daily challenge.
          if (live) setGames([]);
        });
    const update = () => {
      if (document.visibilityState !== 'visible') return;
      setHour(lobbyHour(new Date()));
      read();
    };
    update();
    // The light moves on with the clock while the lobby stays open.
    const timer = setInterval(() => setHour(lobbyHour(new Date())), 300000);
    window.addEventListener('pageshow', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener('pageshow', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  // Save the battery: a minute untouched, the loops stop until the next touch.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let waiting: ((event: Event) => void) | null = null;
    let piece: HTMLDivElement | null = null;
    const stopWaiting = () => {
      if (waiting) piece?.removeEventListener('animationiteration', waiting);
      waiting = null;
    };
    const settle = () => {
      // Stop the generals between rounds, when both stand still.
      piece = black.current;
      if (!piece) return setRest(true);
      const own = piece;
      waiting = (event: Event) => {
        // Only the round itself, not the glints and z's inside it.
        if (event.target !== own || (event as AnimationEvent).pseudoElement)
          return;
        stopWaiting();
        setRest(true);
      };
      piece.addEventListener('animationiteration', waiting);
    };
    const wake = () => {
      stopWaiting();
      setRest(false);
      clearTimeout(timer);
      timer = setTimeout(settle, LIFE_REST_MS);
    };
    wake();
    const visible = () => {
      if (document.visibilityState === 'visible') wake();
    };
    document.addEventListener('pointerdown', wake);
    document.addEventListener('keydown', wake);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearTimeout(timer);
      stopWaiting();
      document.removeEventListener('pointerdown', wake);
      document.removeEventListener('keydown', wake);
      document.removeEventListener('visibilitychange', visible);
    };
  }, []);
  const round = dozing ? 'doze' : (mood ?? 'none');
  useEffect(() => {
    // A new mood restarts the black general's round: start the red one's with it,
    // or the knock lands on nobody. (Chrome before 84 has no getAnimations.)
    const pair = black.current?.closest('.club-pair');
    pair?.querySelectorAll('.club-act, .club-ripple').forEach((act) =>
      act.getAnimations?.().forEach((animation) => {
        animation.currentTime = 0;
      }),
    );
  }, [round]);
  useEffect(() => {
    if (!hop) return;
    const timer = setTimeout(() => setHop(null), 560);
    return () => clearTimeout(timer);
  }, [hop]);
  return (
    <div
      className="lobby-welcome"
      data-hour={hour}
      data-mood={dozing ? 'away' : mood === 'away' ? undefined : mood}
      data-rest={rest ? '' : undefined}
    >
      <div className="club-wood" aria-hidden="true" />
      <div className="club-sky" aria-hidden="true" />
      <div className="club-pair" aria-hidden="true">
        <div className="club-moon">
          <i />
        </div>
        <div className="club-motes">
          {MOTES.map((style, i) => (
            <i key={i} style={style} />
          ))}
        </div>
        {(['black', 'red'] as const).map((side) => (
          <div
            key={side}
            className={`club-piece club-${side}`}
            onPointerDown={() => {
              if (side === 'black') setAwake(true);
              setHop((last) => ({ side, n: (last?.n ?? 0) + 1 }));
            }}
          >
            <div
              className="club-act"
              ref={side === 'black' ? black : undefined}
            >
              <div
                className="club-hop"
                data-hop={hop?.side === side ? hop.n % 2 : undefined}
              >
                <div className="club-lift">
                  <div className="club-man">
                    <div>{zhMessages[`piece.${side}.k`]}</div>
                  </div>
                </div>
              </div>
              {side === 'black' && dozing && (
                <span className="club-doze">
                  <i>z</i>
                  <i>z</i>
                  <i>z</i>
                </span>
              )}
              {side === 'red' && mood === 'won' && (
                <span className="club-seal">{zhMessages['result.won']}</span>
              )}
              {side === 'red' && mood === 'streak' && (
                <img className="club-flame" src="/art/streak.svg" alt="" />
              )}
            </div>
            <i className="club-ripple" />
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

/** Dust in the light, placed by hand so every visit looks the same. */
const MOTES = [
  [8, 62, -1.2, 10.5],
  [22, 30, -7.4, 12.8],
  [37, 78, -3.9, 9.6],
  [50, 18, -9.8, 13.4],
  [63, 55, -5.1, 11.2],
  [76, 84, -0.4, 12.1],
  [88, 36, -6.6, 10.2],
].map(([left, top, delay, duration]) => ({
  left: `${left}%`,
  top: `${top}%`,
  animationDelay: `${delay}s`,
  animationDuration: `${duration}s`,
}));

export function Challenge({
  onDaily,
  day,
  days,
}: {
  day: number;
  days: TrainingDays;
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

type TrainingDays = ReturnType<typeof trainingDays>;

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
      backTo('/');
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
      unsaved={unsavedStars()}
      onBack={back}
      onPick={(puzzle) => {
        // The chosen level takes the map's history entry, its disc growing
        // into the board.
        if (!leaving.current && location.pathname === '/ai/')
          navigate('/ai/?endgame=' + encodeURIComponent(puzzle.id), {
            replace: true,
            kind: 'level',
            card: () =>
              document.querySelector(
                `[data-level="${CSS.escape(puzzle.id)}"] .endgame-disc`,
              ),
          });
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
      <Welcome day={day} days={days} />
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
