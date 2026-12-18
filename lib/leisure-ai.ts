import {
  leisureAfter,
  leisureKey,
  leisureRepetition,
  leisureCheck,
  leisureMoves,
  leisureRemaining,
  leisureTargets,
  canTake,
  type LeisurePosition,
  type LeisureMove,
} from './leisure';
import { moveBoard, type Piece, type Side } from './xiangqi';

const values = {
  flip: { k: 75, a: 57, e: 45, r: 34, h: 24, c: 39, p: 16 },
  hidden: { k: 500, a: 23, e: 26, r: 95, h: 47, c: 51, p: 15 },
};

// Use the same public material as the move picker. As in standard play,
// an evenly matched game has to last 40 plies before a draw is attractive.
export function leisureAcceptsDraw(
  pos: LeisurePosition,
  human: Side,
  ply: number,
) {
  const worth = values[pos.mode];
  const lead = leisureRemaining(pos).reduce(
    (sum, piece) =>
      !piece ? sum : sum + (piece.side === human ? -1 : 1) * worth[piece.kind],
    0,
  );
  if (!ply || !(lead <= -worth.h || (ply >= 40 && lead <= worth.p)))
    return false;
  if (pos.turn === human) return true;
  // A direct win must be certain without looking under the moving piece.
  // Capturing a covered target never affects the opponent's legal replies
  // in Jieqi, and is impossible in Banqi.
  return !leisureMoves(pos).some((move) => {
    const wins = (face: Piece | null) =>
      !leisureMoves(leisureAfter(pos, move, face)).length;
    return pos.down[move.from] ? pos.unseen.every(wins) : wins(null);
  });
}

// A starting square tells us how a covered piece moves, never its colour.
// Losing our own piece costs just as much as taking theirs gains.
function gain(pos: LeisurePosition, i: number) {
  const piece = pos.board[i];
  if (!piece) return 0;
  const worth = values[pos.mode];
  if (!pos.down[i]) return worth[piece.kind];
  return (
    pos.unseen.reduce(
      (v, p) => v + (p.side === pos.turn ? -1 : 1) * worth[p.kind],
      0,
    ) / Math.max(pos.unseen.length, 1)
  );
}

function distance(from: number, to: number, cols: number) {
  return (
    Math.abs((from % cols) - (to % cols)) +
    Math.abs(Math.floor(from / cols) - Math.floor(to / cols))
  );
}

// Prefer closing in to shuffling back and forth once the board opens up.
function pursuit(pos: LeisurePosition, { from, to }: LeisureMove) {
  const piece = pos.board[from];
  if (!piece || pos.board[to]) return 0;
  if (pos.mode === 'hidden') {
    const king = pos.board.findIndex(
      (p) => p?.kind === 'k' && p.side !== piece.side,
    );
    return (distance(from, king, 9) - distance(to, king, 9)) * 0.7;
  }
  // A Banqi cannon wants a line with one screen, not an adjacent enemy.
  if (piece.kind === 'c') {
    const board = moveBoard(pos.board, from, to);
    return leisureTargets({ ...pos, board }, to).some((i) => board[i]) ? 5 : 0;
  }
  let before = 12,
    after = 12;
  pos.board.forEach((p, i) => {
    if (!p || p.side === piece.side || !canTake(piece.kind, p.kind)) return;
    before = Math.min(before, distance(from, i, 4));
    after = Math.min(after, distance(to, i, 4));
  });
  return 4 * (before - after);
}

// Moves that change no face and take nothing; only these can repeat a position.
const quietMove = (pos: LeisurePosition, { from, to }: LeisureMove) =>
  from !== to && !pos.board[to] && !pos.down[from] && !pos.down[to];
const lost = (ruling: ReturnType<typeof leisureRepetition>, side: Side) =>
  !!ruling && ruling.winner !== 'draw' && ruling.winner !== side;
const RULED_OUT = -10000;

function replyScore(
  pos: LeisurePosition,
  move: LeisureMove,
  face: Piece | null,
  history: readonly string[],
) {
  const next = leisureAfter(pos, move, face);
  if (next.takeGeneralFrom !== null) return -values.hidden.k;
  const side = pos.turn!;
  const quiet = !face && quietMove(pos, move) && history.length > 0;
  const key = leisureKey(next);
  // Never check a third time into a loss by ruling (perpetual check).
  if (quiet && lost(leisureRepetition(history, key, side), side))
    return RULED_OUT;
  const replies = leisureMoves(next);
  if (!replies.length) return 10000;
  const seen = quiet ? [...history, key] : [];
  let loss = 0;
  for (const reply of replies) {
    if (reply.from !== reply.to && next.board[reply.to]) {
      loss = Math.max(loss, gain(next, reply.to));
    }
    // The ruling usually falls on the move that evades the check, so a
    // check that lets the other side complete the cycle loses as well.
    if (
      quiet &&
      quietMove(next, reply) &&
      lost(
        leisureRepetition(
          seen,
          leisureKey(leisureAfter(next, reply, null)),
          next.turn!,
        ),
        side,
      )
    )
      return RULED_OUT;
  }
  const check = leisureCheck(next, next.turn);
  // Break quiet shuttles without giving up a piece to do so. A reveal
  // or capture can never repeat a previous position. A check that only
  // repeats a position is no threat, so it earns nothing.
  const repeats = quiet && history.includes(key);
  return (check && !repeats ? 8 : 0) - loss * 0.94 - (repeats ? 9 : 0);
}

/** One reply deep. Average hypothetical reveals from the public inventory,
 * never from the shuffled board. Samples are shared across candidate moves. */
export function chooseLeisureMove(
  pos: LeisurePosition,
  random = Math.random,
  history: readonly string[] = [],
): LeisureMove | null {
  const moves = leisureMoves(pos);
  if (!pos.turn || !moves.length) return null;
  const flip = pos.mode === 'flip';
  if (pos.takeGeneralFrom !== null) {
    const win = moves.find(({ to }) => pos.board[to]?.kind === 'k');
    if (win) return win;
  }
  const pool = pos.unseen;
  const samples =
    flip || pool.length <= 3
      ? pool
      : Array.from(
          { length: 3 },
          () => pool[Math.floor(random() * pool.length)],
        );
  let best: LeisureMove | null = null;
  let high = -Infinity;
  for (const move of moves) {
    const { from, to } = move;
    let score = gain(pos, to) + pursuit(pos, move) + random() * 2.4;
    if (pos.down[from]) {
      score += flip ? 9 : 1;
      score +=
        samples.reduce(
          (sum, face) => sum + replyScore(pos, move, face, history),
          0,
        ) / samples.length;
    } else score += replyScore(pos, move, null, history);
    if (score > high) {
      best = move;
      high = score;
    }
  }
  return best;
}
