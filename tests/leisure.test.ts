import assert from 'node:assert/strict';
import { chooseLeisureMove } from '../lib/leisure-ai';
import {
  leisureCheck,
  leisureKey,
  leisureMoves,
  leisureTargets,
  newLeisure,
  playLeisure,
  resignLeisure,
  type LeisureGame,
  type LeisureMode,
} from '../lib/leisure';
import { opposite, type Side, type Kind, type Piece } from '../lib/xiangqi';

function test(name: string, run: () => void) {
  run();
  console.log('✓ ' + name);
}
function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function setup(mode: LeisureMode, pieces: [number, Side, Kind][]) {
  const game = newLeisure(mode, seeded(1));
  const pos = game.position;
  pos.board.fill(null);
  game.secrets.fill(null);
  pos.down.fill(false);
  pos.unseen = [];
  pos.turn = game.human = 'red';
  for (const [i, side, kind] of pieces)
    pos.board[i] = { side, kind, id: String(i) };
  game.history = [leisureKey(pos)];
  return game;
}
const step = (game: LeisureGame, from: number, to = from) =>
  playLeisure(game, { from, to });
const targets = (game: LeisureGame, i: number) =>
  leisureTargets(game.position, i);

test('翻翻棋首翻红黑定色，不翻不动，操作不改旧盘', () => {
  const g = newLeisure('flip', seeded(4));
  assert.equal(g.human, null);
  assert.equal(g.position.turn, null);
  assert.equal(new Set(g.secrets).size, 32);
  assert(g.position.board.every((p) => !p));
  assert.equal(leisureMoves(g.position).length, 32);
  assert.equal(step(g, 1, 2), g);
  assert.equal(step(g, -1), g);
  assert.equal(step(g, 32), g);
  for (const side of ['red', 'black'] as const) {
    const i = g.secrets.findIndex((p) => p?.side === side);
    const n = step(g, i);
    assert.equal(n.human, side);
    assert.equal(n.position.turn, opposite(side));
    assert.equal(n.position.board[i], g.secrets[i]);
    assert.equal(n.secrets[i], null);
    assert.equal(n.position.unseen.length, 31);
    assert.equal(step(n, i), n);
    assert.equal(step(n, i, i + 1), n);
    assert.equal(g.position.down.filter(Boolean).length, 32);
  }
});

test('翻翻棋兵将例外、同级、边界、不可越格或吃暗子', () => {
  const pair = (a: Kind, b: Kind) =>
    targets(
      setup('flip', [
        [3, 'red', a],
        [7, 'black', b],
      ]),
      3,
    );
  assert(pair('p', 'k').includes(7));
  assert(!pair('k', 'p').includes(7));
  assert(pair('r', 'r').includes(7));
  assert(pair('a', 'h').includes(7));
  assert(!pair('p', 'c').includes(7));
  assert(!pair('c', 'c').includes(7));
  assert(!pair('r', 'r').includes(4));
  assert(!pair('r', 'r').includes(1));
  const game = setup('flip', [
    [5, 'red', 'r'],
    [6, 'red', 'p'],
  ]);
  game.position.down[1] = true;
  assert.deepEqual(
    targets(game, 5).sort((a, b) => a - b),
    [4, 9],
  );
});

test('翻翻棋炮横竖吃任意明子，恰隔一个明暗炮架', () => {
  const g = setup('flip', [
    [0, 'red', 'c'],
    [3, 'black', 'a'],
    [16, 'black', 'k'],
  ]);
  assert.deepEqual(
    targets(g, 0).sort((a, b) => a - b),
    [1, 4],
  );
  g.position.down[1] = true;
  g.position.board[8] = { side: 'red', kind: 'h', id: 'horse' };
  assert.deepEqual(
    targets(g, 0).sort((a, b) => a - b),
    [3, 4, 16],
  );
  g.position.down[2] = true;
  g.position.down[12] = true;
  assert.deepEqual(targets(g, 0), [4]);
  g.position.board[3] = null;
  g.position.down[3] = true;
  g.position.down[2] = false;
  assert(!targets(g, 0).includes(3));
});

test('吃光最后一枚明子后，只有败方仍有暗子才继续', () => {
  for (const side of ['red', 'black'] as const) {
    const g = setup('flip', [
      [0, 'red', 'p'],
      [1, 'black', 'k'],
    ]);
    const covered: Piece = { id: 'unseen', side, kind: 'r' };
    g.secrets[31] = covered;
    g.position.down[31] = true;
    g.position.unseen = [covered];
    const next = step(g, 0, 1);
    if (side === 'red') {
      assert.deepEqual(next.result, { winner: 'red', reason: 'empty' });
      assert.equal(chooseLeisureMove(next.position), null);
      assert.equal(step(next, 31), next);
    } else {
      assert.equal(next.result, null);
      assert.deepEqual(chooseLeisureMove(next.position), { from: 31, to: 31 });
      assert.equal(step(next, 31).position.board[31], covered);
    }
  }
});

