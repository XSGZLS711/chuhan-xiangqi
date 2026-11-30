import data from './endgames.json';
import type { PatternId } from './patterns';
import type { Side } from './xiangqi';

/** One 残局练习 puzzle: red to move, mate within `mate` moves against the AI's best defence.
 * `solution` is the engine's main line, both sides' moves as engine squares; `pattern` names
 * the classic mate it ends in, when it is one. Every entry is checked by
 * `tests/endgames.test.ts`: the engine finds exactly this mate, no shorter one, and our own
 * rules call the end of the line mate. */
export type Endgame = {
  id: string;
  fen: string;
  mate: number;
  solution: string[];
  pattern?: PatternId;
};

/** The library, easiest first: a static file, no server behind it. */
export const ENDGAMES: readonly Endgame[] = data as Endgame[];
/** Every puzzle starts with red to move. */
export const ENDGAME_SIDE: Side = 'red';
export const findEndgame = (id: string | null) =>
  ENDGAMES.find((puzzle) => puzzle.id === id) ?? null;
/** The puzzle after `id`, or the first again after the last. */
export function nextEndgame(id: string): Endgame {
  const at = ENDGAMES.findIndex((puzzle) => puzzle.id === id);
  return ENDGAMES[(at + 1) % ENDGAMES.length];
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
