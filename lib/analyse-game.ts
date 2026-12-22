import type { BrowserEngine, SearchOptions } from './ai-engine';
import {
  engineMove,
  historyPosition,
  squareToEngine,
  type EngineInfo,
} from './ai-game';
import { AppError, errorInfo } from './errors';
import type { Room } from './game';
import {
  completeMoveAnalysis,
  createGameAnalysis,
  scoreToWinProbability,
  type AnalysisScore,
  type EngineLine,
  type GameAnalysis,
  type MoveAnalysis,
  type PositionEvaluation,
} from './game-analysis';
import { REASON } from './tokens';
import {
  legalMove,
  moveBoard,
  opposite,
  outcome,
  type Board,
  type Side,
} from './xiangqi';

// Bump these when the vendored engine, network, evaluator, limits or score interpretation
// changes. A game is analysed with the network when the engine has it, else classically; a
// cached analysis keeps the profile it was made with. The review runs the quick analysis
// first; the deep one (the first two, as they were before the quick one existed) on request.
export const GAME_ANALYSIS_PROFILES = {
  nnue: 'fairy-1.1.12-nnue-c07e94a5c7cb-t1000-d14-mpv3-deep-v2',
  classical: 'fairy-1.1.12-classical-t1000-d14-mpv3-deep-v2',
  quickNnue: 'fairy-1.1.12-nnue-c07e94a5c7cb-t100-d10-mpv3-quick-v1',
  quickClassical: 'fairy-1.1.12-classical-t100-d10-mpv3-quick-v1',
} as const;
export type AnalysisMode = 'quick' | 'deep';
const QUICK_PROFILES: readonly string[] = [
  GAME_ANALYSIS_PROFILES.quickNnue,
  GAME_ANALYSIS_PROFILES.quickClassical,
];
/** Which analysis a cached profile came from. */
export const analysisMode = (profile: string): AnalysisMode =>
  QUICK_PROFILES.includes(profile) ? 'quick' : 'deep';
type Search = {
  depth: number;
  time: number;
  minDepth: number;
  cap: number;
  skill: number;
};
/** Each position searches at least a second, and on until the best line is exact at depth
 * 12 (a slow phone), but no more than 3 s; a fast device stops at depth 24. The position
 * before a move also names the next two best lines (MultiPV). */
export const GAME_ANALYSIS_SEARCH = {
  depth: 24,
  time: 1000,
  minDepth: 12,
  cap: 3000,
  skill: 20,
} as const;
const LINES = 3;
/** A move first rated 差 or 错 is searched again this deep before the rating stands: two and
 * a half times the time and four plies more. A move that loses by far (`plain`)
 * keeps its rating; a missed or allowed mate is always checked. */
export const GAME_ANALYSIS_DEEP = {
  depth: 30,
  time: 2500,
  minDepth: 16,
  cap: 6000,
  skill: 20,
} as const;
/** The quick analysis, which the review opens with: a tenth of the time, on to depth 10,
 * never past 0.7 s, so a long game's chart fills in within about a minute on a phone. A move
 * the engine names among its three lines takes that line's score instead of a search of its
 * own, and no move is searched again deeper: that is what the deep analysis is for. */
export const GAME_ANALYSIS_QUICK = {
  depth: 16,
  time: 100,
  minDepth: 10,
  cap: 700,
  skill: 20,
} as const;
const SEARCHES: Record<AnalysisMode, { first: Search; check?: Search }> = {
  quick: { first: GAME_ANALYSIS_QUICK },
  deep: { first: GAME_ANALYSIS_SEARCH, check: GAME_ANALYSIS_DEEP },
};
/** A drop that is a mistake at any depth: more than a third of the game on a scale of 400.
 * It judges the engine's scores, so it keeps its own scale when the ratings' one changes. */
function plain({ side, before, played, after }: MoveAnalysis): boolean {
  const chance = (score: AnalysisScore) =>
    scoreToWinProbability(score, side, 400);
  return chance(before.score) - chance((played ?? after).score) >= 0.35;
}
function critical(analysis: MoveAnalysis): boolean {
  const { rating } = analysis;
  if (rating === 'missed-mate' || rating === 'allowed-mate') return true;
  return (rating === 'mistake' || rating === 'blunder') && !plain(analysis);
}
/** How long a review waits for the engine's network before analysing classically. */
const NET_WAIT = 20000;
const abort = (signal: AbortSignal) => {
  if (signal.aborted)
    throw new DOMException('Analysis cancelled', 'AbortError');
};

