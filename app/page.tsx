'use client';
import {
  Suspense,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
} from 'react';
import { flushSync } from 'react-dom';
import { changeMap } from '@/web/puzzle-transition';
import { closeStep, openStep } from '@/components/step-motion';
import { moveTo, routeOf } from '@/web/router';
import {
  afterTableTurn,
  changeTable,
  stopTableTurn,
} from '@/web/table-transition';
import { apiError, invitationUrl, type ApiError } from '@/lib/client-api';
import {
  createLeisureRoom,
  createRoom,
  type SyncedRoom as PublicRoom,
  openSession,
  startRoomSync,
  type RoomSync,
} from '@/lib/room-sync';
import { errorInfo, errorText, type ErrorInfo } from '@/lib/errors';
import { playerName, sideName, type MessageKey } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import LanguageSwitch from '@/components/language-switch';
import {
  endSounds,
  isEndEffect,
  useResultScreen,
} from '@/components/result-state';
import type { QuickSay } from '@/components/quick-chat';
import { SideStone } from '@/components/club-marks';
import TurnRing from '@/components/turn-ring';
import { Check, House, UserPlus, UserRound, CircleCheck } from 'lucide-react';
import GameLobby, { LobbyMap, type LobbyCard } from '@/components/game-lobby';
import ProfilePage, {
  useGrowthPanel,
  type ClubDetail,
} from '@/components/profile-page';
import { useClubPages } from '@/web/club-motion';
import {
  canPlayLive,
  rematchControl,
  recentChat,
  steamControl,
} from '@/lib/mobile-game';
import { useGameViewport } from '@/lib/use-game-viewport';
import type { LeisureMode } from '@/lib/leisure';
import { useAutoArchive } from '@/lib/use-auto-archive';
import { archiveGame } from '@/lib/archive';
import { gameArchive } from '@/lib/archive-storage';
import AccountMenu from '@/components/account-menu';
import { useAccount } from '@/lib/use-account';
import { useEffectSettings } from '@/lib/use-effect-settings';
import { visibleEffect, type SettingKey } from '@/lib/effect-settings';
import type { MoveStyle } from '@/lib/motion';
import { feedbackSounds, GameAudio, soundPan } from '@/lib/game-audio';
import {
  updateFeedback,
  gameStep,
  roomFrame,
  branchFeedback,
  effectDuration,
  endingKey,
  LOW_CLOCK_MS,
  turnRing,
  type BoardEffect,
  type SoundKind,
} from '@/lib/presentation';
import {
  initialBoard,
  legalTargets,
  legalMove,
  moveBoard,
  Side,
  opposite,
  inCheck,
  Board,
} from '@/lib/xiangqi';
import { NAME } from '@/lib/tokens';
import {
  canAsk,
  canUndo,
  clockView,
  seated,
  started,
  TIME_OPTIONS,
  UNDO_RULES,
  type TimeControl,
  type UndoRule,
} from '@/lib/game';
import { chatText, emoteOf, newPhrase, phraseSound } from '@/lib/quick-chat';
import {
  Users,
  ArrowRight,
  Undo2,
  GitBranch,
  Handshake,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  RotateCw,
  Volume2,
  Hourglass,
  Timer,
  VolumeX,
  Download,
  ArrowLeft,
  RefreshCw,
  X,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  handicapProblem,
  handicapText,
  seenBy,
  type Handicap,
} from '@/lib/handicap';
import Waiting from '@/components/waiting';
import { startPosition } from '@/lib/position';
import { recordLink, recordText } from '@/lib/record';
import { announcedNote, noteText } from '@/lib/room-note';
import { nextTerms, spanText, termsParts } from '@/lib/room-terms';
type RoomUi = typeof import('./room-ui');
/** The one import of app/room-ui.ts, marked fulfilled once it lands so that `use` reads it at
 * once from then on. A failed one is forgotten, so the next part drawn tries again. */
let roomUiLoad: Promise<RoomUi> | null = null;
let roomUiIn = false;
function roomUi() {
  if (!roomUiLoad) {
    const load = import('./room-ui');
    void load.then(
      (ui) => {
        void Object.assign(load, { status: 'fulfilled', value: ui });
        roomUiIn = true;
      },
      () => {
        if (roomUiLoad === load) roomUiLoad = null;
      },
    );
    roomUiLoad = load;
  }
  return roomUiLoad;
}
/** One part of app/room-ui.ts, loaded on first use (every part comes in the one file), and
 * drawing nothing until then: the lobby draws without waiting for it. Every part waits on the
 * same import, so once it is in, a part drawn for the first time draws at once. With a `lazy` of
 * its own, each part suspended again on its first draw, and React holds such a part back for
 * 300 ms: the 建房 dialog's title and selects came in that long after the rest of it. */
function fromRoomUi<K extends keyof RoomUi>(name: K): RoomUi[K] {
  const Part = (props: object) => {
    const Ui = use(roomUi())[name] as unknown as ComponentType<object>;
    return <Ui {...props} />;
  };
  return ((props: object) => (
    <Suspense fallback={null}>
      <Part {...props} />
    </Suspense>
  )) as unknown as RoomUi[K];
}
const ChessBoard = fromRoomUi('ChessBoard');
const ResultScreen = fromRoomUi('ResultScreen');
const CapturedTray = fromRoomUi('CapturedTray');
const GameActions = fromRoomUi('GameActions');
const GameRecord = fromRoomUi('GameRecord');
const QuickChat = fromRoomUi('QuickChat');
const EmoteImage = fromRoomUi('EmoteImage');
const GameSheet = fromRoomUi('GameSheet');
const MobileDock = fromRoomUi('MobileDock');
const GameTopBar = fromRoomUi('GameTopBar');
const ClubDialogContent = fromRoomUi('ClubDialogContent');
const NextGameChoice = fromRoomUi('NextGameChoice');
const WatchNote = fromRoomUi('WatchNote');
const LeisureOptions = fromRoomUi('LeisureOptions');
const LeisureTable = fromRoomUi('LeisureTable');
const OpeningTable = fromRoomUi('OpeningTable');
const LobbyAiSetup = fromRoomUi('LobbyAiSetup');
const HandicapPanel = fromRoomUi('HandicapPanel');
const Dialog = fromRoomUi('Dialog');
const DialogContent = fromRoomUi('DialogContent');
const DialogTitle = fromRoomUi('DialogTitle');
const DialogDescription = fromRoomUi('DialogDescription');
const OfferAnswer = fromRoomUi('OfferAnswer');
const AlertDialog = fromRoomUi('AlertDialog');
const AlertDialogContent = fromRoomUi('AlertDialogContent');
const AlertDialogTitle = fromRoomUi('AlertDialogTitle');
const AlertDialogDescription = fromRoomUi('AlertDialogDescription');
const Select = fromRoomUi('Select');
const SelectTrigger = fromRoomUi('SelectTrigger');
const SelectValue = fromRoomUi('SelectValue');
const SelectContent = fromRoomUi('SelectContent');
const SelectItem = fromRoomUi('SelectItem');
const Tabs = fromRoomUi('Tabs');
const TabsList = fromRoomUi('TabsList');
const TabsTrigger = fromRoomUi('TabsTrigger');
const TabsContent = fromRoomUi('TabsContent');
type Analysis = {
  boards: Board[];
  turns: Side[];
  /** Squares of each move played on the branch. */
  moves: [number, number][];
  base: number;
};
/** What the banner says: a dictionary key, an error code or the room's note (with the board
 * it was written on), never a finished sentence, so switching language rewrites it in place.
 * `sticky` banners wait to be resolved instead of fading; `connection` ones go away once the
 * room answers again. */
