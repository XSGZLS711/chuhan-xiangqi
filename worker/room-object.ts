import { DurableObject, env } from 'cloudflare:workers';
import { errorBody, type ErrorCode } from '../lib/errors';
import {
  applyAction,
  clockDeadline,
  expireClock,
  GameError,
  newFriendRoom,
  playerSide,
  turnBudget,
  type Player,
  type PublicRoom,
  type Room,
  type SeatView,
  type TimeControl,
  type UndoRule,
} from '../lib/game';
import type { Handicap } from '../lib/handicap';
import { pack, unpack, type Wire } from '../lib/room-wire';
import { opposite, type Side } from '../lib/xiangqi';
import type { LeisureMode } from '../lib/leisure';
import {
  applyLeisure,
  dealLeisure,
  publicLeisure,
  type LeisureMatch,
} from './leisure-room';
import { HOLD_MS, ONLINE_MS } from './room-poll';
import { usage } from './usage';

/** Rooms made since the move to Durable Objects have a longer id; the 20-character ones were
 * rows in D1, dropped in December 2026, and now answer that the room is not found. */
export const LIVE_ROOM = /^[a-f0-9]{24}$/;
/** Set by the Worker on what it forwards; a page cannot reach a room object directly. */
export const PLAYER_HEADER = 'X-Chuhan-Player';

// A socket that sent nothing for this long no longer counts as present; pages ping every 15 s.
const SOCKET_ONLINE_MS = 40000;
const MAX_SOCKETS = 64;
// A guest gone this long before the first game leaves the seat. A locked phone, a reload or a
// site just updated closes the socket for a moment too.
const AWAY_MS = 15000;
// Request ids remembered, so an action sent again after a reconnect is answered, not repeated.
const DONE_KEPT = 32;
// More messages than this in 10 s closes the socket.
const MESSAGE_BUDGET = 40;

/** A room as a page receives it over the socket. */
export type WireRoom = Wire<PublicRoom>;
/** What the Worker answers a request with. */
export type Outcome = {
  status: number;
  body: PublicRoom | WireRoom | ReturnType<typeof errorBody>;
};
type Seat = { player: string; seen: number };
type Result = { status: number; code?: ErrorCode };

/** Words and names leave the game as it is, so they go through whatever version the page has,
 * and cost nobody a move sent at the same moment. */
const aside = (action: unknown) => action === 'chat' || action === 'name';

const failed = (code: ErrorCode, status: number): Outcome => ({
  status,
  body: errorBody(code),
});
const seatOf = (ws: WebSocket) => ws.deserializeAttachment() as Seat | null;
function send(ws: WebSocket, message: unknown) {
  try {
    ws.send(typeof message === 'string' ? message : JSON.stringify(message));
  } catch {
    // Already closing; its close event tidies up.
  }
}

/** The latest moment a timeout can be noticed on time: the deadline of this turn, or sooner,
 * the earliest the next one can be, which is the other side's whole turn from now (moves,
 * undos and rematches never bring it closer; an increment only adds to the clock of the side
 * that just moved). So one alarm outlives many moves. */
function nextCheck(room: Room, now: number): number | null {
  const deadline = clockDeadline(room);
  if (deadline === Infinity) return null;
  return Math.min(
    deadline,
    now + Math.max(1000, turnBudget(room, room.clocks[opposite(room.turn)])),
  );
}

/** One friend room: its state in SQLite, its players on hibernating sockets, its clock on an
 * alarm. Rules stay in `lib/game.ts`. */
