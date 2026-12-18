'use client';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { flushSync } from 'react-dom';
import { Download, X } from 'lucide-react';
import ChessBoard from '@/components/chess-board';
import { isEndEffect } from '@/components/result-state';
import {
  opponentScope,
  tallyGames,
  type ArchivedGame,
  type Tally,
} from '@/lib/archive';
import { gameArchive } from '@/lib/archive-storage';
import { reasonText, sideName, sideShort } from '@/lib/i18n';
import { STAMP_TIMING, type BoardEffect } from '@/lib/presentation';
import { useLocale } from '@/lib/use-locale';
import type { Board, Result, Side } from '@/lib/xiangqi';

/** The game's own board, which the result screen's board takes over from. */
const pageBoard = () => document.querySelector('.board-stage .chess-board');
const reducedMotion = () =>
  typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;
/** iPhone and iPad, whose Safari reports itself as a Mac with a touch screen. */
const appleTouch = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/** How long ✕ takes to hand the board back (`result-return` in app/result-screen.css). */
const LEAVE_MS = 260;

/** Where the page's board will stand once the table behind the screen has come forward
 * again: the table recedes by shrinking each child of <main> about its own centre. */
function restingBox(board: Element, screen: Element) {
  const box = board.getBoundingClientRect();
  let part: Element | null = board;
  while (part && part.parentElement !== screen.parentElement)
    part = part.parentElement;
  if (!(part instanceof HTMLElement) || !part.offsetWidth) return box;
  const outer = part.getBoundingClientRect(),
    scale = outer.width / part.offsetWidth || 1,
    x = outer.left + outer.width / 2,
    y = outer.top + outer.height / 2;
  return {
    left: x + (box.left - x) / scale,
    top: y + (box.top - y) / scale,
    width: box.width / scale,
  };
}

/** The reverse of the handover: the screen's board flies back onto the page's, from
 * wherever it is (✕ can come before it has settled), while everything else on the screen
 * fades from however far it had come. Everything is measured before anything is set
 * going, so the browser lays the page out at most once for it. */
