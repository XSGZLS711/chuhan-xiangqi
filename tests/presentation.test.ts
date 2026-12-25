import assert from 'node:assert/strict';
import './effect-settings.test';
import './patterns.test';
import './lobby-life.test';
import {
  cannonScreen,
  dealDelay,
  gallopLeg,
  moveStyle,
  pieceMotion,
} from '../lib/motion';
import { captureFlight, FLIGHT_TIMING } from '../lib/capture-flight';
import {
  capturedBy,
  boardSignature,
  boardTransition,
  branchFeedback,
  checkLines,
  effectDuration,
  endingKey,
  gameStep,
  roomFrame,
  updateFeedback,
  resultEffect,
  leisureResultEffect,
  STAMP_TIMING,
  stampDelay,
  stampDuration,
  tapSquare,
  TAP_REACH,
  turnRing,
} from '../lib/presentation';
import {
  initialBoard,
  moveBoard,
  type Board,
  type Kind,
  type Result,
  type Side,
} from '../lib/xiangqi';
import { newRoom, applyAction, type Room, type PublicRoom } from '../lib/game';
// The pages download English and Vietnamese when chosen (lib/locale-loader.ts); here every
// language is loaded up front.
import '../lib/locales/en';
import '../lib/locales/vi';

let checks = 0;
function test(name: string, run: () => void) {
  run();
  checks++;
  console.log('✓ ' + name);
}
const now = 100_000;
const fresh = () => {
  const r = newRoom('ui-test', { id: 'red', name: '红棋友' }, 0, now);
  applyAction(r, 'black', { action: 'join', name: '黑棋友' }, now);
  return r;
};
const snapshot = (r: Room, version: number): PublicRoom => ({
  ...structuredClone(r),
  players: {
    red: { name: '红棋友', online: true },
    black: { name: '黑棋友', online: true },
  },
  you: 'red',
  version,
  serverNow: now,
});
const capture = (r: Room) =>
  applyAction(r, 'red', { action: 'move', from: 64, to: 1 }, now);
const initial = initialBoard();

test('悔棋后再以同样方式结束，是新的一次终局，结算画面会再弹出', () => {
  const r = fresh();
  assert.equal(endingKey('t', r), null);
  applyAction(r, 'red', { action: 'move', from: 64, to: 67 }, now);
  applyAction(r, 'red', { action: 'offer-draw' }, now + 1);
  applyAction(r, 'black', { action: 'respond', accept: true }, now + 2);
  const first = endingKey('t', r);
  assert(first);
  // 再蒸一下: both moves taken back, the same move played and the draw agreed again.
  applyAction(r, 'red', { action: 'undo' }, now + 3);
  assert.equal(endingKey('t', r), null);
  applyAction(r, 'red', { action: 'move', from: 64, to: 67 }, now + 4);
  applyAction(r, 'red', { action: 'offer-draw' }, now + 5);
  applyAction(r, 'black', { action: 'respond', accept: true }, now + 6);
  const second = endingKey('t', r);
  assert(second && second !== first);
  // Nothing but taking back moves it: a reload, a chat or the review keep the same ending.
  applyAction(r, 'red', { action: 'chat', text: 'gg' }, now + 7);
  assert.equal(endingKey('t', r), second);
});

test('普通走子在滑行后半段开始倾斜放下，两百毫秒落地', () => {
  const timing = pieceMotion();
  assert(timing.slideMs >= 100 && timing.slideMs <= 120);
  // Tipping overlaps the end of the glide; the landing still follows it.
  assert(timing.hoverMs < timing.slideMs && timing.landMs > timing.slideMs);
  assert.equal(timing.landMs - timing.hoverMs, timing.dropMs);
  assert.equal(timing.landMs, 200);
  assert.equal(timing.durationMs, timing.landMs + timing.settleMs);
});
test('吃子仅延长悬停，保持同样的平移与落地节奏', () => {
  const move = pieceMotion(),
    capture = pieceMotion(true);
  assert.equal(capture.slideMs, move.slideMs);
  assert.equal(capture.dropMs, move.dropMs);
  assert(capture.hoverMs > move.hoverMs);
  assert(capture.landMs >= 260 && capture.landMs <= 290);
  assert.equal(capture.durationMs, capture.landMs + capture.settleMs);
});

