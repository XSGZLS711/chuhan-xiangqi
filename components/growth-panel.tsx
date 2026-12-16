/* oxlint-disable next/no-html-link-for-pages -- Reviews and the position editor run in the isolated AI document. */
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { analysisCache } from '@/lib/analysis-cache';
import { replayArchive, archiveLabel, type ArchivedGame } from '@/lib/archive';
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
import { formatDateTime } from '@/lib/i18n';
import {
  MATE_PATTERNS,
  OPENING_PATTERNS,
  type PatternId,
} from '@/lib/patterns';
import { trainingStorage, readDrills } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import { zhMessages } from '@/lib/locales/zh';
import { moveBoard } from '@/lib/xiangqi';
import PositionDiagram from './position-diagram';
import {
  MatesArt,
  MistakesArt,
  CollectionArt,
  EditorArt,
} from './practice-art';
import MatePractice, { MATE_SETS } from './mate-practice';
import type { ClubDetail } from './profile-page';
import '../app/growth.css';

const reviewPath = (game: ArchivedGame, ply?: number, back = 'practice') =>
  `./ai/?game=${encodeURIComponent(game.id)}&back=${back}${ply ? '&drill=' + ply : ''}`;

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
          <a
            className="growth-match"
            key={game.id}
            href={reviewPath(game, undefined, 'me')}
          >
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
    <>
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
    </>
  );
}

function Gallery({ stats }: { stats: Map<PatternId, number> }) {
  const { t } = useLocale();
  const [picked, setPicked] = useState<PatternId>('iron-bolt');
  const entry = CLASSICS.find((c) => c.id === picked)!;
  const [step, setStep] = useState(entry.moves.length);
  const board = entry.moves
    .slice(0, step)
    .reduce((b, [from, to]) => moveBoard(b, from, to), entry.board);
  const name = t(`pattern.${picked}`);
  return (
    <>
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
    </>
  );
}

function openingStone(pattern: PatternId) {
  if (pattern === 'pawn-opening') return zhMessages['piece.red.p'];
  if (pattern === 'elephant-opening') return zhMessages['piece.red.e'];
  if (pattern === 'horse-opening' || pattern === 'screen-horses')
    return zhMessages['piece.red.h'];
  return zhMessages['piece.red.c'];
}

