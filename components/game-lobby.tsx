'use client';
/* oxlint-disable next/no-html-link-for-pages -- AI, the level map and daily puzzles are isolated documents. */
import { useState, useEffect } from 'react';
import {
  ArrowRight,
  ChevronRight,
  Cpu,
  Users,
  Flag,
  GitBranch,
  LayoutGrid,
} from 'lucide-react';
import { useLocale } from '@/lib/use-locale';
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
import {
  dailyPuzzle,
  streak,
  trainingDays,
  trainingStorage,
} from '@/lib/training';
import { useTrainingDay } from '@/lib/use-training-day';
import { parseFen } from '@/lib/position';
import PositionDiagram from './position-diagram';
import { Streak } from './club-marks';
import { usePuzzleTitle } from './puzzle-title';

function progress() {
  const store = trainingStorage();
  return {
    last: readLast(store),
    stars: readStars(store),
    days: trainingDays(store),
  };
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
  const { t, locale } = useLocale();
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
  const today = dailyPuzzle(list, day);
  const solved = days.get(day);
  const headline = t('lobby.title');
  return (
    <section className="game-lobby" aria-labelledby="lobby-title">
      <div className="lobby-welcome">
        <img
          className="lobby-art"
          src="/art/generals.webp"
          width="1200"
          height="649"
          alt=""
          fetchPriority="high"
        />
        <h1 id="lobby-title">
          {locale === 'zh' ? (
            <>
              {headline.slice(0, 3)}
              <br />
              {headline.slice(3)}
            </>
          ) : (
            headline
          )}
        </h1>
      </div>
      <div className="lobby-choices">
        <button
          className="lobby-mode lobby-mode-friend"
          disabled={friendDisabled}
          onClick={onCreate}
        >
          <Users aria-hidden="true" />
          {t('lobby.friend')}
        </button>
        <a className="lobby-mode lobby-mode-ai" href="./ai/">
          <Cpu aria-hidden="true" />
          {t('lobby.ai')}
        </a>
      </div>
      <div className="lobby-endgames">
        <a className="lobby-endgames-map" href="./ai/?endgames">
          <strong>
            <Flag aria-hidden="true" />
            {t('lobby.endgames')}
          </strong>
          {place && level && (
            <span>
              {t('endgames.levelShort', place)} {title(level)}
            </span>
          )}
        </a>
        <a
          className="lobby-endgames-go"
          href={
            level && (saved || stars.size)
              ? `./ai/?endgame=${encodeURIComponent(level.id)}`
              : './ai/?endgames'
          }
        >
          {t(
            saved || stars.size ? 'lobby.endgames.go' : 'lobby.endgames.begin',
          )}{' '}
          <ChevronRight size={16} />
        </a>
      </div>
      <a href="./ai/?daily" className="lobby-daily">
        <div className="daily-board">
          {today && (
            <PositionDiagram
              board={parseFen(today.fen).board}
              title={t('growth.daily')}
            />
          )}
        </div>
        <strong>{t('growth.daily')}</strong>
        <Streak days={streak(days, day)} />
        {today && (
          <span className="daily-task">
            {t('endgames.goal.short', { mate: today.mate })}
          </span>
        )}
        <span className="daily-start">
          {solved
            ? t('growth.replay', { n: solved.stars })
            : t('club.challenge')}{' '}
          <ArrowRight size={16} />
        </span>
      </a>
      <div className="lobby-extras">
        <button className="lobby-explore" onClick={onExplore}>
          <GitBranch />
          {t('lobby.explore')}
        </button>
        <a className="lobby-setup" href="./ai/?edit">
          <LayoutGrid />
          {t('lobby.setup')}
        </a>
      </div>
    </section>
  );
}
