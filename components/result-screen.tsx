'use client';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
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

export type ResultAction = {
  onClick: () => void;
  disabled?: boolean;
  /** Replaces the usual label, as a friend room's rematch does while it waits. */
  label?: string;
};
type Seat = { name: string; tag?: string };

type StageProps = {
  viewer: Side | null;
  winner: Result['winner'];
  from: () => Element | null;
  effect: BoardEffect | null;
  animate: boolean;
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
  onStamp,
}: StageProps) {
  const { locale, t } = useLocale();
  const boardRef = useRef<HTMLDivElement>(null);
  // The page clears its effect after a while; the screen keeps the one it opened with.
  const [stamp] = useState(() => (isEndEffect(effect) ? effect : null));
  const motion = animate && !reducedMotion();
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

/** The screen after a game, on the lines of the big xiangqi apps: the controls of the game
 * step back and the final position shrinks a little into the middle of the card, where the
 * end's stamp (绝杀, 认输, ...) then lands; the two players slide in from the sides with a
 * seal between them (胜, 负 or 和 for a player; the winning side for a spectator), how the
 * game ended, the viewer's record against this opponent with this game counted, and four
 * next steps. ✕ closes it onto the board. */
export default function ResultScreen({
  board,
  flipped,
  last,
  checkSide,
  result,
  viewer,
  players,
  round,
  record,
  from = pageBoard,
  effect,
  animate,
  onStamp,
  steam,
  rematch,
  review,
  onClose,
}: {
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
  onClose: () => void;
}) {
  const { locale, t } = useLocale();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { boardRef, motion, stamp, landed, me, outcome, seal } = useResultStage(
    {
      viewer,
      winner: result.winner,
      from,
      effect,
      animate,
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

  // The table stays mounted behind this screen. Keep Tab on the result
  // actions, but let a friend's take-back dialog above it own its keys.
  useLayoutEffect(() => {
    const previous = document.activeElement;
    dialogRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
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
      if (event.key === 'Escape') onClose();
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
  }, [onClose]);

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
  async function saveCard() {
    setDrawing(true);
    setCardError(false);
    try {
      const { downloadCard } = await import('@/lib/game-card');
      await downloadCard({
        board,
        last,
        brand: t('brand.name'),
        result: how,
        seal,
      });
    } catch {
      setCardError(true);
    } finally {
      setDrawing(false);
    }
  }
  /** The system share sheet where there is one; elsewhere the line and link are copied. */
  async function share() {
    const text = `${t('brand.name')} · ${how}`,
      url = `${location.origin}/`;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else {
        await navigator.clipboard.writeText(`${text} ${url}`);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }
    } catch {
      // Dismissed, or no clipboard: nothing to undo.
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
      aria-modal="true"
      aria-label={t('result.screen')}
    >
      <div className="result-sheet">
        <button
          className="result-close"
          aria-label={t('result.close')}
          title={t('result.close')}
          onClick={onClose}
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
              onClick={action.onClick}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </dialog>
  );
}
