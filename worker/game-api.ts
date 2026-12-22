import { hashToken, randomHex, validateRequestOrigin } from './identity';
import { player } from './accounts';
import { database } from './db';
import { LIVE_ROOM, PLAYER_HEADER, liveRoom } from './room-object';
import { isLocal, usage } from './usage';
import { errorBody } from '../lib/errors';
import { handicapProblem, type Handicap } from '../lib/handicap';
import {
  GameError,
  cleanName,
  TIME_OPTIONS,
  UNDO_RULES,
  type TimeControl,
  type UndoRule,
} from '../lib/game';
const headers = {
  'Cache-Control': 'no-store, private',
  'X-Content-Type-Options': 'nosniff',
};
function reply(data: unknown, cookie = '', status = 200) {
  return Response.json(data, {
    status,
    headers: { ...headers, ...(cookie ? { 'Set-Cookie': cookie } : {}) },
  });
}
/** Rooms made before the move to Durable Objects (20-character ids, kept in D1) are gone;
 * their old links say the room is not found rather than that the link is wrong. */
function missingRoom(id: string): never {
  throw new GameError(
    /^[a-f0-9]{20}$/.test(id) ? 'room-not-found' : 'bad-room-link',
    404,
  );
}
async function handleGet(req: Request) {
  let cookie = '';
  try {
    const identityValue = await player(req, database());
    cookie = identityValue.cookie;
    const params = new URL(req.url).searchParams;
    const id = params.get('room');
    if (params.has('usage') && isLocal(req)) return reply(usage, cookie);
    if (!id) return reply({ ready: true }, cookie);
    if (LIVE_ROOM.test(id)) {
      const since = params.get('since');
      const out = await liveRoom(id).view(
        identityValue.id,
        since === null ? null : Number(since),
        params.has('wire'),
      );
      return reply(out.body, cookie, out.status);
    }
    missingRoom(id);
  } catch (error) {
    return failure(error, cookie);
  }
}
/** The time control a new room asks for, checked against `TIME_OPTIONS`. Move limit, byoyomi
 * and increment need game time, and byoyomi and increment exclude each other. The local server
 * also takes game time under a minute and the other three under 10 s, so a test can see each
 * run out. */
function timeControl(a: Record<string, unknown>, local: boolean): TimeControl {
  const [minutes, moveLimit, byoyomi, increment] = [
    a.clockMinutes,
    a.clockMoveLimit,
    a.clockByoyomi,
    a.clockIncrement,
  ].map((value) => Number(value ?? 0));
  const allowed = (list: readonly number[], value: number, test: number) =>
    list.includes(value) || (local && value > 0 && value <= test);
  if (
    !allowed(TIME_OPTIONS.minutes, minutes, 1) ||
    !allowed(TIME_OPTIONS.moveLimit, moveLimit, 10) ||
    !allowed(TIME_OPTIONS.byoyomi, byoyomi, 10) ||
    !allowed(TIME_OPTIONS.increment, increment, 10) ||
    (!minutes && (moveLimit || byoyomi || increment)) ||
    (byoyomi && increment)
  )
    throw new GameError('bad-clock');
  return { minutes, moveLimit, byoyomi, increment };
}
/** The id of a new room. A page that got no answer asks again with the same `request`, which
 * names the same room for the same player. Older pages send none. */
async function newRoomId(player: string, request: unknown) {
  if (request === undefined) return randomHex(12);
  if (typeof request !== 'string' || !/^[a-f0-9]{16}$/.test(request))
    throw new GameError('bad-request');
  return (await hashToken(player + ':' + request)).slice(0, 24);
}
async function handlePost(req: Request) {
  let cookie = '';
  try {
    const raw = await req.text();
    if (raw.length > 4096) throw new GameError('request-too-large', 413);
    let a: Record<string, unknown>;
    try {
      a = JSON.parse(raw);
    } catch {
      throw new GameError('bad-request');
    }
    if (!a || typeof a !== 'object' || Array.isArray(a))
      throw new GameError('bad-request');
    const me = await player(req, database());
    cookie = me.cookie;
    if (a.action === 'create-leisure') {
      if (a.mode !== 'hidden' && a.mode !== 'flip')
        throw new GameError('bad-request');
      const id = await newRoomId(me.id, a.request);
      const seat = { id: me.id, name: cleanName(a.name) };
      const out = await liveRoom(id).create(id, seat, 0, 'red', 'ask', a.mode);
      return reply(out.body, cookie, out.status);
    }
    if (a.action === 'create') {
      const clock = timeControl(a, isLocal(req));
      // The one who makes the room picks a side; pages from before the choice send none.
      const side = a.side ?? 'red';
      if (side !== 'red' && side !== 'black')
        throw new GameError('bad-request');
      // How its moves are taken back. Pages from before the choice send none: their rooms
      // take back as those pages know how, at once (Lucian's choice), since they would show
      // a request to take back as a rematch invitation.
      const undo = a.undoRule ?? 'free';
      if (!UNDO_RULES.includes(undo as UndoRule))
        throw new GameError('bad-request');
      // 让子. The room is made with it, so a start that cannot be played makes none.
      const off = a.off ?? [];
      const problem = handicapProblem(off);
      if (problem) throw new GameError(problem);
      const seat = { id: me.id, name: cleanName(a.name) };
      const id = await newRoomId(me.id, a.request);
      const out = await liveRoom(id).create(
        id,
        seat,
        clock,
        side,
        undo as UndoRule,
        undefined,
        off as Handicap,
      );
      return reply(out.body, cookie, out.status);
    }
    const id = typeof a.room === 'string' ? a.room : '';
    if (LIVE_ROOM.test(id)) {
      const out = await liveRoom(id).act(me.id, a, a.wire === true);
      return reply(out.body, cookie, out.status);
    }
    missingRoom(id);
  } catch (error) {
    return failure(error, cookie);
  }
}
function failure(error: unknown, cookie: string) {
  if (error instanceof GameError)
    return reply(errorBody(error.code), cookie, error.status);
  console.error(
    'Game request failed',
    error instanceof Error ? error.message : 'Unknown error',
  );
  return reply(errorBody('unavailable'), cookie, 503);
}

async function withOrigin(
  req: Request,
  handler: (req: Request) => Promise<Response>,
) {
  usage.worker++;
  try {
    validateRequestOrigin(req);
    return await handler(req);
  } catch (error) {
    return failure(error, '');
  }
}
export async function GET(req: Request) {
  return withOrigin(req, handleGet);
}
export async function POST(req: Request) {
  return withOrigin(req, handlePost);
}
/** A page's socket to a Durable Object room. Browsers always send `Origin` on a socket, and
 * no CORS stands between another site and this one, so the origin must be present and ours. */
export async function SOCKET(req: Request) {
  return withOrigin(req, async () => {
    if (!req.headers.get('origin')) throw new GameError('cross-site', 403);
    const url = new URL(req.url),
      id = url.searchParams.get('room') ?? '';
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket')
      throw new GameError('bad-request', 426);
    if (!LIVE_ROOM.test(id)) throw new GameError('bad-room-link', 404);
    const me = await player(req, database());
    const headers = new Headers(req.headers);
    headers.set(PLAYER_HEADER, me.id);
    return liveRoom(id).fetch(new Request(url, { headers }));
  });
}
