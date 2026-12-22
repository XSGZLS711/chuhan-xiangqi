import assert from 'node:assert/strict';
import {
  analyseGame,
  analysisEvaluation,
  analysisMode,
  GAME_ANALYSIS_PROFILES,
  GAME_ANALYSIS_QUICK,
} from '../lib/analyse-game';
import {
  createAiMatch,
  playAiMove,
  resignAiMatch,
  squareToEngine,
} from '../lib/ai-game';
import type { SearchOptions } from '../lib/ai-engine';
import type { GameAnalysis } from '../lib/game-analysis';
import { legalTargets, type Side } from '../lib/xiangqi';
import { applyAction } from '../lib/game';

const room = resignAiMatch(
  playAiMove(playAiMove(createAiMatch('red', 'medium'), 54, 45), 27, 36),
).room;
const calls: SearchOptions[] = [];
// The first move drops from 400 to `dropTo`: by default a blunder worth checking deeper.
const fakeEngine = (dropTo: number) => ({
  async search(options: SearchOptions) {
    calls.push(options);
    const index = options.position.split(' moves ')[1]?.split(' ').length ?? 0;
    const token = options.searchMoves?.[0] ?? ['h3e3', 'a7a6', 'c4c5'][index];
    const cp = index === 0 ? (options.searchMoves ? dropTo : 400) : 700;
    options.onInfo?.({ depth: 12, cp, pv: [token] });
    return token;
  },
});
const engine = fakeEngine(-100);
let partial: GameAnalysis | undefined;
const done = await analyseGame(room, {
  gameId: 'test',
  engine,
  signal: new AbortController().signal,
  onProgress(result) {
    partial ??= result;
  },
});
assert.equal(
  done.moves.filter((entry) => entry.status === 'complete').length,
  2,
);
// The first move is a blunder: its three searches run again, deeper. The second reuses the
// position after the first.
assert.equal(calls.length, 8, '相邻步复用走后最佳搜索，问题着加深重算');
assert.deepEqual(
  calls.map((call) => call.searchMoves),
  [
    undefined,
    ['a4a5'],
    undefined,
    undefined,
    ['a4a5'],
    undefined,
    ['a7a6'],
    undefined,
  ],
);
assert.deepEqual(
  calls.map((call) => call.turn),
  ['red', 'red', 'black', 'red', 'red', 'black', 'black', 'red'],
);
assert.deepEqual(
  calls.map((call) => call.time),
  [1000, 1000, 1000, 2500, 2500, 2500, 1000, 1000],
  '问题着重算用两倍半时间',
);
assert(
  calls.every((call) => call.minDepth && call.cap && call.cap > call.time),
);
assert.deepEqual(
  calls.map((call) => call.multiPv),
  [3, undefined, 3, 3, undefined, 3, undefined, 3],
  '未限定的搜索同时找三条线',
);
assert.equal(
  done.profile,
  GAME_ANALYSIS_PROFILES.classical,
  '没有网络就记为经典评估',
);
const first = done.moves[0];
assert.equal(first.status, 'complete');
if (first.status === 'complete') {
  assert.equal(
    first.analysis.rating,
    'blunder',
    '实际着评级使用 searchmoves 分数',
  );
  assert.deepEqual(first.analysis.played?.score, { kind: 'cp', value: -100 });
  assert.deepEqual(
    first.analysis.after.score,
    { kind: 'cp', value: 700 },
    '走后反驳仍保留独立搜索结果',
  );
}
assert.equal(partial?.moves[1].status, 'pending', '进度快照不能被后续任务修改');
// The quick analysis: shorter searches, and a move the engine named among its lines takes
// that line's score instead of a search of its own.
calls.length = 0;
const named = {
  async search(options: SearchOptions) {
    calls.push(options);
    const index = options.position.split(' moves ')[1]?.split(' ').length ?? 0;
    const token = options.searchMoves?.[0] ?? ['h3e3', 'a7a6', 'c4c5'][index];
    options.onInfo?.({ depth: 8, cp: 50, pv: [token] });
    // The first position names the move played (a4a5) as its second line.
    if (index === 0 && !options.searchMoves)
      options.onLine?.({ depth: 8, cp: 20, pv: ['a4a5'], multipv: 2 });
    return token;
  },
};
const quick = await analyseGame(room, {
  gameId: 'test',
  engine: named,
  mode: 'quick',
  signal: new AbortController().signal,
  onProgress() {},
});
assert.equal(quick.profile, GAME_ANALYSIS_PROFILES.quickClassical);
assert.equal(analysisMode(quick.profile!), 'quick');
assert.equal(analysisMode(GAME_ANALYSIS_PROFILES.nnue), 'deep');
assert.deepEqual(
  calls.map((call) => call.searchMoves),
  [undefined, undefined, undefined],
  '快速分析：着法是最佳或在多线里，就不再单独搜',
);
assert(calls.every((call) => call.time === GAME_ANALYSIS_QUICK.time));
assert(GAME_ANALYSIS_QUICK.cap < GAME_ANALYSIS_QUICK.time * 10);
if (quick.moves[0].status === 'complete')
  assert.deepEqual(quick.moves[0].analysis.played?.score, {
    kind: 'cp',
    value: 20,
  });