/** Existing parseEngineInfo has already normalized both cp and mate to red. */
export function analysisEvaluation(
  info: EngineInfo,
  turn: Side,
): PositionEvaluation {
  if (!Number.isInteger(info.depth) || info.depth < 1)
    throw new AppError('analysis-incomplete-score');
  if (info.mate !== undefined) {
    if (!Number.isInteger(info.mate) || info.mate === 0)
      throw new AppError('analysis-bad-mate');
    const winner = info.mate > 0 ? 'red' : 'black';
    // UCI reports full moves. Winner-to-move mates have odd half-move distance.
    const plies = 2 * Math.abs(info.mate) - (winner === turn ? 1 : 0);
    return {
      score: { kind: 'mate', winner, plies },
      depth: info.depth,
      pv: [...info.pv],
    };
  }
  if (info.cp === undefined || !Number.isFinite(info.cp))
    throw new AppError('analysis-no-score');
  return {
    score: { kind: 'cp', value: info.cp },
    depth: info.depth,
    pv: [...info.pv],
  };
}
function validPv(board: Board, turn: Side, pv: readonly string[]) {
  if (!pv.length) return false;
  for (const token of pv) {
    const move = engineMove(token);
    if (!move || !legalMove(board, move.from, move.to, turn)) return false;
    board = moveBoard(board, move.from, move.to);
    turn = opposite(turn);
  }
  return true;
}
async function evaluate(
  engine: Pick<BrowserEngine, 'search'>,
  room: Room,
  index: number,
  signal: AbortSignal,
  search: Search,
  actual?: string,
): Promise<PositionEvaluation> {
  abort(signal);
  const board = room.history[index]?.before ?? room.board;
  const turn = room.history[index]?.side ?? room.turn;
  let latest: PositionEvaluation | null = null;
  // The other lines by rank, each the deepest exact score heard for it.
  const others = new Map<number, EngineLine>();
  const options: SearchOptions = {
    ...search,
    position: historyPosition(room, index),
    turn,
    signal,
    ...(actual ? { searchMoves: [actual] } : { multiPv: LINES }),
    onInfo(info) {
      if (
        signal.aborted ||
        !validPv(board, turn, info.pv) ||
        (actual && info.pv[0] !== actual)
      )
        return;
      try {
        const evaluation = analysisEvaluation(info, turn);
        if (!latest || evaluation.depth >= latest.depth) latest = evaluation;
      } catch {
        /* Wait for a complete exact score instead of inventing one. */
      }
    },
    onLine(info) {
      if (actual || info.multipv < 2 || signal.aborted) return;
      if (!validPv(board, turn, info.pv)) return;
      try {
        const line = analysisEvaluation(info, turn);
        const known = others.get(info.multipv);
        if (!known || line.depth >= known.depth) others.set(info.multipv, line);
      } catch {
        /* As above. */
      }
    },
  };
  const best = await engine.search(options);
  abort(signal);
  const result = latest as PositionEvaluation | null;
  if (!result || best !== result.pv[0] || (actual && best !== actual))
    throw new AppError('analysis-ply-incomplete', { n: index + 1 });
  const alternatives = [...others.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, line]) => line)
    .filter((line) => line.pv[0] !== result.pv[0]);
  return alternatives.length ? { ...result, alternatives } : result;
}
/** The played move's score from the search before it, when that search named the move as
 * its best line or one of the others. */
function namedLine(
  before: PositionEvaluation,
  move: string,
): PositionEvaluation | null {
  const line = [before, ...(before.alternatives ?? [])].find(
    (line) => line.pv[0] === move,
  );
  return line ? { score: line.score, depth: line.depth, pv: line.pv } : null;
}
function terminalAfter(room: Room, ply: number): PositionEvaluation | null {
  const move = room.history[ply - 1];
  const board = room.history[ply]?.before ?? room.board;
  const result = outcome(
    board,
    opposite(move.side),
    room.history.slice(0, ply),
    move.captured ? 0 : move.quietBefore + 1,
  );
  if (!result) return null;
  return {
    score:
      result.reason === REASON.mate && result.winner !== 'draw'
        ? { kind: 'mate', winner: result.winner, plies: 0 }
        : { kind: 'result', winner: result.winner },
    depth: 0,
    pv: [],
  };
}

