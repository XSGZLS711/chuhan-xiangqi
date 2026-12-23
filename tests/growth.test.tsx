import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { LocaleProvider } from '../lib/use-locale';
import { LOCALES, t } from '../lib/i18n';
import {
  createAiMatch,
  playAiMove,
  squareToEngine,
  engineMove,
} from '../lib/ai-game';
import { boardFen } from '../lib/position';
import { type ArchivedGame } from '../lib/archive';
import { createAnalysisCache } from '../lib/analysis-cache';
import { GAME_ANALYSIS_PROFILES } from '../lib/analyse-game';
import {
  completeMoveAnalysis,
  createGameAnalysis,
  inBook,
  type PositionEvaluation,
} from '../lib/game-analysis';
import { CLASSICS } from '../lib/classics';
import { gamePhases, reviewReport } from '../lib/review';
import {
  loadEndgames,
  readStars,
  saveLast,
  readLast,
  readCooling,
  saveHelp,
  currentLevel,
} from '../lib/endgames';
import { REASON } from '../lib/tokens';
import {
  dayNumber,
  dailyPuzzle,
  dailyCap,
  saveDailyHelp,
  saveDaily,
  trainingDays,
  streak,
  readDrills,
  rememberDrill,
  trainingSession,
  clearTraining,
} from '../lib/training';
import {
  openings,
  matingPatterns,
  performanceFor,
  priorities,
  recentPerformance,
  playedGames,
  drillKey,
  nextDrill,
} from '../lib/growth';
import { drawCard } from '../lib/game-card';
import type { useGameAnalysis } from '../lib/use-game-analysis';
import ReviewScreen, { type ReviewResume } from '../components/review-screen';
import GrowthPanel, { Trend } from '../components/growth-panel';
import MistakeBook from '../components/mistake-book';
import { EvalChart } from '../components/eval-chart';
import GameLobby, { Challenge } from '../components/game-lobby';
import LeisureOptions from '../components/leisure-options';
import {
  MATE_FIGURES,
  inBand,
  mateGroups,
  mateQuery,
  mateReply,
  mateSeries,
  levelAccess,
  nextUnlit,
  parseBand,
  solvedPosition,
  targetMate,
} from '../lib/mate-drills';
import { parseFen } from '../lib/position';
import { hasLegalMove, inCheck, legalMove, moveBoard } from '../lib/xiangqi';
import { MATE_PATTERNS, matePattern } from '../lib/patterns';
// The pages download English and Vietnamese when chosen (lib/locale-loader.ts); here every
// language is loaded up front.
import '../lib/locales/en';
import '../lib/locales/vi';

