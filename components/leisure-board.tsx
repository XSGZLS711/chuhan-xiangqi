import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { pieceName, sidePieceName } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import {
  leisureCheck,
  type LeisureGame,
  type LeisurePosition,
} from '@/lib/leisure';
import {
  cannonScreen,
  dealDelay,
  gallopLeg,
  moveStyle,
  pieceMotion,
} from '@/lib/motion';
import BoardFx from './board-fx';
import type { Piece, Side } from '@/lib/xiangqi';
import { BoardLines, jolt } from './chess-board';
import BoardEffect from './board-effect';
import { STAMP_TIMING, type BoardEffect as Effect } from '@/lib/presentation';
import { leisureBack } from './lobby-art';

export function BanqiLines({ wide }: { wide: boolean }) {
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

// Use the role on the public board before the move. A piece travelling
// from a cannon square must not announce that it will turn into a horse.
export function leisureMotion(
  previous: LeisurePosition,
  last: NonNullable<LeisureGame['last']>,
  before: Side | null,
) {
  const { from, to, captured, revealed } = last;
  const flip = previous.mode === 'flip';
  const style = flip
    ? captured && previous.board[from]?.kind === 'c'
      ? 'leap'
      : 'glide'
    : moveStyle(previous.board, from, to);
  const timing = pieceMotion(!!captured, style);
  const travel = from === to ? 0 : timing.landMs;
  const roll = revealed ? (travel ? 360 : 440) : 0;
  const impact = travel || roll * 0.8;
  const duration = travel + (roll || timing.settleMs);
  const leg = style === 'gallop' ? gallopLeg(from, to) : null;
  const screen =
    !flip && style === 'leap' ? cannonScreen(previous.board, from, to) : null;
  return {
    previous,
    before,
    style,
    timing,
    leg,
    screen,
    travel,
    roll,
    impact,
    duration,
    pan: flip ? 0 : ((to % 9) - 4) * 0.1125,
  };
}

// The side of the turning disc is a continuous ring of narrow wooden facets.
const rim = (
  <span className="leisure-rim">
    {Array.from({ length: 24 }, (_, i) => (
      <i
        key={i}
        style={{
          transform: `rotateZ(${i * 15}deg) translateY(calc(-0.416 * var(--cell))) rotateX(90deg)`,
        }}
      />
    ))}
  </span>
);

function Face({ piece }: { piece: Piece }) {
  return (
    <span className={'leisure-face ' + piece.side}>
      <span>{pieceName('zh', piece)}</span>
    </span>
  );
}

function Back() {
  return <img src={leisureBack} alt="" draggable={false} />;
}

export default function LeisureBoard({
  position,
  last,
  motion,
  wide,
  locked,
  preparing,
  reverse,
  selected,
  targets,
  onPoint,
  effect,
  shower,
}: Pick<LeisureGame, 'position' | 'last'> & {
  motion: ReturnType<typeof leisureMotion> | null;
  wide: boolean;
  locked: boolean;
  preparing?: boolean;
  reverse?: boolean;
  selected: number | null;
  targets: number[];
  onPoint: (index: number) => void;
  effect?: Effect | null;
  shower?: boolean;
}) {
  const { t, locale } = useLocale();
  const boardRef = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    if (effect?.kind === 'mate')
      jolt(boardRef.current, 12, STAMP_TIMING.delayMs + STAMP_TIMING.enterMs);
  }, [effect]);
  const { mode, turn, board, down } = position;
  const squares = preparing ? [] : board;
  const flip = mode === 'flip';
  const step = flip ? 118 : 97;
  const [width, height, x, y] = !flip
    ? [930, 1000, 77, 63.5]
    : wide
      ? [1000, 530, 87, 88]
      : [530, 1000, 88, 87];
  const project = (square: number) =>
    point(reverse && !flip ? 89 - square : square, flip, wide);
  const source = last && project(last.from);
  const end = last && project(last.to);
  const leg = motion?.leg != null ? project(motion.leg) : null;
  const coords = (p: { col: number; row: number }) =>
    `${x + p.col * step} ${y + p.row * step}`;
  const ink =
    last?.captured && motion && end
      ? {
          key: last.from + '-' + last.to,
          x: (x + end.col * step) / width,
          y: (y + end.row * step) / height,
          delay: motion.impact,
          side: last.captured.side,
          heavy: motion.style === 'leap' || last.captured.kind === 'r',
        }
      : null;
  return (
    <fieldset
      ref={boardRef}
      className="leisure-board"
      aria-label={t(flip ? 'lobby.flip' : 'lobby.hidden')}
    >
      {flip ? <BanqiLines wide={wide} /> : <BoardLines />}
      {source && end && motion?.travel ? (
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${width} ${height}`}
          className={`move-trail trail-${motion.style}`}
          style={
            {
              '--slide': motion.timing.slideMs + 'ms',
              '--land': motion.travel + 'ms',
            } as CSSProperties
          }
        >
          <path
            d={`M${coords(source)} ${leg ? 'L' + coords(leg) : ''} L${coords(end)}`}
            fill="none"
            stroke="currentColor"
            pathLength={1}
          />
        </svg>
      ) : null}
      {last && (
        <BoardFx
          ink={ink}
          celebrate={
            effect && shower
              ? {
                  key: effect.id,
                  side: effect.side,
                  mate: effect.kind === 'mate',
                }
              : null
          }
        />
      )}
      {squares.map((piece, i) => {
        const { row, col } = project(i);
        const active = selected === i;
        const reachable = targets.includes(i);
        const canChoose = (flip && down[i]) || (piece && piece.side === turn);
        const landing = last?.to === i;
        const flight = landing ? motion : null;
        const hidden = down[i];
        const what = flight?.roll
          ? t('leisure.down')
          : piece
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
        if (!last)
          Object.assign(style, {
            '--deal': (flip ? (row + col) * 24 : dealDelay(i)) + 'ms',
          });
        if (flight && source) {
          const dx = col - source.col,
            dy = row - source.row;
          const length = Math.hypot(dx, dy) || 1;
          const { slideMs, hoverMs, dropMs, settleMs } = flight.timing;
          Object.assign(style, {
            '--travel-x': -dx * 100 + '%',
            '--travel-y': -dy * 100 + '%',
            '--leg-x': leg && (leg.col - col) * 100 + '%',
            '--leg-y': leg && (leg.row - row) * 100 + '%',
            '--lean-x': -dy / length,
            '--lean-y': dx / length,
            '--slide': slideMs + 'ms',
            '--hover': hoverMs + 'ms',
            '--drop': dropMs + 'ms',
            '--settle': settleMs + 'ms',
            '--impact-delay': flight.impact + 'ms',
            '--travel-time': flight.travel + 'ms',
            '--roll-time': flight.roll + 'ms',
          });
        }
        return (
          <button
            type="button"
            key={i}
            style={style}
            className="leisure-point"
            data-square={i}
            data-down={hidden || undefined}
            data-deal={!last || undefined}
            data-vaulted={motion?.screen === i || undefined}
            data-danger={
              (!motion &&
                piece?.kind === 'k' &&
                (piece.side === turn || position.takeGeneralFrom !== null) &&
                leisureCheck(position, piece.side)) ||
              undefined
            }
            data-target={reachable || undefined}
            data-victim={(reachable && !!piece) || undefined}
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
            {flight && last?.captured && (
              <span className="leisure-stone leisure-taken" aria-hidden="true">
                {last.tookHidden ? <Back /> : <Face piece={last.captured} />}
              </span>
            )}
            {(hidden || piece) && (
              <span
                key={landing ? last.from : -1}
                className="leisure-stone"
                data-travel={flight?.travel ? flight.style : undefined}
                data-turn={flight?.roll || undefined}
                aria-hidden="true"
              >
                <span className="leisure-disc">
                  {hidden ? (
                    <Back />
                  ) : (
                    piece &&
                    (flight?.roll ? (
                      <span className="leisure-roll">
                        {rim}
                        <span className="leisure-wood">
                          <Back />
                        </span>
                        <Face piece={piece} />
                      </span>
                    ) : (
                      <Face piece={piece} />
                    ))
                  )}
                </span>
              </span>
            )}
            {flight &&
              (last?.captured ? (
                <span className="leisure-burst" aria-hidden="true">
                  <i className="capture-impact" />
                  {Array.from({ length: 8 }, (_, n) => (
                    <i
                      key={n}
                      className="capture-shard"
                      style={{ '--a': n * 45 + 22 + 'deg' } as CSSProperties}
                    />
                  ))}
                </span>
              ) : (
                <i className="land-ripple" aria-hidden="true" />
              ))}
          </button>
        );
      })}
      {effect && <BoardEffect effect={effect} />}
    </fieldset>
  );
}
