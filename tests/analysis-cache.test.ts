import assert from 'node:assert/strict';
import { IDBObjectStore, indexedDB } from 'fake-indexeddb';
import {
  createAnalysisCache,
  indexedAnalysisBackend,
  restoreAnalysisCache,
  type CachedAnalysis,
} from '../lib/analysis-cache';
import { archiveGame, reviewedGame } from '../lib/archive';
import { GAME_ANALYSIS_PROFILES } from '../lib/analyse-game';
import { createAiMatch, playAiMove, resignAiMatch } from '../lib/ai-game';
import {
  bookRating,
  createGameAnalysis,
  completeMoveAnalysis,
  DEFAULT_ANALYSIS_CONFIG,
  type GameAnalysis,
  type PositionEvaluation,
} from '../lib/game-analysis';

const game = archiveGame(
  resignAiMatch(playAiMove(createAiMatch('red', 'medium'), 54, 45)).room,
  {
    id: 'cache:test',
    date: '2026-11-02T00:00:00Z',
    mode: { kind: 'ai', level: 'medium' },
    viewerSide: 'red',
  },
);
const evaluation = (cp: number, pv: string[]): PositionEvaluation => ({
  depth: 12,
  score: { kind: 'cp', value: cp },
  pv,
});
const empty = {
  ...createGameAnalysis(game.id, game.moves),
  profile: GAME_ANALYSIS_PROFILES.nnue,
};
const done = completeMoveAnalysis(
  empty,
  1,
  evaluation(400, ['h3e3']),
  evaluation(700, ['a7a6']),
  evaluation(-1000, ['a4a5']),
);
let stored: CachedAnalysis | undefined, quickStored: CachedAnalysis | undefined;
let reads = 0,
  writes = 0;
const cache = createAnalysisCache({
  async read(id, mode) {
    reads++;
    assert.equal(id, game.id);
    return mode === 'deep' ? stored : quickStored;
  },
  async write(entry) {
    writes++;
    if (entry.profile.includes('quick')) quickStored = structuredClone(entry);
    else stored = structuredClone(entry);
  },
});
assert.equal(await cache.load(game), null);
await cache.save(game, done);
assert.equal(writes, 1);
assert.deepEqual(await cache.load(game), done);
assert.equal(reads, 2);
assert.equal(await cache.load({ ...game, moves: ['c4c5'] }), null);
assert.equal(
  await cache.load({ ...game, result: { winner: 'red', reason: '黑方认输' } }),
  null,
);
assert.equal(await cache.load({ ...game, finalFen: 'changed' }), null);
assert.equal(
  await cache.load({ ...game, id: 'another' }).catch(() => null),
  null,
);
// An imported record that stops before the end has no result, and is kept all the same.
{
  let entry: CachedAnalysis | undefined;
  const open = reviewedGame(
    playAiMove(createAiMatch('red', 'medium'), 54, 45).room,
    {
      id: 'import:test',
      date: '2026-11-02T00:00:00Z',
      mode: { kind: 'friend' },
      viewerSide: null,
    },
  );
  assert.equal(open.result, null);
  const imported = createAnalysisCache({
    read: () => Promise.resolve(entry),
    write: (next) => Promise.resolve(void (entry = structuredClone(next))),
  });
  const analysis = { ...done, gameId: open.id };
  await imported.save(open, analysis);
  assert.deepEqual(await imported.load(open), analysis);
}
assert.equal(
  restoreAnalysisCache({ ...stored, profile: 'old-engine' }, game),
  null,
);
assert.equal(restoreAnalysisCache({ ...stored, version: 9 }, game), null);
// A classical analysis stays classical, and the two labels may not disagree.
const classical = {
  ...stored!,
  profile: GAME_ANALYSIS_PROFILES.classical,
  analysis: { ...stored!.analysis, profile: GAME_ANALYSIS_PROFILES.classical },
};
assert.equal(
  restoreAnalysisCache(classical, game)?.profile,
  GAME_ANALYSIS_PROFILES.classical,
);
assert.equal(
  restoreAnalysisCache(
    { ...classical, profile: GAME_ANALYSIS_PROFILES.nnue },
    game,
  ),
  null,
);
await assert.rejects(
  cache.save(game, { ...done, profile: undefined }),
  /引擎设置/,
);
assert.equal(
  restoreAnalysisCache({ ...stored, analysis: { ...done, moves: [] } }, game),
  null,
);
assert.equal(
  restoreAnalysisCache(
    {
      ...stored,
      analysis: {
        ...done,
        model: {
          ...done.model,
          config: { ...done.model.config, cpScale: 999 },
        },
      },
    },
    game,
  ),
  null,
);
// Saved with the scale of before (400): kept, and rated again with today's.
const older = completeMoveAnalysis(
  createGameAnalysis(game.id, game.moves, {
    ...DEFAULT_ANALYSIS_CONFIG,
    cpScale: 400,
  }),
  1,
  evaluation(0, ['h3e3']),
  evaluation(-60, ['a7a6']),
  evaluation(-60, ['a4a5']),
);
const ratingOf = (analysis: typeof older | null) => {
  const move = analysis?.moves[0];
  return move?.status === 'complete' ? move.analysis.rating : undefined;
};
assert.equal(ratingOf(older), null);
const rescaled = restoreAnalysisCache({ ...stored, analysis: older }, game);
assert.equal(rescaled?.model.config.cpScale, DEFAULT_ANALYSIS_CONFIG.cpScale);
assert.equal(ratingOf(rescaled), 'inaccuracy', '旧尺度的缓存按新尺度重算');
// A 中 of then can be a 差 now, but no deeper search confirmed it as one is today: it is marked
// so, however often it is saved again, and the mistake book leaves it out.
{
  const at400 = (cp: number, profile: string = GAME_ANALYSIS_PROFILES.nnue) => {
    const analysis = {
      ...completeMoveAnalysis(
        createGameAnalysis(game.id, game.moves, {
          ...DEFAULT_ANALYSIS_CONFIG,
          cpScale: 400,
        }),
        1,
        evaluation(0, ['h3e3']),
        evaluation(cp, ['a7a6']),
        evaluation(cp, ['a4a5']),
      ),
      profile,
    };
    return restoreAnalysisCache({ ...stored!, profile, analysis }, game);
  };
  const first = (analysis: GameAnalysis | null) => {
    const move = analysis?.moves[0];
    assert(move?.status === 'complete');
    return move.analysis;
  };
  const slip = at400(-120);
  assert.equal(first(slip).rating, 'mistake');
  assert.equal(first(slip).unchecked, true);
  assert.equal(bookRating(first(slip)), null);
  const again = restoreAnalysisCache({ ...stored, analysis: slip! }, game);
  assert.deepEqual(again, slip, '再存一次也留着标记');
  // It was a 差 then as well, and was searched again.
  assert.equal(first(at400(-200)).unchecked, undefined);
  assert.equal(bookRating(first(at400(-200))), 'mistake');
  // The quick analysis never searches deeper, so its ratings are today's as they are.
  const quickly = at400(-120, GAME_ANALYSIS_PROFILES.quickNnue);
  assert.equal(first(quickly).unchecked, undefined);
  assert.equal(bookRating(first(quickly)), 'mistake');
}
assert(stored);
const corrupt = structuredClone(stored);
if (corrupt.analysis.moves[0].status === 'complete')
  corrupt.analysis.moves[0].analysis.rating = 'inaccuracy';
