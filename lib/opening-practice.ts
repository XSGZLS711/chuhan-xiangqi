import {
  AI_LEVELS,
  createAiMatch,
  type AiLevel,
  type AiMatch,
} from './ai-game';
import { CLASSICS } from './classics';
import { AppError, type ErrorCode } from './errors';
import { applyAction } from './game';
import {
  handicapBoard,
  handicapOf,
  handicapProblem,
  turned,
  type Handicap,
} from './handicap';
import { OPENING_PATTERNS } from './patterns';
import { parseRecordLink, recordQuery, type ImportedRecord } from './record';
import { moveText, type NotationStyle } from './notation';
import { moveBoard, type Side } from './xiangqi';

export type OpeningId = (typeof OPENING_PATTERNS)[number];
/** How a game against the AI starts when it is not the standard set: one of the gallery's
 * openings, or the player's own (`id` null) with a handicap, some moves, or both. */
export type OpeningPlan = {
  id: OpeningId | null;
  /** What the player saved it as. */
  name?: string;
  moves: [number, number][];
  off: Handicap;
};
export type Opening = OpeningPlan & { human: Side };

/** The gallery also has mates. Only an opening can start a practice game. */
export function openingFor(id: string | null): Opening | null {
  const pattern = OPENING_PATTERNS.find((p) => p === id);
  if (!pattern) return null;
  const { moves } = CLASSICS.find((entry) => entry.id === pattern)!;
  return {
    id: pattern,
    moves,
    off: [],
    human: moves.length % 2 ? 'black' : 'red',
  };
}

/** The plan once the player changes sides. A handicap alone follows the person: who gives it
 * stays the same. With moves played on it, it stays where they need it on the board. */
export function changeSides(plan: OpeningPlan): OpeningPlan {
  return plan.moves.length || !plan.off.length
    ? plan
    : { ...plan, off: turned(plan.off) };
}

const start = (off: Handicap) => ({
  board: handicapBoard(off),
  turn: 'red' as Side,
});
const pairs = (moves: OpeningPlan['moves']) =>
  moves.map(([from, to]) => ({ from, to }));

/** The board a plan leads to, its moves in words, the last of them and whose turn it is. */
export function planLine({ off, moves }: OpeningPlan, notation: NotationStyle) {
  let board = handicapBoard(off);
  const texts: string[] = [];
  for (const [from, to] of moves) {
    texts.push(moveText(board, from, to, notation));
    board = moveBoard(board, from, to);
  }
  const turn: Side = moves.length % 2 ? 'black' : 'red';
  return { board, texts, turn, last: moves[moves.length - 1] };
}

/** A plan as the query a shared game uses: its start when pieces are off, and its moves. */
export const planQuery = ({ off, moves }: OpeningPlan) =>
  recordQuery(start(off), pairs(moves));

/** A read record as a plan. Throws an `AppError` when it does not start from the opening,
 * whole or with a handicap, or when nothing is left to play after it. */
export function recordPlan({ start, moves }: ImportedRecord): OpeningPlan {
  const off = start.turn === 'red' ? handicapOf(start.board) : null;
  if (!off) throw new AppError('opening-start');
  const plan: OpeningPlan = {
    id: null,
    moves: moves.map(({ from, to }) => [from, to]),
    off,
  };
  const problem = planProblem(plan);
  if (problem) throw new AppError(problem);
  return plan;
}

/** Why the player's own opening cannot be played from, or null when it can. */
export function planProblem(plan: OpeningPlan): ErrorCode | null {
  const problem = handicapProblem(plan.off);
  if (problem) return problem;
  try {
    // Every move already on the board: the game must still be on after the last.
    const { room } = playedOut({ ...plan, human: 'red' }, 'medium', 1, 0);
    return room.result ? 'opening-finished' : null;
  } catch (error) {
    return error instanceof AppError ? error.code : 'bad-request';
  }
}

export function openingQuery(
  opening: Opening,
  level: AiLevel,
  gallery = false,
) {
  return (
    `opening=${opening.id ?? 'own'}&level=${level}&side=${opening.human}` +
    (opening.id ? '' : `&${planQuery(opening)}`) +
    (gallery ? '&back=gallery' : '')
  );
}

export type OpeningLaunch = Opening & { level: AiLevel; gallery: boolean };

/** Never override a shared record, archive, puzzle or editor link. */
export function parseOpeningLaunch(
  query: URLSearchParams,
): OpeningLaunch | null {
  const own = query.get('opening') === 'own';
  const known = ['opening', 'level', 'side', 'back'];
  if (own) known.push('fen', 'moves');
  for (const key of query.keys()) if (!known.includes(key)) return null;
  const level = query.get('level') ?? 'medium';
  if (!Object.hasOwn(AI_LEVELS, level)) return null;
  let opening = own ? null : openingFor(query.get('opening'));
  if (own)
    try {
      const record = parseRecordLink('?' + query.toString());
      if (record) opening = { ...recordPlan(record), human: 'red' };
    } catch {
      /* A link cut short or edited by hand. */
    }
  if (!opening) return null;
  const side = query.get('side');
  return {
    ...opening,
    human: side === 'red' || side === 'black' ? side : opening.human,
    level: level as AiLevel,
    gallery: query.get('back') === 'gallery',
  };
}

function playedOut(
  { human, moves, off }: Opening,
  level: AiLevel,
  round: number,
  /** How many of the last moves to leave for the live board. */
  left: number,
): AiMatch {
  const match = createAiMatch(
    human,
    level,
    round,
    off.length ? start(off) : undefined,
  );
  const { room } = match;
  for (const [from, to] of moves.slice(0, moves.length - left))
    applyAction(room, room.turn, { action: 'move', from, to }, room.createdAt);
  return moves.length ? { ...match, preset: moves.length } : match;
}

/** Replay the setup as real history. When the last move belongs to the AI it is made on the
 * live board, so a single-move lesson starts from the initial set. */
export function createOpeningMatch(
  opening: Opening,
  level: AiLevel,
  round = 1,
) {
  const last: Side = opening.moves.length % 2 ? 'red' : 'black';
  const left = opening.moves.length && last !== opening.human ? 1 : 0;
  return playedOut(opening, level, round, left);
}

export function openingReply(opening: OpeningPlan, match: AiMatch) {
  const { room } = match;
  if (
    room.result ||
    room.turn === match.human ||
    room.history.length !== opening.moves.length - 1
  )
    return null;
  return opening.moves[room.history.length];
}
