import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { pieceName, sidePieceName } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import {
  leisureCheck,
  leisureKey,
  leisureThreat,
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
import { BoardLines, bolt, jolt } from './chess-board';
import BoardEffect, { CheckEdges } from './board-effect';
import {
  gameStep,
  STAMP_TIMING,
  stampDelay,
  type BoardEffect as Effect,
} from '@/lib/presentation';
import { leisureBack } from './lobby-art';
import { launchCapture } from './capture-flight';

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

/** The move a board on its own is playing (推演, 着法回看), as the table plays a live one:
 * `play` shows `next` from `previous`, and with no arguments drops what is moving. */
export function useLeisureMotion(effects: boolean) {
  const [motion, setMotion] = useState<ReturnType<typeof leisureMotion> | null>(
    null,
  );
  useEffect(() => {
    if (!motion) return;
    const end = setTimeout(() => setMotion(null), motion.duration);
    return () => clearTimeout(end);
  }, [motion]);
  const play = (previous?: LeisurePosition, last?: LeisureGame['last']) =>
    setMotion(
      previous &&
        last &&
        effects &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? leisureMotion(previous, last, null)
        : null,
    );
  return [motion, play] as const;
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

// The cover is carved wood; jade and lacquer sets paint their own (app/leisure.css).
function Back() {
  return (
    <span className="leisure-cover">
      <img src={leisureBack} alt="" draggable={false} />
    </span>
  );
}

/** A covered piece that was just taken, shown to both players: `delay` ms until the blow
 * that turns it over, or null where nothing moves and it is simply shown. */
export type LeisureTaken = {
  key: number;
  piece: Piece;
  at: number;
  delay: number | null;
};
/** How long a taken piece is held up after the blow (`leisure-trophy` in app/leisure.css). */
export const TAKEN_MS = 1900;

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
  effectLand = 0,
  pressure,
  taken,
  dealt = true,
  deal,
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
  /** When the move that brought `effect` lands, in ms from now; the stamp waits for it. */
  effectLand?: number;
  /** Draws a check as the main board does: lightning along the attack, the edges flushed. */
  pressure?: boolean;
  taken?: LeisureTaken | null;
  /** False while a set laid out ahead of time waits to be dealt. */
  dealt?: boolean;
  /** Whether this first position is a set being dealt. Left out, every first position is. */
  deal?: boolean;
  shower?: boolean;
}) {
  const { t, locale } = useLocale();
  const glow = `glow-${useId().replace(/[^a-z0-9]/gi, '')}`;
  const boardRef = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    if (effect?.kind === 'mate' || effect?.kind === 'check')
      jolt(
        boardRef.current,
        effect.kind === 'mate' ? 12 : 6,
        stampDelay(effectLand) + STAMP_TIMING.enterMs,
      );
  }, [effect, effectLand]);
  // Laid out unseen, the set is then drawn ahead while the two stamps still
  // show, each disc on its own layer: the deal itself only starts animations.
  const laid = !dealt && !preparing;
  useEffect(() => {
    const board = boardRef.current;
    if (!laid || !board) return;
    // After the second stamp has landed, while nothing else moves.
    let idle = 0;
    const timer = setTimeout(() => {
      const prime = () => board.setAttribute('data-primed', '');
      if (typeof requestIdleCallback === 'function')
        idle = requestIdleCallback(prime, { timeout: 300 });
      else prime();
    }, 450);
    return () => {
      clearTimeout(timer);
      if (idle) cancelIdleCallback(idle);
    };
  }, [laid]);
  // The board shown, as `gameStep` compares it: chat and presence hand over a copy of the
  // same board, whose `last` is another object, and that is no new step.
  const frame = { game: position.mode, key: leisureKey(position) };
  const [shown, setShown] = useState(frame);
  // A taken piece flies to its captor's tray from the blow (components/capture-flight.ts).
  // `flown` names the board whose taken piece went flying, so the board does not show it too.
  const [flown, setFlown] = useState<string | null>(null);
  // Another board: the same capture played again after a takeback flies, or is held up,
  // on its own.
  if (gameStep(shown, frame).kind !== 'same') {
    setShown(frame);
    setFlown(null);
  }
  const boardKey = shown.key;
  const flights = useRef(new Set<() => void>());
  useLayoutEffect(() => {
    const captured = last?.captured;
    const square = boardRef.current?.querySelector<HTMLElement>(
      `.leisure-point[data-square="${last?.to}"]`,
    );
    if (!motion || !captured || !square) return;
    const box = square.getBoundingClientRect();
    const cancel = launchCapture({
      piece: captured,
      // The face sits where app/leisure.css puts .leisure-face in its square.
      from: new DOMRect(
        box.left + box.width * 0.08,
        box.top + box.height * 0.05,
        box.width * 0.84,
        box.width * 0.84,
      ),
      delay: motion.impact,
      hidden: !!last.tookHidden,
      back: 'cover',
      font: box.width * 0.64 + 'px',
      letter: pieceName('zh', captured),
      attacker: square.querySelector(
        '.leisure-stone[data-travel] > .leisure-disc',
      ),
    });
    if (!cancel) return;
    flights.current.add(cancel);
    setFlown(boardKey);
    // The move's own animation ending does not stop the flight.
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- once per move
  }, [motion]);
  // A board that changes without a move (a takeback, a reconnect) drops what is in the air.
  // Chat and presence hand over the same board again, which leaves it flying.
  useLayoutEffect(() => {
    if (motion) return;
    for (const cancel of flights.current) cancel();
    flights.current.clear();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only a new board
  }, [shown]);
  useEffect(() => {
    const current = flights.current;
    return () => current.forEach((cancel) => cancel());
  }, []);
  const flying = !!last?.captured && flown === boardKey;
  const { mode, turn, board, down } = position;
  const squares = preparing ? [] : board;
  // The same test as the ring on the general: nothing shows before the piece has landed
  // and turned over.
  const threat = pressure && !motion ? leisureThreat(position) : null;
  // As on the main board, only a move just played strikes: not a take-back into check, nor
  // the table drawn again after 推演 or 着法回看.
  const [played, setPlayed] = useState<string | null>(null);
  if (motion && played !== boardKey) setPlayed(boardKey);
  const struck = played === boardKey;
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
      data-waiting={!dealt || undefined}
      aria-hidden={!dealt || undefined}
      aria-label={t(flip ? 'lobby.flip' : 'lobby.hidden')}
    >
      {flip ? <BanqiLines wide={wide} /> : <BoardLines />}
      {source && end && motion?.travel ? (
        // Keyed by the board, as what a move leaves on its square is: stepping on quickly
        // in 着法回看, the next move starts before this one is over.
        <svg
          key={`trail:${boardKey}`}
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
            data-deal={(deal ?? !last) || undefined}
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
            {flight &&
              last?.captured &&
              (flying || !(taken && last.tookHidden)) && (
                <span
                  key={`taken:${boardKey}`}
                  className="leisure-stone leisure-taken"
                  data-flown={flying || undefined}
                  aria-hidden="true"
                >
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
                      <span className="leisure-roll" data-side={piece.side}>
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
                <span
                  key={`burst:${boardKey}`}
                  className="leisure-burst"
                  aria-hidden="true"
                >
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
                <i
                  key={`ripple:${boardKey}`}
                  className="land-ripple"
                  aria-hidden="true"
                />
              ))}
          </button>
        );
      })}
      {taken &&
        !flying &&
        (() => {
          // Held up on the side of the square with more board, its name beyond it.
          const { row, col } = project(taken.at);
          return (
            <span
              key={taken.key}
              className="leisure-trophy"
              data-low={row < 2 || undefined}
              data-edge={col < 2 ? 'start' : col > 6 ? 'end' : undefined}
              data-still={taken.delay === null || undefined}
              style={
                {
                  left: ((x + col * step) / width) * 100 + '%',
                  top: ((y + row * step) / height) * 100 + '%',
                  width: (step / width) * 100 + '%',
                  height: (step / height) * 100 + '%',
                  '--impact-delay': (taken.delay ?? 0) + 'ms',
                  '--travel-time': (taken.delay ?? 0) + 'ms',
                  '--roll-time': '420ms',
                } as CSSProperties
              }
              aria-hidden="true"
            >
              <span className="leisure-stone">
                <span className="leisure-disc">
                  {taken.delay === null ? (
                    <Face piece={taken.piece} />
                  ) : (
                    <span className="leisure-roll">
                      {rim}
                      <span className="leisure-wood">
                        <Back />
                      </span>
                      <Face piece={taken.piece} />
                    </span>
                  )}
                </span>
              </span>
              <b>
                {t('leisure.took', {
                  piece: sidePieceName(locale, taken.piece),
                })}
              </b>
            </span>
          );
        })()}
      {threat && (
        // Check, as on the main board: lightning cracks from each attacker to the general
        // and leaves a marching thread while the check stands, and the edges beat red.
        <svg
          key={`check:${threat.king}:${threat.from.join()}`}
          className="check-lines"
          data-still={!struck || undefined}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <filter id={glow} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="6" />
            </filter>
          </defs>
          {threat.from.map((from) => {
            const a = project(from),
              b = project(threat.king),
              x1 = x + a.col * step,
              y1 = y + a.row * step,
              x2 = x + b.col * step,
              y2 = y + b.row * step,
              d = bolt(x1, y1, x2, y2);
            return (
              <g key={from}>
                <line
                  className="check-thread"
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  pathLength={1}
                />
                {struck && (
                  <>
                    <path
                      className="check-bolt umbra"
                      d={d}
                      pathLength={1}
                      filter={`url(#${glow})`}
                    />
                    <path
                      className="check-bolt halo"
                      d={d}
                      pathLength={1}
                      filter={`url(#${glow})`}
                    />
                    <path className="check-bolt core" d={d} pathLength={1} />
                  </>
                )}
              </g>
            );
          })}
        </svg>
      )}
      <CheckEdges
        id={threat ? `${threat.king}:${threat.from.join()}` : null}
        struck={struck}
      />
      <BoardEffect effect={effect ?? null} landMs={effectLand} />
    </fieldset>
  );
}
