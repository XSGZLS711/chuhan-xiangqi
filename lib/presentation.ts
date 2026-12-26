import { reasonText, sideName, t, type Locale, type MessageKey } from './i18n';
import { REASON } from './tokens';
import type { LeisureGame } from './leisure';
import {
  hasLegalMove,
  inCheck,
  initialBoard,
  moveBoard,
  opposite,
  type Board,
  type Kind,
  type Piece,
  type Result,
  type Side,
} from './xiangqi';
import { clockView, type PublicRoom, type Room } from './game';
import { movePattern, type PatternId } from './patterns';

/** Shared with the board and the patterns: kept here so existing imports keep working. */
export { checkLines } from './patterns';

/** Names one ending of a game in `id`, for the result screen (null while it is in play).
 * Every move and take-back moves `turnAt`, so a game taken back and ended again, the same
 * way and at the same length (a second agreed draw after 再蒸一下), is a new ending. */
export function endingKey(
  id: string,
  room: Pick<Room, 'round' | 'history' | 'turnAt' | 'result'>,
): string | null {
  const { round, history, turnAt, result } = room;
  return result
    ? `${id}:${round}:${history.length}:${turnAt}:${result.reason}`
    : null;
}

const pieces = (board: Board) =>
  board.filter((piece): piece is Piece => !!piece);
const originalPieces = pieces(initialBoard());
const captureOrder: Kind[] = ['r', 'h', 'c', 'e', 'a', 'p', 'k'];
export type CaptureGroup = { piece: Piece; count: number };
/** The pieces `side` has taken: those of the other side on `start` (the opening unless the
 * game began from a set-up position) that are no longer on `board`. */
export function capturedBy(
  board: Board,
  side: Side,
  start?: Board,
): CaptureGroup[] {
  const remaining = new Set(
    board.flatMap((piece) => (piece ? [piece.id] : [])),
  );
  const missing = (start ? pieces(start) : originalPieces).filter(
    (piece) => piece.side === opposite(side) && !remaining.has(piece.id),
  );
  return captureOrder.flatMap((kind) => {
    const group = missing.filter((piece) => piece.kind === kind);
    return group.length ? [{ piece: group[0], count: group.length }] : [];
  });
}

/** Identity of every piece on every square; equal boards compare equal across polls. */
export function boardSignature(board: Board): string {
  return board.map((piece) => piece?.id ?? '').join('|');
}

/** How far from a point, in squares, a tap may land and still be taken for it: a little
 *  over one, so even the middle of the square beside it reaches it. */
export const TAP_REACH = 1.05;
/**
 * The square a tap on the board means. `at` is where the finger or pointer came down,
 * in squares as the viewer sees the board (point x, y sits at file x, rank y from the
 * top left); a key press names its square exactly and never comes here. The nearest
 * point is what was touched, so the whole square around a point answers for it, and
 * a tap off the grid answers for the edge point. A tap that means nothing there is
 * taken for what it most likely meant, within `TAP_REACH`: with a piece lifted
 * (`targets` are its legal moves, shown or not), one that misses every reachable point
 * and lands on none of the mover's own pieces goes to the nearest reachable point,
 * so a slightly wide tap still plays the move; failing that, one that misses the
 * mover's pieces (`mover` is the side to move) picks up the nearest of them.
 */
export function tapSquare(
  board: Board,
  at: { x: number; y: number },
  selected: number | null,
  targets: readonly number[],
  flipped = false,
  mover: Side | null = null,
): number {
  const file = Math.min(8, Math.max(0, Math.round(at.x))),
    rank = Math.min(9, Math.max(0, Math.round(at.y))),
    view = rank * 9 + file,
    touched = flipped ? 89 - view : view,
    side = (selected === null ? null : board[selected]?.side) ?? mover;
  if (!side || targets.includes(touched) || board[touched]?.side === side)
    return touched;
  const nearest = (squares: number[]) => {
    let best: number | null = null,
      reach = TAP_REACH;
    for (const square of squares) {
      const v = flipped ? 89 - square : square,
        distance = Math.hypot(at.x - (v % 9), at.y - Math.floor(v / 9));
      if (distance <= reach) {
        best = square;
        reach = distance;
      }
    }
    return best;
  };
  const own = board.flatMap((piece, square) =>
    piece?.side === side ? [square] : [],
  );
  return (
    (selected === null ? null : nearest([...targets])) ??
    nearest(own) ??
    touched
  );
}

