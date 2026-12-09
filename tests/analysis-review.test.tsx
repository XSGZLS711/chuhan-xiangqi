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

// The review's arrow is the engine's move in the position shown, so it starts from a piece
// on that board. It used to be the better move instead of the one just played, which the
// engine chose before it: when that was the same piece, its square was empty by then
// (Lucian's report from a review).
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
const reviewAt = (ply: number) =>
  renderToStaticMarkup(
    <ReviewScreen
      game={reviewed}
      history={history}
      finalBoard={match.room.board}
      flipped={false}
      ply={ply}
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
/** Where each best-move arrow starts and ends, from its tail and tip. */
const bestArrows = (markup: string) =>
  [
    ...markup.matchAll(
      /class="board-arrow best"><circle cx="(\d+)" cy="(\d+)"[^>]*><\/circle><line[^>]*><\/line><path d="M([\d.]+) ([\d.]+)L/g,
    ),
  ].map(([, cx, cy, tx, ty]) => {
    const square = (x: number, y: number) =>
      Math.round((y - 50) / 100) * 9 + Math.round((x - 50) / 100);
    return {
      from: square(Number(cx), Number(cy)),
      to: square(Number(tx), Number(ty)),
    };
  });
// After 車一平二, rated 错 (the engine wanted 車一进一): the board no longer has a
// chariot on 89, so no arrow may start there.
assert.equal(history[3].before[89], null);
for (const arrow of bestArrows(reviewAt(3)))
  assert(history[3].before[arrow.from], '箭头起点上要有棋子，不能从空格出发');
// Before that move, the arrow shows it: 車一进一 from where the chariot stands.
assert.deepEqual(bestArrows(reviewAt(2)), [{ from: 89, to: 80 }]);
assert.equal(history[2].before[89]?.kind, 'r');
console.log('✓ 复盘的箭头是当前局面下一步的推荐着，从棋子出发');