const memory = new Map<string, string>();
const storage = {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => {
    memory.set(key, value);
  },
  removeItem: (key: string) => {
    memory.delete(key);
  },
};
const day = dayNumber(new Date(2026, 11, 15, 0, 0));
assert.equal(day, dayNumber(new Date(2026, 11, 15, 23, 59, 59)));
assert.equal(
  dayNumber(new Date(2027, 0, 1)) - dayNumber(new Date(2026, 11, 31, 23)),
  1,
);
assert.equal(
  dayNumber(new Date(2026, 2, 9)) - dayNumber(new Date(2026, 2, 8)),
  1,
);
assert.equal(
  dayNumber(new Date(2026, 10, 2)) - dayNumber(new Date(2026, 10, 1)),
  1,
);
const library = await loadEndgames();
const groups = mateGroups(library);
assert.deepEqual(new Set(groups.map((g) => g.pattern)), new Set(MATE_PATTERNS));
assert.deepEqual(mateGroups([]), []);
assert.deepEqual(mateSeries(library, 'other', 0), []);
const tagged = groups.flatMap((g) => g.puzzles);
assert.equal(
  new Set(tagged.map((p) => p.id)).size,
  library.filter((p) => p.pattern).length,
);
const short = mateSeries(library, 'horse-cannon', 1);
assert(short.length && short.every((p) => p.mate <= 3));
assert(mateSeries(library, 'horse-cannon', 3).every((p) => p.mate >= 7));
assert.equal(mateSeries(library, 'smothered', 1).length, 0);
assert.deepEqual(
  [1, 3, 4, 6, 7, 10].map((n) => [1, 2, 3].find((b) => inBand(n, b as 1))),
  [1, 1, 2, 2, 3, 3],
);
assert.equal(parseBand('2'), 2);
assert.equal(parseBand('5'), 0);
assert.equal(parseBand(null), 0);
assert.equal(mateQuery(short[0], 1), `mate=${short[0].id}&band=1`);
assert.equal(mateQuery(short[0], 0), `mate=${short[0].id}`);
// The drill moves to the next puzzle not lit, round the series, then simply on.
{
  const [a, b, c] = short;
  const three = [a, b, c];
  assert.equal(nextUnlit(three, new Set()), a);
  assert.equal(nextUnlit(three, new Set([a.id])), b);
  assert.equal(nextUnlit(three, new Set([b.id]), a), c);
  assert.equal(nextUnlit(three, new Set([a.id, b.id]), c), undefined);
  assert.equal(nextUnlit(three, new Set([b.id, c.id]), c), a);
  assert.equal(nextUnlit(three, new Set([a.id, b.id, c.id]), a), b);
  assert.equal(nextUnlit(three, new Set([a.id, b.id, c.id])), a);
}
// Each figure is its mate, with the mating pieces in black's half (the part drawn).
for (const pattern of MATE_PATTERNS) {
  const puzzle = library.find((p) => p.id === MATE_FIGURES[pattern])!;
  assert.equal(puzzle.pattern, pattern);
  const { board, last } = solvedPosition(puzzle);
  assert(last && inCheck(board, 'black') && !hasLegalMove(board, 'black'));
  assert.equal(matePattern(board, 'black')?.id, pattern);
  board.forEach((piece, n) => {
    if (piece?.side === 'red' && piece.kind !== 'k') assert(n < 45, pattern);
  });
}
for (const { pattern, puzzles } of groups) {
  assert.deepEqual(mateSeries(library, pattern, 0), puzzles);
  for (const entry of puzzles) {
    let { board, turn } = parseFen(entry.fen);
    const history: { from: number; to: number }[] = [];
    for (const token of entry.solution) {
      const { from, to } = engineMove(token)!;
      assert(legalMove(board, from, to, turn));
      assert.deepEqual(
        mateReply(entry, history),
        turn === 'black' ? [from, to] : null,
      );
      history.push({ from, to });
      board = moveBoard(board, from, to);
      turn = turn === 'red' ? 'black' : 'red';
    }
    assert.equal(history.length, entry.mate * 2 - 1);
    assert(inCheck(board, 'black') && !hasLegalMove(board, 'black'));
    assert.equal(matePattern(board, 'black')?.id, pattern);
    assert(targetMate(entry, board));
    assert(!targetMate({ ...entry, pattern: undefined }, board));
    assert(
      !targetMate(
        {
          ...entry,
          pattern: pattern === 'iron-bolt' ? 'double-cannon' : 'iron-bolt',
        },
        board,
      ),
    );
    assert.equal(mateReply(entry, [{ from: 0, to: 0 }]), null);
  }
}
const isolated = library[6];
const lights = new Set([isolated.id]);
assert.equal(levelAccess(library, isolated, new Map(), lights), 'practice');
for (const neighbour of [library[5], library[7]])
  assert.equal(levelAccess(library, neighbour, new Map(), lights), 'locked');
