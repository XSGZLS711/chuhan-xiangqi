import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { archiveGame, type ArchivedGame } from '../lib/archive';
import { applyAction, newRoom } from '../lib/game';
import {
  account,
  deleteAccount,
  deleteExpiredSessions,
  player,
  signIn,
  signOut,
} from '../worker/accounts';
import { deleteGame, listGames, saveGame } from '../worker/archive-api';
import type { EndgameProgress } from '../lib/endgame-progress';
import { syncEndgames } from '../worker/endgame-api';
import { hashToken } from '../worker/identity';

// A throwaway local D1 with every migration applied, as production has.
const dir = mkdtempSync(join(tmpdir(), 'chuhan-accounts-'));
const proxy = await getPlatformProxy<{ DB: D1Database }>({
  configPath: 'wrangler.jsonc',
  persist: { path: dir },
});
const db = proxy.env.DB;
for (const file of readdirSync('drizzle')
  .filter((f) => f.endsWith('.sql'))
  .sort())
  for (const statement of readFileSync(join('drizzle', file), 'utf8').split(
    '--> statement-breakpoint',
  ))
    if (statement.trim()) await db.prepare(statement).run();

let checks = 0;
async function test(name: string, run: () => Promise<void>) {
  await run();
  checks++;
  console.log('✓ ' + name);
}
const DAY = 86400000;
const now = Date.now();
const request = (token?: string) =>
  new Request('https://chess.example/api/game', {
    headers: token ? { cookie: `chuhan_session=${token}` } : {},
  });
const google = (subject: string, name = '棋友') => ({
  subject,
  email: subject + '@example.com',
  name,
});
/** A finished game (red resigns at once), dated `minutes` after now. */
function finished(id: string, minutes = 0): ArchivedGame {
  const room = newRoom(id, { id: 'red', name: '红' }, 0, now);
  applyAction(room, 'black', { action: 'join', name: '黑' }, now);
  applyAction(room, 'red', { action: 'resign' }, now);
  return archiveGame(room, {
    id,
    mode: { kind: 'friend' },
    viewerSide: 'red',
    date: new Date(now + minutes * 60000).toISOString(),
  });
}
const games = (
  token: string,
  { method = 'GET', query = '', body = '' } = {},
  headers: Record<string, string> = {},
) =>
  new Request('https://chess.example/api/games' + query, {
    method,
    headers: { cookie: `chuhan_session=${token}`, ...headers },
    ...(body ? { body } : {}),
  });
