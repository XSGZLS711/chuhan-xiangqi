import assert from 'node:assert/strict';
import { engineMove } from '../lib/ai-game';
import {
  analyseMove,
  completeMoveAnalysis,
  createGameAnalysis,
  DEFAULT_ANALYSIS_CONFIG,
  type AnalysisScore,
  type PositionEvaluation,
} from '../lib/game-analysis';
import {
  betterMoveArrow,
  drillAnswer,
  gameAccuracy,
  gamePhases,
  lineSteps,
  moveAccuracy,
  moveComparison,
  moveNumber,
  phaseOf,
  playedScore,
  reviewReport,
  reviewSeries,
  scoreAt,
  scoreText,
  scoreValue,
} from '../lib/review';
import { parseFen } from '../lib/position';
import {
  initialBoard,
  moveBoard,
  notation,
  opposite,
  type Board,
  type Move,
  type Piece,
  type Side,
} from '../lib/xiangqi';

let checks = 0;
function test(name: string, run: () => void) {
  run();
  checks++;
  console.log('✓ ' + name);
}
const SCALE = DEFAULT_ANALYSIS_CONFIG.cpScale;
const cp = (value: number): AnalysisScore => ({ kind: 'cp', value });
const evaluation = (
  score: AnalysisScore,
  pv: string[],
): PositionEvaluation => ({
  score,
  depth: 12,
  pv,
});
function play(tokens: string[]) {
  let board = initialBoard(),
    side: Side = 'red';
  const history: Move[] = [];
  for (const token of tokens) {
    const { from, to } = engineMove(token)!;
    history.push({
      from,
      to,
      text: notation(board, from, to),
      side,
      captured: board[to],
      check: false,
      before: board,
      clocks: { red: 0, black: 0 },
      quietBefore: 0,
    });
    board = moveBoard(board, from, to);
    side = opposite(side);
  }
  return { history, board };
}
// 炮二平五 马8进7 车一进一, with the last move rated as a mistake.
const OPENING = ['h3e3', 'h10g8', 'i1i2'];
function analysed() {
  const game = play(OPENING);
  let analysis = createGameAnalysis('t', OPENING);
  analysis = completeMoveAnalysis(
    analysis,
    1,
    evaluation(cp(20), ['h3e3', 'h10g8']),
    evaluation(cp(18), ['h10g8']),
    evaluation(cp(18), ['h3e3', 'h10g8']),
  );
  analysis = completeMoveAnalysis(
    analysis,
    2,
    evaluation(cp(18), ['h10g8']),
    evaluation(cp(25), ['h1g3']),
    evaluation(cp(25), ['h10g8', 'h1g3']),
  );
  analysis = completeMoveAnalysis(
    analysis,
    3,
    evaluation(cp(25), ['h1g3', 'i10h10']),
    evaluation(cp(-180), ['i10h10']),
    evaluation(cp(-180), ['i1i2', 'i10h10']),
  );
  return { ...game, analysis };
}

test('评分文字：红优、黑优、均势与杀棋', () => {
  assert.equal(scoreText(cp(133)), '红优 133');
  assert.equal(scoreText(cp(-767)), '黑优 767');
  assert.equal(scoreText(cp(4)), '均势');
  assert.equal(
    scoreText({ kind: 'mate', winner: 'red', plies: 3 }),
    '红方2步杀',
  );
  assert.equal(scoreText({ kind: 'mate', winner: 'black', plies: 0 }), '黑胜');
  assert.equal(scoreText(null), '分析中');
  assert.equal(scoreText({ kind: 'result', winner: 'draw' }), '和棋');
  assert.equal(scoreValue({ kind: 'result', winner: 'red' }), 1000);
  assert.equal(scoreValue(cp(5000)), 1000);
  assert.equal(scoreValue({ kind: 'mate', winner: 'black', plies: 2 }), -1000);
});

test('局势序列：起点用走前评分，之后用每步走后评分，未完成为空', () => {
  const { analysis } = analysed();
  const series = reviewSeries(analysis, 3);
  assert.deepEqual(
    series.map((p) => p.value),
    [20, 18, 25, -180],
  );
  assert.equal(series[3].rating, 'mistake');
  assert.deepEqual(scoreAt(analysis, 0), cp(20));
  const partial = createGameAnalysis('t', OPENING);
  assert.deepEqual(
    reviewSeries(partial, 3).map((p) => p.value),
    [null, null, null, null],
  );
});

