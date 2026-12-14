import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import GameRecord from '../components/game-record';
import ReviewScreen from '../components/review-screen';
import type { ArchivedGame } from '../lib/archive';
import type { useGameAnalysis } from '../lib/use-game-analysis';
import { createAiMatch, playAiMove, squareToEngine } from '../lib/ai-game';
import { createGameAnalysis, completeMoveAnalysis } from '../lib/game-analysis';
import { ratingReviewSelection } from '../lib/analysis-review';

let match = createAiMatch('red', 'medium');
for (const [from, to] of [
  [88, 69],
  [27, 36],
  [89, 88],
  [25, 88],
])
  match = playAiMove(match, from, to);
const history = match.room.history;
let analysis = createGameAnalysis(
  'test',
  history.map((move) => squareToEngine(move.from) + squareToEngine(move.to)),
);
analysis = completeMoveAnalysis(
  analysis,
  3,
  { depth: 12, score: { kind: 'cp', value: 400 }, pv: ['i1i2'] },
  { depth: 12, score: { kind: 'cp', value: -500 }, pv: ['h8h1'] },
  { depth: 12, score: { kind: 'cp', value: -600 }, pv: ['i1h1', 'h8h1'] },
);
const selection = ratingReviewSelection(history, analysis, 3);
assert.equal(selection?.index, 2);
assert.equal(selection?.recommendation, '車一进一');
assert.equal(history[selection!.index].before[89]?.kind, 'r');
assert.equal(history[selection!.index].before[88], null);
// Moves the engine rates as good as its best are named after it.
const withOthers = completeMoveAnalysis(
  analysis,
  3,
  {
    depth: 12,
    score: { kind: 'cp', value: 400 },
    pv: ['i1i2'],
    alternatives: [
      { depth: 12, score: { kind: 'cp', value: 395 }, pv: ['b1c3'] },
      { depth: 12, score: { kind: 'cp', value: -100 }, pv: ['a4a5'] },
    ],
  },
  { depth: 12, score: { kind: 'cp', value: -500 }, pv: ['h8h1'] },
  { depth: 12, score: { kind: 'cp', value: -600 }, pv: ['i1h1', 'h8h1'] },
);
assert.equal(
  ratingReviewSelection(history, withOthers, 3)?.recommendation,
  '車一进一 / 马八进七',
);
assert.equal(ratingReviewSelection(history, analysis, 0), null);
assert.equal(ratingReviewSelection(history, analysis, 5), null);
assert.equal(
  ratingReviewSelection(history, analysis, 1),
  null,
  '未完成着法没有评级',
);
const html = renderToStaticMarkup(
  <GameRecord
    history={history}
    index={2}
    analysis={analysis}
    ratedPly={3}
    onNavigate={() => {}}
    onLive={() => {}}
    onRatingSelect={() => {}}
  />,
);
assert(html.includes('第 3 步，错，查看走前推荐着'));
assert(html.includes('selected-rating'));
assert.equal((html.match(/class="move-rating/g) ?? []).length, 1);
const plain = renderToStaticMarkup(
  <GameRecord
    history={history}
    index={2}
    onNavigate={() => {}}
    onLive={() => {}}
  />,
);
assert(!plain.includes('move-rating'), '普通好友棋谱不出现分析徽章');
console.log('✓ 徽章呈现、走前跳转、合法中文推荐着与普通棋谱兼容');

// The review shows the board after the rated move, so the engine's better move starts from
// where the moved piece stood: that square must still show the piece, or the arrow starts
// from nothing (Lucian's report from a review).
const reviewed: ArchivedGame = {
  version: 1,
  id: 'review-arrow',
  round: 1,
  date: '2026-12-09T00:00:00.000Z',
  mode: { kind: 'ai', level: 'medium' },
  viewerSide: 'red',
  players: { red: '我方', black: '象棋 AI' },
  moves: analysis.moves.map((m) => m.move),
  result: { winner: 'red', reason: '红方认输' },
  finalFen: '',
};
const reviewMarkup = renderToStaticMarkup(
  <ReviewScreen
    game={reviewed}
    history={history}
    finalBoard={match.room.board}
    flipped={false}
    ply={3}
    onPly={() => {}}
    analysis={
      {
        analysis,
        status: 'complete',
        enabled: true,
        busy: false,
        mode: 'quick',
        deepDone: 0,
        deepComplete: false,
        start() {},
        deepen() {},
        cancel() {},
      } as unknown as ReturnType<typeof useGameAnalysis>
    }
    onExplore={() => {}}
    onExit={() => {}}
    exitTo="club"
  />,
);
// Where the arrow starts: its square, or (on boards before data-from) its tail's centre.
const arrowStart =
  /class="board-arrow best"(?: data-from="(\d+)")?><circle cx="(\d+)" cy="(\d+)"/.exec(
    reviewMarkup,
  );
assert(arrowStart, '第 3 步是错着，复盘画出更好的着法');
const startSquare = arrowStart[1]
  ? Number(arrowStart[1])
  : ((Number(arrowStart[3]) - 50) / 100) * 9 +
    (Number(arrowStart[2]) - 50) / 100;
assert.equal(startSquare, 89, '更好的着法是車一进一');
assert.equal(history[3].before[89], null, '走后局面里这一格已经空了');
const at = (n: number) =>
  `left:${(((n % 9) + 0.5) / 9) * 100}%;top:${((Math.floor(n / 9) + 0.5) / 10) * 100}%`;
assert(
  [...reviewMarkup.matchAll(/class="([^"]*)" style="([^"]*)"/g)].some(
    ([, cls, style]) =>
      /\bpiece-position\b/.test(cls) && style.startsWith(at(89)),
  ),
  '箭头起点上要有棋子（走前的位置），不能从空格出发',
);
console.log('✓ 复盘的推荐箭头从棋子出发，不从空格出发');