export type BoardTransition = {
  piece: Piece;
  from: number;
  to: number;
  captured: Piece | null;
  /** A piece restored by undoing a capture; it reappears on `from`. */
  revived: Piece | null;
};
export function boardTransition(
  before: Board,
  after: Board,
): BoardTransition | null {
  const old = new Map(
    before.flatMap((piece, index) =>
      piece ? [[piece.id, index] as const] : [],
    ),
  );
  const now = new Set(after.flatMap((piece) => (piece ? [piece.id] : [])));
  const appeared = after.filter(
    (piece): piece is Piece => !!piece && !old.has(piece.id),
  );
  const changes = after.flatMap((piece, to) => {
    if (!piece || !old.has(piece.id) || old.get(piece.id) === to) return [];
    return [{ piece, from: old.get(piece.id)!, to }];
  });
  // A jump in the replay or a reconnect may contain many moves. Don't invent a capture.
  if (changes.length !== 1) return null;
  const move = changes[0];
  const removed = before.filter(
    (piece): piece is Piece => !!piece && !now.has(piece.id),
  );
  if (removed.length > 1 || appeared.length > 1) return null;
  if (removed.length && appeared.length) return null;
  const captured = before[move.to];
  if (
    removed.length &&
    (!captured ||
      removed[0].id !== captured.id ||
      captured.side === move.piece.side)
  )
    return null;
  return {
    ...move,
    captured: removed.length ? captured : null,
    revived: appeared[0] ?? null,
  };
}

/** One look at a game, as `gameStep` compares two of them. Rooms are sent whole for chat,
 * presence and acknowledgements too, so a frame says what the board holds, never which
 * object it came in. */
export type GameFrame = {
  /** Names the game: another room, round or view of the board is another game. */
  game: string;
  /** What the board holds, equal for every copy of it (`boardSignature`, `leisureKey`). */
  key: string;
  /** Moves played so far, where the frame knows it. */
  ply?: number;
  /** Counts every change to the room, one action at a time, where the frame knows it. */
  version?: number;
  over?: boolean;
  /** The key the board had `back` moves before this one, or null where the record does not
   * show it. */
  earlier?: (back: number) => string | null;
};

/** What a new frame shows compared with the one already shown:
 * - `new`: the first look at a game, or another game (a rematch, another view): nothing to replay.
 * - `same`: every square as it was (chat, presence, an offer, a copy of the same room). What is
 *   moving or flying goes on. The game may still have `ended` (a resignation) or `reopened`.
 * - `forward`: `plies` moves on from the board shown, by the record.
 * - `back`: fewer moves than the board shown: a takeback.
 * - `jump`: any other change, such as moves missed while away after a takeback; nothing is
 *   played as if it had just happened. */
export type GameStep = {
  kind: 'new' | 'same' | 'forward' | 'back' | 'jump';
  /** Moves played since the frame shown (negative for a takeback), 0 where either frame does
   * not count them. */
  plies: number;
  /** The game ended on this step. */
  ended: boolean;
  /** A result went away: a takeback after the end, or play resumed. */
  reopened: boolean;
};

/** Says once, for the board, its sounds, stamps and flights alike, whether a frame of a game
 * brings a new move. Every component that reacts to a move asks this instead of comparing
 * room objects, move counts or versions of its own. */
