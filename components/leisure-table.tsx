import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Flag,
  Handshake,
  MessageCircle,
  Undo2,
  RotateCcw,
  Settings,
  UserRound,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { opposite, type Board, type Side } from '@/lib/xiangqi';
import {
  leisureCheck,
  leisureSide,
  undoPlies,
  leisureRemaining,
  leisureTargets,
  newLeisure,
  playLeisure,
  resignLeisure,
  type LeisureGame,
  type LeisureMode,
  type LeisureMove,
} from '@/lib/leisure';
import { chooseLeisureMove } from '@/lib/leisure-ai';
import { seated } from '@/lib/game';
import {
  FriendNotices,
  LeisureOffer,
  ReadyTable,
  type LeisureFriend,
} from './leisure-friend';
import { pieceName, playerName, sidePieceName } from '@/lib/i18n';
import { GameActionBar } from './game-bars';
import CapturedTray from './captured-tray';
import { LeisureBubble, useLeisureChat } from './leisure-chat';
import type { ChatMessage } from '@/lib/quick-chat';
import type { MoveStyle } from '@/lib/motion';
import type { SoundKind } from '@/lib/presentation';
import { zhMessages } from '@/lib/locales/zh';
import { BoardLines } from './chess-board';
import { useLocale } from '@/lib/use-locale';
import { useGameViewport } from '@/lib/use-game-viewport';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from './ui/dropdown-menu';
import LeisureBoard, {
  BanqiLines,
  leisureMotion,
  useWideBoard,
} from './leisure-board';
import LeisureDialog, { type LeisurePanel } from './leisure-dialog';
import LeisureResult from './leisure-result';
import '@/app/leisure.css';

type TableProps = {
  mode: LeisureMode;
  friend?: LeisureFriend;
  sound: boolean;
  moveEffects: boolean;
  resultEffects: boolean;
  onSound: () => void;
  unlock: () => void;
  play: (
    kind: SoundKind,
    delay?: number,
    pan?: number,
    style?: MoveStyle,
  ) => void;
  clip: (src: string) => void;
  silence: () => void;
  onExit: () => void;
};

function Seat({
  mine,
  name,
  side,
  active,
  status,
  remaining,
  message,
}: {
  mine: boolean;
  name?: string;
  side: Side | null;
  active: boolean;
  status: string;
  remaining: Board;
  message?: ChatMessage;
}) {
  const { t } = useLocale();
  return (
    <div
      className={'leisure-seat ' + (mine ? 'mine' : 'theirs')}
      data-active={active || undefined}
    >
      <div className="player-avatar">
        <span
          className={'leisure-avatar ' + (side ?? 'neutral')}
          aria-label={side ? t(`side.${side}`) : undefined}
        >
          {side ? (
            zhMessages[`piece.${side}.k`]
          ) : mine || name ? (
            <UserRound size={22} />
          ) : (
            <Bot size={23} />
          )}
        </span>
        {message && <LeisureBubble key={message.at} message={message} />}
      </div>
      <div className="leisure-details">
        <div className="leisure-name">
          <b title={name}>{name ?? t(mine ? 'name.me' : 'leisure.opponent')}</b>
          <small aria-live="polite">{status}</small>
        </div>
        {side && <CapturedTray board={remaining} side={side} losses />}
      </div>
    </div>
  );
}

