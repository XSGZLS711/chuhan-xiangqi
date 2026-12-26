import { applyAction, expireClock, newRoom, type Room } from './game';
import {
  AI_LEVELS,
  boardFen,
  engineMove,
  squareToEngine,
  type AiLevel,
} from './ai-game';
import { AppError } from './errors';
import { isOpening, parseFen, startPosition } from './position';
import { playerName, sideName, t, type Locale } from './i18n';
import { REASON } from './tokens';
import { opposite, positionKey, type Result, type Side } from './xiangqi';

export const ARCHIVE_LIMIT = 200;
// Characters of serialized JSON. The 60-move rule caps a game near 3,700 plies,
// about 27,000 characters, so every legal game fits.
export const ARCHIVE_MAX_LENGTH = 32768;
export type ArchiveMode = { kind: 'friend' } | { kind: 'ai'; level: AiLevel };
export type ArchivedGame = {
  version: 1;
  id: string;
  round: number;
  date: string;
  mode: ArchiveMode;
  viewerSide: Side | null;
  players: { red: string; black: string };
  moves: string[];
  result: Result;
  finalFen: string;
  /** The FEN the game started from, when it was not the opening. */
  startFen?: string;
  /** How many of the first moves were set out before play, in a game from a chosen opening: one
   * more than `moves` when the player gave up before the computer made the last of them. */
  preset?: number;
};
/** A game as the review reads it. An imported record may stop before the game was decided. */
export type ReviewedGame = Omit<ArchivedGame, 'result'> & {
  result: Result | null;
};
export type ArchiveSource = Pick<
  Room,
  'board' | 'turn' | 'round' | 'history' | 'result'
> & {
  players: { red: { name: string } | null; black: { name: string } | null };
};
export type ArchiveOptions = {
  id: string;
  date: string;
  mode: ArchiveMode;
  viewerSide: Side | null;
  preset?: number;
};

/** Compact record, with no cookies, seat credentials or redundant board snapshots. */
export function archiveGame(
  room: ArchiveSource,
  options: ArchiveOptions,
): ArchivedGame {
  if (!room.result) throw new Error('只能保存已结束的完整对局');
  return { ...reviewedGame(room, options), result: { ...room.result } };
}
/** The same record of a game that need not be over. It is only reviewed, never saved. */
export function reviewedGame(
  room: ArchiveSource,
  { preset, ...options }: ArchiveOptions,
): ReviewedGame {
  if (!room.players.red || !room.players.black)
    throw new Error('只能保存已结束的完整对局');
  const start = startPosition(room);
  // A game may end before the last of them, the computer's, is on the board. It was still set
  // out, and still counts for no record (`fromStandard`).
  const set = Math.min(preset ?? 0, room.history.length + 1);
  return {
    version: 1,
    ...options,
    round: room.round,
    players: { red: room.players.red.name, black: room.players.black.name },
    moves: room.history.map(
      (move) => squareToEngine(move.from) + squareToEngine(move.to),
    ),
    result: room.result && { ...room.result },
    finalFen: boardFen(room.board, room.turn),
    ...(isOpening(start)
      ? {}
      : { startFen: boardFen(start.board, start.turn) }),
    ...(set ? { preset: set } : {}),
  };
}
/** Played from the standard set, every move the players' own. Only such a game counts towards a
 * record against the AI or the player's progress. */
export const fromStandard = (game: Pick<ArchivedGame, 'startFen' | 'preset'>) =>
  !game.startFen && !game.preset;
const playableFen = (fen: string) => {
  try {
    parseFen(fen);
    return true;
  } catch {
    return false;
  }
};
export function serializeArchive(game: ArchivedGame): string {
  return JSON.stringify(game);
}
export function parseArchive(value: unknown): ArchivedGame | null {
  if (!value || typeof value !== 'object') return null;
  const game = value as Partial<ArchivedGame>;
  if (
    game.version !== 1 ||
    typeof game.id !== 'string' ||
    !game.id ||
    game.id.length > 200 ||
    !Number.isInteger(game.round) ||
    game.round! < 1 ||
    typeof game.date !== 'string' ||
    !Number.isFinite(Date.parse(game.date)) ||
    (game.viewerSide !== 'red' &&
      game.viewerSide !== 'black' &&
      game.viewerSide !== null) ||
    typeof game.players?.red !== 'string' ||
    typeof game.players?.black !== 'string' ||
    !Array.isArray(game.moves) ||
    game.moves.length > 10000 ||
    !game.moves.every((move) => typeof move === 'string' && engineMove(move)) ||
    !['red', 'black', 'draw'].includes(game.result?.winner ?? '') ||
    typeof game.result?.reason !== 'string' ||
    !game.result.reason ||
    typeof game.finalFen !== 'string' ||
    game.finalFen.length > 150 ||
    (game.startFen !== undefined &&
      (typeof game.startFen !== 'string' ||
        game.startFen.length > 150 ||
        !playableFen(game.startFen))) ||
    (game.preset !== undefined &&
      (!Number.isInteger(game.preset) ||
        game.preset < 1 ||
        game.preset > game.moves.length + 1)) ||
    (game.mode?.kind !== 'friend' &&
      (game.mode?.kind !== 'ai' || !Object.hasOwn(AI_LEVELS, game.mode.level)))
  )
    return null;
  return {
    version: 1,
    id: game.id,
    round: game.round!,
    date: game.date,
    mode:
      game.mode.kind === 'ai'
        ? { kind: 'ai', level: game.mode.level }
        : { kind: 'friend' },
    viewerSide: game.viewerSide,
    players: { red: game.players.red, black: game.players.black },
    moves: [...game.moves],
    result: { ...game.result } as Result,
    finalFen: game.finalFen,
    ...(game.startFen === undefined ? {} : { startFen: game.startFen }),
    ...(game.preset === undefined ? {} : { preset: game.preset }),
  };
}
export function deserializeArchive(raw: string): ArchivedGame | null {
  try {
    return parseArchive(JSON.parse(raw));
  } catch {
    return null;
  }
}