export class GameRoom extends DurableObject {
  private room: Room | null = null;
  private leisure: LeisureMatch | null = null;
  private version = 0;
  /** The version the game last changed in. Between it and `version` there was only talk, so an
   * action on any of those is on the game as it stands. Not stored: after waking it is the
   * current version, which at worst refuses a move as it always did. */
  private changedAt = 0;
  private done: string[] = [];
  /** The room as stored, until the next change; sockets get it with their own `you`. */
  private packed: Wire<Room> | null = null;
  /** `undefined` until read after waking. */
  private alarmAt: number | null | undefined;
  private waiters = new Set<() => void>();
  /** When each player polling over HTTP (the fallback, older tabs) last asked. */
  private polled = new Map<string, number>();
  private shown = '';
  private budgets = new WeakMap<WebSocket, { from: number; count: number }>();

  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    // Opening a room that was never made writes nothing, so a wrong link leaves no trace.
    const sql = ctx.storage.sql;
    if (
      !sql
        .exec(
          "SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'room'",
        )
        .toArray().length
    )
      return;
    const row = sql
      .exec<{
        state: string;
        version: number;
        done: string;
      }>('SELECT state, version, done FROM room WHERE id = 1')
      .toArray()[0];
    if (!row) return;
    const saved = JSON.parse(row.state) as
      | Wire<Room>
      | { room: Wire<Room>; match: LeisureMatch };
    if ('match' in saved) {
      this.leisure = saved.match;
      this.packed = saved.room;
    } else this.packed = saved;
    this.room = unpack(this.packed);
    this.version = this.changedAt = row.version;
    this.done = JSON.parse(row.done) as string[];
  }

  private stored() {
    return JSON.stringify(
      this.leisure ? { room: this.packed, match: this.leisure } : this.packed,
    );
  }

  async create(
    id: string,
    seat: Player,
    clock: number | TimeControl,
    side: Side = 'red',
    undo: UndoRule = 'free',
    leisure?: LeisureMode,
    off?: Handicap,
  ): Promise<Outcome> {
    usage.durable++;
    const now = Date.now();
    // Its maker asking again: the first answer never reached the page.
    if (this.room)
      return Object.values(this.room.players).some((p) => p?.id === seat.id)
        ? { status: 200, body: this.full(seat.id, now) }
        : failed('room-changed-retry', 409);
    this.room = newFriendRoom(id, seat, clock, now, side, undo, off);
    if (leisure) this.leisure = dealLeisure(leisure);
    this.packed = pack(this.room);
    const { sql } = this.ctx.storage;
    try {
      this.ctx.storage.transactionSync(() => {
        for (const cursor of [
          sql.exec(
            'CREATE TABLE room (id INTEGER PRIMARY KEY, state TEXT NOT NULL, version INTEGER NOT NULL, done TEXT NOT NULL)',
          ),
          sql.exec(
            "INSERT INTO room (id, state, version, done) VALUES (1, ?, 0, '[]')",
            this.stored(),
          ),
        ]) {
          cursor.toArray();
          usage.durableRowsWritten += cursor.rowsWritten;
        }
      });
    } catch (error) {
      // Nothing was kept, so asking again must make the room, not find this one.
      this.room = this.leisure = this.packed = null;
      throw error;
    }
    this.index(seat.id, now);
    return { status: 200, body: this.full(seat.id, now) };
  }

  /** An HTTP poll. With `since` the current version, waits for the next one or `HOLD_MS`. */
  async view(
    player: string,
    since: number | null,
    wire: boolean,
  ): Promise<Outcome> {
    usage.durable++;
    if (!this.room) return failed('room-not-found', 404);
    let now = Date.now();
    this.poll(player, now);
    if (expireClock(this.room, now)) await this.commit(now);
    else if (since === this.version)
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          this.waiters.delete(done);
          resolve();
        };
        const timer = setTimeout(done, HOLD_MS);
        this.waiters.add(done);
      });
    now = Date.now();
    this.polled.set(player, now);
    return { status: 200, body: this.answer(player, now, wire) };
  }

  /** An action over HTTP: the polling fallback and older tabs. */
  async act(
    player: string,
    body: Record<string, unknown>,
    wire: boolean,
  ): Promise<Outcome> {
    usage.durable++;
    const now = Date.now();
    this.poll(player, now);
    const result = await this.apply(player, body, now);
    if (result.code) return failed(result.code, result.status);
    return { status: 200, body: this.answer(player, now, wire) };
  }

  /** Signing in brings this browser's seat along, as `moveSeats` does for D1 rooms. */
  async moveSeat(from: string, to: string) {
    usage.durable++;
    const room = this.room;
    if (!room) return false;
    const seats = [room.players.red, room.players.black];
    // Both seats would become one player, who could then only ever move red.
    if (seats.some((seat) => seat?.id === to)) return false;
    let moved = false;
    for (const seat of seats)
      if (seat?.id === from) {
        seat.id = to;
        moved = true;
      }
    if (!moved) return false;
    const now = Date.now();
    await this.commit(now);
    this.index(to, now);
    return true;
  }

  /** A page's socket, forwarded by the Worker once it has checked the origin and the player. */
  async fetch(req: Request) {
    usage.durable++;
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
      return new Response(null, { status: 426 });
    if (!this.room)
      return Response.json(errorBody('room-not-found'), { status: 404 });
    if (this.ctx.getWebSockets().length >= MAX_SOCKETS)
      return Response.json(errorBody('unavailable'), { status: 503 });
    const player = req.headers.get(PLAYER_HEADER) || 'unknown';
    const known = new URL(req.url).searchParams.get('v');
    const now = Date.now();
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [player]);
    server.serializeAttachment({ player, seen: now } satisfies Seat);
    // Back after a drop: only what changed meanwhile, which may be nothing.
    if (expireClock(this.room, now)) await this.commit(now);
    else if (known === String(this.version)) send(server, this.presence(now));
    else send(server, { t: 'room', room: this.wire(player, now) });
    this.tellPresence(now);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    usage.socketMessages++;
    const now = Date.now();
    if (typeof message !== 'string' || message.length > 4096)
      return ws.close(1009, 'Message too large');
    if (this.flooding(ws, now)) return ws.close(1008, 'Too many messages');
    const seat = seatOf(ws);
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(message);
    } catch {
      return;
    }
    if (!seat || !data || typeof data !== 'object') return;
    seat.seen = now;
    ws.serializeAttachment(seat);
    if (!this.room) return;
    if (expireClock(this.room, now)) await this.commit(now);
    if (data.t === 'ping') {
      send(ws, '{"t":"pong"}');
      // Anyone gone quiet since the last message drops out of the presence shown.
      this.tellPresence(now);
      return;
    }
    if (data.t !== 'act') return;
    const result = await this.apply(seat.player, data, now);
    // The page acted on an old version: give it the current one before the refusal.
    if (result.status === 409)
      send(ws, { t: 'room', room: this.wire(seat.player, now) });
    send(ws, {
      t: 'ack',
      request: data.request,
      status: result.status,
      ...(result.code ? errorBody(result.code) : {}),
    });
  }

  async webSocketClose(ws: WebSocket) {
    usage.socketCloses++;
    try {
      ws.close(1000, 'Closed');
    } catch {
      // Closed already.
    }
    this.tellPresence(Date.now());
  }

  async webSocketError(ws: WebSocket) {
    await this.webSocketClose(ws);
  }

  async alarm() {
    usage.durable++;
    usage.alarms++;
    this.alarmAt = null;
    if (!this.room) return;
    const now = Date.now();
    if (expireClock(this.room, now)) await this.commit(now);
    else await this.schedule(now);
  }

  private async apply(
    player: string,
    action: Record<string, unknown>,
    now: number,
  ): Promise<Result> {
    const room = this.room;
    if (!room) return { status: 404, code: 'room-not-found' };
    const request =
      typeof action.request === 'string' ? action.request.slice(0, 40) : '';
    if (request && this.done.includes(request)) return { status: 200 };
    // As in D1 rooms: a clock that ran out ends the game before anything else happens.
    if (expireClock(room, now)) {
      await this.commit(now);
      return { status: 200 };
    }
    const talk = aside(action.action),
      seen = action.version;
    if (
      !talk &&
      !(
        typeof seen === 'number' &&
        seen >= this.changedAt &&
        seen <= this.version
      )
    )
      return { status: 409, code: 'room-changed' };
    if (action.action === 'join' && playerSide(room, player))
      return { status: 200 };
    const next = structuredClone(room);
    // The seat a newcomer asked for by name, its player gone.
    const { seat } = action;
    if (
      action.action === 'join' &&
      (seat === 'red' || seat === 'black') &&
      this.free(seat, now)
    ) {
      next.players[seat] = null;
      next.ready![seat] = false;
    }
    try {
      if (this.leisure)
        this.leisure = applyLeisure(next, this.leisure, player, action, now);
      else {
        const chosen = room.next?.mode;
        applyAction(next, player, action, now);
        // A leisure board chosen at the 准备 table is dealt as the game begins. Its chat
        // starts afresh after a finished game, as a leisure rematch's does.
        if (room.ready && !next.ready && chosen && chosen !== 'xiangqi') {
          this.leisure = dealLeisure(chosen);
          if (room.result) next.chat = [];
        }
      }
    } catch (error) {
      if (error instanceof GameError)
        return { status: error.status, code: error.code };
      throw error;
    }
    const seated = !playerSide(room, player) && !!playerSide(next, player);
    this.room = next;
    if (request) this.done = [...this.done, request].slice(-DONE_KEPT);
    await this.commit(now, talk);
    if (seated) this.index(player, now);
    return { status: 200 };
  }

  /** Stores the next version and sends it to every socket. The answers wait until it is
   * written, so nothing a page has seen can be lost. */
  private async commit(now: number, talk = false) {
    this.version++;
    if (!talk) this.changedAt = this.version;
    this.save();
    for (const ws of this.ctx.getWebSockets())
      send(ws, { t: 'room', room: this.wire(seatOf(ws)?.player ?? '', now) });
    this.shown = this.presenceKey(now);
    // Each one leaves the set as it wakes, which a set allows mid-loop.
    for (const wake of this.waiters) wake();
    await this.schedule(now);
  }

  private save() {
    this.packed = pack(this.room!);
    const cursor = this.ctx.storage.sql.exec(
      'UPDATE room SET state = ?, version = ?, done = ? WHERE id = 1',
      this.stored(),
      this.version,
      JSON.stringify(this.done),
    );
    cursor.toArray();
    usage.durableRowsWritten += cursor.rowsWritten;
  }

  /** Keeps an alarm at or before the next possible timeout, writing it only when it must move. */
  private async schedule(now: number) {
    const want = nextCheck(this.room!, now);
    if (want === null) return;
    if (this.alarmAt === undefined)
      this.alarmAt = await this.ctx.storage.getAlarm();
    if (this.alarmAt !== null && this.alarmAt <= want) return;
    await this.ctx.storage.setAlarm(want);
    this.alarmAt = want;
    usage.durableRowsWritten++;
  }

  /** Remembers which rooms a player sits in, so signing in can bring the seat along. */
  private index(player: string, now: number) {
    const id = this.room!.id;
    this.ctx.waitUntil(
      env.SEATS.getByName(player)
        .add(id, now)
        .catch((error: unknown) =>
          console.error(
            'Seat index failed',
            error instanceof Error ? error.message : 'unknown',
          ),
        ),
    );
  }

  private poll(player: string, now: number) {
    const fresh = !(now - (this.polled.get(player) ?? -Infinity) < ONLINE_MS);
    this.polled.set(player, now);
    if (fresh) this.tellPresence(now);
  }

  private online(id: string, now: number) {
    if (now - (this.polled.get(id) ?? -Infinity) < ONLINE_MS) return true;
    return this.ctx
      .getWebSockets(id)
      .some(
        (ws) =>
          ws.readyState === WebSocket.OPEN &&
          now - (seatOf(ws)?.seen ?? 0) < SOCKET_ONLINE_MS,
      );
  }

  /** Whether someone else may sit in `side`'s seat: a friend who followed the invitation in
   * one browser and left it, say WeChat's for the phone's own, comes back as a stranger and
   * could only watch. Until the first game begins, then, a guest who has been gone for
   * `AWAY_MS` leaves the seat open. Never the seat of whoever made the room, who goes off to
   * send the link. */
  private free(side: Side, now: number) {
    const guest = this.guest(side);
    return (
      !!guest?.awaySince &&
      now - guest.awaySince >= AWAY_MS &&
      !this.online(guest.id, now)
    );
  }
  /** Who came by the invitation and sits at `side`, until the first game begins. */
  private guest(side: Side) {
    const { players, ready, result, round } = this.room!,
      before = !!ready && round === 1 && !result && !this.leisure?.game.result;
    return before && players[side]?.guest ? players[side] : null;
  }
  /** Keeps when a guest went. It is stored, because the room sleeps between messages. */
  private noteAway(now: number) {
    for (const side of ['red', 'black'] as const) {
      const guest = this.guest(side);
      if (!guest || this.online(guest.id, now) !== !!guest.awaySince) continue;
      if (guest.awaySince) delete guest.awaySince;
      else {
        guest.awaySince = now;
        setTimeout(() => this.tellPresence(Date.now()), AWAY_MS);
      }
      this.save();
    }
  }

  private players(now: number): PublicRoom['players'] {
    const seat = (side: Side): SeatView | null => {
      const player = this.room!.players[side];
      return (
        player && {
          name: player.name,
          online: this.online(player.id, now),
          ...(this.free(side, now) ? { free: true } : {}),
        }
      );
    };
    return { red: seat('red'), black: seat('black') };
  }

  private presenceKey(now: number) {
    const { red, black } = this.players(now);
    return JSON.stringify([red?.online, red?.free, black?.online, black?.free]);
  }

  private presence(now: number) {
    return {
      t: 'presence',
      version: this.version,
      players: this.players(now),
      serverNow: now,
    };
  }

  /** Tells every socket who is present, when that changed since it was last told. */
  private tellPresence(now: number) {
    if (!this.room) return;
    this.noteAway(now);
    const key = this.presenceKey(now);
    if (key === this.shown) return;
    this.shown = key;
    const message = JSON.stringify(this.presence(now));
    for (const ws of this.ctx.getWebSockets()) send(ws, message);
  }

  private personal(player: string, now: number) {
    return {
      ...(this.leisure ? { leisure: publicLeisure(this.leisure) } : {}),
      players: this.players(now),
      you: player ? playerSide(this.room!, player) : null,
      version: this.version,
      serverNow: now,
    };
  }

  /** The room as older tabs read it, every board included. */
  private full(player: string, now: number): PublicRoom {
    return { ...this.room!, ...this.personal(player, now) };
  }

  private wire(player: string, now: number): WireRoom {
    return { ...this.packed!, ...this.personal(player, now) } as WireRoom;
  }

  private answer(player: string, now: number, wire: boolean) {
    return wire ? this.wire(player, now) : this.full(player, now);
  }

  private flooding(ws: WebSocket, now: number) {
    const budget = this.budgets.get(ws);
    if (!budget || now - budget.from > 10000) {
      this.budgets.set(ws, { from: now, count: 1 });
      return false;
    }
    return ++budget.count > MESSAGE_BUDGET;
  }
}

