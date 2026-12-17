import { capturedBy } from '@/lib/presentation';
import { pieceName, sideName } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { label, opposite, type Board, type Side } from '@/lib/xiangqi';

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
  const groups = capturedBy(board, side, start);
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  return (
    // One picture to a screen reader, read as its label: the chips inside are only drawn.
    <div
      className="captured-tray"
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
      {groups.map(({ piece, count }) => (
        <span
          className={`capture-chip ${piece.side}`}
          key={`${piece.kind}-${count}`}
          title={t('tray.piece', {
            piece: pieceName(locale, piece),
            n: count,
          })}
        >
          <span className="mini-piece">{label(piece)}</span>
          {count > 1 && <small>×{count}</small>}
        </span>
      ))}
    </div>
  );
}