const restored = restoreAnalysisCache(corrupt, game)!;
assert.equal(restored.moves[0].status, 'complete');
if (restored.moves[0].status === 'complete')
  assert.equal(
    restored.moves[0].analysis.rating,
    'blunder',
    '缓存评级按评分重算',
  );
const malformed = structuredClone(stored);
if (malformed.analysis.moves[0].status === 'complete')
  malformed.analysis.moves[0].analysis.played!.score = {
    kind: 'cp',
    value: NaN,
  };
assert.equal(restoreAnalysisCache(malformed, game), null);
await cache.save(game, empty);
assert.deepEqual(await cache.load(game), empty, '允许取消前的未完成结果');
const failed = structuredClone(empty);
failed.moves[0] = {
  ...failed.moves[0],
  status: 'failed',
  message: 'missing score',
};
await cache.save(game, failed);
assert.deepEqual(await cache.load(game), failed);
const unavailable = createAnalysisCache({
  async read() {
    throw new Error('blocked');
  },
  async write() {
    throw new Error('quota');
  },
});
await assert.rejects(unavailable.load(game), /blocked/);
await assert.rejects(unavailable.save(game, done), /quota/);
await assert.rejects(cache.save({ ...game, moves: [] }, done), /不匹配/);
// The quick analysis is kept apart from the deep one; neither stands in for the other.
const quick = { ...done, profile: GAME_ANALYSIS_PROFILES.quickNnue };
await cache.save(game, quick);
assert.deepEqual(await cache.load(game, 'quick'), quick);
assert.deepEqual(
  await cache.load(game, 'deep'),
  failed,
  '快速分析不覆盖深度分析',
);
assert.equal(restoreAnalysisCache(quickStored, game, 'deep'), null);
assert.equal(restoreAnalysisCache(stored, game, 'quick'), null);
// The browser's store: a save must not read the other games' analyses, only the first save
// of a game that makes one too many, and that one drops the oldest.
Object.assign(globalThis, { indexedDB });
let read = 0;
const spy = <K extends 'getAll' | 'openCursor'>(name: K) => {
  const original = IDBObjectStore.prototype[name] as (
    ...args: unknown[]
  ) => IDBRequest;
  IDBObjectStore.prototype[name] = function (
    this: IDBObjectStore,
    ...args: unknown[]
  ) {
    read++;
    return original.apply(this, args);
  } as (typeof IDBObjectStore.prototype)[K];
};
spy('getAll');
spy('openCursor');
const device = indexedAnalysisBackend();
const row = (n: number, updatedAt = n) =>
  device.write({ ...quickStored!, gameId: `game:${n}`, updatedAt });
// Game 1 is the oldest, though not the first by key.
await row(0, 500);
for (let n = 1; n < 200; n++) await row(n);
for (let move = 0; move < 5; move++) await row(7, 600 + move);
assert.equal(read, 0, '没超过上限时不读其他棋局');
await row(200);
assert.equal(read, 1);
assert.equal(await device.read('game:1', 'quick'), undefined, '删掉最旧的一盘');
for (const n of [0, 2, 7, 200])
  assert((await device.read(`game:${n}`, 'quick')) !== undefined);
await row(200, 700);
assert.equal(read, 1, '同一盘接着存不再清理');
console.log(
  '✓ 分析缓存：对局/引擎/参数失效、评分重建、部分结果、坏数据与存储失败',
);
