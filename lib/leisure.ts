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
  // A newly uncovered enemy that checks the player who moved it can take
  // that player's general on the very next turn.
  takeGeneralFrom: number | null;
  // Public inventory, in opening order, less every face seen (including captures).
  unseen: Piece[];
};
type Ending =
  | 'empty'
  | 'blocked'
  | 'mate'
  | 'general'
  // Drawn, or with a winner when one side checked throughout (perpetual check).
  // Older room pages know only this reason, so a ruling keeps it.
  | 'repeat'
  | 'quiet'
  | 'agreed'
  | 'resign';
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

/** Network seats are stable even when the first player flips black.
 * The human in the local rules is the first player in a friend game. */
export type LeisureView = Pick<LeisureGame, 'position' | 'last' | 'result'> & {
  first: Side | null;
  ply: number;
  // The two optional faces are colour and kind only. Older rooms omit the log.
  record?: [from: number, to: number, revealed?: string, taken?: string][];
};

export function leisureSide(first: Side | null, seat: Side) {
  return first && seat === 'black' ? opposite(first) : first;
}

export function undoPlies(ply: number, seat: Side) {
  const count = (ply % 2 === 1) === (seat === 'red') ? 1 : 2;
  return ply >= count ? count : 0;
}

// A fresh shuffle from the public inventory, also used for local trials.
export function leisureDeal(
  { down, unseen }: LeisurePosition,
  random = Math.random,
): Board {
  const pieces = [...unseen];
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pieces[i], pieces[j]] = [pieces[j], pieces[i]];
  }
  let index = 0;
  return down.map((covered) => (covered ? pieces[index++] : null));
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
  const human = flip ? null : 'red';
  const position: LeisurePosition = {
    mode,
    board,
    down,
    turn: human,
    unseen,
    takeGeneralFrom: null,
  };
  return {
    position,
    secrets: leisureDeal(position, random),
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
  const target = board[to];
  if (!piece || from === to) return false;
  if (target?.side === piece.side && !down[to]) return false;
  if (!down[from] && (piece.kind === 'a' || piece.kind === 'e')) {
    const dx = Math.abs((from % 9) - (to % 9)),
      dy = Math.abs(Math.floor(from / 9) - Math.floor(to / 9));
    return piece.kind === 'a'
      ? dx === 1 && dy === 1
      : dx === 2 && dy === 2 && !board[(from + to) / 2];
  }
  // In this variant either side can take a covered piece. Give the standard
  // movement rules an occupied, capturable target (a cannon needs its screen).
  if (target?.side === piece.side) {
    const view = board.slice();
    view[to] = { ...target, side: opposite(piece.side) };
    return pseudoLegal(view, from, to);
  }
  return pseudoLegal(board, from, to);
}

export function leisureCheck(pos: LeisurePosition, side: Side) {
  if (pos.mode === 'flip') return false;
  const king = pos.board.findIndex((p) => p?.side === side && p.kind === 'k');
  return (
    king >= 0 &&
    pos.board.some((p, i) => p && p.side !== side && attacks(pos, i, king))
  );
}

/** The general under attack and the pieces attacking it, for the board to draw: the side
 * to move's, or the one a newly uncovered piece may take on this turn. */
export function leisureThreat(pos: LeisurePosition) {
  if (pos.mode === 'flip' || !pos.turn) return null;
  const sides =
    pos.takeGeneralFrom === null ? [pos.turn] : [pos.turn, opposite(pos.turn)];
  for (const side of sides) {
    const king = pos.board.findIndex((p) => p?.side === side && p.kind === 'k');
    const from = pos.board.flatMap((p, i) =>
      king >= 0 && p && p.side !== side && attacks(pos, i, king) ? [i] : [],
    );
    if (from.length) return { side, king, from };
  }
  return null;
}

