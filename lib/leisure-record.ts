import {
  leisureDeal,
  leisureKey,
  newLeisure,
  playLeisure,
  type LeisureGame,
  type LeisureView,
} from './leisure';
import type { Piece, Side } from './xiangqi';
import type { GameFrame } from './presentation';

// Only public positions cross into the board used for review.
export type LeisureFrame = Pick<LeisureView, 'position' | 'last'>;

const face = (p: Piece) => p.side[0] + p.kind;
const inventory = (frame: LeisureFrame) =>
  frame.position.unseen.map(face).sort().join('');

/** Replay the optional public log on demand. A missing, malformed or stale
 * log must not replace the live position or reveal a guessed move. */
export function leisureRecord(view: LeisureView): LeisureFrame[] {
  const { position, last, record, ply } = view;
  const current = [{ position, last }];
  // At most 32 flips and 31 captures reset Banqi's 60-ply count.
  // At most 31 captures reset Jieqi's 120-ply count.
  if (!Array.isArray(record) || record.length !== ply || ply > 3840)
    return current;
  const start = newLeisure(position.mode, () => 0);
  start.secrets.fill(null);
  let game = start;
  const frames: LeisureFrame[] = [{ position: start.position, last: null }];
  for (const entry of record) {
    if (!Array.isArray(entry) || entry.length < 2 || entry.length > 4)
      return current;
    const [from, to, reveal = '', taken = ''] = entry;
    const { down, unseen } = game.position;
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      typeof reveal !== 'string' ||
      typeof taken !== 'string' ||
      down[from] !== !!reveal ||
      (from !== to && down[to]) !== !!taken
    )
      return current;
    // Equivalent pieces are interchangeable. Consume each one only once,
    // including a simultaneous capture and reveal of two like pieces.
    const moving = unseen.find((p) => face(p) === reveal);
    const victim = unseen.find((p) => p !== moving && face(p) === taken);
    if ((reveal && !moving) || (taken && !victim)) return current;
    if (moving) game.secrets[from] = moving;
    if (victim) game.secrets[to] = victim;
    const next = playLeisure(game, { from, to });
    if (next === game) return current;
    game = next;
    frames.push({ position: game.position, last: game.last });
  }
  if (
    game.human !== view.first ||
    leisureKey(game.position) !== leisureKey(position) ||
    inventory(game) !== inventory(view) ||
    game.last?.from !== last?.from ||
    game.last?.to !== last?.to ||
    game.last?.captured?.side !== last?.captured?.side ||
    game.last?.captured?.kind !== last?.captured?.kind ||
    game.last?.revealed !== last?.revealed ||
    game.last?.tookHidden !== last?.tookHidden
  )
    return current;
  return frames;
}

/** A friend room's game of 翻翻棋 or 揭棋 as `gameStep` (lib/presentation.ts) compares it.
 * The record is replayed only when a step is not the very next version, and once. */
export function leisureFrame(
  game: string,
  view: LeisureView,
  version?: number,
): GameFrame {
  let frames: LeisureFrame[] | undefined;
  return {
    game,
    key: leisureKey(view.position),
    ply: view.ply,
    version,
    over: !!view.result,
    earlier(back) {
      frames ??= leisureRecord(view);
      const frame =
        back > 0 && frames.length === view.ply + 1
          ? frames[view.ply - back]
          : undefined;
      return frame ? leisureKey(frame.position) : null;
    },
  };
}

/** Recover only the public repetition history. Never seed the simulation
 * from the original deal, even to force a different face to come up. */
export function leisureTrial(
  frames: LeisureFrame[],
  first: Side | null,
  // Independent of the local opponent's Math.random deal and decisions.
  random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000,
): LeisureGame {
  const { position, last } = frames[frames.length - 1];
  let index = frames.length - 1;
  while (index > 0) {
    const move = frames[index].last;
    if (!move || move.captured || move.from === move.to) break;
    index--;
  }
  return {
    position,
    last,
    human: first,
    result: null,
    secrets: leisureDeal(position, random),
    history: frames.slice(index).map((frame) => leisureKey(frame.position)),
    quiet: frames.length - 1 - index,
  };
}
