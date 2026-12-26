import { applyAction, canAsk, newRoom, type Room } from './game';
import { sideName, t, type Locale, type MessageKey } from './i18n';
import { moveText, type NotationStyle } from './notation';
import { boardFen, isOpening, startPosition, type Position } from './position';
import { NAME, REASON } from './tokens';
import {
  inCheck,
  legalMove,
  moveBoard,
  opposite,
  outcome,
  positionKey,
  type Board,
  type Move,
  type Side,
} from './xiangqi';

// The ladder, weakest first; each level should nearly always beat the one below, every step
// about as steep (`npm run match:ai`; the scores are in the README). The keys are stored with
// archived games: never rename one.
// Below skill 20 the engine settles its move at depth max(skill, 0) + 1 and searches on for
// nothing, so those levels stop there or sooner: a level is how far it looks ahead, whatever the
// device's speed. `time` only caps a slow one. easy and grandmaster are the fixed ends the others
// were fitted between; easy keeps its old depth, of which only the first ply counts.
// starter to hard play with the classical evaluation, expert and up with the network. The
// engine at its weakest is still about easy, so starter and novice also slip (`slipMove`).
export type LevelSettings = {
  skill: number;
  depth: number;
  time: number;
  nnue: boolean;
  /** Search threads; the device's (`engineThreads`) when left out. */
  threads?: number;
  /** How often the move is one at random instead of the engine's. */
  slip?: number;
};
export const AI_LEVELS = {
  starter: {
    skill: -20,
    depth: 1,
    time: 100,
    nnue: false,
    threads: 1,
    slip: 0.85,
  },
  novice: {
    skill: -20,
    depth: 1,
    time: 100,
    nnue: false,
    threads: 1,
    slip: 0.24,
  },
  easy: { skill: -10, depth: 4, time: 250, nnue: false, threads: 1 },
  junior: { skill: -2, depth: 1, time: 1500, nnue: false, threads: 1 },
  medium: { skill: 4, depth: 5, time: 1500, nnue: false, threads: 1 },
  hard: { skill: 14, depth: 7, time: 1500, nnue: false, threads: 1 },
  expert: { skill: 7, depth: 8, time: 1500, nnue: true, threads: 1 },
  master: { skill: 20, depth: 9, time: 1500, nnue: true, threads: 1 },
  grandmaster: { skill: 20, depth: 30, time: 1500, nnue: true },
} as const satisfies Record<string, LevelSettings>;
export const ENGINE_NET = '/ai/engine/xiangqi-c07e94a5c7cb.nnue.gz';
/** Search threads for a device with `cores` logical cores: one is left to the page, and more
 * than four gain little at these search times while they drain a phone's battery. */
export function engineThreads(cores: number | undefined): number {
  return Math.min(4, Math.max(1, Math.floor(cores || 2) - 1));
}
/** The engine's hash table in MiB, from the device memory in GiB where the browser tells it
 * (Chrome rounds it down and stops at 8): 32 on a phone with 2 GiB or less, else 64, 128
 * from 8 GiB. */
export function engineHash(memory: number | undefined): number {
  if (!memory) return 64;
  return memory <= 2 ? 32 : memory >= 8 ? 128 : 64;
}
export type AiLevel = keyof typeof AI_LEVELS;
// A reply lands 1.2–1.8 s after the human's move, like a person's; the opening move as red,
// right after the setup closes, waits less. The search counts towards the pause.
export const AI_PAUSE = {
  opening: { min: 800, max: 1200 },
  reply: { min: 1200, max: 1800 },
} as const;
/** When the AI's move may appear, in ms after its turn began: `ply` is the number of moves
 * already played, `random` a draw in [0, 1). */
export function aiMovePause(ply: number, random = Math.random()): number {
  const { min, max } = ply === 0 ? AI_PAUSE.opening : AI_PAUSE.reply;
  return Math.round(min + (max - min) * Math.min(1, Math.max(0, random)));
}
/** What is left of the pause once the search took `elapsed` ms: a slower search waits no more. */
export function pauseLeft(pause: number, elapsed: number): number {
  return Math.max(0, pause - elapsed);
}
// The level and side last started with, so the setup opens on them again.
export const AI_SETUP_KEY = 'chuhan-ai-setup';
export type AiSetup = { level: AiLevel; human: Side };
// The lobby hands this choice to the isolated AI page even when storage
// is blocked. A fragment stays in the browser and is consumed on arrival.
export function aiLaunch({ human, level }: AiSetup) {
  return `#play=${human}.${level}`;
}
export function parseAiLaunch(hash: string): AiSetup | null {
  const launch = /^#play=(red|black)\.([a-z]+)$/.exec(hash);
  if (!launch || !Object.hasOwn(AI_LEVELS, launch[2])) return null;
  return { human: launch[1] as Side, level: launch[2] as AiLevel };
}
type SetupStorage = Pick<Storage, 'getItem' | 'setItem'>;
export function loadAiSetup(storage: SetupStorage | null): AiSetup {
  const setup: AiSetup = { level: 'medium', human: 'red' };
  try {
    const value: unknown = JSON.parse(storage?.getItem(AI_SETUP_KEY) ?? '{}');
    if (!value || typeof value !== 'object') return setup;
    const { level, human } = value as Record<string, unknown>;
    if (typeof level === 'string' && Object.hasOwn(AI_LEVELS, level))
      setup.level = level as AiLevel;
    if (human === 'red' || human === 'black') setup.human = human;
  } catch {
    /* Unreadable or blocked storage: the defaults. */
  }
  return setup;
}
/** Remembers what was started with; a game from a set-up position keeps the side stored
 * before, since the position chose it. */
