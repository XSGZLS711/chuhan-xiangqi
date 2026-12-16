import { useEffect, useEffectEvent, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Flag,
  RotateCcw,
  Settings,
  UserRound,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { opposite, type Side } from '@/lib/xiangqi';
import {
  leisureCheck,
  leisureTargets,
  newLeisure,
  playLeisure,
  resignLeisure,
  type LeisureMode,
  type LeisureMove,
} from '@/lib/leisure';
import { chooseLeisureMove } from '@/lib/leisure-ai';
import { pieceName, sidePieceName } from '@/lib/i18n';
import type { SoundKind } from '@/lib/presentation';
import { zhMessages } from '@/lib/locales/zh';
import { useLocale } from '@/lib/use-locale';
import { useGameViewport } from '@/lib/use-game-viewport';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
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
  play: (kind: SoundKind) => void;
  onExit: () => void;
};

function Seat({
  mine,
  side,
  active,
  status,
}: {
  mine: boolean;
  side: Side | null;
  active: boolean;
  status: string;
}) {
  const { t } = useLocale();
  return (
    <div
      className={'leisure-seat ' + (mine ? 'mine' : 'theirs')}
      data-active={active || undefined}
    >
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
      <b>{t(mine ? 'name.me' : 'leisure.opponent')}</b>
      <small aria-live="polite">{status}</small>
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
  onExit,
}: TableProps) {
  const { t, locale } = useLocale();
  const [game, setGame] = useState(() => newLeisure(mode));
  const [selected, select] = useState<number | null>(null);
  const [panel, setPanel] = useState<LeisurePanel | null>(null);
  const [menu, setMenu] = useState(false);
  const [motion, setMotion] = useState<ReturnType<typeof leisureMotion> | null>(
    null,
  );
  const moving = motion !== null;
  const leaving = useRef(false);
  const viewport = useGameViewport(true);
  const wide = useWideBoard() && mode === 'flip';
  const { position, human, last, result } = game;
  const thinking = !!human && position.turn !== human && !result;
  // Keep the first flip a surprise until the piece has turned over.
  const shownSide = motion ? motion.before : human;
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
    setGame(next);
    select(null);
    if (reduced || !moveEffects) play(next.last.captured ? 'capture' : 'move');
    else setMotion(leisureMotion(next.last, human));
  }
  function choose(i: number) {
    if (thinking || moving || result || panel || leaving.current) return;
    if (selected !== null && targets.includes(i))
      move({ from: selected, to: i });
    else if (mode === 'flip' && position.down[i]) move({ from: i, to: i });
    else {
      select(selected === i ? null : i);
      if (selected !== i) play('select');
    }
  }

  const impact = useEffectEvent(() => {
    play(last?.captured ? 'capture' : 'move');
  });
  const landed = useEffectEvent(() => {
    if (result) play(result.reason === 'mate' ? 'mate' : 'result');
    else if (checked) play('check');
  });
  useEffect(() => {
    if (!motion) return;
    const knock = setTimeout(impact, motion.impact);
    const end = setTimeout(() => setMotion(null), motion.travel + motion.roll);
    return () => {
      clearTimeout(knock);
      clearTimeout(end);
    };
  }, [motion]);
  useEffect(() => {
    if (game.last && !moving) landed();
  }, [game, moving]);

  // Parent clock ticks shouldn't postpone the reply. Cancel on a restart,
  // unmount or opening a dialog, and never hand the computer the secret deal.
  const reply = useEffectEvent(() => {
    if (!thinking || moving || menu || panel || leaving.current) return;
    const choice = chooseLeisureMove(position, Math.random, game.history);
    if (choice) move(choice);
  });
  useEffect(() => {
    if (!thinking || moving || menu || panel) return;
    const timer = setTimeout(reply, game.last?.tookHidden ? 1500 : 680);
    return () => clearTimeout(timer);
  }, [thinking, moving, menu, panel, game]);

  function restart() {
    setPanel(null);
    select(null);
    setMotion(null);
    setGame(newLeisure(mode));
  }
  function resign() {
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
    if (leaving.current || result || (!last && !menu && !panel)) {
      onExit();
      return;
    }
    history.pushState({ leisure: mode }, '');
    if (menu) setMenu(false);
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
  const ownStatus = !last
    ? t(mode === 'flip' ? 'leisure.flipStart' : 'leisure.moveStart')
    : checked
      ? t('room.status.checkYou')
      : t('room.status.yourTurn');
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
            {last && !result && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setPanel('restart')}>
                  <RotateCcw />
                  {t('endgames.retry')}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="leisure-resign"
                  onClick={() => setPanel('resign')}
                >
                  <Flag />
                  {t('play.resign')}
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <div className="leisure-stage">
        <div className="leisure-set">
          <Seat
            mine={false}
            side={shownSide ? opposite(shownSide) : null}
            active={!moving && thinking}
            status={
              moving
                ? ''
                : thinking
                  ? t(checked ? 'room.pill.check' : 'leisure.thinking')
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