const cleared = new Map(library.slice(0, 6).map((p) => [p.id, 3 as const]));
assert.equal(levelAccess(library, isolated, cleared, lights), 'level');
assert.equal(levelAccess(library, library[7], cleared, lights), 'locked');
console.log(
  `✓ ${tagged.length} tagged puzzles, ${tagged.filter((p) => p.mate > 1).length} multi-move, ${groups.length} verified patterns. Practice and chapter access stay separate.`,
);
const pool = library.filter((p) => p.mate >= 1 && p.mate <= 3);
const ids = new Set(pool.map((_, i) => dailyPuzzle(library, day + i)?.id));
assert.equal(ids.size, pool.length);
assert.equal(dailyPuzzle([], day), null);
const puzzle = dailyPuzzle(library, day)!;
assert.equal(puzzle, dailyPuzzle(library, day));
assert.equal(puzzle, dailyPuzzle(library, day + pool.length));
assert.notEqual(puzzle, dailyPuzzle(library, day + 1));
saveLast(storage, library[0].id);
saveHelp(storage, library[0].id, 2);
const cooling = readCooling(storage);
assert.equal(dailyCap(storage, day, puzzle.id), 3);
saveDailyHelp(storage, day, puzzle.id, 2);
saveDailyHelp(storage, day, puzzle.id, 1);
saveDailyHelp(storage, day, puzzle.id, 2);
assert.equal(dailyCap(storage, day, puzzle.id), 1);
assert.equal(dailyCap(storage, day + 1, puzzle.id), 3);
saveDaily(storage, day - 2, 'a', 2);
saveDaily(storage, day - 1, 'b', 3);
assert.equal(streak(trainingDays(storage), day), 2);
const challenge = (today: number) =>
  renderToStaticMarkup(<Challenge day={today} days={trainingDays(storage)} />);
assert.doesNotMatch(challenge(day), /data-complete|已完成/);
assert.match(challenge(day), /2 天/);
assert.match(challenge(day), /<b>15<\/b>/);
assert.equal(streak(trainingDays(storage), day + 1), 0);
saveDailyHelp(storage, day + 1, 'next', 2);
saveDaily(storage, day, puzzle.id, 3);
assert.match(challenge(day), /data-complete=""/);
assert.match(challenge(day), /3 天/);
assert.doesNotMatch(challenge(day), /已完成/);
assert.doesNotMatch(challenge(day + 1), /data-complete|已完成/);
assert.match(challenge(day + 1), /3 天/);
assert.match(challenge(day + 1), /<b>16<\/b>/);
assert.equal(trainingDays(storage).get(day)?.stars, 1);
assert.equal(dailyCap(storage, day + 1, 'next'), 2);
saveDaily(storage, day - 1, 'b', 1);
assert.equal(trainingDays(storage).get(day - 1)?.stars, 3);
saveDaily(storage, day - 1, 'other-release', 1);
assert.deepEqual(trainingDays(storage).get(day - 1), { id: 'b', stars: 3 });
saveDailyHelp(storage, day, 'other-release', 2);
assert.equal(dailyCap(storage, day, puzzle.id), 1);
assert.equal(dailyCap(storage, day, 'other-release'), 2);
assert.equal(streak(trainingDays(storage), day), 3);
assert.equal(readStars(storage).size, 0);
assert.equal(currentLevel(library, readStars(storage))?.id, library[0].id);
assert.equal(readLast(storage), library[0].id);
assert.deepEqual(readCooling(storage), cooling);
console.log(
  '✓ Calendar days, ' +
    pool.length +
    ' distinct daily puzzles, streaks, assistance and isolated chapter progress',
);

