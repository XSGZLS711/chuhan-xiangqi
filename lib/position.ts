import { AppError, type ErrorCode } from './errors';
import {
  hasLegalMove,
  inCheck,
  initialBoard,
  opposite,
  type Board,
  type Kind,
  type Move,
  type Piece,
  type Side,
} from './xiangqi';

/** A position a game can start from: the pieces and the side to move. Pure, like the rules. */
export type Position = { board: Board; turn: Side };

export const START_FEN =
  'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1';

// FEN letters, as Fairy-Stockfish and most xiangqi programs write them; red in capitals.
const FEN_LETTER: Record<Kind, string> = {
  k: 'k',
  a: 'a',
  e: 'b',
  h: 'n',
  r: 'r',
  c: 'c',
  p: 'p',
};
// Read also the letters some programs use: e for the elephant, h for the horse.
const FEN_KIND: Record<string, Kind> = {
  k: 'k',
  a: 'a',
  b: 'e',
  e: 'e',
  n: 'h',
  h: 'h',
  r: 'r',
  c: 'c',
  p: 'p',
};

export function boardFen(board: Board, turn: Side): string {
  const rows: string[] = [];
  for (let row = 0; row < 10; row++) {
    let text = '',
      empty = 0;
    for (let col = 0; col < 9; col++) {
      const p = board[row * 9 + col];
      if (!p) {
        empty++;
        continue;
      }
      if (empty) text += empty;
      empty = 0;
      text +=
        p.side === 'red'
          ? FEN_LETTER[p.kind].toUpperCase()
          : FEN_LETTER[p.kind];
    }
    rows.push(text + (empty || ''));
  }
  return `${rows.join('/')} ${turn === 'red' ? 'w' : 'b'} - - 0 1`;
}

/** At most this many of each piece a side has. */
export const PIECE_LIMIT: Record<Kind, number> = {
  k: 1,
  a: 2,
  e: 2,
  h: 2,
  r: 2,
  c: 2,
  p: 5,
};

/** Whether a piece may stand on `square` at all: the general and the advisors keep to the
 * palace and its diagonals, the elephants to their seven points on their own bank, and a
 * soldier is never behind its starting rank, nor off its five files before the river. */
export function canStand(side: Side, kind: Kind, square: number): boolean {
  if (!Number.isInteger(square) || square < 0 || square > 89) return false;
  const col = square % 9,
    // Rows counted from the side's own back rank.
    row = side === 'red' ? 9 - Math.floor(square / 9) : Math.floor(square / 9);
  switch (kind) {
    case 'k':
      return col >= 3 && col <= 5 && row <= 2;
    case 'a':
      return (
        row <= 2 && col >= 3 && col <= 5 && (row === 1 ? col === 4 : col !== 4)
      );
    case 'e':
      return (
        (row === 0 || row === 4 ? col === 2 || col === 6 : false) ||
        (row === 2 && (col === 0 || col === 4 || col === 8))
      );
    case 'p':
      return row >= 3 && (row >= 5 || col % 2 === 0);
    default:
      return true;
  }
}

/** Piece ids keep the opening's (`red-h-1`) for a piece on its home point, so a set-up that
 * happens to be the opening plays like one; every other piece is named by its square. */
export function withIds(board: Board): Board {
  const home = new Map<string, number>();
  initialBoard().forEach((p, i) => p && home.set(p.id, i));
  return board.map((p, i) => {
    if (!p) return null;
    const id = `${p.side}-${p.kind}-${i % 9}`;
    return {
      side: p.side,
      kind: p.kind,
      id: home.get(id) === i ? id : `${p.side}-${p.kind}-s${i}`,
    };
  });
}

/** Why a position cannot be played from, or null when it can. */
export function positionProblem(board: Board, turn: Side): ErrorCode | null {
  const count = new Map<string, number>();
  for (let i = 0; i < 90; i++) {
    const p = board[i];
    if (!p) continue;
    if (!canStand(p.side, p.kind, i))
      return p.kind === 'k' ? 'position-kings' : 'position-place';
    const key = p.side + p.kind;
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  for (const side of ['red', 'black'] as Side[]) {
    if (count.get(side + 'k') !== 1) return 'position-kings';
    for (const kind of Object.keys(PIECE_LIMIT) as Kind[])
      if ((count.get(side + kind) ?? 0) > PIECE_LIMIT[kind])
        return 'position-count';
  }
  // The side that just moved cannot have left its general in check (the generals facing
  // each other included).
  if (inCheck(board, opposite(turn))) return 'position-check';
  if (!hasLegalMove(board, turn)) return 'position-over';
  return null;
}

/** A FEN (piece placement, then `w` or `b`; the rest is ignored) as a position to play from.
 * Throws an `AppError` saying what is wrong with it. */
export function parseFen(text: string): Position {
  const [placement, side = 'w'] = text.trim().split(/\s+/);
  const rows = placement?.split('/') ?? [];
  if (rows.length !== 10 || !/^[wrb]$/i.test(side))
    throw new AppError('fen-invalid');
  const board: Board = [];
  for (const row of rows) {
    let width = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) {
        const n = Number(ch);
        if (n < 1 || width + n > 9) throw new AppError('fen-invalid');
        for (let k = 0; k < n; k++) board.push(null);
        width += n;
        continue;
      }
      const kind = FEN_KIND[ch.toLowerCase()];
      if (!kind || width >= 9) throw new AppError('fen-invalid');
      board.push({
        side: ch === ch.toUpperCase() ? 'red' : 'black',
        kind,
        id: '',
      } satisfies Piece);
      width++;
    }
    if (width !== 9) throw new AppError('fen-invalid');
  }
  const turn: Side = side.toLowerCase() === 'b' ? 'black' : 'red';
  const problem = positionProblem(board, turn);
  if (problem) throw new AppError(problem);
  return { board: withIds(board), turn };
}

const sameBoard = (a: Board, b: Board) =>
  a.every((p, i) => p?.side === b[i]?.side && p?.kind === b[i]?.kind);
const OPENING = initialBoard();
/** The opening position, red to move. */
export const isOpening = ({ board, turn }: Position) =>
  turn === 'red' && sameBoard(board, OPENING);

/** Where a game started: the board before its first move, or the board now if none was played. */
export function startPosition(room: {
  board: Board;
  turn: Side;
  history: Pick<Move, 'before' | 'side'>[];
}): Position {
  const first = room.history[0];
  return first
    ? { board: first.before, turn: first.side }
    : { board: room.board, turn: room.turn };
}
