import assert from 'node:assert/strict';
import { nextGameViewport } from '../lib/game-viewport';
import {
  canPlayLive,
  rematchControl,
  recentChat,
  steamControl,
  CHAT_BUBBLE_MS,
  displayNotation,
} from '../lib/mobile-game';
import {
  newRoom,
  newFriendRoom,
  applyAction,
  type PublicRoom,
  type Room,
  type UndoRule,
} from '../lib/game';
import { initialBoard, label, notation } from '../lib/xiangqi';
import { capturedBy } from '../lib/presentation';
import { existsSync } from 'node:fs';
import {
  CHAT_BURST,
  CHAT_BURST_MS,
  PHRASES,
  chatText,
  newPhrase,
  phraseSound,
} from '../lib/quick-chat';
import { GameError } from '../lib/game';
import { pack } from '../lib/room-wire';
import { startRoomSync } from '../lib/room-sync';
import { gameStep, roomFrame, updateFeedback } from '../lib/presentation';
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
function fresh() {
  const r = newRoom('mobile-test', { id: 'red', name: '红棋友' }, 0, now);
  applyAction(r, 'black', { action: 'join', name: '黑棋友' }, now);
  return r;
}
function publicRoom(r: Room, you: 'red' | 'black' | null = 'red'): PublicRoom {
  return {
    ...structuredClone(r),
    players: {
      red: { name: '红', online: true },
      black: r.players.black ? { name: '黑', online: true } : null,
    },
    you,
    version: 1,
    serverNow: now,
  };
}