const opening = CLASSICS.find((c) => c.id === 'screen-horses')!;
const moves = opening.moves.map(
  ([a, b]) => squareToEngine(a) + squareToEngine(b),
);
let match = createAiMatch('black', 'medium');
for (const [a, b] of opening.moves) match = playAiMove(match, a, b);
const room = match.room;
const game: ArchivedGame = {
  id: 'ai:test:1',
  version: 1,
  date: '2026-12-10T08:00:00.000Z',
  round: 1,
  mode: { kind: 'ai', level: 'medium' },
  viewerSide: 'black',
  players: { red: 'Opponent-Private', black: 'Name-Private' },
  moves,
  result: { winner: 'red', reason: REASON.resigned.black },
  finalFen: boardFen(room.board, room.turn),
};
const red = { ...game, viewerSide: 'red' as const };
const spectator = { ...game, viewerSide: null };
const setup = { ...game, startFen: 'custom' };
const practised = { ...game, preset: 2 };
assert.deepEqual(
  playedGames([
    spectator,
    game,
    setup,
    practised,
    { ...red, moves: [] },
    { ...game, moves: moves.slice(0, 1) },
  ]),
  [game],
);
assert.deepEqual(openings([spectator, red, game, setup, practised]), [
  ['central-cannon', 1],
  ['screen-horses', 1],
]);
assert.deepEqual(matingPatterns([spectator, game, setup, red]), []);
// A full game, not a composed position: the second cannon mates down the centre.
const tokens = ['h3e3', 'a7a6', 'e3e7', 'i7i6', 'b3b5', 'a6a5', 'b5e5'];
let finish = createAiMatch('red', 'medium');
for (const token of tokens) {
  const { from, to } = engineMove(token)!;
  finish = playAiMove(finish, from, to);
}
assert.equal(finish.room.result?.reason, REASON.mate);
const win = {
  ...red,
  moves: tokens,
  result: finish.room.result!,
  finalFen: boardFen(finish.room.board, finish.room.turn),
};
assert.deepEqual(
  matingPatterns([
    win,
    { ...win, viewerSide: 'black' },
    { ...win, viewerSide: null },
  ]),
  [['double-cannon', 1]],
);
const score = (value: number, token: string): PositionEvaluation => ({
  score: { kind: 'cp', value },
  depth: 12,
  pv: [token],
});
const first = createGameAnalysis(game.id, moves);
const best = 'h8e8';
let quick = first;
for (const [index, token] of moves.entries()) {
  const mistake = index === 1;
  quick = completeMoveAnalysis(
    quick,
    index + 1,
    score(mistake ? -450 : 0, mistake ? best : token),
    score(mistake ? 450 : 0, moves[index + 1] ?? 'a4a5'),
    score(mistake ? 450 : 0, token),
  );
}
assert.equal(performanceFor(game, first, null), null);
assert.equal(performanceFor(setup, quick, null), null);
assert.equal(performanceFor(spectator, quick, null), null);
assert.equal(performanceFor(red, quick, null)?.score, 100);
const reviewed = performanceFor(game, quick, null)!;
assert.equal(
  reviewed.score,
  reviewReport(room.history, quick, gamePhases(room.history, room.board)).black
    .overall,
);
assert.equal(reviewed.drills.length, 1);
const [drill] = reviewed.drills;
assert.equal(drill.ply, 2);
assert.equal(drill.rating, 'blunder');
assert.equal(drill.key, drillKey(game, 2, best));
assert.notEqual(drill.key, drillKey(game, 2, 'b8e8'));
assert.notEqual(
  drill.key,
  drillKey({ ...game, moves: moves.slice().reverse() }, 2, best),
);
const deep = completeMoveAnalysis(
  first,
  2,
  score(0, moves[1]),
  score(0, moves[2]),
  score(0, moves[1]),
);
assert.equal(performanceFor(game, quick, deep)?.score, 100);
assert.equal(performanceFor(game, quick, deep)?.drills.length, 0);
const illegal = completeMoveAnalysis(
  first,
  2,
  score(-500, 'a1a2'),
  score(500, moves[2]),
  score(500, moves[1]),
);
assert.equal(performanceFor(game, quick, illegal)?.drills.length, 0);
// Black's only slip by its size: a 中 stays in the review, from 差 up it goes in the book.
for (const [red, rating, drills] of [
  [60, 'inaccuracy', 0],
  [120, 'mistake', 1],
  [450, 'blunder', 1],
] as const) {
  const slip = completeMoveAnalysis(
    first,
    2,
    score(0, best),
    score(red, moves[2]),
    score(red, moves[1]),
  );
  const performance = performanceFor(game, quick, slip);
  assert.equal(performance?.drills.length, drills, rating);
  const entry = slip.moves[1];
  assert.equal(entry.status === 'complete' && entry.analysis.rating, rating);
  // One a deeper search never confirmed (lib/analysis-cache.ts) keeps its rating and its score.
  if (entry.status === 'complete') entry.analysis.unchecked = true;
  const unchecked = performanceFor(game, quick, slip);
  assert.equal(unchecked?.drills.length, 0);
  assert.equal(unchecked?.score, performance?.score);
}
assert(inBook('missed-mate') && inBook('allowed-mate') && !inBook(null));
assert.deepEqual(
  priorities([
    { rating: 'mistake' },
    { rating: 'inaccuracy' },
    { rating: 'missed-mate' },
    { rating: 'blunder' },
  ]).map((x) => x.rating),
  ['missed-mate', 'blunder', 'mistake', 'inaccuracy'],
);
rememberDrill(storage, drill.key);
rememberDrill(storage, drill.key);
assert.deepEqual([...readDrills(storage)], [drill.key]);
assert(![...memory.values()].join('').includes('Private'));
const beforeSignOut = trainingSession(storage);
clearTraining(storage);
assert.notEqual(trainingSession(storage), beforeSignOut);
assert(!rememberDrill(storage, drill.key, beforeSignOut));
assert(!rememberDrill({ ...storage, setItem() {} }, drill.key));
assert.equal(trainingDays(storage).size, 0);
assert.equal(readDrills(storage).size, 0);
assert.equal(dailyCap(storage, day, puzzle.id), 3);
assert.deepEqual(readCooling(storage), cooling);
for (const invalid of [
  'null',
  'broken',
  JSON.stringify([null, [day, [], 4], [day, 'invalid', 42]]),
]) {
  const bad = { ...storage, getItem: () => invalid };
  assert.equal(trainingDays(bad).size, 0);
  assert.equal(readDrills(bad).size, 0);
}
const denied = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('quota');
  },
  removeItem: () => {
    throw new Error('denied');
  },
};
assert.equal(saveDaily(denied, day, puzzle.id, 3), false);
assert.equal(rememberDrill(denied, drill.key), false);
assert.equal(trainingSession(denied), null);
assert.equal(trainingSession(null), null);
assert.equal(saveDaily(null, day, 'id', 3), false);
clearTraining(denied);
console.log(
  '✓ Black-only mistakes, review score parity, deep search, legal moves and local cleanup',
);

