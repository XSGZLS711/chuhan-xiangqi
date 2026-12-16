/* oxlint-disable next/no-html-link-for-pages -- The playing board runs in the isolated AI document. */
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  levelPlace,
  loadEndgames,
  readPractised,
  type Endgame,
} from '@/lib/endgames';
import { onEndgamesSynced } from '@/lib/endgame-sync';
import { mateGroups, mateQuery, type MatePuzzle } from '@/lib/mate-drills';
import { parseFen } from '@/lib/position';
import { trainingStorage } from '@/lib/training';
import { useLocale } from '@/lib/use-locale';
import PositionDiagram from './position-diagram';
import { usePuzzleTitle } from './puzzle-title';
import '../app/mate-practice.css';

function selection() {
  const params = new URLSearchParams(location.search);
  return { id: params.get('mate'), length: Number(params.get('length')) };
}

export default function MatePractice() {
  const { t, locale } = useLocale();
  const title = usePuzzleTitle();
  const [library, setLibrary] = useState<readonly Endgame[]>();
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
    function refresh() {
      setLit(readPractised(trainingStorage()));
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

  const unplayed = (p: Endgame) => !lit.has(p.id);
  const group =
    groups.find((g) => g.puzzles.some((p) => p.id === picked.id)) ?? groups[0];
  const lengths = [...new Set(group.puzzles.map((p) => p.mate))].sort(
    (a, b) => a - b,
  );
  const length = lengths.includes(picked.length) ? picked.length : 0;
  const series = length
    ? group.puzzles.filter((p) => p.mate === length)
    : group.puzzles;
  const puzzle =
    series.find((p) => p.id === picked.id) ??
    series.find(unplayed) ??
    series[0];
  const index = series.indexOf(puzzle);
  const place = levelPlace(library, puzzle)!;
  const level = t('endgames.levelShort', place);
  const name = t(`pattern.${group.pattern}`);
  const query = mateQuery(puzzle, length);
  function choose(item: MatePuzzle, span = length) {
    setPicked({ id: item.id, length: span });
    history.replaceState(
      history.state,
      '',
      '?practice=mates&' + mateQuery(item, span),
    );
  }
  const round = (n: number) =>
    t('practice.round', { n: n + 1, total: series.length });
  return (
    <section className="mate-practice">
      <fieldset className="mate-themes" aria-label={t('growth.mates')}>
        {groups.map(({ pattern, puzzles }) => {
          const count = puzzles.filter((p) => lit.has(p.id)).length;
          return (
            <button
              key={pattern}
              data-pattern={pattern}
              aria-pressed={group.pattern === pattern}
              onClick={() => choose(puzzles.find(unplayed) ?? puzzles[0], 0)}
            >
              <span>{t(`pattern.${pattern}`)}</span>
              <small>
                {count} / {puzzles.length}
              </small>
              <i
                aria-hidden="true"
                style={{ width: (count * 100) / puzzles.length + '%' }}
              />
            </button>
          );
        })}
        <label className="mate-length">
          <span aria-hidden="true">
            {t('endgames.mateIn', {
              n: length || lengths[0] + '–' + lengths[lengths.length - 1],
            })}
          </span>
          <ChevronDown size={15} />
          <select
            aria-label={t('endgames.mateIn', { n: '…' })}
            value={length}
            onChange={(event) => {
              const size = Number(event.target.value);
              const choices = group.puzzles.filter(
                (p) => !size || p.mate === size,
              );
              choose(choices.find(unplayed) ?? choices[0], size);
            }}
          >
            <option value={0}>
              {t('endgames.mateIn', {
                n: lengths[0] + '–' + lengths[lengths.length - 1],
              })}
            </option>
            {lengths.map((n) => (
              <option value={n} key={n}>
                {t('endgames.mateIn', { n })} ·{' '}
                {group.puzzles.filter((p) => p.mate === n).length}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <div className="mate-card">
        <div className="mate-position">
          <PositionDiagram
            board={parseFen(puzzle.fen).board}
            title={title(puzzle)}
          />
        </div>
        <div className="mate-heading">
          <small>
            {t(`endgames.set.${puzzle.set}`)} · {level}
          </small>
          <h2>{name}</h2>
          <p>{t('endgames.goal.short', { mate: puzzle.mate })}</p>
        </div>
        <div className="mate-switch">
          <button
            aria-label={t('review.nav.prev')}
            disabled={!index}
            onClick={() => choose(series[index - 1])}
          >
            <ChevronLeft size={18} />
          </button>
          <label>
            {lit.has(puzzle.id) && <Check size={15} />}
            <span aria-hidden="true">
              {index + 1} / {series.length}
            </span>
            <ChevronDown size={15} />
            <select
              aria-label={t('practice.choose')}
              value={puzzle.id}
              onChange={(event) => choose(series[event.target.selectedIndex])}
            >
              {series.map((p, i) => (
                <option key={p.id} value={p.id}>
                  {[
                    lit.has(p.id) ? '✓' : '',
                    round(i),
                    locale === 'zh' ? title(p) : '',
                    t('endgames.mateIn', { n: p.mate }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </option>
              ))}
            </select>
          </label>
          <button
            aria-label={t('review.nav.next')}
            disabled={index === series.length - 1}
            onClick={() => choose(series[index + 1])}
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <a
          className="mate-start primary-button"
          href={'./ai/?' + query}
          onClick={() => choose(puzzle)}
        >
          {t('practice.start')} <ArrowRight size={17} />
        </a>
      </div>
    </section>
  );
}
