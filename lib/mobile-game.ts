import { canUndo, started, unanswered, type PublicRoom } from './game';
import { t, type Locale } from './i18n';
import { opposite, type Side } from './xiangqi';

export function canPlayLive(room: PublicRoom | null, busy: boolean): boolean {
  return (
    !!room?.you &&
    started(room) &&
    !room.result &&
    room.you === room.turn &&
    !unanswered(room) &&
    !busy
  );
}

export function rematchControl(
  room: PublicRoom,
  busy: boolean,
  locale: Locale = 'zh',
) {
  // After 再来一局 the finished game stays until both are ready (`awaitNext`): the button
  // goes to the 准备 table, agreeing to the other's next game once they have pressed it.
  if (room.ready && room.result) {
    const asked = !!room.you && room.ready[opposite(room.you)];
    return {
      label: t(
        locale,
        asked ? 'room.offer.acceptRematch' : 'room.rematch.again',
      ),
      intent: 'table' as const,
      disabled: busy || !room.you,
    };
  }
  const invited =
    room.offer?.kind === 'rematch' && room.offer.side !== room.you;
  const waiting =
    room.offer?.kind === 'rematch' && room.offer.side === room.you;
  return {
    label: t(
      locale,
      invited && room.you
        ? 'room.offer.acceptRematch'
        : waiting
          ? 'room.rematch.waiting'
          : 'room.rematch.again',
    ),
    intent: invited ? ('accept' as const) : ('offer' as const),
    disabled:
      busy ||
      !room.you ||
      !started(room) ||
      waiting ||
      // A draw offer or a request to take back is answered first.
      unanswered(room),
  };
}

/** The result screen's 再蒸一下 in a friend room: takes back at once, asks the other side,
 * waits for its answer, or, when the other side has asked, agrees. */
export function steamControl(
  room: PublicRoom,
  busy: boolean,
  locale: Locale = 'zh',
) {
  const asked = room.offer?.kind === 'undo' ? room.offer.side : null;
  const theirs = !!asked && asked !== room.you,
    mine = !!asked && asked === room.you;
  return {
    label: theirs
      ? t(locale, 'room.offer.acceptUndo')
      : mine
        ? t(locale, 'room.undo.waiting')
        : undefined,
    intent: theirs ? ('accept' as const) : ('undo' as const),
    disabled:
      busy ||
      !room.you ||
      !started(room) ||
      mine ||
      (!theirs && !canUndo(room, room.you)),
  };
}

/** How long a message, words or an emote, stays by the avatar; `app/room.css` fades an emote
 * out just before. */
export const CHAT_BUBBLE_MS = 5_000;
export function recentChat(room: PublicRoom | null, side: Side, now: number) {
  const message = room?.chat.findLast((item) => item.side === side);
  if (!message || now - message.at >= CHAT_BUBBLE_MS || now < message.at - 1000)
    return null;
  return message;
}

export { displayNotation } from './xiangqi';
