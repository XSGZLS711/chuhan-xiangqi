'use client';
/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: plain links between the site's screens stay in this document (web/router.ts) and still open in a new tab. */
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type SyntheticEvent,
} from 'react';
import { flushSync } from 'react-dom';
import {
  Bot,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Flag,
  GitBranch,
  LogOut,
  Download,
  Eye,
  Handshake,
  Lightbulb,
  RotateCcw,
  ScrollText,
  Settings2,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import ChessBoard, { type BoardArrow } from './chess-board';
import { GameActionBar, GameTopBar, type GameAction } from './game-bars';
import { EvalChart } from './eval-chart';
import CapturedTray from './captured-tray';
import GameRecord from './game-record';
import GameAnalysisControls from './game-analysis-controls';
import { useGameAnalysis } from '@/lib/use-game-analysis';
import { ratingReviewSelection } from '@/lib/analysis-review';
import GameSheet from './game-sheet';
import { AiSetupFields, EngineCredit } from './ai-setup';
import OpeningPicker, { OpeningRow } from './opening-picker';
import { closeStep, openStep } from './step-motion';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
} from './ui/alert-dialog';
import { DropdownMenuItem } from './ui/dropdown-menu';
import {
  AI_LEVELS,
  boardFen,
  aiAcceptsDraw,
  aiMovePause,
  aiOffersDraw,
  answerAiDraw,
  canUndoAiTurn,
  createAiMatch,
  describeLine,
  engineMove,
  evaluationLabel,
  historyPosition,
  levelName,
  offerAiDraw,
  pauseLeft,
  playAiMove,
  resignAiMatch,
  ruleSafeMoves,
  loadAiSetup,
  parseAiLaunch,
  saveAiSetup,
  slipMove,
  squareToEngine,
  undoAiTurn,
  type AiLevel,
  type AiMatch,
  type AiSetup,
  type EngineInfo,
} from '@/lib/ai-game';
import {
  createOpeningMatch,
  changeSides,
  openingQuery,
  openingReply,
  parseOpeningLaunch,
  type Opening,
  type OpeningPlan,
} from '@/lib/opening-practice';
import {
  goalReached,
  hasGoal,
  parsePlay,
  parseWork,
  planFor,
  playQuery,
  workMatch,
  workSetup,
  type OwnEndgame,
  type Work,
} from '@/lib/workshop';
import { countWork } from '@/lib/opening-store';
import { StartWork, useWorkNote } from './work-dialog';
import { handicapText } from '@/lib/handicap';
import { errorInfo, errorText, type ErrorInfo } from '@/lib/errors';
import { playerName, reasonText, sideName } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { BrowserEngine, aiBase, prepareAiPage } from '@/lib/ai-engine';
import { reportClientError } from '@/lib/telemetry';
import { useAutoArchive } from '@/lib/use-auto-archive';
import { findArchivedGame } from '@/lib/archive-sync';
import { Streak } from './club-marks';
import { usePuzzleTitle } from './puzzle-title';
import ReviewScreen, { type ReviewResume } from '@/components/review-screen';
import ResultScreen from '@/components/result-screen';
import {
  endSounds,
  isEndEffect,
  useResultScreen,
} from '@/components/result-state';
import {
  replayArchive,
  archiveGame,
  archiveLabel,
  type ArchivedGame,
} from '@/lib/archive';
import { useAccount } from '@/lib/use-account';
import {
  endgamesChanged,
  useEndgameSync,
  onEndgamesSynced,
} from '@/lib/endgame-sync';
import { useEffectSettings } from '@/lib/use-effect-settings';
import { visibleEffect } from '@/lib/effect-settings';
import { DEAL, dealDelay, type MoveStyle } from '@/lib/motion';
import { changeCard } from '@/web/puzzle-transition';
import { tableTurn } from '@/web/table-transition';
import { navigate as goTo } from '@/web/router';
import { feedbackSounds, GameAudio, soundPan } from '@/lib/game-audio';
import {
  branchFeedback,
  effectDuration,
  endingKey,
  updateFeedback,
  type BoardEffect,
  type FeedbackRoom,
  type SoundKind,
} from '@/lib/presentation';
import {
  hasLegalMove,
  inCheck,
  legalMove,
  legalTargets,
  moveBoard,
  opposite,
  type Board,
  type Side,
} from '@/lib/xiangqi';
import Waiting from './waiting';
import { useGameViewport } from '@/lib/use-game-viewport';
import {
  isOpening,
  parseFen,
  startPosition,
  type Position,
} from '@/lib/position';
import {
  parseRecordLink,
  replayRecord,
  recordLink,
  recordQuery,
  recordText,
  type ImportedRecord,
} from '@/lib/record';
import PositionEditor, { useEditorHistory } from './position-editor';
import EndgameList, { LikeButton, StarRow, levelDisc } from './endgame-list';
import {
  inBand,
  isMatePuzzle,
  levelAccess,
  mateQuery,
  mateReply,
  mateSeries,
  nextUnlit,
  parseBand,
  targetMate,
  type MateDrill,
} from '@/lib/mate-drills';
import {
  dailyCap,
  dailyPuzzle,
  dayNumber,
  saveDaily,
  saveDailyHelp,
  trainingDays,
  streak,
  trainingStorage,
  trainingSession,
  watchTrainingSession,
} from '@/lib/training';
import PuzzleResult from './puzzle-result';
import MateResult from './mate-result';
import {
  endgameState,
  levelPlace,
  findEndgame,
  loadEndgames,
  loadedEndgames,
  nextLevel,
  readCooling,
  readLiked,
  readStars,
  readPractised,
  savePractised,
  isOpen,
  readAttempt,
  saveAttempt,
  saveHelp,
  saveLast,
  savePass,
  saveStars,
  starsFor,
  keepUnsaved,
  unsavedStars,
  toggleLiked,
  type Cooling,
  type Endgame,
  type LevelAttempt,
  type Stars,
} from '@/lib/endgames';
import RecordExport from './record-export';
import { gamePhases, SCORE_CAP, type ReviewPoint } from '@/lib/review';

type Branch = { boards: Board[]; turns: Side[]; base: string; moves: string[] };
const search = () => new URLSearchParams(location.search);

/** crypto.randomUUID exists only in a secure context; a page served over http has none. */
const newSessionId = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
/** A short stable name for an imported game, so its analysis is cached under one id. */
function recordId(query: string) {
  let hash = 2166136261;
  for (let i = 0; i < query.length; i++)
    hash = Math.imul(hash ^ query.charCodeAt(i), 16777619);
  return `import:${(hash >>> 0).toString(36)}:${query.length}`;
}
type AnalysisResult = { key: string; info: EngineInfo };
/** Red's advantage in centipawns, a mate counted as the most there is. */
function infoValue(info: EngineInfo) {
  if (info.mate !== undefined)
    return info.mate > 0 ? SCORE_CAP : info.mate < 0 ? -SCORE_CAP : 0;
  return Math.max(-SCORE_CAP, Math.min(SCORE_CAP, info.cp ?? 0));
}
/** Red's share of the bar. */
function redShareOf(info: EngineInfo | null) {
  if (info?.mate !== undefined)
    return info.mate > 0 ? 96 : info.mate < 0 ? 4 : 50;
  return 50 + 44 * Math.tanh((info?.cp ?? 0) / 500);
}
/** A sentence with its move in bold, as the hint's bubble says it. */
function withMove(text: string, move: string) {
  const [before, ...after] = text.split(move);
  if (!after.length) return text;
  return (
    <>
      {before}
      <b>{move}</b>
      {after.join(move)}
    </>
  );
}

function puzzleMatch(puzzle: Endgame) {
  return createAiMatch('red', 'grandmaster', 1, parseFen(puzzle.fen));
}
/** A level as its try left it (`saveAttempt`), when every move kept still plays. */
function resumedMatch(puzzle: Endgame, moves: LevelAttempt['moves']) {
  let match = puzzleMatch(puzzle);
  for (const [from, to] of moves) {
    const { room } = match;
    if (room.result || !legalMove(room.board, from, to, room.turn)) return null;
    match = playAiMove(match, from, to);
  }
  return match;
}
type Resumed = { attempt: LevelAttempt; match: ReturnType<typeof puzzleMatch> };
/** Whether the browser loaded this page again in place (a reload, a page the phone had put
 * away while the app was out of sight, a step through history) instead of following a link.
 * Safari before 15 does not say, and starts the level over as it always did. */
