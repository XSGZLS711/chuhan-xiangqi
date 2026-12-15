/* oxlint-disable next/no-html-link-for-pages -- Reviews run in the isolated AI document. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BookOpen,
  CalendarDays,
  Flag,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Palette,
  RotateCcw,
  TrendingUp,
  ScrollText,
} from 'lucide-react';
import { analysisCache } from '@/lib/analysis-cache';
import { Streak } from './club-marks';
import { replayArchive, archiveLabel, type ArchivedGame } from '@/lib/archive';
import { THEMES, boardTheme, applyBoardTheme } from '@/lib/board-theme';
import { CLASSICS } from '@/lib/classics';
import { ratingLabel } from '@/lib/game-analysis';
import {
  openings,
  matingPatterns,
  playedGames,
  recentPerformance,
  priorities,
  type Performance,
  type Drill,
} from '@/lib/growth';
import { formatDateTime, localeMeta } from '@/lib/i18n';
import {
  MATE_PATTERNS,
  OPENING_PATTERNS,
  type PatternId,
} from '@/lib/patterns';
import {
  trainingStorage,
  trainingDays,
  readDrills,
  streak,
} from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import { useTrainingDay } from '@/lib/use-training-day';
import { moveBoard } from '@/lib/xiangqi';
import PositionDiagram from './position-diagram';
import '../app/growth.css';

const reviewPath = (game: ArchivedGame, ply?: number) =>
  `./ai/?game=${encodeURIComponent(game.id)}&back=practice${ply ? '&drill=' + ply : ''}`;

function Calendar() {
  const { locale, t } = useLocale();
  const today = useTrainingDay();
  const days = trainingDays(trainingStorage());
  const solved = days.get(today);
  const dates = new Intl.DateTimeFormat(localeMeta(locale).intl, {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  });
  return (
    <div className="training-calendar">
      <div className="training-heading">
        <h3>
          <CalendarDays size={18} />
          {t('growth.daily')}
        </h3>
        <Streak days={streak(days, today)} />
      </div>
      <ol>
        {Array.from({ length: 7 }, (_, i) => {
          const day = today - 6 + i,
            result = days.get(day);
          const date = new Date(day * 86400000);
          const status =
            dates.format(date) +
            (result ? ' · ' + t('growth.stars', { n: result.stars }) : '');
          return (
            <li
              key={day}
              className={result ? 'sealed' : ''}
              title={status}
              aria-current={day === today ? 'date' : undefined}
            >
              <span className="sr-only">{status}</span>
              <b aria-hidden="true">
                {result ? (
                  <Check size={16} strokeWidth={3} />
                ) : (
                  date.getUTCDate()
                )}
              </b>
              {result && <small aria-hidden="true">{date.getUTCDate()}</small>}
            </li>
          );
        })}
      </ol>
      <a href="./ai/?daily">
        {solved ? t('growth.replay', { n: solved.stars }) : t('club.challenge')}{' '}
        <ChevronRight size={16} />
      </a>
    </div>
  );
}

function Row({
  icon,
  title,
  stat,
  children,
}: {
  icon: ReactNode;
  title: string;
  stat?: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="growth-row">
      <summary>
        {icon}
        <strong>{title}</strong>
        {stat != null && <span>{stat}</span>}
        <ChevronDown size={16} />
      </summary>
      <div className="growth-body">{children}</div>
    </details>
  );
}

export function Trend({ results }: { results: Performance[] }) {
  const { t, locale } = useLocale();
  const points = results.slice(0, 10).reverse();
  if (!points.length) return <p>{t('growth.noTrend')}</p>;
  const coords = points.map(({ score }, i) => [
    points.length === 1 ? 150 : 14 + (272 * i) / (points.length - 1),
    101 - score * 0.84,
  ]);
  return (
    <>
      <svg viewBox="0 0 300 110" className="growth-chart">
        <title>
          {t('growth.trend') + ' · ' + points.map((p) => p.score).join(', ')}
        </title>
        {[17, 59, 101].map((y) => (
          <path
            key={y}
            d={`M0 ${y}h300`}
            stroke="var(--border)"
            strokeDasharray="2 4"
          />
        ))}
        <polyline
          fill="none"
          points={coords.map((p) => p.join(',')).join(' ')}
          strokeWidth="2"
          stroke="var(--success)"
          strokeLinejoin="round"
        />
        {coords.map(([x, y], i) => (
          <g key={points[i].game.id}>
            <circle
              cx={x}
              cy={y}
              r="3.7"
              fill={
                i === points.length - 1 ? 'var(--emphasis)' : 'var(--success)'
              }
              stroke="var(--card)"
              strokeWidth="1.4"
            />
            <text
              x={x}
              y={y - 7}
              textAnchor="middle"
              fontSize="11"
              fill="var(--foreground)"
            >
              {points[i].score}
            </text>
          </g>
        ))}
      </svg>
      <p>{t('growth.chartNote')}</p>
      {points
        .slice()
        .reverse()
        .map(({ game, score }) => (
          <a className="growth-match" key={game.id} href={reviewPath(game)}>
            <span>
              {archiveLabel(game, locale).opponent}
              <small>{formatDateTime(locale, game.date)}</small>
            </span>
            <b>{score}</b>
            <ChevronRight size={15} />
          </a>
        ))}
    </>
  );
}

function DrillLink({ item }: { item: Drill }) {
  const { t, locale } = useLocale();
  return (
    <a className="growth-match" href={reviewPath(item.game, item.ply)}>
      <span>
        {t('growth.move', { n: item.ply })} ·{' '}
        {ratingLabel(locale, item.rating, true)}
        <small>
          {formatDateTime(locale, item.game.date)} ·{' '}
          {archiveLabel(item.game, locale).opponent}
        </small>
      </span>
      <b>{t('review.tab.practice')}</b>
      <ChevronRight size={15} />
    </a>
  );
}

function DrillBook({ pending, done }: { pending: Drill[]; done: Drill[] }) {
  const { t } = useLocale();
  const [showDone, setShowDone] = useState(false);
  const [limit, setLimit] = useState(5);
  const list = showDone ? done : pending;
  return (
    <Row
      icon={<RotateCcw />}
      title={t('growth.book')}
      stat={t('growth.needed', { n: pending.length })}
    >
      <div className="growth-filters">
        {[false, true].map((completed) => (
          <button
            key={String(completed)}
            aria-pressed={showDone === completed}
            onClick={() => {
              setShowDone(completed);
              setLimit(5);
            }}
          >
            {t(completed ? 'growth.done' : 'growth.needed', {
              n: completed ? done.length : pending.length,
            })}
          </button>
        ))}
      </div>
      <p>{t('growth.drillNote')}</p>
      {list.slice(0, limit).map((item) => (
        <DrillLink key={item.key} item={item} />
      ))}
      {!list.length && (
        <p>{t(showDone ? 'growth.noDone' : 'growth.noMistakes')}</p>
      )}
      {list.length > limit && (
        <button className="growth-more" onClick={() => setLimit(limit + 5)}>
          {t('growth.more')}
        </button>
      )}
    </Row>
  );
}

function Gallery({ games }: { games: ArchivedGame[] }) {
  const { t } = useLocale();
  const stats = useMemo(
    () => new Map([...openings(games), ...matingPatterns(games)]),
    [games],
  );
  const [picked, setPicked] = useState<PatternId>('iron-bolt');
  const entry = CLASSICS.find((c) => c.id === picked)!;
  const [step, setStep] = useState(entry.moves.length);
  const board = entry.moves
    .slice(0, step)
    .reduce((b, [from, to]) => moveBoard(b, from, to), entry.board);
  const name = t(`pattern.${picked}`);
  return (
    <Row
      icon={<BookOpen />}
      title={t('growth.gallery')}
      stat={stats.size + ' / ' + CLASSICS.length}
    >
      <p>{t('growth.galleryNote')}</p>
      <div className="gallery-demo">
        <PositionDiagram
          board={board}
          last={entry.moves[step - 1]}
          title={name}
        />
        <div>
          <strong>{name}</strong>
          <p>{t(`pattern.${picked}.gloss`)}</p>
          <div className="gallery-steps">
            <button
              aria-label={t('review.nav.prev')}
              disabled={!step}
              onClick={() => setStep(step - 1)}
            >
              <ChevronLeft size={17} />
            </button>
            <output>
              {step}/{entry.moves.length}
            </output>
            <button
              aria-label={t('review.nav.next')}
              disabled={step === entry.moves.length}
              onClick={() => setStep(step + 1)}
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </div>
      {[MATE_PATTERNS, OPENING_PATTERNS].map((ids, i) => (
        <div className="gallery-list" key={ids[0]}>
          <h4>{t(i ? 'classics.openings' : 'growth.mates')}</h4>
          {ids.map((id) => (
            <button
              key={id}
              aria-pressed={picked === id}
              onClick={() => {
                setPicked(id);
                setStep(CLASSICS.find((c) => c.id === id)!.moves.length);
              }}
            >
              {stats.has(id) && <Check size={13} />}
              {t(`pattern.${id}`)}
              {stats.has(id) && <small>×{stats.get(id)}</small>}
            </button>
          ))}
        </div>
      ))}
    </Row>
  );
}

function Themes() {
  const { t } = useLocale();
  const [theme, setTheme] = useState(boardTheme);
  const [saved, setSaved] = useState(true);
  return (
    <Row
      icon={<Palette />}
      title={t('growth.style')}
      stat={t(`growth.${theme}`)}
    >
      <div className="theme-options">
        {THEMES.map((id) => (
          <button
            key={id}
            data-board-theme={id}
            aria-pressed={theme === id}
            onClick={() => {
              setSaved(applyBoardTheme(id, true));
              setTheme(id);
            }}
          >
            <span aria-hidden="true">
              <i />
              <i />
            </span>
            {t(`growth.${id}`)}
          </button>
        ))}
      </div>
      {!saved && <p>{t('growth.noSave')}</p>}
    </Row>
  );
}

export default function GrowthPanel({
  games,
  passed = 0,
  onPractice,
}: {
  games: ArchivedGame[];
  passed?: number;
  onPractice?: () => void;
}) {
  const { t } = useLocale();
  const [loaded, setLoaded] = useState<{
    games: ArchivedGame[];
    revision: number;
    results: Performance[] | null;
  } | null>(null);
  const [corrected, setCorrected] = useState(() =>
    readDrills(trainingStorage()),
  );
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    function refresh(event?: StorageEvent) {
      if (event?.key && !event.key.startsWith('chuhan-training-')) return;
      setCorrected(readDrills(trainingStorage()));
      setRevision((n) => n + 1);
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) refresh();
    }
    window.addEventListener('pageshow', restore);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('pageshow', restore);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  const current =
    loaded?.games === games && loaded.revision === revision ? loaded : null;
  const results = current?.results;
  const failed = results === null;
  useEffect(() => {
    let live = true;
    void recentPerformance(
      games,
      (game, mode) => analysisCache().load(game, mode),
      () => !live,
    )
      .then((items) => {
        if (live) setLoaded({ games, revision, results: items });
      })
      .catch(() => {
        if (live) setLoaded({ games, revision, results: null });
      });
    return () => {
      live = false;
    };
  }, [games, revision]);
  const played = useMemo(() => playedGames(games), [games]);
  const choices = useMemo(() => openings(played), [played]);
  const drills = useMemo(
    () => priorities(results?.flatMap((p) => p.drills) ?? []),
    [results],
  );
  const pending = drills.filter((d) => !corrected.has(d.key));
  const done = drills.filter((d) => corrected.has(d.key));
  const latest = results?.[0];
  const unreviewed = played
    .slice(0, 20)
    .find((game) => !results?.some((r) => r.game.id === game.id));
  const first = pending[0];
  const game = first?.game;
  const preview = game && !onPractice ? replayArchive(game) : null;
  const board = first ? preview?.history[first.ply - 1]?.before : null;
  if (onPractice)
    return (
      <button className="profile-row drill-shortcut" onClick={onPractice}>
        <BookOpen size={18} />
        {t('growth.book')}
        <small>
          {results ? t('growth.needed', { n: pending.length }) : ''}
        </small>
        <ChevronRight size={17} />
      </button>
    );
  return (
    <section className="growth-panel" aria-labelledby="growth-heading">
      <h2 className="sr-only" id="growth-heading">
        {t('growth.title')}
      </h2>
      <div className="practice-lead">
        <div>
          <h3>
            <BookOpen size={20} />
            {t('growth.book')}
          </h3>
          {failed ? (
            <output>{t('recent.readError')}</output>
          ) : !results ? (
            <output>{t('recent.loading')}</output>
          ) : (
            <>
              <p>{t('growth.needed', { n: pending.length })}</p>
              {first ? (
                <a
                  className="primary-button"
                  href={reviewPath(first.game, first.ply)}
                >
                  {t('practice.start')}
                </a>
              ) : unreviewed ? (
                <a className="primary-button" href={reviewPath(unreviewed)}>
                  {t('growth.reviewLast')}
                </a>
              ) : (
                <p>{t('growth.noMistakes')}</p>
              )}
            </>
          )}
        </div>
        {board && <PositionDiagram board={board} title={t('growth.next')} />}
      </div>
      <Calendar />
      <div className="growth-index">
        <a className="growth-track" href="./ai/?endgames">
          <Flag size={18} />
          {t('lobby.endgames')}
          <span>{t('profile.endgames', { n: passed })}</span>
          <ChevronRight size={16} />
        </a>
        {results && (
          <>
            {(pending.length > 0 || done.length > 0) && (
              <DrillBook pending={pending} done={done} />
            )}
            <Row
              icon={<TrendingUp />}
              title={t('growth.trend')}
              stat={latest ? latest.score + ' / 100' : '—'}
            >
              <Trend results={results} />
            </Row>
          </>
        )}
        <Row
          icon={<ScrollText />}
          title={t('growth.openings')}
          stat={choices[0] ? t(`pattern.${choices[0][0]}`) : '—'}
        >
          <p>{t(choices.length ? 'growth.openNote' : 'growth.noOpenings')}</p>
          {choices.map(([id, n]) => (
            <div key={id} className="growth-opening">
              <span>{t(`pattern.${id}`)}</span>
              <meter value={n} max={played.length} />
              <b>×{n}</b>
            </div>
          ))}
        </Row>
        <Gallery games={played} />
        <Themes />
      </div>
      <p className="growth-foot">{t('growth.local')}</p>
    </section>
  );
}
