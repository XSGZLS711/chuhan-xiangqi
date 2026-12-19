/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: plain links between the site's screens stay in this document (web/router.ts) and still open in a new tab. */
import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  loadEndgames,
  loadedEndgames,
  readPractised,
  type Endgame,
} from '@/lib/endgames';
import { onEndgamesSynced } from '@/lib/endgame-sync';
import {
  MATE_BANDS,
  MATE_FIGURES,
  inBand,
  mateGroups,
  mateQuery,
  nextUnlit,
  parseBand,
  solvedPosition,
  type MateBand,
  type MatePuzzle,
} from '@/lib/mate-drills';
import { trainingStorage } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import PositionDiagram from './position-diagram';
import '../app/mate-practice.css';

function selection() {
  const params = new URLSearchParams(location.search);
  return { id: params.get('mate'), band: parseBand(params.get('band')) };
}

/** Each mate is one row: its figure, what it is, how much of it is lit. A row opens the
 * board at once on the next puzzle not yet lit; the drill then moves on by itself. */
export default function MatePractice() {
  const { t } = useLocale();
  // Back from a drill in the lobby, the rows are drawn at once to shrink into.
  const [library, setLibrary] = useState<readonly Endgame[] | undefined>(
    () => loadedEndgames() ?? undefined,
  );
  const [lit, setLit] = useState(() => readPractised(trainingStorage()));
  const [picked, setPicked] = useState(selection);
  useEffect(() => {
    let live = true;
    void loadEndgames().then(
      (list) => {
        if (live) setLibrary(list);
      },
      () => {
        if (live) setLibrary([]);
      },
    );
    // Back from a drill can show this page from the cache: the URL then holds
    // the mate last played, which 继续 picks up.
    function refresh() {
      setLit(readPractised(trainingStorage()));
      setPicked(selection());
    }
    const unsubscribe = onEndgamesSynced(refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      live = false;
      unsubscribe();
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);
  const groups = useMemo(() => mateGroups(library ?? []), [library]);
  const figures = useMemo(
    () =>
      new Map(
        groups.map(({ pattern }) => {
          const puzzle = library?.find((p) => p.id === MATE_FIGURES[pattern]);
          return [pattern, puzzle && solvedPosition(puzzle)];
        }),
      ),
    [groups, library],
  );
  if (!library) return <p>{t('recent.loading')}</p>;
  if (!groups.length)
    return (
      <p>
        {t('growth.unavailable')}{' '}
        <button className="text-button" onClick={() => location.reload()}>
          {t('review.retry')}
        </button>
      </p>
    );

  const { band } = picked;
  const rows = groups.map(({ pattern, puzzles }) => {
    const series = puzzles.filter((p) => inBand(p.mate, band));
    return {
      pattern,
      series,
      done: series.filter((p) => lit.has(p.id)).length,
      first: nextUnlit(series, lit),
    };
  });
  // 继续 picks up the mate last played, at the puzzle after the one left.
  const last = rows.find((row) => row.series.some((p) => p.id === picked.id));
  const resume = last ?? rows.find((row) => row.first) ?? rows[0];
  const left = resume.series.find((p) => p.id === picked.id);
  const next =
    left && !lit.has(left.id) ? left : nextUnlit(resume.series, lit, left);
  function open(puzzle: MatePuzzle, span: MateBand) {
    setPicked({ id: puzzle.id, band: span });
    history.replaceState(
      history.state,
      '',
      '?practice=mates&' + mateQuery(puzzle, span),
    );
  }
  function filter(span: MateBand) {
    setPicked((now) => ({ ...now, band: span }));
    history.replaceState(
      history.state,
      '',
      '?practice=mates' +
        (picked.id ? '&mate=' + encodeURIComponent(picked.id) : '') +
        (span ? '&band=' + span : ''),
    );
  }
  const href = (puzzle: MatePuzzle) => './ai/?' + mateQuery(puzzle, band);
  return (
    <section className="mate-practice">
      <fieldset
        className="mate-bands"
        aria-label={t('endgames.mateIn', { n: '…' })}
      >
        {MATE_BANDS.map((span) => (
          <button
            key={span}
            aria-pressed={band === span}
            onClick={() => filter(span)}
          >
            {t(`practice.band.${span}`)}
          </button>
        ))}
      </fieldset>
      <ul className="mate-themes">
        {rows.map(({ pattern, series, done, first }) => {
          const name = t(`pattern.${pattern}`);
          const figure = figures.get(pattern);
          const body = (
            <>
              {figure && (
                <PositionDiagram
                  board={figure.board}
                  last={figure.last}
                  title={name}
                  half
                />
              )}
              <span className="mate-theme-text">
                <strong>{name}</strong>
                <span className="mate-theme-gloss">
                  {t(`pattern.${pattern}.gloss`)}
                </span>
                <span className="mate-theme-progress">
                  <i aria-hidden="true">
                    <b
                      style={{
                        width:
                          (series.length ? (done * 100) / series.length : 0) +
                          '%',
                      }}
                    />
                  </i>
                  <small>
                    {done} / {series.length}
                  </small>
                </span>
              </span>
            </>
          );
          return (
            <li key={pattern}>
              {first ? (
                <a
                  data-pattern={pattern}
                  href={href(first)}
                  onClick={() => open(first, band)}
                >
                  {body}
                </a>
              ) : (
                <span data-pattern={pattern} aria-disabled="true">
                  {body}
                </span>
              )}
            </li>
          );
        })}
        {next && (
          <li className="mate-resume">
            <a
              className="mate-start primary-button"
              href={href(next)}
              onClick={() => open(next, band)}
            >
              {t(left ? 'practice.resume' : 'practice.startAt', {
                name: t(`pattern.${resume.pattern}`),
                n: resume.series.indexOf(next) + 1,
              })}
              <ArrowRight size={17} />
            </a>
          </li>
        )}
      </ul>
    </section>
  );
}