test('每种棋子各有走法：马踏日、炮翻山、车冲锋，其余滑行', () => {
  // 82 is red's left horse (row 9, file 1); 65 is two ranks up and one file across.
  assert.equal(moveStyle(initial, 82, 65), 'gallop');
  assert.equal(gallopLeg(82, 65), 73);
  // Two ranks forward: the leg is the point ahead; two files across: the point beside.
  assert.equal(gallopLeg(82, 63), 73);
  assert.equal(gallopLeg(82, 75), 83);
  // The red cannon on file 7 takes the black horse over the black cannon.
  assert.equal(moveStyle(initial, 70, 7), 'leap');
  assert.equal(cannonScreen(initial, 70, 7), 25);
  // An old snapshot can have a cannon where a horse moved after a takeback.
  assert.equal(cannonScreen(moveBoard(initial, 82, 63), 64, 81), null);
  assert.equal(cannonScreen(initial, 64, 100), null);
  // A cannon that only moves glides; so do short chariot moves.
  assert.equal(moveStyle(initial, 70, 67), 'glide');
  assert.equal(moveStyle(initial, 81, 72), 'glide');
  assert.equal(moveStyle(moveBoard(initial, 54, 45), 81, 63), 'glide');
  assert.equal(moveStyle(moveBoard(initial, 27, 36), 0, 27), 'charge');
  assert.equal(moveStyle(initial, 58, 49), 'glide');
  // Every flight lands after it ends and before the stamp's slowest wait.
  for (const style of ['glide', 'charge', 'gallop', 'leap'] as const)
    for (const capture of [false, true]) {
      const timing = pieceMotion(capture, style);
      assert.equal(timing.landMs, timing.hoverMs + timing.dropMs);
      assert(timing.landMs >= timing.slideMs);
      assert.equal(timing.durationMs, timing.landMs + timing.settleMs);
    }
  // Gallops and leaps finish their flight before the set-down begins.
  assert.equal(
    pieceMotion(false, 'gallop').hoverMs,
    pieceMotion().slideMs + 140,
  );
  assert.equal(
    pieceMotion(true, 'leap').hoverMs,
    pieceMotion(true, 'leap').slideMs,
  );
});
test('开局从河界向外摆子，两边次序相同', () => {
  // Soldiers stand one rank from the river, so the middle soldier is set down first.
  assert.equal(dealDelay(27 + 4), 55);
  assert.equal(
    Math.min(...initial.flatMap((p, n) => (p ? [dealDelay(n)] : []))),
    55,
  );
  assert(dealDelay(54) > dealDelay(58));
  assert(dealDelay(81) > dealDelay(54));
  for (let n = 0; n < 90; n++) assert.equal(dealDelay(n), dealDelay(89 - n));
});
test('将军连线：找出所有将军的子', () => {
  assert.equal(checkLines(initial, 'black'), null);
  // The cannon takes the centre soldier with a black advisor as its screen.
  let b = moveBoard(initial, 70, 67);
  b = moveBoard(b, 3, 13);
  b = moveBoard(b, 67, 31);
  assert.deepEqual(checkLines(b, 'black'), { king: 4, from: [31] });
  assert.equal(checkLines(b, 'red'), null);
});
test('开局双方吃子栏为空', () => {
  assert.deepEqual(capturedBy(initial, 'red'), []);
  assert.deepEqual(capturedBy(initial, 'black'), []);
});
test('红方吃黑马，只计入红方吃子栏', () => {
  const r = fresh();
  capture(r);
  const groups = capturedBy(r.board, 'red');
  assert.equal(groups.length, 1);
  assert.equal(groups[0].piece.kind, 'h');
  assert.equal(groups[0].piece.side, 'black');
  assert.equal(groups[0].count, 1);
  assert.deepEqual(capturedBy(r.board, 'black'), []);
});
test('双方连续吃子各自记录，不按棋盘朝向混淆', () => {
  const r = fresh();
  capture(r);
  applyAction(r, 'black', { action: 'move', from: 0, to: 1 }, now);
  assert.equal(capturedBy(r.board, 'black')[0].piece.kind, 'c');
  assert.equal(capturedBy(r.board, 'black')[0].piece.side, 'red');
  assert.equal(capturedBy(r.board, 'red')[0].piece.kind, 'h');
});
test('同类棋子合并计数并按车马炮顺序展示', () => {
  const b = initial.slice();
  [0, 1, 7, 19].forEach((n) => (b[n] = null));
  assert.deepEqual(
    capturedBy(b, 'red').map((g) => [g.piece.kind, g.count]),
    [
      ['r', 1],
      ['h', 2],
      ['c', 1],
    ],
  );
});
test('无限悔棋同步还原吃子栏', () => {
  const r = fresh();
  for (let n = 0; n < 15; n++) {
    capture(r);
    assert.equal(capturedBy(r.board, 'red')[0].count, 1);
    applyAction(r, 'black', { action: 'undo' }, now);
    assert.deepEqual(capturedBy(r.board, 'red'), []);
  }
});
test('复盘或推演只统计展示中的棋盘', () => {
  const r = fresh();
  capture(r);
  assert.deepEqual(capturedBy(r.history[0].before, 'red'), []);
  assert.equal(capturedBy(r.board, 'red')[0].count, 1);
  const branch = moveBoard(initial, 70, 7);
  assert.equal(capturedBy(branch, 'red')[0].count, 1);
  assert.deepEqual(capturedBy(initial, 'red'), []);
});
test('走棋过渡保留棋子身份与起终坐标', () => {
  const t = boardTransition(initial, moveBoard(initial, 54, 45));
  assert(t);
  assert.equal(t.piece.id, initial[54]!.id);
  assert.equal(t.from, 54);
  assert.equal(t.to, 45);
  assert.equal(t.captured, null);
});
test('吃子过渡包含消失棋子', () => {
  const t = boardTransition(initial, moveBoard(initial, 64, 1));
  assert.equal(t?.captured?.id, initial[1]!.id);
  assert.equal(t?.piece.id, initial[64]!.id);
});
test('悔棋复活棋子时不会反向播放吃子效果', () => {
  assert.equal(
    boardTransition(moveBoard(initial, 64, 1), initial)?.captured,
    null,
  );
});
test('相同棋盘与多步重连不虚构单步动画', () => {
  assert.equal(boardTransition(initial, structuredClone(initial)), null);
  const changed = moveBoard(moveBoard(initial, 54, 45), 27, 36);
  assert.equal(boardTransition(initial, changed), null);
});
test('首次进入房间不会补播旧走棋或绝杀', () => {
  const r = fresh();
  capture(r);
  r.result = { winner: 'red', reason: '将死' };
  assert.deepEqual(updateFeedback(null, snapshot(r, 5)), {
    sounds: [],
    effect: null,
    reset: true,
  });
});
test('双方看到新吃子时只触发一次吃子音', () => {
  const r = fresh(),
    before = snapshot(r, 1);
  capture(r);
  const after = snapshot(r, 2);
  for (const you of ['red', 'black', null] as const) {
    assert.deepEqual(
      updateFeedback({ ...before, you }, { ...after, you }).sounds,
      ['capture'],
    );
  }
  assert.deepEqual(updateFeedback(after, structuredClone(after)).sounds, []);
});
test('普通落子与吃子使用不同音效', () => {
  const r = fresh(),
    before = snapshot(r, 1);
  applyAction(r, 'red', { action: 'move', from: 54, to: 45 }, now);
  assert.deepEqual(updateFeedback(before, snapshot(r, 2)).sounds, ['move']);
});
test('网络慢时两步一起到，最后一步照样出声并提示将军', () => {
  const r = fresh(),
    before = snapshot(r, 1);
  applyAction(r, 'red', { action: 'move', from: 54, to: 45 }, now);
  applyAction(r, 'black', { action: 'move', from: 27, to: 36 }, now);
  assert.deepEqual(updateFeedback(before, snapshot(r, 3)).sounds, ['move']);
  r.history[1].check = true;
  const checked = updateFeedback(before, snapshot(r, 3));
  assert.deepEqual(checked.sounds, ['move', 'check']);
  assert.equal(checked.effect?.kind, 'check');
  assert.equal(checked.effect?.side, 'black');
  assert.equal(checked.reset, false);
  // Back after three moves: the board is caught up with, nothing is announced late.
  applyAction(r, 'red', { action: 'move', from: 56, to: 47 }, now);
  r.history[2].check = true;
  const caughtUp = updateFeedback(before, snapshot(r, 4));
  assert.deepEqual(caughtUp.sounds, []);
  assert.equal(caughtUp.effect, null);
});
test('吃子触发居中印章，相同版本与聊天不会补播', () => {
  const r = fresh(),
    before = snapshot(r, 1);
  capture(r);
  const after = snapshot(r, 2);
  const effect = updateFeedback(before, after).effect;
  assert.equal(effect?.kind, 'capture');
  assert.equal(effect?.title, '吃');
  assert.equal(effect?.side, 'red');
  assert.equal(updateFeedback(after, snapshot(r, 3)).effect, null);
  assert.equal(updateFeedback(after, after).effect, null);
  assert.equal(
    branchFeedback(initial, 64, 1, 'red', 'branch').effect?.analysis,
    true,
  );
});
test('印章在 250ms 出现，400ms 成形，保留完整淡出时间', () => {
  assert.equal(STAMP_TIMING.delayMs, 250);
  assert.equal(STAMP_TIMING.delayMs + STAMP_TIMING.enterMs, 400);
  assert.equal(STAMP_TIMING.fadeMs, 400);
  assert.equal(stampDuration('capture'), 1400);
  assert.equal(stampDuration('mate'), 1600);
  assert.equal(
    effectDuration('capture'),
    STAMP_TIMING.delayMs + STAMP_TIMING.lateMs + stampDuration('capture'),
  );
  // A stamp waits for the blow: never before 250ms, never before the slowest landing.
  assert.equal(stampDelay(0), 250);
  assert.equal(stampDelay(pieceMotion(true).landMs), 250);
  const vault = pieceMotion(true, 'leap').landMs;
  assert.equal(stampDelay(vault), vault - 20);
  assert(stampDelay(vault) <= STAMP_TIMING.delayMs + STAMP_TIMING.lateMs);
  for (const style of ['glide', 'charge', 'gallop', 'leap'] as const)
    assert(
      pieceMotion(true, style).landMs - 20 <=
        STAMP_TIMING.delayMs + STAMP_TIMING.lateMs,
    );
});
test('聊天与在线状态更新不重复播放音效', () => {
  const r = fresh();
  capture(r);
  const before = snapshot(r, 2);
  applyAction(r, 'red', { action: 'chat', text: '好棋' }, now);
  assert.deepEqual(updateFeedback(before, snapshot(r, 3)).sounds, []);
});
test('将军单独提示正确应将方', () => {
  const r = fresh(),
    before = snapshot(r, 1);
  capture(r);
  r.history[0].check = true;
  const feedback = updateFeedback(before, snapshot(r, 2));
  assert.deepEqual(feedback.sounds, ['capture', 'check']);
  assert.equal(feedback.effect?.title, '将军');
  assert.equal(feedback.effect?.detail, '黑方应将');
});
test('真正将死触发绝杀且不叠加将军提示', () => {
  const r = fresh(),
    before = snapshot(r, 1);
  capture(r);
  r.history[0].check = true;
  r.result = { winner: 'red', reason: '将死' };
  const f = updateFeedback(before, snapshot(r, 2));
  assert.deepEqual(f.sounds, ['capture', 'mate']);
  assert.equal(f.effect?.title, '绝杀');
  assert.equal(f.effect?.side, 'red');
});
test('认输、超时、困毙与和棋不会误显示绝杀', () => {
  for (const [result, title] of [
    [{ winner: 'red', reason: '黑方认输' }, '认输'],
    [{ winner: 'black', reason: '超时' }, '超时'],
    [{ winner: 'red', reason: '困毙' }, '困毙'],
    [{ winner: 'black', reason: '长将判负' }, '长将判负'],
    [{ winner: 'black', reason: '长捉判负' }, '长捉判负'],
    [{ winner: 'red', reason: '长杀判负' }, '长杀判负'],
    [{ winner: 'draw', reason: '双方同意和棋' }, '和棋'],
  ] as [Result, string][]) {
    const effect = resultEffect(result, 'test');
    assert.equal(effect.kind, 'result');
    // The stamp names the ending; the loser must never see a victory title.
    assert.equal(effect.title, title);
    assert(effect.detail.includes(result.reason));
  }
});
test('娱乐局用真实终局原因落印，吃光棋子保留重击但不写绝杀', () => {
  for (const [reason, kind, title] of [
    ['general', 'mate', '绝杀'],
    ['mate', 'mate', '绝杀'],
    ['empty', 'mate', '终局'],
    ['blocked', 'result', '困毙'],
    ['resign', 'result', '认输'],
    ['repeat', 'result', '长将判负'],
  ] as const) {
    const effect = leisureResultEffect({ winner: 'black', reason }, title);
    assert.equal(effect.kind, kind);
    assert.equal(effect.title, title);
    assert.equal(effect.side, 'black');
  }
  for (const reason of ['agreed', 'quiet', 'repeat'] as const) {
    const effect = leisureResultEffect(
      { winner: 'draw', reason },
      'Draw',
      'en',
    );
    assert.equal(effect.kind, 'result');
    assert.equal(effect.title, 'Draw');
    assert.equal(effect.side, undefined);
  }
});
test('终局后轮询与消息不会重复终局动画', () => {
  const r = fresh();
  r.result = { winner: 'draw', reason: '双方同意和棋' };
  assert.deepEqual(updateFeedback(snapshot(r, 2), snapshot(r, 3)).sounds, []);
  assert.equal(updateFeedback(snapshot(r, 2), snapshot(r, 3)).effect, null);
});
test('终局悔棋会清除终局动画和吃子效果', () => {
  const r = fresh();
  capture(r);
  r.result = { winner: 'black', reason: '红方认输' };
  const before = snapshot(r, 3);
  applyAction(r, 'black', { action: 'undo' }, now);
  assert.deepEqual(updateFeedback(before, snapshot(r, 4)), {
    sounds: ['undo'],
    effect: null,
    reset: true,
  });
});
test('零步撤回认输同样清除终局提示', () => {
  const r = fresh();
  r.result = { winner: 'black', reason: '红方认输' };
  const before = snapshot(r, 2);
  applyAction(r, 'red', { action: 'undo' }, now);
  assert.equal(updateFeedback(before, snapshot(r, 3)).reset, true);
});
test('重开换色后不误播悔棋且吃子栏清空', () => {
  const r = fresh();
  capture(r);
  const before = snapshot(r, 2);
  applyAction(r, 'red', { action: 'offer-rematch' }, now);
  applyAction(r, 'black', { action: 'respond', accept: true }, now);
  assert.deepEqual(updateFeedback(before, snapshot(r, 4)), {
    sounds: [],
    effect: null,
    reset: true,
  });
  assert.deepEqual(capturedBy(r.board, 'red'), []);
  assert.deepEqual(capturedBy(r.board, 'black'), []);
});
test('推演绝杀明确标记独立推演', () => {
  const f = resultEffect({ winner: 'black', reason: '将死' }, 'branch', true);
  assert(f.analysis);
  assert(f.detail.startsWith('推演 · '));
});
test('轮询得到的相同棋盘签名一致，走子后签名改变', () => {
  assert.equal(
    boardSignature(initial),
    boardSignature(structuredClone(initial)),
  );
  assert.notEqual(
    boardSignature(initial),
    boardSignature(moveBoard(initial, 54, 45)),
  );
});
test('悔棋吃子时复活的棋子出现在被吃的位置', () => {
  const captured = moveBoard(initial, 64, 1);
  const t = boardTransition(captured, initial);
  assert(t);
  assert.equal(t.revived?.id, initial[1]!.id);
  assert.equal(t.from, 1);
  assert.equal(t.to, 64);
  assert.equal(boardTransition(initial, captured)?.revived, null);
});
test('同时出现多枚新棋子不虚构复活动画', () => {
  const stripped = initial.slice();
  stripped[1] = null;
  stripped[7] = null;
  assert.equal(boardTransition(stripped, initial), null);
});
const lone = (pieces: [number, Side, Kind][]): Board => {
  const b: Board = Array(90).fill(null);
  pieces.forEach(
    ([n, side, kind]) => (b[n] = { side, kind, id: `${side}${kind}${n}` }),
  );
  return b;
};
test('推演吃子与普通走子分别使用对应音效', () => {
  assert.deepEqual(branchFeedback(initial, 64, 1, 'red', 'a').sounds, [
    'capture',
  ]);
  assert.deepEqual(branchFeedback(initial, 54, 45, 'red', 'a').sounds, [
    'move',
  ]);
  assert.equal(branchFeedback(initial, 54, 45, 'red', 'a').effect, null);
});
test('推演将军标明独立推演，绝杀触发终局音', () => {
  const check = lone([
    [3, 'black', 'k'],
    [86, 'red', 'k'],
    [45, 'red', 'r'],
  ]);
  const f = branchFeedback(check, 45, 48, 'red', 'check');
  assert.deepEqual(f.sounds, ['move', 'check']);
  assert.equal(f.effect?.kind, 'check');
  assert(f.effect?.analysis);
  const mate = lone([
    [3, 'black', 'k'],
    [86, 'red', 'k'],
    [8, 'red', 'r'],
    [45, 'red', 'r'],
  ]);
  const m = branchFeedback(mate, 45, 9, 'red', 'mate');
  assert.deepEqual(m.sounds, ['move', 'mate']);
  assert.equal(m.effect?.title, '绝杀');
  assert.equal(m.effect?.side, 'red');
});
test('将军提示比终局提示短', () => {
  assert(effectDuration('check') < effectDuration('mate'));
  assert.equal(effectDuration('mate'), effectDuration('result'));
});
test('点击落到最近的交叉点，整格都算', () => {
  assert.equal(tapSquare(initial, { x: 4, y: 9 }, null, []), 85);
  // A square's corner, which the round buttons used to leave dead.
  assert.equal(tapSquare(initial, { x: 3.45, y: 8.45 }, null, []), 75);
  // Off the edge of the grid is the edge point.
  assert.equal(tapSquare(initial, { x: -0.4, y: 9.4 }, null, []), 81);
  // Black's view turns the board round.
  assert.equal(tapSquare(initial, { x: 4, y: 9 }, null, [], true), 4);
});
test('提起棋子后点偏一点，仍落到最近的可走点', () => {
  // Red's left cannon on 64: up the file, along its rank, down one, or over 19 onto 1.
  const targets = [55, 46, 37, 28, 1, 63, 65, 66, 67, 68, 73];
  // Wide of 46 onto the empty 47 beside it: the move to 46 is played.
  assert.equal(tapSquare(initial, { x: 1.6, y: 5.4 }, 64, targets), 46);
  // Even the middle of 47, a whole square off, is 46.
  assert.equal(tapSquare(initial, { x: 2, y: 5 }, 64, targets), 46);
  assert(TAP_REACH >= 1);
  // A tap on a reachable point is that point, even near another.
  assert.equal(tapSquare(initial, { x: 1.4, y: 6.4 }, 64, targets), 55);
  // Too far from any, and from every red piece: the touched point, for the page to judge.
  assert.equal(tapSquare(initial, { x: 4.3, y: 2.4 }, 64, [55]), 22);
  // One of the mover's own pieces keeps its tap: it picks that piece up instead.
  assert.equal(tapSquare(initial, { x: 1.3, y: 6.6 }, 64, [55, 65]), 64);
  assert.equal(tapSquare(initial, { x: 0.3, y: 6.4 }, 64, [55]), 54);
  // Far from a reachable point but beside another red piece: that piece is picked up.
  assert.equal(tapSquare(initial, { x: 3.4, y: 6.3 }, 64, [55]), 58);
});
test('点在自己棋子旁边，也能选中它', () => {
  // Wide of red's cannon onto the empty 65: the cannon, when red is to move.
  assert.equal(
    tapSquare(initial, { x: 1.6, y: 7.45 }, null, [], false, 'red'),
    64,
  );
  // With no side to move named, nothing is picked up for it.
  assert.equal(tapSquare(initial, { x: 1.6, y: 7.45 }, null, []), 65);
  // An empty point beside only black pieces picks up none for red.
  assert.equal(
    tapSquare(initial, { x: 1.6, y: 2.45 }, null, [], false, 'red'),
    20,
  );
  // Black at the bottom of the board: the same tap picks up black's cannon on 25.
  assert.equal(
    tapSquare(initial, { x: 1.6, y: 7.45 }, null, [], true, 'black'),
    25,
  );
});
test('被吃的子沿弧线飞进吃子栏，暗子先翻开亮相', () => {
  const plain = captureFlight({
    dx: -106,
    dy: 268,
    size: 56,
    endScale: 0.39,
    hidden: false,
    material: 'wood',
  });
  const covered = captureFlight({
    dx: -106,
    dy: 268,
    size: 56,
    endScale: 0.39,
    hidden: true,
    material: 'jade',
  });
  const seconds = (plan: typeof plain) => plan.duration / 1000;
  const { reveal, hold, tip, fly, settle } = FLIGHT_TIMING;
  // About a second in the air; a covered piece shows its face first, about 0.36 s.
  assert.ok(Math.abs(seconds(plain) - (tip + fly + settle)) < 0.03);
  assert.ok(Math.abs(seconds(covered) - (reveal + hold + fly + settle)) < 0.03);
  assert.equal(covered.arrive - plain.arrive, (reveal + hold - tip) * 1000);
  // It is drawn under its captor till the two discs part, soon after the blow; a covered
  // piece jumps up over the square instead.
  assert.ok(plain.clear > 80 && plain.clear < 250);
  assert.equal(covered.clear, 0);
  for (const plan of [plain, covered]) {
    for (const frames of [
      plan.piece,
      plan.shadow,
      plan.front.dark,
      plan.back.shine,
    ]) {
      assert.equal(frames[0].offset, 0);
      assert.equal(frames[frames.length - 1].offset, 1);
      assert.ok(frames.every((f, i) => !i || f.offset > frames[i - 1].offset));
    }
    // It starts on its square and comes to rest flat, face up, on the chip.
    assert.match(plan.piece[0].transform!, /^translate\(0px, 0px\)/);
    assert.equal(
      plan.piece[plan.piece.length - 1].transform,
      'translate(-106px, 268px) scale3d(0.39, 0.39, 0.39) rotate3d(0, 0, 1, 0deg)',
    );
    assert.equal(plan.front.dark[plan.front.dark.length - 1].opacity, 0);
  }
  // A covered piece starts face down: its back, not its face, catches the light.
  assert.match(covered.piece[0].transform!, /rotate3d\(1, 0, 0, 180deg\)/);
  assert.ok(covered.back.dark[0].opacity! < covered.front.dark[0].opacity!);
  // The arc bows to one side of the straight line and the piece rises on the way.
  const middle = plain.piece[Math.floor(plain.piece.length / 2)].transform!;
  const [, x, y] = middle
    .match(/translate\((-?[\d.]+)px, (-?[\d.]+)px\)/)!
    .map(Number);
  assert.ok(Math.abs(x * 268 + y * 106) / Math.hypot(106, 268) > 10);
  // High in the air its shadow falls away and fades.
  assert.ok(Math.min(...plain.shadow.map((f) => f.opacity!)) < 0.45);
});
test('走棋方头像外的环：按步时、读秒或局时走完，最后十秒变红，不限时就转圈', () => {
  const room = (clock: Parameters<typeof newRoom>[2]) => {
    const r = newRoom('ring', { id: 'red', name: '红棋友' }, clock, now);
    applyAction(r, 'black', { action: 'join', name: '黑棋友' }, now);
    r.turnAt = now;
    return r;
  };
  assert.equal(turnRing(room(0), 'red', now + 5_000), null);
  // 步时一分钟：过了 45 秒剩四分之一，过了 51 秒进最后十秒。
  const step = room({ minutes: 10, moveLimit: 60 });
  assert.deepEqual(turnRing(step, 'red', now + 45_000), {
    fraction: 0.25,
    low: false,
  });
  assert.equal(turnRing(step, 'red', now + 51_000)!.low, true);
  // 局时只剩 8 秒，步时还多：环照真正的截止时间变红。
  step.clocks.red = 8_000;
  assert.equal(turnRing(step, 'red', now)!.low, true);
  // 只有局时：环跟局时走。
  assert.equal(
    turnRing(room({ minutes: 10 }), 'red', now + 150_000)!.fraction,
    0.75,
  );
  // 局时用完进读秒：环跟这一次读秒走。
  const byoyomi = room({ minutes: 10, byoyomi: 20 });
  byoyomi.clocks.red = 0;
  assert.deepEqual(turnRing(byoyomi, 'red', now + 15_000), {
    fraction: 0.25,
    low: true,
  });
});
test('「新的一步」只算一次：同一盘棋重发、聊天、两条一起到都不是新的一步', () => {
  const r = fresh(),
    opening = snapshot(r, 1);
  const step = (a: PublicRoom | null, b: PublicRoom) =>
    gameStep(a && roomFrame(a), roomFrame(b));
  assert.equal(step(null, opening).kind, 'new');
  // 整份重发（新对象、同一版本或更新的版本）：棋盘没变就不是新的一步。
  assert.equal(step(opening, structuredClone(opening)).kind, 'same');
  applyAction(r, 'red', { action: 'chat', text: '你好' }, now);
  const chatted = snapshot(r, 2);
  assert.deepEqual(step(opening, chatted), {
    kind: 'same',
    plies: 0,
    ended: false,
    reopened: false,
  });
  // 下一个版本多一步：这一步就是在看到的棋盘上走的。
  capture(r);
  const captured = snapshot(r, 3);
  assert.deepEqual(step(chatted, captured), {
    kind: 'forward',
    plies: 1,
    ended: false,
    reopened: false,
  });
  // 吃子后对方连发两句话，同一帧到：还是同一步，飞行和举子不重放。
  applyAction(r, 'black', { action: 'chat', text: '好棋' }, now + 2000);
  applyAction(r, 'black', { action: 'chat', text: '再来' }, now + 4000);
  assert.equal(step(captured, snapshot(r, 5)).kind, 'same');
  // 中间夹着聊天的一步、慢网两步一起到：按记录认，仍是接着走。
  assert.deepEqual(step(chatted, snapshot(r, 5)), {
    kind: 'forward',
    plies: 1,
    ended: false,
    reopened: false,
  });
  applyAction(r, 'black', { action: 'move', from: 27, to: 36 }, now);
  applyAction(r, 'red', { action: 'move', from: 54, to: 45 }, now);
  const twoLater = snapshot(r, 7);
  assert.equal(step(captured, twoLater).kind, 'forward');
  assert.equal(step(captured, twoLater).plies, 2);
  // 悔棋：步数变少。
  const before = snapshot(r, 7);
  applyAction(r, 'red', { action: 'undo' }, now);
  const undone = snapshot(r, 8);
  assert.equal(step(before, undone).kind, 'back');
  // 悔了又走了另一步（断线时错过）：步数一样、棋盘不同，不当成刚走的一步。
  applyAction(r, 'red', { action: 'move', from: 56, to: 47 }, now);
  const other = snapshot(r, 9);
  assert.equal(step(before, other).kind, 'jump');
  // 悔棋后走了两步（版本跳过）：步数多了，但不是接着看到的棋盘走的。
  applyAction(r, 'black', { action: 'move', from: 19, to: 22 }, now);
  assert.equal(step(before, snapshot(r, 10)).plies, 1);
  assert.equal(step(before, snapshot(r, 10)).kind, 'jump');
  // 认输：棋盘没变，但这一局结束了。
  const playing = snapshot(r, 10);
  applyAction(r, 'black', { action: 'resign' }, now);
  const resigned = step(playing, snapshot(r, 11));
  assert.equal(resigned.kind, 'same');
  assert.equal(resigned.ended, true);
  // 再来一局：另一盘棋，什么都不补播。
  assert.equal(
    step(playing, { ...playing, round: 2, version: 13 }).kind,
    'new',
  );
  // 只看棋盘（标准棋盘部件）：不知道步数，只按棋子认。
  const board = (key: Board, game = 'live') => ({
    game,
    key: boardSignature(key),
  });
  const moved = moveBoard(initial, 54, 45);
  assert.equal(
    gameStep(board(initial), board(structuredClone(initial))).kind,
    'same',
  );
  assert.equal(gameStep(board(initial), board(moved)).kind, 'jump');
  assert.equal(
    gameStep(board(initial, 'live:false'), board(initial, 'review:false')).kind,
    'new',
  );
});
test('断线错过的一步之后另一条线不再响「落子」，旧印章清掉', () => {
  const r = fresh();
  applyAction(r, 'red', { action: 'move', from: 54, to: 45 }, now);
  const before = snapshot(r, 2);
  applyAction(r, 'red', { action: 'undo' }, now);
  applyAction(r, 'red', { action: 'move', from: 56, to: 47 }, now);
  const feedback = updateFeedback(before, snapshot(r, 4));
  assert.deepEqual(feedback.sounds, []);
  assert.equal(feedback.reset, true);
  // 算好的一步传进来，跟自己算的一样。
  const after = snapshot(r, 4);
  assert.deepEqual(
    updateFeedback(
      before,
      after,
      gameStep(roomFrame(before), roomFrame(after)),
    ),
    feedback,
  );
});
console.log(`\n${checks} presentation checks passed`);
