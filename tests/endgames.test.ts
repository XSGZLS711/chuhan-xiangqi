import assert from 'node:assert/strict';
import { engineMove } from '../lib/ai-game';
import {
  ENDGAME_SETS,
  chapterOf,
  currentLevel,
  endgameChapters,
  endgameState,
  findEndgame,
  isOpen,
  levelId,
  loadEndgames,
  nextLevel,
  readSolved,
  readLast,
  readStars,
  readCooling,
  readLiked,
  readRecords,
  saveSolved,
  saveHelp,
  saveLast,
  savePass,
  saveStars,
  starCap,
  starsFor,
  toggleLiked,
  COOL_LEVELS,
  starTotals,
  type Endgame,
  type Stars,
} from '../lib/endgames';
import { matePattern } from '../lib/patterns';
import { boardFen, parseFen } from '../lib/position';
import { REASON } from '../lib/tokens';
import { RETIRED } from '../lib/endgames-retired';
import {
  inCheck,
  legalMove,
  moveBoard,
  opposite,
  outcome,
  type Side,
} from '../lib/xiangqi';
import { startEngine } from './engine-harness';

// Every puzzle is checked by our own rules: the solution is legal, red wins at its end (mate,
// or 困毙 in a few classic compositions) after exactly the stated number of red moves, and
// the named pattern is the one the board recognises. The engine then confirms the forced
// mate in that many moves, for a spread of puzzles or, with `--all`, for every one.
const ENDGAMES = await loadEndgames();
assert(ENDGAMES.length >= 500, `${ENDGAMES.length} puzzles`);
assert.equal(new Set(ENDGAMES.map((p) => p.id)).size, ENDGAMES.length);
assert.equal(new Set(ENDGAMES.map((p) => p.fen)).size, ENDGAMES.length);
for (let i = 1; i < ENDGAMES.length; i++) {
  const [before, puzzle] = [ENDGAMES[i - 1], ENDGAMES[i]];
  const sets =
    ENDGAME_SETS.indexOf(before.set) - ENDGAME_SETS.indexOf(puzzle.set);
  assert(
    sets < 0 || (sets === 0 && before.mate <= puzzle.mate),
    'easiest first',
  );
  assert.equal(puzzle.number, i + 1);
}
for (const set of ENDGAME_SETS)
  assert(
    ENDGAMES.some((puzzle) => puzzle.set === set),
    set,
  );

for (const puzzle of ENDGAMES) {
  const start = parseFen(puzzle.fen);
  assert.equal(start.turn, 'red', puzzle.id);
  assert.equal(boardFen(start.board, start.turn).split(' - ')[0], puzzle.fen);
  assert(puzzle.name, puzzle.id);
  assert.equal(puzzle.book === undefined || puzzle.set === 'classic', true);
  assert.equal(puzzle.solution.length, 2 * puzzle.mate - 1, puzzle.id);
  let { board } = start,
    turn: Side = start.turn;
  for (const token of puzzle.solution) {
    const move = engineMove(token);
    assert(
      move && legalMove(board, move.from, move.to, turn),
      `${puzzle.id} ${token}`,
    );
    board = moveBoard(board, move.from, move.to);
    turn = opposite(turn);
  }
  const result = outcome(board, turn, [], 0);
  assert.equal(result?.winner, 'red', puzzle.id);
  assert(
    result.reason === REASON.mate || result.reason === REASON.stalemate,
    puzzle.id,
  );
  assert.equal(matePattern(board, 'black')?.id, puzzle.pattern, puzzle.id);
}
assert.equal(findEndgame(ENDGAMES, ENDGAMES[3].id), ENDGAMES[3]);
assert.equal(findEndgame(ENDGAMES, 'm2-gone'), null);

// Solved within the moves allowed, failed past them or by any other result.
const two = { mate: 2 };
assert.equal(endgameState(two, 1, null), 'playing');
assert.equal(endgameState(two, 2, { winner: 'red' }), 'solved');
// Out of moves: the defence answers first, then the level is failed.
assert.equal(endgameState(two, 2, null, 'black'), 'reply');
assert.equal(endgameState(two, 2, null, 'red'), 'failed');
assert.equal(endgameState(two, 2, null), 'failed');
assert.equal(endgameState(two, 2, { winner: 'black' }, 'red'), 'failed');
assert.equal(endgameState(two, 1, null, 'black'), 'playing');
assert.equal(endgameState(two, 3, { winner: 'red' }), 'failed');
assert.equal(endgameState(two, 1, { winner: 'draw' }), 'failed');
const store = new Map<string, string>();
const storage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
};
saveSolved(storage, 'a');
saveSolved(storage, 'a');
saveSolved(storage, 'b');
assert.deepEqual([...readSolved(storage)], ['a', 'b']);
store.set('chuhan-endgames-solved', 'not json');
assert.equal(readSolved(storage).size, 0);
assert.equal(readSolved(null).size, 0);

