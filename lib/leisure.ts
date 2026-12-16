import {
  initialBoard,
  moveBoard,
  opposite,
  positionKey,
  pseudoLegal,
  type Board,
  type Kind,
  type Piece,
  type Side,
} from './xiangqi';

export type LeisureMode = 'flip' | 'hidden';
// A turn-in-place flips a tile. Every other action moves from one square to another.
export type LeisureMove = { from: number; to: number };

/** A covered square has no colour in Banqi. In Jieqi it shows the piece
 * whose movement it borrows. The computer only receives this public view. */
export type LeisurePosition = {
  mode: LeisureMode;
  board: Board;
  down: boolean[];
  turn: Side | null;
  // Public inventory, in opening order, less every face seen (including captures).
  unseen: Piece[];
};
type Ending = 'empty' | 'blocked' | 'mate' | 'repeat' | 'quiet' | 'resign';
export type LeisureGame = {
  position: LeisurePosition;
  secrets: Board;
  human: Side | null;
  quiet: number;
  history: string[];
  last:
    | (LeisureMove & {
        captured: Piece | null;
        revealed: boolean;
        tookHidden: boolean;
      })
    | null;
  result: { winner: Side | 'draw'; reason: Ending } | null;
};

function shuffle(pieces: Piece[], random: () => number) {
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  return pieces;
}

export function newLeisure(
  mode: LeisureMode,
  random = Math.random,
): LeisureGame {
  const opening = initialBoard();
  const flip = mode === 'flip';
  const unseen = opening.filter(
    (piece): piece is Piece => !!piece && (flip || piece.kind !== 'k'),
  );
  const board: Board = flip ? Array(32).fill(null) : opening;
  const down = board.map((p) => flip || (!!p && p.kind !== 'k'));
  const secrets: Board = Array(board.length).fill(null);
  if (flip)
    shuffle([...unseen], random).forEach((piece, i) => {
      secrets[i] = piece;
    });
  else
    for (const side of ['black', 'red'] as const) {
      const bag = shuffle(
        unseen.filter((p) => p.side === side),
        random,
      );
      board.forEach((piece, i) => {
        if (down[i] && piece?.side === side) secrets[i] = bag.pop()!;
      });
    }
  const human = flip ? null : 'red';
  const position: LeisurePosition = { mode, board, down, turn: human, unseen };
  return {
    position,
    secrets,
    human,
    quiet: 0,
    history: [leisureKey(position)],
    last: null,
    result: null,
  };
}

export const ranks: Kind[] = ['k', 'a', 'e', 'r', 'h', 'c', 'p'];
export function canTake(attacker: Kind, victim: Kind) {
  if (attacker === 'c' || (attacker === 'p' && victim === 'k')) return true;
  if (attacker === 'k' && victim === 'p') return false;
  return ranks.indexOf(attacker) <= ranks.indexOf(victim);
}

function banqiTargets(
  { board, down }: LeisurePosition,
  from: number,
  piece: Piece,
) {
  const moves: number[] = [];
  for (const step of [-4, 4, -1, 1]) {
    let screen = false;
    for (let i = from + step; i >= 0 && i < 32; i += step) {
      if (Math.abs(step) === 1 && Math.floor(i / 4) !== Math.floor(from / 4))
        break;
      const target = board[i];
      if (!target && !down[i]) {
        if (i === from + step) moves.push(i);
      } else if (piece.kind === 'c' && !screen) {
        screen = true;
      } else {
        if (
          target &&
          target.side !== piece.side &&
          canTake(piece.kind, target.kind)
        )
          moves.push(i);
        break;
      }
      if (piece.kind !== 'c') break;
    }
  }
  return moves;
}

// Only revealed advisors and elephants can leave their usual boundaries.
function attacks({ board, down }: LeisurePosition, from: number, to: number) {
  const piece = board[from];
  if (!piece || board[to]?.side === piece.side) return false;
  if (!down[from] && (piece.kind === 'a' || piece.kind === 'e')) {
    const dx = Math.abs((from % 9) - (to % 9)),
      dy = Math.abs(Math.floor(from / 9) - Math.floor(to / 9));
    return piece.kind === 'a'
      ? dx === 1 && dy === 1
      : dx === 2 && dy === 2 && !board[(from + to) / 2];
  }
  return pseudoLegal(board, from, to);
}

