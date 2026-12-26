'use client';
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  Board,
  hasLegalMove,
  initialBoard,
  label,
  legalTargets,
  Side,
  type Piece,
} from '@/lib/xiangqi';
import { sidePieceName } from '@/lib/i18n';
import { launchCapture } from './capture-flight';
import { useLocale } from '@/lib/use-locale';
import {
  boardSignature,
  boardTransition,
  checkLines,
  gameStep,
  STAMP_TIMING,
  stampDelay,
  tapSquare,
  type BoardEffect as Effect,
} from '@/lib/presentation';
import BoardEffect, { CheckEdges } from '@/components/board-effect';
import BoardFx, {
  type Celebration,
  type InkSplash,
} from '@/components/board-fx';
import PatternReveal, { revealLife } from '@/components/pattern-reveal';
import { movePattern, type PatternHit } from '@/lib/patterns';
import {
  cannonScreen,
  dealDelay,
  gallopLeg,
  moveStyle,
  PIECE_MOTION,
  pieceMotion,
  type MoveStyle,
} from '@/lib/motion';

type Frame = {
  sig: string;
  board: Board;
  context: string;
  flipped: boolean;
  /** The piece that just travelled, with its timing in ms. */
  move: {
    id: string;
    key: string;
    from: number;
    to: number;
    style: MoveStyle;
    /** The horse's leg point, or the piece a capturing cannon vaults. */
    leg: number | null;
    screen: number | null;
    timing: ReturnType<typeof pieceMotion>;
    /** Axis the piece tips about as it is set down, leading edge first. */
    lean: { x: number; y: number };
  } | null;
  /** A fresh set laid out on the opening position: the pieces are dealt onto the board. */
  deal: boolean;
  /** A classic opening or mate the last move completed, named on the board after `delay`. */
  pattern: {
    hit: PatternHit;
    key: string;
    delay: number;
  } | null;
  /** The move that brought this board gave the check it shows: only then does it strike. */
  given: boolean;
  /** The stamp up when this board came, which belongs to an earlier one. */
  stamp: string | null;
  /** Restored by an undo; fades back in once the mover has left its square. */
  revived: string | null;
  ghost: {
    piece: Piece;
    at: number;
    key: string;
    delay: number;
    life: number;
    /** Angle of the cut through the taken piece, across the line of attack. */
    cut: number;
    heavy: boolean;
  } | null;
};
/** What each arrow key adds to the file and the rank. */
const ARROWS: Record<string, [number, number] | undefined> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const SHARDS = [0, 1, 2, 3, 4, 5, 6, 7];
const OPENING = boardSignature(initialBoard());
const reducedMotion = () =>
  typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The board takes a heavy blow: it is punched a little towards the viewer and shaken,
 * harder and longer the heavier the blow. Nothing moves for reduced motion. */
export function jolt(
  node: HTMLElement | null,
  strength: number,
  delay: number,
) {
  if (!node || typeof node.animate !== 'function' || reducedMotion()) return;
  const s = strength,
    punch = 1 + s / 650;
  node.animate(
    [
      { transform: 'none' },
      { transform: `translate(${-s}px, ${s * 0.7}px) scale(${punch})` },
      { transform: `translate(${s * 0.8}px, ${-s * 0.5}px)` },
      { transform: `translate(${-s * 0.5}px, ${s * 0.35}px)` },
      { transform: `translate(${s * 0.25}px, ${-s * 0.1}px)` },
      { transform: 'none' },
    ],
    { duration: 300 + s * 18, delay, easing: 'ease-out' },
  );
}
/** A piece set down after travelling tips its leading edge into the board first:
 * rotating about (−dy, dx) on screen sends that edge away from the viewer.
 */