test('阶段：兑掉大子后进入中局，大子不足后进入残局', () => {
  const strip = (drop: (p: Piece) => boolean): Board =>
    initialBoard().map((p) => (p && !drop(p) ? p : null));
  const full = initialBoard(),
    lessHorse = strip((p) => p.id === 'black-h-1'),
    // Red keeps both chariots (18 points): well under the endgame line.
    bare = strip(
      (p) =>
        p.kind === 'c' ||
        p.kind === 'h' ||
        (p.kind === 'r' && p.side === 'black'),
    );
  const history = Array.from({ length: 12 }, (_, i) => ({
    ...play(['h3e3']).history[0],
    side: (i % 2 ? 'black' : 'red') as Side,
    before: i < 9 ? full : i < 11 ? lessHorse : bare,
  }));
  const phases = gamePhases(history, bare);
  assert.deepEqual(phases, { middle: 9, end: 11 });
  assert.equal(phaseOf(9, phases), 'opening');
  assert.equal(phaseOf(10, phases), 'middle');
  assert.equal(phaseOf(12, phases), 'end');
  // Quiet games still reach the middlegame by move 10.
  const quiet = Array.from({ length: 24 }, () => ({
    ...history[0],
    before: full,
  }));
  assert.deepEqual(gamePhases(quiet, full), { middle: 20, end: null });
});

test('准确度：零损失接近满分，损失越大越低', () => {
  assert(moveAccuracy(0) > 99.9);
  assert(moveAccuracy(0.05) > moveAccuracy(0.2));
  assert.equal(moveAccuracy(1), 0);
});

/** Moves by turns, red first, that take red's winning chances through these values (0..1). */
function swings(chances: number[]) {
  const score = (red: number) => cp(SCALE * Math.log(red / (1 - red)));
  return chances.slice(1).map((after, i) => {
    const side: Side = i % 2 ? 'black' : 'red';
    return analyseMove({
      ply: i + 1,
      side,
      move: 'h3e3',
      before: evaluation(score(chances[i]), ['h3e3']),
      after: evaluation(score(after), ['h3e3']),
    });
  });
}
/** Sixty moves from an even game; red gives away `loss` at each of `plies` and wins it back
 * by black's next move, or never when `keep` is false. */
function sixty(loss: number, plies: number[], keep = true) {
  const chances = Array.from({ length: 61 }, () => 0.5);
  for (const ply of plies)
    for (let i = ply; i < (keep ? ply + 1 : 61); i++) chances[i] -= loss;
  return gameAccuracy(swings(chances));
}
test('总分：没有失误满分，失误越大越低，一步大错明显拉低', () => {
  assert.deepEqual(sixty(0, []), { red: 100, black: 100 });
  // The plain mean of the same moves gives 97 for one move that loses 40 points.
  const small = sixty(0.1, [31], false),
    big = sixty(0.4, [31], false);
  assert(small.red! > big.red! && big.red! < 85, `${small.red} ${big.red}`);
  assert.equal(big.black, 100);
  assert(sixty(0.2, [11, 31, 51]).red! < sixty(0.2, [31]).red!);
});

test('总分：手算核对加权平均与调和平均', () => {
  // Four moves, windows of two positions: swings of 10, 10, 0 (counted as 0.5) and 0.
  const moves = swings([0.5, 0.3, 0.5, 0.5, 0.5]);
  const bad = moveAccuracy(0.2),
    good = moveAccuracy(0);
  const mix = (10 * bad + 0.5 * good) / 10.5,
    harmonic = 2 / (1 / bad + 1 / good);
  assert.equal(gameAccuracy(moves).red, Math.round((mix + harmonic) / 2));
  // A move that scores 0 counts as 1 in the harmonic mean and never divides by zero.
  const lost = swings([0.999999, 0.000001]);
  assert.equal(gameAccuracy(lost).red, 1);
});

test('总分：没走过的一方与没算完的步不计分', () => {
  assert.deepEqual(gameAccuracy([]), { red: null, black: null });
  assert.deepEqual(gameAccuracy([null, null]), { red: null, black: null });
  const moves = swings([0.5, 0.5, 0.5]);
  assert.deepEqual(gameAccuracy(moves.slice(0, 1)), { red: 100, black: null });
  assert.deepEqual(gameAccuracy([...moves, null, null]), {
    red: 100,
    black: 100,
  });
});

test('总分：阶段分沿用整局的轻重，总分落在各阶段之间', () => {
  // Red slips by 20 points once in each phase of 20, 35 and 25 moves.
  const chances = Array.from({ length: 81 }, () => 0.5);
  for (const ply of [11, 37, 67])
    for (let i = ply; i < ply + 5; i++) chances[i] = 0.3;
  const moves = swings(chances);
  const phases = [
    [0, 20],
    [20, 55],
    [55, 80],
  ].map(([from, to]) => gameAccuracy(moves, (i) => i >= from && i < to).red!);
  const total = gameAccuracy(moves).red!;
  assert(
    total >= Math.min(...phases) && total <= Math.max(...phases),
    `${total} ${phases.join()}`,
  );
});