export function leisureCheck(pos: LeisurePosition, side: Side) {
  if (pos.mode === 'flip') return false;
  const king = pos.board.findIndex((p) => p?.side === side && p.kind === 'k');
  return (
    king < 0 ||
    pos.board.some((p, i) => p && p.side !== side && attacks(pos, i, king))
  );
}

export function leisureTargets(pos: LeisurePosition, from: number): number[] {
  const { board, down, mode, turn } = pos;
  if (!Number.isInteger(from) || from < 0 || from >= board.length) return [];
  if (mode === 'flip' && down[from]) return [from];
  const piece = board[from];
  if (!piece || piece.side !== turn) return [];
  if (mode === 'flip') return banqiTargets(pos, from, piece);
  const moves: number[] = [];
  board.forEach((target, to) => {
    if (target?.kind === 'k' || !attacks(pos, from, to)) return;
    // Only opposing pieces attack our king. The identity we reveal at the
    // destination cannot affect whether our king is left in check.
    if (
      !leisureCheck({ ...pos, board: moveBoard(board, from, to) }, piece.side)
    )
      moves.push(to);
  });
  return moves;
}

// A face-down tile may be all that remains of a side, but the final
// capture still ends the game if every remaining tile is the victor's.
function eliminated({ mode, turn, board, unseen }: LeisurePosition) {
  return (
    mode === 'flip' &&
    turn !== null &&
    !board.some((p) => p?.side === turn) &&
    !unseen.some((p) => p.side === turn)
  );
}

export function leisureMoves(pos: LeisurePosition) {
  const moves: LeisureMove[] = [];
  if (eliminated(pos)) return moves;
  pos.board.forEach((_, from) => {
    for (const to of leisureTargets(pos, from)) moves.push({ from, to });
  });
  return moves;
}

export function leisureKey(pos: LeisurePosition) {
  return (
    (pos.turn ? positionKey(pos.board, pos.turn) : 'start') +
    ':' +
    pos.down.map(Number).join('')
  );
}

/** Apply a legal move with either the real face or a hypothetical face for analysis. */
export function leisureAfter(
  pos: LeisurePosition,
  { from, to }: LeisureMove,
  face: Piece | null,
) {
  const board = moveBoard(pos.board, from, to);
  if (face) board[to] = face;
  const down = pos.down.slice();
  down[from] = down[to] = false;
  const unseen = face ? pos.unseen.filter((p) => p.id !== face.id) : pos.unseen;
  return {
    ...pos,
    board,
    down,
    unseen,
    turn: opposite(pos.turn ?? board[to]!.side),
  };
}

export function playLeisure(game: LeisureGame, move: LeisureMove): LeisureGame {
  const { position: pos } = game;
  const { from, to } = move;
  if (game.result || !leisureTargets(pos, from).includes(to)) return game;
  const secrets = game.secrets.slice();
  const face = secrets[from];
  const tookHidden = from !== to && pos.down[to];
  const captured = from === to ? null : (secrets[to] ?? pos.board[to]);
  secrets[from] = secrets[to] = null;
  const next = leisureAfter(pos, move, face);
  if (tookHidden)
    next.unseen = next.unseen.filter((p) => p.id !== captured?.id);
  const quiet = captured || from === to ? 0 : game.quiet + 1;
  const key = leisureKey(next);
  const history = quiet === 0 ? [key] : [...game.history, key];
  let result: LeisureGame['result'] = null;
  const empty = eliminated(next);
  if (empty || !next.board.some((_, i) => leisureTargets(next, i).length)) {
    result = {
      winner: opposite(next.turn),
      reason: empty
        ? 'empty'
        : leisureCheck(next, next.turn)
          ? 'mate'
          : 'blocked',
    };
  } else if (history.filter((k) => k === key).length >= 3) {
    result = { winner: 'draw', reason: 'repeat' };
  } else if (quiet >= (pos.mode === 'flip' ? 60 : 120)) {
    result = { winner: 'draw', reason: 'quiet' };
  }
  return {
    position: next,
    secrets,
    history,
    quiet,
    human: game.human ?? face!.side,
    last: { from, to, captured, revealed: !!face, tookHidden },
    result,
  };
}

export function resignLeisure(game: LeisureGame): LeisureGame {
  if (!game.human || game.result) return game;
  return {
    ...game,
    result: { winner: opposite(game.human), reason: 'resign' },
  };
}
