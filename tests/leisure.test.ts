import assert from 'node:assert/strict';
import { newFriendRoom, GameError } from '../lib/game';
import {
  dealLeisure,
  publicLeisure,
  applyLeisure,
  type LeisureMatch,
} from '../worker/leisure-room';
import { chooseLeisureMove, leisureAcceptsDraw } from '../lib/leisure-ai';
import {
  leisureFrame,
  leisureRecord,
  leisureTrial,
} from '../lib/leisure-record';
import { gameStep } from '../lib/presentation';
import {
  leisureCheck,
  leisureKey,
  leisureMoves,
  leisureRemaining,
  leisureTargets,
  newLeisure,
  playLeisure,
  resignLeisure,
  type LeisureGame,
  type LeisureMode,
  type LeisureView,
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

test('揭棋长将同象棋判负，电脑不会走出长将判负的一步', () => {
  // 红帅在 85 与 76 间躲，黑车在 72 与 81 间每步都将。
  const start = setup('hidden', [
    [76, 'red', 'k'],
    [3, 'black', 'k'],
    [72, 'black', 'r'],
  ]);
  let g = start;
  const plies: [number, number][] = [
    [76, 85],
    [72, 81],
    [85, 76],
    [81, 72],
    [76, 85],
    [72, 81],
    [85, 76],
  ];
  for (const [from, to] of plies) {
    g = step(g, from, to);
    assert.equal(g.result, null);
  }
  for (let seed = 1; seed <= 20; seed++)
    assert.notDeepEqual(
      chooseLeisureMove(g.position, seeded(seed), g.history),
      { from: 81, to: 72 },
    );
  assert.deepEqual(step(g, 81, 72).result, {
    winner: 'red',
    reason: 'repeat',
  });
  // 不将军的往返照旧判和。
  let idle = setup('hidden', [
    [85, 'red', 'k'],
    [5, 'black', 'k'],
    [9, 'black', 'r'],
  ]);
  for (let cycle = 0; cycle < 2; cycle++)
    idle = step(step(step(step(idle, 85, 84), 9, 10), 84, 85), 10, 9);
  assert.deepEqual(idle.result, { winner: 'draw', reason: 'repeat' });
});

test('揭棋长将多由躲将的一方走成第三次重复，电脑也要提前停下', () => {
  // 电脑自对弈实录：黑车 84↔75 来回将，红帅 85↔76 来回躲，第 39 手红方躲完判黑负。
  const record = [
    [70, 34],
    [2, 22],
    [22, 58],
    [4, 3],
    [87, 67],
    [7, 24],
    [58, 54],
    [1, 12],
    [85, 84],
    [19, 55],
    [81, 82],
    [6, 22],
    [54, 0],
    [31, 40],
    [89, 62],
    [8, 26],
    [34, 35],
    [5, 13],
    [35, 26],
    [13, 12],
    [84, 85],
    [12, 84],
    [85, 76],
    [84, 75],
    [76, 85],
    [75, 84],
    [85, 76],
    [84, 75],
    [76, 85],
    [62, 79],
    [26, 25],
    [75, 84],
    [85, 76],
    [84, 75],
    [76, 85],
    [75, 84],
    [85, 76],
    [84, 75],
    [76, 85],
  ];
  let g = newLeisure('hidden', seeded(14 * 7919));
  for (const [from, to] of record.slice(0, 37)) g = step(g, from, to);
  assert.equal(g.result, null);
  const ended = record
    .slice(37)
    .reduce((x, [from, to]) => step(x, from, to), g);
  assert.deepEqual(ended.result, { winner: 'red', reason: 'repeat' });
  for (let seed = 1; seed <= 20; seed++)
    assert.notDeepEqual(
      chooseLeisureMove(g.position, seeded(seed), g.history),
      { from: 84, to: 75 },
    );
});

test('揭棋红黑混洗，明将帅，首手按马走，落子揭车后立即按车走', () => {
  const g = newLeisure('hidden', seeded(7));
  assert.equal(g.human, 'red');
  assert.equal(leisureMoves(g.position).length, 50);
  assert.equal(g.position.down.filter(Boolean).length, 30);
  assert.equal(g.secrets[4], null);
  assert.equal(g.secrets[85], null);
  for (const side of ['red', 'black'] as const) {
    assert.equal(g.secrets.filter((p) => p?.side === side).length, 15);
    assert(
      g.secrets.some(
        (p, i) => p?.side === side && g.position.board[i]?.side !== side,
      ),
    );
  }
  assert(!g.secrets.some((p) => p?.kind === 'k'));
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

function putUnder(g: LeisureGame, at: number, side: Side, kind: Kind) {
  const where = g.secrets.findIndex((p) => p?.side === side && p.kind === kind);
  assert(where >= 0 && g.position.down[at]);
  [g.secrets[at], g.secrets[where]] = [g.secrets[where], g.secrets[at]];
}

test('将帅都能吃左右暗子，不能吃己方明子，折损只按真实身份计算', () => {
  for (const [king, side] of [
    [85, 'red'],
    [4, 'black'],
  ] as const) {
    const g = newLeisure('hidden', seeded(3));
    g.position.turn = side;
    for (const to of [king - 1, king + 1]) {
      for (const owner of ['red', 'black'] as const) {
        putUnder(g, to, owner, 'r');
        const n = step(g, king, to);
        assert.equal(n.position.board[to], g.position.board[king]);
        assert.equal(n.last?.captured, g.secrets[to]);
        assert.equal(n.last?.tookHidden, true);
        assert.equal(n.position.turn, opposite(side));
        assert.equal(n.position.unseen.length, 29);
        assert.equal(n.position.down[to], false);
        const before = leisureRemaining(g.position);
        const after = leisureRemaining(n.position);
        assert.equal(new Set(before).size, 32);
        assert.deepEqual(
          new Set(after),
          new Set(before.filter((p) => p !== g.secrets[to])),
        );
      }
      const faceUp = structuredClone(g);
      faceUp.position.down[to] = false;
      assert.equal(step(faceUp, king, to), faceUp);
    }
  }
});

test('揭出敌车反将自己，下一手吃将才结束，红黑双方对称', () => {
  for (const [side, from, to, king] of [
    ['red', 83, 67, 85],
    ['black', 2, 22, 4],
  ] as const) {
    const g = newLeisure('hidden', seeded(9));
    g.position.turn = side;
    const other = opposite(side);
    putUnder(g, from, other, 'r');
    const n = step(g, from, to);
    assert.equal(n.result, null);
    assert.equal(n.position.turn, other);
    assert.equal(n.position.board[to]?.side, other);
    assert.equal(n.position.takeGeneralFrom, to);
    assert(leisureCheck(n.position, side));
    assert(targets(n, to).includes(king));
    assert.deepEqual(chooseLeisureMove(n.position, seeded(99)), {
      from: to,
      to: king,
    });
    const win = step(n, to, king);
    assert.deepEqual(win.result, { winner: other, reason: 'general' });
    assert.equal(win.last?.captured?.kind, 'k');
    assert.equal(win.position.board[king]?.kind, 'r');
    assert.equal(chooseLeisureMove(win.position), null);
    const passed = step(n, to, to + 1);
    assert.notEqual(passed, n);
    assert.equal(passed.position.takeGeneralFrom, null);
    assert.equal(passed.result, null);
    assert.notEqual(
      leisureKey(n.position),
      leisureKey({ ...n.position, takeGeneralFrom: null }),
    );
    putUnder(g, from, other, 'h');
    const safe = step(g, from, to);
    assert.equal(safe.position.takeGeneralFrom, null);
    assert.equal(safe.position.board[to]?.side, other);
    assert(targets(safe, to).length > 0);
  }
});

test('揭出的炮若被牵制，不能吃帅后让自己的将被将军', () => {
  const g = newLeisure('hidden', seeded(50));
  const red = step(g, 70, 67);
  const black = step(red, 25, 79);
  const n = step(black, 58, 49);
  // Removing the black cannon would leave one screen between red's
  // cannon on 67 and black's general on 4.
  assert.equal(n.position.board[49]?.kind, 'c');
  assert.equal(n.position.board[67]?.kind, 'c');
  assert.equal(n.position.takeGeneralFrom, null);
  assert(!targets(n, 49).includes(85));
  assert.equal(step(n, 49, 85), n);
  assert.notDeepEqual(chooseLeisureMove(n.position, seeded(1)), {
    from: 49,
    to: 85,
  });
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
  assert.equal(step(g, 49, 50), g);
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

test('电脑按公开棋值应答提和，均势 40 手接和，落后提前接受，直接获胜优先', () => {
  for (const mode of ['flip', 'hidden'] as const) {
    const opening = newLeisure(mode, seeded(5)).position;
    assert.equal(leisureAcceptsDraw(opening, 'red', 39), false);
    assert.equal(leisureAcceptsDraw(opening, 'red', 40), true);
  }
  const hidden = newLeisure('hidden', () => 0.039);
  const losing = step(hidden, 70, 7);
  assert.equal(losing.last?.captured?.kind, 'r');
  assert.equal(leisureAcceptsDraw(losing.position, 'red', 1), true);
  assert.equal(leisureAcceptsDraw(losing.position, 'black', 100), false);
  const checks = step(hidden, 83, 67);
  assert.equal(checks.position.takeGeneralFrom, 67);
  assert.equal(leisureAcceptsDraw(checks.position, 'red', 40), false);
  const winning = setup('flip', [
    [0, 'red', 'p'],
    [1, 'black', 'k'],
  ]);
  assert.equal(leisureAcceptsDraw(winning.position, 'black', 10), false);
  const mate = setup('hidden', [
    [4, 'black', 'k'],
    [85, 'red', 'k'],
    [49, 'red', 'p'],
    [12, 'red', 'r'],
    [24, 'red', 'h'],
    [18, 'red', 'r'],
    [36, 'black', 'r'],
    [38, 'black', 'r'],
    [41, 'black', 'c'],
    [44, 'black', 'c'],
    [54, 'black', 'h'],
    [62, 'black', 'h'],
  ]);
  // Even in a material deficit, a forced mate is worth more than a draw.
  assert.equal(step(mate, 18, 22).result?.winner, 'red');
  assert.equal(leisureAcceptsDraw(mate.position, 'black', 10), false);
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
      const remaining = leisureRemaining(next.position);
      assert.equal(new Set(remaining).size, remaining.length);
      assert.equal(
        remaining.length,
        leisureRemaining(game.position).length - (next.last?.captured ? 1 : 0),
      );
      game = next;
    }
  }
});

function table(mode: LeisureMode) {
  const room = newFriendRoom('test', { id: 'host', name: 'A' }, 0, 1000);
  let match = dealLeisure(mode, seeded(105));
  let now = 2000;
  const send = (
    who: string,
    action: string,
    params: Record<string, unknown> = {},
  ) => {
    const next = applyLeisure(room, match, who, { action, ...params }, ++now);
    assert(next, 'still a leisure table');
    match = next;
    return publicLeisure(match);
  };
  const play = (who: string, from: number, to = from) =>
    send(who, 'leisure-move', { from, to });
  return {
    room,
    send,
    play,
    view: () => publicLeisure(match),
    privateMatch: () => match,
  };
}

test('揭棋回放须与末手公开的双方身份和揭面标记一致', () => {
  const match = dealLeisure('hidden', seeded(1));
  match.moves = [
    { from: 64, to: 1 },
    { from: 25, to: 88 },
  ];
  match.game = match.moves.reduce(playLeisure, match.game);
  const view = publicLeisure(match);
  const { last, position } = view;
  assert(last?.captured && last.revealed && last.tookHidden);
  const captured = last.captured;
  // Replayed equivalent faces need not have the same private piece ID.
  assert.equal(
    leisureRecord({
      ...view,
      last: { ...last, captured: { ...captured, id: 'another' } },
    }).length,
    3,
  );
  for (const changed of [
    { ...last, revealed: false },
    { ...last, tookHidden: false },
    { ...last, captured: null },
    { ...last, captured: { ...captured, kind: 'r' as const } },
    { ...last, captured: { ...captured, side: 'red' as const } },
  ]) {
    assert.deepEqual(leisureRecord({ ...view, last: changed }), [
      { position, last: changed },
    ]);
  }
  // Two hidden captures can be swapped while preserving board and inventory.
  const [first, second] = view.record!;
  [first[3], second[3]] = [second[3], first[3]];
  assert.deepEqual(leisureRecord(view), [{ position, last }]);
});

for (const mode of ['flip', 'hidden'] as const) {
  test(mode + ' 公开回放没有提前揭面，连续推演不改变实战', () => {
    const random = seeded(45);
    const match = dealLeisure(mode, random);
    const positions = [leisureKey(match.game.position)];
    while (match.moves.length < 100 && !match.game.result) {
      const moves = leisureMoves(match.game.position);
      const move = moves[Math.floor(random() * moves.length)];
      match.game = playLeisure(match.game, move);
      match.moves.push(move);
      positions.push(leisureKey(match.game.position));
    }
    const view = publicLeisure(match);
    const before = structuredClone(match);
    const frames = leisureRecord(JSON.parse(JSON.stringify(view)));
    assert.deepEqual(
      frames.map(({ position }) => leisureKey(position)),
      positions,
    );
    const trial = leisureTrial(frames, view.first, random);
    assert.deepEqual(trial.history, match.game.history);
    assert.equal(trial.quiet, match.game.quiet);
    assert.deepEqual(match, before);
  });
  test(
    mode + ' 好友局只公开固定原位及未翻库存，整副暗子换序后公开内容不变',
    () => {
      const a = dealLeisure(mode, seeded(4));
      const b = dealLeisure(mode, seeded(15));
      assert.notDeepEqual(a.deal, b.deal);
      assert.deepEqual(publicLeisure(a), publicLeisure(b));
      const move = mode === 'flip' ? { from: 14, to: 14 } : { from: 64, to: 1 };
      a.game = playLeisure(a.game, move);
      a.moves.push(move);
      const before = structuredClone(publicLeisure(a));
      const hidden = a.game.secrets.flatMap((piece, i) => (piece ? [i] : []));
      const secrets = a.game.secrets;
      const [x, y] = hidden;
      [secrets[x], secrets[y]] = [secrets[y], secrets[x]];
      assert.deepEqual(publicLeisure(a), before);
      assert.deepEqual(Object.keys(before).sort(), [
        'first',
        'last',
        'ply',
        'position',
        'record',
        'result',
      ]);
      assert.equal(before.last?.tookHidden, mode === 'hidden');
      assert.equal(before.position.unseen.length, mode === 'hidden' ? 28 : 31);
      // The historical deal and remaining secrets differ after a move.
      // Swap the same two covered squares in both representations.
      [a.deal[x], a.deal[y]] = [a.deal[y], a.deal[x]];
      const after = publicLeisure(a);
      assert.equal(JSON.stringify(after), JSON.stringify(before));
      const trial = (view: LeisureView) =>
        leisureTrial(leisureRecord(view), view.first, seeded(99));
      assert.deepEqual(trial(after), trial(before));
      const simulated = trial(before);
      assert.equal(
        simulated.secrets.filter(Boolean).length,
        before.position.unseen.length,
      );
      assert.deepEqual(
        new Set(simulated.secrets.filter(Boolean)),
        new Set(simulated.position.unseen),
      );
      assert.deepEqual(simulated.history, a.game.history);
      const attempt = leisureMoves(simulated.position)[0];
      const played = playLeisure(simulated, attempt);
      assert.notEqual(played, simulated);
      assert.deepEqual(played, playLeisure(trial(after), attempt));
      assert.equal(JSON.stringify(publicLeisure(a)), JSON.stringify(before));
      // Reading the private deal at any still-covered index is itself a bug.
      for (const i of hidden)
        Object.defineProperty(a.deal, i, {
          get() {
            throw new Error('hidden face read');
          },
        });
      assert.deepEqual(publicLeisure(a), before);
      const frames = leisureRecord(before);
      assert.equal(frames.length, 2);
      assert.equal(leisureKey(frames[1].position), leisureKey(before.position));
      assert.equal(frames[1].last?.captured?.kind, before.last?.captured?.kind);
      for (const record of [
        undefined,
        null,
        [],
        [{}],
        [null],
        [[1]],
        [[1, 2, {}, '']],
        [[-1, 2]],
        [[move.from, move.to, 'bogus']],
        [[move.from, move.to, 'bp', null]],
      ]) {
        const invalid = { ...before, record } as LeisureView;
        assert.deepEqual(leisureRecord(invalid), [
          { position: before.position, last: before.last },
        ]);
      }
    },
  );
  test(mode + ' 好友局须双准备，拒绝越权、普通走子、非法落点和伪造身份', () => {
    const { room, send, play, view } = table(mode);
    send('host', 'ready');
    assert.throws(() => play('host', 2), GameError);
    send('guest', 'join');
    assert.throws(() => play('host', 2), GameError);
    assert.throws(() => send('watch', 'ready', { side: 'black' }), GameError);
    send('guest', 'ready');
    assert(!room.ready);
    const snapshot = structuredClone(view());
    assert.throws(() => play('guest', 2), GameError);
    assert.throws(() => send('host', 'move', { from: 54, to: 45 }), GameError);
    assert.throws(
      () => send('host', 'leisure-move', { from: '0', to: '0' }),
      GameError,
    );
    assert.throws(() => play('host', 85, 1), GameError);
    assert.throws(
      () => send('watch', 'leisure-move', { from: 0, to: 0, player: 'host' }),
      GameError,
    );
    assert.throws(() => send('host', 'offer-rematch'), GameError);
    assert.deepEqual(view(), snapshot);
  });
  test(
    mode + ' 同意悔棋退回本人上手及应着，拒绝不改局面，重翻原子，重赛交换先手',
    () => {
      const { room, send, play, view, privateMatch } = table(mode);
      send('guest', 'join');
      send('guest', 'chat', { text: 'Hello' });
      send('guest', 'ready');
      send('host', 'ready');
      const first =
        mode === 'flip'
          ? privateMatch().deal.findIndex((p) => p?.side === 'black')
          : 85;
      const opening = structuredClone(view());
      const move = () => play('host', first, mode === 'flip' ? first : 84);
      const played = move();
      assert.equal(played.first, mode === 'flip' ? 'black' : 'red');
      if (mode === 'hidden')
        assert.deepEqual(played.last?.captured, privateMatch().deal[84]);
      assert.throws(() => send('guest', 'undo'), GameError);
      const second =
        mode === 'flip'
          ? play('guest', first === 1 ? 2 : 1)
          : play('guest', 4, 5);
      const record = leisureRecord(JSON.parse(JSON.stringify(second)));
      assert.deepEqual(
        record.map(({ position }) => leisureKey(position)),
        [opening, played, second].map(({ position }) => leisureKey(position)),
      );
      send('host', 'undo');
      assert.throws(() => send('host', 'respond', { accept: true }), GameError);
      assert.throws(
        () => send('watch', 'respond', { accept: true }),
        GameError,
      );
      assert.deepEqual(send('guest', 'respond', { accept: false }), second);
      // Asked once on a board: the same again waits for the next move or take-back.
      const again = { code: 'already-asked' };
      assert.throws(() => send('host', 'undo'), again);
      send('host', 'offer-draw');
      send('host', 'cancel-offer');
      assert.throws(() => send('host', 'offer-draw'), again);
      if (mode === 'flip') play('host', first === 3 ? 4 : 3);
      else play('host', 81, 72);
      send('host', 'undo');
      assert.deepEqual(send('guest', 'respond', { accept: true }), second);
      send('host', 'undo');
      assert.deepEqual(send('guest', 'respond', { accept: true }), opening);
      assert.equal(leisureRecord(view()).length, 1);
      assert.deepEqual(move(), played);
      assert.equal(room.chat.length, 1);
      send('guest', 'offer-draw');
      send('host', 'respond', { accept: true });
      assert.deepEqual(view().result, { winner: 'draw', reason: 'agreed' });
      assert.throws(() => send('host', 'undo'), GameError);
      // 再来一局 goes back to the 准备 table; the finished game stays until both are ready.
      send('guest', 'offer-rematch');
      assert.deepEqual(room.ready, { red: false, black: true });
      assert.equal(room.offer, null);
      assert.deepEqual(view().result, { winner: 'draw', reason: 'agreed' });
      assert.throws(() => send('host', 'respond', { accept: true }), GameError);
      // Pressed at the same time on the other side: that counts as ready.
      send('host', 'offer-rematch');
      assert.equal(room.ready, undefined);
      assert.equal(room.chat.length, 0);
      assert.equal(room.round, 2);
      assert.equal(room.players.red?.id, 'guest');
      assert.deepEqual(view(), opening);
      if (mode === 'flip') play('guest', 2);
      else play('guest', 85, 86);
      const winner = view().first;
      assert.deepEqual(send('host', 'resign').result, {
        winner,
        reason: 'resign',
      });
    },
  );
}

test('好友房局后在准备桌换玩法：揭棋换成象棋或翻翻棋，换的人算准备，对方准备才开局', () => {
  for (const chosen of ['xiangqi', 'flip'] as const) {
    const room = newFriendRoom('switch', { id: 'host', name: 'A' }, 0, 1000);
    let match: LeisureMatch | null = dealLeisure('hidden', seeded(7));
    const send = (who: string, action: Record<string, unknown>) =>
      (match = applyLeisure(room, match!, who, action, 2000));
    send('guest', { action: 'join', name: 'B' });
    send('host', { action: 'ready' });
    send('guest', { action: 'ready' });
    assert.throws(
      () => send('host', { action: 'settings', mode: 'flip' }),
      GameError,
    );
    send('host', { action: 'leisure-move', from: 85, to: 84 });
    send('guest', { action: 'resign' });
    assert(match!.game.result);
    send('guest', { action: 'offer-rematch' });
    assert.deepEqual(room.ready, { red: false, black: true });
    const terms = {
      action: 'settings',
      mode: chosen,
      clockMinutes: 10,
      clockByoyomi: 30,
      undoRule: 'never',
    };
    assert.throws(() => send('watch', terms), GameError);
    assert.throws(() => send('host', { ...terms, clockMinutes: 7 }), GameError);
    assert.throws(
      () => send('host', { ...terms, clockIncrement: 5 }),
      GameError,
    );
    assert.throws(() => send('host', { ...terms, mode: 'chess' }), GameError);
    send('host', terms);
    // The one who changed it is ready; the other has to see it first.
    assert.deepEqual(room.ready, { red: true, black: false });
    assert.equal(room.next?.by, 'red');
    assert.equal(room.next?.mode, chosen);
    // A 再来一局 sent before the change arrived does not agree to it.
    send('guest', { action: 'offer-rematch' });
    assert.deepEqual(room.ready, { red: true, black: false });
    assert(match!.game.result, 'the finished game stays on');
    send('guest', { action: 'chat', text: 'gg' });
    send('guest', { action: 'ready' });
    assert.equal(room.ready, undefined);
    assert.equal(room.next, undefined);
    // The finished game's chat goes with it, whichever board comes next.
    assert.equal(room.chat.length, 0);
    assert.equal(room.round, 2);
    assert.equal(room.players.red?.id, 'guest');
    if (chosen === 'xiangqi') {
      assert.equal(match, null);
      assert.equal(room.clockMinutes, 10);
      assert.equal(room.clockByoyomi, 30);
      assert.equal(room.undoRule, 'never');
      assert.deepEqual(room.clocks, { red: 600000, black: 600000 });
    } else {
      assert.equal(match!.game.position.mode, 'flip');
      assert.equal(match!.moves.length, 0);
      assert.equal(room.clockMinutes, 0);
      assert.equal(room.clockByoyomi, undefined);
    }
  }
});

test('揭棋好友局按棋盘认「新的一步」：重发同一盘棋不算，记录认出接着走的一步', () => {
  const { send, play, view } = table('hidden');
  send('guest', 'join');
  send('guest', 'ready');
  send('host', 'ready');
  const frame = (v: LeisureView, version: number) =>
    leisureFrame('room:1', JSON.parse(JSON.stringify(v)), version);
  const opening = structuredClone(view());
  const played = play('host', 85, 84);
  assert.equal(gameStep(frame(opening, 1), frame(played, 2)).kind, 'forward');
  // 对方吃子后马上说话：房间整份重发，同一盘棋，不是新的一步。
  const chatted = send('guest', 'chat', { text: 'Hi' });
  assert.deepEqual(gameStep(frame(played, 2), frame(chatted, 3)), {
    kind: 'same',
    plies: 0,
    ended: false,
    reopened: false,
  });
  // 中间夹着聊天的一步：版本隔开了，按公开记录认出是接着走的。
  const second = play('guest', 4, 5);
  assert.deepEqual(gameStep(frame(played, 2), frame(second, 4)), {
    kind: 'forward',
    plies: 1,
    ended: false,
    reopened: false,
  });
  assert.equal(gameStep(frame(opening, 1), frame(second, 4)).plies, 2);
  assert.equal(gameStep(frame(opening, 1), frame(second, 4)).kind, 'forward');
  // 旧房间没有记录：只有紧接着的版本才算接着走。
  const { record: _record, ...old } = second;
  assert.equal(gameStep(frame(played, 2), frame(old, 4)).kind, 'jump');
  assert.equal(gameStep(frame(played, 3), frame(old, 4)).kind, 'forward');
  // 悔棋：步数变少。
  assert.equal(gameStep(frame(second, 4), frame(played, 5)).kind, 'back');
});
