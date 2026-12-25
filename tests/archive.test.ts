import assert from 'node:assert/strict';
import { applyAction, expireClock, newRoom, type Room } from '../lib/game';
import {
  archiveGame,
  deserializeArchive,
  serializeArchive,
  replayArchive,
  mergeGame,
  newestGames,
  syncArchives,
  archiveLabel,
  tallyGames,
  opponentScope,
  aiRecord,
  type ArchivedGame,
  type ArchiveMode,
} from '../lib/archive';
import {
  findArchivedGame,
  nextAccountGames,
  readAccountGames,
  settleArchive,
  syncAccountArchive,
  uploadToAccount,
  verifiedAccountGames,
  ACCOUNT_GAMES,
} from '../lib/archive-sync';
import { gameArchive } from '../lib/archive-storage';
import {
  saveDaily,
  trainingDays,
  readDrills,
  rememberDrill,
} from '../lib/training';
import { deleteAccountHere, signOutHere } from '../lib/use-account';
import {
  createArchiveStore,
  localArchiveBackend,
  type ArchiveBackend,
} from '../lib/archive-storage';
import {
  AI_LEVELS,
  boardFen,
  engineMove,
  squareToEngine,
  type AiLevel,
} from '../lib/ai-game';
import { initialBoard, legalMove, moveBoard, opposite } from '../lib/xiangqi';

const now = Date.parse('2026-11-02T04:00:00Z');
function fresh() {
  const room = newRoom('archive-test', { id: 'red', name: '红棋友' }, 0, now);
  applyAction(room, 'black', { action: 'join', name: '黑棋友' }, now);
  return room;
}
function record(
  room: Room,
  id = 'friend:one',
  mode: ArchiveMode = { kind: 'friend' },
): ArchivedGame {
  return archiveGame(room, {
    id,
    mode,
    viewerSide: 'red',
    date: new Date(now).toISOString(),
  });
}
function roundTrip(room: Room, mode: ArchiveMode) {
  const saved = record(room, 'test', mode);
  const loaded = deserializeArchive(serializeArchive(saved));
  assert(loaded);
  assert.deepEqual(loaded, saved);
  let board = initialBoard(),
    side = 'red' as const as 'red' | 'black';
  for (const move of room.history) {
    assert(legalMove(board, move.from, move.to, side));
    board = moveBoard(board, move.from, move.to);
    side = opposite(side);
  }
  assert.equal(boardFen(board, side), saved.finalFen);
  const replay = replayArchive(loaded);
  assert.deepEqual(replay.board, room.board);
  assert.deepEqual(replay.result, room.result);
  assert.equal(replay.turn, room.turn);
  assert.deepEqual(
    replay.history.map((m) => m.text),
    room.history.map((m) => m.text),
  );
  assert.equal(loaded.players.black, '黑棋友');
  assert(!serializeArchive(saved).includes('clocks'));
}
assert.throws(() => record(fresh()));
for (const ending of [
  'resign-red',
  'resign-black',
  'draw',
  'timeout',
  'repetition',
]) {
  const room = fresh();
  if (ending === 'repetition') {
    for (let i = 0; i < 2; i++)
      for (const [from, to] of [
        [82, 63],
        [1, 18],
        [63, 82],
        [18, 1],
      ])
        applyAction(room, room.turn, { action: 'move', from, to }, now);
  } else {
    applyAction(room, 'red', { action: 'move', from: 64, to: 1 }, now);
    applyAction(room, 'black', { action: 'move', from: 0, to: 1 }, now);
    if (ending.startsWith('resign'))
      applyAction(
        room,
        ending.endsWith('red') ? 'red' : 'black',
        { action: 'resign' },
        now,
      );
    else if (ending === 'draw') {
      applyAction(room, 'red', { action: 'offer-draw' }, now);
      applyAction(room, 'black', { action: 'respond', accept: true }, now);
    } else {
      room.clockMinutes = 1;
      room.clocks.red = 0;
      expireClock(room, now);
    }
  }
  for (const mode of [
    { kind: 'friend' },
    { kind: 'ai', level: 'hard' },
  ] as ArchiveMode[])
    roundTrip(room, mode);
}
const zero = fresh();
applyAction(zero, 'red', { action: 'resign' }, now);
// Every level keeps its archived games, the ones from before the ladder included.
for (const level of Object.keys(AI_LEVELS) as AiLevel[])
  roundTrip(zero, { kind: 'ai', level });
