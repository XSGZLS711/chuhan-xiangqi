import { errorBody, type ErrorCode } from '../lib/errors';
import {
  ARCHIVE_LIMIT,
  ARCHIVE_MAX_LENGTH,
  parseArchive,
  serializeArchive,
} from '../lib/archive';
import { player } from './accounts';
import { hashToken, sameOrigin } from './identity';

// 最近对局 kept on the account, so another device signed in to it sees the same list.
const PAGE = 50;
const noStore = { 'Cache-Control': 'no-store, private' };
const fail = (code: ErrorCode, status: number) =>
  Response.json(errorBody(code), { status, headers: noStore });
const done = () => new Response(null, { status: 204, headers: noStore });

/** The account behind a same-origin request, or the response refusing it. */
async function owner(req: Request, db: D1Database) {
  const refused = sameOrigin(req);
  if (refused) return refused;
  const me = await player(req, db);
  return me.signedIn ? me.id : fail('sign-in-required', 401);
}

// A page ends at `${played_at}:${id}` of its last game; the next page starts after it.
function position(cursor: string): [number, string] | null {
  const split = cursor.indexOf(':');
  const at = Number(cursor.slice(0, split));
  return split > 0 && Number.isSafeInteger(at)
    ? [at, cursor.slice(split + 1)]
    : null;
}

// Which account a list belongs to, for the page's copy of it: the same account always gives the
// same value, and the value says nothing of the account's id.
const ownerTag = async (user: string) =>
  (await hashToken('archive:' + user)).slice(0, 16);
type Row = { id: string; played_at: number; data: string; created_at: number };
// The newest `created_at` among the rows: the page asks for games since then next time.
const cursorOf = (rows: Row[]) =>
  rows.length ? Math.max(...rows.map((row) => row.created_at)) : null;

/** Newest first, a page at a time; `?id=` reads one game instead, and `?since=` only the games
 * the account received at or after that `cursor` (at most 200, as the account keeps). */
export async function listGames(req: Request, db: D1Database) {
  const user = await owner(req, db);
  if (user instanceof Response) return user;
  const params = new URL(req.url).searchParams;
  const id = params.get('id');
  if (id !== null) {
    const row = await db
      .prepare('SELECT data FROM archived_games WHERE user_id = ? AND id = ?')
      .bind(user, id)
      .first<{ data: string }>();
    return row
      ? Response.json({ game: JSON.parse(row.data) }, { headers: noStore })
      : fail('game-not-found', 404);
  }
  const since = params.get('since');
  if (since !== null) {
    const from = Number(since);
    if (!since || !Number.isSafeInteger(from)) return fail('bad-page', 400);
    // Games received in the same millisecond as the last one seen come again; the page keeps
    // each game once by its id.
    const { results } = await db
      .prepare(
        `SELECT id, played_at, data, created_at FROM archived_games
         WHERE user_id = ? AND created_at >= ? ORDER BY created_at LIMIT ?`,
      )
      .bind(user, from, ARCHIVE_LIMIT)
      .all<Row>();
    return Response.json(
      {
        games: results.map((row) => JSON.parse(row.data) as unknown),
        next: null,
        cursor: cursorOf(results) ?? from,
        owner: await ownerTag(user),
      },
      { headers: noStore },
    );
  }
  const before = params.get('before');
  const after = before === null ? null : position(before);
  if (before !== null && !after) return fail('bad-page', 400);
  // No game is dated near the largest safe integer, so the first page has no bound.
  const [at, last] = after ?? [Number.MAX_SAFE_INTEGER, ''];
  const { results } = await db
    .prepare(
      `SELECT id, played_at, data, created_at FROM archived_games
       WHERE user_id = ? AND (played_at, id) < (?, ?)
       ORDER BY played_at DESC, id DESC LIMIT ?`,
    )
    .bind(user, at, last, PAGE + 1)
    .all<Row>();
  const page = results.slice(0, PAGE);
  const end = page.at(-1);
  return Response.json(
    {
      games: page.map((row) => JSON.parse(row.data) as unknown),
      next: results.length > PAGE && end ? `${end.played_at}:${end.id}` : null,
      cursor: cursorOf(page),
      owner: await ownerTag(user),
    },
    { headers: noStore },
  );
}

/** Stores a finished game once; sending it again changes nothing, unless it was played on
 * (再蒸一下) and ended another way since (`endedAgain`). The later ending then takes its place,
 * whichever arrives first, and counts as just received, so other devices get it. Past 200, the
 * oldest go, as in the browser. */
export async function saveGame(req: Request, db: D1Database, now = Date.now()) {
  const user = await owner(req, db);
  if (user instanceof Response) return user;
  const raw = await req.text();
  if (raw.length > ARCHIVE_MAX_LENGTH) return fail('request-too-large', 413);
  let game = null;
  try {
    game = parseArchive(JSON.parse(raw));
  } catch {}
  if (!game) return fail('bad-game', 400);
  await db.batch([
    db
      .prepare(
        `INSERT INTO archived_games (user_id, id, played_at, data, created_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (user_id, id) DO UPDATE SET
           played_at = excluded.played_at,
           data = excluded.data,
           created_at = excluded.created_at
         WHERE excluded.played_at >= archived_games.played_at AND (
           excluded.data ->> '$.moves' <> archived_games.data ->> '$.moves' OR
           excluded.data ->> '$.result.winner' <> archived_games.data ->> '$.result.winner' OR
           excluded.data ->> '$.result.reason' <> archived_games.data ->> '$.result.reason')`,
      )
      .bind(user, game.id, Date.parse(game.date), serializeArchive(game), now),
    db
      .prepare(
        `DELETE FROM archived_games WHERE user_id = ?1 AND id IN (
           SELECT id FROM archived_games WHERE user_id = ?1
           ORDER BY played_at DESC, id DESC LIMIT -1 OFFSET ?2)`,
      )
      .bind(user, ARCHIVE_LIMIT),
  ]);
  return done();
}

export async function deleteGame(req: Request, db: D1Database) {
  const user = await owner(req, db);
  if (user instanceof Response) return user;
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return fail('missing-game-id', 400);
  await db
    .prepare('DELETE FROM archived_games WHERE user_id = ? AND id = ?')
    .bind(user, id)
    .run();
  return done();
}
