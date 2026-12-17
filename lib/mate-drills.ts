import { engineMove, squareToEngine } from './ai-game';
import { isOpen, type Endgame, type Stars } from './endgames';
import { MATE_PATTERNS, matePattern } from './patterns';
import { parseFen } from './position';
import { moveBoard, type Board } from './xiangqi';

export type MateId = (typeof MATE_PATTERNS)[number];
export type MatePuzzle = Endgame & { pattern: MateId };
/** How long a mate the drill asks for: any, 1–3, 4–6 or 7 and more moves. */
export const MATE_BANDS = [0, 1, 2, 3] as const;
export type MateBand = (typeof MATE_BANDS)[number];
export type MateDrill = { fromMap: boolean; band: MateBand };

export function inBand(mate: number, band: MateBand) {
  return !band || (band === 3 ? mate >= 7 : Math.ceil(mate / 3) === band);
}

/** `?band=`; anything else (an older `?length=` link too) is every length. */
export function parseBand(value: string | null): MateBand {
  return MATE_BANDS.find((band) => String(band) === value) ?? 0;
}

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
  band: MateBand,
) {
  return library.filter(
    (p): p is MatePuzzle =>
      isMatePuzzle(p) && p.pattern === pattern && inBand(p.mate, band),
  );
}

/** The drill moves on to the next puzzle not yet lit, after `current` and round again,
 * and only when every one is lit to the one after it. */
export function nextUnlit<T extends Endgame>(
  series: readonly T[],
  lit: ReadonlySet<string>,
  current?: T,
): T | undefined {
  const at = current ? series.indexOf(current) : -1;
  const order = [...series.slice(at + 1), ...series.slice(0, at + 1)];
  return (
    order.find((p) => p !== current && !lit.has(p.id)) ??
    (current ? series[at + 1] : series[0])
  );
}

export function mateQuery(puzzle: Endgame, band: MateBand) {
  return (
    'mate=' + encodeURIComponent(puzzle.id) + (band ? '&band=' + band : '')
  );
}

/** The picture of each mate on the practice page: where one short puzzle of the library
 * ends. Each is drawn as the top half of the board, so the mating pieces sit there. */
export const MATE_FIGURES: Record<MateId, string> = {
  'horse-cannon': 'b-8752d9',
  'crouching-horse': 'b-f41f45',
  'double-cannon': 'b-6534da',
  'iron-bolt': 'b-cee248',
  'corner-horse': 'b-c23659',
  'double-chariot': 'b-58863b',
  smothered: 'c-b3dde8',
};

/** The board after the puzzle's whole solution, and its last move. */
export function solvedPosition(puzzle: Endgame) {
  let { board } = parseFen(puzzle.fen);
  let last: [number, number] | undefined;
  for (const token of puzzle.solution) {
    const move = engineMove(token);
    if (!move) break;
    board = moveBoard(board, move.from, move.to);
    last = [move.from, move.to];
  }
  return { board, last };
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