export function gameStep(
  previous: GameFrame | null | undefined,
  next: GameFrame,
): GameStep {
  if (!previous || previous.game !== next.game)
    return { kind: 'new', plies: 0, ended: false, reopened: false };
  const plies =
    previous.ply === undefined || next.ply === undefined
      ? 0
      : next.ply - previous.ply;
  const step = (kind: GameStep['kind']): GameStep => ({
    kind,
    plies,
    ended: !previous.over && !!next.over,
    reopened: !!previous.over && !next.over,
  });
  if (plies < 0) return step('back');
  if (plies === 0) return step(previous.key === next.key ? 'same' : 'jump');
  // The server stores one action per version, so the very next version one move on is that
  // move, played on the board shown. Anything else asks the record.
  const consecutive =
    plies === 1 &&
    previous.version !== undefined &&
    next.version === previous.version + 1;
  return step(
    consecutive || next.earlier?.(plies) === previous.key ? 'forward' : 'jump',
  );
}

/** The slice of a room the sound and effect feedback depends on. */
export type FeedbackRoom = Pick<
  PublicRoom,
  'id' | 'round' | 'version' | 'history' | 'result' | 'turn' | 'board'
>;

/** A standard room (a friend room or an AI game) as `gameStep` compares it. Every move keeps
 * the board before it, so the record always shows where a move started from. */
export function roomFrame(room: FeedbackRoom): GameFrame {
  const { history } = room;
  return {
    game: `${room.id}:${room.round}`,
    key: boardSignature(room.board),
    ply: history.length,
    version: room.version,
    over: !!room.result,
    earlier: (back) => {
      const before = back > 0 ? history[history.length - back]?.before : null;
      return before ? boardSignature(before) : null;
    },
  };
}

export const LOW_CLOCK_MS = 30_000;
/** The ring round the avatar of the side to move turns red and beats from here. */
export const TURN_RING_LOW_MS = 10_000;

/** The ring round the avatar of `side` while it is to move in a friend room: how much is
 * left of what it fills, the move time if the room has one, else byoyomi once the game time
 * is gone, else the game time; `low` in its last ten seconds. What is left counts the
 * turn's real deadline, so a move time outlasting the game time still runs out with it.
 * Null when the room has no clock: the ring then circles. */
export function turnRing(
  room: Parameters<typeof clockView>[0],
  side: Side,
  now: number,
): { fraction: number; low: boolean } | null {
  const clock = clockView(room, side, now);
  if (!clock) return null;
  const whole =
    clock.extra?.kind === 'step'
      ? (room.clockMoveLimit ?? 0) * 1000
      : clock.extra?.kind === 'byoyomi' && !clock.main
        ? (room.clockByoyomi ?? 0) * 1000
        : room.clockMinutes * 60_000;
  return {
    fraction: whole ? Math.min(1, clock.left / whole) : 0,
    low: clock.left <= TURN_RING_LOW_MS,
  };
}

export type SoundKind =
  | 'select'
  | 'deal'
  | 'pattern'
  | 'move'
  | 'capture'
  | 'undo'
  | 'check'
  | 'mate'
  | 'result';
/** What a stamp says, as dictionary keys plus the side and reason it names. The overlay turns
 * it into words in the viewer's language when it draws, so switching language mid-stamp works. */
export type StampText = {
  title: MessageKey;
  detail: MessageKey;
  side?: Side;
  reason?: string;
  /** A named mate (lib/patterns.ts): its name becomes the stamp's word, under 绝杀. */
  pattern?: PatternId;
};
export type BoardEffect = {
  id: string;
  kind: 'capture' | 'check' | 'mate' | 'result';
  /** The Chinese words, kept for callers that read them; display with `stampWords`. */
  title: string;
  detail: string;
  side?: Side;
  analysis?: boolean;
  text: StampText;
};
export function stampWords(
  locale: Locale,
  effect: Pick<BoardEffect, 'text' | 'analysis'>,
): { title: string; detail: string; word: string; kicker: string } {
  const { text } = effect;
  const title = t(locale, text.title);
  return {
    title,
    word: text.pattern
      ? t(locale, `pattern.${text.pattern}` as MessageKey)
      : text.title === 'stamp.check'
        ? t(locale, 'stamp.check.word')
        : title,
    // A named mate keeps 绝杀 as a small seal above its name.
    kicker: text.pattern ? title : '',
    detail:
      (effect.analysis ? t(locale, 'stamp.exploring') : '') +
      t(locale, text.detail, {
        side: text.side ? sideName(locale, text.side) : '',
        reason: text.reason ? reasonText(locale, text.reason) : '',
      }),
  };
}
function stamp(
  base: Omit<BoardEffect, 'title' | 'detail'>,
  locale: Locale = 'zh',
): BoardEffect {
  const { title, detail } = stampWords(locale, base);
  return { ...base, title, detail };
}
export const STAMP_TIMING = {
  delayMs: 250,
  enterMs: 150,
  fadeMs: 400,
  /** The most a slow landing (a cannon's vault) holds the stamp back. */
  lateMs: 220,
};
/** The stamp lands with the blow: its usual delay, or just before a later landing. */
export const stampDelay = (landMs: number) =>
  Math.min(
    STAMP_TIMING.delayMs + STAMP_TIMING.lateMs,
    Math.max(STAMP_TIMING.delayMs, landMs - 20),
  );