const game = record(zero);
assert.equal(archiveLabel(game).result, '负');
assert.equal(archiveLabel({ ...game, viewerSide: 'black' }).result, '胜');
assert.equal(
  archiveLabel({ ...game, viewerSide: null }).opponent,
  '红棋友 / 黑棋友',
);
// The record against a level counts only that level's games, from the viewer's side.
const vsStarter = { ...game, mode: { kind: 'ai', level: 'starter' } } as const;
assert.deepEqual(
  aiRecord(
    [
      vsStarter,
      { ...vsStarter, viewerSide: 'black' },
      { ...vsStarter, result: { winner: 'draw', reason: '三次重复局面' } },
      { ...vsStarter, viewerSide: null },
      // A handicap or a chosen opening is no measure of the level.
      { ...vsStarter, startFen: 'r1bakabnr/9/9/9/9/9/9/9/9/RNBAKABNR w' },
      { ...vsStarter, preset: 1 },
      { ...game, mode: { kind: 'ai', level: 'easy' } },
      game,
    ],
    'starter',
  ),
  { won: 1, drawn: 1, lost: 1 },
);
// How many moves were set out before play is kept, and must fit the game. One more than were
// made: the player gave up before the computer made the last of them.
for (const preset of [1, 2, 3]) {
  const practised = { ...vsStarter, moves: ['h3e3', 'h10g8'], preset };
  assert.deepEqual(deserializeArchive(serializeArchive(practised)), practised);
}
const practised = { ...vsStarter, moves: ['h3e3', 'h10g8'], preset: 2 };
for (const preset of [0, -1, 1.5, '1', 4])
  assert.equal(
    deserializeArchive(JSON.stringify({ ...practised, preset })),
    null,
  );
