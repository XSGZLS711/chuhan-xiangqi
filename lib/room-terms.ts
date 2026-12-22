import { t, type Locale, type MessageKey } from './i18n';
import { undoRule, type GameMode, type NextGame } from './game';

/** What a friend room's next game is played as, without who chose it. */
export type Terms = Omit<NextGame, 'by'>;

type TermsRoom = Pick<
  NextGame,
  'clockMinutes' | 'clockIncrement' | 'clockMoveLimit' | 'clockByoyomi'
> & { undoRule?: NextGame['undoRule']; off?: number[]; next?: NextGame };

/** The next game at the 准备 table: as changed there, or else the last one's (`mode`, the
 * board the room plays now). */
export function nextTerms(room: TermsRoom, mode: GameMode): Terms {
  if (room.next) {
    const { by: _, ...terms } = room.next;
    return terms;
  }
  const { clockMinutes, clockIncrement, clockMoveLimit, clockByoyomi } = room;
  return {
    mode,
    clockMinutes,
    ...(clockIncrement ? { clockIncrement } : {}),
    ...(clockMoveLimit ? { clockMoveLimit } : {}),
    ...(clockByoyomi ? { clockByoyomi } : {}),
    undoRule: undoRule(room),
    ...(room.off?.length ? { off: room.off } : {}),
  };
}

export const MODE_NAMES: Record<GameMode, MessageKey> = {
  xiangqi: 'room.mode.xiangqi',
  hidden: 'lobby.hidden',
  flip: 'lobby.flip',
};

/** A length of time as the create dialog shows it: whole minutes for a move limit. */
export function spanText(secs: number, minutes = false, locale: Locale = 'zh') {
  return minutes && !(secs % 60)
    ? t(locale, 'time.minutes', { n: secs / 60 })
    : t(locale, 'time.seconds', { n: secs });
}

/** A room's terms, one short part each: game time, each rule it adds, then how moves are
 * taken back (rooms made before that choice name none). */
export function termsParts(
  r: Pick<
    NextGame,
    'clockMinutes' | 'clockIncrement' | 'clockMoveLimit' | 'clockByoyomi'
  > & { undoRule?: NextGame['undoRule'] },
  locale: Locale = 'zh',
): string[] {
  const undo = r.undoRule ? [t(locale, `undo.part.${r.undoRule}`)] : [];
  if (!r.clockMinutes) return [t(locale, 'room.clock.unlimited'), ...undo];
  return [
    t(locale, 'play.clock.limit', { n: r.clockMinutes }),
    r.clockMoveLimit &&
      t(locale, 'clock.part.step', {
        time: spanText(r.clockMoveLimit, true, locale),
      }),
    r.clockByoyomi &&
      t(locale, 'clock.part.byoyomi', {
        time: spanText(r.clockByoyomi, false, locale),
      }),
    r.clockIncrement &&
      t(locale, 'clock.part.increment', {
        time: spanText(r.clockIncrement, false, locale),
      }),
    ...undo,
  ].filter((part): part is string => !!part);
}