// The quick analysis searches a move first rated 差 or 错 no deeper: the deep one does.
calls.length = 0;
await analyseGame(room, {
  gameId: 'test',
  engine,
  mode: 'quick',
  signal: new AbortController().signal,
  onProgress() {},
});
assert.deepEqual(
  calls.map((call) => call.time),
  [100, 100, 100, 100],
  '快速分析的问题着不加深重算',
);
// Losing most of the game in one move is plain at any depth: no second pass.
calls.length = 0;
const plain = await analyseGame(room, {
  gameId: 'test',
  engine: fakeEngine(-1000),
  signal: new AbortController().signal,
  onProgress() {},
});
assert.equal(calls.length, 5, '明显的错着不重算');
// The line is drawn by the engine's scores (400 to -180 here), not by the ratings' scale,
// on which this drop already costs half the game.
calls.length = 0;
await analyseGame(room, {
  gameId: 'test',
  engine: fakeEngine(-180),
  signal: new AbortController().signal,
  onProgress() {},
});
assert.equal(calls.length, 8, '差得不够远的错着仍加深重算');
assert.equal(
  plain.moves[0].status === 'complete' && plain.moves[0].analysis.rating,
  'blunder',
);
calls.length = 0;
await analyseGame(room, {
  gameId: 'test',
  engine,
  initial: partial,
  signal: new AbortController().signal,
  onProgress() {},
});
assert.equal(calls.length, 2, '续算跳过完整步，只补算缺失步');
const controller = new AbortController();
calls.length = 0;
await assert.rejects(
  analyseGame(room, {
    gameId: 'test',
    engine,
    signal: controller.signal,
    onProgress() {
      controller.abort();
    },
  }),
  { name: 'AbortError' },
);
assert.equal(calls.length, 6, '取消后不启动下一步搜索');
let failed: GameAnalysis | undefined;
await assert.rejects(
  analyseGame(room, {
    gameId: 'test',
    engine: {
      async search() {
        return 'a4a5';
      },
    },
    signal: new AbortController().signal,
    onProgress(result) {
      failed = result;
    },
  }),
  /完整评分/,
);
assert.equal(failed?.moves[0].status, 'failed');
assert.equal(failed?.moves[1].status, 'pending');
for (const turn of ['red', 'black'] as Side[]) {
  assert.deepEqual(
    analysisEvaluation({ depth: 4, mate: 2, pv: ['a4a5'] }, turn).score,
    { kind: 'mate', winner: 'red', plies: turn === 'red' ? 3 : 4 },
  );
  assert.deepEqual(
    analysisEvaluation({ depth: 4, mate: -2, pv: ['a4a5'] }, turn).score,
    { kind: 'mate', winner: 'black', plies: turn === 'black' ? 3 : 4 },
  );
}
assert.throws(() => analysisEvaluation({ depth: 0, cp: 0, pv: [] }, 'red'));
assert.throws(() => analysisEvaluation({ depth: 4, mate: 0, pv: [] }, 'black'));
// Natural draw is determined by our rules, not the recorded resignation metadata.
const repeated = createAiMatch('red', 'medium').room;
for (let i = 0; i < 2; i++)
  for (const [from, to] of [
    [82, 63],
    [1, 18],
    [63, 82],
    [18, 1],
  ])
    applyAction(repeated, repeated.turn, { action: 'move', from, to }, 0);
const repeatedCalls: SearchOptions[] = [];
const draws = await analyseGame(repeated, {
  gameId: 'draw',
  signal: new AbortController().signal,
  onProgress() {},
  engine: {
    async search(options) {
      repeatedCalls.push(options);
      const index =
        options.position.split(' moves ')[1]?.split(' ').length ?? 0;
      const board = repeated.history[index]?.before ?? repeated.board;
      let token = options.searchMoves?.[0];
      if (!token) {
        const from = board.findIndex(
          (piece, from) =>
            piece?.side === options.turn &&
            legalTargets(board, from).length > 0,
        );
        token =
          squareToEngine(from) + squareToEngine(legalTargets(board, from)[0]);
      }
      options.onInfo?.({ depth: 12, cp: 0, pv: [token] });
      return token;
    },
  },
});
const last = draws.moves.at(-1)!;
assert.equal(last.status, 'complete');
if (last.status === 'complete')
  assert.deepEqual(last.analysis.after.score, {
    kind: 'result',
    winner: 'draw',
  });
assert.equal(repeatedCalls.length, 16, '已结束局面不发送无走法搜索');
console.log('✓ 整局任务：限定评分、红黑视角、终局、进度、续算、缺分失败与取消');
