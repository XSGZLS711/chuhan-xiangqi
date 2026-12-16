import { useEffect, useState } from 'react';
import { engineMove } from '@/lib/ai-game';
import { findEndgame, loadEndgames, type Endgame } from '@/lib/endgames';
import { sidePieceName } from '@/lib/i18n';
import { matePattern } from '@/lib/patterns';
import { parseFen } from '@/lib/position';
import { useLocale } from '@/lib/use-locale';
import { hasLegalMove, inCheck, legalMove, moveBoard } from '@/lib/xiangqi';
import PositionDiagram from './position-diagram';

// The nine positions from the lesson, in teaching order. Reuse the library's
// lines for hints, but accept any legal mate. No stars or chapter unlocks.
export const MATE_SETS = [
  { pattern: 'horse-cannon', ids: ['b-c5223e', 'b-15264f', 'b-41594e'] },
  { pattern: 'double-cannon', ids: ['b-348cf9', 'b-d5aa1e', 'b-79dd36'] },
  { pattern: 'double-chariot', ids: ['b-f4499a', 'b-853329', 'b-488e36'] },
] as const;

function Lesson({ puzzles }: { puzzles: Endgame[] }) {
  const { t, locale } = useLocale();
  const [round, setRound] = useState(0);
  const [scores, setScores] = useState<boolean[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [hint, setHint] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [last, setLast] = useState<[number, number]>();
  const [revealed, setRevealed] = useState(false);
  const puzzle = puzzles[round];
  const answer = engineMove(puzzle.solution[0])!;
  const start = parseFen(puzzle.fen).board;
  const board = last ? moveBoard(start, ...last) : start;
  function squareLabel(n: number) {
    const piece = board[n];
    return t('board.square', {
      row: Math.floor(n / 9) + 1,
      col: (n % 9) + 1,
      what: piece ? sidePieceName(locale, piece) : t('board.empty'),
      move: '',
    });
  }
  const suggested = !last && hint && selected === null ? answer.from : null;
  const total = puzzles.length;
  const complete = !!last && round === total - 1;
  const pattern = last && matePattern(board, 'black');
  function finish(from: number, to: number, demo = false) {
    setSelected(null);
    setLast([from, to]);
    setRevealed(demo);
    setScores([...scores, !hint && !demo]);
  }
  function choose(square: number) {
    setWrong(false);
    if (board[square]?.side === 'red') {
      setSelected(selected === square ? null : square);
      return;
    }
    if (selected === null) return;
    if (legalMove(board, selected, square, 'red')) {
      const next = moveBoard(board, selected, square);
      if (inCheck(next, 'black') && !hasLegalMove(next, 'black')) {
        finish(selected, square);
        return;
      }
    }
    setSelected(null);
    setWrong(true);
  }
  function next() {
    setRound(complete ? 0 : round + 1);
    if (complete) setScores([]);
    setLast(undefined);
    setHint(false);
    setWrong(false);
    setRevealed(false);
  }
  const feedback = last
    ? [
        t(revealed ? 'practice.answer' : 'endgames.won'),
        pattern && t(`pattern.${pattern.id}.gloss`),
      ]
        .filter(Boolean)
        .join(' · ')
    : t(
        selected !== null
          ? 'practice.destination'
          : wrong
            ? 'practice.againMate'
            : hint
              ? 'endgames.hint.tip'
              : 'practice.tryMate',
      );
  return (
    <>
      <div className="mate-progress">
        {complete
          ? t('practice.finished', { n: scores.filter(Boolean).length, total })
          : t('practice.round', { n: round + 1, total }) +
            ' · ' +
            t('endgames.goal.short', { mate: 1 })}
        <span aria-hidden="true">
          {puzzles.map((p, i) => (
            <i
              key={p.id}
              data-step={
                i < scores.length
                  ? scores[i]
                    ? 'solved'
                    : 'help'
                  : i === round
                    ? 'current'
                    : undefined
              }
            />
          ))}
        </span>
      </div>
      <div className="mate-space">
        <div className="mate-board">
          <PositionDiagram title={t('board.label')} board={board} last={last} />
          <fieldset className="mate-squares" aria-label={t('board.label')}>
            {board.map((piece, n) => (
              <button
                key={n}
                disabled={
                  !!last || (selected === null && piece?.side !== 'red')
                }
                aria-pressed={selected === n}
                aria-label={squareLabel(n)}
                data-hint={suggested === n || undefined}
                onClick={() => choose(n)}
              />
            ))}
          </fieldset>
        </div>
      </div>
      <output
        className="mate-feedback"
        data-result={last ? 'ok' : wrong ? 'again' : undefined}
      >
        {feedback}
        {suggested !== null && (
          <span className="sr-only"> · {squareLabel(suggested)}</span>
        )}
      </output>
      <div className="mate-actions">
        {last ? (
          <button className="primary-button" onClick={next}>
            {t(complete ? 'practice.anotherSet' : 'practice.nextPuzzle')}
          </button>
        ) : (
          <>
            <button
              onClick={() => {
                setSelected(null);
                setHint(true);
                setWrong(false);
              }}
            >
              {t('practice.hint')}
            </button>
            <button onClick={() => finish(answer.from, answer.to, true)}>
              {t('practice.answer')}
            </button>
          </>
        )}
      </div>
    </>
  );
}

export default function MatePractice() {
  const { t } = useLocale();
  const [group, setGroup] = useState<(typeof MATE_SETS)[number]>(MATE_SETS[0]);
  const [library, setLibrary] = useState<readonly Endgame[]>();
  useEffect(() => {
    let live = true;
    void loadEndgames()
      .then((list) => {
        if (live) setLibrary(list);
      })
      .catch(() => {
        if (live) setLibrary([]);
      });
    return () => {
      live = false;
    };
  }, []);
  if (!library) return <p>{t('recent.loading')}</p>;
  const puzzles = group.ids
    .map((id) => findEndgame(library, id))
    .filter(
      (p): p is Endgame => !!p && p.mate === 1 && !!engineMove(p.solution[0]),
    );
  if (puzzles.length !== group.ids.length)
    return (
      <p>
        {t('growth.unavailable')}{' '}
        <button className="text-button" onClick={() => location.reload()}>
          {t('review.retry')}
        </button>
      </p>
    );
  return (
    <section className="mate-practice">
      <div className="mate-themes">
        {MATE_SETS.map((item) => (
          <button
            key={item.pattern}
            aria-pressed={item === group}
            onClick={() => setGroup(item)}
          >
            {t(`pattern.${item.pattern}`)}
          </button>
        ))}
      </div>
      <Lesson key={group.pattern} puzzles={puzzles} />
    </section>
  );
}
