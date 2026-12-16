import { useEffect, useState, type CSSProperties } from 'react';
import { pieceName, sidePieceName } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import type { LeisureGame } from '@/lib/leisure';
import { BoardLines } from './chess-board';
import { leisureBack } from './lobby-art';

function BanqiLines({ wide }: { wide: boolean }) {
  const x = wide ? 28 : 29,
    y = wide ? 29 : 28,
    w = wide ? 944 : 472,
    h = wide ? 472 : 944;
  return (
    <svg
      className="board-lines"
      aria-hidden="true"
      viewBox={wide ? '0 0 1000 530' : '0 0 530 1000'}
    >
      <g fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect
          x={x - 4}
          y={y - 4}
          width={w + 8}
          height={h + 8}
          strokeWidth="1.2"
        />
        {Array.from({ length: w / 118 + 1 }, (_, i) => (
          <path key={'v' + i} d={`M${x + i * 118} ${y}v${h}`} />
        ))}
        {Array.from({ length: h / 118 + 1 }, (_, i) => (
          <path key={'h' + i} d={`M${x} ${y + i * 118}h${w}`} />
        ))}
      </g>
    </svg>
  );
}

export function useWideBoard() {
  const [query] = useState(() => window.matchMedia('(orientation: landscape)'));
  const [wide, setWide] = useState(query.matches);
  useEffect(() => {
    const update = () => setWide(query.matches);
    update();
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', update);
      return () => query.removeEventListener('change', update);
    }
    // Older WebViews only expose the legacy MediaQueryList API.
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [query]);
  return wide;
}

// Rotate the same four-by-eight board clockwise. Only the projection changes.
function point(i: number, flip: boolean, wide: boolean) {
  if (!flip) return { row: Math.floor(i / 9), col: i % 9 };
  const x = i % 4,
    y = Math.floor(i / 4);
  return wide ? { row: x, col: 7 - y } : { row: y, col: x };
}

export default function LeisureBoard({
  position,
  last,
  wide,
  locked,
  selected,
  targets,
  onPoint,
}: Pick<LeisureGame, 'position' | 'last'> & {
  wide: boolean;
  locked: boolean;
  selected: number | null;
  targets: number[];
  onPoint: (index: number) => void;
}) {
  const { t, locale } = useLocale();
  const { mode, turn, board, down } = position;
  const flip = mode === 'flip';
  const step = flip ? 118 : 97;
  const [width, height, x, y] = !flip
    ? [930, 1000, 77, 63.5]
    : wide
      ? [1000, 530, 87, 88]
      : [530, 1000, 88, 87];
  const source = last && point(last.from, flip, wide);
  return (
    <fieldset
      className="leisure-board"
      aria-label={t(flip ? 'lobby.flip' : 'lobby.hidden')}
    >
      {flip ? <BanqiLines wide={wide} /> : <BoardLines />}
      {board.map((piece, i) => {
        const { row, col } = point(i, flip, wide);
        const active = selected === i;
        const reachable = targets.includes(i);
        const canChoose = (flip && down[i]) || (piece && piece.side === turn);
        const landing = last?.to === i;
        const moving = landing && source && last.from !== i;
        const hidden = down[i];
        const what = piece
          ? hidden
            ? t('leisure.at', { piece: sidePieceName(locale, piece) })
            : sidePieceName(locale, piece)
          : t(hidden ? 'leisure.down' : 'board.empty');
        const style: CSSProperties = {
          left: ((x + col * step) / width) * 100 + '%',
          top: ((y + row * step) / height) * 100 + '%',
          width: (step / width) * 100 + '%',
          height: (step / height) * 100 + '%',
        };
        const origin = moving
          ? ({
              '--travel-x': (source.col - col) * 100 + '%',
              '--travel-y': (source.row - row) * 100 + '%',
            } as CSSProperties)
          : undefined;
        return (
          <button
            type="button"
            key={i}
            style={style}
            className="leisure-point"
            data-square={i}
            data-down={hidden || undefined}
            data-target={reachable || undefined}
            data-landing={landing || undefined}
            data-origin={(last?.from === i && !landing) || undefined}
            aria-label={t('board.square', {
              row: row + 1,
              col: col + 1,
              what,
              move: reachable ? t('board.reachable') : '',
            })}
            aria-pressed={active}
            disabled={locked || !(canChoose || reachable)}
            onClick={() => onPoint(i)}
          >
            {(hidden || piece) && (
              <span
                key={landing ? last.from : -1}
                className="leisure-stone"
                data-travel={moving || undefined}
                data-turn={(landing && last.revealed) || undefined}
                style={origin}
                aria-hidden="true"
              >
                {(hidden || (landing && last.revealed)) && (
                  <img src={leisureBack} alt="" draggable={false} />
                )}
                {!hidden && piece && (
                  <span className={'leisure-face ' + piece.side}>
                    {pieceName('zh', piece)}
                  </span>
                )}
              </span>
            )}
          </button>
        );
      })}
    </fieldset>
  );
}