function loadedAgain() {
  const entry = performance.getEntriesByType?.('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  return entry?.type === 'reload' || entry?.type === 'back_forward';
}
function dailyHelp(day: number, puzzle: Endgame) {
  const cap = dailyCap(trainingStorage(), day, puzzle.id);
  return { hint: cap < 3, answer: cap === 1 };
}

export default function AiGame({
  dailyEntry,
  hosted,
}: {
  dailyEntry?: { library: readonly Endgame[]; back: () => void };
  /** Shown as a page of the site (web/club.tsx), which leaves history to
   * the editor while it holds entries of its own. `restored`: loaded again in
   * place or by a step through history, so a level goes on from where it was. */
  hosted?: {
    hold: (held: boolean) => void;
    restored: boolean;
  };
}) {
  const goHome = (to: string) => goTo(to);
  const workNote = useWorkNote();
  const { locale, t, tn, notation } = useLocale();
  const { settings } = useEffectSettings();
  const account = useAccount();
  const [drillSession] = useState(() => trainingSession(trainingStorage()));
  useEndgameSync(!!account.user);
  const sound = settings.sound;
  const [sessionId, setSessionId] = useState(newSessionId);
  const [archiveId, setArchiveId] = useState(() =>
    new URLSearchParams(location.search).get('game'),
  );
  const [archived, setArchived] = useState<ArchivedGame | null>(null);
  const [archiveLoadError, setArchiveLoadError] = useState<ErrorInfo | null>(
    null,
  );
  // A direct visit, a puzzle or a shared game still uses its own entry flow.
  // A link to a work of 棋局工坊 opens on what it is; one from there, already chosen, plays.
  const [launchedWork] = useState(() => {
    const work = parseWork(search());
    return work && { work, setup: parsePlay(search(), work) };
  });
  const [fromWorkshop] = useState(() => search().get('back') === 'workshop');
  const [launchedOpening] = useState(() => {
    if (!launchedWork) return parseOpeningLaunch(search());
    const { work, setup } = launchedWork;
    return work.kind === 'opening' && setup
      ? { ...planFor(work, setup.human), ...setup, gallery: false }
      : null;
  });
  const [offered, setOffered] = useState(
    launchedWork && !launchedWork.setup ? launchedWork.work : null,
  );
  /** The player's own endgame on the table, and whether it has a goal to reach. */
  const [own, setOwn] = useState<OwnEndgame | null>(
    launchedWork?.setup && launchedWork.work.kind === 'endgame'
      ? launchedWork.work
      : null,
  );
  const goal = own && hasGoal(own) ? own : null;
  /** The start of the game on the table when it is not the standard set, and the one the
   * setup dialog has for the next. */
  const [opening, setOpening] = useState<Opening | null>(launchedOpening);
  const [nextOpening, setNextOpening] = useState<OpeningPlan | null>(
    launchedOpening,
  );
  const [picking, setPicking] = useState(false);
  const fromGallery = !!launchedOpening?.gallery;
  const [launch] = useState(
    () =>
      launchedOpening ??
      launchedWork?.setup ??
      (location.search ? null : parseAiLaunch(location.hash)),
  );
  // A lobby entry already has the library. Include the position in the
  // first render so the expanding card never swaps a loader for a board.
  const [initialDaily] = useState(() => {
    if (!dailyEntry) return null;
    const day = dayNumber(new Date());
    const puzzle = dailyPuzzle(dailyEntry.library, day);
    return puzzle ? { puzzle, day } : null;
  });
  const [match, setMatch] = useState(() =>
    initialDaily
      ? puzzleMatch(initialDaily.puzzle)
      : launchedWork
        ? workMatch(
            launchedWork.work,
            launchedWork.setup ??
              workSetup(launchedWork.work, loadAiSetup(trainingStorage())),
          )
        : launchedOpening
          ? createOpeningMatch(launchedOpening, launchedOpening.level)
          : createAiMatch(launch?.human ?? 'red', launch?.level ?? 'medium'),
  );
  const [running, setStarted] = useState(!!launch || !!initialDaily);
  // 摆棋 (`?edit`, optionally `?edit=<FEN>`) and a shared game (`?fen=…&moves=…`) open
  // without the setup dialog.
  const [editing, setEditing] = useState(() => search().has('edit'));
  const editor = useEditorHistory(setEditing);
  useEffect(() => hosted?.hold(!!editor.draft), [hosted, editor.draft]);
  const started = running && !editing && !editor.choosing;
  const [setup, setSetup] = useState(
    () =>
      !launch &&
      !archiveId &&
      !search().has('edit') &&
      !search().has('endgames') &&
      !search().has('endgame') &&
      !search().has('mate') &&
      !search().has('daily') &&
      !search().has('fen') &&
      !search().has('moves'),
  );
  /** The id of the game being replayed from a pasted record or a link, if one is. */
  const [imported, setImported] = useState<string | null>(null);
  /** The move at which an imported game was decided, when the record went on past it. */
  const [importCut, setImportCut] = useState<number | null>(null);
  const [linkError, setLinkError] = useState<ErrorInfo | null>(null);
  /** A set-up position the next game may start from, and whether it will. */
  const [custom, setCustom] = useState<Position | null>(
    own && !goal ? own.position : null,
  );
  const [fromCustom, setFromCustom] = useState(!!custom);
  const [exporting, setExporting] = useState(false);
  // 残局练习: the puzzle being played (`?endgame=<id>`), and the list when a
  // link can't open it. The lobby shows the map itself (`?endgames`).
  const [listing, setListing] = useState(false);
  // Opened at a level (the lobby's 继续): nothing shows until the library has it, rather
  // than the AI page for a moment.
  const [levelPending, setLevelPending] = useState(
    () =>
      !initialDaily &&
      (search().has('endgame') ||
        search().has('daily') ||
        search().has('mate')),
  );
  // The same for a shared game (`?fen=…&moves=…`), until it has been read.
  const [linkPending, setLinkPending] = useState(
    () =>
      !launchedOpening &&
      !launchedWork &&
      (search().has('fen') || search().has('moves')),
  );
  const [mateDrill, setMateDrill] = useState<MateDrill | null>(null);
  const [daily, setDaily] = useState<number | null>(initialDaily?.day ?? null);
  const [puzzle, setPuzzle] = useState<Endgame | null>(
    initialDaily?.puzzle ?? null,
  );
  /** The library, once a puzzle has loaded it: for the level's place and the next one. */
  const [library, setLibrary] = useState<readonly Endgame[] | null>(
    dailyEntry?.library ?? null,
  );
  /** What this puzzle has been helped with, which sets its stars; a retry keeps it. */
  const [help, setHelp] = useState(() =>
    initialDaily
      ? dailyHelp(initialDaily.day, initialDaily.puzzle)
      : { hint: false, answer: false },
  );
  /** Help seen on this level before, until other levels are passed (`saveHelp`). */
  const [cooling, setCooling] = useState<Cooling | null>(null);
  const [priorBest, setPriorBest] = useState<Stars | null>(null);
  const [unsaved, setUnsaved] =
    useState<ReadonlyMap<string, Stars>>(unsavedStars);
  const inTraining = !!archiveId || !!puzzle || listing || levelPending;
  useEffect(() => {
    if (inTraining) return watchTrainingSession(drillSession);
  }, [drillSession, inTraining]);
  /** The levels marked with a heart. */
  const [liked, setLiked] = useState<string[]>(() =>
    readLiked(trainingStorage()),
  );
  /** The try whose end is showing (`puzzleEnd`), or null. */
  const [puzzleResult, setPuzzleResult] = useState<string | null>(null);
  const [human, setHuman] = useState<Side>(() =>
    initialDaily
      ? 'red'
      : (launch?.human ?? loadAiSetup(trainingStorage()).human),
  );
  const [level, setLevel] = useState<AiLevel>(() =>
    initialDaily
      ? 'grandmaster'
      : (launch?.level ?? loadAiSetup(trainingStorage()).level),
  );
  const [engineState, setEngineState] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [engineAttempt, setEngineAttempt] = useState(0);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [review, setReview] = useState<number | null>(null);
  const [reviewResume, setReviewResume] = useState<ReviewResume | null>(null);
  const assisted = useRef(new Set<number>());
  const [branch, setBranch] = useState<Branch | null>(null);
  const [analysisOn, setAnalysisOn] = useState(!initialDaily && !goal);
  const [evaluation, setEvaluation] = useState<AnalysisResult | null>(null);
  /** The engine's view of each position the player was to move in, for the 局势 button
   * and its curve; kept by position, so taking a move back keeps what is still true. */
  const [evals, setEvals] = useState<Record<string, EngineInfo>>({});
  /** The position 提示 was asked for: its move shows (arrow and bubble) until the board
   * changes. In a level, the piece to move is lifted instead (`tipAt`). */
  const [hintAt, setHintAt] = useState<string | null>(null);
  const [tipAt, setTipAt] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'record' | 'analysis' | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [visible, setVisible] = useState(true);
  const [boardEffect, setBoardEffect] = useState<BoardEffect | null>(null);
  const [assetBase, setAssetBase] = useState('./');
  const engineRef = useRef<BrowserEngine | null>(null);
  const pendingHelp = useRef<AbortController | null>(null);
  const [analysisEngine, setAnalysisEngine] = useState<BrowserEngine | null>(
    null,
  );
  const [ratedPly, setRatedPly] = useState<number | null>(null);
  const audioRef = useRef<GameAudio | null>(null);
  const pendingDeal = useRef<number | null>(null);
  const soundRef = useRef(sound);
  const feedbackRef = useRef<FeedbackRoom | null>(null);
  const viewRef = useRef({ live: true, branch: false, results: true });
  // The table keeps its layout behind the setup dialog too, before the first game.
  const viewport = useGameViewport(!editing && !listing);
  const { room } = match;
  const reviewing = review !== null;
  const analysisGame = useMemo(
    () =>
      archived ??
      (started && reviewing && room.result
        ? archiveGame(
            room,
            imported
              ? {
                  id: imported,
                  date: new Date(room.createdAt).toISOString(),
                  mode: { kind: 'friend' },
                  viewerSide: null,
                }
              : {
                  id: `ai:${sessionId}:${room.round}`,
                  date: new Date(room.createdAt).toISOString(),
                  mode: { kind: 'ai', level: match.level },
                  viewerSide: match.human,
                  preset: match.preset,
                },
          )
        : null),
    [
      archived,
      imported,
      started,
      reviewing,
      room,
      sessionId,
      match.level,
      match.human,
      match.preset,
    ],
  );
  const whole = useGameAnalysis(
    analysisGame,
    room,
    analysisEngine,
    reviewing && !branch && !setup && visible && engineState === 'ready',
  );
  const ratedSelection = ratingReviewSelection(
    room.history,
    whole.analysis,
    ratedPly ?? 0,
  );
  // A level, a drill and the daily challenge keep records of their own: 最近对局 is for games.
  const archiveFailed = useAutoArchive(
    room,
    started && !archived && !archiveId && !imported && !puzzle
      ? `ai:${sessionId}:${room.round}`
      : null,
    { kind: 'ai', level: match.level },
    match.human,
    !!account.user,
    match.preset,
  );
  useEffect(() => {
    if (!archiveId) return;
    let active = true;
    void findArchivedGame(archiveId)
      .then((game) => {
        const restored = replayArchive(game);
        if (!active) return;
        setArchived(game);
        setMatch({
          room: restored,
          human: game.viewerSide ?? 'red',
          level: game.mode.kind === 'ai' ? game.mode.level : 'medium',
          revision: 0,
        });
        const requested = Number(search().get('drill'));
        const focus = Number(search().get('focus'));
        setReview(
          Number.isSafeInteger(requested) &&
            game.viewerSide &&
            restored.history[requested - 1]?.side === game.viewerSide
            ? requested - 1
            : search().get('back') === 'book' &&
                Number.isSafeInteger(focus) &&
                game.viewerSide &&
                restored.history[focus - 1]?.side === game.viewerSide
              ? focus
              : 0,
        );
        setStarted(true);
        setSetup(false);
        setSelected(null);
        setBranch(null);
      })
      .catch((error: unknown) => {
        if (active)
          setArchiveLoadError(errorInfo(error, 'archive-load-failed'));
      });
    return () => {
      active = false;
    };
  }, [archiveId]);
  const index =
    review === null
      ? room.history.length
      : Math.min(review, room.history.length);
  const board = branch
    ? branch.boards[branch.boards.length - 1]
    : index < room.history.length
      ? room.history[index].before
      : room.board;
  const turn = branch
    ? branch.turns[branch.turns.length - 1]
    : index < room.history.length
      ? room.history[index].side
      : room.turn;
  const position = branch
    ? branch.base +
      (branch.moves.length
        ? (branch.base.includes(' moves ') ? ' ' : ' moves ') +
          branch.moves.join(' ')
        : '')
    : historyPosition(room, index);
  const evaluationKey = `${match.revision}:${position}`;
  const info = evaluation?.key === evaluationKey ? evaluation.info : null;
  const best = info ? describeLine(board, turn, info.pv, 1, notation)[0] : null;
  const hintOn = hintAt === evaluationKey;
  const hintMove = hintOn && info?.pv[0] ? engineMove(info.pv[0]) : null;
  // A hint shown in exploration also helps with the next drill, but only
  // while the explored line still follows the recorded moves.
  const hintedPly =
    hintMove &&
    branch &&
    analysisGame &&
    branch.moves.every((token, i) => token === analysisGame.moves[index + i])
      ? index + branch.moves.length + 1
      : null;
  useEffect(() => {
    if (hintedPly) assisted.current.add(hintedPly);
  }, [hintedPly]);
  const arrows: BoardArrow[] = hintMove
    ? [{ from: hintMove.from, to: hintMove.to, tone: 'best' }]
    : [];
  // With the analysis on, the move is there already; with it off, 提示 starts a search.
  const searchHint = hintOn && !analysisOn;
  // An archived or imported game is only replayed; there is no live game behind it.
  const fixed = !!archived || !!imported;
  const live = review === null && !branch && !fixed;
  const puzzleState = puzzle
    ? endgameState(
        puzzle,
        room.history.filter((m) => m.side === 'red').length,
        room.result,
        room.turn,
      )
    : null;
  // Once red's moves run out the AI has one last move (`reply`), the mate red had to keep it
  // from when there is one; the level is decided after it, and the AI then stops, or a
  // further move would reopen the level's end.
  const aiTurn =
    started &&
    live &&
    !room.result &&
    room.turn !== match.human &&
    (!puzzleState || puzzleState === 'playing' || puzzleState === 'reply');
  const ai = opposite(match.human);
  // A draw offer waits on the other side: ours on the AI's answer, the AI's on ours.
  const drawOffer =
    started && live && !room.result && room.offer?.kind === 'draw'
      ? room.offer.side
      : null;
  const considering = drawOffer === match.human;
  // The AI's refusal stands until the position changes; asking again would get the same answer.
  const declined =
    live &&
    !room.result &&
    typeof room.note !== 'string' &&
    room.note.key === 'declined' &&
    room.note.side === ai;
  const canDraw =
    started &&
    live &&
    !room.result &&
    room.turn === match.human &&
    !room.offer &&
    !declined &&
    !goal &&
    engineState === 'ready';
  // A decided level stays on the board to look at, but takes no move: red's moves are spent
  // and a further one would start the AI again.
  const canMove =
    started &&
    !setup &&
    (!!branch ||
      (live &&
        (!launch || !!launchedWork || engineState === 'ready') &&
        !room.result &&
        room.turn === match.human &&
        (!puzzleState || puzzleState === 'playing')));
  const targets = selected === null ? [] : legalTargets(board, selected);
  const canUndo = !fixed && canUndoAiTurn(match);
  const ended = live && !!room.result;
  const challengeCap =
    daily !== null && puzzle
      ? dailyCap(trainingStorage(), daily, puzzle.id)
      : 3;
  const puzzleStars = Math.min(
    starsFor(help),
    cooling?.stars ?? 3,
    challengeCap,
  ) as Stars;
  const starCap = daily !== null ? challengeCap : cooling?.stars;
  const puzzleLiked = !!puzzle && liked.includes(puzzle.id);
  function likePuzzle() {
    if (!puzzle) return;
    setLiked(toggleLiked(trainingStorage(), puzzle.id));
    endgamesChanged();
  }
  // The account's progress, once in, may hold hearts and help given on another device.
  useEffect(
    () =>
      onEndgamesSynced(() => {
        setLiked(readLiked(trainingStorage()));
        if (puzzle && daily === null && !mateDrill)
          setCooling(readCooling(trainingStorage()).get(puzzle.id) ?? null);
      }),
    [puzzle, daily, mateDrill],
  );
  const reached = !!goal && live && goalReached(goal, room.result);
  // Taking back the last moves and winning again is still the same try.
  const countedRound = useRef<number | null>(null);
  useEffect(() => {
    if (!goal || !reached || countedRound.current === room.round) return;
    countedRound.current = room.round;
    countWork(trainingStorage(), goal);
  }, [goal, reached, room.round]);
  const redMoves = room.history.filter((m) => m.side === 'red').length;
  const puzzleVerdict = puzzle
    ? room.result
      ? t('endgames.lost')
      : t('endgames.over', { n: puzzle.mate })
    : '';
  const countedWin = useRef<typeof room.result>(null);
  // Taking back the winning move and solving the level again is the same pass of it.
  const passCounted = useRef(false);
  const matched =
    !!mateDrill &&
    !!puzzle &&
    puzzleState === 'solved' &&
    targetMate(puzzle, room.board);
  useEffect(() => {
    if (!puzzle || puzzleState !== 'solved') return;
    const storage = trainingStorage();
    if (trainingSession(storage) !== drillSession) return;
    if (mateDrill) {
      if (
        matched &&
        !help.answer &&
        drillSession !== null &&
        savePractised(storage, puzzle.id)
      ) {
        endgamesChanged();
      }
      return;
    }
    if (daily !== null) {
      saveDaily(storage, daily, puzzle.id, puzzleStars);
      return;
    }
    if (
      !library ||
      countedWin.current === room.result ||
      !isOpen(library, readStars(storage, unsaved), puzzle.id)
    )
      return;
    countedWin.current = room.result;
    if (passCounted.current) saveStars(storage, puzzle.id, puzzleStars);
    else savePass(storage, puzzle.id, puzzleStars);
    passCounted.current = true;
    const passed = readStars(storage, unsaved);
    if ((passed.get(puzzle.id) ?? 0) < puzzleStars) {
      passed.set(puzzle.id, puzzleStars);
      // Keep this tab playable even if the browser rejected the write.
      queueMicrotask(() => setUnsaved(keepUnsaved(puzzle.id, puzzleStars)));
    }
    // The lobby's 继续 goes on to the next level once this one is passed; the level's end,
    // which opens a second later, shows the pass.
    const next = nextLevel(library, puzzle.id);
    saveLast(
      storage,
      next && isOpen(library, passed, next.id) ? next.id : puzzle.id,
    );
    endgamesChanged();
  }, [
    puzzle,
    puzzleState,
    puzzleStars,
    daily,
    mateDrill,
    matched,
    help.answer,
    drillSession,
    library,
    unsaved,
    room.result,
  ]);
  // The try as it stands, for a page the phone loads again (`leftAttempt`). Practice and the
  // daily challenge start over, as they keep their own marks.
  const moves = room.history;
  useEffect(() => {
    if (!puzzle || daily !== null || mateDrill) return;
    saveAttempt(trainingStorage(), {
      id: puzzle.id,
      moves: moves.map((move) => [move.from, move.to]),
      hint: help.hint,
      answer: help.answer,
      counted: passCounted.current,
      game: sessionId,
      session: drillSession,
    });
  }, [
    puzzle,
    daily,
    mateDrill,
    moves,
    help.hint,
    help.answer,
    sessionId,
    drillSession,
  ]);
  // The level's end opens once its stamp has landed on the board; it belongs to that try.
  const puzzleDecided = puzzleState === 'solved' || puzzleState === 'failed';
  const puzzleOutcome =
    puzzleState === 'solved' ? t('endgames.won') : puzzleVerdict;
  const movesLeft = puzzle
    ? tn('endgames.left', Math.max(0, puzzle.mate - redMoves))
    : '';
  const puzzleEnd =
    puzzle && puzzleDecided
      ? `${puzzle.id}:${room.round}:${room.history.length}:${puzzleState}`
      : null;
  useEffect(() => {
    if (!puzzle || !puzzleEnd) return;
    const timer = setTimeout(
      () => {
        if (daily === null && !mateDrill)
          setCooling(readCooling(trainingStorage()).get(puzzle.id) ?? null);
        setPuzzleResult(puzzleEnd);
      },
      settings.resultEffects ? 1100 : 650,
    );
    return () => clearTimeout(timer);
  }, [puzzle, puzzleEnd, daily, mateDrill, settings.resultEffects]);
  const puzzleTitle = usePuzzleTitle();
  const puzzleLevel = useMemo(
    () => (puzzle && library ? levelPlace(library, puzzle) : null),
    [puzzle, library],
  );
  const series = useMemo(
    () =>
      mateDrill && !mateDrill.fromMap && puzzle?.pattern && library
        ? mateSeries(library, puzzle.pattern, mateDrill.band)
        : [],
    [mateDrill, puzzle, library],
  );
  const mateIndex = series.findIndex((item) => item.id === puzzle?.id);
  const nextMate =
    mateIndex < 0
      ? null
      : nextUnlit(series, readPractised(trainingStorage()), series[mateIndex]);
  const followingLevel =
    puzzle &&
    library &&
    !mateDrill &&
    daily === null &&
    puzzleState === 'solved'
      ? nextLevel(library, puzzle.id)
      : null;
  const target =
    mateDrill && puzzle?.pattern ? t(`pattern.${puzzle.pattern}`) : null;
  const [answerOpen, setAnswerOpen] = useState(false);
  const dailyStreak =
    daily === null ? 0 : streak(trainingDays(trainingStorage()), daily);
  function requestAnswer() {
    if (daily !== null && !help.answer) setAnswerOpen(true);
    else void puzzleAnswer();
  }
  const resultScreen = useResultScreen(
    started && live && !puzzle ? endingKey(sessionId, room) : null,
    ended,
    room.result,
  );

  function onInteraction(event: SyntheticEvent) {
    if (
      (puzzle || dailyEntry) &&
      event.target instanceof Element &&
      event.target.closest('.game-top-back, .leave-tool, .brand')
    )
      return;
    unlockSound();
  }
  function unlockSound() {
    if (!soundRef.current) return;
    audioRef.current ??= new GameAudio();
    audioRef.current.unlock();
  }
  useLayoutEffect(() => {
    if (!launch) return;
    if (!location.search)
      window.history.replaceState(null, '', location.pathname);
    // The lobby's AI setup turning into this table (web/club.tsx).
    const tableReady = tableTurn();
    if (!tableReady) {
      unlockSound();
      return;
    }
    // Opening the audio device can block the entire animation.
    // The pieces are already moving, so subtract the elapsed deal time,
    // capped at the first landing (the central soldier on square 31).
    let active = true;
    const start = () => {
      if (!active) return;
      unlockSound();
      if (pendingDeal.current !== null) {
        const elapsed = performance.now() - pendingDeal.current;
        pendingDeal.current = null;
        const first = dealDelay(31) + DEAL.durationMs * DEAL.knockAt;
        playSound('deal', -Math.min(elapsed, first) / 1000);
      }
    };
    void tableReady.then(start, start);
    return () => {
      active = false;
    };
  }, [launch, launchedOpening]);
  function playSound(
    kind: SoundKind,
    delay = 0,
    pan = 0,
    style: MoveStyle = 'glide',
  ) {
    if (soundRef.current) audioRef.current?.play(kind, delay, pan, style);
  }

  useEffect(() => {
    viewRef.current = {
      live: review === null && !branch && !fixed,
      branch: !!branch,
      // A puzzle ends on its own banner, not the result screen.
      results: !puzzle,
    };
  }, [review, branch, fixed, puzzle]);
  useEffect(() => {
    soundRef.current = sound;
    if (!sound) audioRef.current?.silence();
  }, [sound]);
  useEffect(() => () => audioRef.current?.close(), []);
  useEffect(() => {
    if (!boardEffect) return;
    const timer = setTimeout(
      () => setBoardEffect(null),
      effectDuration(boardEffect.kind),
    );
    return () => clearTimeout(timer);
  }, [boardEffect]);
  // Both sides' moves, undo and results share the friend room's sounds and overlays.
  useEffect(() => {
    const { room: next } = match;
    const current: FeedbackRoom = {
      id: next.id,
      round: next.round,
      version: match.revision,
      history: next.history,
      result: next.result,
      turn: next.turn,
      board: next.board,
    };
    const previous = feedbackRef.current;
    feedbackRef.current = current;
    if (!previous) return;
    const feedback = updateFeedback(previous, current);
    feedbackSounds(
      endSounds(
        feedback.sounds,
        viewRef.current.live && viewRef.current.results,
      ),
      next.history.at(-1),
      match.human === 'black',
    ).forEach((sound) => playSound(...sound));
    if (feedback.reset) setBoardEffect(null);
    if (feedback.effect && viewRef.current.live)
      setBoardEffect(feedback.effect);
  }, [match]);

  useEffect(() => {
    let disposed = false;
    let engine: BrowserEngine | undefined;
    void (async () => {
      try {
        await prepareAiPage();
        if (disposed) return;
        setAssetBase(aiBase().href);
        engine = new BrowserEngine();
        engineRef.current = engine;
        await engine.ready;
        if (!disposed) {
          setAnalysisEngine(engine);
          setEngineState('ready');
        }
      } catch (e) {
        if (!disposed) {
          setEngineState('error');
          setError(errorInfo(e, 'engine-prepare-failed'));
          reportClientError('engine', e);
        }
      }
    })();
    return () => {
      disposed = true;
      engine?.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [engineAttempt]);

  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);

  // Follow the external engine search: the AI's move, its answer to a draw, or the analysis.
  /* oxlint-disable react/react-compiler */
  useEffect(() => {
    const engine = engineRef.current;
    if (
      !engine ||
      engineState !== 'ready' ||
      whole.busy ||
      !started ||
      setup ||
      !visible ||
      ended ||
      (!aiTurn && !analysisOn && !considering && !searchHint) ||
      !hasLegalMove(board, turn)
    )
      return;
    // Keep a prescribed reply out of the search (including beginner slips).
    // A restart, an undo or leaving live play cancels the pending move.
    const prescribed = aiTurn
      ? opening
        ? openingReply(opening, match)
        : mateDrill && puzzle
          ? mateReply(puzzle, match.room.history)
          : null
      : null;
    if (prescribed && legalMove(board, ...prescribed, turn)) {
      const timer = setTimeout(
        () => {
          setMatch((current) =>
            current === match ? playAiMove(current, ...prescribed) : current,
          );
        },
        aiMovePause(mateDrill ? match.room.history.length : 0),
      );
      return () => clearTimeout(timer);
    }
    const controller = new AbortController();
    const config = aiTurn
      ? AI_LEVELS[match.level]
      : { time: 900, depth: 14, skill: 20 };
    // The AI's move waits for a human pace; the analysis of our own turn does not.
    const since = performance.now();
    // An answer to a draw offer comes at the pace of a reply.
    const pause = aiTurn
      ? aiMovePause(match.room.history.length)
      : considering
        ? aiMovePause(1)
        : 0;
    let reply: ReturnType<typeof setTimeout> | undefined;
    let latest: EngineInfo | null = null;
    // Neither the AI's move nor our recommendation walks into a ruling: a third perpetual
    // check, chase or mate threat loses on the spot.
    const searchMoves = live ? ruleSafeMoves(match.room) : undefined;
    // Only the full-strength search of the player's own turn goes on the curve.
    const record = live && !aiTurn && !considering;
    setError(null);
    void engine
      .search({
        position,
        turn,
        ...config,
        searchMoves,
        signal: controller.signal,
        onInfo: (next) => {
          latest = next;
          setEvaluation({ key: evaluationKey, info: next });
          if (record) setEvals((all) => ({ ...all, [position]: next }));
        },
      })
      .then((token) => {
        if (controller.signal.aborted) return;
        if (considering) {
          const accept = aiAcceptsDraw(match, latest);
          reply = setTimeout(
            () => {
              if (controller.signal.aborted) return;
              setMatch((current) =>
                current === match
                  ? answerAiDraw(current, opposite(current.human), accept)
                  : current,
              );
            },
            pauseLeft(pause, performance.now() - since),
          );
          return;
        }
        if (!aiTurn) return;
        // The weakest levels now and then play a move at random instead.
        const slip = slipMove(match.room, AI_LEVELS[match.level]);
        const move = token && engineMove(slip ?? token);
        if (!move || !legalMove(board, move.from, move.to, turn)) {
          setEngineState('error');
          setError(errorInfo(null, 'engine-no-move'));
          return;
        }
        const offer = !goal && aiOffersDraw(match, latest);
        reply = setTimeout(
          () => {
            if (controller.signal.aborted) return;
            // A result belongs to this exact match object, never a later undo/restart.
            setMatch((current) => {
              if (current !== match) return current;
              const next = playAiMove(current, move.from, move.to);
              return offer ? offerAiDraw(next, opposite(next.human)) : next;
            });
            setSelected(null);
          },
          pauseLeft(pause, performance.now() - since),
        );
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        setEngineState('error');
        setError(errorInfo(e, 'search-failed'));
      });
    return () => {
      controller.abort();
      clearTimeout(reply);
    };
  }, [
    match,
    started,
    setup,
    visible,
    engineState,
    position,
    turn,
    aiTurn,
    opening,
    goal,
    mateDrill,
    puzzle,
    considering,
    live,
    ended,
    analysisOn,
    searchHint,
    evaluationKey,
    board,
    whole.busy,
  ]);

  /* oxlint-enable react/react-compiler */
  function retryEngine() {
    setEngineState('loading');
    setError(null);
    setEngineAttempt((n) => n + 1);
  }
  function chooseHuman(side: Side) {
    if (side !== human && nextOpening) setNextOpening(changeSides(nextOpening));
    setHuman(side);
  }
  function closeSetup() {
    setPicking(false);
    if (editor.choosing) window.history.back();
    else if (started) setSetup(false);
    else goHome('/');
  }
  function start() {
    if (editor.choosing || (editor.draft && imported)) {
      editor.play();
      setSessionId(newSessionId());
    }
    const round = started && !imported ? room.round + 1 : 1;
    const from = fromCustom && custom ? custom : undefined;
    const next = !from && nextOpening ? { ...nextOpening, human } : null;
    if (next) {
      saveAiSetup(trainingStorage(), { level, human });
      // Its name stays in the address of a game that leads back to 棋局工坊.
      window.history.replaceState(
        null,
        '',
        '?' +
          (fromWorkshop && next.name
            ? playQuery(
                { kind: 'opening', side: human, plan: next },
                { human, level },
              )
            : openingQuery(next, level, fromGallery)),
      );
      deal(createOpeningMatch(next, level, round), next);
      return;
    }
    const kept = own && from === own.position ? own : null;
    window.history.replaceState(
      null,
      '',
      kept && fromWorkshop
        ? '?' + playQuery(kept, { human, level })
        : location.pathname,
    );
    saveAiSetup(trainingStorage(), from ? { level } : { level, human });
    deal(createAiMatch(human, level, round, from), null, kept);
  }
  /** Plays a work a link offered. The address stays, to open it again or send it on. */
  function startWork(work: Work, setup: AiSetup) {
    unlockSound();
    setOffered(null);
    setHuman(setup.human);
    setLevel(setup.level);
    if (work.kind === 'opening') {
      saveAiSetup(trainingStorage(), setup);
      const plan = planFor(work, setup.human);
      setNextOpening(plan);
      deal(workMatch(work, setup), { ...plan, human: setup.human });
      return;
    }
    if (hasGoal(work)) setAnalysisOn(false);
    else {
      saveAiSetup(trainingStorage(), { level: setup.level });
      setCustom(work.position);
      setFromCustom(true);
    }
    deal(workMatch(work, setup), null, work);
  }
  function retryGoal() {
    if (goal) deal(workMatch(goal, match, room.round + 1), null, goal);
  }
  /** Puts a new game on the table. */
  function deal(
    next: AiMatch,
    from: Opening | null,
    endgame: OwnEndgame | null = null,
  ) {
    setReviewResume(null);
    assisted.current.clear();
    setRatedPly(null);
    setArchived(null);
    setArchiveId(null);
    setArchiveLoadError(null);
    setImported(null);
    setImportCut(null);
    setDaily(null);
    setMateDrill(null);
    setPuzzle(null);
    setOpening(from);
    setOwn(endgame);
    setMatch(next);
    setStarted(true);
    setSetup(false);
    setReview(null);
    setBranch(null);
    setSelected(null);
    setEvaluation(null);
    setEvals({});
    setHintAt(null);
    setSheet(null);
  }
  /** Replay a pasted record or a shared game: its moves until one decides it, then the
   * board, the engine's view and 推演 as for a saved game. */
  function loadRecord(record: ImportedRecord) {
    const next = replayRecord(record, level);
    const played = next.room.history.length;
    setReviewResume(null);
    assisted.current.clear();
    const query = recordQuery(record.start, record.moves.slice(0, played));
    setImported(recordId(query));
    setDaily(null);
    setMateDrill(null);
    setPuzzle(null);
    setOpening(null);
    setOwn(null);
    setImportCut(played < record.moves.length ? played : null);
    setArchived(null);
    setArchiveId(null);
    setLinkError(null);
    setMatch(next);
    setStarted(true);
    setSetup(false);
    setEditing(false);
    // A bare position has nothing to step through.
    setReview(played ? 0 : null);
    setBranch(null);
    setSelected(null);
    setRatedPly(null);
    setEvaluation(null);
    setEvals({});
    setHintAt(null);
    setSheet(null);
    window.history.replaceState(
      null,
      '',
      `${location.pathname}?${query || 'fen=' + encodeURIComponent(boardFen(record.start.board, record.start.turn).split(' - ')[0])}`,
    );
  }
  // A shared link opens its game; one that cannot be read opens 摆棋 and says why. It is
  // read once, when the page opens.
  useEffect(() => {
    if (!linkPending) return;
    let active = true;
    void Promise.resolve(location.search)
      .then(parseRecordLink)
      .then((record) => {
        if (!active) return;
        setLinkPending(false);
        if (record) loadRecord(record);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLinkPending(false);
        setLinkError(errorInfo(error, 'record-empty'));
        setEditing(true);
      });
    return () => {
      active = false;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** A puzzle from 残局练习, against the strongest AI, the analysis off so it does not give
   * the answer away. */
  function startPuzzle(
    next: Endgame,
    day: number | null = null,
    drill: MateDrill | null = null,
    /** The try this level was left in, to go on with it (`leftAttempt`). */
    left: Resumed | null = null,
  ) {
    // A pass already on the board was counted before the page went away, and so was one of
    // this try since taken back.
    countedWin.current = left?.match.room.result ?? null;
    passCounted.current =
      !!left &&
      (left.attempt.counted || left.match.room.result?.winner === 'red');
    setPuzzleResult(null);
    setTipAt(null);
    setAnswerOpen(false);
    setBoardEffect(null);
    setDaily(day);
    setMateDrill(drill);
    const store = trainingStorage();
    setPriorBest(
      day === null && !drill
        ? (readStars(store, unsaved).get(next.id) ?? null)
        : null,
    );
    if (drill) {
      setHelp({ hint: false, answer: false });
      setCooling(null);
    } else if (day !== null) {
      if (next.id !== puzzle?.id || day !== daily)
        setHelp(dailyHelp(day, next));
      setCooling(null);
    } else {
      // Sync can open this same level while its practice attempt is on the map.
      if (next.id !== puzzle?.id || daily !== null || mateDrill !== null)
        setHelp({ hint: false, answer: false });
      setCooling(readCooling(store).get(next.id) ?? null);
      // A try gone on with was opened before: 继续 stays where its pass, if it has one,
      // put it.
      if (!left) {
        saveLast(store, next.id);
        endgamesChanged();
      }
    }
    if (left) {
      setHelp({ hint: left.attempt.hint, answer: left.attempt.answer });
      // The same try, and no sound or stamp for moves played before.
      setSessionId(left.attempt.game);
      feedbackRef.current = null;
    }
    setPuzzle(next);
    setOpening(null);
    setOwn(null);
    setMatch(left?.match ?? puzzleMatch(next));
    setHuman('red');
    setLevel('grandmaster');
    setAnalysisOn(false);
    setImported(null);
    setImportCut(null);
    setArchived(null);
    setArchiveId(null);
    setStarted(true);
    setSetup(false);
    setListing(false);
    setEditing(false);
    setReview(null);
    setBranch(null);
    setSelected(null);
    setRatedPly(null);
    setEvaluation(null);
    setEvals({});
    setHintAt(null);
    setSheet(null);
    if (dailyEntry) return;
    window.history.replaceState(
      null,
      '',
      day !== null
        ? `${location.pathname}?daily`
        : drill && !drill.fromMap
          ? '?' + mateQuery(next, drill.band)
          : `?endgame=${encodeURIComponent(next.id)}`,
    );
  }
  /** The try `next` was left in, when this browser kept one that still plays. */
  function leftAttempt(next: Endgame): Resumed | null {
    const attempt = readAttempt(trainingStorage(), next.id, drillSession);
    const match = attempt && resumedMatch(next, attempt.moves);
    return match ? { attempt, match } : null;
  }
  function enterLevel(
    next: Endgame,
    list: readonly Endgame[],
    /** The page was loaded again in place: the level goes on from where it was. */
    again = false,
  ) {
    const store = trainingStorage();
    const access = levelAccess(
      list,
      next,
      readStars(store, unsaved),
      readPractised(store),
    );
    setLibrary(list);
    if (access === 'locked') {
      setListing(true);
      return false;
    }
    if (access === 'practice')
      startPuzzle(next, null, { fromMap: true, band: 0 });
    else startPuzzle(next, null, null, again ? leftAttempt(next) : null);
    return true;
  }
  // A direct link grants exactly the same access as selecting the level on the map.
  // A layout effect: with the library already here (the lobby read it),
  // the level is drawn before the first frame, which a transition captures.
  useLayoutEffect(() => {
    if (initialDaily) return;
    const mateId = search().get('mate');
    const id = search().get('endgame');
    const day = search().has('daily') ? dayNumber(new Date()) : null;
    if (id === null && day === null && mateId === null) return;
    let active = true;
    let stopWaiting: (() => void) | undefined;
    const open = (list: readonly Endgame[]) => {
      if (!active) return;
      setLibrary(list);
      const found =
        day === null ? findEndgame(list, mateId ?? id) : dailyPuzzle(list, day);
      if (!found) setListing(true);
      else if (day !== null) startPuzzle(found, day);
      else if (mateId === null) {
        if (enterLevel(found, list, hosted ? hosted.restored : loadedAgain()))
          return;
        // On a fresh device the library can arrive before the first sync.
        // Retry the link once, unless the player already started using the map.
        const unsubscribe = onEndgamesSynced(() => {
          stopWaiting?.();
          enterLevel(found, list);
        });
        const stop = () => {
          unsubscribe();
          window.removeEventListener('pointerdown', stop);
          window.removeEventListener('keydown', stop);
          window.removeEventListener('wheel', stop);
        };
        stopWaiting = stop;
        window.addEventListener('pointerdown', stop);
        window.addEventListener('keydown', stop);
        window.addEventListener('wheel', stop);
      } else if (isMatePuzzle(found)) {
        const band = parseBand(search().get('band'));
        startPuzzle(found, null, {
          fromMap: false,
          band: inBand(found.mate, band) ? band : 0,
        });
      } else setListing(true);
    };
    const ready = loadedEndgames();
    if (ready) {
      open(ready);
      // oxlint-disable-next-line react/react-compiler -- On purpose: the level replaces the loader before the first paint.
      setLevelPending(false);
    } else
      void loadEndgames()
        .then(open)
        .catch(() => {
          if (active) setListing(true);
        })
        .finally(() => {
          if (active) setLevelPending(false);
        });
    return () => {
      active = false;
      stopWaiting?.();
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** 摆棋, from the position on the board, or from `?edit=<FEN>` when the page opened so. */
  function editorStart() {
    const fen = search().get('edit');
    if (fen)
      try {
        return { initial: parseFen(fen) };
      } catch (error) {
        return {
          initial: { board, turn },
          error: errorInfo(error, 'fen-invalid'),
          text: fen,
        };
      }
    return {
      initial: { board, turn },
      error: linkError,
      text: linkError ? location.href : '',
    };
  }
  /** The setup dialog, to play the AI from `position`. */
  function playFrom(position: Position) {
    const standard = isOpening(position);
    setCustom(standard ? null : position);
    setFromCustom(!standard);
    setNextOpening(null);
    setHuman(position.turn);
    setEditing(false);
    setSetup(true);
  }
  function backToLive() {
    setRatedPly(null);
    setBoardEffect(null);
    // An imported game has no live turn. Return to the move we branched from.
    if (!fixed || !branch)
      setReview(fixed && room.history.length ? room.history.length : null);
    setBranch(null);
    setSelected(null);
    setSheet(null);
  }
  function undo() {
    // An undo may change the position at the same ply under the same game id.
    setReviewResume(null);
    assisted.current.clear();
    setMatch(undoAiTurn);
    backToLive();
  }
  function undoBranch() {
    if (!branch || !branch.moves.length) return;
    setBoardEffect(null);
    setBranch({
      ...branch,
      boards: branch.boards.slice(0, -1),
      turns: branch.turns.slice(0, -1),
      moves: branch.moves.slice(0, -1),
    });
    setSelected(null);
  }
  function offerDraw() {
    setMatch((current) => offerAiDraw(current, current.human));
    setSelected(null);
  }
  function answerDraw(accept: boolean) {
    setMatch((current) => answerAiDraw(current, current.human, accept));
    setSelected(null);
  }
  function navigate(next: number) {
    setRatedPly(null);
    setBoardEffect(null);
    setReview(Math.max(0, Math.min(room.history.length, next)));
    setBranch(null);
    setSelected(null);
    setSheet(null);
  }
  function latest() {
    if (fixed) navigate(room.history.length);
    else backToLive();
  }
  function showRating(ply: number) {
    const selected = ratingReviewSelection(room.history, whole.analysis, ply);
    if (!selected) return;
    navigate(selected.index);
    setRatedPly(ply);
  }
  function explore() {
    setRatedPly(null);
    setBoardEffect(null);
    setBranch({ boards: [board], turns: [turn], base: position, moves: [] });
    setSelected(null);
    setSheet(null);
  }
  function download() {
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
        history: room.history,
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
  function square(n: number) {
    if (!canMove) return;
    pendingHelp.current?.abort();
    setTipAt(null);
    if (selected !== null && legalMove(board, selected, n, turn)) {
      if (branch) {
        setBranch({
          ...branch,
          boards: [...branch.boards, moveBoard(board, selected, n)],
          turns: [...branch.turns, opposite(turn)],
          moves: [
            ...branch.moves,
            squareToEngine(selected) + squareToEngine(n),
          ],
        });
        const feedback = branchFeedback(
          board,
          selected,
          n,
          turn,
          `branch:${branch.moves.length}:${Date.now()}`,
        );
        setBoardEffect(feedback.effect);
        feedbackSounds(
          feedback.sounds,
          { before: board, from: selected, to: n },
          match.human === 'black',
        ).forEach((sound) => playSound(...sound));
      } else setMatch((current) => playAiMove(current, selected, n));
      setSelected(null);
    } else if (board[n]?.side === turn) {
      if (n !== selected)
        playSound('select', 0, soundPan(n, match.human === 'black'));
      setSelected(n === selected ? null : n);
    }
  }
  const puzzleTurn =
    !!puzzle &&
    started &&
    live &&
    !branch &&
    !room.result &&
    room.turn === match.human &&
    puzzleState === 'playing';
  useEffect(() => {
    return () => {
      pendingHelp.current?.abort();
    };
  }, [match, listing, review, engineAttempt]);
  /** The move a puzzle wants now: the next of its line while the game follows it, else the
   * engine's best. */
  async function puzzleMove(signal: AbortSignal) {
    if (!puzzle) return null;
    const played = room.history.map(
      (m) => squareToEngine(m.from) + squareToEngine(m.to),
    );
    if (played.every((m, i) => m === puzzle.solution[i]))
      return engineMove(puzzle.solution[played.length] ?? '');
    const engine = engineRef.current;
    if (!engine || engineState !== 'ready') return null;
    const token = await engine.search({
      position,
      turn,
      time: 1500,
      depth: 40,
      skill: 20,
      searchMoves: ruleSafeMoves(match.room),
      signal,
    });
    return token ? engineMove(token) : null;
  }
  // Leaving the solution line needs a fresh search. A retry, undo or a different
  // question can supersede it. Charge a star only once we have usable help.
  async function showHelp(answer: boolean) {
    if (!puzzleTurn || !puzzle) return;
    pendingHelp.current?.abort();
    const controller = new AbortController();
    pendingHelp.current = controller;
    try {
      const move = await puzzleMove(controller.signal);
      if (controller.signal.aborted) return;
      if (!move || !legalMove(board, move.from, move.to, turn)) {
        if (engineState === 'ready')
          setError(errorInfo(null, 'engine-no-move'));
        return;
      }
      if (answer ? !help.answer : !help.hint) {
        const cap = answer ? 1 : 2;
        if (daily !== null)
          saveDailyHelp(trainingStorage(), daily, puzzle.id, cap);
        else if (!mateDrill) {
          saveHelp(trainingStorage(), puzzle.id, cap);
          endgamesChanged();
        }
      }
      setHelp((h) => ({ hint: true, answer: h.answer || answer }));
      if (answer) {
        setMatch((current) =>
          current === match ? playAiMove(current, move.from, move.to) : current,
        );
        setSelected(null);
        setTipAt(null);
      } else {
        playSound('select', 0, soundPan(move.from, match.human === 'black'));
        setSelected(move.from);
        setTipAt(evaluationKey);
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      setEngineState('error');
      setError(errorInfo(e, 'search-failed'));
    } finally {
      if (pendingHelp.current === controller) pendingHelp.current = null;
    }
  }
  const puzzleHint = () => showHelp(false);
  const puzzleAnswer = () => showHelp(true);
  /** 提示 in a game: the engine's move, drawn on the board and said over the button. */
  function toggleHint() {
    setHintAt(hintOn ? null : evaluationKey);
  }
  /** The map, at this level. */
  function puzzleMap() {
    if (dailyEntry) return dailyEntry.back();
    if (daily !== null) return goHome('/');
    if (mateDrill && !mateDrill.fromMap && puzzle)
      return goHome('/?practice=mates&' + mateQuery(puzzle, mateDrill.band));
    const back = () => {
      setPuzzleResult(null);
      setListing(true);
    };
    if (!puzzle) return back();
    // The lobby's map, in this level's place in history (it took the map's
    // entry), the board shrinking back into its level there.
    goTo('/ai/?endgames', {
      replace: true,
      kind: 'level',
      card: () => levelDisc(puzzle.id),
    });
  }
  /** The 局势 curve: the engine's view at each of the player's turns, the plies between
   * drawn straight across. */
  const evalSeries = useMemo<ReviewPoint[]>(() => {
    const known = Array.from({ length: room.history.length + 1 }, (_, ply) => {
      const seen = evals[historyPosition(room, ply)];
      return seen ? infoValue(seen) : null;
    });
    const at = known.flatMap((v, ply) => (v === null ? [] : [ply]));
    return known.map((value, ply) => {
      if (value !== null || !at.length) return { ply, value, rating: null };
      const after = at.find((p) => p > ply);
      const before = at.findLast((p) => p < ply);
      const a = before ?? after!,
        b = after ?? before!;
      const va = known[a]!,
        vb = known[b]!;
      return {
        ply,
        value: a === b ? va : va + ((vb - va) * (ply - a)) / (b - a),
        rating: null,
      };
    });
  }, [evals, room]);
  /** What the 局势 button and the panel show: in a game, the last position the player was to
   * move in (the AI's own search is no advice); on a replay or in 推演, this one. */
  const shownPly = (() => {
    if (!live) return null;
    for (let ply = index; ply >= 0; ply--)
      if (evals[historyPosition(room, ply)]) return ply;
    return null;
  })();
  const shownInfo = live
    ? shownPly === null
      ? null
      : evals[historyPosition(room, shownPly)]
    : info;
  const redShare = redShareOf(shownInfo);
  // ▲ or ▼: the player's last turn against the one before, from the player's side.
  const evalTrend = (() => {
    if (shownPly === null || !shownInfo) return null;
    let earlier: number | null = null;
    for (let ply = shownPly - 1; ply >= 0 && earlier === null; ply--) {
      const seen = evals[historyPosition(room, ply)];
      if (seen) earlier = infoValue(seen);
    }
    if (earlier === null) return null;
    const gain =
      (infoValue(shownInfo) - earlier) * (match.human === 'red' ? 1 : -1);
    return gain >= 40 ? 'up' : gain <= -40 ? 'down' : null;
  })();
  const evalWords = ended
    ? t('ai.mobile.over')
    : evaluationLabel(shownInfo, locale);
  const canHint =
    started &&
    !puzzle &&
    !setup &&
    !aiTurn &&
    !considering &&
    !ended &&
    engineState === 'ready' &&
    hasLegalMove(board, turn);
  const hintBubble = hintOn
    ? best
      ? withMove(t('ai.mobile.best', { move: best }), best)
      : t('ai.mobile.analyzing')
    : null;
  const tipOn = !!puzzle && tipAt === evaluationKey && selected !== null;
  const status = branch
    ? t('room.status.exploring')
    : review !== null
      ? t('play.replay', { n: index })
      : room.result
        ? t('ai.status.result', {
            outcome:
              room.result.winner === 'draw'
                ? t('result.draw')
                : t('result.sideWon', {
                    side: sideName(locale, room.result.winner),
                  }),
            reason: reasonText(locale, room.result.reason),
          })
        : imported
          ? t('ai.setup.toMove', { side: sideName(locale, turn) })
          : aiTurn || considering
            ? t('ai.thinking')
            : declined
              ? t('note.declinedDraw', { side: sideName(locale, ai) })
              : inCheck(board, turn)
                ? t('room.status.checkYou')
                : t('room.status.yourTurn');

  // One title (the sheet's, or the card's on wide screens), the verdict in words over the bar,
  // and the curve of the game so far. The move to play is 提示's, on the board.
  const chartAvailable =
    live && evalSeries.length > 1 && evalSeries.some((p) => p.value !== null);
  function analysisDetails() {
    if (!analysisOn) return <p className="ai-muted">{t('ai.panel.hint')}</p>;
    return (
      <>
        <strong className="ai-verdict">{ended ? status : evalWords}</strong>
        {!ended && (
          <>
            <div
              className="ai-score-track"
              aria-label={t('ai.eval.label', { label: evalWords })}
              title={t('ai.disclaimer')}
            >
              <span style={{ width: `${redShare}%` }} />
            </div>
            <div className="ai-score-labels" aria-hidden="true">
              <span>{t('side.red')}</span>
              <span>{t('side.black')}</span>
            </div>
          </>
        )}
        {chartAvailable && (
          <EvalChart
            series={evalSeries}
            ply={index}
            phases={gamePhases(room.history, room.board)}
            onPly={navigate}
          />
        )}
      </>
    );
  }
  function analysisPanel() {
    return (
      <div className="ai-analysis-panel">
        <div className="ai-analysis-title">
          <Sparkles size={18} />
          <strong>{t('ai.panel.title')}</strong>
        </div>
        {analysisDetails()}
        <button
          className="ai-toggle"
          aria-pressed={analysisOn}
          onClick={() => setAnalysisOn(!analysisOn)}
        >
          {t(analysisOn ? 'ai.dock.analysisOn' : 'ai.dock.analysisOff')}
        </button>
      </div>
    );
  }
  const engineCredit = <EngineCredit assetBase={assetBase} />;
  const statusLine =
    engineState === 'error' ? null : (
      <>
        {engineState === 'loading' ? t('ai.engineLoading') : status}
        {engineState !== 'loading' && (aiTurn || considering) && visible && (
          <span className="thinking-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
      </>
    );
  // A phone has no status line: the turn is the avatar's ring, so the seat says only what
  // the board cannot.
  const seatStatus =
    engineState === 'error' ? null : engineState === 'loading' ? (
      t('ai.engineLoading')
    ) : aiTurn || considering ? (
      <>
        {t('ai.thinking')}
        {visible && (
          <span className="thinking-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
      </>
    ) : declined ? (
      t('note.declinedDraw', { side: sideName(locale, ai) })
    ) : null;
  const playFromHere = fixed && hasLegalMove(board, turn) && (
    <button
      className="secondary-button play-from-here"
      onClick={() => playFrom({ board, turn })}
    >
      <Bot size={16} />
      {t('ai.playFromHere')}
    </button>
  );
  function player(side: Side) {
    const me = side === match.human;
    return (
      <div className={`player-seat seat-${side}`}>
        <div
          className={`player-bar ${live && !room.result && turn === side ? 'active-player' : ''}`}
        >
          <div className="player-avatar">
            <span className={`avatar ${side}`}>
              {side === 'red' ? '帅' : '将'}
            </span>
          </div>
          <div className="player-name-block">
            <strong>
              {/* The AI goes by its level (中级, 大师…), its name for the player. */}
              <span className="player-name">
                {imported
                  ? sideName(locale, side)
                  : !me && (!archived || archived.mode.kind === 'ai')
                    ? levelName(locale, match.level)
                    : playerName(
                        locale,
                        archived ? archived.players[side] : t('name.me'),
                      )}
              </span>
            </strong>
          </div>
          <CapturedTray
            board={board}
            side={side}
            start={startPosition(room).board}
          />
          {me && playFromHere}
          {/* Kept while empty: in the Latin languages it is a line of its own under the name,
              which then stays put as the AI starts and stops thinking. */}
          {!me && !fixed && (
            <span className="bar-status" aria-hidden="true">
              {seatStatus}
            </span>
          )}
          {!me && !imported && (!archived || archived.mode.kind === 'ai') && (
            <Bot
              className="seat-bot"
              size={20}
              aria-label={t('ai.player.computer')}
            />
          )}
          {/* On a phone, the AI's seat ends with the 局势 button, where a friend's clock is. */}
          {!me && !puzzle && (
            <button
              className={`seat-eval ${analysisOn ? '' : 'off'}`}
              aria-label={
                analysisOn && chartAvailable
                  ? t('ai.eval.open', { label: evalWords })
                  : t('ai.mobile.eval')
              }
              onClick={() => setSheet('analysis')}
            >
              {analysisOn ? (
                <>
                  <span>{evalWords}</span>
                  {!ended && (
                    <span className="seat-eval-bar" aria-hidden="true">
                      <i style={{ width: `${redShare}%` }} />
                    </span>
                  )}
                  {evalTrend && !ended && (
                    <span
                      className={`seat-eval-trend ${evalTrend}`}
                      title={t(
                        evalTrend === 'up' ? 'ai.eval.better' : 'ai.eval.worse',
                      )}
                    >
                      {evalTrend === 'up' ? '▲' : '▼'}
                    </span>
                  )}
                </>
              ) : (
                t('ai.eval.off')
              )}
            </button>
          )}
        </div>
      </div>
    );
  }

  const hintAction: GameAction = puzzle
    ? {
        key: 'hint',
        icon: <Lightbulb size={21} />,
        label: t('endgames.hint'),
        onClick: puzzleHint,
        disabled: !puzzleTurn,
        active: tipOn,
        bubble: tipOn && t('endgames.hint.tip'),
        className: 'puzzle-hint',
      }
    : {
        key: 'hint',
        icon: <Lightbulb size={21} />,
        label: t('play.hint'),
        onClick: toggleHint,
        disabled: !canHint,
        active: hintOn,
        bubble: hintBubble,
      };
  const undoAction: GameAction = {
    key: 'undo',
    icon: <Undo2 size={21} />,
    label: t('play.undo'),
    onClick: branch ? undoBranch : undo,
    disabled: branch ? !branch.moves.length : !canUndo,
  };
  const exploreAction: GameAction = {
    key: 'explore',
    icon: <GitBranch size={21} />,
    label: t(branch ? 'dock.back' : 'play.explore'),
    onClick: branch ? backToLive : explore,
    active: !!branch,
  };
  const actions: GameAction[] = puzzle
    ? [
        {
          key: 'answer',
          icon: <Eye size={21} />,
          label: t('endgames.answer'),
          onClick: requestAnswer,
          disabled: !puzzleTurn,
          className: 'puzzle-answer',
        },
        hintAction,
        undoAction,
        {
          key: 'retry',
          icon: <RotateCcw size={21} />,
          label: t('endgames.retry'),
          onClick: () => startPuzzle(puzzle, daily, mateDrill),
        },
      ]
    : fixed
      ? [
          hintAction,
          exploreAction,
          {
            key: 'record',
            icon: <ScrollText size={21} />,
            label: t('dock.moves'),
            onClick: () => setSheet('record'),
          },
        ]
      : goal && !branch
        ? [
            hintAction,
            undoAction,
            {
              key: 'retry',
              icon: <RotateCcw size={21} />,
              label: t('endgames.retry'),
              onClick: retryGoal,
              disabled: !room.history.length && !room.result,
            },
            {
              key: 'resign',
              icon: <Flag size={21} />,
              label: t('play.resign'),
              onClick: () => setConfirmResign(true),
              disabled: !!room.result,
            },
          ]
        : [hintAction, undoAction, exploreAction];

  if (levelPending || linkPending)
    return <Waiting page="puzzle-loading">{t('recent.loading')}</Waiting>;
  if (listing)
    return (
      <EndgameList
        focus={puzzle?.id}
        unsaved={unsaved}
        onPick={(next, list) =>
          void changeCard(
            true,
            () => levelDisc(next.id),
            () => {
              // The map was closed before the snapshot: stay where it went.
              if (levelDisc(next.id)) flushSync(() => enterLevel(next, list));
            },
            'level',
          )
        }
        onClose={() => {
          setListing(false);
          if (!started) setSetup(true);
        }}
      />
    );
  if (editing)
    return (
      <PositionEditor
        {...editorStart()}
        flipped={match.human === 'black'}
        draft={editor.draft}
        onEdit={editor.remember}
        onLeave={editor.leave}
        onPlay={playFrom}
        onAnalyse={(position) =>
          loadRecord({ start: position, moves: [], style: null })
        }
        onImport={loadRecord}
        importFirst={search().has('import')}
        // The editor's entries in history are over. Back comes to this one, which opens
        // the position again.
        onPractise={(position) => {
          hosted?.hold(false);
          window.history.replaceState(
            null,
            '',
            `${location.pathname}?${new URLSearchParams({ edit: boardFen(position.board, position.turn).split(' - ')[0] }).toString()}`,
          );
        }}
        onClose={() => goHome('/?practice=workshop')}
      />
    );
  if (archiveId && !archived) {
    const book = search().get('back') === 'book';
    return (
      <Waiting
        page="puzzle-loading"
        back={{
          href: book ? '/?practice=book' : '/',
          label: t(book ? 'growth.book' : 'ai.back'),
        }}
        retry={
          archiveLoadError
            ? {
                label: t('ai.startPlaying'),
                onClick: () => {
                  setArchiveId(null);
                  setSetup(true);
                  window.history.replaceState(null, '', location.pathname);
                },
              }
            : undefined
        }
        failed={!!archiveLoadError}
      >
        {archiveLoadError
          ? errorText(locale, archiveLoadError)
          : t('ai.loadingGame')}
      </Waiting>
    );
  }
  // A drill needs the cached answer before the practice board first renders.
  const resume =
    reviewResume?.gameId === analysisGame?.id ? reviewResume : null;
  const requestedDrill = archived ? Number(search().get('drill')) : 0;
  if (!resume && requestedDrill > 0 && reviewing && whole.status === 'loading')
    return (
      <Waiting page="puzzle-loading">{t('analysis.loadingCache')}</Waiting>
    );
  const back = archived ? search().get('back') : null;
  const backToProfile = back === 'me';
  const backToPractice = back === 'practice';
  const backToBook = back === 'book';
  const puzzleLabel =
    puzzle &&
    (daily !== null
      ? t('growth.daily')
      : puzzleLevel
        ? `${t('endgames.levelShort', puzzleLevel)} ${target ?? puzzleTitle(puzzle)}`
        : t('endgames.title'));
  const openingName =
    opening &&
    (opening.id
      ? t(`pattern.${opening.id}`)
      : (opening.name ??
        t(opening.moves.length ? 'opening.own.title' : 'handicap.game')));
  const openingSide = t(
    match.human === 'red' ? 'ai.setup.redPlain' : 'ai.setup.blackPlain',
  );
  const openingNote =
    opening &&
    [
      handicapText(locale, opening.off, match.human, 'ai') ||
        t(fromGallery ? 'openingPractice.title' : 'lobby.ai'),
      openingSide,
    ].join(' · ');
  const ownNote =
    own &&
    [
      workNote(own),
      reached
        ? t('workshop.reached')
        : goal
          ? levelName(locale, match.level)
          : openingSide,
    ].join(' · ');
  const replayOpening = fromGallery && opening && (
    <button
      className="icon-button"
      aria-label={t('openingPractice.retry')}
      title={t('openingPractice.retry')}
      onClick={() => setSetup(true)}
    >
      <RotateCcw size={18} />
    </button>
  );
  const aiBack = puzzle
    ? {
        label: t(
          mateDrill && !mateDrill.fromMap
            ? 'practice.mates'
            : daily !== null
              ? 'ai.back'
              : 'endgames.back',
        ),
        onClick: puzzleMap,
      }
    : editor.draft
      ? {
          label: t(
            editor.draft.importing ? 'editor.import' : 'workshop.endgame',
          ),
          onClick: () => window.history.back(),
        }
      : fromWorkshop
        ? { label: t('workshop.back'), href: '/?practice=workshop' }
        : fromGallery
          ? {
              label: t('openingPractice.back'),
              href: `/?practice=gallery&opening=${launchedOpening!.id}`,
            }
          : { label: t('ai.back'), href: '/' };
  const backToRoom =
    archived?.mode.kind === 'friend' && back === 'room'
      ? archived.id.split(':')[1]
      : null;
  // A finished game opens in the full review screen; unfinished games keep the inline replay.
  if (reviewing && analysisGame && !branch && !setup)
    return (
      <ReviewScreen
        drillSession={drillSession}
        signedIn={!!account.user}
        initialDrill={requestedDrill}
        resume={resume}
        assisted={assisted}
        game={analysisGame}
        history={room.history}
        finalBoard={room.board}
        flipped={match.human === 'black'}
        ply={index}
        onPly={navigate}
        analysis={whole}
        onExplore={(from) => {
          setReviewResume(from);
          explore();
        }}
        onExit={
          imported && editor.draft
            ? () => window.history.back()
            : fixed
              ? () =>
                  backToRoom
                    ? window.location.assign(
                        `/?room=${encodeURIComponent(backToRoom)}`,
                      )
                    : goHome(
                        backToBook
                          ? '/?practice=book'
                          : backToPractice
                            ? '/?practice'
                            : backToProfile
                              ? '/?me'
                              : '/',
                      )
              : backToLive
        }
        exitTo={
          backToBook
            ? 'book'
            : backToPractice || (imported && editor.draft)
              ? 'practice'
              : backToProfile
                ? 'profile'
                : fixed && !backToRoom
                  ? 'club'
                  : 'game'
        }
      />
    );
  return (
    <main
      className={`app-shell table-view ai-room in-room ${ended ? 'game-ended' : ''}`}
      style={viewport}
      onPointerDown={onInteraction}
      onPointerUpCapture={onInteraction}
      onKeyDownCapture={onInteraction}
    >
      <header className="site-header">
        <a
          className="brand"
          href="/"
          onClick={(event) => {
            if (
              !dailyEntry ||
              event.button !== 0 ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey
            )
              return;
            event.preventDefault();
            dailyEntry.back();
          }}
        >
          <span className="brand-seal">楚</span>
          <span>{t('brand.name')}</span>
        </a>
        {/* One way out on wide screens, as Lucian asked: the next game comes from the result
            screen, the rest from the lobby, and sound follows the switch a friend room keeps.
            A level leaves for its map, as the phone's back does. */}
        <div className="header-tools">
          {replayOpening}
          {aiBack.onClick ? (
            <button className="text-button leave-tool" onClick={aiBack.onClick}>
              <LogOut size={17} />
              <span>{aiBack.label}</span>
            </button>
          ) : (
            <a className="text-button leave-tool" href={aiBack.href}>
              <LogOut size={17} />
              <span>{aiBack.label}</span>
            </a>
          )}
        </div>
      </header>
      <GameTopBar
        back={aiBack}
        title={
          puzzle ? (
            <button
              className="puzzle-record"
              onClick={() => setSheet('record')}
              title={t('record.title')}
              aria-label={`${puzzleLabel} · ${t('record.title')}`}
            >
              {puzzleLabel}
              <ScrollText size={15} />
            </button>
          ) : (
            (openingName ??
            own?.name ??
            t(
              imported
                ? room.history.length
                  ? 'ai.imported'
                  : 'editor.analyse'
                : archived
                  ? 'ai.review'
                  : 'ai.practice',
            ))
          )
        }
        sub={
          puzzle ? (
            <>
              {puzzleDecided
                ? puzzleOutcome
                : daily !== null
                  ? movesLeft
                  : t('endgames.goal.short', { mate: puzzle.mate })}
              <span className="puzzle-pips" aria-label={movesLeft}>
                {Array.from({ length: puzzle.mate }, (_, i) => (
                  <i key={i} className={i < redMoves ? 'on' : ''} />
                ))}
              </span>
              {!mateDrill && (
                <span aria-label={tn('endgames.starsEarned', puzzleStars)}>
                  <StarRow n={puzzleStars} size={13} cap={starCap} />
                </span>
              )}
            </>
          ) : (openingNote ?? ownNote) ? (
            (openingNote ?? ownNote)
          ) : imported ? (
            room.history.length ? (
              tn('ai.imported.banner', room.history.length)
            ) : (
              t('ai.setup.toMove', { side: sideName(locale, turn) })
            )
          ) : undefined
        }
        tools={
          puzzle &&
          daily === null && (
            <LikeButton
              liked={puzzleLiked}
              onClick={likePuzzle}
              className="game-top-like"
            />
          )
        }
        menu={
          fixed && (
            <>
              <DropdownMenuItem onClick={() => setSetup(true)}>
                <Settings2 />
                <span>{t('ai.newGame')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSheet('record')}>
                <ScrollText />
                <span>{t('record.title')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={branch ? backToLive : explore}>
                <GitBranch />
                <span>{t(branch ? 'dock.back' : 'play.explore')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSheet('analysis')}>
                <Sparkles />
                <span>{t('ai.panel.title')}</span>
              </DropdownMenuItem>
            </>
          )
        }
      />
      <output className="ai-status-line">
        {(openingName ?? own) && (
          <strong>
            {openingName ?? own!.name} · {openingNote ?? ownNote}
          </strong>
        )}
        <span>{statusLine}</span>
      </output>
      {answerOpen && (
        <Dialog open onOpenChange={setAnswerOpen}>
          <DialogContent className="ai-setup daily-answer">
            <DialogTitle>{t('club.solution')}</DialogTitle>
            <DialogDescription>{t('club.limit')}</DialogDescription>
            <div className="puzzle-result-buttons">
              <button
                className="secondary-button"
                onClick={() => setAnswerOpen(false)}
              >
                {t('club.think')}
              </button>
              <button
                className="primary-button"
                onClick={() => {
                  setAnswerOpen(false);
                  void puzzleAnswer();
                }}
              >
                {t('club.showAnswer')}
              </button>
            </div>
          </DialogContent>
        </Dialog>
      )}
      {puzzle && (
        <div className={`puzzle-banner ${puzzleState ?? ''}`}>
          <strong>
            {target && target + ' · '}
            {daily !== null && t('growth.daily') + ' · '}
            {t('endgames.goal.short', { mate: puzzle.mate })}
          </strong>
          {daily === null && puzzleLevel && (
            <span>
              {t('endgames.levelShort', puzzleLevel)} {puzzleTitle(puzzle)}
            </span>
          )}
          {daily !== null && <Streak days={dailyStreak} />}
          <span className="puzzle-pips" aria-label={movesLeft}>
            {Array.from({ length: puzzle.mate }, (_, i) => (
              <i key={i} className={i < redMoves ? 'on' : ''} />
            ))}
            <small aria-hidden="true">{movesLeft}</small>
          </span>
          {!mateDrill && (
            <span
              className="puzzle-banner-stars"
              aria-label={tn('endgames.starsEarned', puzzleStars)}
            >
              <StarRow n={puzzleStars} size={15} cap={starCap} />
            </span>
          )}
          {daily === null && (
            <LikeButton
              liked={puzzleLiked}
              onClick={likePuzzle}
              className="puzzle-banner-like"
            />
          )}
          {puzzleDecided && (
            <output className="puzzle-verdict">{puzzleOutcome}</output>
          )}
        </div>
      )}
      {(fixed || (ratedSelection && !branch)) && (
        <div className="ai-review-details">
          {ratedSelection && !branch && (
            <output className="rated-recommendation" aria-live="polite">
              {t('ai.rated', {
                n: ratedPly ?? 0,
                move: ratedSelection.recommendation ?? t('ai.rated.none'),
              })}
            </output>
          )}
          {archived && (
            <p className="archive-banner">
              {t('ai.banner', {
                red: playerName(locale, archived.players.red),
                black: playerName(locale, archived.players.black),
                result: archiveLabel(archived, locale).result,
                reason: reasonText(locale, archived.result.reason),
              })}
            </p>
          )}
          {imported && room.history.length > 0 && (
            <p
              className={
                importCut === null
                  ? 'archive-banner import-summary'
                  : 'archive-banner'
              }
            >
              {tn('ai.imported.banner', room.history.length)}
              {importCut !== null &&
                ` · ${t('ai.imported.cut', { n: importCut })}`}
            </p>
          )}
        </div>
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
      {archiveFailed && (
        <p className="ai-error" role="alert">
          {t('archive.saveFailed')}
        </p>
      )}
      {error && (
        <div className="ai-error" role="alert">
          <span>{errorText(locale, error)}</span>
          <button onClick={retryEngine}>{t('ai.retry')}</button>
        </div>
      )}
      <div className="workspace">
        <section className="play-column">
          {puzzle && daily !== null ? (
            <div className="daily-head">
              <strong>
                {aiTurn
                  ? statusLine
                  : t('endgames.goal.short', { mate: puzzle.mate })}
              </strong>
              <Streak days={dailyStreak} />
            </div>
          ) : (
            player(opposite(match.human))
          )}
          <div className="board-stage">
            <ChessBoard
              board={board}
              onDeal={() => {
                if (tableTurn() && !audioRef.current && soundRef.current)
                  pendingDeal.current = performance.now();
                else playSound('deal');
              }}
              onPattern={(_, delay) => playSound('pattern', delay / 1000)}
              flipped={match.human === 'black'}
              selected={selected}
              targets={settings.hints ? targets : []}
              last={branch ? null : room.history[index - 1]}
              arrows={arrows}
              onSquare={square}
              mover={canMove ? turn : null}
              checkSide={inCheck(board, turn) ? turn : null}
              // The end's stamp lands on the result screen, after the board has shrunk.
              effect={visibleEffect(
                ended && !puzzle && isEndEffect(boardEffect)
                  ? null
                  : boardEffect,
                settings,
              )}
              captureEffects={settings.moveEffects}
              // A puzzle ends on this board: the side that failed it gets no shower.
              shower={room.result?.winner !== ai}
              animationContext={
                branch
                  ? 'ai-branch'
                  : review !== null
                    ? 'ai-review'
                    : // The set is laid out when the game starts, not behind the setup dialog.
                      `ai-live-${room.round}${started ? '' : '-setup'}`
              }
            />
          </div>
          {puzzle && daily !== null ? (
            <div className="daily-spacer" aria-hidden="true" />
          ) : (
            player(match.human)
          )}
          {(branch || review !== null) && (
            <div className="analysis-controls">
              <span>
                {branch
                  ? tn('play.exploring', branch.boards.length - 1)
                  : t('ai.replay', { index, total: room.history.length })}
              </span>
              {branch ? (
                <button
                  className={fixed ? undefined : 'branch-undo'}
                  disabled={branch.boards.length < 2}
                  onClick={undoBranch}
                >
                  <Undo2 size={16} />
                  {t('play.backOne')}
                </button>
              ) : (
                <>
                  {imported && (
                    <button
                      aria-label={t('review.nav.start')}
                      disabled={index === 0}
                      onClick={() => navigate(0)}
                    >
                      <ChevronFirst size={18} />
                    </button>
                  )}
                  <button
                    aria-label={t('play.replay.prev')}
                    disabled={index === 0}
                    onClick={() => navigate(index - 1)}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    aria-label={t('play.replay.next')}
                    disabled={index === room.history.length}
                    onClick={() => navigate(index + 1)}
                  >
                    <ChevronRight size={18} />
                  </button>
                </>
              )}
              {imported && !branch ? (
                <button
                  aria-label={t('review.nav.end')}
                  disabled={index === room.history.length}
                  onClick={() => navigate(room.history.length)}
                >
                  <ChevronLast size={18} />
                </button>
              ) : (
                <button
                  className={branch && !fixed ? 'branch-return' : undefined}
                  onClick={backToLive}
                >
                  {t(
                    imported
                      ? 'ai.backToRecord'
                      : archived
                        ? 'ai.backToReview'
                        : 'play.backToGame',
                  )}
                </button>
              )}
            </div>
          )}
          {puzzle ? (
            <div className="ai-desktop-actions puzzle-actions">
              <button disabled={!puzzleTurn} onClick={puzzleHint}>
                <Lightbulb size={18} />
                {t('endgames.hint')}
                {tipOn && (
                  <output className="action-bubble" aria-live="polite">
                    {t('endgames.hint.tip')}
                  </output>
                )}
              </button>
              <button disabled={!canUndo} onClick={undo}>
                <Undo2 size={18} />
                {t('play.undo')}
              </button>
              <button onClick={() => startPuzzle(puzzle, daily, mateDrill)}>
                <RotateCcw size={18} />
                {t('endgames.retry')}
              </button>
              <button
                className="puzzle-answer"
                disabled={!puzzleTurn}
                onClick={requestAnswer}
              >
                <Eye size={18} />
                {t('endgames.answer')}
              </button>
            </div>
          ) : (
            <div className="ai-desktop-actions">
              <button
                className={hintOn ? 'active' : ''}
                aria-pressed={hintOn}
                disabled={!canHint}
                onClick={toggleHint}
              >
                <Lightbulb size={18} />
                {t('play.hint')}
                {hintBubble && (
                  <output className="action-bubble" aria-live="polite">
                    {hintBubble}
                  </output>
                )}
              </button>
              {!fixed && (
                <button disabled={!canUndo} onClick={undo}>
                  <Undo2 size={18} />
                  {t('play.undo')}
                </button>
              )}
              {goal && !branch ? (
                <button
                  disabled={!room.history.length && !room.result}
                  onClick={retryGoal}
                >
                  <RotateCcw size={18} />
                  {t('endgames.retry')}
                </button>
              ) : (
                <button onClick={branch ? backToLive : explore}>
                  <GitBranch size={18} />
                  {branch
                    ? t(
                        imported
                          ? 'ai.backToRecord'
                          : archived
                            ? 'ai.backToReview'
                            : 'play.backToGame',
                      )
                    : t('play.explore')}
                </button>
              )}
              {fixed ? (
                playFromHere
              ) : (
                <>
                  {!goal && (
                    <button disabled={!canDraw} onClick={offerDraw}>
                      <Handshake size={18} />
                      {t('play.draw')}
                    </button>
                  )}
                  <button
                    disabled={!!room.result}
                    onClick={() => setConfirmResign(true)}
                  >
                    <Flag size={18} />
                    {t('play.resign')}
                  </button>
                </>
              )}
            </div>
          )}
          {puzzle && !mateDrill && (
            <p className={`puzzle-help-note ${cooling ? 'cooling' : ''}`}>
              {cooling
                ? tn(
                    cooling.stars === 1
                      ? 'endgames.cooling.answer'
                      : 'endgames.cooling.hint',
                    cooling.left,
                  )
                : t('endgames.helpNote')}
            </p>
          )}
        </section>
        <aside
          className={`room-column ${analysisGame ? 'whole-analysis-column' : ''}`}
        >
          {/* A level's help is 提示 and 答案, which cost stars; the analysis would not. */}
          {!puzzle && analysisPanel()}
          <section className="panel ai-record-panel">
            <div className="panel-heading">
              <strong>{t('record.title')}</strong>
              <span>{tn('recent.moves', room.history.length)}</span>
              <button
                className="icon-button"
                aria-label={t('record.export')}
                title={t('record.export')}
                onClick={() => setExporting(true)}
              >
                <Download size={16} />
              </button>
            </div>
            {analysisGame && <GameAnalysisControls analysis={whole} />}
            <GameRecord
              analysis={analysisGame ? whole.analysis : null}
              ratedPly={ratedPly}
              onRatingSelect={showRating}
              history={room.history}
              index={index}
              onNavigate={navigate}
              onLive={latest}
            />
          </section>
          {engineCredit}
        </aside>
      </div>
      <GameActionBar
        label={t('ai.dock.toolbar')}
        actions={actions}
        more={
          !fixed &&
          !goal &&
          !puzzle && (
            <>
              <DropdownMenuItem disabled={!canDraw} onClick={offerDraw}>
                <Handshake />
                {t('play.draw')}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!!room.result}
                onClick={() => setConfirmResign(true)}
              >
                <Flag />
                {t('play.resign')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSetup(true)}>
                <RotateCcw />
                {t(fromGallery ? 'openingPractice.retry' : 'ai.restart')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setSheet('record')}>
                <ScrollText />
                {t('dock.moves')}
              </DropdownMenuItem>
            </>
          )
        }
      />
      <GameSheet
        open={sheet === 'record'}
        onOpenChange={(open) => setSheet(open ? 'record' : null)}
        title={t('record.title')}
        description={t('ai.sheet.moves.description')}
        action={
          // On a phone the record is exported from here, not the game menu.
          <button
            className="sheet-close-button"
            aria-label={t('record.export')}
            title={t('record.export')}
            onClick={() => {
              setSheet(null);
              setExporting(true);
            }}
          >
            <Download size={19} />
          </button>
        }
      >
        {analysisGame && <GameAnalysisControls analysis={whole} />}
        <GameRecord
          analysis={analysisGame ? whole.analysis : null}
          ratedPly={ratedPly}
          onRatingSelect={showRating}
          history={room.history}
          index={index}
          onNavigate={navigate}
          onLive={latest}
        />
      </GameSheet>
      <Dialog
        open={sheet === 'analysis'}
        onOpenChange={(open) => setSheet(open ? 'analysis' : null)}
      >
        <DialogContent className="seat-analysis" showCloseButton={false}>
          <div className="seat-analysis-title">
            <DialogTitle>
              <Sparkles size={16} />
              {t('ai.panel.title')}
            </DialogTitle>
            <button
              role="switch"
              aria-checked={analysisOn}
              aria-label={t('ai.panel.title')}
              onClick={() => setAnalysisOn(!analysisOn)}
            >
              <i />
            </button>
            <button
              aria-label={t('dialog.close')}
              onClick={() => setSheet(null)}
            >
              <X size={17} />
            </button>
          </div>
          <DialogDescription className="sr-only">
            {t(
              branch
                ? 'ai.sheet.eval.branch'
                : review !== null
                  ? 'ai.sheet.eval.review'
                  : 'ai.sheet.eval.live',
            )}
          </DialogDescription>
          <div className="seat-analysis-body">{analysisDetails()}</div>
        </DialogContent>
      </Dialog>
      <ResultScreen
        open={resultScreen.open}
        board={board}
        flipped={match.human === 'black'}
        last={room.history.at(-1) ?? null}
        checkSide={inCheck(board, turn) ? turn : null}
        result={room.result}
        viewer={match.human}
        players={
          {
            [match.human]: { name: t('name.me') },
            [ai]: { name: t('name.ai'), tag: levelName(locale, match.level) },
          } as Record<Side, { name: string; tag?: string }>
        }
        round={room.round}
        record={
          // Only games from the standard set are a record against the level.
          match.preset || !isOpening(startPosition(room))
            ? null
            : {
                id: `ai:${sessionId}:${room.round}`,
                name: `${t('name.ai')} · ${levelName(locale, match.level)}`,
                scope: `ai:${match.level}`,
              }
        }
        link={recordLink(location.origin, startPosition(room), room.history)}
        effect={boardEffect}
        animate={settings.resultEffects}
        onStamp={(kind, delay) => playSound(kind, delay)}
        // Every way out leaves as ✕ does: the board flies home while what follows
        // comes in. A take-back changes the position under it.
        steam={{ onClick: undo, disabled: !canUndo, leave: true }}
        rematch={{
          onClick: goal ? retryGoal : () => setSetup(true),
          leave: true,
        }}
        // A finished game's review is the full one, with the engine's analysis. It
        // replaces the table, so the board grows into the review's board instead.
        review={{
          disabled: !room.history.length,
          onClick: () => navigate(0),
          turn: true,
        }}
        // ✕ leaves the finished game for the choice of the next one, which opens over
        // the screen as it goes: closing first showed the bare table for a frame or two.
        // An endgame with a goal has nothing to choose: it stays on the board.
        onLeave={goal ? undefined : () => setSetup(true)}
        onClose={resultScreen.close}
      />
      {puzzle && puzzleDecided && mateDrill && isMatePuzzle(puzzle) && (
        <MateResult
          open={!!puzzleEnd && puzzleResult === puzzleEnd}
          onClose={() => setPuzzleResult(null)}
          puzzle={puzzle}
          fromMap={mateDrill.fromMap}
          won={puzzleState === 'solved'}
          matched={matched}
          answer={help.answer}
          saved={readPractised(trainingStorage()).has(puzzle.id)}
          verdict={puzzleVerdict}
          counter={
            mateIndex < 0
              ? null
              : t('practice.round', { n: mateIndex + 1, total: series.length })
          }
          onAgain={() => startPuzzle(puzzle, null, mateDrill)}
          onNext={
            nextMate ? () => startPuzzle(nextMate, null, mateDrill) : null
          }
          onBack={puzzleMap}
        />
      )}
      {puzzle && puzzleDecided && !mateDrill && (
        <PuzzleResult
          animate={settings.resultEffects}
          daily={daily !== null}
          saved={
            daily === null
              ? (readStars(trainingStorage()).get(puzzle.id) ?? 0) >=
                puzzleStars
              : (trainingDays(trainingStorage()).get(daily)?.stars ?? 0) >=
                puzzleStars
          }
          open={!!puzzleEnd && puzzleResult === puzzleEnd}
          onOpenChange={(open) => setPuzzleResult(open ? puzzleEnd : null)}
          solved={puzzleState === 'solved'}
          stars={puzzleStars}
          level={
            daily !== null
              ? t('growth.daily')
              : puzzleLevel
                ? t('endgames.levelTitle', puzzleLevel)
                : t('endgames.title')
          }
          name={daily !== null ? t('club.success') : puzzleTitle(puzzle)}
          streakDays={dailyStreak}
          verdict={puzzleVerdict}
          best={priorBest}
          cooling={cooling}
          capped={starsFor(help) > puzzleStars}
          liked={puzzleLiked}
          onLike={likePuzzle}
          onAgain={() => startPuzzle(puzzle, daily)}
          onNext={
            library &&
            followingLevel &&
            isOpen(
              library,
              readStars(trainingStorage(), unsaved),
              followingLevel.id,
            )
              ? () => enterLevel(followingLevel, library)
              : null
          }
          onMap={puzzleMap}
        />
      )}
      <Dialog
        open={setup}
        onOpenChange={(open) => {
          if (!open) closeSetup();
        }}
      >
        <DialogContent className="ai-setup" showCloseButton={false}>
          <button
            className="ai-setup-close"
            aria-label={t(
              started ? 'ai.setup.close.started' : 'ai.setup.close',
            )}
            onClick={closeSetup}
          >
            <X size={20} />
          </button>
          {picking ? (
            <OpeningPicker
              opening={nextOpening}
              human={human}
              onHuman={chooseHuman}
              onChange={setNextOpening}
              onDone={() => closeStep('.opening-row', () => setPicking(false))}
            />
          ) : (
            <>
              <DialogTitle>{t('ai.setup.title')}</DialogTitle>
              {started && (
                <DialogDescription>{t('ai.setup.replaces')}</DialogDescription>
              )}
              {custom && (
                <fieldset>
                  <legend>{t('ai.setup.position')}</legend>
                  <div className="ai-choice-row">
                    {[false, true].map((on) => (
                      <button
                        key={String(on)}
                        aria-pressed={fromCustom === on}
                        className={fromCustom === on ? 'selected' : ''}
                        onClick={() => setFromCustom(on)}
                      >
                        {on
                          ? `${t('ai.setup.position.custom')} · ${t('ai.setup.toMove', { side: sideName(locale, custom.turn) })}`
                          : t('ai.setup.position.opening')}
                      </button>
                    ))}
                  </div>
                </fieldset>
              )}
              <AiSetupFields
                human={human}
                level={level}
                setHuman={chooseHuman}
                setLevel={setLevel}
                custom={(!!custom && fromCustom) || !!nextOpening?.moves.length}
              >
                {!(custom && fromCustom) && (
                  <OpeningRow
                    opening={nextOpening}
                    human={human}
                    onOpen={(row) => openStep(row, () => setPicking(true))}
                  />
                )}
              </AiSetupFields>
              {error && (
                <p className="ai-setup-error" role="alert">
                  {errorText(locale, error)}
                </p>
              )}
              {engineState === 'error' ? (
                <button className="primary-button" onClick={retryEngine}>
                  {t('ai.setup.reload')}
                </button>
              ) : (
                <button
                  className="primary-button"
                  disabled={engineState !== 'ready'}
                  onClick={start}
                >
                  <Bot size={18} />
                  {t(
                    engineState === 'ready'
                      ? 'ai.setup.start'
                      : 'ai.engineLoading',
                  )}
                </button>
              )}
              {started && (
                <button className="ai-cancel" onClick={() => setSetup(false)}>
                  {t('ai.setup.continue')}
                </button>
              )}
              {engineCredit}
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog
        open={!!offered}
        onOpenChange={(open) => {
          if (!open) goHome('/');
        }}
      >
        {offered && (
          <DialogContent
            className="ai-setup work-dialog"
            showCloseButton={false}
          >
            <button
              className="ai-setup-close"
              aria-label={t('dialog.close')}
              onClick={() => goHome('/')}
            >
              <X size={20} />
            </button>
            <StartWork
              work={offered}
              shared
              onStart={(setup) => startWork(offered, setup)}
            />
          </DialogContent>
        )}
      </Dialog>
      <RecordExport
        open={exporting}
        onOpenChange={setExporting}
        fen={boardFen(board, turn)}
        link={recordLink(location.origin, startPosition(room), room.history)}
        onDownload={download}
      />
      {/* The AI's draw offer, as a friend's is asked: the board waits behind it until the
          player declines or accepts. */}
      <AlertDialog open={drawOffer === ai} onOpenChange={() => {}}>
        <AlertDialogContent className="small-window offer-dialog">
          <AlertDialogTitle>
            {t('room.offer.panel.draw', { side: sideName(locale, ai) })}
          </AlertDialogTitle>
          <div className="window-actions">
            <button onClick={() => answerDraw(false)}>
              {t('room.offer.decline')}
            </button>
            <button onClick={() => answerDraw(true)}>
              {t('room.offer.accept')}
            </button>
          </div>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={confirmResign} onOpenChange={setConfirmResign}>
        <DialogContent className="small-window" showCloseButton={false}>
          <button
            className="dialog-x"
            aria-label={t('dialog.close')}
            onClick={() => setConfirmResign(false)}
          >
            <X size={18} />
          </button>
          <DialogTitle>{t('dialog.resign.title')}</DialogTitle>
          <DialogDescription>{t('ai.resign.body')}</DialogDescription>
          <div className="window-actions">
            <button onClick={() => setConfirmResign(false)}>
              {t('ai.resign.keep')}
            </button>
            <button
              onClick={() => {
                setMatch(resignAiMatch);
                setConfirmResign(false);
                backToLive();
              }}
            >
              {t('dialog.resign.confirm')}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