test('翻翻棋吃光、困毙、三次重复、60 手边界，终局不可再走', () => {
  const won = step(
    setup('flip', [
      [0, 'red', 'p'],
      [1, 'black', 'k'],
    ]),
    0,
    1,
  );
  assert.deepEqual(won.result, { winner: 'red', reason: 'empty' });
  assert.equal(step(won, 1, 2), won);
  const trap = setup('flip', [
    [2, 'red', 'r'],
    [4, 'red', 'h'],
    [0, 'black', 'p'],
  ]);
  assert.equal(step(trap, 2, 1).result?.reason, 'blocked');
  trap.position.down[31] = true;
  assert.equal(step(trap, 2, 1).result, null);
  const start = setup('flip', [
    [0, 'red', 'r'],
    [31, 'black', 'r'],
  ]);
  let g = start;
  for (let cycle = 0; cycle < 2; cycle++) {
    g = step(step(step(step(g, 0, 1), 31, 30), 1, 0), 30, 31);
    assert.equal(g.result?.reason, cycle ? 'repeat' : undefined);
  }
  const almost = step({ ...start, quiet: 58 }, 0, 1);
  assert.equal(almost.result, null);
  assert.equal(step(almost, 31, 30).result?.reason, 'quiet');
  assert.equal(step({ ...newLeisure('flip'), quiet: 59 }, 0).quiet, 0);
});

test('揭棋分色洗子，明将帅，首手按马走，落子揭车后立即按车走', () => {
  const g = newLeisure('hidden', seeded(7));
  assert.equal(g.human, 'red');
  assert.equal(leisureMoves(g.position).length, 44);
  assert.equal(g.position.down.filter(Boolean).length, 30);
  assert.equal(g.secrets[4], null);
  assert.equal(g.secrets[85], null);
  for (const [i, p] of g.secrets.entries())
    if (p) {
      assert.equal(p.side, g.position.board[i]?.side);
      assert.notEqual(p.kind, 'k');
    }
  const r = g.secrets.findIndex((p) => p?.side === 'red' && p.kind === 'r');
  [g.secrets[82], g.secrets[r]] = [g.secrets[r], g.secrets[82]];
  assert.deepEqual(targets(g, 82), [63, 65]);
  assert.equal(step(g, 82, 73), g);
  const n = step(g, 82, 65);
  assert.equal(n.position.board[65]?.kind, 'r');
  assert.equal(n.position.down[65], false);
  assert.equal(n.position.board[82], null);
  const reply = step(n, 27, 36);
  assert(targets(reply, 65).includes(66));
  assert(!targets(reply, 65).includes(82));
});

test('揭棋吃暗子同时公开双方身份，旧棋盘与未见库存保持一致', () => {
  const g = newLeisure('hidden', seeded(2));
  const n = step(g, 64, 1);
  assert.equal(n.last?.tookHidden, true);
  assert.equal(n.last?.captured, g.secrets[1]);
  assert.equal(n.position.board[1], g.secrets[64]);
  assert.equal(n.position.unseen.length, 28);
  assert.equal(g.position.unseen.length, 30);
  assert(!n.position.unseen.includes(g.secrets[1]!));
  assert(!n.position.unseen.includes(g.secrets[64]!));
  assert.equal(n.quiet, 0);
  assert.equal(n.secrets[1], null);
  assert.equal(n.secrets[64], null);
});

test('揭棋士出宫、象过河、马腿与象眼、将帅照面与应将', () => {
  const g = setup('hidden', [
    [4, 'black', 'k'],
    [85, 'red', 'k'],
    [49, 'red', 'r'],
    [47, 'red', 'e'],
    [66, 'red', 'a'],
    [82, 'red', 'h'],
  ]);
  assert(targets(g, 66).includes(56));
  assert(targets(g, 47).includes(31));
  assert(targets(g, 82).includes(63));
  assert(!targets(g, 49).includes(50));
  g.position.down[66] = true;
  g.position.down[47] = true;
  assert(!targets(g, 66).includes(56));
  assert(!targets(g, 47).includes(31));
  g.position.down.fill(false);
  g.position.board[39] = { kind: 'p', side: 'black', id: 'eye' };
  g.position.board[73] = { kind: 'p', side: 'red', id: 'leg' };
  assert(!targets(g, 47).includes(31));
  assert(!targets(g, 82).includes(63));
  g.position.board[49] = null;
  assert(leisureCheck(g.position, 'red'));
  assert.deepEqual(targets(g, 82), []);
  assert(targets(g, 85).includes(84));
  const a = setup('hidden', [
    [4, 'black', 'k'],
    [85, 'red', 'k'],
    [49, 'black', 'p'],
    [13, 'red', 'r'],
    [12, 'red', 'a'],
  ]);
  a.position.board[13] = null;
  assert(leisureCheck(a.position, 'black'));
  a.position.down[12] = true;
  assert(!leisureCheck(a.position, 'black'));
});