export function saveAiSetup(
  storage: SetupStorage | null,
  setup: Partial<AiSetup>,
) {
  try {
    storage?.setItem(
      AI_SETUP_KEY,
      JSON.stringify({ ...loadAiSetup(storage), ...setup }),
    );
  } catch {
    /* Private mode or a full quota: the next visit opens on the defaults. */
  }
}
export const levelName = (locale: Locale, level: AiLevel) =>
  t(locale, `ai.level.${level}` as MessageKey);
export type AiMatch = {
  room: Room;
  human: Side;
  level: AiLevel;
  revision: number;
  /** Prescribed opening plies. The first human decision comes after them. */
  preset?: number;
  /** How many moves had been played when the AI last offered a draw. */
  drawOfferedAt?: number;
};
/** A copy of the room to change. A room is plain data (it goes over the wire as JSON), so JSON
 * copies it whole; structuredClone would need core-js's 20 KB polyfill on older browsers. */
const copyRoom = (room: Room): Room => JSON.parse(JSON.stringify(room));
// Scores are centipawns from the AI's side; counts are single moves (two to a round).
export const AI_DRAW = {
  /** The AI takes a draw at any time once it stands this much worse. */
  worse: -100,
  /** A level game: the AI agrees up to this score, from `acceptAfter` moves on. */
  acceptBelow: 40,
  acceptAfter: 40,
  /** The AI offers one itself when the score stays inside ±`offerWithin`, after `offerAfter`
   * moves, `offerQuiet` of them without a capture, and `offerGap` since its last offer. */
  offerWithin: 30,
  offerAfter: 60,
  offerQuiet: 20,
  offerGap: 30,
} as const;

export { boardFen };

/** A new game against the AI, from the opening or from `start`, a set-up position. */
export function createAiMatch(
  human: Side,
  level: AiLevel,
  round = 1,
  start?: Position,
): AiMatch {
  const room = newRoom(
    'local-ai',
    { id: 'red', name: human === 'red' ? NAME.me : NAME.ai },
    0,
    Date.now(),
    'red',
    start,
  );
  applyAction(
    room,
    'black',
    { action: 'join', name: human === 'black' ? NAME.me : NAME.ai },
    Date.now(),
  );
  room.round = round;
  return { room, human, level, revision: 0 };
}

export function playAiMove(match: AiMatch, from: number, to: number): AiMatch {
  const room = copyRoom(match.room);
  // The AI may still be weighing a draw offer; here a move turns it down.
  room.offer = null;
  applyAction(room, room.turn, { action: 'move', from, to }, Date.now());
  return { ...match, room, revision: match.revision + 1 };
}

export function canUndoAiTurn({ room, human, preset }: AiMatch) {
  if (preset)
    return room.history.some((m, i) => i >= preset && m.side === human);
  return !!room.result || room.history.some((m) => m.side === human);
}

/** Undo to the human's previous decision, including a pending AI reply. */
export function undoAiTurn(match: AiMatch): AiMatch {
  if (!canUndoAiTurn(match)) return match;
  const room = copyRoom(match.room);
  do {
    applyAction(room, match.human, { action: 'undo' }, Date.now());
  } while (
    room.history.length > (match.preset ?? 0) &&
    room.turn !== match.human
  );
  return { ...match, room, revision: match.revision + 1 };
}
/** The human resigns; a game that has ended meanwhile keeps its result. */
export function resignAiMatch(match: AiMatch): AiMatch {
  if (match.room.result) return match;
  const room = copyRoom(match.room);
  applyAction(room, match.human, { action: 'resign' }, Date.now());
  return { ...match, room, revision: match.revision + 1 };
}
/** `side` offers a draw. The position is the same, so the revision (and its analysis) stays. */
export function offerAiDraw(match: AiMatch, side: Side): AiMatch {
  if (match.room.result || match.room.offer) return match;
  if (!canAsk(match.room, side, 'draw')) return match;
  const room = copyRoom(match.room);
  applyAction(room, side, { action: 'offer-draw' }, Date.now());
  return side === match.human
    ? { ...match, room }
    : { ...match, room, drawOfferedAt: room.history.length };
}
/** `side` answers the other side's offer; only an agreed draw changes the game. An offer that
 * is no longer there (a move was played, or it was answered already) leaves the match as it is. */