function leanAxis(from: number, to: number, flipped: boolean) {
  const at = (n: number) => (flipped ? 89 - n : n);
  const dx = (at(to) % 9) - (at(from) % 9),
    dy = Math.floor(at(to) / 9) - Math.floor(at(from) / 9),
    length = Math.hypot(dx, dy) || 1;
  return { x: +(-dy / length).toFixed(3), y: +(dx / length).toFixed(3) };
}
/** The blade falls across the line of attack, a little off square, as a cut would. */
function cutAngle(from: number, to: number, flipped: boolean) {
  const at = (n: number) => (flipped ? 89 - n : n);
  const dx = (at(to) % 9) - (at(from) % 9),
    dy = Math.floor(at(to) / 9) - Math.floor(at(from) / 9);
  return Math.round((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 28);
}
/** A jagged line of light between two points, the same every time for the same pair. */
export function bolt(x1: number, y1: number, x2: number, y2: number) {
  const length = Math.hypot(x2 - x1, y2 - y1) || 1,
    nx = -(y2 - y1) / length,
    ny = (x2 - x1) / length,
    steps = Math.max(4, Math.round(length / 55)),
    points = [`${x1} ${y1}`];
  for (let i = 1; i < steps; i++) {
    const t = i / steps,
      swing =
        (i % 2 ? 1 : -1) *
        (9 + ((x1 * 7 + y2 * 3 + i * 13) % 13)) *
        Math.sqrt(Math.sin(Math.PI * t));
    points.push(
      `${(x1 + (x2 - x1) * t + nx * swing).toFixed(1)} ${(y1 + (y2 - y1) * t + ny * swing).toFixed(1)}`,
    );
  }
  points.push(`${x2} ${y2}`);
  return `M${points.join('L')}`;
}
/** A move drawn on the board: the engine's choice or the move actually played. `ghost` is the
 * piece it moves, drawn faintly on `from` when the board shows that point empty. */
export type BoardArrow = {
  from: number;
  to: number;
  tone: 'best' | 'played';
  ghost?: Piece | null;
};
/** A small label pinned to a square, such as a move rating or a hint ring. */
export type BoardMark = { at: number; text: string; tone: string };
const css = (vars: Record<string, string | number>) => vars as CSSProperties;

export default function ChessBoard({
  board,
  flipped = false,
  selected = null,
  targets = [],
  last,
  onSquare,
  mover = null,
  checkSide = null,
  effect = null,
  animationContext = 'live',
  faded,
  animate = true,
  deals = true,
  waiting = false,
  captureEffects = true,
  shower = true,
  arrows = [],
  marks = [],
  onDeal,
  onPattern,
}: {
  board: Board;
  flipped?: boolean;
  selected?: number | null;
  targets?: number[];
  last?: { from: number; to: number } | null;
  /** Absent on a board only to be looked at: the keyboard then passes it by. */
  onSquare?: (n: number) => void;
  /** The side the viewer may move now, whose pieces a tap just beside them picks up;
   *  null while taps play nothing, so the board scrolls the page like any other. */
  mover?: Side | null;
  checkSide?: Side | null;
  effect?: Effect | null;
  animationContext?: string;
  /** Squares whose piece is taken off before play, left as a shadow (让子). */
  faded?: number[];
  animate?: boolean;
  /** Whether a new set is dealt onto the board, rather than simply being there. */
  deals?: boolean;
  /** The set is laid out but not shown yet (a friend room between the second 准备 and the
   * deal): the pieces are drawn unseen, so that dealing them is only a change of style. */
  waiting?: boolean;
  captureEffects?: boolean;
  /** Whether the end of the game showers the board; the loser's board stays still. */
  shower?: boolean;
  arrows?: BoardArrow[];
  marks?: BoardMark[];
  /** Called when a new set is dealt onto the board, to sound the pieces landing. */
  onDeal?: () => void;
  /** Called when a move completes a classic opening, with the delay before it is named. */
  onPattern?: (hit: PatternHit, delayMs: number) => void;
}) {
  const signature = boardSignature(board);
  const { locale, t } = useLocale();
  const uid = useId().replace(/[^a-z0-9]/gi, ''),
    trail = `trail-${uid}`,
    glow = `glow-${uid}`;
  const boardRef = useRef<HTMLFieldSetElement>(null);
  // Where the finger came down, and when the last tap was taken (its click is then spent).
  const press = useRef<{ id: number; x: number; y: number } | null>(null);
  const tapped = useRef(0);
  const [frame, setFrame] = useState<Frame>({
    sig: signature,
    board,
    context: animationContext,
    flipped,
    deal: animate && deals && signature === OPENING,
    pattern: null,
    move: null,
    given: false,
    stamp: effect?.id ?? null,
    revived: null,
    ghost: null,
  });
  // Adjust only when the position really changes, before React paints it.
  // Polling hands us a fresh array every time, so identity is not enough: an
  // identical board must not cut a running capture animation short (`gameStep`).
  // Another context or orientation is another view, laid out afresh.
  const step = gameStep(
    { game: `${frame.context}:${frame.flipped}`, key: frame.sig },
    { game: `${animationContext}:${flipped}`, key: signature },
  );
  if (step.kind !== 'same') {
    const fresh = step.kind === 'new';
    const transition =
      animate && !fresh ? boardTransition(frame.board, board) : null;
    const style = transition
      ? moveStyle(frame.board, transition.from, transition.to)
      : 'glide';
    const timing = pieceMotion(!!transition?.captured, style);
    const delay = timing.landMs;
    // Undoing a move plays it backwards; that names nothing.
    const named =
      transition && !transition.revived
        ? movePattern(frame.board, transition.from, transition.to)
        : null;
    setFrame({
      sig: signature,
      board,
      context: animationContext,
      flipped,
      // Only a newly laid-out board is dealt; undoing back to the opening is not.
      deal: animate && deals && fresh && signature === OPENING,
      // An opening is written as the piece lands; a mate's figure is drawn with its stamp,
      // which carries the name.
      pattern:
        named && transition
          ? {
              hit: named,
              key: `${transition.piece.id}:${transition.from}:${transition.to}`,
              delay: named.kind === 'opening' ? delay + 80 : stampDelay(delay),
            }
          : null,
      move: transition
        ? {
            id: transition.piece.id,
            key: `${transition.piece.id}:${transition.from}:${transition.to}`,
            from: transition.from,
            to: transition.to,
            style,
            leg:
              style === 'gallop'
                ? gallopLeg(transition.from, transition.to)
                : null,
            screen:
              style === 'leap'
                ? cannonScreen(frame.board, transition.from, transition.to)
                : null,
            timing,
            lean: leanAxis(transition.from, transition.to, flipped),
          }
        : null,
      // An undone move leaves the side that made it to move, or brings back a taken piece:
      // neither reads as the other side giving check.
      given:
        !!checkSide &&
        !!transition &&
        !transition.revived &&
        transition.piece.side !== checkSide,
      stamp: effect?.id ?? null,
      revived: transition?.revived?.id ?? null,
      ghost: transition?.captured
        ? {
            piece: transition.captured,
            at: transition.to,
            key: `${transition.piece.id}:${transition.from}:${transition.to}`,
            delay,
            life: delay + 950,
            cut: cutAngle(transition.from, transition.to, flipped),
            heavy: style === 'leap' || transition.captured.kind === 'r',
          }
        : null,
    });
  }
  // A check that came in one snapshot with the player's own move shows no single step; its
  // stamp, a moment later, says it is new.
  if (
    step.kind === 'same' &&
    !frame.given &&
    checkSide &&
    effect?.kind === 'check' &&
    effect.id !== frame.stamp
  )
    setFrame({ ...frame, given: true });
  const move = frame.move;
  useEffect(() => {
    if (!move) return;
    // Fallback for reduced motion, where CSS emits no animationend event.
    const timer = setTimeout(
      () =>
        setFrame((current) =>
          current.move === move ? { ...current, move: null } : current,
        ),
      move.timing.durationMs + 50,
    );
    return () => clearTimeout(timer);
  }, [move]);
  const shake = useEffectEvent((strength: number, delay: number) => {
    if (captureEffects) jolt(boardRef.current, strength, delay);
  });
  // A chariot's rush lands with a thud even when it takes nothing (a capture shakes on its own).
  const onLand = useEffectEvent((landing: NonNullable<Frame['move']>) => {
    if (landing.style === 'charge' && !frame.ghost)
      shake(2.5, landing.timing.landMs);
  });
  useEffect(() => {
    if (move) onLand(move);
  }, [move]);
  const ghost = frame.ghost;
  // The taken piece is knocked into its captor's tray when the seats show one
  // (components/capture-flight.ts); without one it splits in two where it stood.
  const [flown, setFlown] = useState<Frame['ghost']>(null);
  const flights = useRef(new Set<() => void>());
  const ghostRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const whole = ghostRef.current;
    if (!ghost || !whole) return;
    const cancel = launchCapture({
      piece: ghost.piece,
      from: whole.getBoundingClientRect(),
      delay: ghost.delay,
      back: 'plain',
      font: getComputedStyle(whole).fontSize,
      attacker: boardRef.current?.querySelector(
        '.piece-position.moving > .piece',
      ),
    });
    if (!cancel) return;
    flights.current.add(cancel);
    setFlown(ghost);
  }, [ghost]);
  // A board that changes other than by a move forward (a takeback of one or two moves,
  // a jump, another game) drops what is in the air.
  const forward = !!frame.move && !frame.revived;
  useLayoutEffect(() => {
    if (forward) return;
    for (const cancel of flights.current) cancel();
    flights.current.clear();
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- only a new board
  }, [frame.sig]);
  useLayoutEffect(() => {
    const current = flights.current;
    return () => {
      for (const cancel of current) cancel();
      current.clear();
    };
  }, [frame.context]);
  const flying = !!ghost && flown === ghost;
  useEffect(() => {
    if (!ghost) return;
    shake(ghost.heavy ? 8 : 4, ghost.delay);
    const timer = setTimeout(
      () =>
        setFrame((current) =>
          current.ghost === ghost ? { ...current, ghost: null } : current,
        ),
      ghost.life,
    );
    return () => clearTimeout(timer);
  }, [ghost]);
  // The mark and splinters of the blow. They belong over the attacker from the start, while
  // the piece they fly from waits under it.
  const blow = ghost && (
    <>
      <i className="capture-impact" />
      {SHARDS.map((i) => (
        <i
          key={i}
          className="capture-shard"
          style={css({ '--a': `${i * 45 + 22}deg`, '--i': i })}
        />
      ))}
    </>
  );
  const pattern = frame.pattern;
  // A named mate speaks through its stamp; only an opening has a sound of its own.
  const announcePattern = useEffectEvent((hit: PatternHit, delay: number) => {
    if (captureEffects && hit.kind === 'opening') onPattern?.(hit, delay);
  });
  useEffect(() => {
    if (!pattern) return;
    announcePattern(pattern.hit, pattern.delay);
    const timer = setTimeout(
      () =>
        setFrame((current) =>
          current.pattern === pattern ? { ...current, pattern: null } : current,
        ),
      pattern.delay + revealLife(pattern.hit.kind),
    );
    return () => clearTimeout(timer);
  }, [pattern]);
  const deal = frame.deal && !waiting;
  const announceDeal = useEffectEvent(() => onDeal?.());
  useEffect(() => {
    if (!deal) return;
    announceDeal();
    const timer = setTimeout(
      () => setFrame((current) => ({ ...current, deal: false })),
      dealDelay(0) + 700,
    );
    return () => clearTimeout(timer);
  }, [deal]);
  const lines = useMemo(
    () => (checkSide ? checkLines(board, checkSide) : null),
    [board, checkSide],
  );
  // Only looked for while in check: finding no legal move is the costly part.
  const mated = useMemo(
    () => !!lines && !!checkSide && !hasLegalMove(board, checkSide),
    [lines, board, checkSide],
  );
  const landMs = frame.move?.timing.landMs ?? 0;
  // A new check (not a re-sent copy of the same position) jolts the board once, as its
  // stamp hits; a mate's stamp shakes it harder below.
  // Only a check just given strikes. One the board opens on, or goes back to (a take-back,
  // the result, the review), is shown by its thread and the beating edges alone.
  const struck = !!lines && frame.given;
  const checkKey = struck ? `${signature}:${checkSide}` : null;
  const onCheck = useEffectEvent(() => {
    if (!mated) shake(6, stampDelay(landMs) + STAMP_TIMING.enterMs);
  });
  useEffect(() => {
    if (checkKey) onCheck();
  }, [checkKey]);
  const effectId = effect?.id;
  const onStamp = useEffectEvent(() => {
    if (effect?.kind === 'mate')
      shake(12, stampDelay(landMs) + STAMP_TIMING.enterMs);
  });
  useEffect(() => {
    if (effectId) onStamp();
  }, [effectId]);
  const view = (n: number) => (flipped ? 89 - n : n);
  const point = (n: number) => {
    const v = view(n);
    return [50 + (v % 9) * 100, 50 + Math.floor(v / 9) * 100];
  };
  const position = (n: number) => {
    const pos = view(n);
    return {
      left: `${(((pos % 9) + 0.5) / 9) * 100}%`,
      top: `${((Math.floor(pos / 9) + 0.5) / 10) * 100}%`,
    };
  };
  /** The board's edges a point sits on, as the viewer sees it: its tap area reaches the frame. */
  const edges = (n: number) => {
    const v = view(n);
    return [
      v < 9 && 'edge-top',
      v >= 81 && 'edge-bottom',
      v % 9 === 0 && 'edge-left',
      v % 9 === 8 && 'edge-right',
    ]
      .filter(Boolean)
      .join(' ');
  };
  /** Offset from one square to another in files and ranks, as the viewer sees them. */
  const offset = (from: number, to: number) => ({
    x: (view(from) % 9) - (view(to) % 9),
    y: Math.floor(view(from) / 9) - Math.floor(view(to) / 9),
  });
  // The legal moves of the lifted piece, shown or not: a near miss is caught either way.
  const reachable = useMemo(
    () => (selected === null ? [] : legalTargets(board, selected)),
    [board, selected],
  );
  // A fingertip covers more than a point: a tap goes to the nearest one, or to what it
  // only just missed (see tapSquare).
  const tapAt = (clientX: number, clientY: number) => {
    const box = boardRef.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return null;
    return tapSquare(
      board,
      {
        x: ((clientX - box.left) / box.width) * 9 - 0.5,
        y: ((clientY - box.top) / box.height) * 10 - 0.5,
      },
      selected,
      reachable,
      flipped,
      mover,
    );
  };
  // A tap is taken where the finger came down, when it lifts. While a side may move, the
  // board keeps the browser from claiming the touch for a scroll (.taking-taps), which
  // otherwise cancels a tap whose finger drifts a few pixels; a drag of more than a
  // square is no tap.
  const pointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    press.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const pointerUp = (event: PointerEvent<HTMLButtonElement>, n: number) => {
    const down = press.current;
    press.current = null;
    if (down?.id !== event.pointerId) return;
    tapped.current = event.timeStamp;
    const cell = (boardRef.current?.clientWidth ?? 0) / 9;
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) <= cell)
      onSquare?.(tapAt(down.x, down.y) ?? n);
  };
  // For the keyboard the board is one Tab stop; the arrows go from point to point, as the
  // viewer sees them, and Enter or Space plays. It is entered where it was left, first at
  // the viewer's own general.
  const [visited, setVisited] = useState<number | null>(null);
  const stop = visited ?? view(85);
  const keyDown = (event: KeyboardEvent<HTMLButtonElement>, n: number) => {
    const by = ARROWS[event.key];
    if (!by || !onSquare) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    event.preventDefault();
    const at = view(n),
      col = (at % 9) + by[0],
      row = Math.floor(at / 9) + by[1];
    if (col < 0 || col > 8 || row < 0 || row > 9) return;
    boardRef.current
      ?.querySelectorAll<HTMLElement>('.intersection')
      [view(row * 9 + col)]?.focus();
  };
  const ink: InkSplash | null =
    ghost && captureEffects
      ? {
          key: ghost.key,
          x: ((view(ghost.at) % 9) + 0.5) / 9,
          y: (Math.floor(view(ghost.at) / 9) + 0.5) / 10,
          delay: ghost.delay,
          side: ghost.piece.side,
          heavy: ghost.heavy,
        }
      : null;
  const celebrate: Celebration | null =
    effect && (effect.kind === 'mate' || effect.kind === 'result')
      ? { key: effect.id, side: effect.side, mate: effect.kind === 'mate' }
      : null;
  const king = lines?.king ?? -1;
  return (
    <div className={`board-frame ${effect ? `fx-${effect.kind}` : ''}`}>
      <fieldset
        ref={boardRef}
        className={`chess-board ${captureEffects ? '' : 'tactics-off'} ${mated ? 'mated' : ''} ${mover ? 'taking-taps' : ''}`}
        aria-label={t('board.label')}
        style={css({
          '--slide': `${PIECE_MOTION.slideMs}ms`,
          // The landing halo waits for the drop; jumps without a move show it at once.
          '--land': `${landMs}ms`,
          '--selection-lift': `${PIECE_MOTION.selectionMs}ms`,
        })}
      >
        <BoardLines />
        {mated && <i className="mate-dusk" aria-hidden="true" />}
        {Array.from({ length: 90 }, (_, n) => {
          const p = board[n],
            possible = targets.includes(n);
          return (
            <button
              key={n}
              tabIndex={onSquare && n === stop ? 0 : -1}
              onFocus={() => setVisited(n)}
              onKeyDown={(event) => keyDown(event, n)}
              onPointerDown={pointerDown}
              onPointerUp={(event) => pointerUp(event, n)}
              onPointerCancel={() => (press.current = null)}
              // A key press names its square; a click the pointer already played is
              // spent, and one with no pointer before it is placed where it landed.
              onClick={(event) => {
                if (event.detail === 0) onSquare?.(n);
                else if (event.timeStamp - tapped.current > 600)
                  onSquare?.(tapAt(event.clientX, event.clientY) ?? n);
              }}
              style={position(n)}
              className={`intersection ${edges(n)} ${selected === n ? 'selected' : ''} ${possible ? 'legal-target' : ''} ${last?.to === n ? 'last-to' : ''} ${last?.from === n ? 'last-from' : ''}`}
              aria-label={t('board.square', {
                row: Math.floor(n / 9) + 1,
                col: (n % 9) + 1,
                what:
                  p && !faded?.includes(n)
                    ? sidePieceName(locale, p)
                    : t('board.empty'),
                move: possible ? t('board.reachable') : '',
              })}
              aria-pressed={selected === n}
            >
              <i className="tap-area" aria-hidden="true" />
              {possible && (
                // Markers open outwards from the lifted piece, nearest first.
                <span
                  className={p ? 'capture-target' : 'move-dot'}
                  style={
                    selected === null
                      ? undefined
                      : css({
                          '--reach': Math.max(
                            Math.abs(
                              Math.floor(n / 9) - Math.floor(selected / 9),
                            ),
                            Math.abs((n % 9) - (selected % 9)),
                          ),
                        })
                  }
                />
              )}
            </button>
          );
        })}
        {lines &&
          captureEffects && (
            // Check: lightning cracks from each attacker to the general, then leaves a
            // marching thread along the line of attack for as long as the check stands.
            <svg
              key={`check:${signature}`}
              className="check-lines"
              data-still={!struck || undefined}
              viewBox="0 0 900 1000"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <filter id={glow} x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="6" />
                </filter>
              </defs>
              {lines.from.map((from) => {
                const [x1, y1] = point(from),
                  [x2, y2] = point(lines.king),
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
                        <path
                          className="check-bolt core"
                          d={d}
                          pathLength={1}
                        />
                      </>
                    )}
                  </g>
                );
              })}
            </svg>
          )}
        <CheckEdges
          id={lines && captureEffects ? signature : null}
          struck={struck}
          final={mated}
        />
        {frame.move && (
          <svg
            key={`trail:${frame.move.key}`}
            className={`move-trail trail-${frame.move.style}`}
            viewBox="0 0 900 1000"
            preserveAspectRatio="none"
            aria-hidden="true"
            style={css({ '--slide': `${frame.move.timing.slideMs}ms` })}
          >
            {(() => {
              const [x1, y1] = point(frame.move.from),
                [x2, y2] = point(frame.move.to),
                leg = frame.move.leg === null ? null : point(frame.move.leg),
                d =
                  frame.move.style === 'leap'
                    ? // The cannon's arc, drawn as the viewer sees it rise off the board.
                      `M${x1} ${y1}Q${(x1 + x2) / 2} ${(y1 + y2) / 2 - 150} ${x2} ${y2}`
                    : leg
                      ? `M${x1} ${y1}L${leg[0]} ${leg[1]}L${x2} ${y2}`
                      : `M${x1} ${y1}L${x2} ${y2}`;
              return (
                <>
                  <defs>
                    <linearGradient
                      id={trail}
                      gradientUnits="userSpaceOnUse"
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                    >
                      <stop offset="0" stopOpacity="0" />
                      <stop offset="1" stopOpacity="1" />
                    </linearGradient>
                  </defs>
                  <path d={d} pathLength={1} stroke={`url(#${trail})`} />
                  {frame.move.style === 'charge' &&
                    // Wind torn along the chariot's flanks.
                    [-1, 1].map((flank) => {
                      const length = Math.hypot(x2 - x1, y2 - y1) || 1,
                        nx = (-(y2 - y1) / length) * 30 * flank,
                        ny = ((x2 - x1) / length) * 30 * flank;
                      return (
                        <path
                          key={flank}
                          className="trail-wind"
                          d={d}
                          pathLength={1}
                          transform={`translate(${nx.toFixed(1)} ${ny.toFixed(1)})`}
                        />
                      );
                    })}
                </>
              );
            })()}
          </svg>
        )}
        <div
          className={`pieces-layer ${animate ? 'animate-pieces' : ''} ${deal ? 'dealing' : ''}`}
          key={`${animationContext}:${flipped}`}
          data-waiting={waiting || undefined}
          aria-hidden="true"
        >
          {board.map((p, n) => {
            if (!p) return null;
            const travel = frame.move,
              moved = travel?.id === p.id,
              revived = frame.revived === p.id,
              vaulted = travel?.screen === n,
              fallen = mated && n === king;
            const path =
              moved && travel && travel.style !== 'glide'
                ? (() => {
                    const from = offset(travel.from, travel.to),
                      leg =
                        travel.leg === null
                          ? from
                          : offset(travel.leg, travel.to);
                    return css({
                      '--fx': from.x,
                      '--fy': from.y,
                      '--lx': leg.x,
                      '--ly': leg.y,
                      '--slide': `${travel.timing.slideMs}ms`,
                    });
                  })()
                : {};
            return (
              <div
                key={p.id}
                data-piece-id={p.id}
                style={{
                  ...position(n),
                  ...(frame.deal
                    ? css({ '--deal': `${dealDelay(view(n))}ms` })
                    : {}),
                  ...(moved
                    ? css({
                        '--hover': `${travel?.timing.hoverMs}ms`,
                        '--drop': `${travel?.timing.dropMs}ms`,
                        '--settle': `${travel?.timing.settleMs}ms`,
                        '--lean-x': travel?.lean.x ?? 0,
                        '--lean-y': travel?.lean.y ?? 1,
                      })
                    : {}),
                  ...path,
                  ...(vaulted && travel
                    ? css({ '--vault': `${travel.timing.slideMs * 0.42}ms` })
                    : {}),
                }}
                className={`piece-position ${selected === n ? 'selected' : ''} ${last?.to === n ? 'latest-piece' : ''} ${faded?.includes(n) ? 'given-away' : ''} ${moved ? `moving travel-${travel?.style}` : ''} ${revived ? 'revived' : ''} ${vaulted ? 'vaulted' : ''} ${fallen ? 'fallen' : ''}`}
              >
                <span
                  key={moved ? travel?.key : 'idle'}
                  className={`piece ${p.side} ${p.kind === 'k' && checkSide === p.side ? 'checked' : ''}`}
                  onAnimationEnd={(event) => {
                    if (event.animationName === 'piece-settle')
                      setFrame((current) =>
                        current.move === move
                          ? { ...current, move: null }
                          : current,
                      );
                    if (event.animationName === 'piece-revive')
                      setFrame((current) =>
                        current.revived === p.id
                          ? { ...current, revived: null }
                          : current,
                      );
                  }}
                >
                  <span>{label(p)}</span>
                </span>
                {moved && !ghost && (
                  <i key={`ripple:${travel?.key}`} className="land-ripple" />
                )}
              </div>
            );
          })}
        </div>
        {ghost &&
          captureEffects && (
            // The taken piece waits under the attacker; at the blow a blade crosses it, it
            // falls apart in two halves along the cut, and splinters of wood fly.
            <div
              key={`ghost:${ghost.key}`}
              className={`capture-ghost piece-position ${ghost.heavy ? 'heavy' : ''}`}
              data-flown={flying || undefined}
              style={{
                ...position(ghost.at),
                ...css({
                  '--impact-delay': `${ghost.delay}ms`,
                  '--cut': `${ghost.cut}deg`,
                }),
              }}
              aria-hidden="true"
            >
              <span
                ref={ghostRef}
                className={`piece ghost-whole ${ghost.piece.side}`}
              >
                <span>{label(ghost.piece)}</span>
              </span>
              {!flying &&
                [0, 1].map((half) => (
                  <span key={half} className={`ghost-half half-${half}`}>
                    <span className={`piece ${ghost.piece.side}`}>
                      <span>{label(ghost.piece)}</span>
                    </span>
                  </span>
                ))}
              {!flying && <i className="capture-slash" />}
              {!flying && blow}
            </div>
          )}
        {ghost && flying && captureEffects && (
          <div
            key={`blow:${ghost.key}`}
            className={`capture-ghost blow piece-position ${ghost.heavy ? 'heavy' : ''}`}
            style={{
              ...position(ghost.at),
              ...css({ '--impact-delay': `${ghost.delay}ms` }),
            }}
            aria-hidden="true"
          >
            {blow}
          </div>
        )}
        {arrows.map(
          (arrow) =>
            arrow.ghost && (
              <div
                key={`arrow-ghost:${arrow.from}`}
                className="piece-position arrow-ghost"
                style={position(arrow.from)}
                aria-hidden="true"
              >
                <span className={`piece ${arrow.ghost.side}`}>
                  <span>{label(arrow.ghost)}</span>
                </span>
              </div>
            ),
        )}
        {arrows.length > 0 && (
          <svg
            className="board-arrows"
            viewBox="0 0 900 1000"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {arrows.map((arrow) => {
              const [x1, y1] = point(arrow.from),
                [x2, y2] = point(arrow.to),
                length = Math.hypot(x2 - x1, y2 - y1),
                ux = (x2 - x1) / length,
                uy = (y2 - y1) / length,
                // Stop short of the target so its piece stays readable.
                tipX = x2 - ux * 18,
                tipY = y2 - uy * 18,
                baseX = tipX - ux * 46,
                baseY = tipY - uy * 46,
                // From a ghost, start at its rim so the faint piece stays readable.
                rim = arrow.ghost ? 40 : 0,
                startX = x1 + ux * rim,
                startY = y1 + uy * rim;
              return (
                <g
                  key={`${arrow.tone}:${arrow.from}:${arrow.to}`}
                  className={`board-arrow ${arrow.tone}`}
                  data-from={arrow.from}
                >
                  <circle cx={startX} cy={startY} r={arrow.ghost ? 9 : 13} />
                  <line x1={startX} y1={startY} x2={baseX} y2={baseY} />
                  <path
                    d={`M${tipX} ${tipY}L${baseX - uy * 30} ${baseY + ux * 30}L${baseX + uy * 30} ${baseY - ux * 30}Z`}
                  />
                </g>
              );
            })}
          </svg>
        )}
        {marks.map((mark) => (
          <span
            key={`${mark.at}:${mark.tone}`}
            className={`board-mark ${mark.tone}`}
            style={position(mark.at)}
            aria-hidden="true"
          >
            {mark.text && <b>{mark.text}</b>}
          </span>
        ))}
        {pattern && captureEffects && (
          <PatternReveal
            key={`pattern:${pattern.key}`}
            hit={pattern.hit}
            delay={pattern.delay}
            flipped={flipped}
          />
        )}
        <BoardFx
          ink={ink}
          celebrate={captureEffects && shower ? celebrate : null}
        />
        <BoardEffect effect={effect} landMs={landMs} />
      </fieldset>
    </div>
  );
}

