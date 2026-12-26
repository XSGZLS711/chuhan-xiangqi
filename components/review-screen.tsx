'use client';
import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeft,
  ChartSpline,
  ScanSearch,
  ChartNoAxesColumn,
  BookOpenCheck,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Eye,
  GitBranch,
  Lightbulb,
  Microscope,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
} from 'lucide-react';
import ChessBoard, {
  type BoardArrow,
  type BoardMark,
} from '@/components/chess-board';
import { SideStone } from './club-marks';
import { EvalChart } from '@/components/eval-chart';
import { fromStandard, type ReviewedGame } from '@/lib/archive';
import { drillKey, nextDrill, priorities } from '@/lib/growth';
import { readDrills, rememberDrill, trainingStorage } from '@/lib/training';
import { useBookQueue } from '@/lib/use-book-queue';
import { bookRating, ratingLabel } from '@/lib/game-analysis';
import { errorText } from '@/lib/errors';
import { playerName, sideName } from '@/lib/i18n';
import type { useGameAnalysis } from '@/lib/use-game-analysis';
import { useLocale } from '@/lib/use-locale';
import {
  gamePhases,
  betterMoveArrow,
  drillAnswer,
  moveComparison,
  moveNumber,
  phaseLabel,
  playedScore,
  reviewReport,
  reviewSeries,
  scoreAt,
  scoreText,
  type LineStep,
  type Phase,
} from '@/lib/review';
import { explainMove, type Commentary } from '@/lib/explain';
import { historyMoveText, moveText } from '@/lib/notation';
import { navigate } from '@/web/router';
import {
  legalMove,
  legalTargets,
  opposite,
  moveBoard,
  type Board,
  type Move,
  type Result,
  type Side,
} from '@/lib/xiangqi';

type Tab = 'chart' | 'analysis' | 'report' | 'practice';
/** Exploring a position temporarily replaces the review. Coming back is
 * still the same attempt, including any answers already seen. */
export type ReviewResume = {
  gameId: string;
  tab: 'chart' | 'analysis';
};
const ICONS = {
  chart: ChartSpline,
  analysis: ScanSearch,
  report: ChartNoAxesColumn,
  practice: BookOpenCheck,
};
const TABS: Tab[] = ['chart', 'analysis', 'report', 'practice'];
type Line = { kind: 'best' | 'actual'; step: number; playing: boolean };
type Practice = {
  ply: number;
  selected: number | null;
  state: 'trying' | 'wrong' | 'solved' | 'revealed';
  hint: boolean;
  /** The move that solved it, when it was another as good as the engine's first choice. */
  other?: LineStep;
};
const PHASES: Phase[] = ['opening', 'middle', 'end'];

