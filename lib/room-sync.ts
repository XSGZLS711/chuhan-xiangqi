import { ApiError, apiError, gameFetch } from './client-api';
import type { ErrorCode } from './errors';
import {
  applyAction,
  clockDeadline,
  type PublicRoom as StandardRoom,
  type Room,
  type TimeControl,
  type UndoRule,
} from './game';
import type { LeisureMode, LeisureView } from './leisure';
import type { Side } from './xiangqi';
import { unpack, type Wire } from './room-wire';

export type SyncedRoom = StandardRoom & { leisure?: LeisureView };
type PublicRoom = SyncedRoom;

/** Rooms made since the move to Durable Objects have 24-character ids and a socket; the
 * server answers an older 20-character one (once a row in D1) that it is not found. */
export const isLiveRoom = (id: string) => /^[a-f0-9]{24}$/.test(id);

/** How the page reaches the server. Tests outside a browser pass their own, with a cookie. */
export type Transport = {
  fetch(path: string, init?: RequestInit): Promise<Response>;
  socket(path: string): WebSocket;
};
const browser: Transport = {
  fetch: gameFetch,
  socket(path) {
    const url = new URL(path, location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return new WebSocket(url);
  },
};

export type RoomSyncHandlers = {
  /** Every state of the room, oldest first. The same version again brings fresh presence.
   * `own` marks what the page worked out itself, with no word from the server: its player's
   * move, shown at once (half a version ahead), or that move taken off again. */
  onRoom(room: PublicRoom, own?: boolean): void;
  /** The room stopped answering; `onRoom` follows once it answers again. */
  onLost(error: unknown): void;
};
export type RoomSync = {
  /** An action on the room. Resolves with the room after it, or throws an `ApiError`. */
  send(action: string, extra?: Record<string, unknown>): Promise<PublicRoom>;
  /** Asks the room again now (the reconnect button). */
  refresh(): Promise<PublicRoom>;
  stop(): void;
  readonly mode: 'socket' | 'poll';
};

// A socket that has not opened by then is given up on.
const OPEN_MS = 5000;
// The server counts a seat present while its socket spoke in the last 40 s.
const PING_MS = 15000;
const PONG_MS = 8000;
const ACK_MS = 12000;
// While polling, a socket is tried again after 30 s, then less and less often.
const SOCKET_RETRY_MS = 30000;
const SOCKET_RETRY_MAX_MS = 300000;

type Body = { error?: string; code?: string };
const read = (data: PublicRoom | Wire<PublicRoom>): PublicRoom =>
  'moves' in data ? unpack(data) : data;
const requestId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
const hidden = () => typeof document !== 'undefined' && document.hidden;
/** A failure as the page shows it: the server's refusal, or else `fallback` rather than the
 * browser's own words for a network error. */
const plain = (error: unknown, fallback: ErrorCode) =>
  error instanceof ApiError ? error : apiError(null, 0, fallback);

/** A move sent and not answered yet: the game and place in it that it was played from, and when,
 * by the server's clock. */
type Ahead = {
  from: number;
  to: number;
  round: number;
  ply: number;
  at: number;
};
/** `room` with that move already on it, or null where the page has to wait: the server may have
 * played it, or can no longer; a leisure move can turn up a piece only the server knows; and
 * how a game ended is the server's to say. */
export function foresee(room: PublicRoom, move: Ahead): PublicRoom | null {
  const { you, players } = room;
  if (
    !you ||
    room.leisure ||
    room.round !== move.round ||
    room.history.length !== move.ply
  )
    return null;
  const next: Room = {
    ...room,
    players: {
      red: players.red && { id: 'red', name: players.red.name },
      black: players.black && { id: 'black', name: players.black.name },
    },
    history: [...room.history],
    clocks: { ...room.clocks },
  };
  if (move.at >= clockDeadline(next)) return null;
  const { from, to, at } = move;
  try {
    applyAction(next, you, { action: 'move', from, to }, at);
  } catch {
    return null;
  }
  return next.result
    ? null
    : {
        ...next,
        you,
        players,
        version: room.version + 0.5,
        serverNow: Math.max(room.serverNow, at),
      };
}

/** Gives this browser its identity cookie; the page does this before anything else. */
export async function openSession(transport = browser, timeout = 12000) {
  const res = await transport.fetch('/api/game', {
    cache: 'no-store',
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw apiError(null, res.status, 'unavailable');
}

async function post(
  transport: Transport,
  body: Record<string, unknown>,
  timeout = 12000,
) {
  const res = await transport.fetch('/api/game', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(timeout),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as (PublicRoom | Wire<PublicRoom>) & Body;
  if (!res.ok) throw apiError(data, res.status, 'action-failed');
  return read(data);
}

// A phone that has just changed networks, or a site just updated, can leave one request
// without an answer while the next goes through, so a room is asked for twice.
const CREATE_MS = [6000, 12000];
/** The room asked for last, until the server answers. Asking for the same one again, here or
 * by another tap on the button, carries the same id and so never makes a second room. */
let unanswered = { key: '', request: '' };
async function make(transport: Transport, body: Record<string, unknown>) {
  const key = JSON.stringify(body);
  if (unanswered.key !== key) unanswered = { key, request: requestId() };
  const asked = unanswered;
  for (let n = 0; ; n++)
    try {
      const room = await post(
        transport,
        { ...body, request: asked.request },
        CREATE_MS[n],
      );
      if (unanswered === asked) unanswered = { key: '', request: '' };
      return room;
    } catch (error) {
      const refused = error instanceof ApiError && error.status < 500;
      if (refused || n === CREATE_MS.length - 1)
        throw plain(error, 'network-unstable');
    }
}

export function createLeisureRoom(
  name: string,
  mode: LeisureMode,
  transport = browser,
) {
  return make(transport, { action: 'create-leisure', name, mode });
}

/** A new room with its maker on `side`; the friend who opens the link takes the other. A
 * number is game time alone, as pages before the other rules sent it. `undo` is how its moves
 * are taken back, `off` the squares its first game starts without (让子). */
export function createRoom(
  name: string,
  clock: number | TimeControl,
  side: Side = 'red',
  transport = browser,
  undo: UndoRule = 'ask',
  off: number[] = [],
): Promise<PublicRoom> {
  const { minutes, moveLimit, byoyomi, increment } =
    typeof clock === 'number' ? { minutes: clock } : clock;
  return make(transport, {
    action: 'create',
    name,
    clockMinutes: minutes,
    ...(moveLimit ? { clockMoveLimit: moveLimit } : {}),
    ...(byoyomi ? { clockByoyomi: byoyomi } : {}),
    ...(increment ? { clockIncrement: increment } : {}),
    side,
    undoRule: undo,
    ...(off.length ? { off } : {}),
  });
}

/** Keeps the page's room current: a socket to the room's Durable Object, and held polls when
 * the socket cannot get through (some offices and proxies). */
export function startRoomSync(
  roomId: string,
  handlers: RoomSyncHandlers,
  transport = browser,
  initial?: SyncedRoom,
): RoomSync {
  type Pending = {
    body: Record<string, unknown>;
    message: string;
    resolve: (room: PublicRoom) => void;
    reject: (error: unknown) => void;
    timer: ReturnType<typeof setTimeout>;
  };
  const pending = new Map<string, Pending>();
  let latest: PublicRoom | null = initial?.id === roomId ? initial : null,
    latestAt = Date.now(),
    ahead: Ahead | null = null,
    stopped = false,
    mode: 'socket' | 'poll' = isLiveRoom(roomId) ? 'socket' : 'poll',
    socket: WebSocket | null = null,
    // Socket attempts in a row that never opened, and whether one ever did.
    failures = 0,
    worked = false,
    // Sockets tried while polling.
    retries = 0,
    openedAt = 0,
    sentAt = 0,
    heardAt = 0,
    pingAt = 0,
    polling = false;
  let socketTimer: ReturnType<typeof setTimeout> | undefined,
    pollTimer: ReturnType<typeof setTimeout> | undefined;

  function deliver(room: PublicRoom) {
    if (stopped) return;
    if (latest?.id === room.id && room.version < latest.version) return;
    const shown = ahead && foresee(room, ahead);
    if (ahead && !shown) {
      // It is on the server's board, or something came before it: then the piece goes back
      // first, so that what came is told on the board it came to.
      const played = room.history[ahead.ply];
      if (played?.from === ahead.from && played.to === ahead.to) ahead = null;
      else takeOff();
    }
    latest = room;
    latestAt = Date.now();
    handlers.onRoom(shown || room);
  }
  /** Shows a move of this player's before the server has answered. On a phone's network that
   * is a quarter of a second or more, in which the piece used to stay where it was. */
  function putOn({ from, to }: Record<string, unknown>) {
    const connected = mode === 'poll' || socket?.readyState === WebSocket.OPEN;
    if (!latest || !connected) return;
    const move = {
      from: from as number,
      to: to as number,
      round: latest.round,
      ply: latest.history.length,
      at: latest.serverNow + Date.now() - latestAt,
    };
    const shown = foresee(latest, move);
    if (!shown) return;
    ahead = move;
    handlers.onRoom(shown, true);
  }
  function takeOff() {
    if (!ahead || stopped) return;
    ahead = null;
    if (latest) handlers.onRoom(latest, true);
  }
  async function fetchRoom(since?: number) {
    const query = since === undefined ? '' : '&since=' + since;
    const res = await transport.fetch(
      '/api/game?room=' + encodeURIComponent(roomId) + query + '&wire=1',
      { cache: 'no-store', signal: AbortSignal.timeout(12000) },
    );
    const data = (await res.json()) as (PublicRoom | Wire<PublicRoom>) & Body;
    if (!res.ok) throw apiError(data, res.status, 'unavailable');
    return read(data);
  }
  const known = () => (latest?.id === roomId ? latest.version : undefined);

  function transmit(ws: WebSocket, message: string) {
    ws.send(message);
    sentAt = Date.now();
  }
  function receive(text: string) {
    let data: {
      t?: string;
      room?: Wire<PublicRoom>;
      request?: string;
      status?: number;
      version?: number;
      players?: PublicRoom['players'];
      serverNow?: number;
    } & Body;
    try {
      data = JSON.parse(text);
    } catch {
      return;
    }
    if (data.t === 'room' && data.room) deliver(unpack(data.room));
    else if (data.t === 'presence' && latest && data.version === latest.version)
      deliver({
        ...latest,
        players: data.players ?? latest.players,
        serverNow: data.serverNow ?? latest.serverNow,
      });
    else if (data.t === 'ack' && data.request) {
      const waiting = pending.get(data.request);
      if (!waiting) return;
      clearTimeout(waiting.timer);
      pending.delete(data.request);
      if (data.status === 200 && latest) waiting.resolve(latest);
      else waiting.reject(apiError(data, data.status ?? 503, 'action-failed'));
    }
  }

  function connect() {
    if (stopped) return;
    clearTimeout(socketTimer);
    const v = known();
    let ws: WebSocket;
    try {
      ws = transport.socket(
        '/api/game/ws?room=' +
          encodeURIComponent(roomId) +
          (v === undefined ? '' : '&v=' + v),
      );
    } catch {
      closed(false);
      return;
    }
    socket = ws;
    let opened = false;
    const openTimer = setTimeout(() => {
      if (!opened) drop(ws, false);
    }, OPEN_MS);
    ws.onopen = () => {
      opened = true;
      clearTimeout(openTimer);
      failures = retries = 0;
      worked = true;
      openedAt = heardAt = pingAt = sentAt = Date.now();
      mode = 'socket';
      stopPolling();
      // Anything sent while the socket was down goes again; the room answers a repeat
      // with the first answer instead of playing it twice.
      for (const waiting of pending.values()) transmit(ws, waiting.message);
    };
    ws.onmessage = (event) => {
      heardAt = Date.now();
      if (typeof event.data === 'string') receive(event.data);
    };
    ws.onclose = () => {
      clearTimeout(openTimer);
      if (socket === ws) closed(opened);
    };
    // A refused handshake may end here without a close event (Node's WebSocket does).
    ws.onerror = () => {
      clearTimeout(openTimer);
      drop(ws, opened);
    };
  }
  /** Gives up on a socket without waiting for the browser to notice it is gone. */
  function drop(ws: WebSocket, opened: boolean) {
    ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
    try {
      ws.close(4000, 'No answer');
    } catch {
      // Not open yet.
    }
    if (socket === ws) closed(opened);
  }
  function closed(opened: boolean) {
    socket = null;
    if (stopped) return;
    // A drop after a while, say every socket closing as the site is updated: straight back.
    // One that closes as soon as it opens counts as a failure, so it is not retried in a loop.
    if (opened && Date.now() - openedAt > OPEN_MS) {
      socketTimer = setTimeout(connect, 300);
      return;
    }
    failures++;
    // Never through, or not again after a few tries: poll, and try the socket now and then.
    if (polling || !worked || failures >= 3) {
      startPolling();
      socketTimer = setTimeout(
        connect,
        Math.min(SOCKET_RETRY_MAX_MS, SOCKET_RETRY_MS * 2 ** retries++),
      );
    } else {
      if (worked && failures === 1)
        handlers.onLost(apiError(null, 0, 'connection-lost'));
      socketTimer = setTimeout(connect, failures * 1500);
    }
  }

  function startPolling() {
    if (polling) return;
    polling = true;
    mode = 'poll';
    // Waiting actions go over HTTP now, under the same request id.
    for (const [id, waiting] of pending) {
      clearTimeout(waiting.timer);
      pending.delete(id);
      postAction(waiting.body).then(waiting.resolve, waiting.reject);
    }
    void poll();
  }
  function stopPolling() {
    polling = false;
    clearTimeout(pollTimer);
  }
  async function poll() {
    if (stopped || !polling) return;
    const started = Date.now();
    try {
      deliver(await fetchRoom(known()));
    } catch (error) {
      if (!stopped && polling) handlers.onLost(plain(error, 'connection-lost'));
    } finally {
      // Spaced from the start of the last request, so an answer that comes back at once
      // never makes the page ask faster than it did before polls were held.
      if (!stopped && polling)
        pollTimer = setTimeout(
          poll,
          Math.max(0, started + (hidden() ? 5000 : 1400) - Date.now()),
        );
    }
  }

  async function postAction(body: Record<string, unknown>) {
    try {
      const room = await post(transport, { ...body, room: roomId, wire: true });
      deliver(room);
      return room;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409)
        try {
          deliver(await fetchRoom());
        } catch {
          // The refusal is what the player needs to read.
        }
      throw plain(error, 'network-unstable');
    }
  }
  function submit(action: string, extra: Record<string, unknown> = {}) {
    const body = {
      action,
      version: latest?.version,
      request: requestId(),
      ...extra,
    };
    if (mode === 'poll') return postAction(body);
    return new Promise<PublicRoom>((resolve, reject) => {
      const message = JSON.stringify({ t: 'act', ...body });
      const timer = setTimeout(() => {
        pending.delete(body.request);
        reject(apiError(null, 0, 'network-unstable'));
      }, ACK_MS);
      pending.set(body.request, { body, message, resolve, reject, timer });
      if (socket?.readyState === WebSocket.OPEN) transmit(socket, message);
    });
  }

  // Quiet sockets ping, so the server keeps counting this seat present and a dead
  // connection is noticed long before the browser would.
  const heartbeat = setInterval(() => {
    const ws = socket;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    if (pingAt > heardAt && now - pingAt > PONG_MS) drop(ws, true);
    else if (now - sentAt >= PING_MS) {
      transmit(ws, '{"t":"ping"}');
      pingAt = now;
    }
  }, 5000);
  function wake() {
    if (stopped || !isLiveRoom(roomId) || hidden()) return;
    const ws = socket;
    if (!ws) {
      failures = 0;
      connect();
    } else if (ws.readyState === WebSocket.OPEN) {
      // Back from the background or a network change: check the socket still works.
      transmit(ws, '{"t":"ping"}');
      pingAt = Date.now();
    }
  }
  const browserEvents = typeof window !== 'undefined';
  if (browserEvents) {
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
  }

  if (mode === 'socket') connect();
  else {
    polling = true;
    void poll();
  }

  return {
    async send(action, extra) {
      if (action === 'move') {
        putOn(extra ?? {});
        try {
          return await submit(action, extra);
        } finally {
          // Still only here when it was refused or never answered.
          takeOff();
        }
      }
      const before = latest;
      const joining = action === 'join' && !!before && !before.you;
      if (
        !before ||
        (!joining && (action !== 'ready' || !before.you || !before.ready))
      )
        return submit(action, extra);
      try {
        return await submit(action, extra);
      } catch (error) {
        // Two people can press ready on the same version. Both transports
        // deliver the newer room before a 409. Only repeat this intent once,
        // in the same seat and round, never a move or an answer to an offer.
        if (
          stopped ||
          !(error instanceof ApiError) ||
          error.status !== 409 ||
          error.code !== 'room-changed' ||
          !latest ||
          latest.id !== before.id ||
          latest.round !== before.round ||
          latest.you !== before.you ||
          latest.version <= before.version
        )
          throw error;
        // The host can get ready just as a guest follows the invitation.
        if (joining) {
          if (!extra?.seat && latest.players.red && latest.players.black)
            return latest;
          return submit('join', extra);
        }
        // Nor when the next game changed in between: that 准备 was not given to it.
        if (
          !latest.ready ||
          !before.you ||
          latest.ready[before.you] ||
          JSON.stringify(latest.next) !== JSON.stringify(before.next)
        )
          return latest;
        return submit('ready');
      }
    },
    async refresh() {
      if (mode === 'socket' && !socket) {
        failures = 0;
        connect();
      }
      const room = await fetchRoom();
      deliver(room);
      return room;
    },
    stop() {
      stopped = true;
      clearTimeout(socketTimer);
      clearTimeout(pollTimer);
      clearInterval(heartbeat);
      for (const waiting of pending.values()) clearTimeout(waiting.timer);
      if (browserEvents) {
        window.removeEventListener('online', wake);
        document.removeEventListener('visibilitychange', wake);
      }
      if (socket) {
        socket.onopen =
          socket.onmessage =
          socket.onclose =
          socket.onerror =
            null;
        try {
          socket.close(1000, 'Left the room');
        } catch {
          // Not open yet.
        }
      }
    },
    get mode() {
      return mode;
    },
  };
}
