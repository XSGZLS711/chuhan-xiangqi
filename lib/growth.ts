import { fromStandard, type ArchivedGame } from './archive';
import { engineMove } from './ai-game';
import {
  initialBoard,
  legalMove,
  moveBoard,
  opposite,
  type Board,
  type Side,
} from './xiangqi';
import { REASON } from './tokens';
import { openingPattern, matePattern, type PatternId } from './patterns';
import { gameAccuracy } from './review';
import type { GameAnalysis, MoveAnalysis, MoveRating } from './game-analysis';
import type { AnalysisMode } from './analyse-game';

/** Use only games the player actually played from the opening. Set-ups (including
 * chosen openings, handicaps and older puzzle archives) and games watched as a spectator cannot raise a result. */
export function playedGames(games: readonly ArchivedGame[]) {
  return games.filter(
    (g) =>
      g.viewerSide &&
      fromStandard(g) &&
      g.moves.length > (g.viewerSide === 'red' ? 0 : 1),
  );
}

export function openings(games: readonly ArchivedGame[]) {
  const counts = new Map<PatternId, number>();
  for (const game of playedGames(games)) {
    let board = initialBoard(),
      side: Side = 'red';
    for (const token of game.moves.slice(0, 4)) {
      const move = engineMove(token);
      if (!move || !legalMove(board, move.from, move.to, side)) break;
      const hit = openingPattern(board, move.from, move.to);
      if (hit && hit.side === game.viewerSide) {
        counts.set(hit.id, (counts.get(hit.id) ?? 0) + 1);
        break;
      }
      board = moveBoard(board, move.from, move.to);
      side = opposite(side);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/** Only award a mating seal for a recognised finish by the player. */
export function matingPatterns(games: readonly ArchivedGame[]) {
  const counts = new Map<PatternId, number>();
  for (const game of playedGames(games)) {
    if (
      !game.viewerSide ||
      game.result.winner !== game.viewerSide ||
      game.result.reason !== REASON.mate
    )
      continue;
    let board = initialBoard();
    let turn: Side = 'red';
    let valid = true;
    for (const token of game.moves) {
      const move = engineMove(token);
      if (!move || !legalMove(board, move.from, move.to, turn)) {
        valid = false;
        break;
      }
      board = moveBoard(board, move.from, move.to);
      turn = opposite(turn);
    }
    const hit = valid && matePattern(board, turn);
    if (hit && hit.side === game.viewerSide)
      counts.set(hit.id, (counts.get(hit.id) ?? 0) + 1);
  }
  return [...counts];
}

/** The mistake book takes 差, 错 and the missed or allowed mates. A 中 is marked in the review
 * only: practising it there leaves no mark either. */
export const inBook = (
  rating: MoveRating | undefined,
): rating is Exclude<MoveRating, null | 'inaccuracy'> =>
  !!rating && rating !== 'inaccuracy';

export type Drill = {
  key: string;
  ply: number;
  game: ArchivedGame;
  before: Board;
  rating: NonNullable<MoveRating>;
};
export type Performance = {
  game: ArchivedGame;
  score: number;
  drills: Drill[];
};

/** The same archive id can be saved again after undo. Include the position, the
 * actual move and the answer, without retaining the game or the opponent's name. */
export function drillKey(game: ArchivedGame, ply: number, answer: string) {
  const identity = JSON.stringify([
    game.id,
    game.startFen,
    game.moves.slice(0, ply),
    answer,
  ]);
  let a = 2166136261,
    b = 5381;
  for (let i = 0; i < identity.length; i++) {
    a = Math.imul(a ^ identity.charCodeAt(i), 16777619);
    b = Math.imul(b, 33) ^ identity.charCodeAt(i);
  }
  return [a >>> 0, b >>> 0, ply].join('-');
}

const impact = (rating: NonNullable<MoveRating>) =>
  ({
    'allowed-mate': 4,
    'missed-mate': 4,
    blunder: 3,
    mistake: 2,
    inaccuracy: 1,
  })[rating];
export function priorities<T extends { rating: NonNullable<MoveRating> }>(
  items: readonly T[],
) {
  return [...items].sort((a, b) => impact(b.rating) - impact(a.rating));
}

/** Pick up where the player started, including when they chose the last item.
 * A skipped question stays in the book. Never hand the same one straight back. */
export function nextDrill(
  ordered: readonly Drill[],
  current: string,
  corrected: ReadonlySet<string>,
) {
  const index = ordered.findIndex((item) => item.key === current);
  if (index < 0) return null;
  for (let i = 1; i < ordered.length; i++) {
    const item = ordered[(index + i) % ordered.length];
    if (!corrected.has(item.key)) return item;
  }
  return null;
}

export function performanceFor(
  game: ArchivedGame,
  quick: GameAnalysis | null,
  deep: GameAnalysis | null,
): Performance | null {
  if (!game.viewerSide || !fromStandard(game) || !game.moves.length)
    return null;
  const drills: Drill[] = [];
  const results: MoveAnalysis[] = [];
  let board = initialBoard();
  for (let i = 0; i < game.moves.length; i++) {
    const d = deep?.moves[i];
    const entry = d?.status === 'complete' ? d : quick?.moves[i];
    if (
      entry?.status !== 'complete' ||
      entry.move !== game.moves[i] ||
      entry.ply !== i + 1 ||
      entry.side !== (i % 2 ? 'black' : 'red')
    )
      return null;
    const move = engineMove(entry.move);
    if (!move || !legalMove(board, move.from, move.to, entry.side)) return null;
    const result = entry.analysis;
    results.push(result);
    if (entry.side === game.viewerSide) {
      const token = result.before.pv[0];
      const best = token && engineMove(token);
      if (
        inBook(result.rating) &&
        best &&
        token !== entry.move &&
        legalMove(board, best.from, best.to, entry.side)
      ) {
        drills.push({
          key: drillKey(game, entry.ply, token),
          game,
          before: board,
          ply: entry.ply,
          rating: result.rating,
        });
      }
    }
    board = moveBoard(board, move.from, move.to);
  }
  const score = gameAccuracy(results)[game.viewerSide];
  return score === null ? null : { game, score, drills };
}

/** Read a bounded slice one game at a time. Never run the engine from the profile. */
export async function recentPerformance(
  games: readonly ArchivedGame[],
  load: (
    game: ArchivedGame,
    mode: AnalysisMode,
  ) => Promise<GameAnalysis | null>,
  cancelled: () => boolean,
) {
  const results: Performance[] = [];
  for (const game of playedGames(games).slice(0, 20)) {
    if (cancelled()) break;
    const [quick, deep] = await Promise.all([
      load(game, 'quick'),
      load(game, 'deep'),
    ]);
    if (cancelled()) break;
    if (!quick && !deep) continue;
    const item = performanceFor(game, quick, deep);
    if (item) results.push(item);
  }
  return results;
}
