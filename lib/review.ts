import { engineMove, squareToEngine } from './ai-game';
import {
  type AnalysisScore,
  type GameAnalysis,
  type MoveAnalysis,
  type MoveRating,
} from './game-analysis';
import {
  sideName,
  sideShort,
  t,
  type Locale,
  type MessageKey,
  type Params,
} from './i18n';
import { isOpening } from './position';
import { historyMoveText, moveText, type NotationStyle } from './notation';
import {
  hasLegalMove,
  legalMove,
  moveBoard,
  opposite,
  type Board,
  type Move,
  type Piece,
  type Side,
} from './xiangqi';

/** Chart and bar values are red's view in centipawns; mates pin to the edge. */
export const SCORE_CAP = 1000;
export function scoreValue(score: AnalysisScore): number {
  if (score.kind === 'cp')
    return Math.max(-SCORE_CAP, Math.min(SCORE_CAP, score.value));
  if (score.winner === 'draw') return 0;
  return score.winner === 'red' ? SCORE_CAP : -SCORE_CAP;
}
/** The score as a label and, for centipawns, the amount. */
export function scoreParts(
  score: AnalysisScore | null,
  locale: Locale = 'zh',
): { label: string; value: string } {
  const label = (key: MessageKey, params?: Params) => ({
    label: t(locale, key, params),
    value: '',
  });
  if (!score) return label('score.analyzing');
  // A finished game (resignation, draw, timeout) has no engine score left.
  if (score.kind === 'result')
    return score.winner === 'draw'
      ? label('score.draw')
      : label('score.win', { side: sideShort(locale, score.winner) });
  if (score.kind === 'mate')
    return score.plies === 0
      ? label('score.win', { side: sideShort(locale, score.winner) })
      : label('score.mate', {
          side: sideName(locale, score.winner),
          n: Math.ceil(score.plies / 2),
        });
  const value = Math.round(score.value);
  if (Math.abs(value) < 10) return label('score.even');
  const amount = Math.abs(value);
  return {
    label: t(locale, 'score.edge.label', {
      side: sideShort(locale, value > 0 ? 'red' : 'black'),
    }),
    value: t(locale, 'score.edge.value', { value: amount }),
  };
}
export function scoreText(
  score: AnalysisScore | null,
  locale: Locale = 'zh',
): string {
  const { label, value } = scoreParts(score, locale);
  return value ? `${label} ${value}` : label;
}

function completed(analysis: GameAnalysis | null, index: number) {
  const entry = analysis?.moves[index];
  return entry?.status === 'complete' ? entry.analysis : null;
}
/** The evaluation of the position after `ply` moves (0 = the start). */
export function scoreAt(
  analysis: GameAnalysis | null,
  ply: number,
): AnalysisScore | null {
  if (ply === 0) return completed(analysis, 0)?.before.score ?? null;
  return completed(analysis, ply - 1)?.after.score ?? null;
}
export type ReviewPoint = {
  ply: number;
  value: number | null;
  rating: MoveRating;
};
export function reviewSeries(
  analysis: GameAnalysis | null,
  plies: number,
): ReviewPoint[] {
  return Array.from({ length: plies + 1 }, (_, ply) => {
    const score = scoreAt(analysis, ply);
    return {
      ply,
      value: score ? scoreValue(score) : null,
      rating: ply ? (completed(analysis, ply - 1)?.rating ?? null) : null,
    };
  });
}

// Pawns, advisors and elephants barely change the phase; chariots, horses and cannons do.
const MAJOR: Partial<Record<string, number>> = { r: 9, h: 4, c: 4.5 };
const majorMaterial = (board: Board) =>
  board.reduce((sum, piece) => sum + (piece ? (MAJOR[piece.kind] ?? 0) : 0), 0);
export const FULL_MAJOR_MATERIAL = 70;
export const ENDGAME_MATERIAL = 40;
export type GamePhases = { middle: number | null; end: number | null };
export type Phase = 'opening' | 'middle' | 'end';
export const phaseLabel = (locale: Locale, phase: Phase) =>
  t(locale, `phase.${phase}` as MessageKey);
/** Plies at which the middlegame and the endgame begin, by position after that ply.
 * The middlegame starts by move 10 at the latest, earlier once a chariot, horse or
 * cannon is traded after the first four moves. The endgame starts once at most 40
 * of the 70 points of chariots, horses and cannons remain, about six pieces in all.
 */