function Sparkline({ results }: { results: Performance[] }) {
  const points = results
    .slice(0, 10)
    .reverse()
    .map(({ score }, i, all) => [
      all.length === 1 ? 27 : 2 + (50 * i) / (all.length - 1),
      23 - score * 0.2,
    ]);
  const line = points.map(([x, y]) => `${x} ${y}`).join('L');
  return (
    <svg className="profile-sparkline" viewBox="0 0 55 26" aria-hidden="true">
      <defs>
        <linearGradient id="score-fill" x2="0" y2="1">
          <stop stopColor="#aec88a" stopOpacity=".28" />
          <stop offset="1" stopColor="#aec88a" stopOpacity="0" />
        </linearGradient>
      </defs>
      {points.length > 1 && (
        <>
          <path d={`M${line}V26H2Z`} fill="url(#score-fill)" />
          <path
            d={`M${line}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.55"
          />
        </>
      )}
      {points.map(([x, y], i) => (
        <circle
          key={x}
          cx={x}
          cy={y}
          r={i === points.length - 1 ? 2.8 : 1.6}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}

type GrowthProps = {
  games: ArchivedGame[];
  practice: boolean;
  detail: Exclude<ClubDetail, 'settings'> | null;
  onDetail: (next: ClubDetail) => void;
};
export default function GrowthPanel({
  games,
  practice,
  detail,
  onDetail,
}: GrowthProps) {
  const { t, locale } = useLocale();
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

  const stats = useMemo(
    () => new Map(practice ? [...choices, ...matingPatterns(played)] : []),
    [practice, choices, played],
  );
  const status = failed
    ? t('recent.readError')
    : !results
      ? t('recent.loading')
      : null;
  const opening = choices[0]?.[0];
  if (detail === 'mates') return <MatePractice />;
  if (detail)
    return (
      <section className="growth-body">
        {detail === 'gallery' && <Gallery stats={stats} />}
        {detail === 'openings' && (
          <>
            <p>{t(choices.length ? 'growth.openNote' : 'growth.noOpenings')}</p>
            {choices.map(([id, n]) => (
              <div key={id} className="growth-opening">
                <span>{t(`pattern.${id}`)}</span>
                <meter value={n} max={played.length} />
                <b>×{n}</b>
              </div>
            ))}
          </>
        )}
        {detail === 'trend' &&
          (results ? <Trend results={results} /> : <output>{status}</output>)}
        {detail === 'book' &&
          (results ? (
            <>
              <DrillBook pending={pending} done={done} />
              {unreviewed && (
                <a className="growth-match" href={reviewPath(unreviewed)}>
                  {t('growth.reviewLast')}
                  <ChevronRight size={16} />
                </a>
              )}
            </>
          ) : (
            <output>{status}</output>
          ))}
        <p className="growth-foot">{t('growth.local')}</p>
      </section>
    );
  if (!practice)
    return (
      <div className="profile-insights">
        <button onClick={() => onDetail('trend')}>
          <span>
            {t('growth.trend')}
            <ChevronRight size={15} />
          </span>
          <strong>
            {latest && results ? (
              <>
                {latest.score} <small>/ 100</small>
                <Sparkline results={results} />
              </>
            ) : (
              '—'
            )}
          </strong>
        </button>
        <button onClick={() => onDetail('openings')}>
          <span>
            {t('growth.openings')}
            <ChevronRight size={15} />
          </span>
          <strong>
            {opening ? t(`pattern.${opening}`) : '—'}
            {opening && locale === 'zh' && (
              <i aria-hidden="true">{openingStone(opening)}</i>
            )}
          </strong>
        </button>
      </div>
    );
  const first = pending[0];
  const board =
    first && replayArchive(first.game)?.history[first.ply - 1]?.before;
  return (
    <section className="practice-lessons" aria-label={t('growth.title')}>
      <button className="practice-mates" onClick={() => onDetail('mates')}>
        <MatesArt />
        <span className="lesson-copy">
          <strong>{t('practice.mates')}</strong>
          <small>
            {MATE_SETS.map(({ pattern }) => t(`pattern.${pattern}`)).join(
              ' · ',
            )}
          </small>
          <span className="lesson-start">
            {t('lobby.endgames.begin')}
            <ArrowRight size={17} />
          </span>
        </span>
      </button>
      <button className="practice-book" onClick={() => onDetail('book')}>
        <MistakesArt />
        <span className="lesson-copy">
          <strong>{t('growth.book')}</strong>
          <small>
            {status ??
              [
                t('growth.needed', { n: pending.length }),
                done.length ? t('growth.done', { n: done.length }) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
          </small>
          {first && (
            <span className="lesson-preview">
              {archiveLabel(first.game, locale).opponent} ·{' '}
              {t('growth.move', { n: first.ply })}
            </span>
          )}
        </span>
        {board && <PositionDiagram board={board} title={t('growth.next')} />}
        <ChevronRight size={16} />
      </button>
      <button className="practice-gallery" onClick={() => onDetail('gallery')}>
        <CollectionArt />
        <span className="lesson-copy">
          <strong>{t('growth.gallery')}</strong>
          <small>
            {stats.size} / {CLASSICS.length}
          </small>
        </span>
        <ChevronRight size={16} />
      </button>
      <a className="practice-editor" href="./ai/?edit">
        <EditorArt />
        <span className="lesson-copy">
          <strong>{t('lobby.setup')}</strong>
          <small>{t('practice.setup')}</small>
        </span>
        <ChevronRight size={16} />
      </a>
    </section>
  );
}
