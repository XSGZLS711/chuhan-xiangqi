/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: plain links between the site's screens stay in this document (web/router.ts) and still open in a new tab. */
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import { analysisCache } from '@/lib/analysis-cache';
import { archiveLabel, type ArchivedGame } from '@/lib/archive';
import { CLASSICS } from '@/lib/classics';
import MistakeBook from './mistake-book';
import {
  openings,
  matingPatterns,
  playedGames,
  recentPerformance,
  priorities,
  type Performance,
} from '@/lib/growth';
import { formatDateTime } from '@/lib/i18n';
import type { PatternId } from '@/lib/patterns';
import { trainingStorage, readDrills } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import { zhMessages } from '@/lib/locales/zh';
import Gallery from './classic-gallery';
import PositionDiagram from './position-diagram';
import {
  MatesArt,
  MistakesArt,
  CollectionArt,
  EditorArt,
} from './practice-art';
import MatePractice from './mate-practice';
import Workshop from './workshop';
import type { ClubDetail } from './profile-page';
import '../app/growth.css';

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
            href={`./ai/?game=${encodeURIComponent(game.id)}&back=me`}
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
  archiveLoading?: boolean;
  archiveError?: boolean;
  syncError?: boolean;
  games: ArchivedGame[];
  practice: boolean;
  detail: Exclude<ClubDetail, 'settings'> | null;
  onDetail: (next: ClubDetail) => void;
};
export default function GrowthPanel({
  archiveLoading = false,
  archiveError = false,
  syncError = false,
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
  const status =
    failed || archiveError
      ? t('recent.readError')
      : archiveLoading || !results
        ? t('recent.loading')
        : null;
  const opening = choices[0]?.[0];
  if (detail === 'mates') return <MatePractice />;
  if (detail === 'workshop') return <Workshop />;
  if (detail === 'book') {
    if (failed || archiveError || archiveLoading || !results)
      return (
        <div className="growth-body">
          <output>{status}</output>{' '}
          {(failed || archiveError) && (
            <button className="text-button" onClick={() => location.reload()}>
              {t('review.retry')}
            </button>
          )}
        </div>
      );
    return (
      <MistakeBook
        pending={pending}
        done={done}
        reviewed={results.length}
        unreviewed={unreviewed}
        syncError={syncError}
        onOpenings={() => onDetail('gallery')}
      />
    );
  }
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
        {detail !== 'gallery' && (
          <p className="growth-foot">{t('growth.local')}</p>
        )}
      </section>
    );
  if (!practice)
    return (
      <div className="profile-insights">
        <button onClick={() => onDetail('trend')} data-detail="trend">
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
        <button onClick={() => onDetail('openings')} data-detail="openings">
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
    first?.game.viewerSide === 'black'
      ? first.before.slice().reverse()
      : first?.before;
  return (
    <section className="practice-lessons" aria-label={t('growth.title')}>
      <button
        className="practice-mates"
        onClick={() => onDetail('mates')}
        data-detail="mates"
      >
        <MatesArt />
        <span className="lesson-copy">
          <strong>{t('practice.mates')}</strong>
          <small>
            {(['horse-cannon', 'double-cannon', 'double-chariot'] as const)
              .map((pattern) => t(`pattern.${pattern}`))
              .join(' · ')}
          </small>
          <span className="lesson-start">
            {t('lobby.endgames.begin')}
            <ArrowRight size={17} />
          </span>
        </span>
      </button>
      <button
        className="practice-book"
        onClick={() => onDetail('book')}
        data-detail="book"
      >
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
      <button
        className="practice-gallery"
        onClick={() => onDetail('gallery')}
        data-detail="gallery"
      >
        <CollectionArt />
        <span className="lesson-copy">
          <strong>{t('growth.gallery')}</strong>
          <small>
            {t('openingPractice.title')} · {stats.size} / {CLASSICS.length}
          </small>
        </span>
        <ChevronRight size={16} />
      </button>
      <button
        className="practice-workshop"
        onClick={() => onDetail('workshop')}
        data-detail="workshop"
      >
        <EditorArt />
        <span className="lesson-copy">
          <strong>{t('workshop.title')}</strong>
          <small>{t('workshop.hint')}</small>
        </span>
        <ChevronRight size={16} />
      </button>
    </section>
  );
}
