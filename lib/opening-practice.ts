import {
  AI_LEVELS,
  createAiMatch,
  playAiMove,
  type AiLevel,
  type AiMatch,
} from './ai-game';
import { CLASSICS } from './classics';
import { OPENING_PATTERNS } from './patterns';
import type { Side } from './xiangqi';

type Opening = {
  id: (typeof OPENING_PATTERNS)[number];
  moves: [number, number][];
  human: Side;
};

/** The gallery also has mates. Only an opening can start a practice game. */
export function openingFor(id: string | null): Opening | null {
  const pattern = OPENING_PATTERNS.find((p) => p === id);
  if (!pattern) return null;
  const { moves } = CLASSICS.find((entry) => entry.id === pattern)!;
  return { id: pattern, moves, human: moves.length % 2 ? 'black' : 'red' };
}

export function openingQuery(opening: Opening, level: AiLevel) {
  return `opening=${opening.id}&level=${level}`;
}

/** Never override a shared record, archive, puzzle or editor link. */
export function parseOpeningLaunch(query: URLSearchParams) {
  for (const key of query.keys())
    if (key !== 'opening' && key !== 'level') return null;
  const opening = openingFor(query.get('opening'));
  const level = query.get('level') ?? 'medium';
  return opening && Object.hasOwn(AI_LEVELS, level)
    ? { ...opening, level: level as AiLevel }
    : null;
}

/** Replay the setup as real history. The last move belongs to the AI and is
 * made on the live board, so a single-move lesson starts from the initial set. */
export function createOpeningMatch(
  opening: Opening,
  level: AiLevel,
  round = 1,
) {
  let match = createAiMatch(opening.human, level, round);
  for (const [from, to] of opening.moves.slice(0, -1))
    match = playAiMove(match, from, to);
  return { ...match, preset: opening.moves.length };
}

export function openingReply(opening: Opening, match: AiMatch) {
  const { room } = match;
  if (
    room.result ||
    room.turn === match.human ||
    room.history.length !== opening.moves.length - 1
  )
    return null;
  return opening.moves[room.history.length];
}