test('总分：深搜改判的失误，前一步的旧评分不会把它当成平淡的步', () => {
  const chances = Array.from({ length: 61 }, () => 0.5);
  const shown = swings(chances),
    score = (red: number) => cp(SCALE * Math.log(red / (1 - red)));
  // The deeper search finds 70% before move 31; the move before it still says 50%.
  shown[30] = analyseMove({
    ply: 31,
    side: 'red',
    move: 'h3e3',
    before: evaluation(score(0.7), ['h3e3']),
    after: evaluation(score(0.5), ['h3e3']),
  });
  assert.equal(shown[30].rating, 'mistake');
  assert(gameAccuracy(shown).red! < 95, String(gameAccuracy(shown).red));
});

test('报告：按走棋方统计评级、失误摘要与阶段得分', () => {
  const { history, board, analysis } = analysed();
  const report = reviewReport(history, analysis, gamePhases(history, board));
  assert.equal(report.red.counts.mistake, 1);
  assert.deepEqual(
    report.red.mistakes.map((m) => [m.ply, m.text, m.rating]),
    [[3, '車一进一', 'mistake']],
  );
  assert.equal(report.black.mistakes.length, 0);
  assert(report.red.overall! < report.black.overall!);
  assert.equal(report.red.phases.middle, null);
  // Moves set out before play are nobody's mistakes, and score nothing.
  const set = reviewReport(
    history,
    analysis,
    gamePhases(history, board),
    'chinese',
    3,
  );
  assert.deepEqual(set.red.mistakes, []);
  assert.equal(set.red.counts.mistake, 0);
  assert(set.red.overall === null || set.red.overall > report.red.overall!);
  assert.equal(moveNumber(3, 'red'), '2.');
  assert.equal(moveNumber(4, 'black'), '2…');
});

test('变化：推荐线与实战线都从走前局面合法展开', () => {
  const { history, analysis } = analysed();
  const compared = moveComparison(history, analysis, 3)!;
  assert.deepEqual(
    compared.best.map((s) => s.text),
    ['马二进三', '車9平8'],
  );
  assert.deepEqual(
    compared.actual.map((s) => s.text),
    ['車一进一', '車9平8'],
  );
  assert.deepEqual(playedScore(compared.result!), cp(-180));
  // An illegal token ends the line instead of inventing a position.
  assert.equal(lineSteps(initialBoard(), 'red', ['h3e3', 'e3e3']).length, 1);
  assert.equal(moveComparison(history, analysis, 9), null);
});

test('推荐箭头：走后局面里起点空了，画回走前那枚棋子', () => {
  const { history, analysis, board: after } = analysed();
  const compared = moveComparison(history, analysis, 3)!,
    best = compared.best[0];
  // 马二进三 moves a piece that is still there after 車一进一: no ghost.
  assert.deepEqual(betterMoveArrow(after, compared.played, best), {
    from: best.from,
    to: best.to,
    ghost: null,
  });
  // A better move for the chariot that moved starts where it stood, now empty.
  const chariot = compared.played;
  assert.equal(after[chariot.from], null);
  const arrow = betterMoveArrow(after, chariot, {
    from: chariot.from,
    to: chariot.from - 1,
  });
  assert.equal(arrow.from, chariot.from);
  assert.deepEqual(arrow.ghost, chariot.before[chariot.from]);
  assert.equal(arrow.ghost?.kind, 'r');
});

test('练习答案：引擎首选、同样好的着法和一步将死都算对', () => {
  const { board } = parseFen('4kr3/R8/9/9/1R7/9/9/9/9/3K5 w')!;
  const line = (token: string, score: AnalysisScore): PositionEvaluation => ({
    score,
    depth: 10,
    pv: [token],
  });
  const mate: AnalysisScore = { kind: 'mate', winner: 'red', plies: 1 };
  // The engine named one other mate; the third (b6e6) it never listed.
  const result = analyseMove({
    ply: 1,
    side: 'red',
    move: 'd1d2',
    before: {
      ...line('b6b10', mate),
      alternatives: [
        line('a9a10', { ...mate, plies: 3 }),
        line('a9b9', cp(2000)),
      ],
    },
    after: line('e10d10', cp(900)),
    played: line('d1d2', cp(900)),
  });
  const answer = (token: string) => {
    const { from, to } = engineMove(token)!;
    return drillAnswer(board, result, from, to);
  };
  assert.equal(result.rating, 'missed-mate');
  assert.equal(answer('b6b10'), 'best');
  assert.equal(answer('a9a10'), 'good');
  assert.equal(answer('b6e6'), 'good', '引擎没列出的一步将死也算');
  assert.equal(answer('a9b9'), null, '放走杀棋的不算');
  assert.equal(answer('d1d2'), null);
});

console.log(`\n${checks} review checks passed`);
