import type { PatternId } from './patterns';
import type { Side } from './xiangqi';

/** The two parts of 残局练习: short mates to learn the patterns on (`basic`, from the MIT
 * xiangqi-lan project) and the won compositions of the Ming and Qing manuals (`classic`,
 * gathered by the GPL-3.0 canju12 project; the positions themselves are centuries old). */
export type EndgameSet = 'basic' | 'classic';
/** The manual a classic composition comes from, when the source names it. */
export type EndgameBook = 'shiqing' | 'mengru';

/** One 残局练习 puzzle: red to move, a win within `mate` moves against the AI's best defence.
 * `solution` is the engine's main line, both sides' moves as engine squares; `name` is the
 * title the source gives it (Chinese); `pattern` names the classic mate it ends in, when it
 * is one; `number` is its place in the library, from 1. Every entry is checked by
 * `tests/endgames.test.ts`: our own rules end the line in a win, and the engine finds that
 * mate and no shorter one. */
export type Endgame = {
  id: string;
  fen: string;
  mate: number;
  solution: string[];
  set: EndgameSet;
  name: string;
  book?: EndgameBook;
  pattern?: PatternId;
  number: number;
};
/** An entry as `endgames.json` stores it: the solution as one string. */
export type StoredEndgame = Omit<Endgame, 'solution' | 'number'> & {
  solution: string;
};

export const ENDGAME_SETS: readonly EndgameSet[] = ['basic', 'classic'];
/** Every puzzle starts with red to move. */
export const ENDGAME_SIDE: Side = 'red';

/** The library in its order, the basic set first, each set easiest first. */
export function readEndgames(stored: readonly StoredEndgame[]): Endgame[] {
  return stored.map((puzzle, i) => ({
    ...puzzle,
    solution: puzzle.solution.split(' '),
    number: i + 1,
  }));
}
// The library is a static file of its own, fetched the first time a page asks for it.
let library: Promise<readonly Endgame[]> | null = null;
export function loadEndgames(): Promise<readonly Endgame[]> {
  library ??= import('./endgames.json').then((data) =>
    readEndgames(data.default as StoredEndgame[]),
  );
  return library;
}
export const findEndgame = (list: readonly Endgame[], id: string | null) =>
  list.find((puzzle) => puzzle.id === id) ?? null;
/** The puzzle after `id`, or the first again after the last. */
export function nextEndgame(list: readonly Endgame[], id: string): Endgame {
  const at = list.findIndex((puzzle) => puzzle.id === id);
  return list[(at + 1) % list.length];
}

/** Where a puzzle stands: `played` moves of the solver so far, and the game's result. */
export type EndgameState = 'playing' | 'solved' | 'failed';
export function endgameState(
  puzzle: Pick<Endgame, 'mate'>,
  played: number,
  result: { winner: Side | 'draw' } | null,
): EndgameState {
  if (result)
    return result.winner === ENDGAME_SIDE
      ? played <= puzzle.mate
        ? 'solved'
        : 'failed'
      : 'failed';
  return played >= puzzle.mate ? 'failed' : 'playing';
}

// Solved puzzles are remembered on this device only, a convenience: losing them loses nothing.
export const SOLVED_KEY = 'chuhan-endgames-solved';
export function readSolved(
  storage: Pick<Storage, 'getItem'> | null,
): Set<string> {
  try {
    const value: unknown = JSON.parse(storage?.getItem(SOLVED_KEY) ?? '[]');
    return new Set(
      Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [],
    );
  } catch {
    return new Set();
  }
}
export function saveSolved(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  id: string,
) {
  try {
    const solved = readSolved(storage);
    solved.add(id);
    storage?.setItem(SOLVED_KEY, JSON.stringify([...solved]));
  } catch {
    /* Storage may be full or blocked; the puzzle still counts on screen. */
  }
}