/** The rooms each player sits in, one small object per player, so that signing in can move
 * their seats without a table in D1. */
export class PlayerSeats extends DurableObject {
  add(room: string, at: number) {
    usage.durable++;
    const sql = this.ctx.storage.sql;
    for (const cursor of [
      sql.exec(
        'CREATE TABLE IF NOT EXISTS seats (room TEXT PRIMARY KEY, at INTEGER NOT NULL)',
      ),
      sql.exec(
        'INSERT INTO seats (room, at) VALUES (?, ?) ON CONFLICT (room) DO UPDATE SET at = excluded.at',
        room,
        at,
      ),
    ]) {
      cursor.toArray();
      usage.durableRowsWritten += cursor.rowsWritten;
    }
  }

  /** The newest 20 rooms sat in since `since`. */
  recent(since: number): string[] {
    usage.durable++;
    const sql = this.ctx.storage.sql;
    if (
      !sql
        .exec(
          "SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'seats'",
        )
        .toArray().length
    )
      return [];
    return sql
      .exec<{
        room: string;
      }>('SELECT room FROM seats WHERE at > ? ORDER BY at DESC LIMIT 20', since)
      .toArray()
      .map((row) => row.room);
  }

  async forget() {
    usage.durable++;
    await this.ctx.storage.deleteAll();
  }
}

/** A Durable Object room by its id. */
export const liveRoom = (id: string) => env.ROOMS.getByName(id);

/** Seats this browser took anonymously in Durable Object rooms now belong to the account. */
export async function moveLiveSeats(from: string, to: string, since: number) {
  try {
    const rooms = await env.SEATS.getByName(from).recent(since);
    for (const id of rooms) await liveRoom(id).moveSeat(from, to);
  } catch (error) {
    // Signing in still works; those seats stay anonymous, as a conflicting D1 room's do.
    console.error(
      'Moving live seats failed',
      error instanceof Error ? error.message : 'unknown',
    );
  }
}

/** A deleted account's list of rooms goes with it; the rooms keep only its random id. */
export async function forgetLiveSeats(player: string) {
  try {
    await env.SEATS.getByName(player).forget();
  } catch (error) {
    console.error(
      'Forgetting live seats failed',
      error instanceof Error ? error.message : 'unknown',
    );
  }
}