assert.equal(deserializeArchive('{bad json'), null);
assert.equal(deserializeArchive(JSON.stringify({ ...game, version: 2 })), null);
assert.equal(
  deserializeArchive(JSON.stringify({ ...game, moves: ['a0a1'] })),
  null,
);
assert.throws(() => replayArchive({ ...game, moves: ['a4a9'] }));
assert.throws(() => replayArchive({ ...game, finalFen: 'wrong' }));
assert.throws(() =>
  replayArchive({ ...game, result: { winner: 'red', reason: '红方认输' } }),
);
// A chariot chasing an unguarded cannon from the opening position: ruled lost for the chaser
// now, drawn as a threefold repetition in games saved before the chase rules.
const chased = fresh();
const lead = ['a1a2', 'b8d8', 'a2d2', 'd8f8', 'd2f2', 'f8d8'];
for (const token of [...lead, 'f2d2', 'd8f8', 'd2f2', 'f8d8', 'f2d2']) {
  assert.equal(chased.result, null);
  const from = (10 - Number(token[1])) * 9 + token.charCodeAt(0) - 97;
  const to = (10 - Number(token[3])) * 9 + token.charCodeAt(2) - 97;
  applyAction(chased, chased.turn, { action: 'move', from, to }, now);
}
assert.deepEqual(chased.result, { winner: 'black', reason: '长捉判负' });
const chasedGame = record(chased, 'friend:chased');
assert.deepEqual(replayArchive(chasedGame).result, chased.result);
const drawnThen = {
  ...chasedGame,
  result: { winner: 'draw' as const, reason: '三次重复局面' },
};
assert.deepEqual(replayArchive(drawnThen).result, drawnThen.result);
// Only that one older ruling is kept: any other difference is still a mismatch.
assert.throws(() =>
  replayArchive({
    ...chasedGame,
    result: { winner: 'red', reason: '长捉判负' },
  }),
);
assert.throws(() =>
  replayArchive({
    ...chasedGame,
    result: { winner: 'draw', reason: '双方同意和棋' },
  }),
);
// A game that trades every chariot, horse, cannon and soldier: drawn on the capture of the last
// one now; a game saved before that rule, which played on and agreed a draw, replays as played.
const bareLine = [
  'b3b10',
  'a10b10',
  'h3h10',
  'i10h10',
  'i1i3',
  'b8b3',
  'i3b3',
  'b10b3',
  'a1a3',
  'b3a3',
  'b1a3',
  'd10e9',
  'g1e3',
  'h8d8',
  'h1i3',
  'h10h1',
  'i3h1',
  'd8d7',
  'f1e2',
  'd7d3',
  'e2d3',
  'c10e8',
  'h1i3',
  'g10i8',
  'e3g5',
  'g7g6',
  'i3g2',
  'e8c10',
  'e1e2',
  'g6g5',
  'g4g5',
  'e9f8',
  'g5g6',
  'i8g6',
  'g2i1',
  'g6i8',
  'e2f2',
  'i8g6',
  'f2f3',
  'a7a6',
  'a4a5',
  'a6a5',
  'a3b5',
  'a5b5',
  'c4c5',
  'b5c5',
  'e4e5',
  'e7e6',
  'e5e6',
  'g6e8',
  'e6f6',
  'f10e9',
  'f6g6',
  'e8g6',
  'c1e3',
  'c10e8',
  'e3c5',
  'e8g10',
  'c5e3',
  'e9f10',
  'e3c5',
  'g6e8',
  'f3f2',
  'e10e9',
  'i1g2',
  'i7i6',
  'i4i5',
  'i6i5',
  'g2h4',
  'c7c6',
  'h4g6',
  'e8g6',
  'c5a3',
  'c6c5',
  'a3c5',
  'e9f9',
  'c5a3',
  'i5i4',
  'd3e2',
  'g6i8',
  'e2f3',
  'f9e9',
  'f2f1',
  'e9e8',
  'd1e2',
  'i8g6',
  'f1f2',
  'e8e9',
  'a3c1',
  'e9e10',
  'c1a3',
  'g6i8',
  'e2f1',
  'i4h4',
  'a3c1',
  'i8g6',
  'f3e2',
  'e10d10',
  'c1e3',
  'g10e8',
  'e3c5',
  'f10e9',
  'e2d1',
  'g6i8',
  'f2f3',
  'e8c10',
  'f3f2',
  'e9f10',
  'f1e2',
  'i8g10',
  'c5e3',
  'c10a8',
  'e3c1',
  'd10d9',
  'f2f1',
  'd9e9',
  'f1e1',
  'a8c6',
  'c1a3',
  'h4g4',
  'a3c5',
  'c6e8',
  'c5a3',
  'e9f9',
  'e2d3',
  'f9e9',
  'e1e2',
  'e9f9',
  'e2e3',
  'g4g3',
  'd1e2',
  'g3h3',
  'e2d1',
  'f8e9',
  'd1e2',
  'e9d8',
  'e2f1',
  'e8c6',
  'a3c1',
  'g10i8',
  'f1e2',
  'c6a8',
  'e2f3',
  'a8c10',
  'f3e2',
  'i8g10',
  'e2d1',
  'h3g3',
  'e3e2',
  'd8e9',
  'e2d2',
  'g3f3',
  'd2e2',
  'c10e8',
  'c1e3',
  'e9d10',
  'e3g5',
  'f3g3',
  'g5i3',
  'g3g2',
  'e2d2',
  'g2g1',
  'i3g1',
];
const play = (room: Room, token: string) =>
  applyAction(room, room.turn, { action: 'move', ...engineMove(token)! }, now);