export default function LeisureTable({
  mode,
  friend,
  sound,
  moveEffects,
  resultEffects,
  onSound,
  unlock,
  play,
  clip,
  silence,
  onExit,
}: TableProps) {
  const { t, locale } = useLocale();
  const [local, setGame] = useState(() => (friend ? null : newLeisure(mode)));
  const [snapshot, setSnapshot] = useState(
    () => friend && { view: friend.view, version: friend.room.version },
  );
  const displayed = snapshot?.view;
  const version = friend?.room.version;
  const game = displayed ?? local!;
  const room = friend?.room;
  const seat = room?.you ?? 'red';
  const human = displayed ? leisureSide(displayed.first, seat) : local!.human;
  const preparing = friend?.preparing;
  const offer = room?.you && room.offer;
  const reverse = mode === 'hidden' && seat === 'black';
  const name = (side: Side) => {
    if (!room) return;
    if (room.you === side) return t('name.me');
    const player = room.players[side];
    return player ? playerName(locale, player.name) : t('room.status.waiting');
  };
  // Save the whole public and private position before each human turn.
  // Taking back also removes a reply and never redeals a hidden square.
  const [turns, setTurns] = useState<LeisureGame[]>([]);
  const [selected, select] = useState<number | null>(null);
  const [panel, setPanel] = useState<LeisurePanel | null>(null);
  const [menu, setMenu] = useState(false);
  const [motion, setMotion] = useState<ReturnType<typeof leisureMotion> | null>(
    null,
  );
  const moving = motion !== null;
  // A finished room opened from a link or restored after an offer shows
  // the final position without replaying the stamp or its sound.
  const [liveEnd, setLiveEnd] = useState(false);
  // A background tab can receive both the invitation and its withdrawal
  // before syncBoard gets another animation frame.
  if (offer && liveEnd) setLiveEnd(false);
  // A portal can mount a frame later. Keep the table's board in place
  // until the result screen is there to take it over.
  const [endNode, setEndNode] = useState<HTMLDivElement | null>(null);
  const leaving = useRef(false);
  const viewport = useGameViewport(true);
  const chat = useLeisureChat(clip, viewport, friend);
  const wide = useWideBoard() && mode === 'flip';
  const { position, last, result } = game;
  const finished = !!result && !moving && !offer;
  const thinking = !!local && !!human && position.turn !== human && !result;
  const theirs = room ? room.turn !== seat : thinking;
  const locked =
    moving ||
    theirs ||
    snapshot?.version !== version ||
    !!result ||
    !!preparing ||
    !!offer ||
    (!!friend && (!room?.you || friend.busy || !!friend.reconnect));
  // Keep the first flip a surprise until the piece has turned over.
  const shownSide = preparing ? null : motion ? motion.before : human;
  const remaining = leisureRemaining(motion?.previous ?? position);
  const checked = !!position.turn && leisureCheck(position, position.turn);
  const targets = selected !== null ? leisureTargets(position, selected) : [];
  const selectedMan =
    selected !== null && position.down[selected]
      ? position.board[selected]
      : null;

  function move(action: LeisureMove) {
    if (friend) {
      void friend.action('leisure-move', {
        ...action,
        version: friend.room.version,
      });
      return;
    }
    if (!local) return;
    const next = playLeisure(local, action);
    if (next === local || !next.last) return;
    if (!thinking) setTurns((past) => [...past, local]);
    setGame(next);
    select(null);
    chat.dismiss();
    animate(position, human, next);
  }

  function animate(
    previous: LeisureGame['position'],
    before: Side | null,
    next: Pick<LeisureGame, 'position' | 'last' | 'result'>,
  ) {
    if (!next.last) return;
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    const sound = next.last.captured ? 'capture' : 'move';
    if (reduced || !moveEffects) {
      play(sound);
      announce(next);
    } else {
      const animation = leisureMotion(previous, next.last, before);
      // The sound engine needs the flight time up front for the cannon's
      // rush and the horse's two hoofbeats.
      play(
        sound,
        animation.impact / 1000,
        reverse ? -animation.pan : animation.pan,
        animation.style,
      );
      setMotion(animation);
    }
  }
  function choose(i: number) {
    if (locked || panel || chat.open || leaving.current) return;
    if (selected !== null && targets.includes(i))
      move({ from: selected, to: i });
    else if (mode === 'flip' && position.down[i]) move({ from: i, to: i });
    else {
      select(selected === i ? null : i);
      if (selected !== i) play('select');
    }
  }

  function announce({
    result,
    position,
  }: Pick<LeisureGame, 'result' | 'position'>) {
    if (result) setLiveEnd(true);
    else if (
      position.takeGeneralFrom !== null ||
      (position.turn && leisureCheck(position, position.turn))
    )
      play('check');
  }
  // Acknowledgements, chat and presence can all repeat the same board.
  // Animate just one new ply. A reconnect across a gap snaps to the latest.
  const syncBoard = useEffectEvent(() => {
    const previous = displayed;
    if (!friend || !previous || !snapshot) return;
    const next = friend.view;
    const current = friend.room.version;
    if (current === snapshot.version) return;
    // An undo followed by different moves can also advance the ply by
    // one. Only consecutive versions guarantee the right source board.
    const consecutive = current === snapshot.version + 1;
    setSnapshot({ view: next, version: current });
    if (offer || next.result) {
      setPanel(null);
      setMenu(false);
      chat.setOpen(false);
    }
    if (
      consecutive &&
      previous.ply === next.ply &&
      !!previous.result === !!next.result
    )
      return;
    select(null);
    setMotion(null);
    chat.dismiss();
    if (consecutive && next.ply === previous.ply + 1 && !preparing)
      animate(previous.position, leisureSide(previous.first, seat), next);
    else {
      silence();
      if (next.ply < previous.ply) play('undo');
      if (next.result && !previous.result && !offer) announce(next);
    }
  });
  useLayoutEffect(() => {
    if (version === undefined) return;
    const frame = requestAnimationFrame(syncBoard);
    return () => cancelAnimationFrame(frame);
  }, [version]);

  const landed = useEffectEvent(() => {
    setMotion(null);
    announce(game);
  });
  useEffect(() => {
    if (!motion) return;
    const end = setTimeout(landed, motion.duration);
    return () => clearTimeout(end);
  }, [motion]);
  const stopAudio = useEffectEvent(silence);
  useEffect(() => () => stopAudio(), []);

  // Parent clock ticks shouldn't postpone the reply. Cancel on a restart,
  // unmount or opening a dialog, and never hand the computer the secret deal.
  const paused = !!panel || menu || chat.open;
  const reply = useEffectEvent(() => {
    if (!local || !thinking || moving || paused || leaving.current) return;
    const choice = chooseLeisureMove(position, Math.random, local.history);
    if (choice) move(choice);
  });
  useEffect(() => {
    if (!thinking || moving || paused) return;
    const timer = setTimeout(
      reply,
      game.last?.tookHidden || game.position.takeGeneralFrom !== null
        ? 1500
        : 680,
    );
    return () => clearTimeout(timer);
  }, [thinking, moving, paused, game]);

  function undo() {
    const previous = turns.at(-1);
    if (!previous || result) return;
    silence();
    play('undo');
    chat.dismiss();
    setTurns((past) => past.slice(0, -1));
    select(null);
    setMotion(null);
    setGame(previous);
  }
  function restart() {
    silence();
    setTurns([]);
    setLiveEnd(false);
    chat.reset();
    setPanel(null);
    select(null);
    setMotion(null);
    setGame(newLeisure(mode));
  }
  function resign() {
    silence();
    setLiveEnd(true);
    setPanel(null);
    select(null);
    setMotion(null);
    if (local) setGame(resignLeisure(local));
  }
  function leave() {
    if (leaving.current) return;
    leaving.current = true;
    if (!friend && history.state?.leisure === mode) history.back();
    else onExit();
  }
  const browserBack = useEffectEvent(() => {
    if (leaving.current || result || (!last && !paused)) {
      onExit();
      return;
    }
    history.pushState({ leisure: mode }, '');
    if (chat.open) chat.setOpen(false);
    else if (menu) setMenu(false);
    else setPanel(panel ? null : 'leave');
  });
  useEffect(() => {
    if (room) return;
    const back = () => browserBack();
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [room]);

  const capture =
    result?.reason !== 'resign' && last?.tookHidden && last.captured
      ? t('leisure.took', { piece: sidePieceName(locale, last.captured) })
      : '';
  const opportunity =
    position.takeGeneralFrom !== null && position.turn
      ? t('leisure.canTake', { piece: t(`piece.${opposite(position.turn)}.k`) })
      : '';
  const ownStatus =
    opportunity ||
    (!last
      ? t(mode === 'flip' ? 'leisure.flipStart' : 'leisure.moveStart')
      : checked
        ? t('room.status.checkYou')
        : t('room.status.yourTurn'));
  const status = selectedMan
    ? t('leisure.like', { piece: pieceName(locale, selectedMan) })
    : ownStatus;
  return (
    <main
      className="leisure-table"
      style={viewport}
      onPointerDown={unlock}
      // A touch pointerdown is not an activation gesture on every browser.
      onPointerUpCapture={unlock}
      onKeyDownCapture={unlock}
      data-mode={mode}
      data-friend={!!friend || undefined}
      data-wide={wide || undefined}
      data-effects={moveEffects || undefined}
    >
      <header className="leisure-top">
        <div className="brand">
          <span className="brand-seal">{zhMessages['brand.name'][0]}</span>
          {t('brand.name')}
        </div>
        <button
          className="leisure-back"
          aria-label={t('leisure.back')}
          onClick={() =>
            !friend && last && !result ? setPanel('leave') : leave()
          }
        >
          <ArrowLeft size={21} />
          <span>{t('leisure.back')}</span>
        </button>
        <h1>
          {t(mode === 'flip' ? 'lobby.flip' : 'lobby.hidden')}
          <small>
            {t(
              room && !room.you
                ? 'room.status.watching'
                : room
                  ? 'room.friendGame'
                  : 'lobby.ai',
            )}
          </small>
        </h1>
        <DropdownMenu open={menu} onOpenChange={setMenu}>
          <DropdownMenuTrigger
            className="leisure-gear"
            disabled={!!result}
            aria-label={t('fx.title')}
          >
            <Settings size={20} />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="leisure-settings" align="end">
            <DropdownMenuItem onClick={() => setPanel('rules')}>
              <BookOpen />
              {t('leisure.rules')}
            </DropdownMenuItem>
            <DropdownMenuItem closeOnClick={false} onClick={onSound}>
              {sound ? <Volume2 /> : <VolumeX />}
              {t('fx.sound')}
              <small>{t(sound ? 'leisure.on' : 'leisure.off')}</small>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <div className="leisure-stage">
        <div className="leisure-set">
          <Seat
            mine={false}
            name={name(opposite(seat))}
            remaining={remaining}
            message={chat.theirs}
            side={shownSide ? opposite(shownSide) : null}
            active={!moving && !preparing && !result && theirs}
            status={
              preparing && room
                ? seated(room) && room.ready && !room.ready[opposite(seat)]
                  ? t('leisure.joined')
                  : ''
                : moving
                  ? ''
                  : !result && theirs
                    ? opportunity ||
                      t(
                        checked
                          ? 'room.pill.check'
                          : friend
                            ? 'leisure.theirTurn'
                            : 'leisure.thinking',
                      )
                    : position.turn === human
                      ? capture
                      : ''
            }
          />
          {(!finished || !endNode) && (
            <LeisureBoard
              position={position}
              last={last}
              motion={motion}
              wide={wide}
              locked={locked}
              reverse={reverse}
              preparing={preparing}
              selected={selected}
              targets={targets}
              onPoint={choose}
            />
          )}
          {friend && preparing && <ReadyTable friend={friend} />}
          <Seat
            mine={true}
            name={name(seat)}
            remaining={remaining}
            message={chat.mine}
            side={shownSide}
            active={!moving && !preparing && !theirs && !result}
            status={
              moving || preparing
                ? ''
                : theirs
                  ? capture
                  : result
                    ? ''
                    : room && !room.you
                      ? t('room.status.watching')
                      : status
            }
          />
        </div>
      </div>
      <GameActionBar
        label={t('dock.toolbar')}
        actions={[
          {
            key: 'chat',
            className: 'leisure-say',
            icon: <MessageCircle size={21} />,
            label: t('dock.chat'),
            active: chat.open,
            disabled: !!result || (!!room && (!room.you || !seated(room))),
            onClick: () => chat.setOpen(true),
          },
          {
            key: 'undo',
            className: 'leisure-undo',
            icon: <Undo2 size={21} />,
            label: t('play.undo'),
            disabled: friend
              ? !room?.you ||
                !undoPlies(friend.view.ply, seat) ||
                !!result ||
                friend.busy
              : !turns.length || !!result,
            onClick: () => (friend ? setPanel('undo') : undo()),
          },
          friend
            ? {
                key: 'draw',
                className: 'leisure-draw',
                icon: <Handshake size={21} />,
                label: t('play.draw'),
                disabled: !room?.you || !last || !!result || friend.busy,
                onClick: () => setPanel('draw'),
              }
            : {
                key: 'restart',
                className: 'leisure-restart',
                icon: <RotateCcw size={21} />,
                label: t('endgames.retry'),
                disabled: !last || !!result,
                onClick: () => setPanel('restart'),
              },
          {
            key: 'resign',
            className: 'leisure-resign',
            icon: <Flag size={21} />,
            label: t('play.resign'),
            disabled:
              !last || !!result || (!!friend && (!room?.you || friend.busy)),
            onClick: () => setPanel('resign'),
          },
        ].slice(0, preparing ? 1 : 4)}
      />
      {chat.sheet}
      {friend && !offer && <FriendNotices friend={friend} />}
      {friend && offer ? (
        <LeisureOffer friend={friend} />
      ) : finished ? (
        <LeisureResult
          onMount={setEndNode}
          position={position}
          last={last}
          result={result}
          human={human}
          friend={friend}
          mine={name(seat) ?? t('name.me')}
          theirs={name(opposite(seat)) ?? t('leisure.opponent')}
          wide={wide}
          reverse={reverse}
          animate={resultEffects}
          live={liveEnd}
          onStamp={play}
          leave={leave}
          restart={restart}
        />
      ) : (
        !result &&
        panel && (
          <LeisureDialog
            panel={panel}
            friend={friend}
            mode={mode}
            close={() => setPanel(null)}
            leave={leave}
            restart={restart}
            resign={resign}
          />
        )
      )}
    </main>
  );
}

// Only public board lines while creating. No fabricated seat, secret deal,
// invitation or ready button before the server supplies the actual room.
export function OpeningTable({
  mode,
  back,
}: {
  mode: LeisureMode;
  back: () => void;
}) {
  const { t } = useLocale();
  const viewport = useGameViewport(true);
  const wide = useWideBoard() && mode === 'flip';
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape') back();
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [back]);
  return (
    <main
      className="leisure-table entry-pending"
      data-friend
      style={viewport}
      data-mode={mode}
      data-wide={wide || undefined}
    >
      <header className="leisure-top">
        <button
          type="button"
          className="leisure-back"
          onClick={back}
          aria-label={t('dialog.close')}
        >
          <ArrowLeft size={21} />
        </button>
        <h1>
          {t(mode === 'flip' ? 'lobby.flip' : 'lobby.hidden')}
          <small>{t('room.friendGame')}</small>
        </h1>
      </header>
      <div className="leisure-stage">
        <div className="leisure-set">
          <div className="leisure-board" aria-hidden="true">
            {mode === 'flip' ? <BanqiLines wide={wide} /> : <BoardLines />}
          </div>
          <div className="leisure-ready">
            <output className="leisure-card">{t('dialog.preparing')}</output>
          </div>
        </div>
      </div>
    </main>
  );
}
