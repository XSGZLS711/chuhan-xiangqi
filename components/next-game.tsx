import { ChevronDown } from 'lucide-react';
import { GAME_MODES, type GameMode, type PublicRoom } from '@/lib/game';
import { handicapText } from '@/lib/handicap';
import { playerName } from '@/lib/i18n';
import { MODE_NAMES, nextTerms, termsParts } from '@/lib/room-terms';
import { useLocale } from '@/lib/use-locale';

const LEISURE_TERMS = {
  hidden: 'leisure.firstMove',
  flip: 'leisure.firstFlip',
} as const;

type Props = {
  room: Pick<
    PublicRoom,
    | 'you'
    | 'players'
    | 'next'
    | 'clockMinutes'
    | 'clockIncrement'
    | 'clockMoveLimit'
    | 'clockByoyomi'
    | 'undoRule'
    | 'off'
  >;
  /** The board the room plays now. */
  current: GameMode;
  busy: boolean;
  action: (kind: string, extra?: Record<string, unknown>) => Promise<boolean>;
  /** Opens the time, take-back and handicap choices of a 象棋 game. */
  openTerms?: () => void;
};

/** The middle of the 准备 card (Lucian's 2026-12-18 choice, path 2): the three boards the next
 * game can be played on, then its terms. Either player changes them here, which counts as their
 * 准备 (`chooseNext` in lib/game.ts), and the other sees who did. Spectators see the terms. */
export default function NextGameChoice({
  room,
  current,
  busy,
  action,
  openTerms,
}: Props) {
  const { locale, t } = useLocale();
  const terms = nextTerms(room, current);
  const by =
    room.next && room.you && room.next.by !== room.you ? room.next.by : null;
  const parts =
    terms.mode === 'xiangqi'
      ? [
          ...termsParts(terms, locale),
          // The seats swap for the next game, so a spectator is only told there is one.
          ...(terms.off?.length
            ? [
                room.you
                  ? handicapText(locale, terms.off, room.you, 'friend')
                  : t('handicap.game'),
              ]
            : []),
        ]
      : [
          ...(room.you ? [] : [t(MODE_NAMES[terms.mode])]),
          t(LEISURE_TERMS[terms.mode]),
        ];
  const choose = (mode: GameMode) => {
    if (mode !== terms.mode) void action('settings', { ...terms, mode });
  };
  const chips = parts.map((part) => <span key={part}>{part}</span>);
  return (
    <>
      {room.you && (
        <fieldset className="next-modes">
          <legend className="sr-only">{t('room.next.choose')}</legend>
          <div>
            {GAME_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={mode === terms.mode}
                disabled={busy}
                onClick={() => choose(mode)}
              >
                {t(MODE_NAMES[mode])}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <p className="ready-terms">
        {by && (
          <span className="next-changed">
            {t(terms.mode === current ? 'room.next.rules' : 'room.next.mode', {
              name: playerName(locale, room.players[by]?.name ?? ''),
              mode: t(MODE_NAMES[terms.mode]),
            })}
          </span>
        )}
        {terms.mode === 'xiangqi' && room.you && openTerms ? (
          <button
            type="button"
            className="next-terms"
            disabled={busy}
            aria-label={`${t('room.terms.title')}: ${parts.join(' · ')}`}
            onClick={openTerms}
          >
            {chips}
            <ChevronDown size={13} aria-hidden />
          </button>
        ) : (
          chips
        )}
      </p>
    </>
  );
}