/** Visible lifetime, after the stamp's delayed entrance. */
export const stampDuration = (kind: BoardEffect['kind']) =>
  kind === 'mate' || kind === 'result' ? 1600 : 1400;
/** Includes the entrance delay, so cleanup cannot cut the fade short. */
export const effectDuration = (kind: BoardEffect['kind']) =>
  STAMP_TIMING.delayMs + STAMP_TIMING.lateMs + stampDuration(kind);
export function captureEffect(
  id: string,
  side: Side,
  analysis = false,
  locale: Locale = 'zh',
): BoardEffect {
  return stamp(
    {
      id,
      kind: 'capture',
      side,
      analysis,
      text: { title: 'stamp.capture', detail: 'stamp.capture.detail', side },
    },
    locale,
  );
}
/** 将军: the checking side's stamp, which says who must answer. */
export function checkEffect(
  id: string,
  by: Side,
  analysis?: boolean,
): BoardEffect {
  return stamp({
    id,
    kind: 'check',
    side: by,
    ...(analysis ? { analysis } : null),
    text: {
      title: 'stamp.check',
      detail: 'stamp.check.detail',
      side: opposite(by),
    },
  });
}
function resultTitle(result: Result): MessageKey {
  if (result.reason === REASON.mate) return 'stamp.mate';
  if (result.winner === 'draw') return 'stamp.draw';
  if (
    result.reason === REASON.resigned.red ||
    result.reason === REASON.resigned.black
  )
    return 'stamp.resigned';
  if (result.reason === REASON.stalemate) return 'stamp.stalemate';
  if (result.reason === REASON.timeout) return 'stamp.timeout';
  if (result.reason === REASON.perpetual) return 'stamp.perpetual';
  if (result.reason === REASON.chase) return 'stamp.chase';
  if (result.reason === REASON.kill) return 'stamp.kill';
  return 'stamp.over';
}
export function resultEffect(
  result: Result,
  id: string,
  analysis = false,
  locale: Locale = 'zh',
  pattern?: PatternId,
): BoardEffect {
  const mate = result.reason === REASON.mate;
  // Name how the game ended, not who won: both players and spectators see this stamp.
  return stamp(
    {
      id,
      kind: mate ? 'mate' : 'result',
      side: result.winner === 'draw' ? undefined : result.winner,
      analysis,
      text: {
        title: resultTitle(result),
        detail:
          result.winner === 'draw' ? 'result.reasonOnly' : 'result.withReason',
        side: result.winner === 'draw' ? undefined : result.winner,
        reason: result.reason,
        ...(mate && pattern ? { pattern } : {}),
      },
    },
    locale,
  );
}

/** The big brush stroke also marks a final capture, but taking the last
 * tile in Banqi does not turn its label into a general's checkmate. */