function safeLanding(
  pos: LeisurePosition,
  from: number,
  to: number,
  side: Side,
) {
  return !leisureCheck({ ...pos, board: moveBoard(pos.board, from, to) }, side);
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
    if (!attacks(pos, from, to)) return;
    if (target?.kind === 'k') {
      if (from === pos.takeGeneralFrom) moves.push(to);
      return;
    }
    // Judge the move before looking under the piece. A known check or
    // facing generals still forbids the move, regardless of the hidden face.
    if (safeLanding(pos, from, to, piece.side)) moves.push(to);
  });
  return moves;
}

// A face-down tile may be all that remains of a side, but the final
// capture still ends the game if every remaining tile is the victor's.
function eliminated({ mode, turn, board, unseen }: LeisurePosition) {
  if (mode === 'hidden')
    return !board.some((p) => p?.side === turn && p.kind === 'k');
  return (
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

// Starting roles are placeholders. Count each real piece still in play
// exactly once, without disclosing where any unseen piece is lying.
export function leisureRemaining(pos: LeisurePosition): Board {
  return [...pos.unseen, ...pos.board.filter((p, i) => p && !pos.down[i])];
}

// Ends the key of a position whose side to move stands in check. Equal
// positions always agree on it, so it never splits a repetition.
const CHECKED = ':+';
export function leisureKey(pos: LeisurePosition) {
  return (
    (pos.turn ? positionKey(pos.board, pos.turn) : 'start') +
    ':' +
    pos.down.map(Number).join('') +
    (pos.takeGeneralFrom === null ? '' : ':' + pos.takeGeneralFrom) +
    (pos.turn && leisureCheck(pos, pos.turn) ? CHECKED : '')
  );
}

/** The ruling when `mover` reaches `key` for the third time, given the keys of
 * every position since the last capture or flip, or null before then. As in
 * xiangqi (Competition Rules 2011, 25.1), a side that checked on every move of
 * the cycle loses unless the other side did too. Anything else is a draw. */
export function leisureRepetition(
  history: readonly string[],
  key: string,
  mover: Side,
): LeisureGame['result'] {
  const seen = history.flatMap((k, i) => (k === key ? [i] : []));
  if (seen.length < 2) return null;
  // Every later position was reached by one move, the last by `mover`.
  const reached = [...history.slice(seen[seen.length - 2] + 1), key];
  const checking = (side: Side) => {
    const own = reached.filter(
      (_, i) =>
        ((reached.length - 1 - i) % 2 === 0 ? mover : opposite(mover)) === side,
    );
    return own.length > 0 && own.every((k) => k.endsWith(CHECKED));
  };
  const red = checking('red');
  if (red !== checking('black'))
    return { winner: red ? 'black' : 'red', reason: 'repeat' };
  return { winner: 'draw', reason: 'repeat' };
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
  const next = {
    ...pos,
    board,
    down,
    unseen,
    turn: opposite(pos.turn ?? board[to]!.side),
    takeGeneralFrom: null as number | null,
  };
  if (pos.mode === 'hidden' && face && face.side !== pos.turn) {
    const king = board.findIndex((p) => p?.kind === 'k' && p.side === pos.turn);
    // The uncovered attacker may itself be pinned in front of its general.
    if (
      king >= 0 &&
      attacks(next, to, king) &&
      safeLanding(next, to, king, face.side)
    )
      next.takeGeneralFrom = to;
  }
  return next;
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
  const repeated =
    quiet && pos.turn ? leisureRepetition(game.history, key, pos.turn) : null;
  if (eliminated(next)) {
    result = {
      winner: opposite(next.turn),
      reason: pos.mode === 'flip' ? 'empty' : 'general',
    };
  } else if (!next.board.some((_, i) => leisureTargets(next, i).length)) {
    result = {
      winner: opposite(next.turn),
      reason: leisureCheck(next, next.turn) ? 'mate' : 'blocked',
    };
  } else if (repeated) {
    result = repeated;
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
