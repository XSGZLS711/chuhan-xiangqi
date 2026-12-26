import { seated, type PublicRoom } from '@/lib/game';
import { playerName } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';

/** On the 准备 card, for someone who opened the invitation when both seats were taken: why
 * they are only watching. It may well be the friend who sat down in another browser, so once
 * that one has gone the seat can be had again (`GameRoom.free`). */
export default function WatchNote({
  room,
  busy,
  onSit,
}: {
  room: PublicRoom;
  busy: boolean;
  onSit: (seat: 'red' | 'black') => void;
}) {
  const { locale, t } = useLocale();
  // Seats change hands only before the first game.
  if (room.you || !seated(room) || room.round > 1 || room.result) return null;
  const free = (['red', 'black'] as const).find((s) => room.players[s]?.free);
  return (
    <div className="watch-note">
      <p>
        {free
          ? t('room.watch.free', {
              name: playerName(locale, room.players[free]!.name),
            })
          : t('room.watch.full')}
      </p>
      {free && (
        <button disabled={busy} onClick={() => onSit(free)}>
          {t('room.watch.sit')}
        </button>
      )}
    </div>
  );
}
