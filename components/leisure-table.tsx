import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Flag,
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
import { pieceName, sidePieceName } from '@/lib/i18n';
import { GameActionBar } from './game-bars';
import CapturedTray from './captured-tray';
import { LeisureBubble, useLeisureChat } from './leisure-chat';
import type { ChatMessage } from '@/lib/quick-chat';
import type { MoveStyle } from '@/lib/motion';
import type { SoundKind } from '@/lib/presentation';
import { zhMessages } from '@/lib/locales/zh';
import { useLocale } from '@/lib/use-locale';
import { useGameViewport } from '@/lib/use-game-viewport';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from './ui/dropdown-menu';
import LeisureBoard, { leisureMotion, useWideBoard } from './leisure-board';
import LeisureDialog, { type LeisurePanel } from './leisure-dialog';
import '@/app/leisure.css';

type TableProps = {
  mode: LeisureMode;
  sound: boolean;
  moveEffects: boolean;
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
  side,
  active,
  status,
  remaining,
  message,
}: {
  mine: boolean;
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
          ) : mine ? (
            <UserRound size={22} />
          ) : (
            <Bot size={23} />
          )}
        </span>
        {message && <LeisureBubble key={message.at} message={message} />}
      </div>
      <div className="leisure-details">
        <div className="leisure-name">
          <b>{t(mine ? 'name.me' : 'leisure.opponent')}</b>
          <small aria-live="polite">{status}</small>
        </div>
        {side && <CapturedTray board={remaining} side={side} losses />}
      </div>
    </div>
  );
}

export default function LeisureTable({
  mode,
  sound,
  moveEffects,
  onSound,
  unlock,
  play,
  clip,
  silence,
  onExit,
}: TableProps) {
  const { t, locale } = useLocale();
  const [game, setGame] = useState(() => newLeisure(mode));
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
  const leaving = useRef(false);
  const viewport = useGameViewport(true);
  const chat = useLeisureChat(clip, viewport);
  const wide = useWideBoard() && mode === 'flip';
  const { position, human, last, result } = game;
  const thinking = !!human && position.turn !== human && !result;
  // Keep the first flip a surprise until the piece has turned over.
  const shownSide = motion ? motion.before : human;
  const remaining = leisureRemaining(motion?.previous ?? position);
  const checked = !!position.turn && leisureCheck(position, position.turn);
  const targets = selected !== null ? leisureTargets(position, selected) : [];
  const selectedMan =
    selected !== null && position.down[selected]
      ? position.board[selected]
      : null;

  function move(action: LeisureMove) {
    const next = playLeisure(game, action);
    if (next === game || !next.last) return;
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;
    if (!thinking) setTurns((past) => [...past, game]);
    setGame(next);
    select(null);
    chat.dismiss();
    const sound = next.last.captured ? 'capture' : 'move';
    if (reduced || !moveEffects) {
      play(sound);
      announce(next);
    } else {
      const animation = leisureMotion(position, next.last, human);
      // The sound engine needs the flight time up front for the cannon's
      // rush and the horse's two hoofbeats.
      play(sound, animation.impact / 1000, animation.pan, animation.style);
      setMotion(animation);
    }
  }
  function choose(i: number) {
    if (thinking || moving || result || panel || chat.open || leaving.current)
      return;
    if (selected !== null && targets.includes(i))
      move({ from: selected, to: i });
    else if (mode === 'flip' && position.down[i]) move({ from: i, to: i });
    else {
      select(selected === i ? null : i);
      if (selected !== i) play('select');
    }
  }

  function announce({ result, position }: LeisureGame) {
    if (result)
      play(
        result.reason === 'mate' || result.reason === 'general'
          ? 'mate'
          : 'result',
      );
    else if (
      position.takeGeneralFrom !== null ||
      (position.turn && leisureCheck(position, position.turn))
    )
      play('check');
  }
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
    if (!thinking || moving || paused || leaving.current) return;
    const choice = chooseLeisureMove(position, Math.random, game.history);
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
    chat.reset();
    setPanel(null);
    select(null);
    setMotion(null);
    setGame(newLeisure(mode));
  }
  function resign() {
    silence();
    play('result');
    setPanel(null);
    select(null);
    setMotion(null);
    setGame(resignLeisure(game));
  }
  function leave() {
    if (leaving.current) return;
    leaving.current = true;
    if (history.state?.leisure === mode) history.back();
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
    const back = () => browserBack();
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);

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
      onKeyDownCapture={unlock}
      data-mode={mode}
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
          onClick={() => (last && !result ? setPanel('leave') : leave())}
        >
          <ArrowLeft size={21} />
          <span>{t('leisure.back')}</span>
        </button>
        <h1>{t(mode === 'flip' ? 'lobby.flip' : 'lobby.hidden')}</h1>
        <DropdownMenu open={menu} onOpenChange={setMenu}>
          <DropdownMenuTrigger
            className="leisure-gear"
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
            remaining={remaining}
            message={chat.theirs}
            side={shownSide ? opposite(shownSide) : null}
            active={!moving && thinking}
            status={
              moving
                ? ''
                : thinking
                  ? opportunity ||
                    t(checked ? 'room.pill.check' : 'leisure.thinking')
                  : position.turn === human
                    ? capture
                    : ''
            }
          />
          <LeisureBoard
            position={position}
            last={last}
            motion={motion}
            wide={wide}
            locked={moving || thinking || !!result}
            selected={selected}
            targets={targets}
            onPoint={choose}
          />
          <Seat
            mine={true}
            remaining={remaining}
            message={chat.mine}
            side={shownSide}
            active={!moving && !thinking && !result}
            status={
              moving
                ? ''
                : position.turn !== human
                  ? capture
                  : result
                    ? ''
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
            disabled: !!result,
            onClick: () => chat.setOpen(true),
          },
          {
            key: 'undo',
            className: 'leisure-undo',
            icon: <Undo2 size={21} />,
            label: t('play.undo'),
            disabled: !turns.length || !!result,
            onClick: undo,
          },
          {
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
            disabled: !last || !!result,
            onClick: () => setPanel('resign'),
          },
        ]}
      />
      {chat.sheet}
      {(!moving || panel) && (
        <LeisureDialog
          panel={panel}
          game={game}
          close={() => setPanel(null)}
          leave={leave}
          restart={restart}
          resign={resign}
        />
      )}
    </main>
  );
}