/** The position on the board has come up twice before. */
function thirdTime({ board, turn, history }: Room): boolean {
  const key = positionKey(board, turn);
  return (
    history.filter((move) => positionKey(move.before, move.side) === key)
      .length >= 2
  );
}
/** Rebuild the existing review model through the same rules used by live games. */
export function replayArchive(game: ArchivedGame): Room {
  const now = Date.parse(game.date);
  const room = newRoom(
    game.id,
    { id: 'red', name: game.players.red },
    0,
    now,
    'red',
    game.startFen === undefined ? undefined : parseFen(game.startFen),
  );
  applyAction(room, 'black', { action: 'join', name: game.players.black }, now);
  room.round = game.round;
  let bare = false;
  for (const token of game.moves) {
    const move = engineMove(token);
    if (!move) throw new AppError('archive-invalid');
    applyAction(room, room.turn, { action: 'move', ...move }, now);
    // A game saved before bare boards were drawn may have played on past one: replay it as played.
    if (
      room.result?.reason === REASON.material &&
      game.result.reason !== REASON.material
    ) {
      room.result = null;
      bare = true;
    }
  }
  // Once past a bare board, `outcome` sees nothing else there. The two rules that could still
  // end such a game are checked here.
  if (
    bare &&
    !room.result &&
    ((game.result.reason === REASON.repetition && thirdTime(room)) ||
      (game.result.reason === REASON.quiet && room.quiet >= 120))
  )
    room.result = { ...game.result };
  if (!room.result) {
    if (game.result.reason === REASON.agreed) {
      applyAction(room, 'red', { action: 'offer-draw' }, now);
      applyAction(room, 'black', { action: 'respond', accept: true }, now);
    } else if (game.result.reason === REASON.timeout) {
      room.clockMinutes = 1;
      room.clocks[room.turn] = 0;
      expireClock(room, now);
    } else if (
      game.result.reason === REASON.resigned.red ||
      game.result.reason === REASON.resigned.black
    ) {
      applyAction(
        room,
        game.result.reason === REASON.resigned.red ? 'red' : 'black',
        { action: 'resign' },
        now,
      );
    }
  }
  // A game drawn by repetition before chasing was ruled on stays drawn, as it was ruled then.
  if (
    game.result.reason === REASON.repetition &&
    (room.result?.reason === REASON.chase ||
      room.result?.reason === REASON.kill)
  )
    room.result = { ...game.result };
  if (
    room.result?.winner !== game.result.winner ||
    room.result?.reason !== game.result.reason ||
    boardFen(room.board, room.turn) !== game.finalFen
  )
    throw new AppError('archive-mismatch');
  return room;
}

/** Stable ids make repeated polls and saves replace one entry, never duplicate it. */
export function newestGames(games: ArchivedGame[]): ArchivedGame[] {
  const unique = new Map<string, ArchivedGame>();
  for (const game of [...games].sort(
    (a, b) => Date.parse(b.date) - Date.parse(a.date),
  ))
    if (!unique.has(game.id)) unique.set(game.id, game);
  return [...unique.values()].slice(0, ARCHIVE_LIMIT);
}
const sameEnding = (a: ArchivedGame, b: ArchivedGame) =>
  a.result.winner === b.result.winner &&
  a.result.reason === b.result.reason &&
  a.moves.join() === b.moves.join();
/** 再蒸一下 plays a finished game on to another ending, under the same id. Whether `game` holds
 * a later one than `kept`. When both have one date it does: a browser once kept the first
 * ending's date with the last one's moves, while the account stayed at the first ending. */