let cached: unknown;
const cache = createAnalysisCache({
  read: async () => cached,
  write: async (entry) => {
    cached = entry;
  },
});
await cache.save(game, {
  ...quick,
  profile: GAME_ANALYSIS_PROFILES.quickClassical,
});
const recent = await recentPerformance(
  [game, setup, spectator],
  (g, mode) => cache.load(g, mode),
  () => false,
);
assert.equal(recent[0]?.drills[0]?.key, drill.key);
assert.equal(
  (
    await recentPerformance(
      [{ ...game, finalFen: 'changed' }],
      (g, mode) => cache.load(g, mode),
      () => false,
    )
  ).length,
  0,
);
let reads = 0;
const batch = Array.from({ length: 52 }, (_, i) => ({
  ...game,
  id: String(i),
}));
await recentPerformance(
  batch,
  async () => {
    reads++;
    return null;
  },
  () => false,
);
assert.equal(reads, 40);
await recentPerformance(
  batch,
  async () => {
    reads++;
    return null;
  },
  () => true,
);
assert.equal(reads, 40);
let cancelled = false;
const late = await recentPerformance(
  [game],
  async () => {
    cancelled = true;
    return quick;
  },
  () => cancelled,
);
assert.equal(
  late.length,
  0,
  'A cancelled archive read cannot populate a new book',
);
console.log(
  '✓ Validated cache, stale game rejection, cancellation and bounded reads',
);

