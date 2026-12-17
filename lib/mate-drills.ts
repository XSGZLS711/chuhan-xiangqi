import { engineMove, squareToEngine } from './ai-game';
import { isOpen, type Endgame, type Stars } from './endgames';
import { MATE_PATTERNS, matePattern } from './patterns';
import type { Board } from './xiangqi';

export type MateId = (typeof MATE_PATTERNS)[number];
export type MatePuzzle = Endgame & { pattern: MateId };
export type MateDrill = { fromMap: boolean; length: number };

export function isMatePuzzle(puzzle: Endgame): puzzle is MatePuzzle {
  return MATE_PATTERNS.some((pattern) => pattern === puzzle.pattern);
}

// The library tests replay every solution and check its actual finish. Titles
// alone are unreliable (a puzzle called 挂角马 may in fact end in 马后炮).
export function mateGroups(library: readonly Endgame[]) {
  const groups = new Map<MateId, MatePuzzle[]>();
  for (const puzzle of library) {
    if (!isMatePuzzle(puzzle)) continue;
    const group = groups.get(puzzle.pattern);
    if (group) group.push(puzzle);
    else groups.set(puzzle.pattern, [puzzle]);
  }
  return [...groups]
    .map(([pattern, puzzles]) => ({ pattern, puzzles }))
    .sort((a, b) => b.puzzles.length - a.puzzles.length);
}

export function mateSeries(
  library: readonly Endgame[],
  pattern: string,
  length: number,
) {
  return library.filter(
    (p): p is MatePuzzle =>
      isMatePuzzle(p) &&
      p.pattern === pattern &&
      (!length || p.mate === length),
  );
}

export function mateQuery(puzzle: Endgame, length: number) {
  return (
    'mate=' +
    encodeURIComponent(puzzle.id) +
    (length ? '&length=' + length : '')
  );
}

/** On the main line the recorded defence teaches this exact motif. After a
 * different move the engine must defend the actual board. */
export function mateReply(
  puzzle: Endgame,
  history: readonly { from: number; to: number }[],
): [number, number] | null {
  if (
    history.length % 2 === 0 ||
    !history.every(
      (move, i) =>
        squareToEngine(move.from) + squareToEngine(move.to) ===
        puzzle.solution[i],
    )
  )
    return null;
  const move = engineMove(puzzle.solution[history.length] ?? '');
  return move ? [move.from, move.to] : null;
}

/** Called only on a red win within the puzzle's move limit. */
export function targetMate(puzzle: Endgame, board: Board) {
  return (
    isMatePuzzle(puzzle) && matePattern(board, 'black')?.id === puzzle.pattern
  );
}

/** Map, favourites, direct links and the result screen all enter by the same rule. */
export function levelAccess(
  list: readonly Endgame[],
  puzzle: Endgame,
  stars: ReadonlyMap<string, Stars>,
  practised: ReadonlySet<string>,
): 'level' | 'practice' | 'locked' {
  if (isOpen(list, stars, puzzle.id)) return 'level';
  return isMatePuzzle(puzzle) && practised.has(puzzle.id)
    ? 'practice'
    : 'locked';
}