/** Whole-game review: advantage graph, move-by-move comparison, report and drills. */
export default function ReviewScreen({
  game,
  stated = null,
  history,
  finalBoard,
  flipped,
  ply,
  onPly,
  analysis,
  onExplore,
  onExit,
  exitTo,
  initialDrill = 0,
  drillSession,
  signedIn = false,
  resume,
  assisted: sharedAssisted,
}: {
  game: ReviewedGame;
  /** The result an imported record states, for a game that did not end on the board. */
  stated?: Result['winner'] | null;
  history: readonly Move[];
  finalBoard: Board;
  flipped: boolean;
  /** The position after this many moves. */
  ply: number;
  onPly: (ply: number) => void;
  analysis: ReturnType<typeof useGameAnalysis>;
  onExplore: (from: ReviewResume) => void;
  onExit: () => void;
  /** Where leaving the review goes, for the back button's label. */
  exitTo: 'club' | 'game' | 'profile' | 'practice' | 'book';
  initialDrill?: number;
  drillSession?: string | null;
  signedIn?: boolean;
  resume?: ReviewResume | null;
  assisted?: RefObject<Set<number>>;
}) {
  const { locale, t, notation } = useLocale();
  const [initial] = useState<Practice | null>(() => {
    if (
      resume ||
      !fromStandard(game) ||
      !game.viewerSide ||
      initialDrill !== ply + 1 ||
      initialDrill > history.length
    )
      return null;
    const move = moveComparison(
      history,
      analysis.analysis,
      initialDrill,
      notation,
    );
    if (
      !move?.result?.rating ||
      !move.best.length ||
      move.result.before.pv[0] === move.result.move ||
      move.played.side !== game.viewerSide
    )
      return null;
    return { ply: initialDrill, selected: null, state: 'trying', hint: false };
  });
  const [recorded, setRecorded] = useState<
    'growth.corrected' | 'growth.noSave' | 'growth.assisted' | null
  >(null);
  const localAssisted = useRef(new Set<number>());
  const assisted = sharedAssisted ?? localAssisted;
  const [tab, setTab] = useState<Tab>(
    resume?.tab ?? (initial ? 'practice' : 'chart'),
  );
  const [line, setLine] = useState<Line | null>(null);
  const [practice, setPractice] = useState<Practice | null>(initial);
  const [fromBook, setFromBook] = useState(exitTo === 'book' && !!initial);
  const queue = useBookQueue(fromBook, signedIn);
  const [corrected, setCorrected] = useState(() =>
    fromBook ? readDrills(trainingStorage()) : new Set<string>(),
  );
  useEffect(() => {
    if (!fromBook) return;
    const refresh = () => setCorrected(readDrills(trainingStorage()));
    window.addEventListener('storage', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [fromBook]);
  const [practiceSide, setPracticeSide] = useState<Side>(
    game.viewerSide ?? 'red',
  );
  const [autoplay, setAutoplay] = useState(false);
  const [variation, setVariation] = useState<Line['kind']>('actual');
  const [question, setQuestion] = useState<number | null>(initial?.ply ?? null);
  const total = history.length;
  // Analysis progress refreshes the parent's callback, not the replay clock.
  const advance = useEffectEvent(() => {
    if (ply + 1 >= total) setAutoplay(false);
    onPly(ply + 1);
  });
  useEffect(() => {
    if (!autoplay || ply >= total) return;
    const timer = setTimeout(() => advance(), 950);
    return () => clearTimeout(timer);
  }, [autoplay, ply, total]);
  const data = analysis.analysis;
  const series = useMemo(() => reviewSeries(data, total), [data, total]);
  const phases = useMemo(
    () => gamePhases(history, finalBoard),
    [history, finalBoard],
  );
  const report = useMemo(
    () => reviewReport(history, data, phases, notation, game.preset),
    [history, data, phases, notation, game.preset],
  );
  const compared = useMemo(
    () => moveComparison(history, data, ply, notation),
    [history, data, ply, notation],
  );
  // Commentary only for rated moves: a good move needs no excuse.
  const commentary = useMemo(
    () =>
      compared?.result?.rating
        ? explainMove(compared.played, compared.result, locale, notation)
        : null,
    [compared, locale, notation],
  );
  const drill = useMemo(
    () =>
      practice ? moveComparison(history, data, practice.ply, notation) : null,
    [history, data, practice, notation],
  );
  const drillCommentary = useMemo(
    () =>
      drill?.result?.rating
        ? explainMove(drill.played, drill.result, locale, notation)
        : null,
    [drill, locale, notation],
  );
  const done = data?.moves.filter((m) => m.status === 'complete').length ?? 0;

  // The review opens straight into analysis, like a coach who has already watched.
  useEffect(() => {
    if (analysis.enabled && analysis.status === 'idle') analysis.start();
  }, [analysis]);
  // Lines step through the drill's position while practising, else the game's.
  const lines = practice ? drill : compared;
  const steps: LineStep[] =
    line && lines ? (line.kind === 'best' ? lines.best : lines.actual) : [];
  const playing = !!line?.playing && line.step < steps.length;
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(
      () => setLine((l) => l && { ...l, step: l.step + 1 }),
      line?.step ? 900 : 350,
    );
    return () => clearTimeout(timer);
  }, [playing, line?.step]);

  function go(next: number) {
    setAutoplay(false);
    setLine(null);
    setPractice(null);
    onPly(Math.max(0, Math.min(total, next)));
  }
  function seek(next: number) {
    if (line)
      setLine({
        ...line,
        step: Math.max(0, Math.min(steps.length, next)),
        playing: false,
      });
    else go(next);
  }
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (
        event.target instanceof HTMLElement &&
        event.target.closest('input, [role="slider"]')
      )
        return;
      if (tab !== 'chart' && tab !== 'analysis') return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      seek((line?.step ?? ply) + (event.key === 'ArrowLeft' ? -1 : 1));
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // What the board shows: a drill, a variation, or the game itself.
  let board = ply < total ? history[ply].before : finalBoard,
    last: { from: number; to: number } | null = ply ? history[ply - 1] : null,
    boardFlipped = flipped,
    score = scoreAt(data, ply);
  const arrows: BoardArrow[] = [],
    marks: BoardMark[] = [];
  if (practice && drill) {
    const best = drill.best[0],
      move = drill.played;
    boardFlipped = move.side === 'black';
    score = scoreAt(data, practice.ply - 1);
    if (line) {
      const shown = line.step
          ? steps[Math.min(line.step, steps.length) - 1]
          : null,
        next = steps[line.step];
      board = shown?.board ?? move.before;
      last = shown ?? (practice.ply > 1 ? history[practice.ply - 2] : null);
      if (next)
        arrows.push({
          from: next.from,
          to: next.to,
          tone: line.kind === 'best' ? 'best' : 'played',
        });
    } else if (
      (practice.state === 'solved' || practice.state === 'revealed') &&
      best
    ) {
      const shown = practice.other ?? best;
      board = shown.board;
      last = shown;
      arrows.push({ from: shown.from, to: shown.to, tone: 'best' });
      marks.push({ at: shown.to, text: '★', tone: 'best' });
    } else {
      board = move.before;
      last = practice.ply > 1 ? history[practice.ply - 2] : null;
      arrows.push({ from: move.from, to: move.to, tone: 'played' });
      if (practice.hint && best)
        marks.push({ at: best.from, text: '', tone: 'hint' });
    }
  } else if (line && compared) {
    const shown = line.step
        ? steps[Math.min(line.step, steps.length) - 1]
        : null,
      next = steps[line.step];
    board = shown?.board ?? compared.played.before;
    last = shown ?? (ply > 1 ? history[ply - 2] : null);
    if (next)
      arrows.push({
        from: next.from,
        to: next.to,
        tone: line.kind === 'best' ? 'best' : 'played',
      });
  } else if (compared?.result) {
    const best = compared.best[0],
      move = compared.played;
    if (compared.result.rating)
      marks.push({
        at: move.to,
        text: ratingLabel(locale, compared.result.rating),
        tone: `rating-${compared.result.rating}`,
      });
    if (best && (best.from !== move.from || best.to !== move.to))
      arrows.push({ ...betterMoveArrow(board, move, best), tone: 'best' });
    else if (best && !compared.result.rating)
      marks.push({ at: move.to, text: '★', tone: 'best' });
  }
  // The comparison card and the arrow on the chart also give the answer away.
  // Switching tabs, questions or retrying does not start a fresh review.
  const showedBest =
    !practice &&
    !!compared?.result?.rating &&
    !!compared.best.length &&
    (tab === 'analysis' || arrows.some((a) => a.tone === 'best'));
  useEffect(() => {
    if (showedBest) assisted.current.add(ply);
    if (practice?.hint || practice?.state === 'revealed')
      assisted.current.add(practice.ply);
  }, [showedBest, ply, practice, assisted]);

  const drillSide = drill?.played.side ?? null;
  const targets =
    practice?.selected != null && drill
      ? legalTargets(drill.played.before, practice.selected)
      : [];
  function square(n: number) {
    if (
      !practice ||
      !drill ||
      practice.state === 'solved' ||
      practice.state === 'revealed'
    )
      return;
    const { before, side } = drill.played;
    if (
      practice.selected !== null &&
      legalMove(before, practice.selected, n, side)
    ) {
      const found =
        drill.result && drill.best.length
          ? drillAnswer(before, drill.result, practice.selected, n)
          : null;
      const answer = drill.result?.before.pv[0];
      if (
        found &&
        answer &&
        drill.result &&
        fromStandard(game) &&
        game.viewerSide === side &&
        bookRating(drill.result) &&
        answer !== drill.result.move
      ) {
        if (practice.hint || assisted.current.has(practice.ply)) {
          setRecorded('growth.assisted');
        } else {
          const saved = rememberDrill(
            trainingStorage(),
            drillKey(game, practice.ply, answer),
            drillSession,
          );
          if (saved && fromBook) setCorrected(readDrills(trainingStorage()));
          setRecorded(saved ? 'growth.corrected' : 'growth.noSave');
        }
      }
      setPractice({
        ...practice,
        selected: null,
        state: found ? 'solved' : 'wrong',
        ...(found === 'good'
          ? {
              other: {
                from: practice.selected,
                to: n,
                text: moveText(before, practice.selected, n, notation),
                board: moveBoard(before, practice.selected, n),
              },
            }
          : {}),
      });
      return;
    }
    setPractice({
      ...practice,
      selected: before[n]?.side === side && n !== practice.selected ? n : null,
    });
  }
  function startDrill(at: number) {
    const move = history[at - 1];
    if (!move) return;
    setPracticeSide(move.side);
    setTab('practice');
    setAutoplay(false);
    setQuestion(at);
    setRecorded(null);
    setLine(null);
    onPly(at - 1);
    setPractice({ ply: at, selected: null, state: 'trying', hint: false });
  }
  function nextInBook() {
    const answer = drill?.result?.before.pv[0];
    const next =
      queue && practice && answer
        ? nextDrill(queue, drillKey(game, practice.ply, answer), corrected)
        : null;
    return (
      <button
        className="primary"
        disabled={!queue}
        onClick={() => {
          if (!next) return onExit();
          const url = `?game=${encodeURIComponent(next.game.id)}&back=book&drill=${next.ply}`;
          if (next.game.id !== game.id) return navigate(url, { replace: true });
          window.history.replaceState(window.history.state, '', url);
          startDrill(next.ply);
        }}
      >
        {next && <SkipForward />}
        {t(
          !queue
            ? 'recent.loading'
            : next
              ? 'practice.nextPuzzle'
              : 'book.back',
        )}
      </button>
    );
  }

  const winner = game.result?.winner ?? stated;
  const outcome = !winner
    ? t('ai.imported')
    : winner === 'draw'
      ? t('result.draw')
      : t('result.sideWon', { side: sideName(locale, winner) });

  const keyMove = priorities(
    game.viewerSide
      ? report[game.viewerSide].mistakes
      : [...report.red.mistakes, ...report.black.mistakes],
  )[0];
  const mistakes = priorities(report[practiceSide].mistakes);
  const drillIndex = practice
    ? mistakes.findIndex((m) => m.ply === practice.ply)
    : -1;

  const chosen = mistakes.find((m) => m.ply === question) ?? mistakes[0];
  function variationButton(kind: Line['kind'], moves: LineStep[]) {
    return (
      <button
        className="variation-select"
        aria-label={t(kind === 'actual' ? 'review.played' : 'review.best')}
        aria-pressed={variation === kind}
        disabled={!moves.length}
        onClick={() => {
          setVariation(kind);
          setLine(null);
          setAutoplay(false);
        }}
      >
        <span />
      </button>
    );
  }

  function lineMoves(exit = true) {
    if (!line) return null;
    return (
      <div className="line-moves">
        <ol>
          {steps.map((s, i) => (
            <li
              key={i}
              className={
                i < line.step ? 'played' : i === line.step ? 'next' : ''
              }
            >
              <button
                onClick={() =>
                  setLine({ ...line, step: i + 1, playing: false })
                }
              >
                {s.text}
              </button>
            </li>
          ))}
        </ol>
        {exit && (
          <button className="line-exit" onClick={() => setLine(null)}>
            {t('line.back')}
          </button>
        )}
      </div>
    );
  }

  /** Why the game move fell short and why the engine's move works. Demos live in the
   * comparison rows (analysis) or the action bar (practice), never in the card. */
  function commentaryCard(commentary: Commentary, best: string) {
    return (
      <article className="commentary-card" aria-live="polite">
        <h4>{t('review.problem')}</h4>
        <ul>
          {commentary.problem.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        <h4>{t('review.why', { move: best })}</h4>
        <ul>
          {commentary.reason.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        {!commentary.certain && <small>{t('review.uncertain')}</small>}
      </article>
    );
  }

  function analysisTab() {
    if (!ply) return <p className="review-empty">{t('review.empty.start')}</p>;
    if (!compared) return null;
    const { played, result, best, actual } = compared;
    if (!result)
      return <p className="review-empty">{t('review.empty.pending')}</p>;
    const same =
      best[0] && best[0].from === played.from && best[0].to === played.to;
    return (
      <div className="review-compare">
        <div
          className={`compare-row played ${line?.kind === 'actual' ? 'active' : ''}`}
        >
          <span className={`compare-who ${played.side}`}>
            {t('review.played')}
          </span>
          <div className="compare-move">
            <strong>
              {moveNumber(ply, played.side)} {historyMoveText(played, notation)}
            </strong>
            {result.rating && (
              <span className={`move-rating rating-${result.rating}`}>
                {ratingLabel(locale, result.rating)}
              </span>
            )}
            <small>{scoreText(playedScore(result), locale)}</small>
          </div>
          {variationButton('actual', actual)}
        </div>
        <div
          className={`compare-row best ${line?.kind === 'best' ? 'active' : ''}`}
        >
          <span className="compare-who engine">{t('review.best')}</span>
          <div className="compare-move">
            <strong>
              {moveNumber(ply, played.side)} {best[0]?.text ?? '—'}
            </strong>
            <span className="best-star" aria-label={t('review.engineChoice')}>
              ★
            </span>
            <small>
              {same ? t('review.same') : scoreText(result.before.score, locale)}
            </small>
          </div>
          {variationButton('best', best)}
        </div>
        {result.rating && best[0] && !same && (
          <button className="review-priority" onClick={() => startDrill(ply)}>
            <RotateCcw size={16} />
            {t('growth.retryMove')}
          </button>
        )}
        {commentary && commentaryCard(commentary, best[0]?.text ?? '')}
        {lineMoves()}
      </div>
    );
  }

  function reportTab() {
    // A phase the game never reached is not a missing score.
    const cell = (v: number | null) =>
      v !== null
        ? t('report.points', { v })
        : done < total
          ? '—'
          : t('report.notReached');
    const side = (s: Side) => (
      <div className={`report-side ${s}`}>
        <span>{playerName(locale, game.players[s])}</span>
        <strong>{report[s].overall ?? '—'}</strong>
      </div>
    );
    const rows: [string, (s: Side) => string][] = [
      ...PHASES.map(
        (p) =>
          [
            t('report.phaseScore', { phase: phaseLabel(locale, p) }),
            (s: Side) => cell(report[s].phases[p]),
          ] as [string, (s: Side) => string],
      ),
      [
        t('report.counts'),
        (s) => {
          const c = report[s].counts;
          return `${c.blunder + c['allowed-mate']} / ${c.mistake} / ${c.inaccuracy}`;
        },
      ],
      [t('report.missedMates'), (s) => String(report[s].counts['missed-mate'])],
    ];
    return (
      <div className="review-report">
        <div className="report-sides">
          {side('red')}
          <div className="report-result">{t('report.overall')}</div>
          {side('black')}
        </div>
        <table className="report-table">
          <tbody>
            {rows.map(([name, value]) => (
              <tr key={name}>
                <td>{value('red')}</td>
                <th scope="row">{name}</th>
                <td>{value('black')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="report-mistakes">
          {(['red', 'black'] as Side[]).map((s) => (
            <section
              key={s}
              aria-label={t('report.mistakes', { side: sideName(locale, s) })}
            >
              <h4>{t('report.mistakes', { side: sideName(locale, s) })}</h4>
              {report[s].mistakes.length ? (
                <ul>
                  {report[s].mistakes.map((m) => (
                    <li key={m.ply}>
                      <button
                        onClick={() => {
                          go(m.ply);
                          setTab('analysis');
                        }}
                      >
                        <span>{moveNumber(m.ply, m.side)}</span> {m.text}
                        <i className={`move-rating rating-${m.rating}`}>
                          {ratingLabel(locale, m.rating)}
                        </i>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>
                  {t(done < total ? 'report.afterAnalysis' : 'report.none')}
                </p>
              )}
            </section>
          ))}
        </div>
        <small className="review-note">{t('report.note')}</small>
      </div>
    );
  }

  function practiceTab() {
    const best = drill?.best[0];
    const finished =
      practice?.state === 'solved' || practice?.state === 'revealed';
    // A deep analysis still running may come to prefer the very move that solved it.
    const other =
      practice?.other?.from === best?.from && practice?.other?.to === best?.to
        ? undefined
        : practice?.other;
    const message = !practice
      ? t('practice.pick')
      : practice.state === 'solved'
        ? other
          ? t('practice.solved.good', {
              move: other.text,
              best: best?.text ?? '',
            })
          : t('practice.solved', { move: best?.text ?? '' })
        : practice.state === 'revealed'
          ? t('practice.revealed', { move: best?.text ?? '—' })
          : practice.state === 'wrong'
            ? t('practice.wrong')
            : t('practice.turn', {
                side: drillSide ? sideName(locale, drillSide) : '',
              });
    return (
      <div className="review-practice">
        {fromBook && drill && practice && (
          <div className="book-position">
            <strong>
              <SideStone side={drill.played.side} />
              {sideName(locale, drill.played.side)}
              <span>
                {t('review.played')} · {historyMoveText(drill.played, notation)}
              </span>
              {drill.result?.rating && (
                <i className={`move-rating rating-${drill.result.rating}`}>
                  {ratingLabel(locale, drill.result.rating, true)}
                </i>
              )}
            </strong>
            <button
              onClick={() => {
                setFromBook(false);
                window.history.replaceState(
                  window.history.state,
                  '',
                  `?game=${encodeURIComponent(game.id)}&back=book&focus=${practice.ply}`,
                );
                go(practice.ply);
                setTab('analysis');
              }}
            >
              {t('book.review')} <ChevronRight size={16} />
            </button>
          </div>
        )}
        {!fromBook && (
          <div className="practice-picker">
            <strong>{t('practice.side')}</strong>
            <fieldset
              className="practice-sides"
              aria-label={t('practice.side')}
            >
              {(['red', 'black'] as const).map((side) => (
                <button
                  key={side}
                  aria-pressed={practiceSide === side}
                  onClick={() => {
                    if (side === practiceSide) return;
                    setPracticeSide(side);
                    setQuestion(null);
                    setPractice(null);
                    setRecorded(null);
                    setLine(null);
                  }}
                >
                  <SideStone side={side} />
                  {t('practice.sideOption', {
                    side: sideName(locale, side),
                    n: report[side].mistakes.length,
                  })}
                </button>
              ))}
            </fieldset>
            {mistakes.length > 0 && (
              <select
                id="practice-question"
                aria-label={t('practice.choose')}
                value={chosen?.ply ?? ''}
                onChange={(event) => {
                  const at = Number(event.target.value);
                  if (practice) startDrill(at);
                  else setQuestion(at);
                }}
              >
                {mistakes.map((m, i) => (
                  <option key={m.ply} value={m.ply}>
                    {t('practice.question', {
                      i: i + 1,
                      total: mistakes.length,
                      num: moveNumber(m.ply, m.side),
                      move: m.text,
                      rating: ratingLabel(locale, m.rating, true),
                    })}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        {mistakes.length ? (
          <p
            className={`practice-message ${practice?.state ?? ''}`}
            aria-live="polite"
          >
            {message}
          </p>
        ) : (
          <p className="review-empty">
            {done < total
              ? t('practice.afterAnalysis')
              : t('practice.noMistakes', {
                  side: sideName(locale, practiceSide),
                })}
          </p>
        )}
        {finished &&
          (recorded || (fromBook && practice?.state === 'revealed')) && (
            <output className="practice-saved" data-status={recorded}>
              {t(recorded ?? 'growth.assisted')}
            </output>
          )}
        {/* The explanation waits until the player has tried: no spoilers. */}
        {finished &&
          drillCommentary &&
          commentaryCard(drillCommentary, best?.text ?? '')}
        {lineMoves(false)}
      </div>
    );
  }

  /** One bar under the panel, holding only what the current view can do. */
  function actionBar() {
    if (tab === 'practice') {
      if (!practice)
        return chosen ? (
          <footer className="review-nav">
            <button className="primary" onClick={() => startDrill(chosen.ply)}>
              {t('practice.start')}
            </button>
          </footer>
        ) : null;
      if (line) {
        const step = line.step;
        return (
          <footer className="review-nav">
            <button
              className="icon"
              aria-label={t('practice.prev')}
              disabled={!step}
              onClick={() =>
                setLine({ ...line, step: step - 1, playing: false })
              }
            >
              <ChevronLeft />
            </button>
            <button
              onClick={() =>
                setLine(
                  playing
                    ? { ...line, playing: false }
                    : {
                        ...line,
                        step: step >= steps.length ? 0 : step,
                        playing: true,
                      },
                )
              }
            >
              {playing ? <Pause /> : <Play />}{' '}
              {t(playing ? 'practice.pause' : 'practice.play')}
            </button>
            <button
              className="icon"
              aria-label={t('practice.next')}
              disabled={step >= steps.length}
              onClick={() =>
                setLine({ ...line, step: step + 1, playing: false })
              }
            >
              <ChevronRight />
            </button>
            <button onClick={() => setLine(null)}>
              {t('practice.endDemo')}
            </button>
          </footer>
        );
      }
      const finished =
          practice.state === 'solved' || practice.state === 'revealed',
        next =
          drillIndex >= 0 && drillIndex < mistakes.length - 1
            ? mistakes[drillIndex + 1]
            : null;
      return (
        <footer className="review-nav">
          {finished ? (
            <>
              <button onClick={() => startDrill(practice.ply)}>
                <RotateCcw /> {t('practice.again')}
              </button>
              <button
                disabled={!drill?.best.length}
                onClick={() =>
                  setLine({ kind: 'best', step: 0, playing: true })
                }
              >
                <Play /> {t('practice.demo')}
              </button>
            </>
          ) : (
            <>
              <button
                disabled={practice.hint}
                onClick={() => setPractice({ ...practice, hint: true })}
              >
                <Lightbulb /> {t('practice.hint')}
              </button>
              <button
                onClick={() =>
                  setPractice({
                    ...practice,
                    state: 'revealed',
                    selected: null,
                  })
                }
              >
                <Eye /> {t('practice.answer')}
              </button>
            </>
          )}
          {fromBook ? (
            nextInBook()
          ) : (
            <button
              className={finished ? 'primary' : ''}
              disabled={!next}
              onClick={() => next && startDrill(next.ply)}
            >
              <SkipForward />{' '}
              {t(next ? 'practice.nextPuzzle' : 'practice.lastPuzzle')}
            </button>
          )}
        </footer>
      );
    }
    // The first analysed move can arrive while replaying from the opening.
    // Keep Pause attached to the game until that replay stops.
    const variations =
      !autoplay &&
      tab === 'analysis' &&
      compared?.result &&
      compared[variation].length > 0;
    const active = variations ? playing : autoplay;
    const play = () => {
      if (variations) {
        const at = line?.step ?? 0;
        setLine({
          kind: variation,
          step: at >= compared[variation].length ? 0 : at,
          playing: !playing,
        });
      } else {
        if (ply >= total) go(0);
        setAutoplay(!autoplay);
      }
    };
    const at = line ? line.step : ply,
      max = line ? steps.length : total;
    const playText = t(
      active ? 'line.pause' : variations ? 'line.play' : 'practice.play',
    );
    return (
      <footer className="review-nav review-transport">
        <button
          aria-label={t('review.nav.start')}
          disabled={!at}
          onClick={() => seek(0)}
        >
          <ChevronFirst />
        </button>
        <button
          aria-label={t('review.nav.prev')}
          disabled={!at}
          onClick={() => seek(at - 1)}
        >
          <ChevronLeft />
        </button>
        <button
          className={
            variations ? 'primary play-variation' : 'primary play-round'
          }
          aria-label={playText}
          disabled={!total}
          onClick={play}
        >
          {active ? <Pause /> : <Play fill="currentColor" />}
          {variations && playText}
        </button>
        <button
          aria-label={t('review.nav.next')}
          disabled={at >= max}
          onClick={() => seek(at + 1)}
        >
          <ChevronRight />
        </button>
        <button
          aria-label={t('review.nav.end')}
          disabled={at >= max}
          onClick={() => seek(max)}
        >
          <ChevronLast />
        </button>
      </footer>
    );
  }

  return (
    <main className="review-screen" data-book={fromBook || undefined}>
      <header className="review-header">
        <button
          className="review-icon"
          onClick={onExit}
          aria-label={t(
            exitTo === 'book'
              ? 'book.back'
              : exitTo === 'profile'
                ? 'profile.title'
                : exitTo === 'practice'
                  ? 'review.tab.practice'
                  : exitTo === 'club'
                    ? 'review.exit.club'
                    : 'play.backToGame',
          )}
        >
          <ArrowLeft />
        </button>
        <div>
          <strong>{t(fromBook ? 'growth.book' : 'review.title')}</strong>
          <span className="review-players">
            {fromBook && game.viewerSide
              ? playerName(locale, game.players[opposite(game.viewerSide)])
              : outcome}
          </span>
        </div>
        <span className="review-ply">
          {fromBook && practice
            ? t('growth.move', { n: practice.ply })
            : `${ply} / ${total}`}
        </span>
        {(tab === 'chart' || tab === 'analysis') && (
          <button
            className="review-icon"
            onClick={() =>
              onExplore({
                gameId: game.id,
                tab,
              })
            }
            aria-label={t('review.explore')}
            title={t('review.explore')}
          >
            <GitBranch />
          </button>
        )}
      </header>
      <div className="review-stage">
        <div className="review-board">
          <ChessBoard
            board={board}
            flipped={boardFlipped}
            selected={practice?.selected ?? null}
            targets={targets}
            last={last}
            onSquare={practice ? square : undefined}
            mover={
              practice?.state === 'trying' || practice?.state === 'wrong'
                ? drillSide
                : null
            }
            arrows={arrows}
            marks={marks}
            captureEffects={false}
            animationContext={
              practice
                ? `review-drill-${practice.ply}`
                : line
                  ? `review-line-${line.kind}`
                  : 'review'
            }
          />
        </div>
      </div>
      {tab !== 'practice' && actionBar()}
      <div className="review-body">
        {analysis.status === 'error' ? (
          <div className="review-progress" aria-live="polite">
            <span>
              {analysis.error
                ? errorText(locale, analysis.error)
                : t('review.interrupted')}
            </span>
            <button onClick={analysis.start}>{t('review.retry')}</button>
          </div>
        ) : analysis.busy && analysis.mode === 'deep' ? (
          <div className="review-progress" aria-live="polite">
            <span>
              {t('review.deepening', { done: analysis.deepDone, total })}
            </span>
            <progress max={Math.max(1, total)} value={analysis.deepDone} />
            <button
              onClick={analysis.cancel}
              disabled={analysis.status === 'cancelling'}
            >
              {t('analysis.cancel')}
            </button>
          </div>
        ) : analysis.busy || done < total ? (
          <div className="review-progress" aria-live="polite">
            <span>
              {!analysis.enabled
                ? t('review.preparing')
                : t('review.analyzing', { done, total })}
            </span>
            <progress max={Math.max(1, total)} value={done} />
          </div>
        ) : null}
        {!fromBook && (
          <div
            className="review-tabs"
            role="tablist"
            aria-label={t('review.tabs')}
          >
            {TABS.map((key) => {
              const Icon = ICONS[key];
              return (
                <button
                  key={key}
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => {
                    if (key === tab) return;
                    setAutoplay(false);
                    setVariation('actual');
                    setTab(key);
                    setLine(null);
                    if (key !== 'practice') {
                      if (practice) onPly(practice.ply);
                      setPractice(null);
                    } else {
                      const target =
                        compared?.result?.rating && compared.best[0]
                          ? ply
                          : (mistakes[0]?.ply ?? keyMove?.ply);
                      if (target) setPracticeSide(history[target - 1].side);
                      setQuestion(target ?? null);
                    }
                  }}
                >
                  <Icon aria-hidden="true" />
                  {t(`review.tab.${key}`)}
                </button>
              );
            })}
          </div>
        )}
        <section
          key={fromBook ? practice?.ply : tab}
          className="review-panel"
          role={fromBook ? undefined : 'tabpanel'}
        >
          {tab === 'chart' && (
            <>
              <div className="review-highlight">
                {keyMove && done === total ? (
                  <button
                    className="review-key"
                    onClick={() => {
                      go(keyMove.ply);
                      setTab('analysis');
                    }}
                  >
                    {t('growth.turningPoint', {
                      n: keyMove.ply,
                      rating: ratingLabel(locale, keyMove.rating, true),
                    })}
                  </button>
                ) : (
                  <span>{t('review.tab.chart')}</span>
                )}
                <span>{scoreText(score, locale)}</span>
              </div>
              <EvalChart series={series} ply={ply} phases={phases} onPly={go} />
              {/* The quick analysis is done: the deep one, slower, waits to be asked for. */}
              {!analysis.busy &&
                analysis.status !== 'error' &&
                done === total &&
                total > 0 &&
                !analysis.deepComplete && (
                  <button
                    className="review-deepen"
                    onClick={analysis.deepen}
                    disabled={!analysis.enabled}
                  >
                    <Microscope /> {t('review.deep')}
                  </button>
                )}
            </>
          )}
          {tab === 'analysis' && analysisTab()}
          {tab === 'report' && reportTab()}
          {tab === 'practice' && practiceTab()}
        </section>
        {tab === 'practice' && actionBar()}
      </div>
    </main>
  );
}