const endgames = (token: string, body: unknown, headers = {}) =>
  syncEndgames(
    new Request('https://chess.example/api/endgames', {
      method: 'POST',
      headers: { cookie: `chuhan_session=${token}`, ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    db,
  );
const progress = (levels: Record<string, unknown>, extra = {}) => ({
  levels,
  liked: {},
  cooling: {},
  last: null,
  ...extra,
});
const upload = (token: string, game: unknown) =>
  saveGame(games(token, { method: 'POST', body: JSON.stringify(game) }), db);
async function listAll(token: string) {
  const pages: string[][] = [];
  let before: string | null = null;
  do {
    const query: string = before ? '?before=' + encodeURIComponent(before) : '';
    const response = await listGames(games(token, { query }), db);
    assert.equal(response.status, 200);
    const page = (await response.json()) as {
      games: ArchivedGame[];
      next: string | null;
    };
    pages.push(page.games.map((game) => game.id));
    before = page.next;
  } while (before);
  return pages;
}
async function storedGames(userId: string) {
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM archived_games WHERE user_id = ?')
    .bind(userId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}
const tokenA = 'a'.repeat(64),
  tokenB = 'b'.repeat(64),
  other = 'c'.repeat(64);
const anonA = await hashToken(tokenA);
let sessionA = '',
  userA = '';

await test('没有会话时按匿名身份处理，新访客拿到新 Cookie', async () => {
  const fresh = await player(request(), db);
  assert(fresh.cookie.startsWith('chuhan_session=') && !fresh.signedIn);
  const known = await player(request(tokenA), db);
  assert.deepEqual(known, {
    id: anonA,
    cookie: '',
    device: anonA,
    signedIn: false,
  });
  assert.equal(await account(db, anonA), null);
});
await test('首次登录建号并开会话，匿名时的座位交给房间搬', async () => {
  const moved: [string, string, number][] = [];
  sessionA = await signIn(
    db,
    google('g-1', '小楚'),
    await player(request(tokenA), db),
    now,
    async (from, to, since) => void moved.push([from, to, since]),
  );
  assert.match(sessionA, /^[a-f0-9]{64}$/);
  assert.notEqual(sessionA, tokenA, '登录后换一个新令牌');
  const me = await player(request(sessionA), db);
  assert(me.signedIn && /^[a-f0-9]{32}$/.test(me.id));
  userA = me.id;
  assert.deepEqual(await account(db, me.device), {
    name: '小楚',
    email: 'g-1@example.com',
  });
  assert.deepEqual(moved, [[anonA, userA, now - 30 * DAY]], '近 30 天的座位');
  const stale = await player(request(tokenA), db);
  assert(!stale.signedIn && stale.id === anonA, '旧令牌不会变成账号');
});
await test('另一台设备用同一个 Google 账号登录，是同一个账号', async () => {
  const token = await signIn(
    db,
    google('g-1', '小楚 (Chu)'),
    await player(request(tokenB), db),
    now,
  );
  const second = await player(request(token), db);
  const first = await player(request(sessionA), db);
  assert.equal(second.id, userA);
  assert(
    await player(request(sessionA), db).then((p) => p.signedIn),
    '第一台设备仍然登录',
  );
  assert.equal(
    (await account(db, first.device))?.name,
    '小楚 (Chu)',
    '再次登录时名字跟着 Google 更新，两台设备一致',
  );
});
await test('已登录时换另一个 Google 账号：旧会话作废，座位不跟过去', async () => {
  const before = await player(request(sessionA), db);
  let moved = false;
  const token = await signIn(db, google('g-2'), before, now, async () => {
    moved = true;
  });
  const switched = await player(request(token), db);
  assert(switched.signedIn && switched.id !== userA);
  assert.equal((await player(request(sessionA), db)).signedIn, false);
  assert(!moved, '一个账号的座位不搬给另一个账号');
});
await test('过期会话按匿名处理，登录时顺手清掉', async () => {
  const token = await signIn(
    db,
    google('g-3'),
    await player(request(other), db),
    now - 200 * DAY,
  );
  const expired = await player(request(token), db);
  assert(!expired.signedIn && expired.id === (await hashToken(token)));
  await signIn(
    db,
    google('g-3'),
    await player(request('d'.repeat(64)), db),
    now,
  );
  const left = await db
    .prepare('SELECT COUNT(*) AS n FROM sessions WHERE id = ?')
    .bind(await hashToken(token))
    .first<{ n: number }>();
  assert.equal(left?.n, 0);
});
await test('每天的清理删掉所有过期会话，没过期的不动', async () => {
  const stale = await signIn(
    db,
    google('g-8'),
    await player(request('8'.repeat(64)), db),
    now - 181 * DAY,
  );
  const live = await signIn(
    db,
    google('g-9'),
    await player(request('9'.repeat(64)), db),
    now,
  );
  const sessions = async () =>
    (
      await db
        .prepare('SELECT COUNT(*) AS n FROM sessions')
        .first<{ n: number }>()
    )?.n ?? 0;
  const before = await sessions();
  assert((await deleteExpiredSessions(db, now)) >= 1);
  assert.equal(await deleteExpiredSessions(db, now), 0, '再跑一次没有可删的');
  assert((await sessions()) < before);
  const left = await db
    .prepare('SELECT COUNT(*) AS n FROM sessions WHERE id = ?')
    .bind(await hashToken(stale))
    .first<{ n: number }>();
  assert.equal(left?.n, 0);
  assert((await player(request(live), db)).signedIn, '有效会话照常登录');
});
await test('退出登录删除会话', async () => {
  const token = await signIn(
    db,
    google('g-4'),
    await player(request('e'.repeat(64)), db),
    now,
  );
  const me = await player(request(token), db);
  await signOut(db, me.device);
  assert.equal((await player(request(token), db)).signedIn, false);
});
await test('删除账号后登录方式、对局和所有会话一并删除，同一 Google 账号再登录是新账号', async () => {
  const first = await signIn(
    db,
    google('g-5'),
    await player(request('f'.repeat(64)), db),
    now,
  );
  const second = await signIn(
    db,
    google('g-5'),
    await player(request('0'.repeat(64)), db),
    now,
  );
  const me = await player(request(first), db);
  assert.equal((await upload(first, finished('friend:gone:1'))).status, 204);
  const level = { s: 3, f: 3, t: 1, p: { abcdefgh: 1 } };
  assert.equal(
    (await endgames(first, progress({ 'b-000001': level }))).status,
    200,
  );
  await deleteAccount(db, me.id);
  assert.equal((await player(request(first), db)).signedIn, false);
  assert.equal(
    (await player(request(second), db)).signedIn,
    false,
    '其他设备也一并退出',
  );
  for (const table of [
    'users',
    'identities',
    'sessions',
    'archived_games',
    'endgame_progress',
  ]) {
    const row = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM ${table} WHERE ${table === 'users' ? 'id' : 'user_id'} = ?`,
      )
      .bind(me.id)
      .first<{ n: number }>();
    assert.equal(row?.n, 0, table);
  }
  const again = await signIn(
    db,
    google('g-5'),
    await player(request('f'.repeat(64)), db),
    now,
  );
  assert.notEqual((await player(request(again), db)).id, me.id);
});
const gamesA = await signIn(
  db,
  google('g-6'),
  await player(request('1'.repeat(64)), db),
  now,
);
const gamesB = await signIn(
  db,
  google('g-6'),
  await player(request('2'.repeat(64)), db),
  now,
);
const gamesOther = await signIn(
  db,
  google('g-7'),
  await player(request('3'.repeat(64)), db),
  now,
);
await test('对局同步只给登录的玩家，且只接受本站页面的请求', async () => {
  const anonymous = '4'.repeat(64);
  assert.equal((await listGames(games(anonymous), db)).status, 401);
  assert.equal((await upload(anonymous, finished('ai:x:1'))).status, 401);
  assert.equal(
    (
      await deleteGame(
        games(anonymous, { method: 'DELETE', query: '?id=a' }),
        db,
      )
    ).status,
    401,
  );
  const foreign = { origin: 'https://evil.example' };
  assert.equal((await listGames(games(gamesA, {}, foreign), db)).status, 403);
  assert.equal(
    (
      await saveGame(
        games(
          gamesA,
          { method: 'POST', body: JSON.stringify(finished('ai:x:1')) },
          { 'sec-fetch-site': 'cross-site' },
        ),
        db,
      )
    ).status,
    403,
  );
  const me = await player(request(gamesA), db);
  assert.equal(await storedGames(me.id), 0, '被拒的请求什么都没存');
});
await test('上传按对局编号只存一次，另一台设备看到同样的列表', async () => {
  const first = finished('friend:room:1', 1);
  assert.equal((await upload(gamesA, first)).status, 204);
  const again = { ...first, players: { red: '改过', black: '改过' } };
  assert.equal((await upload(gamesA, again)).status, 204, '重复上传也算成功');
  const me = await player(request(gamesA), db);
  assert.equal(await storedGames(me.id), 1);
  const read = await listGames(
    games(gamesB, { query: '?id=' + encodeURIComponent(first.id) }),
    db,
  );
  assert.deepEqual(
    ((await read.json()) as { game: ArchivedGame }).game,
    first,
    '第二台设备读到第一次上传的原样',
  );
  assert.deepEqual(await listAll(gamesB), [['friend:room:1']]);
  assert.deepEqual(await listAll(gamesOther), [[]], '别的账号看不到');
});
await test('再蒸一下后重新结束：账号留最后的结局，另一台设备按游标收得到', async () => {
  const at = now + 9e9;
  const send = async (game: ArchivedGame, received: number) =>
    assert.equal(
      (
        await saveGame(
          games(gamesOther, { method: 'POST', body: JSON.stringify(game) }),
          db,
          received,
        )
      ).status,
      204,
    );
  const since = async (cursor: number) =>
    (
      (await (
        await listGames(games(gamesOther, { query: '?since=' + cursor }), db)
      ).json()) as { games: ArchivedGame[] }
    ).games;
  const lost = finished('ai:again:1', 10);
  const won: ArchivedGame = {
    ...lost,
    moves: ['h3e3'],
    result: { winner: 'red', reason: '将死' },
    date: new Date(now + 20 * 60000).toISOString(),
  };
  await send(lost, at);
  await send(won, at + 1);
  assert.deepEqual(await since(at + 1), [won], '后一次的结局盖过前一次');
  // Late or repeated deliveries change nothing, and are not handed out again.
  await send(lost, at + 2);
  await send(won, at + 3);
  await send({ ...won, date: new Date(now + 9e6).toISOString() }, at + 4);
  assert.deepEqual(await since(0), [won]);
  assert.deepEqual(await since(at + 2), []);
  // The first ending's date with the last one's moves, as browsers used to keep it.
  const alike = { ...lost, id: 'ai:again:2' };
  await send(alike, at + 5);
  await send({ ...won, id: alike.id, date: alike.date }, at + 6);
  assert.deepEqual(
    (await since(at + 6)).map((game) => game.result),
    [won.result],
  );
  // The same moves ended another way: a draw agreed where it had been given up.
  const drawn: ArchivedGame = {
    ...won,
    result: { winner: 'draw', reason: '双方同意和棋' },
    date: new Date(now + 30 * 60000).toISOString(),
  };
  await send(drawn, at + 7);
  assert.deepEqual(await since(at + 7), [drawn]);
  for (const { id } of [lost, alike])
    await deleteGame(
      games(gamesOther, {
        method: 'DELETE',
        query: '?id=' + encodeURIComponent(id),
      }),
      db,
    );
});
await test('列表新的在前，每页 50 局；超过 200 局时删掉最旧的', async () => {
  const me = await player(request(gamesA), db);
  // Dated before the first game, so they line up behind it.
  for (let i = 0; i < 204; i++)
    assert.equal(
      (await upload(gamesA, finished(`ai:many:${i}`, i - 300))).status,
      204,
    );
  assert.equal(await storedGames(me.id), 200);
  const pages = await listAll(gamesB);
  assert.deepEqual(
    pages.map((page) => page.length),
    [50, 50, 50, 50],
  );
  const ids = pages.flat();
  assert.equal(ids[0], 'friend:room:1');
  assert.equal(ids[1], 'ai:many:203');
  assert.equal(ids.at(-1), 'ai:many:5', '最旧的 5 局被删掉');
  assert.equal(new Set(ids).size, 200);
  // Older than all 200: stored and dropped at once, so the list stays the same.
  assert.equal((await upload(gamesA, finished('ai:old:1', -999))).status, 204);
  assert.deepEqual(await listAll(gamesB), pages);
  assert.equal(
    (await listGames(games(gamesA, { query: '?before=nonsense' }), db)).status,
    400,
  );
});
await test('拒绝无效、过大的对局', async () => {
  const me = await player(request(gamesOther), db);
  const post = (body: string) =>
    saveGame(games(gamesOther, { method: 'POST', body }), db);
  assert.equal((await post('{bad json')).status, 400);
  assert.equal(
    (await upload(gamesOther, { ...finished('ai:bad:1'), moves: ['a0a1'] }))
      .status,
    400,
  );
  assert.equal(
    (await upload(gamesOther, { ...finished('ai:bad:2'), version: 2 })).status,
    400,
  );
  const huge = finished('ai:bad:3');
  huge.players.red = '长'.repeat(40000);
  assert.equal((await upload(gamesOther, huge)).status, 413);
  assert.equal(await storedGames(me.id), 0);
});
await test('删除单局只删自己的', async () => {
  const id = encodeURIComponent('friend:room:1');
  const remove = (token: string, query = '?id=' + id) =>
    deleteGame(games(token, { method: 'DELETE', query }), db);
  const exists = async (token: string) =>
    (await listGames(games(token, { query: '?id=' + id }), db)).status;
  assert.equal((await remove(gamesOther)).status, 204);
  assert.equal(await exists(gamesA), 200, '别的账号删不掉');
  assert.equal(await exists(gamesOther), 404);
  assert.equal((await remove(gamesB, '')).status, 400);
  assert.equal((await remove(gamesB)).status, 204);
  assert.equal(await exists(gamesA), 404, '两台设备都看不到了');
});
await test('按游标只取账号新收到的对局，换设备也认得是同一账号', async () => {
  const read = async (token: string, query: string) => {
    const response = await listGames(games(token, { query }), db);
    return {
      status: response.status,
      body: (response.status === 200 ? await response.json() : null) as {
        games: ArchivedGame[];
        cursor: number | null;
        owner: string;
      } | null,
    };
  };
  const whole = await read(gamesB, '');
  const cursor = whole.body!.cursor!;
  assert(
    Number.isSafeInteger(cursor) && /^[a-f0-9]{16}$/.test(whole.body!.owner),
  );
  assert.equal(
    (await read(gamesA, '')).body!.owner,
    whole.body!.owner,
    '同一账号两台设备同一个标记',
  );
  assert.notEqual((await read(gamesOther, '')).body!.owner, whole.body!.owner);
  const fresh = finished('ai:since:1', 5000);
  assert.equal(
    (
      await saveGame(
        games(gamesA, { method: 'POST', body: JSON.stringify(fresh) }),
        db,
        cursor + 10,
      )
    ).status,
    204,
  );
  const since = await read(gamesB, '?since=' + (cursor + 1));
  assert.deepEqual(
    since.body!.games.map((game) => game.id),
    ['ai:since:1'],
    '只有新收到的那一盘',
  );
  assert.equal(since.body!.cursor, cursor + 10);
  const none = await read(gamesB, '?since=' + (cursor + 11));
  assert.deepEqual(none.body!.games, []);
  assert.equal(none.body!.cursor, cursor + 11, '没有新对局时游标原样返回');
  assert.equal((await read(gamesB, '?since=nonsense')).status, 400);
  assert.equal((await read(gamesB, '?since=')).status, 400);
  assert.deepEqual(
    (await read(gamesOther, '?since=0')).body!.games.map((game) => game.id),
    [],
    '别的账号拿不到',
  );
});
await test('残局进度只给登录的玩家，两台设备的进度合并，重复发送不重复计数', async () => {
  const level = (s: number, f: number, t: number, p: object) => ({
    s,
    f,
    t,
    p,
  });
  assert.equal(
    (await endgames('5'.repeat(64), progress({}))).status,
    401,
    '没登录',
  );
  assert.equal(
    (
      await endgames(gamesA, progress({}), {
        origin: 'https://evil.example',
      })
    ).status,
    403,
  );
  assert.equal((await endgames(gamesA, 'not json')).status, 400);
  assert.equal((await endgames(gamesA, 'x'.repeat(600 * 1024))).status, 413);
  const phone = progress(
    { 'b-000001': level(2, 2, 100, { phone001: 2 }) },
    { liked: { 'b-000001': { on: true, t: 10 } }, practised: ['b-8752d9'] },
  );
  const desk = progress(
    {
      'b-000001': level(3, 1, 50, { desk0001: 1 }),
      'b-000002': level(1, 1, 60, { desk0001: 1 }),
    },
    {
      liked: { 'b-000001': { on: false, t: 20 } },
      practised: ['b-bafa34', 'bad'],
    },
  );
  assert.equal((await endgames(gamesA, phone)).status, 200);
  // The same account on another device: what it gets back holds both.
  const merged = (await (
    await endgames(gamesB, desk)
  ).json()) as EndgameProgress;
  assert.deepEqual(merged.levels['b-000001'], {
    s: 3,
    f: 1,
    t: 50,
    p: { phone001: 2, desk0001: 1 },
  });
  assert.deepEqual(merged.liked['b-000001'], { on: false, t: 20 });
  assert.deepEqual(merged.practised, ['b-8752d9', 'b-bafa34']);
  assert.equal(merged.levels['b-8752d9'], undefined);
  // Sending progress from an older page cannot erase the new practice marks.
  assert.deepEqual(await (await endgames(gamesA, progress({}))).json(), merged);
  const again = (await (
    await endgames(gamesA, phone)
  ).json()) as EndgameProgress;
  assert.deepEqual(again, merged, '再发一次不变');
  // Another account sees none of it.
  const other = (await (
    await endgames(gamesOther, progress({}))
  ).json()) as EndgameProgress;
  assert.deepEqual(other.levels, {});
  assert.deepEqual(other.practised, []);
});
await test('账号表不可用时照常按匿名下棋', async () => {
  const broken = {
    prepare() {
      throw new Error('no such table: sessions');
    },
  } as unknown as D1Database;
  const original = console.error;
  console.error = () => {};
  try {
    const anonymous = await player(request(tokenA), broken);
    assert(!anonymous.signedIn && anonymous.id === anonA);
  } finally {
    console.error = original;
  }
});

await proxy.dispose();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${checks} account checks passed`);
