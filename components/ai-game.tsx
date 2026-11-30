'use client';
/* oxlint-disable next/no-html-link-for-pages -- AI isolation requires full document navigation; this component is also a standalone Pages entry. */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  ChevronLeft,
  ChevronRight,
  Flag,
  GitBranch,
  Download,
  Eye,
  Handshake,
  LayoutGrid,
  Lightbulb,
  Menu,
  RotateCcw,
  ScrollText,
  Settings2,
  Sparkles,
  Swords,
  Undo2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import ChessBoard from './chess-board';
import CapturedTray from './captured-tray';
import GameRecord from './game-record';
import GameAnalysisControls from './game-analysis-controls';
import { useGameAnalysis } from '@/lib/use-game-analysis';
import { ratingReviewSelection } from '@/lib/analysis-review';
import GameSheet from './game-sheet';
import AiLevelPicker from './ai-level-picker';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from './ui/dropdown-menu';
import {
  AI_LEVELS,
  boardFen,
  aiAcceptsDraw,
  aiMovePause,
  aiOffersDraw,
  answerAiDraw,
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
  saveAiSetup,
  slipMove,
  squareToEngine,
  undoAiTurn,
  type AiLevel,
  type EngineInfo,
} from '@/lib/ai-game';
import { errorInfo, errorText, type ErrorInfo } from '@/lib/errors';
import { playerName, reasonText, sideName } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { BrowserEngine, aiBase, prepareAiPage } from '@/lib/ai-engine';
import { reportClientError } from '@/lib/telemetry';
import { useAutoArchive } from '@/lib/use-auto-archive';
import { findArchivedGame } from '@/lib/archive-sync';
import ReviewScreen from '@/components/review-screen';
import ResultScreen, {
  endSounds,
  isEndEffect,
  useResultScreen,
} from '@/components/result-screen';
import {
  replayArchive,
  archiveGame,
  archiveLabel,
  type ArchivedGame,
} from '@/lib/archive';
import AccountMenu from '@/components/account-menu';
import { useAccount } from '@/lib/use-account';
import EffectSettings from '@/components/effect-settings';
import { useEffectSettings } from '@/lib/use-effect-settings';
import { visibleEffect, type SettingKey } from '@/lib/effect-settings';
import type { MoveStyle } from '@/lib/motion';
import { feedbackSounds, GameAudio, soundPan } from '@/lib/game-audio';
import {
  branchFeedback,
  effectDuration,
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
import { useGameViewport } from '@/lib/use-game-viewport';
import { applyAction } from '@/lib/game';
import {
  isOpening,
  parseFen,
  startPosition,
  type Position,
} from '@/lib/position';
import {
  parseRecordLink,
  recordLink,
  recordQuery,
  recordText,
  type ImportedRecord,
} from '@/lib/record';
import { NAME } from '@/lib/tokens';
import PositionEditor from './position-editor';
import EndgameList, { StarRow } from './endgame-list';
import PuzzleResult from './puzzle-result';
import { historyMoveText } from '@/lib/notation';
import {
  endgameState,
  endgameChapters,
  findEndgame,
  loadEndgames,
  nextLevel,
  saveStars,
  starsFor,
  type Endgame,
} from '@/lib/endgames';
import RecordExport from './record-export';

type Branch = { boards: Board[]; turns: Side[]; base: string; moves: string[] };
const search = () => new URLSearchParams(location.search);
/** A short stable name for an imported game, so its analysis is cached under one id. */
function recordId(query: string) {
  let hash = 2166136261;
  for (let i = 0; i < query.length; i++)
    hash = Math.imul(hash ^ query.charCodeAt(i), 16777619);
  return `import:${(hash >>> 0).toString(36)}:${query.length}`;
}
type AnalysisResult = { key: string; info: EngineInfo };

export default function AiGame() {
  const { locale, t, tn, notation } = useLocale();
  const { settings, setSetting } = useEffectSettings();
  const account = useAccount();
  const sound = settings.sound;
  const [sessionId] = useState(() => crypto.randomUUID());
  const [archiveId, setArchiveId] = useState(() =>
    new URLSearchParams(location.search).get('game'),
  );
  const [archived, setArchived] = useState<ArchivedGame | null>(null);
  const [archiveLoadError, setArchiveLoadError] = useState<ErrorInfo | null>(
    null,
  );
  const [match, setMatch] = useState(() => createAiMatch('red', 'medium'));
  const [started, setStarted] = useState(false);
  // 摆棋 (`?edit`, optionally `?edit=<FEN>`) and a shared game (`?fen=…&moves=…`) open
  // without the setup dialog.
  const [editing, setEditing] = useState(() => search().has('edit'));
  const [setup, setSetup] = useState(
    () =>
      !archiveId &&
      !search().has('edit') &&
      !search().has('endgames') &&
      !search().has('endgame') &&
      !search().has('fen') &&
      !search().has('moves'),
  );
  /** The id of the game being replayed from a pasted record or a link, if one is. */
  const [imported, setImported] = useState<string | null>(null);
  /** The move at which an imported game was decided, when the record went on past it. */
  const [importCut, setImportCut] = useState<number | null>(null);
  const [linkError, setLinkError] = useState<ErrorInfo | null>(null);
  /** A set-up position the next game may start from, and whether it will. */
  const [custom, setCustom] = useState<Position | null>(null);
  const [fromCustom, setFromCustom] = useState(false);
  const [exporting, setExporting] = useState(false);
  // 残局练习: the list (`?endgames`) and the puzzle being played (`?endgame=<id>`).
  const [listing, setListing] = useState(() => search().has('endgames'));
  const [puzzle, setPuzzle] = useState<Endgame | null>(null);
  /** The library, once a puzzle has loaded it: for the level's place and the next one. */
  const [library, setLibrary] = useState<readonly Endgame[] | null>(null);
  /** What this puzzle has been helped with, which sets its stars; a retry keeps it. */
  const [help, setHelp] = useState({ hint: false, answer: false });
  /** The try whose end is showing (`puzzleEnd`), or null. */
  const [puzzleResult, setPuzzleResult] = useState<string | null>(null);
  const [human, setHuman] = useState<Side>(
    () => loadAiSetup(setupStorage()).human,
  );
  const [level, setLevel] = useState<AiLevel>(
    () => loadAiSetup(setupStorage()).level,
  );
  const [engineState, setEngineState] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [engineAttempt, setEngineAttempt] = useState(0);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [review, setReview] = useState<number | null>(null);
  const [branch, setBranch] = useState<Branch | null>(null);
  const [analysisOn, setAnalysisOn] = useState(true);
  const [evaluation, setEvaluation] = useState<AnalysisResult | null>(null);
  const [searching, setSearching] = useState(false);
  const [sheet, setSheet] = useState<'record' | 'analysis' | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [visible, setVisible] = useState(true);
  const [boardEffect, setBoardEffect] = useState<BoardEffect | null>(null);
  const [assetBase, setAssetBase] = useState('./');
  const engineRef = useRef<BrowserEngine | null>(null);
  const [analysisEngine, setAnalysisEngine] = useState<BrowserEngine | null>(
    null,
  );
  const [ratedPly, setRatedPly] = useState<number | null>(null);
  const audioRef = useRef<GameAudio | null>(null);
  const soundRef = useRef(sound);
  const feedbackRef = useRef<FeedbackRoom | null>(null);
  const viewRef = useRef({ live: true, branch: false, results: true });
  const viewport = useGameViewport(started);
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
  const archiveFailed = useAutoArchive(
    room,
    started && !archived && !archiveId && !imported
      ? `ai:${sessionId}:${room.round}`
      : null,
    { kind: 'ai', level: match.level },
    match.human,
    !!account.user,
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
        setReview(0);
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
  // An archived or imported game is only replayed; there is no live game behind it.
  const fixed = !!archived || !!imported;
  const live = review === null && !branch && !fixed;
  const puzzleState = puzzle
    ? endgameState(
        puzzle,
        room.history.filter((m) => m.side === 'red').length,
        room.result,
      )
    : null;
  // A level is decided once red's moves run out, before any result: the AI then stops,
  // or its reply would reopen the level's end.
  const aiTurn =
    started &&
    live &&
    !room.result &&
    room.turn !== match.human &&
    (!puzzleState || puzzleState === 'playing');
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
    engineState === 'ready';
  const canMove =
    started &&
    !setup &&
    (!!branch || (live && !room.result && room.turn === match.human));
  const targets = selected === null ? [] : legalTargets(board, selected);
  const canUndo =
    !fixed &&
    (room.history.some((m) => m.side === match.human) || !!room.result);
  const ended = live && !!room.result;
  const puzzleStars = starsFor(help);
  const redMoves = room.history.filter((m) => m.side === 'red').length;
  const puzzleVerdict = puzzle
    ? room.result
      ? t('endgames.lost')
      : t('endgames.over', { n: puzzle.mate })
    : '';
  useEffect(() => {
    if (puzzle && puzzleState === 'solved')
      saveStars(
        typeof localStorage === 'undefined' ? null : localStorage,
        puzzle.id,
        puzzleStars,
      );
  }, [puzzle, puzzleState, puzzleStars]);
  // The level's end opens once its stamp has landed on the board; it belongs to that try.
  const puzzleEnd =
    puzzle && puzzleState && puzzleState !== 'playing'
      ? `${puzzle.id}:${room.round}:${room.history.length}:${puzzleState}`
      : null;
  useEffect(() => {
    if (!puzzleEnd) return;
    const timer = setTimeout(() => setPuzzleResult(puzzleEnd), 1100);
    return () => clearTimeout(timer);
  }, [puzzleEnd]);
  /** Where a level stands: its chapter, its number in it. */
  const puzzleLevel = useMemo(() => {
    if (!puzzle || !library) return null;
    const chapters = endgameChapters(library);
    const at = chapters.findIndex((c) => c.puzzles.includes(puzzle));
    return at < 0
      ? null
      : { chapter: at + 1, n: chapters[at].puzzles.indexOf(puzzle) + 1 };
  }, [puzzle, library]);
  const resultScreen = useResultScreen(
    started && live && room.result && !puzzle
      ? `${sessionId}:${room.round}:${room.history.length}:${room.result.reason}`
      : null,
    ended,
    room.result,
  );

  function unlockSound() {
    if (!soundRef.current) return;
    audioRef.current ??= new GameAudio();
    audioRef.current.unlock();
  }
  function playSound(
    kind: SoundKind,
    delay = 0,
    pan = 0,
    style: MoveStyle = 'glide',
  ) {
    if (soundRef.current) audioRef.current?.play(kind, delay, pan, style);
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

  // Synchronize loading feedback with the lifetime of the external engine search.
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
      (!aiTurn && !analysisOn && !considering) ||
      !hasLegalMove(board, turn)
    ) {
      setSearching(false);
      return;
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
    setSearching(true);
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
        },
      })
      .then((token) => {
        if (controller.signal.aborted) return;
        if (considering) {
          const accept = aiAcceptsDraw(match, latest);
          reply = setTimeout(
            () => {
              if (controller.signal.aborted) return;
              setSearching(false);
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
        if (!aiTurn) {
          setSearching(false);
          return;
        }
        // The weakest levels now and then play a move at random instead.
        const slip = slipMove(match.room, AI_LEVELS[match.level]);
        const move = token && engineMove(slip ?? token);
        if (!move || !legalMove(board, move.from, move.to, turn)) {
          setSearching(false);
          setEngineState('error');
          setError(errorInfo(null, 'engine-no-move'));
          return;
        }
        const offer = aiOffersDraw(match, latest);
        reply = setTimeout(
          () => {
            if (controller.signal.aborted) return;
            setSearching(false);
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
        setSearching(false);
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
    considering,
    live,
    ended,
    analysisOn,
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
  function closeSetup() {
    if (started) setSetup(false);
    else window.location.assign('../');
  }
  function start() {
    setRatedPly(null);
    setArchived(null);
    setArchiveId(null);
    setArchiveLoadError(null);
    setImported(null);
    setImportCut(null);
    setPuzzle(null);
    window.history.replaceState(null, '', location.pathname);
    const from = fromCustom && custom ? custom : undefined;
    saveAiSetup(setupStorage(), from ? { level } : { level, human });
    setMatch((current) =>
      createAiMatch(
        human,
        level,
        started && !imported ? current.room.round + 1 : 1,
        from,
      ),
    );
    setStarted(true);
    setSetup(false);
    setReview(null);
    setBranch(null);
    setSelected(null);
    setEvaluation(null);
    setSheet(null);
  }
  /** Replay a pasted record or a shared game: its moves until one decides it, then the
   * board, the engine's view and 推演 as for a saved game. */
  function loadRecord(record: ImportedRecord) {
    const next = createAiMatch('red', level, 1, record.start);
    const { room: game } = next;
    game.players = {
      red: { id: 'red', name: NAME.player },
      black: { id: 'black', name: NAME.player },
    };
    let played = 0;
    for (const move of record.moves) {
      if (game.result) break;
      applyAction(game, game.turn, { action: 'move', ...move }, game.createdAt);
      played++;
    }
    const query = recordQuery(record.start, record.moves.slice(0, played));
    setImported(recordId(query));
    setPuzzle(null);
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
    if (!search().has('fen') && !search().has('moves')) return;
    let active = true;
    void Promise.resolve(location.search)
      .then(parseRecordLink)
      .then((record) => {
        if (active && record) loadRecord(record);
      })
      .catch((error: unknown) => {
        if (!active) return;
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
  function startPuzzle(next: Endgame) {
    if (next.id !== puzzle?.id) setHelp({ hint: false, answer: false });
    setPuzzleResult(null);
    void loadEndgames().then(setLibrary);
    setPuzzle(next);
    setMatch(createAiMatch('red', 'grandmaster', 1, parseFen(next.fen)));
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
    setSheet(null);
    window.history.replaceState(
      null,
      '',
      `${location.pathname}?endgame=${encodeURIComponent(next.id)}`,
    );
  }
  // `?endgame=<id>` opens that puzzle; an id this version does not have opens the list.
  useEffect(() => {
    const id = search().get('endgame');
    if (id === null) return;
    let active = true;
    void loadEndgames().then((list) => {
      if (!active) return;
      const found = findEndgame(list, id);
      if (found) startPuzzle(found);
      else setListing(true);
    });
    return () => {
      active = false;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** 摆棋, from the position on the board, or from `?edit=<FEN>` when the page opened so. */
  function editorStart(): Position {
    const fen = search().get('edit');
    if (fen && !started)
      try {
        return parseFen(fen);
      } catch {
        /* Start from the board instead. */
      }
    return { board, turn };
  }
  /** The setup dialog, to play the AI from `position`. */
  function playFrom(position: Position) {
    const opening = isOpening(position);
    setCustom(opening ? null : position);
    setFromCustom(!opening);
    setHuman(position.turn);
    setEditing(false);
    setSetup(true);
  }
  function backToLive() {
    setRatedPly(null);
    setBoardEffect(null);
    setReview(fixed && room.history.length ? room.history.length : null);
    setBranch(null);
    setSelected(null);
    setSheet(null);
  }
  function undo() {
    setMatch(undoAiTurn);
    backToLive();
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
  /** The move a puzzle wants now: the next of its line while the game follows it, else the
   * engine's best. */
  async function puzzleMove() {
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
      signal: new AbortController().signal,
    });
    return token ? engineMove(token) : null;
  }
  /** 提示 lifts the piece to move, its moves shown; it costs a star. */
  async function puzzleHint() {
    if (!puzzleTurn) return;
    setHelp((h) => ({ ...h, hint: true }));
    const move = await puzzleMove();
    if (move && legalMove(board, move.from, move.to, turn)) {
      playSound('select', 0, soundPan(move.from, match.human === 'black'));
      setSelected(move.from);
    }
  }
  /** 答案 plays the move for you; the level then gives one star. */
  async function puzzleAnswer() {
    if (!puzzleTurn) return;
    setHelp({ hint: true, answer: true });
    const move = await puzzleMove();
    if (move && legalMove(board, move.from, move.to, turn)) {
      setMatch((current) =>
        current === match ? playAiMove(current, move.from, move.to) : current,
      );
      setSelected(null);
    }
  }
  /** The map, at this level. */
  function puzzleMap() {
    setPuzzleResult(null);
    setListing(true);
  }
  const redShare =
    info?.mate !== undefined
      ? info.mate > 0
        ? 96
        : info.mate < 0
          ? 4
          : 50
      : 50 + 44 * Math.tanh((info?.cp ?? 0) / 500);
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
  // and the move to play. During the AI's own turn its search is not advice for us.
  function analysisPanel(inSheet = false) {
    const advice = ended
      ? t('ai.best.ended')
      : aiTurn
        ? t('ai.thinking')
        : best
          ? t('ai.best.recommended', { move: best })
          : searching
            ? t('ai.best.searching')
            : t('ai.best.idle');
    return (
      <div className="ai-analysis-panel">
        {!inSheet && (
          <div className="ai-analysis-title">
            <Sparkles size={18} />
            <strong>{t('ai.panel.title')}</strong>
          </div>
        )}
        {analysisOn ? (
          <>
            <strong className="ai-verdict">
              {ended ? status : evaluationLabel(info, locale)}
            </strong>
            {!ended && (
              <>
                <div
                  className="ai-score-track"
                  aria-label={t('ai.eval.label', {
                    label: evaluationLabel(info, locale),
                  })}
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
            <p
              className={`ai-best-move ${best && !ended && !aiTurn ? '' : 'pending'}`}
            >
              {advice}
            </p>
          </>
        ) : (
          <p className="ai-muted">{t('ai.panel.hint')}</p>
        )}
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
  const engineCredit = (
    <p className="ai-engine-credit">
      {t('ai.engineCredit')}{' '}
      <a
        href="https://github.com/fairy-stockfish/fairy-stockfish.wasm"
        target="_blank"
        rel="noreferrer"
      >
        Fairy-Stockfish
      </a>{' '}
      ·{' '}
      <a href={`${assetBase}engine/SOURCE.md`} target="_blank" rel="noreferrer">
        {t('ai.license')}
      </a>
    </p>
  );
  const statusLine = (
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
              <span className="player-name">
                {imported
                  ? sideName(locale, side)
                  : playerName(
                      locale,
                      archived
                        ? archived.players[side]
                        : me
                          ? t('name.me')
                          : t('name.ai'),
                    )}
              </span>
              {!me &&
                !imported &&
                (!archived || archived.mode.kind === 'ai') && (
                  <em className="player-tag">
                    {levelName(locale, match.level)}
                  </em>
                )}
            </strong>
          </div>
          <CapturedTray
            board={board}
            side={side}
            start={startPosition(room).board}
          />
          {!me && !fixed && (
            <span className="bar-status" aria-hidden="true">
              {statusLine}
            </span>
          )}
          {!me && !imported && (!archived || archived.mode.kind === 'ai') && (
            <Bot size={20} aria-label={t('ai.player.computer')} />
          )}
        </div>
      </div>
    );
  }

  if (listing)
    return (
      <EndgameList
        focus={puzzle?.id}
        onPick={startPuzzle}
        onClose={() => {
          setListing(false);
          if (!started) setSetup(true);
        }}
      />
    );
  if (editing)
    return (
      <PositionEditor
        initial={editorStart()}
        flipped={match.human === 'black'}
        error={linkError}
        onPlay={playFrom}
        onAnalyse={(position) =>
          loadRecord({ start: position, moves: [], style: null })
        }
        onImport={loadRecord}
        onClose={() => {
          setEditing(false);
          setLinkError(null);
          if (!started) setSetup(true);
        }}
      />
    );
  if (archiveId && !archived)
    return (
      <main className="app-shell">
        <a href="../">{t('ai.back')}</a>
        <p role={archiveLoadError ? 'alert' : 'status'}>
          {archiveLoadError
            ? errorText(locale, archiveLoadError)
            : t('ai.loadingGame')}
        </p>
        {archiveLoadError && (
          <button
            onClick={() => {
              setArchiveId(null);
              setSetup(true);
              window.history.replaceState(null, '', location.pathname);
            }}
          >
            {t('ai.startPlaying')}
          </button>
        )}
      </main>
    );
  // A friend game reviewed straight after it ended returns to its room for a rematch;
  // opened from the lobby's list, the room may be long gone, so it returns there.
  const backToRoom =
    archived?.mode.kind === 'friend' &&
    new URLSearchParams(location.search).get('back') === 'room'
      ? archived.id.split(':')[1]
      : null;
  // A finished game opens in the full review screen; unfinished games keep the inline replay.
  if (reviewing && analysisGame && !branch && !setup)
    return (
      <ReviewScreen
        game={analysisGame}
        history={room.history}
        finalBoard={room.board}
        flipped={match.human === 'black'}
        ply={index}
        onPly={navigate}
        analysis={whole}
        onExplore={explore}
        onExit={
          fixed
            ? () =>
                window.location.assign(
                  backToRoom
                    ? `../?room=${encodeURIComponent(backToRoom)}`
                    : '../',
                )
            : backToLive
        }
        exitTo={fixed && !backToRoom ? 'club' : 'game'}
      />
    );
  return (
    <main
      className={`app-shell table-view ai-room ${started ? 'in-room' : ''} ${ended ? 'game-ended' : ''}`}
      style={viewport}
      onPointerDown={unlockSound}
      onKeyDownCapture={unlockSound}
    >
      <header className="site-header">
        <a className="brand" href="../">
          <span className="brand-seal">楚</span>
          <span>{t('brand.name')}</span>
        </a>
        <div className="header-tools">
          <button
            className="text-button"
            aria-label={t('ai.edit.label')}
            title={t('ai.edit.label')}
            onClick={() => setEditing(true)}
          >
            <LayoutGrid size={17} />
            <span className="tool-label">{t('ai.edit')}</span>
          </button>
          <button
            className="text-button"
            aria-label={t('ai.endgames')}
            title={t('ai.endgames')}
            onClick={() => setListing(true)}
          >
            <Swords size={17} />
            <span className="tool-label">{t('ai.endgames')}</span>
          </button>
          <button
            className="text-button"
            aria-label={t('ai.newGame.label')}
            onClick={() => setSetup(true)}
          >
            <Settings2 size={17} />
            <span className="tool-label">{t('ai.newGame')}</span>
          </button>
          <AccountMenu account={account} />
        </div>
      </header>
      <div className="ai-mobile-nav">
        <a href="../" aria-label={t('ai.back')}>
          <ArrowLeft size={20} />
        </a>
        {puzzle ? (
          <>
            <strong>
              {puzzleLevel
                ? t('endgames.levelTitle', puzzleLevel)
                : t('endgames.title')}
            </strong>
            <span aria-label={tn('endgames.starsEarned', puzzleStars)}>
              <StarRow n={puzzleStars} size={14} />
            </span>
            <button onClick={puzzleMap} aria-label={t('endgames.map')}>
              <Swords size={20} />
            </button>
          </>
        ) : (
          <>
            <strong>
              {t(
                imported
                  ? room.history.length
                    ? 'ai.imported'
                    : 'editor.analyse'
                  : archived
                    ? 'ai.review'
                    : 'ai.practice',
              )}
            </strong>
            <span>
              {imported
                ? room.history.length
                  ? tn('ai.imported.banner', room.history.length)
                  : t('ai.setup.toMove', { side: sideName(locale, turn) })
                : t('ai.mobileSub', {
                    mode:
                      archived?.mode.kind === 'friend'
                        ? t('room.friendGame')
                        : levelName(locale, match.level),
                    n: room.round,
                  })}
            </span>
            <button
              onClick={() => setSetup(true)}
              aria-label={t('ai.newGame.label')}
            >
              <Settings2 size={20} />
            </button>
          </>
        )}
      </div>
      <output className="ai-status-line">
        <span>{statusLine}</span>
      </output>
      {puzzle && (
        <div className={`puzzle-banner ${puzzleState ?? ''}`}>
          <strong>{t('endgames.goal.short', { mate: puzzle.mate })}</strong>
          {locale === 'zh' && <span>{puzzle.name}</span>}
          <span
            className="puzzle-pips"
            aria-label={tn(
              'endgames.left',
              Math.max(0, puzzle.mate - redMoves),
            )}
          >
            {Array.from({ length: puzzle.mate }, (_, i) => (
              <i key={i} className={i < redMoves ? 'on' : ''} />
            ))}
            <small aria-hidden="true">
              {tn('endgames.left', Math.max(0, puzzle.mate - redMoves))}
            </small>
          </span>
          <span
            className="puzzle-banner-stars"
            aria-label={tn('endgames.starsEarned', puzzleStars)}
          >
            <StarRow n={puzzleStars} size={15} />
          </span>
          {puzzleState !== 'playing' && (
            <output className="puzzle-verdict">
              {puzzleState === 'solved' ? t('endgames.won') : puzzleVerdict}
            </output>
          )}
        </div>
      )}
      {drawOffer === ai && (
        <output className="mobile-offer-bar">
          <span>
            {t('room.offer.panel.draw', { side: sideName(locale, ai) })}
          </span>
          <button onClick={() => answerDraw(false)}>
            {t('room.offer.decline')}
          </button>
          <button className="accept-offer" onClick={() => answerDraw(true)}>
            {t('room.offer.accept')}
          </button>
        </output>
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
            <p className="archive-banner">
              {tn('ai.imported.banner', room.history.length)}
              {importCut !== null &&
                ` · ${t('ai.imported.cut', { n: importCut })}`}
            </p>
          )}
          {fixed && hasLegalMove(board, turn) && (
            <button
              className="secondary-button play-from-here"
              onClick={() => playFrom({ board, turn })}
            >
              <Bot size={16} />
              {t('ai.playFromHere')}
            </button>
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
          {player(opposite(match.human))}
          <div className="board-stage">
            <EffectSettings settings={settings} onChange={changeSetting} />
            <ChessBoard
              board={board}
              onDeal={() => playSound('deal')}
              onPattern={(_, delay) => playSound('pattern', delay / 1000)}
              flipped={match.human === 'black'}
              selected={selected}
              targets={settings.hints ? targets : []}
              last={branch ? null : room.history[index - 1]}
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
          {player(match.human)}
          {(branch || review !== null) && (
            <div className="analysis-controls">
              <span>
                {branch
                  ? tn('play.exploring', branch.boards.length - 1)
                  : t('ai.replay', { index, total: room.history.length })}
              </span>
              {branch ? (
                <button
                  disabled={branch.boards.length < 2}
                  onClick={() => {
                    setBoardEffect(null);
                    setBranch({
                      ...branch,
                      boards: branch.boards.slice(0, -1),
                      turns: branch.turns.slice(0, -1),
                      moves: branch.moves.slice(0, -1),
                    });
                    setSelected(null);
                  }}
                >
                  <Undo2 size={16} />
                  {t('play.backOne')}
                </button>
              ) : (
                <>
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
              <button onClick={backToLive}>
                {t(
                  imported
                    ? 'ai.backToRecord'
                    : archived
                      ? 'ai.backToReview'
                      : 'play.backToGame',
                )}
              </button>
            </div>
          )}
          {puzzle ? (
            <div className="ai-desktop-actions puzzle-actions">
              <button disabled={!puzzleTurn} onClick={puzzleHint}>
                <Lightbulb size={18} />
                {t('endgames.hint')}
              </button>
              <button disabled={!canUndo} onClick={undo}>
                <Undo2 size={18} />
                {t('play.undo')}
              </button>
              <button onClick={() => startPuzzle(puzzle)}>
                <RotateCcw size={18} />
                {t('endgames.retry')}
              </button>
              <button
                className="puzzle-answer"
                disabled={!puzzleTurn}
                onClick={puzzleAnswer}
              >
                <Eye size={18} />
                {t('endgames.answer')}
              </button>
              <button
                className="ai-sound-toggle"
                aria-label={t(
                  sound ? 'room.sound.off.label' : 'room.sound.on.label',
                )}
                title={t(sound ? 'room.sound.off' : 'room.sound.on')}
                onClick={toggleSound}
              >
                {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </button>
            </div>
          ) : (
            <div className="ai-desktop-actions">
              <button disabled={!canUndo} onClick={undo}>
                <Undo2 size={18} />
                {t('play.undo')}
              </button>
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
              <button disabled={!canDraw} onClick={offerDraw}>
                <Handshake size={18} />
                {t('play.draw')}
              </button>
              <button
                disabled={!!room.result || fixed}
                onClick={() => setConfirmResign(true)}
              >
                <Flag size={18} />
                {t('play.resign')}
              </button>
              <button
                className="ai-sound-toggle"
                aria-label={t(
                  sound ? 'room.sound.off.label' : 'room.sound.on.label',
                )}
                title={t(sound ? 'room.sound.off' : 'room.sound.on')}
                onClick={toggleSound}
              >
                {sound ? <Volume2 size={18} /> : <VolumeX size={18} />}
              </button>
            </div>
          )}
          {puzzle && (
            <p className="puzzle-help-note">{t('endgames.helpNote')}</p>
          )}
        </section>
        <aside
          className={`room-column ${analysisGame ? 'whole-analysis-column' : ''}`}
        >
          {drawOffer === ai && (
            <section className="panel offer-panel">
              <Handshake size={24} />
              <h3>
                {t('room.offer.panel.draw', { side: sideName(locale, ai) })}
              </h3>
              <div className="button-pair">
                <button
                  className="secondary-button"
                  onClick={() => answerDraw(false)}
                >
                  {t('room.offer.decline')}
                </button>
                <button
                  className="primary-button compact"
                  onClick={() => answerDraw(true)}
                >
                  {t('room.offer.accept')}
                </button>
              </div>
            </section>
          )}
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
              onLive={backToLive}
            />
          </section>
          {engineCredit}
        </aside>
      </div>
      {!puzzle && (
        <button
          className="ai-mobile-evaluation"
          onClick={() => setSheet('analysis')}
          aria-label={t('ai.mobile.eval')}
        >
          <Sparkles size={17} />
          <strong>
            {analysisOn
              ? ended
                ? t('ai.mobile.over')
                : evaluationLabel(info, locale)
              : t('ai.mobile.off')}
          </strong>
          <span>
            {analysisOn && !ended
              ? aiTurn
                ? t('ai.thinking')
                : best
                  ? t('ai.mobile.best', { move: best })
                  : searching
                    ? t('ai.mobile.analyzing')
                    : '—'
              : t('ai.mobile.details')}
          </span>
          <ChevronRight size={16} />
        </button>
      )}
      <nav className="mobile-dock ai-dock" aria-label={t('ai.dock.toolbar')}>
        <DropdownMenu>
          <DropdownMenuTrigger
            className="dock-button dock-menu"
            aria-label={t('play.actions')}
          >
            <Menu size={23} />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="start"
            sideOffset={10}
            className="game-menu-popover"
          >
            {/* Only what a game in progress needs; puzzles and 摆棋 are in the lobby. */}
            <DropdownMenuItem onClick={() => location.assign('../')}>
              <ArrowLeft />
              <span>{t('ai.back')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setSetup(true)}>
              <RotateCcw />
              <span>{t('ai.newGame')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canUndo} onClick={undo}>
              <Undo2 />
              <span>{t('play.undo')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!canDraw} onClick={offerDraw}>
              <Handshake />
              <span>{t('play.draw')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!!room.result || fixed}
              onClick={() => setConfirmResign(true)}
            >
              <Flag />
              <span>{t('play.resign')}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {puzzle ? (
          <>
            <button className="dock-button" onClick={() => startPuzzle(puzzle)}>
              <RotateCcw size={21} />
              <span>{t('endgames.retry')}</span>
            </button>
            <button
              className="dock-chat puzzle-hint"
              disabled={!puzzleTurn}
              onClick={puzzleHint}
            >
              <Lightbulb size={16} />
              <span>{t('endgames.hint')}</span>
            </button>
            <button className="dock-button" disabled={!canUndo} onClick={undo}>
              <Undo2 size={21} />
              <span>{t('play.undo')}</span>
            </button>
            <button
              className="dock-button puzzle-answer"
              disabled={!puzzleTurn}
              onClick={puzzleAnswer}
            >
              <Eye size={21} />
              <span>{t('endgames.answer')}</span>
            </button>
          </>
        ) : (
          <>
            <button
              className="dock-button"
              onClick={() => setSheet('record')}
              aria-label={t('dock.openMoves')}
            >
              <ScrollText size={21} />
              <span>{t('dock.moves')}</span>
            </button>
            <button
              className={`dock-chat ai-analysis-toggle ${analysisOn ? 'active' : ''}`}
              aria-pressed={analysisOn}
              onClick={() => setAnalysisOn(!analysisOn)}
            >
              <Sparkles size={16} />
              <span>
                {t(analysisOn ? 'ai.dock.analysisOn' : 'ai.dock.analysisOff')}
              </span>
            </button>
            <button className="dock-button" disabled={!canUndo} onClick={undo}>
              <Undo2 size={21} />
              <span>{t('play.undo')}</span>
            </button>
            <button
              className={`dock-button dock-analysis ${branch ? 'active' : ''}`}
              onClick={branch ? backToLive : explore}
            >
              <GitBranch size={21} />
              <span>{t(branch ? 'dock.back' : 'play.explore')}</span>
            </button>
          </>
        )}
      </nav>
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
          onLive={backToLive}
        />
      </GameSheet>
      <GameSheet
        open={sheet === 'analysis'}
        onOpenChange={(open) => setSheet(open ? 'analysis' : null)}
        title={t('ai.sheet.eval.title')}
        hideDescription
        description={t(
          branch
            ? 'ai.sheet.eval.branch'
            : review !== null
              ? 'ai.sheet.eval.review'
              : 'ai.sheet.eval.live',
        )}
      >
        {analysisPanel(true)}
      </GameSheet>
      {resultScreen.open && room.result && (
        <ResultScreen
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
          record={{
            id: `ai:${sessionId}:${room.round}`,
            name: `${t('name.ai')} · ${levelName(locale, match.level)}`,
            scope: `ai:${match.level}`,
          }}
          effect={visibleEffect(boardEffect, settings)}
          onStamp={(kind, delay) => playSound(kind, delay)}
          steam={{ onClick: undo }}
          rematch={{ onClick: () => setSetup(true) }}
          // A finished game's review is the full one, with the engine's analysis.
          review={{
            disabled: !room.history.length,
            onClick: () => navigate(0),
          }}
          // ✕ leaves the finished game for the choice of the next one.
          onClose={() => {
            resultScreen.close();
            setSetup(true);
          }}
        />
      )}
      {puzzle && puzzleState && puzzleState !== 'playing' && (
        <PuzzleResult
          open={!!puzzleEnd && puzzleResult === puzzleEnd}
          onOpenChange={(open) => setPuzzleResult(open ? puzzleEnd : null)}
          solved={puzzleState === 'solved'}
          stars={puzzleStars}
          level={
            puzzleLevel
              ? t('endgames.levelTitle', puzzleLevel)
              : t('endgames.title')
          }
          moves={room.history.map((move) => historyMoveText(move, notation))}
          verdict={puzzleVerdict}
          onAgain={() => startPuzzle(puzzle)}
          onNext={(() => {
            const next = library && nextLevel(library, puzzle.id);
            return next ? () => startPuzzle(next) : null;
          })()}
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
          <fieldset>
            <legend>{t('ai.setup.side')}</legend>
            <div className="ai-choice-row">
              {(['red', 'black'] as Side[]).map((side) => (
                <button
                  key={side}
                  aria-pressed={human === side}
                  className={human === side ? 'selected' : ''}
                  onClick={() => setHuman(side)}
                >
                  {sideChoice(
                    t(
                      custom && fromCustom
                        ? side === 'red'
                          ? 'ai.setup.redPlain'
                          : 'ai.setup.blackPlain'
                        : side === 'red'
                          ? 'ai.setup.red'
                          : 'ai.setup.black',
                    ),
                  )}
                </button>
              ))}
            </div>
          </fieldset>
          <AiLevelPicker level={level} onChange={setLevel} />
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
                engineState === 'ready' ? 'ai.setup.start' : 'ai.engineLoading',
              )}
            </button>
          )}
          {started && (
            <button className="ai-cancel" onClick={() => setSetup(false)}>
              {t('ai.setup.continue')}
            </button>
          )}
          {engineCredit}
        </DialogContent>
      </Dialog>
      <RecordExport
        open={exporting}
        onOpenChange={setExporting}
        fen={boardFen(board, turn)}
        link={recordLink(location.origin, startPosition(room), room.history)}
        onDownload={download}
      />
      <Dialog open={confirmResign} onOpenChange={setConfirmResign}>
        <DialogContent className="ai-setup">
          <DialogTitle>{t('dialog.resign.title')}</DialogTitle>
          <DialogDescription>{t('ai.resign.body')}</DialogDescription>
          <button
            className="primary-button"
            onClick={() => {
              setMatch(resignAiMatch);
              setConfirmResign(false);
              backToLive();
            }}
          >
            {t('dialog.resign.confirm')}
          </button>
          <button className="ai-cancel" onClick={() => setConfirmResign(false)}>
            {t('ai.resign.keep')}
          </button>
        </DialogContent>
      </Dialog>
    </main>
  );
}

/** A side's label, "colour · who moves first", in parts: Latin languages set the second part
 * under the first, where Chinese keeps one line. */
function sideChoice(label: string) {
  const [colour, ...rest] = label.split(' · ');
  if (!rest.length) return label;
  return (
    <>
      <span className="ai-side-colour">{colour}</span>
      <span className="ai-side-dot"> · </span>
      <span className="ai-side-move">{rest.join(' · ')}</span>
    </>
  );
}

function setupStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