export function leisureResultEffect(
  result: NonNullable<LeisureGame['result']>,
  reason: string,
  locale: Locale = 'zh',
): BoardEffect {
  const { winner, reason: ending } = result;
  const mate = ending === 'mate' || ending === 'general';
  const side = winner === 'draw' ? undefined : winner;
  return stamp(
    {
      id: 'leisure-' + ending,
      kind: mate || ending === 'empty' ? 'mate' : 'result',
      side,
      text: {
        title: mate
          ? 'stamp.mate'
          : winner === 'draw'
            ? 'stamp.draw'
            : ending === 'resign'
              ? 'stamp.resigned'
              : ending === 'blocked'
                ? 'stamp.stalemate'
                : ending === 'repeat'
                  ? 'stamp.perpetual'
                  : 'stamp.over',
        detail: side ? 'result.withReason' : 'result.reasonOnly',
        side,
        reason,
      },
    },
    locale,
  );
}

/** The classic mate the last move gave, if it was one the board knows by name. */
function mateName(
  move: { before: Board; from: number; to: number } | undefined,
): PatternId | undefined {
  const hit = move && movePattern(move.before, move.from, move.to);
  return hit?.kind === 'mate' ? hit.id : undefined;
}

/** The sounds and stamp a new snapshot of a room brings. `step` is `gameStep` of the two,
 * for a caller that has worked it out already. */
export function updateFeedback<T extends FeedbackRoom>(
  previous: T | null,
  next: T,
  step: GameStep = gameStep(previous && roomFrame(previous), roomFrame(next)),
): { sounds: SoundKind[]; effect: BoardEffect | null; reset: boolean } {
  const empty = { sounds: [] as SoundKind[], effect: null, reset: false };
  if (!previous || step.kind === 'new') return { ...empty, reset: true };
  // The player's own move is shown half a version ahead (`foresee`), and may come off again.
  if (
    next.version === previous.version ||
    next.version < Math.floor(previous.version)
  )
    return empty;
  if (step.kind === 'back' || step.reopened)
    return { sounds: ['undo'], effect: null, reset: true };
  const sounds: SoundKind[] = [];
  let effect: BoardEffect | null = null;
  // A slow connection can deliver the player's own move and the reply in one snapshot.
  // The board does not invent a path for two moves at once (`boardTransition`), but the
  // newest move still knocks and still announces its check: it used to pass in silence.
  // More than that is a game caught up with after time away, which stays quiet.
  const moved = step.kind === 'forward' && step.plies <= 2;
  if (moved) {
    const move = next.history[next.history.length - 1];
    sounds.push(move.captured ? 'capture' : 'move');
    if (move.captured)
      effect = captureEffect(
        `${next.id}:${next.round}:${next.version}`,
        move.side,
      );
    if (move.check && !next.result) {
      sounds.push('check');
      effect = checkEffect(
        `${next.id}:${next.round}:${next.version}`,
        move.side,
      );
    }
  }
  if (step.ended && next.result) {
    effect = resultEffect(
      next.result,
      `${next.id}:${next.round}:${next.version}`,
      false,
      'zh',
      moved ? mateName(next.history[next.history.length - 1]) : undefined,
    );
    sounds.push(effect.kind === 'mate' ? 'mate' : 'result');
  }
  // Another line than the one shown: what the old one left on the board goes with it.
  return { sounds, effect, reset: step.kind === 'jump' };
}

/** Sound and overlay for a move made on a free-play branch (no server involved). */
export function branchFeedback(
  board: Board,
  from: number,
  to: number,
  turn: Side,
  id: string,
): { sounds: SoundKind[]; effect: BoardEffect | null } {
  const next = moveBoard(board, from, to),
    nextTurn = opposite(turn);
  const sounds: SoundKind[] = [board[to] ? 'capture' : 'move'];
  if (!hasLegalMove(next, nextTurn)) {
    const effect = resultEffect(
      {
        winner: turn,
        reason: inCheck(next, nextTurn) ? REASON.mate : REASON.stalemate,
      },
      id,
      true,
      'zh',
      mateName({ before: board, from, to }),
    );
    sounds.push(effect.kind === 'mate' ? 'mate' : 'result');
    return { sounds, effect };
  }
  if (inCheck(next, nextTurn)) {
    sounds.push('check');
    return { sounds, effect: checkEffect(id, turn, true) };
  }
  return { sounds, effect: board[to] ? captureEffect(id, turn, true) : null };
}
