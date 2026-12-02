'use client';
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { X } from 'lucide-react';
import ChessBoard from '@/components/chess-board';
import {
  opponentScope,
  tallyGames,
  type ArchivedGame,
  type Tally,
} from '@/lib/archive';
import { gameArchive } from '@/lib/archive-storage';
import { reasonText, sideName, sideShort } from '@/lib/i18n';
import { STAMP_TIMING, type BoardEffect } from '@/lib/presentation';
import { REASON } from '@/lib/tokens';
import { useLocale } from '@/lib/use-locale';
import type { Board, Result, Side } from '@/lib/xiangqi';

/** The game's own board, which the result screen's board takes over from. */
const pageBoard = () => document.querySelector('.board-stage .chess-board');
const reducedMotion = () =>
  typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Opens the result screen once for each game that ends while the page is open: a game
 * already over when the page loads, or one returned to from the review, does not open it
 * again. A game ended by a move waits for that move to land; a resignation, a timeout or an
 * agreed draw follows at once. The end's stamp and sound wait for the screen (`endSounds`).
 * `game` names the finished game (null while it is in play), and differs for an ending taken
 * back and reached again; `ended` is false while the
 * position is being reviewed or explored, which hides the screen. */
export function useResultScreen(
  game: string | null,
  ended: boolean,
  result: Result | null,
) {
  const [shown, setShown] = useState<string | null>(null);
  const [wasEnded, setWasEnded] = useState(ended);
  const seen = useRef(game);
  // Leaving the finished position (the review, an exploration) closes the screen for good.
  if (ended !== wasEnded) {
    setWasEnded(ended);
    if (!ended) setShown(null);
  }
  const delay =
    result &&
    (
      [
        REASON.resigned.red,
        REASON.resigned.black,
        REASON.timeout,
        REASON.agreed,
      ] as string[]
    ).includes(result.reason)
      ? 250
      : 650;
  useEffect(() => {
    if (!game || seen.current === game) return;
    const timer = setTimeout(() => {
      seen.current = game;
      setShown(game);
    }, delay);
    return () => clearTimeout(timer);
  }, [game, delay]);
  return {
    open: ended && !!game && shown === game,
    close: () => setShown(null),
  };
}

/** The end of a game is sounded with its stamp on the result screen, not as it happens. */
export const endSounds = <T extends string>(sounds: T[], live: boolean) =>
  live ? sounds.filter((kind) => kind !== 'mate' && kind !== 'result') : sounds;

/** The stamp a game ends with, which the result screen plays rather than the page. */
export const isEndEffect = (effect: BoardEffect | null) =>
  effect?.kind === 'mate' || effect?.kind === 'result';

export type ResultAction = {
  onClick: () => void;
  disabled?: boolean;
  /** Replaces the usual label, as a friend room's rematch does while it waits. */
  label?: string;
};
type Seat = { name: string; tag?: string };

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
  /** Sounds the end with its stamp: 'mate' or 'result', after `delay` seconds. */
  onStamp?: (kind: 'mate' | 'result', delay: number) => void;
  steam: ResultAction;
  rematch: ResultAction;
  review: ResultAction;
  onClose: () => void;
}) {
  const { locale, t } = useLocale();
  const boardRef = useRef<HTMLDivElement>(null);
  // The page clears its effect after a while; the screen keeps the one it opened with.
  const [stamp] = useState(() => (isEndEffect(effect) ? effect : null));
  const [landed, setLanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tally, setTally] = useState<Tally | null>(null);
  // The record shows its old total first; this game is added once the card has settled.
  const [counted, setCounted] = useState(false);
  const me: Side = viewer ?? 'red';
  const outcome =
    result.winner === 'draw'
      ? 'draw'
      : viewer === null
        ? result.winner
        : result.winner === viewer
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
              side: sideShort(locale, result.winner as Side),
            });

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
    const timer = setTimeout(
      () => setCounted(true),
      reducedMotion() ? 0 : 1500,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [recordId, scope, viewer, winner, reason]);

  // The page's board hands over to this one: it starts where that board stood and settles
  // into its place on the card, while everything around it changes.
  const handedOver = useRef(false);
  useLayoutEffect(() => {
    if (handedOver.current) return;
    handedOver.current = true;
    const node = boardRef.current,
      source = from()?.getBoundingClientRect();
    if (!node || !source?.width || reducedMotion()) return;
    // Board onto board: the frame's wood scales with it, so the two line up exactly.
    const target = node.getBoundingClientRect(),
      inner =
        node.querySelector('.chess-board')?.getBoundingClientRect() ?? target;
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
  }, [from]);

  // The stamp waits for the board to settle into the card (760 ms), and its sound for the
  // stamp.
  const sound = useEffectEvent((kind: 'mate' | 'result') =>
    onStamp?.(kind, STAMP_TIMING.delayMs / 1000),
  );
  useEffect(() => {
    if (!stamp) return;
    const timer = setTimeout(
      () => {
        setLanded(true);
        sound(stamp.kind as 'mate' | 'result');
      },
      reducedMotion() ? 0 : 820,
    );
    return () => clearTimeout(timer);
  }, [stamp]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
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
    <dialog
      open
      className="result-screen"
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
        <div className="result-players">
          {seat(me)}
          <span
            className={`result-badge ${outcome}`}
            style={{ '--seal-length': seal.length } as CSSProperties}
          >
            {seal}
          </span>
          {seat(me === 'red' ? 'black' : 'red')}
        </div>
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
              effect={landed ? stamp : null}
              animate={false}
              captureEffects={!!stamp}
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