/** Each actual move is searched at the same root as its recommendation.
 * The unrestricted post-move search supplies the refutation and the next root.
 */
export async function analyseGame(
  room: Room,
  options: {
    gameId: string;
    engine: Pick<BrowserEngine, 'search'> & Partial<Pick<BrowserEngine, 'net'>>;
    signal: AbortSignal;
    /** Deep unless told: the settings the review used before it had a quick analysis. */
    mode?: AnalysisMode;
    initial?: GameAnalysis;
    onProgress: (analysis: GameAnalysis) => void | Promise<void>;
  },
): Promise<GameAnalysis> {
  const { engine, signal, onProgress } = options;
  const moves = room.history.map(
    (move) => squareToEngine(move.from) + squareToEngine(move.to),
  );
  let netWait: ReturnType<typeof setTimeout> | undefined;
  const nnue = await Promise.race([
    options.engine.net ?? Promise.resolve(false),
    new Promise<boolean>((resolve) => {
      netWait = setTimeout(resolve, NET_WAIT, false);
    }),
  ]);
  clearTimeout(netWait);
  abort(signal);
  const mode = options.mode ?? 'deep';
  const settings = SEARCHES[mode];
  const profile =
    GAME_ANALYSIS_PROFILES[
      mode === 'quick'
        ? nnue
          ? 'quickNnue'
          : 'quickClassical'
        : nnue
          ? 'nnue'
          : 'classical'
    ];
  let analysis = options.initial ?? createGameAnalysis(options.gameId, moves);
  // Moves analysed with the other evaluator are not mixed with these: start again.
  if (analysis.profile && analysis.profile !== profile)
    analysis = createGameAnalysis(options.gameId, moves);
  analysis = { ...analysis, profile };
  if (
    analysis.gameId !== options.gameId ||
    analysis.moves.length !== moves.length ||
    analysis.moves.some(
      (entry, i) =>
        entry.move !== moves[i] ||
        entry.ply !== i + 1 ||
        entry.side !== room.history[i].side,
    )
  )
    throw new AppError('analysis-mismatch');
  for (let index = 0; index < moves.length; index++) {
    abort(signal);
    if (analysis.moves[index].status === 'complete') continue;
    const ply = index + 1;
    try {
      const previous = analysis.moves[index - 1];
      const search = async (depth: Search, reuse?: PositionEvaluation) => {
        const before =
          reuse ?? (await evaluate(engine, room, index, signal, depth));
        let played =
          (mode === 'quick' && namedLine(before, moves[index])) ||
          (await evaluate(engine, room, index, signal, depth, moves[index]));
        const terminal = terminalAfter(room, ply);
        const after =
          terminal ?? (await evaluate(engine, room, ply, signal, depth));
        if (terminal)
          played = {
            ...played,
            score:
              terminal.score.kind === 'mate'
                ? { ...terminal.score, plies: 1 }
                : { ...terminal.score },
          };
        return { before, after, played };
      };
      let { before, after, played } = await search(
        settings.first,
        previous?.status === 'complete' ? previous.analysis.after : undefined,
      );
      abort(signal);
      // A move about to be marked 差, 错, 漏杀 or 送杀 is searched again, deeper.
      const first = completeMoveAnalysis(analysis, ply, before, after, played)
        .moves[index];
      if (
        settings.check &&
        first.status === 'complete' &&
        critical(first.analysis)
      )
        ({ before, after, played } = await search(settings.check));
      abort(signal);
      analysis = completeMoveAnalysis(analysis, ply, before, after, played);
    } catch (error) {
      if (
        signal.aborted ||
        (error instanceof DOMException && error.name === 'AbortError')
      )
        throw error;
      const { message } = errorInfo(error, 'analysis-engine-failed');
      analysis = {
        ...analysis,
        moves: analysis.moves.map((entry, i) =>
          i === index
            ? {
                ply,
                side: entry.side,
                move: entry.move,
                status: 'failed',
                message,
              }
            : entry,
        ),
      };
      await onProgress(analysis);
      throw error;
    }
    await onProgress(analysis);
  }
  abort(signal);
  return analysis;
}
