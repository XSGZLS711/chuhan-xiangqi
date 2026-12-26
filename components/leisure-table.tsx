import {
  useDeferredValue,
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
  GitBranch,
  Handshake,
  MessageCircle,
  Undo2,
  RotateCcw,
  ScrollText,
  UserRound,
} from 'lucide-react';
import { opposite, type Board, type Side } from '@/lib/xiangqi';
import {
  leisureCheck,
  leisureSide,
  undoPlies,
  leisureRemaining,
  leisureTargets,
  leisureThreat,
  newLeisure,
  playLeisure,
  resignLeisure,
  type LeisureGame,
  type LeisureMode,
  type LeisureMove,
  type LeisureView,
} from '@/lib/leisure';
import { chooseLeisureMove, leisureAcceptsDraw } from '@/lib/leisure-ai';
import {
  leisureFrame,
  leisureRecord,
  leisureTrial,
  type LeisureFrame,
} from '@/lib/leisure-record';
import { canAsk, seated, type Ask } from '@/lib/game';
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
import {
  checkEffect,
  effectDuration,
  gameStep,
  STAMP_TIMING,
  stampDelay,
  type BoardEffect,
  type SoundKind,
} from '@/lib/presentation';
import { zhMessages } from '@/lib/locales/zh';
import { BoardLines } from './chess-board';
import { useLocale } from '@/lib/use-locale';
import { useGameViewport } from '@/lib/use-game-viewport';
import { DropdownMenuItem } from './ui/dropdown-menu';
import LeisureRecord from './leisure-record';
import LeisureTrial from './leisure-trial';
import LeisureBoard, {
  BanqiLines,
  leisureMotion,
  TAKEN_MS,
  useWideBoard,
  type LeisureTaken,
} from './leisure-board';
import LeisureDialog, { type LeisurePanel } from './leisure-dialog';
import LeisureResult from './leisure-result';
import { useArriving } from './capture-flight';
import '@/app/leisure.css';