test('揭棋将死、困毙、120 手无吃子与认输', () => {
  const g = setup('hidden', [
    [4, 'black', 'k'],
    [85, 'red', 'k'],
    [49, 'red', 'p'],
    [12, 'red', 'r'],
    [15, 'red', 'r'],
  ]);
  assert.deepEqual(step(g, 15, 14).result, {
    winner: 'red',
    reason: 'blocked',
  });
  g.position.board[18] = { side: 'red', kind: 'r', id: 'rook' };
  g.position.board[14] = g.position.board[15];
  g.position.board[15] = null;
  assert.deepEqual(step(g, 18, 22).result, { winner: 'red', reason: 'mate' });
  const start = newLeisure('hidden', seeded(4));
  assert.equal(step({ ...start, quiet: 118 }, 54, 45).result, null);
  assert.equal(step({ ...start, quiet: 119 }, 54, 45).result?.reason, 'quiet');
  assert.deepEqual(resignLeisure(start).result, {
    winner: 'black',
    reason: 'resign',
  });
});

test('电脑只看公开棋盘，交换未揭身份不改变候选和应手，明子可吃时会吃', () => {
  for (const mode of ['flip', 'hidden'] as const) {
    const g =
      mode === 'flip'
        ? step(newLeisure(mode, seeded(3)), 14)
        : step(newLeisure(mode, seeded(4)), 82, 63);
    const swap = structuredClone(g);
    [swap.secrets[0], swap.secrets[1]] = [swap.secrets[1], swap.secrets[0]];
    assert.deepEqual(swap.position, g.position);
    assert.deepEqual(leisureMoves(g.position), leisureMoves(swap.position));
    const choice = chooseLeisureMove(g.position, seeded(26));
    assert(choice);
    assert.deepEqual(chooseLeisureMove(swap.position, seeded(26)), choice);
    assert.notEqual(playLeisure(g, choice), g);
  }
  const g = setup('flip', [
    [0, 'red', 'h'],
    [1, 'black', 'p'],
  ]);
  assert.deepEqual(chooseLeisureMove(g.position, seeded(27)), {
    from: 0,
    to: 1,
  });
});

test('翻翻棋电脑走炮优先找炮架，不盲目接近对方', () => {
  const game = setup('flip', [
    [5, 'red', 'c'],
    [12, 'black', 'p'],
    [20, 'black', 'k'],
  ]);
  const choice = chooseLeisureMove(game.position, () => 0);
  assert.deepEqual(choice, { from: 5, to: 4 });
});

test('电脑有同样安全的走法时，优先离开已经出现过的局面', () => {
  const g = setup('flip', [
    [0, 'red', 'r'],
    [31, 'black', 'r'],
  ]);
  const first = chooseLeisureMove(g.position, seeded(3))!;
  const key = leisureKey(playLeisure(g, first).position);
  const other = chooseLeisureMove(g.position, seeded(3), [key]);
  assert(other);
  assert.notDeepEqual(other, first);
  assert.notEqual(playLeisure(g, other), g);
});

test('两种玩法连续走子和应手时，手数、库存、阵营和终局保持一致', () => {
  for (const mode of ['flip', 'hidden'] as const) {
    const rand = seeded(100);
    let game = newLeisure(mode, rand);
    for (let i = 0; i < 100 && !game.result; i++) {
      const moves = leisureMoves(game.position);
      const action =
        game.human === game.position.turn
          ? moves[Math.floor(rand() * moves.length)]
          : chooseLeisureMove(game.position, rand, game.history);
      assert(action);
      const next = playLeisure(game, action);
      assert.notEqual(next, game);
      assert.notEqual(next.position.turn, game.position.turn);
      const secrets = next.secrets.filter((p): p is Piece => !!p);
      assert.equal(secrets.length, next.position.down.filter(Boolean).length);
      assert.deepEqual(new Set(secrets), new Set(next.position.unseen));
      game = next;
    }
  }
});
