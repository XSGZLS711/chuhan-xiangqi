import {
  applyAction,
  awaitNext,
  beginNext,
  GameError,
  playerSide,
  seated,
  type Room,
} from '../lib/game';
import {
  newLeisure,
  playLeisure,
  leisureSide,
  undoPlies,
  type LeisureGame,
  type LeisureMode,
  type LeisureMove,
  type LeisureView,
} from '../lib/leisure';
import { opposite, type Board } from '../lib/xiangqi';

// Kept apart from both the room and its wire form. Save the original deal
// once: undo replays a prefix, without a stack of boards or a fresh shuffle.
export type LeisureMatch = {
  game: LeisureGame;
  deal: Board;
  moves: LeisureMove[];
};

function random() {
  return crypto.getRandomValues(new Uint32Array(1))[0] / 0x100000000;
}

export function dealLeisure(mode: LeisureMode, draw = random): LeisureMatch {
  const game = newLeisure(mode, draw);
  return { game, deal: game.secrets, moves: [] };
}

// The board contains only open faces and the fixed starting roles.
// Unseen is the public inventory in opening order, never in deal order.
export function publicLeisure({
  game,
  moves,
  deal,
}: LeisureMatch): LeisureView {
  const { position, last, result, human } = game;
  // Only the first touch of a square can reveal a face. A takeback
  // shortens moves and covers the square again. Never read a covered
  // square or send individual piece ids in the record.
  const touched = new Set<number>();
  const unseen = new Set(position.unseen.map((p) => p.id));
  function revealed(i: number) {
    if (position.down[i] !== false || touched.has(i)) return '';
    touched.add(i);
    const face = deal[i];
    return face && !unseen.has(face.id) ? face.side[0] + face.kind : '';
  }
  const record: LeisureView['record'] = moves.map(({ from, to }) => {
    const face = revealed(from);
    const taken = revealed(to);
    return taken
      ? [from, to, face, taken]
      : face
        ? [from, to, face]
        : [from, to];
  });
  return { position, last, result, first: human, ply: moves.length, record };
}

function takeBack(match: LeisureMatch, count: number) {
  const moves = match.moves.slice(0, -count);
  // Rebuild the public opening. The dummy shuffle is discarded before replay.
  const start = newLeisure(match.game.position.mode, () => 0);
  start.secrets = match.deal;
  return { ...match, moves, game: moves.reduce(playLeisure, start) };
}

/** Room.turn, offers and chat refer to seats. Only the rules use the
 * colours assigned by the first flip. The ordinary game stays untouched.
 * Null when the next game, chosen at the 准备 table, is 象棋. */
export function applyLeisure(
  room: Room,
  match: LeisureMatch,
  player: string,
  action: Record<string, unknown>,
  now: number,
): LeisureMatch | null {
  const type = action.action;
  const common = () => {
    applyAction(room, player, action, now);
    return match;
  };
  if (
    type === 'join' ||
    type === 'name' ||
    type === 'chat' ||
    type === 'settings'
  )
    return common();
  const { game, moves } = match;
  if (type === 'ready') {
    const chosen = room.next?.mode;
    const waited = !!room.ready;
    common();
    if (!waited || room.ready) return match;
    // Both are ready. The room has no result of its own: after a leisure game
    // the seats swap and the round advances here, as for 象棋 in `applyAction`.
    if (game.result) beginNext(room, now);
    const mode = chosen ?? game.position.mode;
    if (!game.result && (!chosen || chosen === game.position.mode))
      return match;
    // A finished game's chat goes with it, whichever board comes next.
    if (game.result) room.chat = [];
    return mode === 'xiangqi' ? null : dealLeisure(mode);
  }
  const seat = playerSide(room, player);
  if (!seat) throw new GameError('spectator', 403);
  if (!seated(room)) throw new GameError('waiting-for-friend');
  // Both pressed 再来一局 at once: the second joins the first at the 准备 table, but
  // does not agree to a change it has not seen.
  if (type === 'offer-rematch' && room.ready && game.result)
    return room.next && room.next.by !== seat
      ? match
      : applyLeisure(room, match, player, { action: 'ready' }, now);
  if (room.ready) throw new GameError('waiting-for-ready');

  if (type === 'cancel-offer') return common();
  if (type === 'offer-rematch') {
    if (!game.result) throw new GameError('bad-request');
    if (room.offer) throw new GameError('offer-pending');
    // Back to the 准备 table, the finished game kept until both are ready.
    awaitNext(room, seat);
    return match;
  }
  if (type === 'respond') {
    const offer = room.offer;
    if (!offer || offer.side === seat)
      throw new GameError('no-offer-to-answer');
    if (action.accept !== true) return common();
    if (offer.kind === 'rematch') {
      common(); // Swap seats and advance the round.
      room.chat = [];
      return dealLeisure(game.position.mode);
    }
    room.offer = null;
    if (offer.kind === 'draw') {
      room.note = { key: 'draw-agreed' };
      return {
        ...match,
        game: { ...game, result: { winner: 'draw', reason: 'agreed' } },
      };
    }
    room.turn = offer.side;
    room.turnAt = now;
    return takeBack(match, undoPlies(moves.length, offer.side));
  }
  if (game.result) throw new GameError('game-finished');
  if (type === 'undo') {
    if (room.offer) throw new GameError('offer-pending');
    if (!undoPlies(moves.length, seat)) throw new GameError('nothing-to-undo');
    room.offer = { kind: 'undo', side: seat };
    return match;
  }
  if (type === 'offer-draw' || type === 'resign') {
    const side = leisureSide(game.human, seat);
    if (!moves.length || !side) throw new GameError('bad-request');
    if (type === 'offer-draw') return common();
    room.offer = null;
    room.note = { key: 'resigned', side };
    return {
      ...match,
      game: { ...game, result: { winner: opposite(side), reason: 'resign' } },
    };
  }
  if (type !== 'leisure-move') throw new GameError('unknown-action');
  if (room.turn !== seat) throw new GameError('not-your-turn');
  if (room.offer) throw new GameError('offer-pending');
  const { from, to } = action;
  if (typeof from !== 'number' || typeof to !== 'number')
    throw new GameError('illegal-move');
  const move = { from, to };
  const next = playLeisure(game, move);
  if (next === game) throw new GameError('illegal-move');
  room.turn = opposite(seat);
  room.turnAt = now;
  return { ...match, game: next, moves: [...moves, move] };
}