export const endedAgain = (game: ArchivedGame, kept: ArchivedGame) =>
  Date.parse(game.date) >= Date.parse(kept.date) && !sameEnding(game, kept);
/** Keeps the game as it ended last. The same ending saved again (its page opened once more)
 * keeps its date. A friend game is dated by the server, so an earlier ending, from a tab that
 * lost its line, is passed over. An AI game has one page and this device's clock: what comes is
 * always its last ending, also when the clock was set back in between. */
export function mergeGame(
  games: ArchivedGame[],
  game: ArchivedGame,
): ArchivedGame[] {
  const existing = games.find((entry) => entry.id === game.id);
  const others = games.filter((entry) => entry.id !== game.id);
  if (!existing || endedAgain(game, existing))
    return newestGames([game, ...others]);
  return newestGames([
    game.mode.kind === 'friend' && !sameEnding(game, existing)
      ? existing
      : { ...game, date: existing.date },
    ...others,
  ]);
}
/** Who a saved game was against, for the record kept per opponent: the AI at one level,
 * or whoever sat across in one friend room (its rematches are the same pair). */
export function opponentScope(game: Pick<ArchivedGame, 'id' | 'mode'>): string {
  return game.mode.kind === 'ai'
    ? `ai:${game.mode.level}`
    : `room:${game.id.split(':')[1] ?? game.id}`;
}
/** A friend agreed to the handicap; the AI's levels are only comparable from the standard set. */
const counts = (game: ArchivedGame) =>
  game.mode.kind === 'friend' || fromStandard(game);
/** A viewer's record over a set of games: how many they won, drew and lost. */
export type Tally = { won: number; drawn: number; lost: number };
/** The record shown when a game ends: the saved games `same` picks, seen from the side
 * the viewer played in each, plus the game just finished (counted once, saved or not). */
export function tallyGames(
  games: ArchivedGame[],
  same: (game: ArchivedGame) => boolean,
  current: { id: string; result: Result; viewerSide: Side },
): Tally {
  const tally: Tally = { won: 0, drawn: 0, lost: 0 };
  const count = (result: Result, side: Side) => {
    if (result.winner === 'draw') tally.drawn++;
    else if (result.winner === side) tally.won++;
    else tally.lost++;
  };
  for (const game of games)
    if (game.id !== current.id && game.viewerSide && counts(game) && same(game))
      count(game.result, game.viewerSide);
  count(current.result, current.viewerSide);
  return tally;
}
/** Signed in, 最近对局 lists both copies, a game in both as it ended last. Only local games
 * inside the newest 200 are sent up: the server keeps 200 per account and would drop older
 * ones again. */
export function syncArchives(
  local: ArchivedGame[],
  server: ArchivedGame[],
): { games: ArchivedGame[]; upload: ArchivedGame[] } {
  const stored = new Map(server.map((game) => [game.id, game]));
  const lacking = new Set(
    local.filter((game) => {
      const kept = stored.get(game.id);
      return !kept || endedAgain(game, kept);
    }),
  );
  const games = newestGames([...lacking, ...server]);
  return {
    games,
    upload: games.filter(
      (game) =>
        lacking.has(game) &&
        serializeArchive(game).length <= ARCHIVE_MAX_LENGTH,
    ),
  };
}
export function archiveLabel(
  game: ArchivedGame,
  locale: Locale = 'zh',
): {
  opponent: string;
  result: string;
} {
  const name = (side: Side) => playerName(locale, game.players[side]);
  return {
    opponent: game.viewerSide
      ? name(opposite(game.viewerSide))
      : `${name('red')} / ${name('black')}`,
    result:
      game.result.winner === 'draw'
        ? t(locale, 'result.draw')
        : game.viewerSide
          ? t(
              locale,
              game.result.winner === game.viewerSide
                ? 'result.won'
                : 'result.lost',
            )
          : t(locale, 'result.sideWon', {
              side: sideName(locale, game.result.winner),
            }),
  };
}

export type AiRecord = { won: number; drawn: number; lost: number };
/** The viewer's results against one AI level, from the archived games. */
export function aiRecord(games: ArchivedGame[], level: AiLevel): AiRecord {
  return gameRecord(
    games.filter(
      (game) => game.mode.kind === 'ai' && game.mode.level === level,
    ),
  );
}
/** The viewer's results in the archived games they played (not those they only watched). */
export function gameRecord(games: ArchivedGame[]): AiRecord {
  const record: AiRecord = { won: 0, drawn: 0, lost: 0 };
  for (const game of games) {
    if (!game.viewerSide || !counts(game)) continue;
    if (game.result.winner === 'draw') record.drawn++;
    else if (game.result.winner === game.viewerSide) record.won++;
    else record.lost++;
  }
  return record;
}