export function gamePhases(
  history: readonly Move[],
  finalBoard: Board,
): GamePhases {
  const after = (ply: number) =>
    ply < history.length ? history[ply].before : finalBoard;
  let middle: number | null = null,
    end: number | null = null;
  // A game set up from a position has no opening: it starts in the middlegame, or in the
  // endgame when little is left.
  if (!isOpening({ board: after(0), turn: history[0]?.side ?? 'red' })) {
    middle = 0;
    if (majorMaterial(after(0)) <= ENDGAME_MATERIAL) return { middle, end: 0 };
  }
  for (let ply = 1; ply <= history.length; ply++) {
    const material = majorMaterial(after(ply));
    if (
      middle === null &&
      (ply >= 20 || (ply >= 8 && material < FULL_MAJOR_MATERIAL))
    )
      middle = ply;
    if (middle !== null && material <= ENDGAME_MATERIAL) {
      end = ply;
      break;
    }
  }
  return { middle, end };
}
/** The phase a move was played in, judged by the position it was played from. */
export function phaseOf(ply: number, phases: GamePhases): Phase {
  const from = ply - 1;
  if (phases.end !== null && from >= phases.end) return 'end';
  if (phases.middle !== null && from >= phases.middle) return 'middle';
  return 'opening';
}

/** Lichess-style accuracy from a win-probability loss (0..1); 100 = perfect. */
export function moveAccuracy(loss: number): number {
  const value = 103.1668 * Math.exp(-0.04354 * loss * 100) - 3.1669;
  return Math.max(0, Math.min(100, value));
}
/** Each side's score for a game, or for the moves of it that `counted` picks: the whole-game
 * accuracy of Lichess (lila, AccuracyPercent.gameAccuracy). It is halfway between two means
 * of the move accuracies. The first weighs a move by how much the winning chances swing
 * around it, so quiet moves count for little. The second is harmonic, so one very bad move
 * pulls the score down. Moves not analysed yet (null) are left out.
 * Unlike Lichess, a phase keeps the weights of the whole game: weighed on its own, a short
 * phase came out harsher, and the total could stand above all three phases.
 */
export function gameAccuracy(
  moves: readonly (MoveAnalysis | null)[],
  counted: (index: number) => boolean = () => true,
): Record<Side, number | null> {
  const red = (move: MoveAnalysis, chance: number) =>
    100 * (move.side === 'red' ? chance : 1 - chance);
  // Red's winning chances, 0 to 100, before the first move and after each one.
  const chances = [null, ...moves].map((move, i) => {
    if (move) return red(move, move.afterWinProbability);
    const next = moves[i];
    return next ? red(next, next.beforeWinProbability) : null;
  });
  // The window ends with the position after the move; the first moves share the first one.
  const size = Math.max(2, Math.min(8, Math.floor(moves.length / 10)));
  const swing = (move: MoveAnalysis, index: number) => {
    const start = Math.max(0, index + 2 - size);
    const window = chances.slice(start, start + size);
    // The two scores the move was judged by. A deeper second search can differ from the
    // score the move before it left behind, and the swing must show the loss.
    window[index - start] = red(move, move.beforeWinProbability);
    window[index + 1 - start] = red(
      move,
      move.playedWinProbability ?? move.afterWinProbability,
    );
    const known = window.filter((v): v is number => v !== null);
    const mean = known.reduce((a, b) => a + b, 0) / known.length;
    const variance =
      known.reduce((sum, v) => sum + (v - mean) ** 2, 0) / known.length;
    return Math.max(0.5, Math.min(12, Math.sqrt(variance)));
  };
  const score = (side: Side) => {
    let count = 0,
      weights = 0,
      weighted = 0,
      inverse = 0;
    moves.forEach((move, index) => {
      if (move?.side !== side || !counted(index)) return;
      const accuracy = moveAccuracy(move.winProbabilityLoss),
        weight = swing(move, index);
      count++;
      weights += weight;
      weighted += accuracy * weight;
      inverse += 1 / Math.max(1, accuracy);
    });
    return count
      ? Math.round((weighted / weights + count / inverse) / 2)
      : null;
  };
  return { red: score('red'), black: score('black') };
}
export type Mistake = {
  ply: number;
  side: Side;
  text: string;
  rating: Exclude<MoveRating, null>;
};
export type SideReport = {
  overall: number | null;
  phases: Record<Phase, number | null>;
  counts: Record<Exclude<MoveRating, null>, number>;
  mistakes: Mistake[];
};
export function reviewReport(
  history: readonly Move[],
  analysis: GameAnalysis | null,
  phases: GamePhases,
  style: NotationStyle = 'chinese',
  /** Moves set out before play (`ArchivedGame.preset`): nobody's to be marked for. */
  preset = 0,
): Record<Side, SideReport> {
  const results = history.map((_, index) => completed(analysis, index));
  const overall = gameAccuracy(results, (index) => index >= preset);
  const phase = (name: Phase) =>
    gameAccuracy(
      results,
      (index) => index >= preset && phaseOf(index + 1, phases) === name,
    );
  const byPhase = {
    opening: phase('opening'),
    middle: phase('middle'),
    end: phase('end'),
  };
  const build = (side: Side): SideReport => {
    const counts = {
        inaccuracy: 0,
        mistake: 0,
        blunder: 0,
        'missed-mate': 0,
        'allowed-mate': 0,
      },
      mistakes: Mistake[] = [];
    history.forEach((move, index) => {
      const result = results[index];
      if (!result || move.side !== side || index < preset) return;
      if (result.rating) {
        counts[result.rating]++;
        mistakes.push({
          ply: index + 1,
          side,
          text: style === 'chinese' ? move.text : historyMoveText(move, style),
          rating: result.rating,
        });
      }
    });
    return {
      overall: overall[side],
      phases: {
        opening: byPhase.opening[side],
        middle: byPhase.middle[side],
        end: byPhase.end[side],
      },
      counts,
      mistakes,
    };
  };
  return { red: build('red'), black: build('black') };
}