export function answerAiDraw(
  match: AiMatch,
  side: Side,
  accept: boolean,
): AiMatch {
  const { offer, result } = match.room;
  if (result || offer?.kind !== 'draw' || offer.side === side) return match;
  const room = copyRoom(match.room);
  applyAction(room, side, { action: 'respond', accept }, Date.now());
  return { ...match, room, revision: match.revision + (accept ? 1 : 0) };
}
/** The engine's score as the AI sees it: a mate counts as beyond any centipawn score. */
function aiScore(match: AiMatch, info: EngineInfo): number {
  const sign = match.human === 'red' ? -1 : 1;
  if (info.mate !== undefined)
    return info.mate * sign > 0 ? Infinity : -Infinity;
  return (info.cp ?? 0) * sign;
}
/** Whether the AI agrees to the human's offer, from a search of the position on the board. */
export function aiAcceptsDraw(
  match: AiMatch,
  info: EngineInfo | null,
): boolean {
  if (!info) return false;
  const score = aiScore(match, info);
  return (
    score <= AI_DRAW.worse ||
    (score <= AI_DRAW.acceptBelow &&
      match.room.history.length >= AI_DRAW.acceptAfter)
  );
}
/** Whether the AI offers a draw with the move it is about to play: a long, level, quiet game. */
export function aiOffersDraw(match: AiMatch, info: EngineInfo | null): boolean {
  const { room } = match;
  const played = room.history.length;
  return (
    !!info &&
    !room.offer &&
    Math.abs(aiScore(match, info)) <= AI_DRAW.offerWithin &&
    played >= AI_DRAW.offerAfter &&
    room.quiet >= AI_DRAW.offerQuiet &&
    (match.drawOfferedAt === undefined ||
      played - match.drawOfferedAt >= AI_DRAW.offerGap)
  );
}
/** The moves to search when some of the side to move's would get it ruled lost for checking,
 * chasing or threatening mate round a cycle, at once or on the reply that closes the cycle:
 * every other legal move, as engine tokens. Undefined when no move needs keeping out, or when
 * there is nothing else to play. */
export function ruleSafeMoves(room: Room): string[] | undefined {
  const { board, turn, history } = room;
  const other = opposite(turn);
  const seen = new Map<string, number>();
  const count = (key: string) => seen.set(key, (seen.get(key) ?? 0) + 1);
  for (const m of history) count(positionKey(m.before, m.side));
  count(positionKey(board, turn));
  // Only a position that has stood twice already can be ruled on.
  const twice = (b: Board, side: Side) =>
    (seen.get(positionKey(b, side)) ?? 0) >= 2;
  if (![...seen.values()].some((n) => n >= 2)) return undefined;
  const lost: string[] = [REASON.perpetual, REASON.chase, REASON.kill];
  const ruledOut = (b: Board, side: Side, moves: Move[], quiet: number) => {
    if (!twice(b, side)) return false;
    const result = outcome(b, side, moves, quiet);
    return result?.winner === other && lost.includes(result.reason);
  };
  const step = (b: Board, from: number, to: number, quiet: number): Move => ({
    from,
    to,
    text: '',
    side: b[from]!.side,
    captured: b[to],
    check: inCheck(moveBoard(b, from, to), opposite(b[from]!.side)),
    before: b,
    clocks: room.clocks,
    quietBefore: quiet,
  });
  const safe: string[] = [];
  let barred = 0;
  for (let from = 0; from < 90; from++) {
    if (board[from]?.side !== turn) continue;
    for (let to = 0; to < 90; to++) {
      if (!legalMove(board, from, to, turn)) continue;
      const next = moveBoard(board, from, to);
      const played = [...history, step(board, from, to, room.quiet)];
      const quiet = board[to] ? 0 : room.quiet + 1;
      let out = ruledOut(next, other, played, quiet);
      for (let f = 0; f < 90 && !out; f++) {
        if (next[f]?.side !== other) continue;
        for (let t = 0; t < 90 && !out; t++)
          out =
            legalMove(next, f, t, other) &&
            ruledOut(
              moveBoard(next, f, t),
              turn,
              [...played, step(next, f, t, quiet)],
              next[t] ? 0 : quiet + 1,
            );
      }
      if (out) barred++;
      else safe.push(squareToEngine(from) + squareToEngine(to));
    }
  }
  return barred && safe.length ? safe : undefined;
}