export function BoardLines() {
  return (
    <svg viewBox="0 0 900 1000" aria-hidden="true" className="board-lines">
      <g fill="none" stroke="currentColor" strokeWidth="1.8">
        <rect x="50" y="50" width="800" height="900" strokeWidth="3" />
        {Array.from({ length: 10 }, (_, r) => (
          <path key={'r' + r} d={`M50 ${50 + r * 100}H850`} />
        ))}
        {Array.from({ length: 7 }, (_, i) => i + 1).map((c) => (
          <path
            key={'c' + c}
            d={`M${50 + c * 100} 50V450 M${50 + c * 100} 550V950`}
          />
        ))}
        <path d="M350 50L550 250M550 50L350 250M350 750L550 950M550 750L350 950" />
        {[19, 25, 64, 70, 27, 29, 31, 33, 35, 54, 56, 58, 60, 62].map((n) => {
          const x = 50 + (n % 9) * 100,
            y = 50 + Math.floor(n / 9) * 100;
          return (
            <g key={n}>
              {x > 50 && (
                <path
                  d={`M${x - 10} ${y - 27}v17h-17M${x - 27} ${y + 10}h17v17`}
                />
              )}{' '}
              {x < 850 && (
                <path
                  d={`M${x + 10} ${y - 27}v17h17M${x + 27} ${y + 10}h-17v17`}
                />
              )}
            </g>
          );
        })}
      </g>
      <g
        className="river-type"
        fill="currentColor"
        fontSize="43"
        textAnchor="middle"
      >
        <text x="240" y="515">
          楚 河
        </text>
        <text x="660" y="515">
          漢 界
        </text>
      </g>
    </svg>
  );
}