const screen = (
  initialDrill: number,
  archive: ArchivedGame = game,
  data = quick,
  ply = 1,
  resume?: ReviewResume,
  book = false,
) =>
  renderToStaticMarkup(
    <ReviewScreen
      game={archive}
      history={room.history}
      finalBoard={room.board}
      ply={ply}
      initialDrill={initialDrill}
      resume={resume}
      onPly={() => {}}
      onExplore={() => {}}
      onExit={() => {}}
      exitTo={book ? 'book' : 'profile'}
      flipped
      analysis={
        {
          analysis: data,
          status: 'complete',
          enabled: true,
          busy: false,
          mode: 'quick',
          deepDone: 0,
          deepComplete: false,
        } as ReturnType<typeof useGameAnalysis>
      }
    />,
  );
const practice = screen(2);
assert.match(practice, /class="review-practice"/);
assert.match(
  practice,
  /aria-pressed="true"><span aria-hidden="true" class="side-stone black"/,
);
assert(!practice.includes('class="eval-bar"'));
assert.match(practice, /role="tablist"/);
assert.match(practice, /class="review-players">红方胜/);
assert.match(practice, /value="2" selected/);
const twoDrills = completeMoveAnalysis(
  quick,
  4,
  score(-400, 'b8e8'),
  score(400, 'a4a5'),
  score(400, moves[3]),
);
assert.equal(performanceFor(game, twoDrills, null)?.drills.length, 2);
const questions = performanceFor(game, twoDrills, null)!.drills;
const second = questions[1];
assert.equal(second.ply, 4);
assert.deepEqual(second.before, room.history[3].before);
assert.equal(nextDrill(questions, drill.key, new Set()), second);
assert.equal(nextDrill(questions, second.key, new Set()), questions[0]);
assert.equal(nextDrill(questions, second.key, new Set([drill.key])), null);
assert.equal(nextDrill(questions, 'stale', new Set()), null);
const updatedDrill = completeMoveAnalysis(
  first,
  2,
  score(-450, 'b8e8'),
  score(450, moves[2]),
  score(450, moves[1]),
);
assert.notEqual(
  performanceFor(game, quick, updatedDrill)?.drills[0]?.key,
  drill.key,
);
const bookScreen = screen(4, game, twoDrills, 3, undefined, true);
assert.match(bookScreen, /data-book="true"/);
assert.match(bookScreen, /第 4 步/);
assert.match(bookScreen, /轮到黑方走/);
assert(!bookScreen.includes('practice-picker'));
assert(!bookScreen.includes('board-arrow best'));
assert(!bookScreen.includes('commentary-card'));
assert(!screen(4, setup, twoDrills, 3, undefined, true).includes('data-book'));
const book = (
  pending: typeof questions,
  done: typeof questions,
  reviewed = 1,
  unreviewed?: ArchivedGame,
) =>
  renderToStaticMarkup(
    <MistakeBook
      pending={pending}
      done={done}
      reviewed={reviewed}
      unreviewed={unreviewed}
      syncError={false}
      onOpenings={() => {}}
    />,
  );
