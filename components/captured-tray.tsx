import { capturedBy } from '@/lib/presentation';
import { pieceName, sideName } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { label, opposite, type Board, type Side } from '@/lib/xiangqi';
import { useArriving } from './capture-flight';

export default function CapturedTray({
  board,
  side,
  start,
  losses = false,
}: {
  board: Board;
  side: Side;
  /** Where the game began, when not the opening. */
  start?: Board;
  /** Mixed hidden pieces can be taken by their own side. */
  losses?: boolean;
}) {
  const { locale, t, tn } = useLocale();
  const flying = useArriving();
  const groups = capturedBy(board, side, start);
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  // A piece still flying here keeps its place without showing yet (components/capture-flight.ts).
  const shown = (kind: string, count: number) =>
    count -
    flying.filter(
      (flight) => flight.side === opposite(side) && flight.kind === kind,
    ).length;
  return (
    // One picture to a screen reader, read as its label: the chips inside are only drawn.
    <div
      className="captured-tray"
      data-side={side}
      // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an <img> cannot hold them
      role="img"
      aria-label={
        losses
          ? t('leisure.losses', {
              side: sideName(locale, opposite(side)),
              n: total,
            })
          : tn('tray.label', total, { side: sideName(locale, side) })
      }
    >
      {groups.map(({ piece, count }) => {
        const landed = shown(piece.kind, count);
        return (
          <span
            className={`capture-chip ${piece.side}`}
            key={`${piece.kind}-${count}`}
            data-kind={piece.kind}
            // Counted as it is taken, without the drop the chip makes on its own.
            data-pending={landed < count || undefined}
            data-arriving={landed < 1 || undefined}
            title={t('tray.piece', {
              piece: pieceName(locale, piece),
              n: count,
            })}
          >
            <span className="mini-piece">{label(piece)}</span>
            {landed > 1 && <small>×{landed}</small>}
          </span>
        );
      })}
    </div>
  );
}