function handBack(screen: HTMLElement, frame: HTMLElement, page: Element) {
  const inner = frame
      .querySelector('.chess-board, .leisure-board')
      ?.getBoundingClientRect(),
    to = restingBox(page, screen);
  if (!inner?.width || !to.width) return null;
  const parts = Array.from(
    screen.querySelectorAll('.result-sheet > *'),
    (part) => [part, getComputedStyle(part).opacity] as const,
  ).filter(([part]) => !part.contains(frame));
  // The frame's own box, under whatever is left of the flight in.
  const flight = getComputedStyle(frame).transform,
    now = new DOMMatrix(flight === 'none' ? '' : flight),
    box = frame.getBoundingClientRect(),
    scale = (to.width * now.a) / inner.width,
    x =
      to.left - (box.left - now.e) - ((inner.left - box.left) / now.a) * scale,
    y = to.top - (box.top - now.f) - ((inner.top - box.top) / now.a) * scale;
  const fade = { duration: 200, easing: 'ease-in', fill: 'forwards' } as const;
  for (const [part, opacity] of parts)
    part.animate({ opacity: [opacity, '0'] }, fade);
  return frame.animate(
    [
      { transformOrigin: '0 0', transform: flight },
      {
        transformOrigin: '0 0',
        transform: `translate(${x}px, ${y}px) scale(${scale})`,
      },
    ],
    { duration: LEAVE_MS, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
  );
}

export type ResultAction = {
  onClick: () => void;
  disabled?: boolean;
  /** Replaces the usual label, as a friend room's rematch does while it waits. */
  label?: string;
  /** The button leaves the screen as ✕ does, with `onClick` in place of `onLeave`. */
  leave?: boolean;
  /** The button opens a screen in place of the table (the review): this board grows
   * into that screen's board while the rest cross-fades (with result effects on). */
  turn?: boolean;
};

/** A screen that replaces the table has no table for the board to fly home to. Where the
 * browser can, the two screens change as one view transition instead: the result's board
 * becomes the new screen's (app/result-screen.css). Elsewhere the screen changes at once. */
function turnPage(draw: () => void) {
  if (!document.startViewTransition || reducedMotion()) {
    draw();
    return;
  }
  const root = document.documentElement;
  root.dataset.resultTurn = '';
  const transition = document.startViewTransition(() => flushSync(draw));
  void transition.ready.catch(() => {});
  const clear = () => delete root.dataset.resultTurn;
  void transition.finished.then(clear, clear);
}
type Seat = { name: string; tag?: string };

type StageProps = {
  viewer: Side | null;
  winner: Result['winner'];
  from: () => Element | null;
  effect: BoardEffect | null;
  animate: boolean;
  /** The screen is on its way out (✕): the page behind comes forward again. */
  leaving?: boolean;
  onStamp?: (kind: 'mate' | 'result', delay: number) => void;
};

/** One handover and one blow for all boards. Keep the end effect even if a
 * later room update arrives before the stamp lands. */
export function useResultStage({
  viewer,
  winner,
  from,
  effect,
  animate,
  leaving = false,
  onStamp,
}: StageProps) {
  const { locale, t } = useLocale();
  const boardRef = useRef<HTMLDivElement>(null);
  // The page clears its effect after a while; the screen keeps the one it opened with.
  const [stamp] = useState(() => (isEndEffect(effect) ? effect : null));
  const motion = animate && !reducedMotion();
  // The page behind hides its board and sinks back (app/result-screen.css). The parts
  // that change are marked one by one. The stylesheet used to find them itself, with
  // `:root:has(.result-screen…) main > :not(.result-screen)`, and a rule of that shape
  // makes the browser restyle the whole page for every element added anywhere on it: each
  // move's ripple, stamp and taken piece, all game long. A mark on the root instead cost
  // the same restyle once, at ✕, of this screen's own board too.
  useLayoutEffect(() => {
    const board = document.querySelector('.board-stage .chess-board');
    board?.setAttribute('data-handed', '');
    return () => {
      board?.removeAttribute('data-handed');
    };
  }, []);
  // The parts are the page as it stands when the screen opens. What ✕ brings in is not
  // one of them, and must not come forward with them.
  const behind = useRef<Element[]>([]);
  useLayoutEffect(() => {
    if (!motion) return;
    const parts = Array.from(
      document.querySelectorAll('main > :not(.result-screen)'),
    );
    behind.current = parts;
    for (const part of parts) part.setAttribute('data-behind', 'on');
    return () => {
      behind.current = [];
      for (const part of parts) part.removeAttribute('data-behind');
    };
  }, [motion]);
  useLayoutEffect(() => {
    if (leaving)
      for (const part of behind.current)
        part.setAttribute('data-behind', 'leaving');
  }, [leaving]);
  const [landed, setLanded] = useState(false);
  const me: Side = viewer ?? 'red';
  const outcome =
    winner === 'draw'
      ? 'draw'
      : viewer === null
        ? winner
        : winner === viewer
          ? 'won'
          : 'lost';
  const seal =
    outcome === 'draw'
      ? t('result.tally.drawn')
      : outcome === 'won'
        ? t('result.won')
        : outcome === 'lost'
          ? t('result.lost')
          : t('result.sideWon', {
              side: sideShort(locale, winner as Side),
            });

  // The page's board hands over to this one: it starts where that board stood and settles
  // into its place on the card, while everything around it changes.
  const handedOver = useRef(false);
  useLayoutEffect(() => {
    if (handedOver.current) return;
    handedOver.current = true;
    const node = boardRef.current,
      source = from()?.getBoundingClientRect();
    if (!motion || !node?.animate || !source?.width) return;
    // Board onto board: the frame's wood scales with it, so the two line up exactly.
    const target = node.getBoundingClientRect(),
      inner =
        node
          .querySelector('.chess-board, .leisure-board')
          ?.getBoundingClientRect() ?? target;
    if (!inner.width) return;
    const scale = source.width / inner.width,
      x = source.left - target.left - (inner.left - target.left) * scale,
      y = source.top - target.top - (inner.top - target.top) * scale;
    node.animate(
      [
        {
          transformOrigin: '0 0',
          transform: `translate(${x}px, ${y}px) scale(${scale})`,
        },
        { transformOrigin: '0 0', transform: 'none' },
      ],
      {
        duration: 720,
        delay: 40,
        easing: 'cubic-bezier(.33,.75,.25,1)',
        fill: 'backwards',
      },
    );
  }, [from, motion]);

  // The stamp waits for the board to settle into the card (760 ms), and its sound for the
  // stamp.
  const sound = useEffectEvent((kind: 'mate' | 'result') =>
    onStamp?.(kind, motion ? STAMP_TIMING.delayMs / 1000 : 0),
  );
  useEffect(() => {
    if (!stamp || landed) return;
    const timer = setTimeout(
      () => {
        setLanded(true);
        sound(stamp.kind as 'mate' | 'result');
      },
      motion ? 820 : 0,
    );
    return () => clearTimeout(timer);
  }, [stamp, motion, landed]);

  return { boardRef, motion, stamp, landed, me, outcome, seal };
}

export function ResultPlayers({
  me,
  players,
  outcome,
  seal,
  badgeClass = '',
}: {
  me: Side;
  players: Record<Side, Seat>;
  outcome: string;
  seal: string;
  badgeClass?: string;
}) {
  const { locale } = useLocale();
  const seat = (side: Side) => (
    <div className={`result-player ${side === me ? 'me' : 'them'}`}>
      <span className={`avatar ${side}`} aria-hidden="true">
        {side === 'red' ? '帅' : '将'}
      </span>
      <span className="result-player-name">
        <strong>{players[side].name}</strong>
        <small>{players[side].tag ?? sideName(locale, side)}</small>
      </span>
    </div>
  );
  return (
    <div className="result-players">
      {seat(me)}
      <span
        className={`result-badge ${outcome} ${badgeClass}`.trim()}
        style={{ '--seal-length': seal.length } as CSSProperties}
      >
        {seal}
      </span>
      {seat(me === 'red' ? 'black' : 'red')}
    </div>
  );
}

type ScreenProps = {
  board: Board;
  flipped: boolean;
  last: { from: number; to: number } | null;
  checkSide: Side | null;
  result: Result;
  /** The side this person played, or null for a spectator. */
  viewer: Side | null;
  players: Record<Side, Seat>;
  round: number;
  /** This game's archive id, the opponent's name and which saved games count towards
   * the record (`opponentScope`). */
  record: { id: string; name: string; scope: string } | null;
  /** A link that opens this game for replay and analysis (`recordLink`), sent with 分享. */
  link?: string;
  /** The board on the page, which this screen's board takes over from. */
  from?: () => Element | null;
  /** The end's stamp, played on this board once it has settled. */
  effect: BoardEffect | null;
  animate: boolean;
  /** Sounds the end with its stamp: 'mate' or 'result', after `delay` seconds. */
  onStamp?: (kind: 'mate' | 'result', delay: number) => void;
  steam: ResultAction;
  rematch: ResultAction;
  review: ResultAction;
  /** ✕ was pressed: what follows the screen can open now, while it leaves. */
  onLeave?: () => void;
  /** The screen has left. */
  onClose: () => void;
};

const samePosition = (a: Board, b: Board) =>
  a === b ||
  (a.length === b.length &&
    a.every(
      (piece, i) => piece?.side === b[i]?.side && piece?.kind === b[i]?.kind,
    ));

/** The screen after a game, on the lines of the big xiangqi apps: the controls of the game
 * step back and the final position shrinks a little into the middle of the card, where the
 * end's stamp (绝杀, 认输, ...) then lands; the two players slide in from the sides with a
 * seal between them (胜, 负 or 和 for a player; the winning side for a spectator), how the
 * game ended, the viewer's record against this opponent with this game counted, and four
 * next steps. ✕ closes it onto the board, which it hands back the way it took it.
 *
 * Every other way out leaves the same way. A button marked `leave` goes as ✕ does. When
 * the page closes the screen itself (`open` turns false: a take-back or rematch the other
 * side agreed to, the review stepping back), the screen stays up with the game it showed
 * and leaves from there, rather than vanishing onto the bare table for a frame. */
export default function ResultScreen(
  props: Omit<ScreenProps, 'result'> & { open: boolean; result: Result | null },
) {
  const { open, result, onClose } = props;
  const live = open && !!result;
  // What the screen showed last while it was open, kept for its way out. Kept as the
  // page's props object, which stays the same through this component's own updates.
  const [kept, setKept] = useState(live ? props : null);
  if (live && kept !== props) setKept(props);
  const [up, setUp] = useState(live);
  const [wasOpen, setWasOpen] = useState(live);
  // Each opening is a new screen, even one that comes while the last is leaving.
  const [run, setRun] = useState(0);
  if (live !== wasOpen) {
    setWasOpen(live);
    if (live) {
      setUp(true);
      setRun(run + 1);
    }
  }
  const shown = live ? props : kept;
  if (!up || !shown?.result) return null;
  return (
    <Screen
      key={run}
      {...shown}
      result={shown.result}
      closed={!live}
      // The page already shows another position: its board fades in under the one
      // flying home, which fades out as it lands.
      changed={
        !live &&
        (props.flipped !== shown.flipped ||
          !samePosition(props.board, shown.board))
      }
      onClose={() => {
        setUp(false);
        onClose();
      }}
    />
  );
}

function Screen({
  board,
  flipped,
  last,
  checkSide,
  result,
  viewer,
  players,
  round,
  record,
  link,
  from = pageBoard,
  effect,
  animate,
  onStamp,
  steam,
  rematch,
  review,
  onLeave,
  onClose,
  closed,
  changed,
}: ScreenProps & {
  /** The page has closed the screen: leave now. */
  closed: boolean;
  /** The page's board shows another position than this screen's. */
  changed: boolean;
}) {
  const { locale, t } = useLocale();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [left, setLeaving] = useState(false);
  const leaving = left || closed;
  const { boardRef, motion, stamp, landed, me, outcome, seal } = useResultStage(
    {
      viewer,
      winner: result.winner,
      from,
      effect,
      animate,
      leaving,
      onStamp,
    },
  );
  const [cardError, setCardError] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tally, setTally] = useState<Tally | null>(null);
  // The record shows its old total first; this game is added once the card has settled.
  const [counted, setCounted] = useState(!motion);
  const recordId = record?.id,
    scope = record?.scope,
    { winner, reason } = result;
  useEffect(() => {
    if (!recordId || !scope || !viewer) return;
    let active = true;
    void gameArchive()
      .list()
      .catch(() => [] as ArchivedGame[])
      .then((games) => {
        if (active)
          setTally(
            tallyGames(games, (game) => opponentScope(game) === scope, {
              id: recordId,
              result: { winner, reason },
              viewerSide: viewer,
            }),
          );
      });
    const timer = setTimeout(() => setCounted(true), motion ? 1500 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [recordId, scope, viewer, winner, reason, motion]);

  // ✕ and Esc. With motion on the board is handed back first, and the screen goes when
  // it has landed. What follows the screen (`onLeave`) is drawn in the same frame as the
  // first of the way out, so the two cross: a slow phone takes longer to draw the next
  // game's options than the screen takes to leave.
  const exit = useRef<{
    flight: Animation | null;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const gone = useRef(onClose);
  useLayoutEffect(() => {
    gone.current = onClose;
  });
  /** `then` is what follows the screen: ✕'s `onLeave`, a leaving button's action, or
   * nothing when the page has closed the screen itself. */
  function close(then: (() => void) | undefined = onLeave) {
    if (leaving || exit.current) return;
    if (!motion && !then) {
      onClose();
      return;
    }
    depart(then);
    setLeaving(true);
  }
  function depart(then?: () => void) {
    // The flight is measured and set going first, with the page still as it was drawn.
    // After `onLeave` the page has changed, and measuring then made the browser lay out
    // both boards again on the spot, more than once: the tap answered a third of a second
    // late on a slow phone.
    const screen = dialogRef.current,
      frame = boardRef.current,
      page = from();
    const flight =
      motion && screen && frame && page ? handBack(screen, frame, page) : null;
    then?.();
    // The flight keeps the time: its clock starts with its first frame, which a busy
    // phone draws late, and a timer would take the screen away with it barely begun. With
    // nothing to move, the screen still waits for what opened to cover it.
    const done = () => gone.current();
    exit.current = {
      flight,
      timer: setTimeout(done, flight ? LEAVE_MS + 800 : LEAVE_MS),
    };
    if (flight) flight.onfinish = done;
  }
  useEffect(
    () => () => {
      const left = exit.current;
      if (!left) return;
      clearTimeout(left.timer);
      if (left.flight) left.flight.onfinish = null;
    },
    [],
  );
  const escape = useEffectEvent(() => close());
  // Closed by the page: the screen is already leaving (`leaving` counts it), and goes
  // from what it last showed.
  const shut = useEffectEvent(() => {
    if (exit.current) return;
    if (motion) depart();
    else onClose();
  });
  useLayoutEffect(() => {
    if (closed) shut();
  }, [closed]);
  // A changed position cross-fades as the board lands: the page's board, hidden while
  // the screen is up, fades in under the one flying home.
  useLayoutEffect(() => {
    if (!leaving || !changed || !motion) return;
    const page = from();
    page?.setAttribute('data-handed', 'fading');
    boardRef.current?.animate(
      { opacity: [1, 0] },
      { duration: LEAVE_MS, easing: 'ease-in', fill: 'forwards' },
    );
    return () => {
      if (page?.getAttribute('data-handed') === 'fading')
        page.removeAttribute('data-handed');
    };
  }, [leaving, changed, motion, from, boardRef]);

  // The table stays mounted behind this screen. Keep Tab on the result
  // actions, but let a friend's take-back dialog above it own its keys.
  useLayoutEffect(() => {
    const previous = document.activeElement,
      dialog = dialogRef.current;
    dialog?.focus({ preventScroll: true });
    return () => {
      // Whatever opened while the screen left keeps the focus it took.
      const active = document.activeElement;
      if (
        previous instanceof HTMLElement &&
        previous.isConnected &&
        (!active || active === document.body || dialog?.contains(active))
      )
        previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    if (leaving) return;
    const key = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog || event.defaultPrevented) return;
      if (
        event.target instanceof Element &&
        !dialog.contains(event.target) &&
        event.target.closest(
          '[role="dialog"], [role="alertdialog"], [role="menu"]',
        )
      )
        return;
      if (event.key === 'Escape') escape();
      if (event.key !== 'Tab') return;
      const actions = Array.from(
        dialog.querySelectorAll<HTMLButtonElement>(
          '.result-close:enabled, .result-actions button:enabled',
        ),
      ).filter((button) => getComputedStyle(button).visibility === 'visible');
      const first = actions[0],
        last = actions[actions.length - 1];
      if (
        !dialog.contains(document.activeElement) ||
        document.activeElement === dialog ||
        document.activeElement === (event.shiftKey ? first : last)
      ) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [leaving]);

  const shown =
    tally &&
    (counted
      ? tally
      : {
          ...tally,
          won: tally.won - (outcome === 'won' ? 1 : 0),
          drawn: tally.drawn - (outcome === 'draw' ? 1 : 0),
          lost: tally.lost - (outcome === 'lost' ? 1 : 0),
        });
  const bump = counted ? outcome : null;
  const how =
    t(result.winner === 'draw' ? 'result.reasonOnly' : 'result.withReason', {
      side: result.winner === 'draw' ? '' : sideName(locale, result.winner),
      reason: reasonText(locale, result.reason),
    }) +
    ' · ' +
    t('room.round', { n: round });
  // The card is drawn once, from the board as it now stands. `drawn` holds it once ready.
  const card = useRef<Promise<File> | null>(null);
  const drawn = useRef<File | null>(null);
  function cardFile() {
    const frame = boardRef.current;
    if (!frame) return Promise.reject(new Error('board'));
    card.current ??= import('@/lib/game-card')
      .then(({ cardImage }) =>
        cardImage(frame, { brand: t('brand.name'), result: how, seal }),
      )
      .then(
        (file) => (drawn.current = file),
        (e: unknown) => {
          card.current = null;
          throw e;
        },
      );
    return card.current;
  }
  // Safari opens the share sheet only straight from a tap, and drawing the card there takes
  // seconds (it waits for the pictures inside to decode, mostly idle). So on iPhone and
  // iPad the card is drawn in a quiet moment once the screen has settled; elsewhere it is
  // drawn when asked for, which the browser's longer allowance after a tap covers.
  const prepare = useEffectEvent(() => void cardFile().catch(() => {}));
  useEffect(() => {
    if (leaving || !appleTouch()) return;
    let idle = 0;
    const timer = setTimeout(() => {
      idle = window.requestIdleCallback?.(prepare, { timeout: 2000 }) ?? 0;
      if (!idle) prepare();
    }, 2400);
    return () => {
      clearTimeout(timer);
      if (idle) window.cancelIdleCallback?.(idle);
    };
  }, [leaving]);
  async function saveCard() {
    setDrawing(true);
    setCardError(false);
    try {
      const [file, { saveCard: save }] = await Promise.all([
        cardFile(),
        import('@/lib/game-card'),
      ]);
      // iPhone and iPad save pictures to Photos from the share sheet (存储图像); a
      // download would go to Files. Everywhere else the PNG is downloaded.
      await save(file, appleTouch());
    } catch {
      setCardError(true);
    } finally {
      setDrawing(false);
    }
  }
  /** The system share sheet where there is one, with the card and a link that opens this
   * game for replay; elsewhere the line and the link are copied. */
  async function share() {
    const text = `${t('brand.name')} · ${how}`,
      url = link ?? `${location.origin}/`;
    if (navigator.share) {
      // Safari refuses a sheet opened after any wait, so there the card goes if it is
      // already drawn (and the tap starts it otherwise); other browsers wait for it.
      const file =
        drawn.current ??
        (appleTouch()
          ? (void cardFile().catch(() => {}), null)
          : await Promise.race([
              cardFile().catch(() => null),
              new Promise<null>((resolve) => setTimeout(resolve, 3000, null)),
            ]));
      const withCard = file && navigator.canShare?.({ files: [file] });
      try {
        await navigator.share(
          withCard ? { files: [file], text: `${text} ${url}` } : { text, url },
        );
        return;
      } catch (e) {
        if ((e as { name?: string } | null)?.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(`${text} ${url}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // No clipboard: nothing to undo.
    }
  }
  const actions = [
    { ...steam, label: steam.label ?? t('play.steam') },
    {
      ...rematch,
      label: rematch.label ?? t('room.rematch.again'),
      primary: true,
    },
    {
      label: t(copied ? 'result.share.copied' : 'result.share'),
      onClick: () => void share(),
    },
    { ...review, label: review.label ?? t('review.title') },
  ];
  return (
    <dialog
      open
      ref={dialogRef}
      className="result-screen"
      data-motion={motion ? 'on' : 'off'}
      data-leaving={leaving || undefined}
      inert={leaving}
      aria-modal="true"
      aria-label={t('result.screen')}
    >
      <div className="result-sheet">
        <button
          className="result-close"
          aria-label={t('result.close')}
          title={t('result.close')}
          onClick={() => close()}
        >
          <X size={18} />
        </button>
        <button
          className="result-close result-save"
          disabled={drawing}
          onClick={() => void saveCard()}
          aria-label={t('growth.card')}
          title={t('growth.card')}
        >
          <Download size={17} />
          <span>{t('growth.card')}</span>
        </button>
        {cardError && (
          <output className="card-error">{t('growth.cardError')}</output>
        )}
        <ResultPlayers
          me={me}
          players={players}
          outcome={outcome}
          seal={seal}
        />
        <p className="result-how">{how}</p>
        {/* Laid out before the archive answers, so the board does not move when it does. */}
        {record && (
          <div
            className="result-tally"
            style={shown ? undefined : { visibility: 'hidden' }}
          >
            <p>
              <span className={bump === 'won' ? 'bump' : ''}>
                {t('result.won')} <b>{shown?.won ?? 0}</b>
              </span>
              <span className={bump === 'draw' ? 'bump' : ''}>
                {t('result.tally.drawn')} <b>{shown?.drawn ?? 0}</b>
              </span>
              <span className={bump === 'lost' ? 'bump' : ''}>
                {t('result.lost')} <b>{shown?.lost ?? 0}</b>
              </span>
            </p>
            <small>{t('result.tally', { name: record.name })}</small>
          </div>
        )}
        <div className="result-board">
          <div ref={boardRef} className="result-board-frame" inert>
            <ChessBoard
              board={board}
              flipped={flipped}
              last={last}
              checkSide={checkSide}
              onSquare={() => {}}
              effect={motion && landed ? stamp : null}
              animate={false}
              captureEffects={motion && !!stamp}
              shower={outcome !== 'lost'}
              animationContext="result"
            />
          </div>
        </div>
        <div className="result-actions">
          {actions.map((action, i) => (
            <button
              key={i}
              className={
                'primary' in action ? 'primary-button' : 'secondary-button'
              }
              style={{ '--i': i } as CSSProperties}
              disabled={action.disabled}
              onClick={
                'leave' in action && action.leave
                  ? () => close(action.onClick)
                  : 'turn' in action && action.turn && motion
                    ? () => turnPage(action.onClick)
                    : action.onClick
              }
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </dialog>
  );
}
