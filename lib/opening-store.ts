import { boardFen, parseFen } from './position';
import { handicapBoard } from './handicap';
import { planQuery, recordPlan, type OpeningPlan } from './opening-practice';
import { parseRecordLink } from './record';
import type { Side } from './xiangqi';
import {
  cleanName,
  isGoal,
  workKey,
  type OwnEndgame,
  type Work,
} from './workshop';

// 我的棋局: the player's own openings, handicaps and set-up positions, on this device only. A
// row is a start and its moves, as a share link writes them, under a `kind`; rows this version
// does not know are kept as they are. The AI game's 自定义开局 lists the openings of it.
export const OPENINGS_KEY = 'chuhan-openings-v1';
export const OPENINGS_LIMIT = 50;
type Store = Pick<Storage, 'getItem' | 'setItem'> | null;
export type SavedOpening = { id: string; side: Side; plan: OpeningPlan };
/** `done`: how often a position's goal was reached. */
export type SavedWork = { id: string; done: number; work: Work };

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
type Row = Record<string, unknown>;
const kindOf = (row: unknown) =>
  row && typeof row === 'object' ? (row as Row).kind : undefined;

function readRow(value: unknown): SavedWork | null {
  const kind = kindOf(value);
  if (kind !== 'opening' && kind !== 'endgame') return null;
  const { id, name, side, fen, moves, goal, done } = value as Row;
  if (
    typeof id !== 'string' ||
    typeof name !== 'string' ||
    typeof fen !== 'string'
  )
    return null;
  try {
    if (kind === 'endgame')
      return isGoal(goal)
        ? {
            id,
            done: Number.isSafeInteger(done) && Number(done) > 0 ? +done! : 0,
            work: {
              kind,
              name: cleanName(name),
              goal,
              position: parseFen(fen),
            },
          }
        : null;
    if (typeof moves !== 'string' || (side !== 'red' && side !== 'black'))
      return null;
    const record = parseRecordLink(
      '?' + new URLSearchParams({ fen, moves }).toString(),
    );
    return (
      record && {
        id,
        done: 0,
        work: {
          kind,
          side,
          plan: { ...recordPlan(record), name: cleanName(name) },
        },
      }
    );
  } catch {
    return null;
  }
}
/** Everything saved, newest first. A row that cannot be read is left out, not removed. */
export const readWorks = (store: Store): SavedWork[] =>
  rows(store).flatMap((row) => readRow(row) ?? []);
/** The openings and handicaps among them. */
export const readOpenings = (store: Store): SavedOpening[] =>
  readWorks(store).flatMap(({ id, work }) =>
    work.kind === 'opening' ? [{ id, side: work.side, plan: work.plan }] : [],
  );

/** Keeps `work`; false when the list is full or storage refuses. */
export function saveWork(store: Store, work: Work, now = Date.now()): boolean {
  const all = rows(store);
  if (all.filter((row) => kindOf(row) === work.kind).length >= OPENINGS_LIMIT)
    return false;
  const row = {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    at: now,
    ...(work.kind === 'opening'
      ? {
          kind: work.kind,
          name: cleanName(work.plan.name ?? ''),
          side: work.side,
          fen: boardFen(handicapBoard(work.plan.off), 'red').split(' - ')[0],
          moves: new URLSearchParams(planQuery(work.plan)).get('moves') ?? '',
        }
      : {
          kind: work.kind,
          name: cleanName(work.name),
          goal: work.goal,
          fen: boardFen(work.position.board, work.position.turn).split(
            ' - ',
          )[0],
        }),
  };
  return write(store, [row, ...all]);
}
/** Keeps `plan` as set from `side`; false when the list is full or storage refuses. */
export const saveOpening = (
  store: Store,
  plan: OpeningPlan,
  name: string,
  side: Side,
  now?: number,
) => saveWork(store, { kind: 'opening', side, plan: { ...plan, name } }, now);
export function removeWork(store: Store, id: string) {
  return write(
    store,
    rows(store).filter((row) => !kindOf(row) || (row as Row).id !== id),
  );
}
export function renameWork(store: Store, id: string, name: string) {
  return write(
    store,
    rows(store).map((row) =>
      kindOf(row) && (row as Row).id === id
        ? { ...(row as Row), name: cleanName(name) }
        : row,
    ),
  );
}
/** Whether the same position, opening or handicap is saved, under any name. */
export function ownsWork(store: Store, work: Work) {
  const key = workKey(work);
  return readWorks(store).some((saved) => workKey(saved.work) === key);
}
/** Counts one more time the goal of `work` was reached, where it is saved. */
export function countWork(store: Store, work: OwnEndgame) {
  const key = workKey(work);
  const done = new Map(
    readWorks(store).flatMap((saved) =>
      workKey(saved.work) === key ? [[saved.id, saved.done + 1] as const] : [],
    ),
  );
  if (!done.size) return;
  write(
    store,
    rows(store).map((row) => {
      const next = kindOf(row) && done.get((row as Row).id as string);
      return next ? { ...(row as Row), done: next } : row;
    }),
  );
}