const list = book(questions, []);
assert.match(list, /第 4 步/);
assert.match(list, /黑方/);
assert.match(list, /Opponent-Private/);
assert.match(list, /back=book&amp;drill=4/);
assert.match(list, /开局专练/);
assert(!list.includes('b8e8'));
assert(!list.includes('h8e8'));
assert.match(book([], [], 0), /先下完一盘标准对局/);
assert.match(book([], [], 0, game), /复盘最近一局未分析的棋/);
assert.match(book([], []), /已复盘的对局中没有待练错着/);
assert.match(book([], questions), /错题已全部纠正/);
console.log(
  '✓ Book source positions, next pending move, fresh analysis, assisted feedback and session isolation',
);
assert.match(
  screen(4, game, twoDrills, 3),
  /value="4" selected/,
  'Opening the second drill selects the move on the board',
);
const resumed = screen(4, game, twoDrills, 3, {
  gameId: game.id,
  tab: 'analysis',
});
assert.match(resumed, /class="review-compare"/);
assert(!resumed.includes('class="review-practice"'));
assert(!practice.includes('board-arrow best'));
assert(!screen(2, red).includes('class="review-practice"'));
assert(!screen(20).includes('class="review-practice"'));
const chart = renderToStaticMarkup(
  <EvalChart
    series={[{ ply: 0, rating: null, value: 0 }]}
    phases={{ middle: 0, end: 0 }}
    ply={0}
    onPly={() => {}}
  />,
);
assert.equal((chart.match(/class="chart-phase"/g) ?? []).length, 1);
assert(!chart.includes('chart-phase-tag'));
for (const locale of LOCALES) {
  const markup = renderToStaticMarkup(
    <LocaleProvider initialLocale={locale} page="home">
      <GameLobby
        signedIn={false}
        friendDisabled={false}
        openCard={null}
        onOpen={() => {}}
        onMap={() => {}}
      />
      <LeisureOptions onPlay={() => {}} />
      <GrowthPanel games={[game]} practice detail={null} onDetail={() => {}} />
      <GrowthPanel
        games={[game]}
        practice
        detail="gallery"
        onDetail={() => {}}
      />
      <Trend results={recent} />
    </LocaleProvider>,
  );
  assert(markup.includes('class="lobby-choices"'));
  assert.equal(markup.match(/aria-haspopup="dialog"/g)?.length, 4);
  assert(markup.includes(t(locale, 'practice.start')));
  assert(!markup.includes('class="ai-level"'));
  assert(markup.includes('href="./ai/"'));
  assert(markup.includes('class="lobby-endgames-map"'));
  assert(markup.includes('href="./ai/?endgames"'));
  assert(markup.includes('class="lobby-daily"'));
  assert(markup.includes('class="club-fire"'));
  assert(!markup.includes(t(locale, 'lobby.explore')));
  assert(markup.includes('data-detail="workshop"'));
  assert(markup.includes(t(locale, 'workshop.title')));
  assert(
    markup.includes(t(locale, 'lobby.flip')) &&
      markup.includes(t(locale, 'lobby.hidden')),
  );
  assert(!markup.includes(t(locale, 'lobby.soon')));
  assert(
    markup.includes(t(locale, 'leisure.firstFlip')) &&
      markup.includes(t(locale, 'leisure.firstMove')),
  );
  assert(markup.includes(t(locale, 'practice.mates')));
  assert(markup.includes(t(locale, 'growth.title')));
  assert(markup.includes(t(locale, 'growth.daily')));
  assert(markup.includes(t(locale, 'pattern.iron-bolt')));
  assert(markup.includes(t(locale, 'pattern.screen-horses')));
  assert(markup.includes('href="./ai/?daily"'));
  assert(markup.includes('game=ai%3Atest%3A1&amp;back=me'));
  assert(!markup.includes('NaN'));
}
console.log(
  '✓ Direct drill on the correct side, no leaked answer, chart phases and three-language rendering',
);

const drawn: string[] = [];
const pictures: unknown[] = [];
const ctx = new Proxy(
  {},
  {
    get: (_, prop) => {
      if (prop === 'fillText')
        return (text: string) => {
          drawn.push(text);
        };
      if (prop === 'drawImage')
        return (picture: unknown) => {
          pictures.push(picture);
        };
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient')
        return () => ({ addColorStop() {} });
      return () => {};
    },
  },
) as CanvasRenderingContext2D;
// The board comes drawn from the result screen (`boardPicture`), theme and all.
const picture = { width: 480, height: 530 } as unknown as HTMLCanvasElement;
drawCard(ctx, { board: picture, brand: 'brand', result: 'how', seal: 'seal' });
assert.deepEqual(drawn, ['brand', 'seal', 'how']);
assert.deepEqual(pictures, [picture]);
console.log(
  "✓ Anonymous game card shows the screen's own board and no player data",
);