type Notice = {
  text:
    | { key: MessageKey }
    | { error: ErrorInfo }
    | { room: Pick<PublicRoom, 'note' | 'board' | 'history'> };
  sticky?: boolean;
  connection?: boolean;
};
const note = (key: MessageKey, flags: Partial<Notice> = {}): Notice => ({
  text: { key },
  ...flags,
});
const STICKY = ['unavailable', 'join-failed', 'connection-lost'];
/** How long both 已准备 stamps stay once the second is pressed, before the pieces are dealt. */
const READY_FLASH_MS = 1200;
/** Without a connection the page asks again on its own: after 3 s, then less and less often. */
const RETRY_MS = 3000;
const RETRY_MAX_MS = 60000;
/** The board before the first game: no pieces, as the room waits for 准备. */
const bareBoard: Board = Array(90).fill(null);
const CONNECTION = ['unavailable', 'connection-lost'];
/** A failure as a banner; the ones about the connection stay until it is back. */
function problem(error: unknown, fallback: Parameters<typeof errorInfo>[1]) {
  const info = errorInfo(error, fallback);
  return {
    text: { error: info },
    sticky: !!info.code && STICKY.includes(info.code),
    connection: !!info.code && CONNECTION.includes(info.code),
  } satisfies Notice;
}
const emptyBoard = initialBoard();
/** The create dialog's timing rows, in order; the third shows byoyomi or the increment. */
const TIMING_ROWS = {
  minutes: ['timing.main', 'timing.main.hint'],
  moveLimit: ['timing.step', 'timing.step.hint'],
  byoyomi: ['timing.byoyomi', 'timing.byoyomi.hint'],
  increment: ['timing.increment', 'timing.increment.hint'],
} as const;
type TimingRow = keyof typeof TIMING_ROWS;
const NO_TIMING = {
  minutes: 'room.clock.unlimited',
  moveLimit: 'timing.none.step',
  byoyomi: 'timing.none.byoyomi',
  increment: 'timing.none.increment',
} as const;
const clockDigits = (ms: number) => {
  const secs = Math.ceil(ms / 1000);
  return `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
};
type ClubTab = 'practice' | 'me' | 'home' | 'map';
function clubPage(): { tab: ClubTab; detail: ClubDetail | null } {
  const query = new URLSearchParams(location.search);
  if (location.pathname === '/ai/' && query.has('endgames'))
    return { tab: 'map', detail: null };
  const practice = query.get('practice');
  if (practice !== null)
    return {
      tab: 'practice',
      detail:
        practice === 'mates' ||
        practice === 'book' ||
        practice === 'gallery' ||
        practice === 'workshop'
          ? practice
          : null,
    };
  const me = query.get('me');
  if (me !== null)
    return {
      tab: 'me',
      detail:
        me === 'settings' || me === 'trend' || me === 'openings' ? me : null,
    };
  return { tab: 'home', detail: null };
}
let mapModule: typeof import('./map-ui') | undefined;
const currentRoom = () =>
  new URLSearchParams(location.search).get('room') || '';

export default function Home({
  returning = false,
  onDaily,
}: {
  returning?: boolean;
  onDaily?: () => void;
}) {
  const { locale, t, tn, notation } = useLocale();
  const { settings, setSetting } = useEffectSettings();
  const account = useAccount();
  const sound = settings.sound;
  const [room, setRoom] = useState<PublicRoom | null>(null),
    [roomId, setRoomId] = useState(currentRoom),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    // A chat message is on its way (`say`).
    [saying, setSaying] = useState(false),
    [connection, setConnection] = useState<'online' | 'offline' | 'loading'>(
      'loading',
    );
  const [name, setName] = useState<string>(() => {
      try {
        return localStorage.getItem('chuhan-name') || NAME.player;
      } catch {
        return NAME.player;
      }
    }),
    // What is being typed in the name dialog, the player's name only once saved.
    [draft, setDraft] = useState(name),
    // The create dialog's time control: 经典计时 has byoyomi, 每步加时 an increment.
    [timingMode, setTimingMode] = useState<'classic' | 'increment'>('classic'),
    [timing, setTiming] = useState<Record<TimingRow, string>>({
      minutes: '0',
      moveLimit: '0',
      byoyomi: '0',
      increment: '0',
    }),
    // The side the maker of a new room sits on, chosen in the create dialog.
    [createSide, setCreateSide] = useState<Side>('red'),
    // How the new room takes back moves, chosen in the create dialog.
    [createUndo, setCreateUndo] = useState<UndoRule>('ask'),
    // 让子 in it, as its maker sees it, so it stays theirs or the friend's on either side.
    [createOff, setCreateOff] = useState<Handicap>([]),
    // What its page shows while open, over the fields of the create dialog or of the next
    // game's terms; `createOff` keeps the last that can be played.
    [giving, setGiving] = useState<Handicap | null>(null),
    [modal, setModal] = useState<
      LobbyCard | 'rules' | 'invite' | 'name' | null
    >(null),
    [confirm, setConfirm] = useState<'resign' | 'rematch' | null>(null),
    // What its window says, kept while it fades out.
    [confirming, setConfirming] = useState(confirm),
    // The next game's time, take-back and handicap choices, from the 准备 card.
    [termsOpen, setTermsOpen] = useState(false),
    [atTable, setAtTable] = useState<string | null>(null);
  const cardSource = useRef<HTMLElement>(null);
  const creating = useRef<{
    timingMode: typeof timingMode;
    timing: typeof timing;
    createUndo: UndoRule;
    createOff: Handicap;
  } | null>(null);
  const leisureSource = useRef<HTMLButtonElement>(null);
  // However its dialog closed, Back included, the next one opens on its own fields.
  if (giving && modal !== 'create' && !termsOpen) setGiving(null);
  const [returnToAI, setReturnToAI] = useState(false);
  const [opening, setOpening] = useState<LeisureMode | null>(null);
  const [leisure, setLeisure] = useState<LeisureMode | null>(null);
  // The dialog keeps the last one's content while it fades out, so closing 建房 does not
  // flash the 对局规则 title on its way out.
  const [shown, setShown] = useState(modal);
  if (modal && modal !== shown) setShown(modal);
  if (confirm && confirm !== confirming) setConfirming(confirm);
  const [message, setMessage] = useState<Notice | null>(null),
    [selected, setSelected] = useState<number | null>(null),
    [flipped, setFlipped] = useState(false),
    [tick, setTick] = useState(() => Date.now()),
    // The server's clock less this device's, from the last room received.
    [clockOffset, setClockOffset] = useState(0),
    // When the game just started: until then both 已准备 stamps stay on the bare board.
    [readyUntil, setReadyUntil] = useState(0),
    [review, setReview] = useState<number | null>(null),
    [analysis, setAnalysis] = useState<Analysis | null>(null),
    [chat, setChat] = useState(''),
    [boardEffect, setBoardEffect] = useState<BoardEffect | null>(null),
    [sheet, setSheet] = useState<'record' | null>(null);
  const archiveFailed = useAutoArchive(
    room?.leisure ? null : room,
    room ? `friend:${room.id}:${room.round}` : null,
    { kind: 'friend' },
    room?.you ?? null,
    !!account.user,
  );
  // A room opened by its link: what its table is drawn with comes while the room is asked for.
  const [uiFailed, setUiFailed] = useState(false);
  const [, setUiArrived] = useState(roomUiIn);
  // An invited friend is about to sit down: the room they arrive in is still an onlooker's,
  // seen from the other side. Only the first try waits; a table once drawn stays.
  const [joining, setJoining] = useState(false);
  const arrived = useRef('');
  useEffect(() => {
    if (!roomId || roomUiIn) return;
    roomUi().then(
      () => setUiArrived(true),
      () => setUiFailed(true),
    );
  }, [roomId]);
  const viewportStyle = useGameViewport(!!room && !room.leisure);
  const roomRef = useRef<PublicRoom | null>(null),
    nameRef = useRef(name),
    localeRef = useRef(locale),
    autoJoin = useRef(''),
    soundRef = useRef(sound),
    audioRef = useRef<GameAudio | null>(null),
    viewModeRef = useRef<'live' | 'review' | 'analysis'>('live'),
    flippedRef = useRef(flipped),
    pendingAction = useRef<symbol | null>(null),
    orientationRoom = useRef(''),
    syncRef = useRef<RoomSync | null>(null),
    talking = useRef<RoomSync | null>(null),
    alive = useRef(true);
  useEffect(() => {
    nameRef.current = name;
  }, [name]);
  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);
  useEffect(() => {
    soundRef.current = sound;
    if (!sound) audioRef.current?.silence();
  }, [sound]);
  useEffect(() => {
    flippedRef.current = flipped;
  }, [flipped]);
  useEffect(() => {
    viewModeRef.current = analysis
      ? 'analysis'
      : review !== null
        ? 'review'
        : 'live';
  }, [analysis, review]);
  useEffect(() => {
    if (!boardEffect) return;
    const timer = setTimeout(
      () => setBoardEffect(null),
      effectDuration(boardEffect.kind),
    );
    return () => clearTimeout(timer);
  }, [boardEffect]);
  // The two stamps lift when their moment is up, not at the clock's next half-second
  // tick, which held every start back by a different amount.
  useEffect(() => {
    if (!readyUntil) return;
    const timer = setTimeout(
      () => setReadyUntil(0),
      Math.max(0, readyUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [readyUntil]);
  // Hints fade on their own; connection trouble stays until it is resolved.
  useEffect(() => {
    if (!message || message.sticky) return;
    const timer = setTimeout(() => setMessage(null), 5200);
    return () => clearTimeout(timer);
  }, [message]);
  useEffect(() => () => audioRef.current?.close(), []);
  // A cold audio device can block the UI thread. Let the board paint before
  // warming it, retaining the actual gesture handlers for restricted browsers.
  const unlockSound = useCallback(() => {
    if (!soundRef.current) return;
    audioRef.current ??= new GameAudio();
    audioRef.current.unlock();
  }, []);
  useEffect(() => {
    if (!roomId && !leisure) return;
    return afterTableTurn(unlockSound);
  }, [roomId, leisure, unlockSound]);
  // Leaving the lobby ends its turn, unless the lobby leaves through it: the
  // AI setup dialog turning into the game's table (web/club.tsx).
  useEffect(
    () => () => {
      if (document.documentElement.dataset.tableView !== 'table')
        stopTableTurn();
    },
    [],
  );
  function playSound(
    kind: SoundKind,
    delay = 0,
    pan = 0,
    style: MoveStyle = 'glide',
  ) {
    if (soundRef.current) audioRef.current?.play(kind, delay, pan, style);
  }
  // A pushed snapshot can arrive before a simultaneous retry resolves.
  const interrupted = useRef(false);
  const [retrying, setRetrying] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  /** `own` as in `RoomSyncHandlers.onRoom`: it says nothing about the connection. */
  function update(r: PublicRoom, own = false) {
    if (!alive.current) return;
    const prev = roomRef.current;
    // The player's own move, shown half a version ahead, may have to come off again.
    if (prev?.id === r.id && Math.floor(prev.version) > r.version) return;
    if (!own) {
      setClockOffset(r.serverNow - Date.now());
      setConnection('online');
      if (interrupted.current) {
        interrupted.current = false;
        setDismissed(false);
        // A refusal in the first snapshot back takes priority over this notice.
        setMessage(note('msg.restored'));
      } else setMessage((m) => (m?.connection ? null : m));
    }
    if (prev?.id === r.id && prev.version !== r.version) {
      // What this snapshot brings, worked out once for the sounds, the stamp and the
      // piece in hand. Chat, renaming and offers also advance the version.
      const step = gameStep(roomFrame(prev), roomFrame(r));
      const feedback = r.leisure ? null : updateFeedback(prev, r, step);
      if (feedback)
        feedbackSounds(
          endSounds(feedback.sounds, viewModeRef.current === 'live'),
          r.history.at(-1),
          flippedRef.current,
        ).forEach((sound) => playSound(...sound));
      // A quick phrase is read aloud, in the viewer's language where we have a voice.
      const said = newPhrase(prev.chat, r.chat),
        voice = said && phraseSound(localeRef.current, said);
      if (voice && soundRef.current) audioRef.current?.clip(voice);
      // A draw offer or a request to take back that the other side turned down would
      // otherwise just vanish.
      const told = announcedNote(prev, r);
      if (told)
        setMessage({
          text: { room: { note: told, board: r.board, history: r.history } },
        });
      if (feedback?.reset) setBoardEffect(null);
      if (feedback?.effect && viewModeRef.current === 'live')
        setBoardEffect(feedback.effect);
      // Only a changed position or seat puts down the piece the player is holding.
      if (
        step.kind === 'new' ||
        step.ended ||
        prev.you !== r.you ||
        (viewModeRef.current === 'live' && step.kind !== 'same')
      )
        setSelected(null);
      // 认输 or 重新开局 still waiting for a yes was about the game that has just ended.
      if (step.kind === 'new' || step.ended) setConfirm(null);
      // Gone too long before the first game, and someone else sat down (`WatchNote`). Only a
      // join moves `turnAt` then: signing in on another tab takes the seat along without one.
      if (prev.you && !r.you && r.ready && prev.turnAt !== r.turnAt)
        setMessage(note('room.watch.lost'));
      if (prev.ready && !r.ready) setReadyUntil(Date.now() + READY_FLASH_MS);
      if (step.kind === 'new') {
        setReview(null);
        setAnalysis(null);
        orientationRoom.current = '';
      }
    }
    roomRef.current = r;
    setRoom(r);
    if (r.you && orientationRoom.current !== r.id) {
      setFlipped(r.you === 'black');
      orientationRoom.current = r.id;
    }
  }
  useEffect(() => {
    alive.current = true;
    const initialize = async () => {
      try {
        await openSession();
        setReady(true);
        setConnection('online');
      } catch {
        setConnection('offline');
        setMessage(
          note('msg.reconnectHint', { sticky: true, connection: true }),
        );
      }
    };
    void initialize();
    const timer = setInterval(() => setTick(Date.now()), 500);
    return () => {
      alive.current = false;
      clearInterval(timer);
    };
  }, []);
  // The room's own socket, or held polls where it cannot get through (`lib/room-sync.ts`).
  useEffect(() => {
    if (!roomId || !ready) return;
    const sync = startRoomSync(
      roomId,
      {
        onRoom(r, own) {
          update(r, own);
          if (
            !r.you &&
            !seated(r) &&
            autoJoin.current !== roomId &&
            new URLSearchParams(location.search).get('spectate') !== '1'
          ) {
            autoJoin.current = roomId;
            setJoining(arrived.current !== roomId);
            sync
              .send('join', { name: nameRef.current })
              .catch((e: ApiError) => {
                autoJoin.current = '';
                if (e.status !== 409) setMessage(problem(e, 'join-failed'));
              })
              .finally(() => {
                arrived.current = roomId;
                setJoining(false);
              });
          }
        },
        onLost(e) {
          interrupted.current = !!roomRef.current;
          setConnection('offline');
          setMessage(problem(e, 'connection-lost'));
        },
      },
      undefined,
      roomRef.current?.leisure ? roomRef.current : undefined,
    );
    syncRef.current = sync;
    return () => {
      sync.stop();
      syncRef.current = null;
      // What it was still sending gets no answer.
      setJoining(false);
      setSaying(false);
    };
  }, [roomId, ready]);
  async function reconnect() {
    if (retrying) return;
    const sync = syncRef.current;
    setRetrying(true);
    try {
      await openSession(undefined, 10000);
      if (sync !== syncRef.current) return;
      setReady(true);
      if (sync) {
        const fresh = await sync.refresh();
        if (
          sync === syncRef.current &&
          (!roomRef.current || fresh.version >= roomRef.current.version)
        )
          update(fresh);
      } else {
        setConnection('online');
        setMessage(note('msg.restored'));
      }
    } catch {
      if (
        sync !== syncRef.current ||
        (sync && roomRef.current && !interrupted.current)
      )
        return;
      setConnection('offline');
      setMessage(note('msg.stillOffline', { sticky: true, connection: true }));
    } finally {
      setRetrying(false);
    }
  }
  // Until the page reaches the server it keeps asking on its own, and at once when the phone
  // says it is back online or the app comes to the front: a phone that has just left WiFi
  // fails the first request before mobile data is up. A room's own sync retries by itself
  // (`lib/room-sync.ts`), so this only runs where there is none.
  useEffect(() => {
    if (connection !== 'offline' || (roomId && ready)) return;
    let wait = RETRY_MS,
      timer: ReturnType<typeof setTimeout> | undefined,
      trying = false,
      stopped = false;
    const attempt = async () => {
      clearTimeout(timer);
      if (stopped || trying || document.hidden) return;
      trying = true;
      try {
        await openSession();
        if (stopped) return;
        setReady(true);
        setConnection('online');
        setMessage((m) => (m?.connection ? null : m));
      } catch {
        if (stopped) return;
        wait = Math.min(wait * 2, RETRY_MAX_MS);
        timer = setTimeout(attempt, wait);
      } finally {
        trying = false;
      }
    };
    const wake = () => void attempt();
    timer = setTimeout(attempt, wait);
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      stopped = true;
      clearTimeout(timer);
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, [connection, roomId, ready]);
  async function action(
    kind: string,
    extra: Record<string, unknown> = {},
  ): Promise<boolean> {
    if (pendingAction.current) return false;
    const request = Symbol(kind);
    pendingAction.current = request;
    setBusy(true);
    // A new room notice can arrive before this action's acknowledgement.
    setMessage(null);
    const creating = kind === 'create' || kind === 'create-leisure';
    const sync = syncRef.current;
    const currentRequest = () =>
      alive.current &&
      pendingAction.current === request &&
      (creating ? location.pathname !== '/ai/' : sync === syncRef.current);
    try {
      if (!creating && !sync) throw apiError(null, 0, 'network-unstable');
      const data =
        kind === 'create-leisure'
          ? await createLeisureRoom(name, extra.mode as LeisureMode)
          : kind === 'create'
            ? await createRoom(
                String(extra.name),
                extra.clock as TimeControl,
                extra.side === 'black' ? 'black' : 'red',
                undefined,
                extra.undo as UndoRule,
                extra.off as Handicap,
              )
            : await sync!.send(kind, extra);
      // The map and daily challenge keep the document. A late response
      // cannot take back the URL or act on a newer room.
      if (!currentRequest()) return false;
      const apply = () => {
        if (!currentRequest()) return;
        update(data);
        if (kind !== 'name') setSelected(null);
        if (creating) {
          setOpening(null);
          setReady(true);
          setRoomId(data.id);
          moveTo(new URL('/?room=' + data.id, location.href), !data.leisure);
          setModal(null);
        }
      };
      // The ordinary room keeps its editable setup until the server replies.
      // Leisure has already expanded to its empty table.
      if (kind === 'create' && !roomId) await changeTable(true, apply);
      else apply();
      return true;
    } catch (e) {
      if (currentRequest()) {
        const fail = () => {
          if (creating) setOpening(null);
          setMessage(problem(e, 'network-unstable'));
        };
        if (kind === 'create-leisure') void changeTable(false, fail);
        else fail();
      }
      return false;
    } finally {
      if (pendingAction.current === request) {
        pendingAction.current = null;
        setBusy(false);
      }
    }
  }
  /** Takes a seat whose player has gone (`GameRoom.free`). */
  function sit(seat: Side) {
    void action('join', { seat, name });
  }
  function rename() {
    setDraft(name);
    setModal('name');
  }
  const historyMoves = room?.history ?? [],
    reviewIndex =
      review === null
        ? historyMoves.length
        : Math.min(review, historyMoves.length),
    reviewBoard =
      reviewIndex === historyMoves.length
        ? (room?.board ?? emptyBoard)
        : historyMoves[reviewIndex].before;
  const board = analysis
      ? analysis.boards[analysis.boards.length - 1]
      : reviewBoard,
    turn = analysis
      ? analysis.turns[analysis.turns.length - 1]
      : reviewIndex === historyMoves.length
        ? (room?.turn ?? 'red')
        : historyMoves[reviewIndex].side;
  const check = inCheck(board, turn) ? turn : null,
    targets = selected === null ? [] : legalTargets(board, selected),
    last = analysis
      ? null
      : reviewIndex > 0
        ? historyMoves[reviewIndex - 1]
        : null;
  // Until the first game starts, and a moment after: the bare board and the 准备 stage.
  const preparing =
    !!room && !analysis && review === null && (!!room.ready || readyUntil > 0);
  // Both have pressed 准备: the set is laid out unseen under the two stamps, so that the
  // deal a moment later starts without drawing 32 pieces in its first frame.
  const laid = preparing && !room.ready;
  const participant = !!room?.you,
    canAct = participant && !!room && started(room) && !busy,
    canOfferDraw =
      canAct &&
      !room.result &&
      !room.offer &&
      !!room.you &&
      canAsk(room, room.you, 'draw');
  // A draw offer or a request to take back from the other side asks in a small dialog in the
  // middle of the screen (Lucian's ask); a rematch invitation stays on the bar and the result
  // screen.
  const asked =
    participant && room?.offer && room.offer.side !== room.you
      ? room.offer.kind === 'draw' || room.offer.kind === 'undo'
        ? room.offer
        : null
      : null;
  // The window keeps its words while it fades out, and 认输 or 重新开局 still waiting for a yes
  // makes way for it.
  const [question, setQuestion] = useState(asked);
  if (asked && asked !== question) {
    setQuestion(asked);
    setConfirm(null);
  }
  function square(n: number) {
    if (!analysis) {
      if (review !== null) return;
      if (!room) return;
      // Off-turn touches are deliberately silent and never select a piece.
      if (!canPlayLive(room, busy) || preparing) return;
    }
    if (selected !== null && legalMove(board, selected, n, turn)) {
      if (analysis) {
        const next = moveBoard(board, selected, n);
        setAnalysis({
          ...analysis,
          boards: [...analysis.boards, next],
          turns: [...analysis.turns, opposite(turn)],
          moves: [...analysis.moves, [selected, n]],
        });
        const feedback = branchFeedback(
          board,
          selected,
          n,
          turn,
          `analysis:${Date.now()}`,
        );
        setBoardEffect(feedback.effect);
        feedbackSounds(
          feedback.sounds,
          { before: board, from: selected, to: n },
          flipped,
        ).forEach((sound) => playSound(...sound));
      } else void action('move', { from: selected, to: n });
      setSelected(null);
    } else if (board[n]?.side === turn) {
      if (n !== selected) playSound('select', 0, soundPan(n, flipped));
      setSelected(n === selected ? null : n);
      setMessage(null);
    } else if (selected !== null) setMessage(note('play.illegal'));
  }
  function returnToLive() {
    setBoardEffect(null);
    setReview(null);
    setAnalysis(null);
    setSelected(null);
  }
  async function undoAndContinue() {
    if (await action('undo')) returnToLive();
  }
  /** 再蒸一下: as 悔棋, or agreeing when the other side has asked to take back. */
  function steam() {
    if (!room) return;
    const control = steamControl(room, busy, locale);
    if (control.disabled) return;
    if (control.intent === 'accept') void action('respond', { accept: true });
    else void undoAndContinue();
  }
  /** 再来一局. After a game it goes to the 准备 table, where either player can change the next
   * game (Lucian's choice, 2026-12-18); the finished game stays on the server until both are
   * ready, so the other is not pulled off the result screen. Once the other has pressed it,
   * this one agrees, unless they changed the next game: then it only shows the table. */
  async function rematch() {
    if (!room) return;
    const control = rematchControl(room, busy, locale);
    if (control.disabled) return;
    if (control.intent === 'table') {
      resultScreen.close();
      const mine = !!room.you && !!room.ready?.[room.you];
      if (!mine && !(room.next && room.next.by !== room.you))
        void action('ready');
    } else if (control.intent === 'accept')
      void action('respond', { accept: true });
    else if (room.result) {
      if (await action('offer-rematch')) resultScreen.close();
    } else setConfirm('rematch');
  }
  /** Opens the next game's time, take-back and handicap choices with what it is now. They share the
   * create dialog's fields, whose own choices come back when this closes, so a new room
   * still starts from them (`ask` by default). */
  function openTerms() {
    if (!room?.you) return;
    creating.current = { timingMode, timing, createUndo, createOff };
    const next = nextTerms(room, room.leisure?.position.mode ?? 'xiangqi');
    setTimingMode(next.clockIncrement ? 'increment' : 'classic');
    setTiming({
      minutes: String(next.clockMinutes),
      moveLimit: String(next.clockMoveLimit ?? 0),
      byoyomi: String(next.clockByoyomi ?? 0),
      increment: String(next.clockIncrement ?? 0),
    });
    setCreateUndo(next.undoRule);
    setCreateOff(seenBy(next.off ?? [], room.you));
    setTermsOpen(true);
  }
  function closeTerms() {
    const kept = creating.current;
    if (kept) {
      setTimingMode(kept.timingMode);
      setTiming(kept.timing);
      setCreateUndo(kept.createUndo);
      setCreateOff(kept.createOff);
    }
    creating.current = null;
    setTermsOpen(false);
  }
  /** Talk goes on its own, apart from `action`: it leaves the game as it is, so it neither
   * waits for a move still on its way nor holds up the next one. */
  async function say(what: QuickSay | { text: string }) {
    const sync = syncRef.current;
    if (!sync || talking.current === sync) return false;
    talking.current = sync;
    setSaying(true);
    setMessage(null);
    try {
      await sync.send('chat', what);
      return true;
    } catch (e) {
      if (sync === syncRef.current) setMessage(problem(e, 'network-unstable'));
      return false;
    } finally {
      if (talking.current === sync) {
        talking.current = null;
        setSaying(false);
      }
    }
  }
  async function sendChat() {
    if (!chat.trim()) return false;
    const sent = await say({ text: chat.trim() });
    if (sent) setChat('');
    return sent;
  }
  function changeSetting(key: SettingKey, value: boolean) {
    setSetting(key, value);
    if (key === 'sound') {
      soundRef.current = value;
      if (value) unlockSound();
      else audioRef.current?.silence();
    }
  }
  function toggleSound() {
    changeSetting('sound', !sound);
  }
  const growth = useGrowthPanel(!roomId);
  const [{ tab, detail }, setTab] = useClubPages(clubPage);
  // Drawn at once when it is already here: a level shrinks back into its disc.
  const [mapUi, setMapUi] = useState<
    typeof import('./map-ui') | null | undefined
  >(() => mapModule);
  const needMap = !roomId && (tab === 'home' || tab === 'map');
  useEffect(() => {
    // Keep both entries manual, including on a later forward/back. Otherwise
    // the browser scrolls the map to the top before capturing the return trip.
    history.scrollRestoration = needMap ? 'manual' : 'auto';
  }, [needMap]);
  useEffect(() => {
    if (needMap && mapUi === undefined)
      void import('./map-ui').then(
        (loaded) => setMapUi((mapModule = loaded)),
        () => setMapUi(null),
      );
  }, [needMap, mapUi]);
  const [intro, setIntro] = useState(!returning && tab === 'home' && !roomId);
  if (intro && (tab !== 'home' || roomId || opening || leisure))
    setIntro(false);
  const cancelCreation = useCallback(() => {
    // Leaving the lobby also invalidates a pending create when only the query
    // or history state changes. Its response cannot claim a newer request.
    stopTableTurn();
    setOpening(null);
    if (!pendingAction.current) return;
    pendingAction.current = null;
    setBusy(false);
  }, []);
  function dismissDialog() {
    if (modal === 'create' && !roomId) cancelCreation();
    else stopTableTurn();
    setModal(null);
  }
  const follow = useCallback(() => {
    // A room owns its socket, seat and clock. Crossing that boundary in
    // browser history must open the destination just like following its link.
    if (currentRoom() !== roomId) return location.reload();
    // The local table handles Back itself to confirm an unfinished game.
    if (roomId || leisure) return;
    cancelCreation();
    // The other screens (the daily board, a page of /ai/) are web/club.tsx's.
    if (routeOf(location) !== 'home') return;
    const mode = history.state?.leisure;
    if (mode === 'flip' || mode === 'hidden') setLeisure(mode);
    const next = clubPage();
    const draw = () => {
      setAnalysis(null);
      setSelected(null);
      setModal(null);
      setTab(next);
    };
    changeMap(tab === 'map', next.tab === 'map', () => {
      if (tab !== 'map' && next.tab !== 'map') return draw();
      flushSync(draw);
      if (next.tab === 'home') {
        window.scrollTo(0, 0);
        document
          .querySelector<HTMLElement>('.lobby-endgames-map')
          ?.focus({ preventScroll: true });
      }
    });
  }, [roomId, leisure, tab, setTab, cancelCreation]);
  useEffect(() => {
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, [follow]);
  function openMap() {
    if (location.pathname === '/ai/') return;
    moveTo(new URL('/ai/?endgames', location.href));
    follow();
  }
  function openTab(next: ClubTab, view: ClubDetail | null = null) {
    // The URL changes before the browser paints the incoming page.
    const target = clubPage();
    if (next === target.tab && view === target.detail) return;
    cancelCreation();
    if (detail && !view && next === tab && history.state?.clubParent === tab) {
      history.back();
      return;
    }
    history.pushState(
      view ? { clubParent: tab } : null,
      '',
      next === 'home'
        ? location.pathname
        : '?' + next + (view ? '=' + view : ''),
    );
    // The dialog import may still be pending after a tap on a card.
    setModal(null);
    setTab({ tab: next, detail: view }, () => window.scrollTo(0, 0));
  }
  function startAnalysis() {
    setSheet(null);
    setBoardEffect(null);
    setAnalysis({
      boards: [board],
      turns: [turn],
      moves: [],
      base: reviewIndex,
    });
    setSelected(null);
    setMessage(null);
  }
  function undoAnalysis() {
    if (!analysis || !analysis.moves.length) return;
    setBoardEffect(null);
    setAnalysis({
      ...analysis,
      boards: analysis.boards.slice(0, -1),
      turns: analysis.turns.slice(0, -1),
      moves: analysis.moves.slice(0, -1),
    });
    setSelected(null);
  }
  function exitAnalysis() {
    setBoardEffect(null);
    setAnalysis(null);
    setReview(null);
    setSelected(null);
    setMessage(null);
  }
  function navigate(n: number) {
    setBoardEffect(null);
    setReview(Math.max(0, Math.min(historyMoves.length, n)));
    setAnalysis(null);
    setSelected(null);
  }
  /** The full review (graph, report, drills) runs on the AI page, where the engine
   * can. Save first so it opens even if the automatic save has not landed yet. */
  async function openReview() {
    if (!room?.result) return;
    const id = `friend:${room.id}:${room.round}`;
    try {
      await gameArchive().save(
        archiveGame(room, {
          id,
          mode: { kind: 'friend' },
          viewerSide: room.you,
          date: new Date(room.serverNow).toISOString(),
        }),
      );
      location.assign(`/ai/?game=${encodeURIComponent(id)}&back=room`);
    } catch {
      // Without local storage the full review cannot load; step through here.
      navigate(0);
      setSheet('record');
    }
  }
  const inviteUrl =
    typeof window !== 'undefined' && room
      ? invitationUrl(location.origin, room.id)
      : '';
  /** Phones and tablets get the system share sheet (WeChat, WhatsApp, a contact); elsewhere,
   * or where it is refused (WeChat's own browser), the link is copied. */
  async function copyInvite() {
    const variant = room?.leisure?.position.mode;
    if (navigator.share && (variant || matchMedia('(pointer: coarse)').matches))
      try {
        const title = variant
          ? t('brand.name') +
            ' · ' +
            t(variant === 'flip' ? 'lobby.flip' : 'lobby.hidden')
          : undefined;
        await navigator.share({
          title,
          text: t('msg.inviteShare'),
          url: inviteUrl,
        });
        return;
      } catch (e) {
        if ((e as { name?: string } | null)?.name === 'AbortError') return;
        if (room?.id !== roomRef.current?.id) return;
      }
    try {
      await navigator.clipboard.writeText(inviteUrl);
      if (room?.id === roomRef.current?.id)
        setMessage(note('msg.inviteCopied'));
    } catch {
      if (room?.id !== roomRef.current?.id) return;
      setModal('invite');
      setMessage(note('msg.copyManually'));
    }
  }
  function download() {
    if (!room) return;
    const text = recordText(
      locale,
      notation,
      {
        round: room.round,
        players: {
          red: room.players.red?.name ?? null,
          black: room.players.black?.name ?? null,
        },
        result: room.result,
        start: startPosition(room),
        history: historyMoves,
      },
      location.origin,
    );
    const url = URL.createObjectURL(
      new Blob([text], { type: 'text/plain;charset=utf-8' }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = t('export.filename', { round: room.round });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  /** A move limit in minutes when it is whole minutes; byoyomi and increments in seconds. */
  const span = (secs: number, minutes = false) =>
    spanText(secs, minutes, locale);
  /** The room's terms in one line: game time, each rule it adds, then how moves are taken
   * back (rooms made before that choice name none). */
  function timingText(r: PublicRoom) {
    return timingParts(r).join(' · ');
  }
  function timingParts(r: PublicRoom): string[] {
    return termsParts(r, locale);
  }
  function scorePanel() {
    return (
      <section className="panel score-panel">
        <Tabs defaultValue="record">
          <div className="panel-heading">
            <TabsList variant="line">
              <TabsTrigger value="record">{t('record.tab')}</TabsTrigger>
              <TabsTrigger value="chat">
                {t('chat.tab', {
                  count: room?.chat.length ? `· ${room.chat.length}` : '',
                })}
              </TabsTrigger>
            </TabsList>
            <button
              className="icon-button"
              aria-label={t('record.export')}
              title={t('record.export')}
              disabled={!room}
              onClick={download}
            >
              <Download size={16} />
            </button>
          </div>
          <TabsContent value="record">
            <GameRecord
              history={historyMoves}
              index={reviewIndex}
              onNavigate={(index) => {
                navigate(index);
                setSheet(null);
              }}
              onLive={returnToLive}
            />
            <div className="record-sheet-actions">
              <button
                className="secondary-button"
                onClick={() => {
                  returnToLive();
                  setSheet(null);
                }}
              >
                {t('play.backToGame')}
              </button>
              <button
                className="primary-button compact"
                disabled={
                  !room || (!room.result && (!started(room) || preparing))
                }
                onClick={startAnalysis}
              >
                {t('play.exploreFromHere')}
              </button>
            </div>
          </TabsContent>
          <TabsContent value="chat">
            <QuickChat
              layout="panel"
              messages={room?.chat ?? []}
              you={room?.you ?? null}
              names={room?.players}
              participant={participant}
              busy={saying}
              chat={chat}
              setChat={setChat}
              onSend={sendChat}
              onQuick={say}
            />
          </TabsContent>
        </Tabs>
      </section>
    );
  }
  function player(s: Side) {
    const p = room?.players[s],
      me = room?.you === s,
      bubble = recentChat(room, s, tick + clockOffset),
      emote = bubble && emoteOf(bubble),
      clock = room ? clockView(room, s, tick + clockOffset) : null,
      lowTime =
        !!clock &&
        clock.left <= LOW_CLOCK_MS &&
        !!room &&
        started(room) &&
        !room.result;
    const toMove = !!room && started(room) && !room.result && room.turn === s;
    return (
      <div className={`player-seat seat-${s}`}>
        <div className={`player-bar ${toMove ? 'active-player' : ''}`}>
          <div className={`player-avatar ${toMove ? 'ringed' : ''}`}>
            <span className={`avatar ${s}`}>{s === 'red' ? '帅' : '将'}</span>
            {toMove && room && (
              <TurnRing
                key={room.turnAt}
                ring={turnRing(room, s, tick + clockOffset)}
              />
            )}
            {emote && (
              <output
                className="avatar-emote"
                key={`${s}:${bubble.at}`}
                aria-live="polite"
              >
                <EmoteImage id={emote} label={t(`emote.${emote}`)} />
              </output>
            )}
          </div>
          {bubble && !emote && (
            <output
              className="avatar-bubble"
              key={`${s}:${bubble.at}`}
              aria-live="polite"
              title={chatText(locale, bubble)}
            >
              <span className="bubble-text">{chatText(locale, bubble)}</span>
            </output>
          )}
          <div className="player-name-block">
            <strong>
              {p && (
                <i
                  className={`presence-dot ${p.online ? 'present' : ''}`}
                  title={t('room.presence.title', {
                    state: t(
                      p.online
                        ? 'room.presence.online'
                        : 'room.presence.offline',
                    ),
                    side: sideName(locale, s),
                  })}
                />
              )}
              <span className="player-name">
                {p
                  ? playerName(locale, p.name)
                  : t(room || s === 'black' ? 'room.seatOpen' : 'room.you')}
              </span>
              {toMove && !me && (
                <span className="seat-thinking">
                  <span className="seat-thinking-text">
                    {t('leisure.thinking')}
                  </span>
                  <span className="thinking-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </span>
              )}
              {me && <em className="player-tag">{t('room.you')}</em>}
              {me && (
                <button
                  className={`inline-link ${preparing ? 'before-start' : ''}`}
                  onClick={rename}
                >
                  {t('room.rename')}
                </button>
              )}
            </strong>
          </div>
          <CapturedTray
            board={board}
            side={s}
            start={room ? startPosition(room).board : undefined}
          />
          <span
            className={`player-clock ${clock ? 'timed-clock' : ''} ${lowTime ? 'low-time' : ''} ${preparing ? 'before-start' : ''}`}
          >
            {clock && <Hourglass className="clock-icon" aria-hidden="true" />}
            {clock ? clockDigits(clock.main) : t('room.clock.unlimited')}
            {clock?.extra && (
              <small className="clock-extra">
                <Timer className="clock-icon" aria-hidden="true" />
                {t(
                  clock.extra.kind === 'step'
                    ? 'clock.part.step'
                    : 'clock.part.byoyomi',
                  { time: clockDigits(clock.extra.ms) },
                )}
              </small>
            )}
          </span>
        </div>
      </div>
    );
  }
  /** Over the bare board until the first game starts: one small window with the time
   * control, 准备 and 邀请, the same window as a leisure table's (ReadyTable in
   * components/leisure-friend.tsx; its look is defined once, in app/room.css), and a red
   * 已准备 stamp on the half of each player who has pressed it. When the second does, the
   * window goes, both stamps stay a moment (`READY_FLASH_MS`) and then the pieces are
   * dealt. */
  function readyStage(r: PublicRoom) {
    const both = !r.ready,
      done = (s: Side) => both || !!r.ready?.[s],
      mine = r.you ? done(r.you) : false,
      top: Side = flipped ? 'red' : 'black';
    const stamp = (s: Side) => (
      <span
        className={`ready-stamp ${done(s) ? 'shown' : ''}`}
        aria-hidden={!done(s)}
      >
        {t('room.ready.seal')}
      </span>
    );
    return (
      <div className="ready-stage">
        {stamp(top)}
        <section
          className="ready-card"
          aria-label={t('room.friendGame')}
          // Out of sight it keeps its place, so the two stamps stay on their halves.
          data-done={both || undefined}
        >
          <h2>{t(r.result ? 'room.next' : 'room.friendGame')}</h2>
          <NextGameChoice
            room={r}
            current="xiangqi"
            busy={busy}
            action={action}
            openTerms={openTerms}
          />
          <WatchNote room={r} busy={busy} onSit={sit} />
          {r.you && (
            <div className="ready-actions">
              <button
                className="ready-button"
                disabled={mine || busy}
                onClick={() => void action('ready')}
              >
                <Check size={17} />
                {t(mine ? 'room.ready.done' : 'room.ready')}
              </button>
              <button
                className="ready-button ready-invite"
                onClick={copyInvite}
              >
                <UserPlus size={17} />
                {t('room.invite')}
              </button>
            </div>
          )}
        </section>
        {stamp(opposite(top))}
      </div>
    );
  }
  const untimed = timing.minutes === '0';
  /** One row of the create dialog's time control: its name and meaning, and its choices. */
  function timingRow(row: TimingRow) {
    const [label, hint] = TIMING_ROWS[row];
    const items = TIME_OPTIONS[row].map((n) => ({
      value: String(n),
      label: !n
        ? t(NO_TIMING[row])
        : row === 'minutes'
          ? t('time.minutes', { n })
          : span(n, row === 'moveLimit'),
    }));
    return (
      <div className="timing-row" key={row}>
        <label className="timing-label" id={`timing-${row}`}>
          <strong>{t(label)}</strong>
          <span>{t(hint)}</span>
        </label>
        <Select
          value={timing[row]}
          onValueChange={(v) => setTiming({ ...timing, [row]: v || '0' })}
          items={items}
          disabled={row !== 'minutes' && untimed}
        >
          <SelectTrigger
            className="clock-select timing-select"
            aria-labelledby={`timing-${row}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }
  /** The time control as chosen in the create dialog or for the next game. */
  function chosenClock(): TimeControl {
    return {
      minutes: Number(timing.minutes),
      moveLimit: untimed ? 0 : Number(timing.moveLimit),
      ...(untimed
        ? {}
        : timingMode === 'classic'
          ? { byoyomi: Number(timing.byoyomi) }
          : { increment: Number(timing.increment) }),
    };
  }
  /** 对局用时, 悔棋 and 让子: the create dialog's, and the next game's from the 准备 card. */
  function timingFields() {
    return (
      <>
        <fieldset className="side-choice timing-choice">
          <legend className="field-label">{t('dialog.clock')}</legend>
          <div>
            {(['classic', 'increment'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={timingMode === mode}
                className={timingMode === mode ? 'selected' : ''}
                onClick={() => setTimingMode(mode)}
              >
                {t(mode === 'classic' ? 'timing.classic' : 'timing.increment')}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="timing-rows">
          {timingRow('minutes')}
          {timingRow('moveLimit')}
          {timingRow(timingMode === 'classic' ? 'byoyomi' : 'increment')}
          {undoRow()}
          {handicapRow()}
        </div>
      </>
    );
  }
  /** 让子, the last of the rules: a row that opens its page over the fields. */
  function handicapRow() {
    return (
      <div className="timing-row">
        <span className="timing-label" id="timing-handicap">
          <strong>{t('handicap.title')}</strong>
          <span>{t('handicap.row.hint')}</span>
        </span>
        <button
          type="button"
          className="handicap-open"
          id="handicap-open"
          aria-labelledby="timing-handicap handicap-open"
          data-set={createOff.length ? '' : undefined}
          onClick={(event) =>
            openStep(event.currentTarget, () => setGiving(createOff))
          }
        >
          {createOff.length
            ? handicapText(locale, createOff, 'red', 'friend')
            : t('handicap.none')}
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>
    );
  }
  /** The page it opens, seen from the side this player will sit on. */
  function handicapPage(off: Handicap, side: Side) {
    return (
      <HandicapPanel
        off={seenBy(off, side)}
        human={side}
        onChange={(next) => {
          setGiving(seenBy(next, side));
          if (!handicapProblem(next)) setCreateOff(seenBy(next, side));
        }}
        // Once seated the sides are settled, and swap by themselves for the next game.
        onHuman={room ? undefined : setCreateSide}
        onDone={() => closeStep('.handicap-open', () => setGiving(null))}
      />
    );
  }
  /** 悔棋, under the time control and laid out like its rows: how the room takes back moves. */
  function undoRow() {
    const items = UNDO_RULES.map((rule) => ({
      value: rule,
      label: t(`undo.${rule}`),
    }));
    return (
      <div className="timing-row">
        <label className="timing-label" id="timing-undo">
          <strong>{t('dialog.undo')}</strong>
          <span>{t('dialog.undo.hint')}</span>
        </label>
        <Select
          value={createUndo}
          onValueChange={(v) => setCreateUndo((v as UndoRule) || 'ask')}
          items={items}
        >
          <SelectTrigger
            className="clock-select timing-select"
            aria-labelledby="timing-undo"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }
  const rematchButton = room ? rematchControl(room, busy, locale) : null;
  const steamButton = room ? steamControl(room, busy, locale) : null;
  const ended = !!room?.result && !analysis && review === null;
  const ending = room ? endingKey(room.id, room) : null;
  // Once this side has pressed 再来一局 it stays at the 准备 table for that ending, a reload
  // included, even if the other then changes the next game and so takes its 准备 back.
  if (room?.result && room.you && room.ready?.[room.you] && atTable !== ending)
    setAtTable(ending);
  const resultScreen = useResultScreen(
    ending,
    ended && !(room?.ready && atTable === ending),
    room?.result ?? null,
  );
  const opponent = room?.you ? room.players[opposite(room.you)] : null;
  const notice = !message
    ? ''
    : 'key' in message.text
      ? t(message.text.key)
      : 'error' in message.text
        ? errorText(locale, message.text.error)
        : room?.leisure &&
            typeof message.text.room.note !== 'string' &&
            message.text.room.note.key === 'declined'
          ? t(
              message.text.room.note.offer === 'undo'
                ? 'note.declinedUndo'
                : 'note.declinedDraw',
              {
                side: playerName(
                  locale,
                  room.players[message.text.room.note.side]?.name ??
                    NAME.player,
                ),
              },
            )
          : noteText(locale, message.text.room, notation);
  // Until the room itself is here nothing says which game it is or who sits where, so no table
  // is drawn: one made up in the meantime was the page as it looked long ago.
  if (roomId && (!room || !roomUiIn || (joining && !room.you))) {
    const offline = connection === 'offline';
    // Said in full (no such room, still offline); a lost connection is what the line says.
    const told =
      message &&
      ('error' in message.text
        ? !message.connection
        : 'key' in message.text && message.text.key === 'msg.stillOffline');
    return (
      <Waiting
        page="daily-loading"
        className="room-loading"
        back={{ href: '/', label: t('ai.back') }}
        retry={
          uiFailed
            ? { label: t('ai.retry'), onClick: () => location.reload() }
            : offline
              ? {
                  label: t('room.reconnect.label'),
                  onClick: () => void reconnect(),
                  disabled: retrying,
                }
              : undefined
        }
        failed={uiFailed || offline}
      >
        {uiFailed
          ? t('err.network-unstable')
          : offline && told
            ? notice
            : t(offline ? 'room.loading.offline' : 'room.loading')}
      </Waiting>
    );
  }
  const lobby = !room;
  if (lobby && tab === 'map')
    return <LobbyMap signedIn={!!account.user} ui={mapUi} />;
  const disconnected =
    room && connection === 'offline' && !analysis && !room.result && !dismissed;
  const restored =
    room &&
    message &&
    'key' in message.text &&
    message.text.key === 'msg.restored';
  const card =
    lobby &&
    tab === 'home' &&
    (shown === 'create' || shown === 'ai' || shown === 'leisure')
      ? shown
      : null;
  const dialogHeading = (
    <>
      <button
        className="dialog-x"
        aria-label={t('dialog.close')}
        onClick={dismissDialog}
      >
        <X size={19} />
      </button>
      {/* The AI setup and the 让子 page carry their own. */}
      {shown !== 'ai' && !giving && (
        <DialogTitle>
          {t(
            shown === 'leisure'
              ? 'lobby.leisure'
              : shown === 'create'
                ? 'dialog.create.title'
                : shown === 'invite'
                  ? 'dialog.inviteLink'
                  : shown === 'name'
                    ? 'dialog.name.title'
                    : 'dialog.rules.title',
          )}
        </DialogTitle>
      )}
    </>
  );
  const nameForm = (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (room && !(await action('name', { name: draft }))) return;
        setName(draft);
        try {
          localStorage.setItem('chuhan-name', draft.trim() || NAME.player);
        } catch {
          // The name lasts as long as the page.
        }
        setModal(null);
      }}
    >
      <input
        aria-label={t('dialog.yourName')}
        className="field-input"
        value={playerName(locale, draft)}
        maxLength={16}
        required
        onChange={(e) => setDraft(e.target.value)}
      />
      <button className="primary-button save-name" disabled={busy}>
        {t('dialog.saveName')}
      </button>
    </form>
  );
  // Below the board; on a phone it sits over the bottom row, at the right (`app/room.css`).
  const ownSeat = player(flipped ? 'black' : 'red');
  /** The next game's time, take-back and handicap choices, opened from the 准备 card's terms. */
  const termsDialog = room?.you && (
    <Dialog
      open={termsOpen}
      onOpenChange={(open) => {
        if (!open) closeTerms();
      }}
    >
      <DialogContent
        className="chess-dialog create-dialog terms-dialog sm:max-w-[430px]"
        showCloseButton={false}
      >
        <button
          className="dialog-x"
          aria-label={t('dialog.close')}
          onClick={closeTerms}
        >
          <X size={18} />
        </button>
        {giving ? (
          handicapPage(
            giving,
            // The seats swap for the next game, not for the first.
            room.result || room.leisure?.result ? opposite(room.you) : room.you,
          )
        ) : (
          <>
            <DialogTitle>{t('room.terms.title')}</DialogTitle>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const clock = chosenClock();
                if (
                  await action('settings', {
                    mode: 'xiangqi',
                    clockMinutes: clock.minutes,
                    clockMoveLimit: clock.moveLimit,
                    clockByoyomi: clock.byoyomi,
                    clockIncrement: clock.increment,
                    undoRule: createUndo,
                    off: seenBy(createOff, room.you!),
                  })
                )
                  closeTerms();
              }}
            >
              {timingFields()}
              <button className="primary-button" disabled={busy}>
                {t('room.terms.save')}
              </button>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
  const mode = room?.leisure?.position.mode ?? (lobby && leisure);
  const connectionButton = (
    <button
      className={`mobile-connect connection-${connection}`}
      aria-label={t('room.reconnect.label')}
      onClick={reconnect}
    >
      {connection === 'online' ? <Wifi size={19} /> : <WifiOff size={19} />}
    </button>
  );
  if (opening)
    return (
      <OpeningTable
        mode={opening}
        back={() => {
          pendingAction.current = null;
          setBusy(false);
          void changeTable(false, () => setOpening(null));
        }}
      />
    );
  if (mode)
    return (
      <>
        {termsDialog}
        {room && (
          <Dialog
            open={modal === 'name'}
            onOpenChange={(open) => {
              if (!open) dismissDialog();
            }}
          >
            <ClubDialogContent
              card={null}
              source={cardSource}
              className="chess-dialog sm:max-w-[430px]"
            >
              {dialogHeading}
              {nameForm}
            </ClubDialogContent>
          </Dialog>
        )}
        <LeisureTable
          key={room ? room.id + ':' + room.round : mode}
          mode={mode}
          friend={
            room?.leisure
              ? {
                  room,
                  view: room.leisure,
                  preparing,
                  busy,
                  action,
                  saying,
                  say,
                  sit,
                  rename,
                  invite: copyInvite,
                  manual: modal === 'invite' ? inviteUrl : '',
                  closeInvite: () => setModal(null),
                  notice,
                  reconnect: connection === 'offline' ? reconnect : undefined,
                  connection: connectionButton,
                  now: tick + clockOffset,
                  terms: openTerms,
                }
              : undefined
          }
          moveEffects={settings.moveEffects}
          resultEffects={settings.resultEffects}
          silence={() => audioRef.current?.silence()}
          clip={(src) => {
            if (soundRef.current) audioRef.current?.clip(src);
          }}
          unlock={unlockSound}
          play={playSound}
          onExit={() =>
            void changeTable(false, () => {
              if (room) {
                syncRef.current?.stop();
                syncRef.current = null;
                roomRef.current = null;
                pendingAction.current = null;
                setBusy(false);
                autoJoin.current = '';
                interrupted.current = false;
                setMessage(null);
                setRoom(null);
                setRoomId('');
                setReadyUntil(0);
                setFlipped(false);
                history.replaceState(null, '', location.pathname);
              }
              setReturnToAI(!room);
              setLeisure(null);
              setModal('leisure');
            })
          }
        />
      </>
    );
  return (
    <main
      className={`app-shell ${lobby ? 'is-lobby' : 'table-view'} ${lobby && tab !== 'home' ? 'is-profile' : ''} ${room ? 'in-room' : ''} ${ended && !room?.ready ? 'game-ended' : ''} ${analysis ? 'is-analysis' : ''} ${review !== null && !analysis ? 'is-review' : ''}`}
      data-enter={lobby && intro ? '' : undefined}
      data-preparing={(room && preparing) || undefined}
      data-club={lobby ? tab : undefined}
      data-detail={(lobby && detail) || undefined}
      style={viewportStyle}
      onPointerDown={lobby ? undefined : unlockSound}
      onPointerUpCapture={lobby ? undefined : unlockSound}
      onKeyDownCapture={lobby ? undefined : unlockSound}
      onClickCapture={(event) => {
        // Between pushState and the first snapshot, only the persistent
        // bar may still act. Don't let an outgoing card reopen a dialog.
        if (!lobby || !document.documentElement.dataset.clubTurn) return;
        if (
          event.target instanceof Element &&
          event.target.closest('.club-nav')
        )
          return;
        const target = clubPage();
        if (target.tab !== tab || target.detail !== detail) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      <header className="site-header">
        <a href="/" className="brand">
          <span className="brand-seal">楚</span>
          <span>{t('brand.name')}</span>
        </a>
        <div className="header-tools">
          {!lobby && (
            <>
              <button
                className="text-button icon-tool"
                aria-label={t('room.flip')}
                title={t('room.flip')}
                onClick={() => {
                  setFlipped(!flipped);
                  setSelected(null);
                }}
              >
                <RotateCw size={17} />
              </button>
              <button
                className="text-button icon-tool"
                aria-label={t(
                  sound ? 'room.sound.off.label' : 'room.sound.on.label',
                )}
                title={t(sound ? 'room.sound.off' : 'room.sound.on')}
                onClick={toggleSound}
              >
                {sound ? <Volume2 size={17} /> : <VolumeX size={17} />}
              </button>
            </>
          )}
          {(!lobby || connection === 'offline') && (
            <button
              title={t(
                connection === 'online'
                  ? 'room.connected'
                  : 'room.reconnect.hint',
              )}
              aria-label={t('room.reconnect.label')}
              className={`text-button connection-${connection}`}
              onClick={reconnect}
            >
              {connection === 'online' ? (
                <Wifi size={16} />
              ) : (
                <WifiOff size={16} />
              )}
            </button>
          )}
          {!lobby && (
            <button
              className="text-button rules-button"
              aria-label={t('room.rules')}
              title={t('room.rules')}
              onClick={() => setModal('rules')}
            >
              <BookOpen size={17} />{' '}
              <span className="tool-label">{t('room.rules')}</span>
            </button>
          )}
          {lobby && <LanguageSwitch />}
          {!lobby && <AccountMenu account={account} />}
        </div>
      </header>
      {lobby && !detail && (
        <nav className="club-nav" aria-label={t('brand.name')}>
          <span aria-hidden="true" className="club-cursor" />
          {(
            [
              ['home', 'club.home', House, 'club-start'],
              ['practice', 'review.tab.practice', BookOpen, 'lobby-growth'],
              ['me', 'profile.title', UserRound, 'club-me'],
            ] as const
          ).map(([id, key, Icon, style]) => (
            <button
              type="button"
              className={style}
              key={id}
              aria-current={tab === id ? 'page' : undefined}
              onClick={() => openTab(id)}
            >
              <Icon aria-hidden="true" />
              {t(key)}
            </button>
          ))}
        </nav>
      )}
      {room && (
        <GameTopBar
          back={{ label: t('dock.leave'), href: '/' }}
          title={t('room.friendGame')}
          sub={!room.you && t('room.status.watching')}
          tools={
            <>
              {connectionButton}
              <button
                className="mobile-invite"
                aria-label={t(
                  seated(room) ? 'room.inviteSpectators' : 'room.invite',
                )}
                onClick={copyInvite}
              >
                <Users size={19} />
              </button>
            </>
          }
        />
      )}
      {room?.offer && !asked && (
        <output className="mobile-offer-bar">
          <span>
            {t(
              room.offer.side === room.you
                ? 'room.waitingReply'
                : room.offer.kind === 'draw'
                  ? 'room.offer.draw'
                  : room.offer.kind === 'undo'
                    ? 'room.offer.undo'
                    : 'room.offer.rematch',
            )}
          </span>
          {room.offer.side === room.you ? (
            <button disabled={busy} onClick={() => void action('cancel-offer')}>
              {t('room.offer.withdraw')}
            </button>
          ) : participant ? (
            <>
              <button
                disabled={busy}
                onClick={() => void action('respond', { accept: false })}
              >
                {t('room.offer.decline')}
              </button>
              <button
                className="accept-offer"
                disabled={busy}
                onClick={() => void action('respond', { accept: true })}
              >
                {t(
                  room.offer.kind === 'rematch'
                    ? 'room.offer.acceptRematch'
                    : 'room.offer.accept',
                )}
              </button>
            </>
          ) : null}
        </output>
      )}
      {archiveFailed && (
        <p className="notice" role="alert">
          {t('archive.saveFailed')}
        </p>
      )}
      {account.notice && (
        <output className="notice">
          <span>{account.notice}</span>
          <button
            aria-label={t('notice.dismiss')}
            onClick={account.clearNotice}
          >
            <X size={15} />
          </button>
        </output>
      )}
      {disconnected && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) setDismissed(true);
          }}
        >
          <DialogContent
            className="chess-dialog room-disconnected"
            showCloseButton={false}
          >
            <WifiOff aria-hidden="true" />
            <DialogTitle>{t('club.lost')}</DialogTitle>
            {!retrying &&
              message &&
              'key' in message.text &&
              message.text.key === 'msg.stillOffline' && (
                <output>{t('msg.stillOffline')}</output>
              )}
            {room.clockMinutes && started(room) ? (
              <DialogDescription>{t('club.running')}</DialogDescription>
            ) : null}
            <button
              className="primary-button"
              disabled={retrying}
              onClick={reconnect}
            >
              <RefreshCw size={17} className={retrying ? 'animate-spin' : ''} />
              {t('room.reconnect.label')}
            </button>
          </DialogContent>
        </Dialog>
      )}
      {restored && (
        <output className="room-restored">
          <CircleCheck size={16} />
          {t('msg.restored')}
        </output>
      )}
      {message && !restored && !(room && message.connection) && (
        <output className="notice">
          <span>{notice}</span>
          <button
            aria-label={t('notice.dismiss')}
            onClick={() => setMessage(null)}
          >
            <X size={15} />
          </button>
        </output>
      )}
      {lobby && tab !== 'home' ? (
        <ProfilePage
          account={account}
          name={name}
          growth={growth}
          practice={tab === 'practice'}
          detail={detail}
          onDetail={(next) => openTab(tab, next)}
          onRules={() => setModal('rules')}
          onRename={rename}
        />
      ) : lobby ? (
        <GameLobby
          onDaily={onDaily}
          signedIn={!!account.user}
          friendDisabled={busy}
          leisureRef={leisureSource}
          openCard={modal ? card : null}
          onMap={openMap}
          onOpen={(mode, tile) => {
            setReturnToAI(false);
            cardSource.current = tile;
            setModal(mode);
          }}
        />
      ) : (
        <div className="workspace">
          <section className="play-column">
            {player(flipped ? 'red' : 'black')}
            <div className="board-stage">
              <ChessBoard
                board={preparing && !laid ? bareBoard : board}
                waiting={laid}
                onDeal={() => playSound('deal')}
                onPattern={(_, delay) => playSound('pattern', delay / 1000)}
                selected={selected}
                targets={settings.hints ? targets : []}
                // The last game's record stays in the side panel, but not on the bare board.
                last={preparing && !laid ? null : last}
                onSquare={square}
                mover={
                  analysis ||
                  (review === null &&
                    room &&
                    !preparing &&
                    canPlayLive(room, busy))
                    ? turn
                    : null
                }
                flipped={flipped}
                checkSide={check}
                // The end's stamp lands on the result screen, after the board has shrunk.
                effect={visibleEffect(
                  ended && isEndEffect(boardEffect) ? null : boardEffect,
                  settings,
                )}
                captureEffects={settings.moveEffects}
                animationContext={`${room?.id ?? 'local'}:${room?.round ?? 0}:${analysis ? 'analysis' : review !== null ? 'review' : preparing && !laid ? 'ready' : 'live'}`}
                animate={!!analysis || review === null}
              />
              {room && preparing && readyStage(room)}
            </div>
            {ownSeat}
            {analysis ? (
              <div className="analysis-controls">
                <span>
                  <GitBranch size={17} />{' '}
                  {tn('play.exploring', analysis.moves.length)}
                </span>
                <button
                  className="branch-undo"
                  disabled={analysis.boards.length < 2}
                  onClick={undoAnalysis}
                >
                  <Undo2 size={17} />
                  {t('play.backOne')}
                </button>
                <button
                  onClick={() => {
                    setBoardEffect(null);
                    setAnalysis({
                      ...analysis,
                      boards: [analysis.boards[0]],
                      turns: [analysis.turns[0]],
                      moves: [],
                    });
                    setSelected(null);
                  }}
                >
                  {t('play.reset')}
                </button>
                <button className="branch-return" onClick={exitAnalysis}>
                  <ArrowLeft size={17} />
                  {t('play.backToGame')}
                </button>
              </div>
            ) : review !== null ? (
              <div className="analysis-controls">
                <span>{t('play.replay', { n: reviewIndex })}</span>
                <button
                  className="review-step"
                  aria-label={t('play.replay.prev')}
                  disabled={!reviewIndex}
                  onClick={() => navigate(reviewIndex - 1)}
                >
                  <ChevronLeft size={17} />
                </button>
                <button
                  className="review-step"
                  aria-label={t('play.replay.next')}
                  disabled={reviewIndex >= historyMoves.length}
                  onClick={() => navigate(reviewIndex + 1)}
                >
                  <ChevronRight size={17} />
                </button>
                <button onClick={startAnalysis}>
                  <GitBranch size={17} />
                  {t('play.exploreFromHere')}
                </button>
                <button
                  onClick={() => {
                    setReview(null);
                    setSelected(null);
                  }}
                >
                  {t('play.backToGame')}
                </button>
              </div>
            ) : (
              <GameActions
                canUndo={canAct && !!room?.you && canUndo(room, room.you)}
                canDraw={canOfferDraw}
                canResign={canAct && !room?.result}
                canRematch={canAct && !room?.offer}
                onUndo={() => void undoAndContinue()}
                onAnalysis={startAnalysis}
                onDraw={() => void action('offer-draw')}
                onResign={() => setConfirm('resign')}
                onRematch={() => setConfirm('rematch')}
              />
            )}
            {/* A finished game's next steps are on the result screen. */}
          </section>
          <aside className="room-column">
            <section className="room-line">
              <div className="room-meta">
                <span>
                  {room.you
                    ? t('room.youPlay.meta', {
                        side: t(
                          room.you === 'red'
                            ? 'side.red.short'
                            : 'side.black.short',
                        ),
                        time: timingText(room),
                      })
                    : t('room.status.watching')}
                </span>
                {participant && (
                  <button
                    disabled={!started(room) || busy || !!room.offer}
                    onClick={() => setConfirm('rematch')}
                  >
                    <RefreshCw size={14} /> {t('room.rematch')}
                  </button>
                )}
                {/* While the 准备 card is up it carries 邀请 itself. */}
                {(seated(room) || !preparing) && (
                  <button
                    className="room-link"
                    title={t('room.copyRoomLink')}
                    onClick={copyInvite}
                  >
                    <Users size={14} /> {t('room.invite')}
                  </button>
                )}
              </div>
            </section>
            {room?.offer && !asked && (
              <section className="panel offer-panel">
                <Handshake size={24} />
                <h3>
                  {room.offer.side === room.you
                    ? t('room.waitingReply')
                    : t(
                        room.offer.kind === 'draw'
                          ? 'room.offer.panel.draw'
                          : room.offer.kind === 'undo'
                            ? 'room.offer.panel.undo'
                            : 'room.offer.panel.rematch',
                        { side: sideName(locale, room.offer.side) },
                      )}
                </h3>
                {room.offer.kind === 'rematch' && (
                  <p>{t('room.offer.rematchNote')}</p>
                )}
                {room.you === room.offer.side ? (
                  <button
                    className="secondary-button"
                    disabled={busy}
                    onClick={() => void action('cancel-offer')}
                  >
                    {t('room.offer.withdrawInvite')}
                  </button>
                ) : participant ? (
                  <div className="button-pair">
                    <button
                      className="secondary-button"
                      disabled={busy}
                      onClick={() => void action('respond', { accept: false })}
                    >
                      {t('room.offer.decline')}
                    </button>
                    <button
                      className="primary-button compact"
                      disabled={busy}
                      onClick={() => void action('respond', { accept: true })}
                    >
                      {t('room.offer.accept')}
                    </button>
                  </div>
                ) : null}
              </section>
            )}
            {scorePanel()}
          </aside>
        </div>
      )}
      {room && (
        <>
          <MobileDock
            onRecord={() => setSheet('record')}
            exploring={!!analysis}
            // The finished game stays explorable at the 准备 table until the next one starts.
            canExplore={(!preparing && started(room)) || !!room.result}
            onExplore={analysis ? exitAnalysis : startAnalysis}
            messages={room.chat}
            you={room.you}
            names={room.players}
            chat={chat}
            setChat={setChat}
            participant={participant}
            busy={saying}
            canUndo={
              analysis
                ? !!analysis.moves.length
                : canAct && !!room.you && canUndo(room, room.you)
            }
            canDraw={canOfferDraw}
            canResign={canAct && !room.result}
            waiting={!!preparing}
            viewportStyle={viewportStyle}
            onUndo={analysis ? undoAnalysis : () => void undoAndContinue()}
            onDraw={() => void action('offer-draw')}
            onResign={() => setConfirm('resign')}
            onSend={sendChat}
            onQuick={say}
          />
          <GameSheet
            open={sheet === 'record'}
            onOpenChange={(open) => setSheet(open ? 'record' : null)}
            title={t('record.title')}
            description={tn('record.description', historyMoves.length, {
              round: room.round,
            })}
            action={
              <div className="record-tools">
                <button
                  className="sheet-close-button"
                  aria-label={t('room.rules')}
                  title={t('room.rules')}
                  onClick={() => {
                    setSheet(null);
                    setModal('rules');
                  }}
                >
                  <BookOpen size={19} />
                </button>
                {participant && rematchButton && (
                  <button
                    className="sheet-close-button"
                    aria-label={rematchButton.label}
                    title={rematchButton.label}
                    disabled={rematchButton.disabled}
                    onClick={() => {
                      setSheet(null);
                      void rematch();
                    }}
                  >
                    <RefreshCw size={19} />
                  </button>
                )}
              </div>
            }
          >
            {scorePanel()}
          </GameSheet>
        </>
      )}
      <Dialog
        key={lobby ? 'lobby' : 'room'}
        open={modal !== null}
        onOpenChange={(open) => {
          if (!open) dismissDialog();
        }}
      >
        <ClubDialogContent
          card={card}
          source={card === 'leisure' ? leisureSource : cardSource}
          // The link to copy by hand is the small window, as at a leisure table.
          className={
            shown === 'invite'
              ? 'small-window'
              : `chess-dialog sm:max-w-[430px] ${shown === 'create' ? 'create-dialog' : ''}`
          }
        >
          {dialogHeading}
          {shown === 'leisure' && (
            <>
              <LeisureOptions
                busy={busy}
                initialAI={returnToAI}
                connecting={!ready && connection === 'loading'}
                onPlay={(mode, ai) =>
                  void changeTable(true, () => {
                    if (!ai) {
                      setReturnToAI(false);
                      setOpening(mode);
                      void action('create-leisure', { mode });
                      return;
                    }
                    history.pushState({ leisure: mode }, '');
                    setModal(null);
                    setLeisure(mode);
                  })
                }
              />
              {message && 'error' in message.text && (
                <p role="alert">{notice}</p>
              )}
            </>
          )}
          {shown === 'ai' && <LobbyAiSetup />}
          {(shown === 'invite' || shown === 'rules') && (
            <DialogDescription>
              {t(
                shown === 'invite'
                  ? 'msg.copyManually'
                  : 'dialog.rules.description',
              )}
            </DialogDescription>
          )}
          {shown === 'create' && giving && handicapPage(giving, createSide)}
          {shown === 'create' && !giving && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void action('create', {
                  name,
                  clock: chosenClock(),
                  side: createSide,
                  undo: createUndo,
                  off: seenBy(createOff, createSide),
                });
              }}
            >
              <fieldset className="side-choice">
                <legend className="field-label">{t('ai.setup.side')}</legend>
                <div>
                  {(['red', 'black'] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      aria-pressed={createSide === side}
                      className={createSide === side ? 'selected' : ''}
                      onClick={() => setCreateSide(side)}
                    >
                      <SideStone side={side} />
                      {t(
                        side === 'red'
                          ? 'ai.setup.redPlain'
                          : 'ai.setup.blackPlain',
                      )}
                    </button>
                  ))}
                </div>
              </fieldset>
              {timingFields()}
              {message && 'error' in message.text && (
                <p role="alert">{notice}</p>
              )}
              <button className="primary-button" disabled={busy}>
                {t(busy ? 'dialog.preparing' : 'dialog.create')}
                <ArrowRight size={17} />
              </button>
            </form>
          )}
          {shown === 'invite' && (
            <input
              className="field-input invite-url"
              aria-label={t('dialog.inviteLink')}
              value={inviteUrl}
              readOnly
              onFocus={(e) => e.target.select()}
              onClick={(e) => e.currentTarget.select()}
            />
          )}
          {shown === 'name' && nameForm}
          {shown === 'rules' && (
            <div className="rules-content">
              {([1, 2, 3, 4, 5] as const).map((n) => (
                <p key={n}>
                  <strong>{t(`rules.${n}.title`)}</strong>
                  <br />
                  {t(`rules.${n}.body`)}
                </p>
              ))}
              <a
                href="https://www.wxf-xiangqi.org/images/wxf-rules/2018_World_XiangQi_Rules_English2018.pdf"
                target="_blank"
                rel="noreferrer"
                className="rules-source"
              >
                {t('rules.source')}
              </a>
            </div>
          )}
        </ClubDialogContent>
      </Dialog>
      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        <AlertDialogContent className="small-window">
          <button
            className="dialog-x"
            aria-label={t('dialog.close')}
            onClick={() => setConfirm(null)}
          >
            <X size={18} />
          </button>
          <AlertDialogTitle>
            {t(
              confirming === 'resign'
                ? 'dialog.resign.title'
                : 'dialog.rematch.title',
            )}
          </AlertDialogTitle>
          {confirming === 'rematch' && (
            <AlertDialogDescription>
              {t('dialog.rematch.body')}
            </AlertDialogDescription>
          )}
          <div className="window-actions">
            <button onClick={() => setConfirm(null)}>
              {t('dialog.think')}
            </button>
            <button
              disabled={busy}
              onClick={async () => {
                if (
                  await action(
                    confirming === 'resign' ? 'resign' : 'offer-rematch',
                  )
                )
                  setConfirm(null);
              }}
            >
              {t(
                confirming === 'resign'
                  ? 'dialog.resign.confirm'
                  : 'dialog.rematch.confirm',
              )}
            </button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={!!asked}
        // Only 婉拒 or 同意 closes it; it goes once the offer has been answered or withdrawn.
        onOpenChange={() => {}}
      >
        <AlertDialogContent className="small-window offer-dialog">
          <AlertDialogTitle>
            {question &&
              t(
                question.kind === 'draw'
                  ? 'room.offer.panel.draw'
                  : 'room.offer.panel.undo',
                { side: sideName(locale, question.side) },
              )}
          </AlertDialogTitle>
          <OfferAnswer
            key={question?.kind}
            className="window-actions"
            busy={busy}
            onAnswer={(accept) => void action('respond', { accept })}
          />
        </AlertDialogContent>
      </AlertDialog>
      {termsDialog}
      {/* Stays mounted with the room: a take-back or rematch the other side agrees to
          closes it, and it leaves the way ✕ does rather than vanishing. */}
      {room && (
        <ResultScreen
          open={resultScreen.open}
          board={board}
          flipped={flipped}
          last={last}
          checkSide={check}
          result={room.result}
          viewer={room.you ?? null}
          players={{
            red: { name: playerName(locale, room.players.red?.name ?? '') },
            black: {
              name: playerName(locale, room.players.black?.name ?? ''),
            },
          }}
          round={room.round}
          record={
            room.you && opponent
              ? {
                  id: `friend:${room.id}:${room.round}`,
                  name: playerName(locale, opponent.name),
                  scope: `room:${room.id}`,
                }
              : null
          }
          link={recordLink(
            location.origin,
            startPosition(room),
            historyMoves,
            room.result?.winner,
          )}
          effect={boardEffect}
          animate={settings.resultEffects}
          onStamp={(kind, delay) => playSound(kind, delay)}
          steam={{
            label: steamButton?.label,
            disabled: steamButton?.disabled,
            onClick: steam,
          }}
          rematch={{
            label: rematchButton?.label,
            disabled: rematchButton?.disabled,
            onClick: rematch,
          }}
          review={{
            disabled: !historyMoves.length,
            onClick: () => void openReview(),
          }}
          onClose={resultScreen.close}
        />
      )}
    </main>
  );
}