/** "12." for red, "12…" for black: the round number of a ply. */
export const moveNumber = (ply: number, side: Side) =>
  `${Math.ceil(ply / 2)}${side === 'red' ? '.' : '…'}`;

export type LineStep = { from: number; to: number; text: string; board: Board };
/** Engine lines run deep; past ten moves they stop being instructive on a phone. */
export const LINE_LIMIT = 10;
/** Plays an engine line from a position, stopping at the first illegal move. */
export function lineSteps(
  start: Board,
  side: Side,
  pv: readonly string[],
  style: NotationStyle = 'chinese',
): LineStep[] {
  const steps: LineStep[] = [];
  let board = start,
    turn = side;
  for (const token of pv.slice(0, LINE_LIMIT)) {
    const move = engineMove(token);
    if (!move || !legalMove(board, move.from, move.to, turn)) break;
    const text = moveText(board, move.from, move.to, style);
    board = moveBoard(board, move.from, move.to);
    steps.push({ ...move, text, board });
    turn = opposite(turn);
  }
  return steps;
}
/** The rated move at `ply` and the engine's choice from the same position. */
export function moveComparison(
  history: readonly Move[],
  analysis: GameAnalysis | null,
  ply: number,
  style: NotationStyle = 'chinese',
): {
  played: Move;
  result: MoveAnalysis | null;
  best: LineStep[];
  actual: LineStep[];
} | null {
  const played = history[ply - 1];
  if (!played) return null;
  const result = completed(analysis, ply - 1);
  // Older caches have no restricted search: rebuild the line from the reply.
  const actualLine = result
    ? (result.played?.pv ?? [result.move, ...result.after.pv])
    : [];
  return {
    played,
    result,
    best: result
      ? lineSteps(played.before, played.side, result.before.pv, style)
      : [],
    actual: lineSteps(played.before, played.side, actualLine, style),
  };
}
/** Whether a move answers the drill of a marked one: `best` for the engine's own choice, `good`
 * for another as good to it (`alsoGood`), null otherwise. The engine names three lines at most,
 * so a move that ends the game at once is good without being among them. */
export function drillAnswer(
  before: Board,
  result: MoveAnalysis,
  from: number,
  to: number,
): 'best' | 'good' | null {
  const token = squareToEngine(from) + squareToEngine(to);
  if (token === result.before.pv[0]) return 'best';
  return result.alsoGood.includes(token) ||
    !hasLegalMove(moveBoard(before, from, to), opposite(result.side))
    ? 'good'
    : null;
}
/** The engine's better move drawn on `shown`, the board after the rated move. The engine chose it
 * in the position before, so when it moves the piece that moved, that piece no longer stands on
 * its square: it comes back as a ghost there, or the arrow would start from an empty point. */
export function betterMoveArrow(
  shown: Board,
  played: Move,
  best: { from: number; to: number },
): { from: number; to: number; ghost: Piece | null } {
  return {
    from: best.from,
    to: best.to,
    ghost: shown[best.from] ? null : played.before[best.from],
  };
}
/** How good the played move was judged, from the same search as the rating. */
export const playedScore = (result: MoveAnalysis) =>
  (result.played ?? result.after).score;