/** A slip of the weakest levels: now and then they play a move at random instead of the
 * engine's, the way a beginner leaves a piece hanging. An engine token, or null to play the
 * engine's move; `random` draws in [0, 1). */
export function slipMove(
  room: Room,
  { slip = 0 }: LevelSettings,
  random: () => number = Math.random,
): string | null {
  if (!slip || random() >= slip) return null;
  const moves = ruleSafeMoves(room) ?? legalTokens(room.board, room.turn);
  return moves.length ? moves[Math.floor(random() * moves.length)] : null;
}
function legalTokens(board: Board, side: Side): string[] {
  const moves: string[] = [];
  for (let from = 0; from < 90; from++)
    if (board[from]?.side === side)
      for (let to = 0; to < 90; to++)
        if (legalMove(board, from, to, side))
          moves.push(squareToEngine(from) + squareToEngine(to));
  return moves;
}

// Fairy-Stockfish uses a1..i10 for Xiangqi (Pikafish uses a different convention).
export function squareToEngine(square: number): string {
  if (!Number.isInteger(square) || square < 0 || square >= 90)
    throw new Error('无效棋盘坐标');
  return String.fromCharCode(97 + (square % 9)) + (10 - Math.floor(square / 9));
}
export function engineMove(move: string): { from: number; to: number } | null {
  const m = /^([a-i])(10|[1-9])([a-i])(10|[1-9])$/.exec(move);
  if (!m) return null;
  const square = (file: string, rank: string) =>
    (10 - Number(rank)) * 9 + file.charCodeAt(0) - 97;
  return { from: square(m[1], m[2]), to: square(m[3], m[4]) };
}
/** The UCI position before move `index`: the opening as `startpos`, any other start as its FEN. */
export function historyPosition(
  room: Room,
  index = room.history.length,
): string {
  const start = startPosition(room);
  const moves = room.history
    .slice(0, index)
    .map((m) => squareToEngine(m.from) + squareToEngine(m.to));
  return (
    (isOpening(start)
      ? 'position startpos'
      : `position fen ${boardFen(start.board, start.turn)}`) +
    (moves.length ? ' moves ' + moves.join(' ') : '')
  );
}
export type EngineInfo = {
  depth: number;
  cp?: number;
  mate?: number;
  pv: string[];
};
/** An exact score line of any MultiPV rank (`multipv` 1 is the best line), red's side up. */
export function parseEngineLine(
  line: string,
  turn: Side,
): (EngineInfo & { multipv: number }) | null {
  if (!line.startsWith('info ') || /\b(?:lowerbound|upperbound)\b/.test(line))
    return null;
  const score = /\bscore (cp|mate) (-?\d+)/.exec(line);
  const depth = /\bdepth (\d+)/.exec(line);
  const pv = /\bpv (.+)/.exec(line);
  if (!score || !depth || !pv) return null;
  const value = Number(score[2]) * (turn === 'red' ? 1 : -1);
  return {
    depth: Number(depth[1]),
    [score[1]]: value,
    pv: pv[1].trim().split(/\s+/),
    multipv: Number(/\bmultipv (\d+)/.exec(line)?.[1] ?? 1),
  };
}
/** The best line's exact score, red's side up; other MultiPV ranks are left out. */
export function parseEngineInfo(line: string, turn: Side): EngineInfo | null {
  const info = parseEngineLine(line, turn);
  if (!info || info.multipv !== 1) return null;
  const { multipv: _, ...best } = info;
  return best;
}
export function describeLine(
  board: Board,
  turn: Side,
  moves: string[],
  limit = 5,
  style: NotationStyle = 'chinese',
): string[] {
  const result: string[] = [];
  for (const token of moves.slice(0, limit)) {
    const move = engineMove(token);
    if (!move || !legalMove(board, move.from, move.to, turn)) break;
    result.push(moveText(board, move.from, move.to, style));
    board = moveBoard(board, move.from, move.to);
    turn = opposite(turn);
  }
  return result;
}
export function evaluationLabel(
  info: EngineInfo | null,
  locale: Locale = 'zh',
): string {
  if (!info) return t(locale, 'eval.waiting');
  if (info.mate !== undefined)
    return t(
      locale,
      info.mate > 0
        ? 'eval.redMate'
        : info.mate < 0
          ? 'eval.blackMate'
          : 'eval.ended',
    );
  const cp = info.cp ?? 0;
  if (Math.abs(cp) < 50) return t(locale, 'eval.even');
  return t(locale, Math.abs(cp) < 200 ? 'eval.slight' : 'eval.clear', {
    side: sideName(locale, cp > 0 ? 'red' : 'black'),
  });
}