type TableProps = {
  mode: LeisureMode;
  friend?: LeisureFriend;
  moveEffects: boolean;
  resultEffects: boolean;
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
  onRename,
}: {
  mine: boolean;
  name?: string;
  side: Side | null;
  active: boolean;
  status: string;
  remaining: Board;
  message?: ChatMessage;
  onRename?: () => void;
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
          {onRename && (
            <button className="inline-link" onClick={onRename}>
              {t('room.rename')}
            </button>
          )}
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
  moveEffects,
  resultEffects,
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
  /** The room's game as `gameStep` compares it; the table opens afresh for every round. */
  const frameOf = (view: LeisureView, version: number) =>
    leisureFrame(`${friend?.room.id}:${friend?.room.round}`, view, version);
  const displayed = snapshot?.view;
  const version = friend?.room.version;
  const game = displayed ?? local!;
  const room = friend?.room;
  const seat = room?.you ?? 'red';
  const human = displayed ? leisureSide(displayed.first, seat) : local!.human;
  const preparing = friend?.preparing;
  // The bar's buttons and menu arrive a frame after the table opens or the deal
  // starts, which are busy enough.
  const docked = useDeferredValue(!preparing, false);
  const offer = room?.you && room.offer;
  const reverse = mode === 'hidden' && seat === 'black';
  const name = (side: Side) => {
    if (!room) return;
    // Until the game starts, the name the others see, with 改名 beside it.
    if (room.you === side && !preparing) return t('name.me');
    const player = room.players[side];
    return player ? playerName(locale, player.name) : t('room.status.waiting');
  };
  // One frame per ply. Only the live game and its takebacks keep the deal.
  const [past, setPast] = useState<LeisureGame[]>([]);
  const [record, setRecord] = useState<LeisureFrame[] | null>(null);
  const [trial, setTrial] = useState<LeisureGame | null>(null);
  const [declined, setDeclined] = useState(false);
  const [selected, select] = useState<number | null>(null);
  const [panel, setPanel] = useState<LeisurePanel | null>(null);
  const [menu, setMenu] = useState(false);
  const [motion, setMotion] = useState<ReturnType<typeof leisureMotion> | null>(
    null,
  );
  const moving = motion !== null;
  // 将军 stamps the board as on the main one, and a covered piece that is taken is held
  // up for both players to see: its face is the news.
  const [stamp, setStamp] = useState<{
    effect: BoardEffect;
    land: number;
  } | null>(null);
  const [taken, setTaken] = useState<LeisureTaken | null>(null);
  const shown = useRef(0);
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
  // After 再来一局 the finished game stays until both are ready (`awaitNext` in lib/game.ts):
  // the one who pressed it, or went to see what the other chose, is at the 准备 table.
  const [atTable, setAtTable] = useState(false);
  const back =
    !!room?.ready && !!result && (atTable || (!!room.you && room.ready[seat]));
  const finished = !!result && !moving && !offer && !back;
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
  // A piece taken this move is counted once it is flying there, the tray keeping its chip
  // hidden till it lands (components/capture-flight.ts); with no flight, once the move lands.
  const flying = useArriving().length > 0;
  const remaining = leisureRemaining(
    motion && !flying ? motion.previous : position,
  );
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
    setPast((past) => [...past, local]);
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
    const { captured, tookHidden, to } = next.last;
    const sound = captured ? 'capture' : 'move';
    const animation =
      reduced || !moveEffects
        ? null
        : leisureMotion(previous, next.last, before);
    setStamp(null);
    setTaken(
      tookHidden && captured
        ? {
            key: ++shown.current,
            piece: captured,
            at: to,
            delay: animation ? animation.impact : null,
          }
        : null,
    );
    if (!animation) {
      play(sound);
      if (next.result) setLiveEnd(true);
      else threaten(next.position, null);
    } else {
      // The sound engine needs the flight time up front for the cannon's
      // rush and the horse's two hoofbeats.
      play(
        sound,
        animation.impact / 1000,
        reverse ? -animation.pan : animation.pan,
        animation.style,
      );
      setMotion(animation);
      // A piece already face up checks as it lands. One that turns over
      // checks once it has (`landed`).
      if (!next.result && !animation.roll)
        threaten(next.position, animation.impact);
    }
  }
  function choose(i: number) {
    if (
      locked ||
      panel ||
      menu ||
      record ||
      trial ||
      chat.open ||
      leaving.current
    )
      return;
    if (selected !== null && targets.includes(i))
      move({ from: selected, to: i });
    else if (mode === 'flip' && position.down[i]) move({ from: i, to: i });
    else {
      select(selected === i ? null : i);
      if (selected !== i) play('select');
    }
  }

  /** 将军, or a general left to be taken: the gong, and with effects on the stamp, which
   * lands `land` ms from now with the blow (null: nothing moves, the gong sounds now). */
  function threaten(position: LeisureGame['position'], land: number | null) {
    const threat = leisureThreat(position);
    if (!threat) return;
    if (land === null) {
      play('check');
      return;
    }
    play('check', (stampDelay(land) + STAMP_TIMING.enterMs) / 1000);
    setStamp({
      effect: checkEffect(`leisure:${++shown.current}`, opposite(threat.side)),
      land,
    });
  }
  /** Whatever the last move left on the board goes with the position it belonged to. */
  function settle() {
    select(null);
    setMotion(null);
    setStamp(null);
    setTaken(null);
  }
  // Acknowledgements, chat and presence can all repeat the same board.
  // Animate just one new ply. A reconnect across a gap snaps to the latest.
  const syncBoard = useEffectEvent(() => {
    const previous = displayed;
    if (!friend || !previous || !snapshot) return;
    const next = friend.view;
    const current = friend.room.version;
    if (current === snapshot.version) return;
    // The same board again (chat, presence, two of them in one frame) is no move. A
    // takeback, or a takeback and another move at the same ply, changes the board; one
    // more ply is a move from the board shown only by the record or the very next version.
    const step = gameStep(
      frameOf(previous, snapshot.version),
      frameOf(next, current),
    );
    const same = step.kind === 'same' && !step.ended && !step.reopened;
    setSnapshot({ view: next, version: current });
    if (offer || next.result || !same) {
      setPanel(null);
      setMenu(false);
      setRecord(null);
      setTrial(null);
      if (offer || next.result) chat.setOpen(false);
    }
    // Nothing moved: the move still being played, its stamp and the piece it took stay.
    if (same) return;
    settle();
    chat.dismiss();
    // Under an offer the board snaps into place: a move cannot be made while one is open
    // (worker/leisure-room.ts), so this move came before it, unseen.
    if (step.kind === 'forward' && step.plies === 1 && !preparing && !offer)
      animate(previous.position, leisureSide(previous.first, seat), next);
    else {
      silence();
      // Moves missed while the connection was away: the last of them is still played
      // from the public record, so the board does not jump in silence.
      const frames =
        next.ply > previous.ply && !preparing && !offer
          ? leisureRecord(next)
          : [];
      const before = frames.length === next.ply + 1 && frames[next.ply - 1];
      if (before)
        animate(
          before.position,
          next.ply > 1 ? leisureSide(next.first, seat) : null,
          next,
        );
      else {
        if (next.ply < previous.ply) play('undo');
        if (next.result && !previous.result && !offer) setLiveEnd(true);
      }
    }
  });
  useLayoutEffect(() => {
    if (version === undefined) return;
    const frame = requestAnimationFrame(syncBoard);
    return () => cancelAnimationFrame(frame);
  }, [version]);

  const landed = useEffectEvent(() => {
    const turned = !!motion?.roll;
    setMotion(null);
    if (game.result) setLiveEnd(true);
    else if (turned) threaten(game.position, 0);
  });
  useEffect(() => {
    if (!motion) return;
    const end = setTimeout(landed, motion.duration);
    return () => clearTimeout(end);
  }, [motion]);
  useEffect(() => {
    if (!stamp) return;
    const end = setTimeout(() => setStamp(null), effectDuration('check'));
    return () => clearTimeout(end);
  }, [stamp]);
  useEffect(() => {
    if (!taken) return;
    const end = setTimeout(() => setTaken(null), (taken.delay ?? 0) + TAKEN_MS);
    return () => clearTimeout(end);
  }, [taken]);
  // A set just laid out is dealt with a knock for each piece, as on the main board, and
  // once: taking back to its first position does not deal it again.
  const set = room ? room.round : (past[0] ?? local);
  const [opened, setOpened] = useState<typeof set | null>(null);
  if (last && opened !== set) setOpened(set);
  const dealing = !last && !result && opened !== set;
  const fresh = !preparing && dealing;
  const knock = useEffectEvent(() => {
    if (
      moveEffects &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      play('deal');
  });
  useEffect(() => {
    if (fresh) knock();
  }, [fresh, room?.round]);
  const stopAudio = useEffectEvent(silence);
  useEffect(() => () => stopAudio(), []);

  // Parent clock ticks shouldn't postpone the reply. Cancel on a restart,
  // unmount or opening a dialog, and never hand the computer the secret deal.
  const paused = !!panel || menu || chat.open || !!record || !!trial;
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
    const count = undoPlies(past.length, 'red');
    const previous = past[past.length - count];
    if (!previous || result) return;
    silence();
    play('undo');
    chat.dismiss();
    setPast((past) => past.slice(0, -count));
    setDeclined(false);
    settle();
    setGame(previous);
  }
  function restart() {
    silence();
    setPast([]);
    setDeclined(false);
    setLiveEnd(false);
    chat.reset();
    setPanel(null);
    settle();
    setGame(newLeisure(mode));
  }
  function resign() {
    setDeclined(false);
    silence();
    setLiveEnd(true);
    setPanel(null);
    settle();
    if (local) setGame(resignLeisure(local));
  }
  function draw() {
    setPanel(null);
    if (!local || !human || !last || result) return;
    if (!leisureAcceptsDraw(position, human, past.length)) {
      setDeclined(true);
      return;
    }
    silence();
    setDeclined(false);
    setLiveEnd(true);
    settle();
    setGame({ ...local, result: { winner: 'draw', reason: 'agreed' } });
  }
  useEffect(() => {
    if (!declined) return;
    const timeout = setTimeout(() => setDeclined(false), 2400);
    return () => clearTimeout(timeout);
  }, [declined]);
  function study(explore: boolean) {
    if (
      moving ||
      !!result ||
      snapshot?.version !== version ||
      preparing ||
      offer ||
      leaving.current
    )
      return;
    select(null);
    setMenu(false);
    // The board is drawn anew on the way back: a piece held up now is not shown again then.
    setTaken(null);
    const frames = displayed
      ? leisureRecord(displayed)
      : [...past, local!].map(({ position, last }) => ({ position, last }));
    if (explore)
      setTrial(leisureTrial(frames, displayed ? displayed.first : human));
    else setRecord(frames);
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
    else if (record) setRecord(null);
    else if (trial) setTrial(null);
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
  const noAction =
    !last ||
    !!result ||
    !!offer ||
    (!!friend &&
      (!room?.you ||
        friend.busy ||
        !!friend.reconnect ||
        snapshot?.version !== version));
  // A friend is asked once on the board as it stands.
  const asked = (kind: Ask) => !!room?.you && !canAsk(room, seat, kind);
  const noStudy =
    moving || !!result || !!offer || snapshot?.version !== version;
  if (trial && !offer && !result)
    return (
      <main
        className="leisure-table is-trying"
        style={viewport}
        data-mode={mode}
        data-wide={wide || undefined}
      >
        <LeisureTrial
          start={trial}
          wide={wide}
          reverse={reverse}
          effects={moveEffects}
          close={() => setTrial(null)}
        />
      </main>
    );
  if (record && !offer && !result)
    return (
      <main
        className="leisure-table is-replaying"
        style={viewport}
        data-mode={mode}
        data-wide={wide || undefined}
      >
        <LeisureRecord
          frames={record}
          ply={displayed?.ply ?? past.length}
          wide={wide}
          reverse={reverse}
          effects={moveEffects}
          close={() => setRecord(null)}
        />
      </main>
    );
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
        {friend?.connection}
        <button
          className="leisure-rule-button"
          disabled={!!result}
          aria-label={t('leisure.rules')}
          onClick={() => setPanel('rules')}
        >
          <BookOpen size={19} />
        </button>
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
              // Once both are ready the set is laid out under their two stamps, unseen,
              // so that dealing it is only a change of style.
              preparing={preparing && !!room?.ready}
              dealt={!preparing}
              deal={dealing}
              selected={selected}
              targets={targets}
              onPoint={choose}
              effect={stamp?.effect}
              effectLand={stamp?.land}
              pressure={moveEffects}
              taken={taken}
            />
          )}
          {friend && preparing && <ReadyTable friend={friend} />}
          <Seat
            mine={true}
            name={name(seat)}
            remaining={remaining}
            message={chat.mine}
            onRename={preparing && room?.you ? friend.rename : undefined}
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
        moreOpen={menu}
        onMoreOpenChange={setMenu}
        more={
          docked && (
            <>
              <DropdownMenuItem
                className="leisure-draw"
                disabled={noAction || moving || asked('draw')}
                onClick={() => {
                  setDeclined(false);
                  // To a friend the offer goes straight out, as in the main game: it
                  // waits on a line above the board, where it can be taken back.
                  if (friend)
                    void friend.action('offer-draw', {
                      version: friend.room.version,
                    });
                  else setPanel('draw');
                }}
              >
                <Handshake />
                {t('play.draw')}
              </DropdownMenuItem>
              <DropdownMenuItem
                className="leisure-resign"
                disabled={noAction}
                onClick={() => setPanel('resign')}
              >
                <Flag />
                {t('play.resign')}
              </DropdownMenuItem>
              {!friend && (
                <DropdownMenuItem
                  className="leisure-restart"
                  disabled={noAction}
                  onClick={() => setPanel('restart')}
                >
                  <RotateCcw />
                  {t('ai.restart')}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                className="leisure-record"
                disabled={noStudy}
                onClick={() => study(false)}
              >
                <ScrollText />
                {t('dock.moves')}
              </DropdownMenuItem>
            </>
          )
        }
        actions={[
          {
            key: 'chat',
            className: 'leisure-say',
            icon: <MessageCircle size={21} />,
            label: t('dock.chat'),
            active: chat.open,
            disabled: !!result || (!!room && !room.you),
            onClick: () => chat.setOpen(true),
          },
          {
            key: 'undo',
            className: 'leisure-undo',
            icon: <Undo2 size={21} />,
            label: t('play.undo'),
            disabled:
              noAction ||
              asked('undo') ||
              !undoPlies(displayed?.ply ?? past.length, seat),
            // To a friend the request goes straight out, as a draw offer does.
            onClick: () =>
              friend
                ? void friend.action('undo', { version: friend.room.version })
                : undo(),
          },
          {
            key: 'explore',
            className: 'leisure-explore',
            icon: <GitBranch size={21} />,
            label: t('play.explore'),
            disabled: noStudy,
            onClick: () => study(true),
          },
          // Until both are ready the card in the middle holds 准备 and 邀请, and the
          // bar only the chat button, as in the main game's friend room (Lucian's ask).
        ].slice(0, docked ? 3 : 1)}
      />
      {declined && !result && (
        <output className="leisure-notice">
          {t('note.declinedDraw', { side: t('leisure.opponent') })}
        </output>
      )}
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
          toTable={() => setAtTable(true)}
        />
      ) : (
        !result &&
        panel && (
          <LeisureDialog
            panel={panel}
            friend={friend}
            human={human}
            mode={mode}
            close={() => setPanel(null)}
            leave={leave}
            restart={restart}
            resign={resign}
            draw={draw}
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
