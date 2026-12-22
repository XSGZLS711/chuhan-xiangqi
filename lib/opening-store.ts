import { boardFen } from './position';
import { handicapBoard } from './handicap';
import {
  changeSides,
  planQuery,
  recordPlan,
  type OpeningPlan,
} from './opening-practice';
import { parseRecordLink } from './record';
import type { Side } from './xiangqi';

// The player's own openings, on this device only. A row is a start and its moves, as a share
// link writes them, under a `kind`: other kinds of saved positions can join the same list, and
// rows this version does not know are kept as they are.
export const OPENINGS_KEY = 'chuhan-openings-v1';
export const OPENINGS_LIMIT = 50;
export const NAME_LIMIT = 20;
type Store = Pick<Storage, 'getItem' | 'setItem'> | null;
export type SavedOpening = { id: string; side: Side; plan: OpeningPlan };

function rows(store: Store): unknown[] {
  try {
    const value: unknown = JSON.parse(store?.getItem(OPENINGS_KEY) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}
function write(store: Store, value: unknown[]) {
  try {
    store?.setItem(OPENINGS_KEY, JSON.stringify(value));
    return !!store;
  } catch {
    return false;
  }
}
const isOpening = (row: unknown): row is Record<string, unknown> =>
  !!row &&
  typeof row === 'object' &&
  (row as Record<string, unknown>).kind === 'opening';

/** The saved openings, newest first. One that cannot be read is left out, not removed. */
export function readOpenings(store: Store): SavedOpening[] {
  return rows(store).flatMap((row) => {
    if (!isOpening(row)) return [];
    const { id, name, side, fen, moves } = row;
    if (
      typeof id !== 'string' ||
      typeof name !== 'string' ||
      typeof fen !== 'string' ||
      typeof moves !== 'string' ||
      (side !== 'red' && side !== 'black')
    )
      return [];
    try {
      const record = parseRecordLink(
        '?' + new URLSearchParams({ fen, moves }).toString(),
      );
      return record
        ? [{ id, side, plan: { ...recordPlan(record), name } }]
        : [];
    } catch {
      return [];
    }
  });
}
/** Keeps `plan` as set from `side`; false when the list is full or storage refuses. */
export function saveOpening(
  store: Store,
  plan: OpeningPlan,
  name: string,
  side: Side,
  now = Date.now(),
): boolean {
  const all = rows(store);
  if (all.filter(isOpening).length >= OPENINGS_LIMIT) return false;
  const row = {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    kind: 'opening',
    name: name.trim().slice(0, NAME_LIMIT),
    side,
    fen: boardFen(handicapBoard(plan.off), 'red').split(' - ')[0],
    moves: new URLSearchParams(planQuery(plan)).get('moves') ?? '',
    at: now,
  };
  return write(store, [row, ...all]);
}
export function removeOpening(store: Store, id: string) {
  return write(
    store,
    rows(store).filter((row) => !isOpening(row) || row.id !== id),
  );
}
/** A saved opening for someone playing `human`: a handicap keeps its giver. */
export const savedPlan = ({ plan, side }: SavedOpening, human: Side) =>
  side === human ? plan : changeSides(plan);