// 残局闯关: every puzzle in exactly one chapter, in library order, each chapter one length of
// mate (the classic set's short ones together), the basic set's chapters first.
const chapters = endgameChapters(ENDGAMES);
assert.deepEqual(
  chapters.flatMap((c) => c.puzzles),
  [...ENDGAMES],
);
for (const c of chapters)
  for (const p of c.puzzles) {
    assert.equal(p.set, c.set);
    assert(c.upTo ? p.mate <= c.mate : p.mate === c.mate, p.id);
  }
assert.deepEqual(
  chapters.map((c) => c.id),
  [
    'basic-1',
    'basic-2',
    'basic-3',
    'basic-4',
    'classic-3',
    'classic-4',
    'classic-5',
    'classic-6',
    'classic-7',
    'classic-8',
    'classic-9',
    'classic-10',
  ],
);
assert.equal(chapterOf(chapters, ENDGAMES[0].id)?.id, 'basic-1');

// The mates in 2 keep one level for each way of winning: red's moves as piece, direction,
// capture and check, either way round, and the classic mate they end in.
const way = (puzzle: Endgame, mirror: boolean) => {
  let { board } = parseFen(puzzle.fen);
  const moves: string[] = [];
  for (const token of puzzle.solution) {
    const { from, to } = engineMove(token)!;
    const piece = board[from]!;
    const dx = Math.sign((to % 9) - (from % 9)) * (mirror ? -1 : 1);
    const dy = Math.sign(Math.floor(to / 9) - Math.floor(from / 9));
    const taken = board[to]?.kind ?? '-';
    board = moveBoard(board, from, to);
    if (piece.side === 'red')
      moves.push(
        `${piece.kind}${dx},${dy}${taken}${inCheck(board, 'black') ? '+' : ''}`,
      );
  }
  return `${moves.join(' ')}#${puzzle.pattern ?? ''}`;
};
const ways = new Map<string, string>();
for (const puzzle of chapters.find((c) => c.id === 'basic-2')!.puzzles) {
  const [a, b] = [way(puzzle, false), way(puzzle, true)];
  const key = a < b ? a : b;
  assert(!ways.has(key), `${puzzle.id} plays as ${ways.get(key)}`);
  ways.set(key, puzzle.id);
}
// A retired level is gone from the library, and the level in its place is in its chapter.
for (const [id, instead] of Object.entries(RETIRED)) {
  assert.equal(findEndgame(ENDGAMES, id)?.id, instead, id);
  assert.equal(levelId(id), instead);
  assert(!ENDGAMES.some((p) => p.id === id), id);
  assert.equal(chapterOf(chapters, instead)?.id, 'basic-2', id);
}
assert.equal(chapterOf(chapters, 'gone'), null);
assert.equal(starsFor({ hint: false, answer: false }), 3);
assert.equal(starsFor({ hint: true, answer: false }), 2);
assert.equal(starsFor({ hint: true, answer: true }), 1);
// Each track opens one level at a time from its first; a passed level never closes.
const firstClassic = ENDGAMES.find((p) => p.set === 'classic')!;
const none = new Map<string, Stars>();
assert(isOpen(ENDGAMES, none, ENDGAMES[0].id));
assert(!isOpen(ENDGAMES, none, ENDGAMES[1].id));
assert(isOpen(ENDGAMES, none, firstClassic.id));
assert(!isOpen(ENDGAMES, none, 'gone'));
assert.equal(currentLevel(ENDGAMES, none), ENDGAMES[0]);
assert.equal(currentLevel(ENDGAMES, none, 'classic'), firstClassic);
const some = new Map<string, Stars>([
  [ENDGAMES[0].id, 2],
  [ENDGAMES[5].id, 3],
]);
assert(isOpen(ENDGAMES, some, ENDGAMES[1].id));
assert(!isOpen(ENDGAMES, some, ENDGAMES[2].id));
assert(isOpen(ENDGAMES, some, ENDGAMES[5].id));
assert(isOpen(ENDGAMES, some, ENDGAMES[6].id));
assert.equal(currentLevel(ENDGAMES, some), ENDGAMES[1]);
assert.equal(nextLevel(ENDGAMES, ENDGAMES[0].id), ENDGAMES[1]);
assert.equal(
  nextLevel(ENDGAMES, ENDGAMES[ENDGAMES.indexOf(firstClassic) - 1].id),
  null,
);
assert.equal(nextLevel(ENDGAMES, ENDGAMES.at(-1)!.id), null);
// Stars keep the best try; a puzzle solved before stars counts as three.
store.clear();
saveSolved(storage, 'old');
saveStars(storage, 'x', 2);
saveStars(storage, 'x', 1);
saveStars(storage, 'y', 1);
saveStars(storage, 'y', 3);
assert.deepEqual(
  [...readStars(storage)],
  [
    ['old', 3],
    ['x', 2],
    ['y', 3],
  ],
);
assert(readSolved(storage).has('x'));
assert.deepEqual(starTotals(readStars(storage)), { passed: 3, stars: 8 });
store.set('chuhan-endgames-stars', '[1]');
assert.deepEqual([...readStars(storage).keys()], ['old', 'x', 'y']);
assert.equal(readStars(null).size, 0);
// A retired level's stars no longer count.
const retiredId = Object.keys(RETIRED)[0];
saveStars(storage, retiredId, 3);
assert(!readStars(storage).has(retiredId));
// A level's record: the first pass's stars and the passes since; a level passed before
// records were kept counts its best stars as its first and that pass as one.
store.clear();
assert.deepEqual(savePass(storage, 'a', 1), {
  best: null,
  record: { first: 1, passes: 1 },
});
assert.deepEqual(savePass(storage, 'a', 3), {
  best: 1,
  record: { first: 1, passes: 2 },
});
assert.equal(readStars(storage).get('a'), 3);
saveStars(storage, 'early', 2);
assert.deepEqual(savePass(storage, 'early', 3).record, {
  first: 2,
  passes: 2,
});
store.set('chuhan-endgames-record', '{"a":{"first":4,"passes":1},"b":7}');
assert.equal(readRecords(storage).size, 0);
// Help seen caps a level at that help's stars until COOL_LEVELS other levels are passed;
// passing the level itself does not count, and the answer holds it lower than a hint.
store.clear();
saveHelp(storage, 'h', 2);
assert.equal(starCap(readCooling(storage), 'h'), 2);
saveHelp(storage, 'h', 1);
saveHelp(storage, 'h', 2);
assert.equal(starCap(readCooling(storage), 'h'), 1);
savePass(storage, 'h', 1);
assert.equal(readCooling(storage).get('h')?.left, COOL_LEVELS);
for (let i = 1; i < COOL_LEVELS; i++) savePass(storage, `o${i}`, 3);
assert.deepEqual(readCooling(storage).get('h'), { stars: 1, left: 1 });
savePass(storage, 'o0', 3);
assert.equal(starCap(readCooling(storage), 'h'), 3);
assert.equal(readCooling(storage).size, 0);
// Hearts: given, taken back, oldest first.
assert.deepEqual(readLiked(storage), []);
toggleLiked(storage, 'p');
assert.deepEqual(toggleLiked(storage, 'q'), ['p', 'q']);
assert.deepEqual(toggleLiked(storage, 'p'), ['q']);
store.set('chuhan-endgames-liked', '{"p":1}');
assert.deepEqual(readLiked(storage), []);
assert.deepEqual(readLiked(null), []);
// The level to go on with, for the lobby.
store.clear();
assert.equal(readLast(storage), null);
saveLast(storage, 'b-1');
assert.equal(readLast(storage), 'b-1');
assert.equal(readLast(null), null);

// `go mate N` stops at the first forced mate it proves within N moves; a shorter one would
// mean the puzzle allows more moves than it needs.
const all = process.argv.includes('--all');
const sample = ENDGAMES.filter((_, i) => all || i % 20 === 0);
const engine = await startEngine();
const wrong: string[] = [];
for (const puzzle of sample) {
  const { info } = await engine.search(
    `position fen ${puzzle.fen} - - 0 1`,
    `go mate ${puzzle.mate}`,
    'red',
  );
  if (info?.mate !== puzzle.mate)
    wrong.push(`${puzzle.id} mate ${puzzle.mate}: engine says ${info?.mate}`);
}
engine.quit();
assert.deepEqual(wrong, []);
console.log(
  `endgames: ${ENDGAMES.length} puzzles by our rules, ${sample.length} confirmed by the engine`,
);
process.exit(0);