test('红方回合只允许红方操作，黑方点击不会触发走棋', () => {
  const r = fresh();
  assert(canPlayLive(publicRoom(r, 'red'), false));
  assert(!canPlayLive(publicRoom(r, 'black'), false));
  applyAction(r, 'red', { action: 'move', from: 54, to: 45 }, now);
  assert(!canPlayLive(publicRoom(r, 'red'), false));
  assert(canPlayLive(publicRoom(r, 'black'), false));
});
test('提和、请求悔棋没答复前双方都不能走子；邀请再来一局不拦', () => {
  const r = fresh();
  for (const side of ['red', 'black'] as const) {
    applyAction(r, side, { action: 'offer-draw' }, now);
    assert(!canPlayLive(publicRoom(r), false));
    applyAction(r, side, { action: 'cancel-offer' }, now);
    assert(canPlayLive(publicRoom(r), false));
  }
  applyAction(r, 'black', { action: 'offer-rematch' }, now);
  assert(canPlayLive(publicRoom(r), false));
});
test('等待入座、观战、请求中和终局均忽略棋盘点击', () => {
  const r = fresh();
  assert(!canPlayLive(null, false));
  assert(!canPlayLive(publicRoom(r, null), false));
  assert(!canPlayLive(publicRoom(r), true));
  const waiting = newRoom('waiting', { id: 'red', name: '红' }, 0, now);
  assert(!canPlayLive(publicRoom(waiting), false));
  applyAction(r, 'black', { action: 'resign' }, now);
  assert(!canPlayLive(publicRoom(r), false));
});
test('终局默认显示再来一局', () => {
  const r = fresh();
  applyAction(r, 'red', { action: 'resign' }, now);
  assert.deepEqual(rematchControl(publicRoom(r), false), {
    label: '再来一局',
    intent: 'offer',
    disabled: false,
  });
});
test('发出再战邀请后我方等待，对方按钮改为应邀出战', () => {
  const r = fresh();
  applyAction(r, 'red', { action: 'offer-rematch' }, now);
  assert.deepEqual(rematchControl(publicRoom(r, 'red'), false), {
    label: '等待应战',
    intent: 'offer',
    disabled: true,
  });
  assert.deepEqual(rematchControl(publicRoom(r, 'black'), false), {
    label: '应邀出战',
    intent: 'accept',
    disabled: false,
  });
});
test('局后再来一局回到准备桌：对方按钮改为应邀出战，准备后交换红黑', () => {
  const r = fresh();
  applyAction(r, 'red', { action: 'resign' }, now);
  applyAction(r, 'red', { action: 'offer-rematch' }, now);
  assert.deepEqual(rematchControl(publicRoom(r, 'black'), false), {
    label: '应邀出战',
    intent: 'table',
    disabled: false,
  });
  assert.deepEqual(rematchControl(publicRoom(r, 'red'), false), {
    label: '再来一局',
    intent: 'table',
    disabled: false,
  });
  assert.equal(rematchControl(publicRoom(r, null), false).disabled, true);
  applyAction(r, 'black', { action: 'ready' }, now);
  assert.equal(r.round, 2);
  assert.equal(r.players.red?.id, 'black');
  assert.equal(r.result, null);
  assert.equal(r.offer, null);
  assert.deepEqual(r.board, initialBoard());
});
test('撤回或婉拒邀请后按钮恢复再来一局', () => {
  for (const action of ['cancel-offer', 'respond']) {
    const r = fresh();
    applyAction(r, 'red', { action: 'offer-rematch' }, now);
    applyAction(
      r,
      action === 'respond' ? 'black' : 'red',
      { action, accept: false },
      now,
    );
    assert.equal(rematchControl(publicRoom(r), false).label, '再来一局');
    assert.equal(rematchControl(publicRoom(r), false).disabled, false);
  }
});
test('提和不能被再战按钮错误接受，观战者不能应战', () => {
  const r = fresh();
  applyAction(r, 'red', { action: 'offer-draw' }, now);
  assert.equal(rematchControl(publicRoom(r, 'black'), false).disabled, true);
  assert.notEqual(
    rematchControl(publicRoom(r, 'black'), false).label,
    '应邀出战',
  );
  r.offer = { kind: 'rematch', side: 'red' };
  assert.equal(rematchControl(publicRoom(r, null), false).disabled, true);
  assert.equal(rematchControl(publicRoom(r, 'black'), true).disabled, true);
});
test('再蒸一下撤回终局并恢复吃掉的棋子和走棋权', () => {
  const r = fresh();
  applyAction(r, 'red', { action: 'move', from: 64, to: 1 }, now);
  applyAction(r, 'black', { action: 'resign' }, now);
  assert.equal(capturedBy(r.board, 'red').length, 1);
  applyAction(r, 'black', { action: 'undo' }, now);
  assert.equal(r.result, null);
  assert.equal(r.history.length, 0);
  assert.equal(r.turn, 'red');
  assert.deepEqual(capturedBy(r.board, 'red'), []);
  assert(canPlayLive(publicRoom(r, 'red'), false));
});
test('零步认输也可再蒸一下，不需要重开棋局', () => {
  const r = fresh();
  applyAction(r, 'red', { action: 'resign' }, now);
  applyAction(r, 'black', { action: 'undo' }, now);
  assert.equal(r.round, 1);
  assert.equal(r.result, null);
  assert.equal(r.players.red?.id, 'red');
});
function ruled(undo: UndoRule) {
  const r = newFriendRoom(
    'steam',
    { id: 'red', name: '红' },
    0,
    now,
    'red',
    undo,
  );
  applyAction(r, 'black', { action: 'join', name: '黑' }, now);
  applyAction(r, 'red', { action: 'ready' }, now);
  applyAction(r, 'black', { action: 'ready' }, now);
  applyAction(r, 'red', { action: 'move', from: 64, to: 67 }, now);
  applyAction(r, 'black', { action: 'resign' }, now);
  return r;
}
test('结算页再蒸一下：需同意时是请求，等待中不能再按，对方看到同意悔棋', () => {
  const r = ruled('ask');
  const mine = steamControl(publicRoom(r, 'red'), false);
  assert.deepEqual(mine, { label: undefined, intent: 'undo', disabled: false });
  applyAction(r, 'red', { action: 'undo' }, now);
  assert.notEqual(r.result, null);
  assert.deepEqual(steamControl(publicRoom(r, 'red'), false), {
    label: '等待同意',
    intent: 'undo',
    disabled: true,
  });
  assert.deepEqual(steamControl(publicRoom(r, 'black'), false), {
    label: '同意悔棋',
    intent: 'accept',
    disabled: false,
  });
  assert.equal(
    steamControl(publicRoom(r, 'black'), false, 'en').label,
    'Allow takeback',
  );
  // While the request stands, 再来一局 waits for it to be answered.
  assert.equal(rematchControl(publicRoom(r, 'black'), false).disabled, true);
  assert.equal(steamControl(publicRoom(r, null), false).disabled, true);
});
test('结算页再蒸一下：不许悔棋时按不了；随便悔时和以前一样', () => {
  assert.equal(
    steamControl(publicRoom(ruled('never'), 'red'), false).disabled,
    true,
  );
  assert.equal(
    steamControl(publicRoom(ruled('never'), 'black'), false).disabled,
    true,
  );
  const free = ruled('free');
  assert.equal(steamControl(publicRoom(free, 'black'), false).disabled, false);
  assert.equal(steamControl(publicRoom(free, 'black'), true).disabled, true);
});
test('新聊天气泡分别属于发送者头像', () => {
  const r = fresh();
  applyAction(r, 'red', { action: 'chat', text: '好棋' }, now);
  applyAction(r, 'black', { action: 'chat', text: '再来' }, now + 100);
  assert.equal(recentChat(publicRoom(r), 'red', now + 500)?.text, '好棋');
  assert.equal(recentChat(publicRoom(r), 'black', now + 500)?.text, '再来');
});
test('同一方新消息替换旧气泡，另一方保持自己的气泡', () => {
  const r = fresh();
  r.chat = [
    { side: 'red', text: '第一句', at: now },
    { side: 'black', text: '黑方回复', at: now + 200 },
    { side: 'red', text: '第二句', at: now + 1200 },
  ];
  assert.equal(recentChat(publicRoom(r), 'red', now + 1300)?.text, '第二句');
  assert.equal(
    recentChat(publicRoom(r), 'black', now + 1300)?.text,
    '黑方回复',
  );
});
test('气泡五秒后消失，聊天记录仍保留', () => {
  const r = fresh();
  r.chat = [{ side: 'red', text: '聊天记录', at: now }];
  assert(recentChat(publicRoom(r), 'red', now + CHAT_BUBBLE_MS - 1));
  assert.equal(recentChat(publicRoom(r), 'red', now + CHAT_BUBBLE_MS), null);
  assert.equal(r.chat.length, 1);
  assert.equal(recentChat(publicRoom(r), 'black', now), null);
});
test('表情和文字一样，都在头像旁停五秒', () => {
  const r = fresh();
  r.chat = [
    { side: 'red', text: '🍵', emote: 'tea', at: now },
    { side: 'black', text: '好棋', at: now },
  ];
  assert.equal(CHAT_BUBBLE_MS, 5000);
  for (const side of ['red', 'black'] as const) {
    assert(recentChat(publicRoom(r), side, now + CHAT_BUBBLE_MS - 1));
    assert.equal(recentChat(publicRoom(r), side, now + CHAT_BUBBLE_MS), null);
  }
});
test('刷新不重新弹出过期消息，异常未来时间也不显示', () => {
  const r = fresh();
  r.chat = [{ side: 'red', text: '旧消息', at: now }];
  assert.equal(recentChat(publicRoom(r), 'red', now + 60000), null);
  assert.equal(recentChat(publicRoom(r), 'red', now - 5000), null);
});
test('快捷短语存编号，各语言按编号显示，中文原句留给旧页面', () => {
  const r = fresh();
  applyAction(r, 'red', { action: 'chat', phrase: 'nice' }, now);
  const m = r.chat.at(-1)!;
  assert.equal(m.phrase, 'nice');
  assert.equal(m.text, '好棋！');
  assert.equal(chatText('en', m), 'Good move!');
  assert.equal(chatText('zh', m), '好棋！');
  assert.deepEqual(recentChat(publicRoom(r), 'red', now + 100), m);
});
test('表情存编号和对应的 emoji，未知编号不发送', () => {
  const r = fresh();
  applyAction(r, 'black', { action: 'chat', emote: 'tea' }, now);
  assert.deepEqual(r.chat.at(-1), {
    side: 'black',
    text: '🍵',
    emote: 'tea',
    at: now,
  });
  for (const bad of [{ emote: 'toString' }, { phrase: 'x' }, { emote: 3 }])
    assert.throws(
      () => applyAction(r, 'red', { action: 'chat', ...bad }, now + 5000),
      (e) => e instanceof GameError && e.code === 'chat-empty',
    );
  assert.equal(r.chat.length, 1);
});
test('新到的快捷短语按看的人的语言念出来，越南语和文字、表情不念', () => {
  const r = fresh();
  applyAction(r, 'red', { action: 'chat', text: 'hi' }, now);
  const before = [...r.chat];
  applyAction(r, 'black', { action: 'chat', phrase: 'hurry' }, now + 1000);
  applyAction(r, 'red', { action: 'chat', emote: 'tea' }, now + 2000);
  const said = newPhrase(before, r.chat);
  assert.equal(said?.phrase, 'hurry');
  assert.equal(phraseSound('zh', said!), '/sounds/phrases/zh-hurry.mp3');
  assert.equal(phraseSound('en', said!), '/sounds/phrases/en-hurry.mp3');
  assert.equal(phraseSound('vi', said!), null);
  assert.equal(newPhrase(r.chat, r.chat), null);
  assert.equal(newPhrase(before, before), null);
  for (const m of r.chat)
    if (!m.phrase) assert.equal(phraseSound('zh', m), null);
});
test('每条快捷短语都有中文和英文录音', () => {
  for (const id of PHRASES)
    for (const locale of ['zh', 'en'] as const)
      assert.ok(
        existsSync(`public/sounds/phrases/${locale}-${id}.mp3`),
        `${locale}-${id}.mp3`,
      );
});
test('聊天限流：每秒一条，十五秒内最多五条', () => {
  const r = fresh();
  for (let i = 0; i < CHAT_BURST; i++)
    applyAction(r, 'red', { action: 'chat', emote: 'clap' }, now + i * 1000);
  assert.throws(
    () => applyAction(r, 'red', { action: 'chat', phrase: 'nice' }, now + 5500),
    (e) => e instanceof GameError && e.code === 'chat-too-fast',
  );
  applyAction(r, 'black', { action: 'chat', phrase: 'nice' }, now + 5500);
  applyAction(
    r,
    'red',
    { action: 'chat', phrase: 'nice' },
    now + CHAT_BURST_MS,
  );
  assert.equal(r.chat.length, CHAT_BURST + 2);
});
test('双方所有车使用車字，新的中文棋谱同时更新', () => {
  const b = initialBoard();
  for (const piece of b.filter((p) => p?.kind === 'r'))
    assert.equal(label(piece!), '車');
  assert(notation(b, 81, 72).startsWith('車'));
});
test('旧棋局的车字棋谱兼容显示，不改原有记录', () => {
  const text = '前车进一';
  assert.equal(displayNotation(text), '前車进一');
  assert.equal(text, '前车进一');
  assert.equal(displayNotation('炮二平五'), '炮二平五');
});
test('打字和键盘平移时棋盘保持原来的高度与位置', () => {
  let layout = nextGameViewport(
    undefined,
    { width: 390, height: 780, top: 0 },
    false,
  );
  layout = nextGameViewport(layout, { width: 390, height: 760, top: 0 }, true);
  layout = nextGameViewport(layout, { width: 390, height: 440, top: 40 }, true);
  assert.equal(layout.height, 780);
  assert.equal(layout.top, 0);
});
test('关闭聊天后等待键盘收起，随后恢复地址栏尺寸适配', () => {
  let layout = nextGameViewport(
    undefined,
    { width: 390, height: 780, top: 0 },
    false,
  );
  layout = nextGameViewport(layout, { width: 390, height: 440, top: 0 }, true);
  layout = nextGameViewport(layout, { width: 390, height: 540, top: 0 }, false);
  assert.equal(layout.height, 780);
  layout = nextGameViewport(layout, { width: 390, height: 780, top: 0 }, false);
  assert.equal(layout.locked, false);
  layout = nextGameViewport(layout, { width: 390, height: 720, top: 0 }, false);
  assert.equal(layout.height, 720);
});
test('横竖屏切换重新适配棋盘，不沿用旧屏幕的高度', () => {
  let layout = nextGameViewport(
    undefined,
    { width: 390, height: 780, top: 0 },
    false,
  );
  layout = nextGameViewport(layout, { width: 390, height: 440, top: 0 }, true);
  layout = nextGameViewport(layout, { width: 844, height: 350, top: 0 }, false);
  assert.equal(layout.height, 350);
  assert.equal(layout.locked, false);
});
// ── A move of one's own, shown before the server has answered (`foresee`) ──
/** Red's page on a room whose server is this test. */
function table(r = fresh(), leisure = false) {
  const seen: { room: PublicRoom; own: boolean }[] = [];
  const sent: Record<string, unknown>[] = [];
  let version = 1;
  const ws = {
    readyState: WebSocket.OPEN,
    send: (text: string) => sent.push(JSON.parse(text)),
    close() {},
  } as unknown as WebSocket;
  const sync = startRoomSync(
    'a'.repeat(24),
    {
      onRoom: (room, own = false) => seen.push({ room, own }),
      onLost() {},
    },
    { fetch: () => new Promise(() => {}), socket: () => ws },
  );
  const tell = (message: unknown) =>
    ws.onmessage!({ data: JSON.stringify(message) } as MessageEvent);
  const push = () =>
    tell({
      t: 'room',
      room: {
        ...pack({ ...publicRoom(r), id: 'a'.repeat(24), version }),
        ...(leisure ? { leisure: {} } : {}),
      },
    });
  ws.onopen!({} as Event);
  push();
  return {
    r,
    seen,
    sent,
    sync,
    /** Something happens on the server, and every page hears of it. */
    server(id: string, action: string, extra = {}) {
      applyAction(r, id, { action, ...extra }, now + 1000);
      version++;
      push();
    },
    answer(status: number, code?: string) {
      const { request } = sent.at(-1)!;
      tell({ t: 'ack', request, status, code, error: code });
    },
    shown: () => seen.at(-1)!.room,
    /** What the page makes of each state after the first: the sounds and the kind of step. */
    steps: () =>
      seen.slice(1).map(({ room }, i) => {
        const step = gameStep(roomFrame(seen[i].room), roomFrame(room));
        const { sounds } = updateFeedback(seen[i].room, room, step);
        return `${step.kind}:${sounds.join()}`;
      }),
  };
}
const play = { from: 54, to: 45 };
test('自己走的子马上显示，服务器确认时不再当成新的一步', () => {
  const t = table();
  void t.sync.send('move', play);
  assert.equal(t.sent.at(-1)!.version, 1);
  assert.equal(t.shown().history.length, 1);
  assert.equal(t.shown().turn, 'black');
  assert(!canPlayLive(t.shown(), false));
  assert(t.seen.at(-1)!.own);
  t.server('red', 'move', play);
  t.answer(200);
  assert.equal(t.shown().version, 2);
  t.server('black', 'move', { from: 27, to: 36 });
  assert.deepEqual(t.steps(), ['forward:move', 'same:', 'forward:move']);
  t.sync.stop();
});
test('着法在路上时对方说话，棋子不会跳回去；下一次操作用服务器的版本号', () => {
  const t = table();
  void t.sync.send('move', play);
  t.server('black', 'chat', { text: '好棋' });
  assert.equal(t.shown().history.length, 1);
  assert.equal(t.shown().chat.length, 1);
  t.server('red', 'move', play);
  t.answer(200);
  assert.deepEqual(t.steps(), ['forward:move', 'same:', 'same:']);
  void t.sync.send('chat', { text: '谢谢' }).catch(() => {});
  assert.equal(t.sent.at(-1)!.version, 3);
  t.sync.stop();
});
test('着法被拒绝，棋子退回原处', () => {
  const t = table();
  t.sync.send('move', play).catch(() => {});
  t.server('black', 'offer-draw');
  t.answer(409, 'room-changed');
  assert.equal(t.shown().history.length, 0);
  assert.equal(t.shown().offer?.kind, 'draw');
  assert.deepEqual(t.steps(), ['forward:move', 'back:undo', 'same:']);
  t.sync.stop();
});
test('走子的同时对方认输：先退回那一步，再照常报胜', () => {
  const t = table();
  t.sync.send('move', play).catch(() => {});
  t.server('black', 'resign');
  t.answer(409, 'room-changed');
  assert.equal(t.shown().result?.winner, 'red');
  const steps = t.steps();
  assert.deepEqual(steps.slice(0, 2), ['forward:move', 'back:undo']);
  assert.match(steps[2], /^same:.+/);
  t.sync.stop();
});
test('将死对方的一步、娱乐模式的着法、不合规则的着法都等服务器答复', () => {
  const mate = fresh();
  mate.board = Array(90).fill(null);
  for (const [at, side, kind] of [
    [4, 'black', 'k'],
    [9, 'red', 'r'],
    [26, 'red', 'r'],
    [84, 'red', 'k'],
  ] as const)
    mate.board[at] = { side, kind, id: String(at) };
  const won = structuredClone(mate);
  applyAction(won, 'red', { action: 'move', from: 26, to: 8 }, now);
  assert.equal(won.result?.winner, 'red');
  for (const [t, move] of [
    [table(mate), { from: 26, to: 8 }],
    [table(fresh(), true), play],
    [table(), { from: 54, to: 36 }],
  ] as const) {
    t.sync.send('move', move).catch(() => {});
    assert.equal(t.seen.length, 1);
    assert.equal(t.sent.length, 1);
    t.sync.stop();
  }
});
console.log(`\n${checks} mobile game checks passed`);