const bare = fresh();
for (const token of bareLine) {
  assert.equal(bare.result, null, token);
  play(bare, token);
}
assert.deepEqual(bare.result, { winner: 'draw', reason: '双方均无进攻子力' });
const bareGame = record(bare, 'friend:bare');
assert.deepEqual(replayArchive(bareGame).result, bare.result);
const playedOn = fresh();
for (const token of bareLine) play(playedOn, token);
playedOn.result = null;
const step = playedOn.board.findIndex(
  (p, i) =>
    p?.side === playedOn.turn &&
    Array.from({ length: 90 }, (_, to) => to).some((to) =>
      legalMove(playedOn.board, i, to, playedOn.turn),
    ),
);
const target = Array.from({ length: 90 }, (_, to) => to).find((to) =>
  legalMove(playedOn.board, step, to, playedOn.turn),
)!;
playedOn.board = moveBoard(playedOn.board, step, target);
playedOn.turn = opposite(playedOn.turn);
const agreedThen: ArchivedGame = {
  ...bareGame,
  moves: [...bareGame.moves, squareToEngine(step) + squareToEngine(target)],
  result: { winner: 'draw', reason: '双方同意和棋' },
  finalFen: boardFen(playedOn.board, playedOn.turn),
};
assert.deepEqual(replayArchive(agreedThen).result, agreedThen.result);
// Or it went on until the bare position itself had come up three times (one from before the
// rule, 275 moves long, could not be opened): both generals step out and back, twice.
const circling = fresh();
for (const token of bareLine) play(circling, token);
const outAndBack = (room: Room, side: 'red' | 'black') => {
  const from = room.board.findIndex((p) => p?.side === side && p.kind === 'k');
  const to = room.board.findIndex((_, to) =>
    legalMove(room.board, from, to, side),
  );
  assert(to >= 0);
  return [squareToEngine(from), squareToEngine(to)];
};
const first = circling.turn;
const cycle = [
  outAndBack(circling, first),
  outAndBack(circling, opposite(first)),
];
const circled = [
  ...cycle.map(([a, b]) => a + b),
  ...cycle.map(([a, b]) => b + a),
];
for (const token of [...circled, ...circled]) {
  circling.result = null;
  play(circling, token);
}
const repeatedThen: ArchivedGame = {
  ...bareGame,
  moves: [...bareGame.moves, ...circled, ...circled],
  result: { winner: 'draw', reason: '三次重复局面' },
  finalFen: boardFen(circling.board, circling.turn),
};
assert.deepEqual(replayArchive(repeatedThen).result, repeatedThen.result);
assert.equal(
  replayArchive(repeatedThen).history.length,
  bareLine.length + circled.length * 2,
);
// A record that only claims so is still turned away.
assert.throws(() =>
  replayArchive({
    ...repeatedThen,
    moves: [...bareGame.moves, ...circled],
  }),
);
assert.throws(() =>
  replayArchive({
    ...repeatedThen,
    result: { winner: 'draw', reason: '连续 60 回合未吃子' },
  }),
);
const many = Array.from({ length: 205 }, (_, i) => ({
  ...game,
  id: `game-${i}`,
  date: new Date(now + i * 1000).toISOString(),
}));
assert.equal(newestGames(many).length, 200);
assert.equal(newestGames(many)[0].id, 'game-204');
assert.equal(newestGames(many).at(-1)!.id, 'game-5');
assert.equal(
  mergeGame([game], { ...game, date: new Date(now + 9999).toISOString() })
    .length,
  1,
);
assert.equal(
  mergeGame([game], { ...game, date: new Date(now + 9999).toISOString() })[0]
    .date,
  game.date,
);
const minutes = (n: number) => new Date(now + n * 60000).toISOString();
const ids = (games: ArchivedGame[]) => games.map((entry) => entry.id);
// 再蒸一下 and another ending: the last one counts, here and on the account.
const lostFirst = { ...game, id: 'again', date: minutes(1) };
const wonThen: ArchivedGame = {
  ...lostFirst,
  moves: ['h3e3'],
  result: { winner: 'red', reason: '将死' },
  date: minutes(2),
};
assert.deepEqual(mergeGame([lostFirst], wonThen), [wonThen]);
assert.deepEqual(
  mergeGame([wonThen], lostFirst),
  [wonThen],
  '断线的旧标签页存来前一次的结局：不理会',
);
{
  const ai = { kind: 'ai', level: 'hard' } as const;
  assert.deepEqual(
    mergeGame([{ ...wonThen, mode: ai }], { ...lostFirst, mode: ai }),
    [{ ...lostFirst, mode: ai, date: wonThen.date }],
    '人机局中途本机时间被拨回：仍记最后的结局',
  );
}
{
  const both = (one: ArchivedGame, two: ArchivedGame) => {
    const { games, upload } = syncArchives([one], [two]);
    return [games, upload];
  };
  assert.deepEqual(
    both(wonThen, lostFirst),
    [[wonThen], [wonThen]],
    '账号停在前一次的结局：补传',
  );
  const asBefore = { ...wonThen, date: lostFirst.date };
  assert.deepEqual(
    both(asBefore, lostFirst),
    [[asBefore], [asBefore]],
    '修复前留下的记录（日期相同、结局不同）也补传',
  );
  assert.deepEqual(
    both(lostFirst, wonThen),
    [[wonThen], []],
    '别的设备上后来又下完：列出后来的结局',
  );
  assert.deepEqual(both({ ...wonThen, date: minutes(9) }, wonThen), [
    [wonThen],
    [],
  ]);
}
const local = [
  { ...game, id: 'both', date: minutes(5) },
  { ...game, id: 'local-only', date: minutes(3) },
];
const server = [
  { ...game, id: 'both', date: minutes(5) },
  { ...game, id: 'server-only', date: minutes(4) },
];
const synced = syncArchives(local, server);
assert.deepEqual(ids(synced.games), ['both', 'server-only', 'local-only']);
assert.deepEqual(ids(synced.upload), ['local-only']);
assert.deepEqual(ids(syncArchives(local, []).upload), ['both', 'local-only']);
assert.deepEqual(syncArchives([], server).upload, []);
// The account already holds 200 newer games: an older local one would be dropped again.
const full = newestGames(many);
const ancient = { ...game, id: 'ancient', date: minutes(-10) };
assert.deepEqual(syncArchives([ancient], full).upload, []);
assert.deepEqual(syncArchives([ancient], full).games, full);
const latest = { ...game, id: 'latest', date: minutes(9999) };
assert.deepEqual(ids(syncArchives([latest], full).upload), ['latest']);
assert.equal(syncArchives([latest], full).games.length, 200);
assert.equal(syncArchives([latest], full).games[0].id, 'latest');
const huge = {
  ...game,
  id: 'huge',
  players: { red: '长'.repeat(40000), black: '黑棋友' },
};
assert.deepEqual(syncArchives([huge], []).upload, [], '太大的不上传');
assert.deepEqual(ids(syncArchives([huge], []).games), ['huge'], '本机照常显示');
// The account's games kept here: a whole read, then only what came since its cursor.
{
  const page = (
    games: ArchivedGame[],
    cursor: number | null,
    owner = 'a1',
  ) => ({
    games: games as unknown[],
    next: null,
    cursor,
    owner,
  });
  const first = nextAccountGames(
    null,
    [page([server[0]], 100), page([server[1]], 120)],
    now,
  );
  assert.deepEqual(
    { owner: first.owner, cursor: first.cursor, read: first.read },
    { owner: 'a1', cursor: 120, read: now },
    '整份读完：游标取最新收到的那盘',
  );
  assert.deepEqual(ids(first.games), ['both', 'server-only']);
  const added = { ...game, id: 'from-phone', date: minutes(6) };
  // The last game seen comes again (same millisecond): kept once.
  const later = nextAccountGames(
    first,
    [page([added, server[1]], 150)],
    now + 1000,
  );
  assert.deepEqual(ids(later.games), ['from-phone', 'both', 'server-only']);
  assert.equal(later.cursor, 150);
  assert.equal(later.read, now, '增量不算整份重读');
  assert.equal(
    nextAccountGames(later, [page([], null)], now + 2000).cursor,
    150,
    '没有新对局时游标不动',
  );
  const other = nextAccountGames(later, [page([added], 90, 'b2')], now + 3000);
  assert.deepEqual(
    { owner: other.owner, cursor: other.cursor, games: ids(other.games) },
    { owner: 'b2', cursor: 90, games: ['from-phone'] },
    '换了账号就不沿用旧账号的对局',
  );
  const kept = new Map<string, string>([
    [ACCOUNT_GAMES, JSON.stringify(later)],
  ]);
  const store = { getItem: (key: string) => kept.get(key) ?? null };
  assert.deepEqual(readAccountGames(store), later);
  kept.set(ACCOUNT_GAMES, '{bad json');
  assert.equal(readAccountGames(store), null, '读不出来就当没有');
  kept.set(ACCOUNT_GAMES, JSON.stringify({ ...later, cursor: 'x' }));
  assert.equal(readAccountGames(store), null);
  assert.equal(readAccountGames(null), null);
}
const values = new Map<string, string>();
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => {
    values.set(key, value);
  },
};
const fallback = localArchiveBackend(storage);
const failed: ArchiveBackend = {
  async list() {
    throw new Error('IDB blocked');
  },
  async save() {
    throw new Error('IDB blocked');
  },
  async clear() {
    throw new Error('IDB blocked');
  },
};
const store = createArchiveStore(failed, fallback);
await store.save(game);
await store.save(game);
assert.equal((await store.list()).length, 1);
for (const entry of many) await store.save(entry);
assert.equal((await store.list()).length, 200);
const inMemory: ArchivedGame[] = [
  { ...game, id: 'primary', date: new Date(now + 300000).toISOString() },
];
const primary: ArchiveBackend = {
  async list() {
    return inMemory;
  },
  async save(entry) {
    inMemory.splice(0, inMemory.length, ...mergeGame(inMemory, entry));
  },
  async clear() {
    inMemory.splice(0);
  },
};
assert.equal(
  (await createArchiveStore(primary, fallback).list())[0].id,
  'primary',
);
await createArchiveStore(primary, failed).save(game);
assert.equal(inMemory.length, 2);
await assert.rejects(() => createArchiveStore(failed, failed).save(game));
await assert.rejects(() => createArchiveStore(failed, failed).list());
// Signing out clears both stores; one that cannot be cleared but still lists games fails it.
await createArchiveStore(primary, fallback).clear();
assert.deepEqual(await createArchiveStore(primary, fallback).list(), []);
await store.save(game);
await store.clear();
assert.deepEqual(await store.list(), [], 'IndexedDB 打不开时也清掉备用存储');
await fallback.save(game);
const stuck: ArchiveBackend = { ...fallback, clear: () => failed.clear() };
await assert.rejects(() => createArchiveStore(failed, stuck).clear());
await fallback.clear();
values.set('chuhan-archive', 'bad data');
assert.deepEqual(await fallback.list(), []);
// The record under a finished game: earlier games against the same opponent, from the
// side the viewer played each time, and this game once even if it is already saved.
{
  const resigned = fresh();
  applyAction(resigned, 'red', { action: 'resign' }, now);
  const base = record(resigned, 'x');
  const game = (
    id: string,
    winner: 'red' | 'black' | 'draw',
    viewerSide: 'red' | 'black' | null,
    mode: ArchiveMode = { kind: 'ai', level: 'medium' },
  ): ArchivedGame => ({
    ...base,
    id,
    mode,
    viewerSide,
    result: { winner, reason: winner === 'draw' ? '双方同意和棋' : '将死' },
  });
  const saved = [
    game('a', 'red', 'red'),
    game('b', 'red', 'black'),
    game('c', 'draw', 'black'),
    game('d', 'black', null),
    game('e', 'red', 'red', { kind: 'friend' }),
    game('now', 'black', 'black'),
    { ...game('preset', 'red', 'red'), preset: 1 },
  ];
  const tally = tallyGames(saved, (g) => g.mode.kind === 'ai', {
    id: 'now',
    result: { winner: 'black', reason: '将死' },
    viewerSide: 'black',
  });
  assert.deepEqual(tally, { won: 2, drawn: 1, lost: 1 });
  assert.equal(opponentScope(game('ai:s:2', 'red', 'red')), 'ai:medium');
  assert.equal(
    opponentScope(game('friend:room9:3', 'red', 'red', { kind: 'friend' })),
    'room:room9',
  );
  assert.deepEqual(
    tallyGames([], () => true, {
      id: 'only',
      result: { winner: 'draw', reason: '双方同意和棋' },
      viewerSide: 'red',
    }),
    { won: 0, drawn: 1, lost: 0 },
  );
}
// The account's copy here has the game's first ending: a later one is still sent, and the
// first is not sent again. One that ended again on another device is listed and opened as
// it ended there, and this browser's record of it stays as it was.
{
  const kept = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
  });
  const copy = (games: ArchivedGame[]) =>
    kept.set(
      ACCOUNT_GAMES,
      JSON.stringify({ owner: 'a1', cursor: 1, read: now, games }),
    );
  const sent: ArchivedGame[] = [];
  Object.assign(globalThis, {
    fetch: async (url: string, init: RequestInit) => {
      if (url.includes('?id=')) return Response.json({ game: wonThen });
      if (init.method !== 'POST')
        return Response.json({
          games: [wonThen],
          next: null,
          cursor: 2,
          owner: 'a1',
        });
      sent.push(JSON.parse(init.body as string) as ArchivedGame);
      return new Response(null, { status: 204 });
    },
  });
  copy([lostFirst]);
  await uploadToAccount(lostFirst);
  assert.deepEqual(sent, []);
  await uploadToAccount(wonThen);
  await uploadToAccount(wonThen);
  assert.deepEqual(sent, [wonThen]);
  assert.deepEqual(readAccountGames()?.games, [wonThen]);
  await uploadToAccount(lostFirst);
  assert.equal(sent.length, 1);
  copy([lostFirst]);
  assert.deepEqual(await verifiedAccountGames(), [wonThen]);
  await gameArchive().save(lostFirst);
  assert.deepEqual(await findArchivedGame('again'), lostFirst);
  assert.deepEqual(await syncAccountArchive(await gameArchive().list(), now), [
    wonThen,
  ]);
  assert.deepEqual(await findArchivedGame('again'), wonThen);
  assert.deepEqual(await gameArchive().list(), [lostFirst]);
  assert.equal(sent.length, 1);
  await gameArchive().clear();
}
// Signing out: this browser's games go up to the account before 最近对局 leaves it. One the
// account turns down as broken is passed over; no answer at all stops the sign-out.
{
  const kept = new Map<string, string>();
  Object.assign(globalThis, {
    localStorage: {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    },
  });
  await gameArchive().save({ ...game, id: 'broken' });
  await gameArchive().save({ ...game, id: 'fine' });
  const sent: string[] = [];
  Object.assign(globalThis, {
    fetch: async (_url: string, init: RequestInit) => {
      const id = (JSON.parse(init.body as string) as ArchivedGame).id;
      sent.push(id);
      return new Response(null, { status: id === 'broken' ? 400 : 204 });
    },
  });
  await settleArchive();
  assert.deepEqual(sent.sort(), ['broken', 'fine']);
  Object.assign(globalThis, {
    fetch: async () => {
      throw new TypeError('Failed to fetch');
    },
  });
  await assert.rejects(
    () => settleArchive(),
    '断网时不能退出，免得对局还没上传就被清掉',
  );
  await gameArchive().clear();
  assert.deepEqual(await gameArchive().list(), []);
  // The session ended while the page was open (it ran out, or another tab signed out): the
  // account turns every upload down, and signing out still goes through and clears this
  // browser instead of failing at every press.
  await gameArchive().save({ ...game, id: 'late' });
  kept.set('chuhan-endgames-stars', JSON.stringify({ 'b-285a41': 3 }));
  kept.set('chuhan-endgames-last', 'b-285a41');
  saveDaily(localStorage, 123, 'b-285a41', 3);
  rememberDrill(localStorage, '123-123-1');
  const asked: string[] = [];
  Object.assign(globalThis, {
    fetch: async (url: string) => {
      asked.push(url);
      return url === '/api/auth/logout'
        ? new Response(null, { status: 204 })
        : Response.json(
            { error: '请先登录', code: 'sign-in-required' },
            { status: 401 },
          );
    },
  });
  await signOutHere();
  assert(asked.includes('/api/auth/logout'), '登录已失效也要请服务器清掉登录');
  assert.deepEqual(await gameArchive().list(), []);
  assert.equal(kept.get('chuhan-endgames-stars'), undefined);
  assert.equal(kept.get('chuhan-endgames-last'), undefined);
  assert.equal(trainingDays(localStorage).size, 0);
  assert.equal(readDrills(localStorage).size, 0);
  // Offline it still waits for a line, as before.
  saveDaily(localStorage, 124, 'b-285a41', 2);
  await gameArchive().save({ ...game, id: 'offline' });
  Object.assign(globalThis, {
    fetch: async () => {
      throw new TypeError('Failed to fetch');
    },
  });
  await assert.rejects(() => signOutHere());
  rememberDrill(localStorage, '123-123-2');
  await assert.rejects(() => deleteAccountHere());
  assert.equal(trainingDays(localStorage).get(124)?.stars, 2);
  assert.equal(readDrills(localStorage).size, 1);
  Object.assign(globalThis, {
    fetch: async (url: string, init: RequestInit) => {
      assert.equal(url, '/api/me');
      assert.equal(init.method, 'DELETE');
      return new Response(null, { status: 204 });
    },
  });
  await deleteAccountHere();
  assert.equal(trainingDays(localStorage).size, 0);
  assert.equal(readDrills(localStorage).size, 0);
  // Local games survive account deletion, as the confirmation promises.
  assert.equal((await gameArchive().list()).length, 1);
  await gameArchive().clear();
}
console.log(
  '✓ 存档往返、终局战绩统计、吃子重放、认输/超时/提和/规则终局、非法数据拒绝、去重、再次结束记最后的结局、200 局上限、账号同步合并与存储降级',
);
