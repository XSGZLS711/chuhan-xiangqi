import assert from 'node:assert/strict';
import { engineMove } from '../lib/ai-game';
import {
  ENDGAMES,
  endgameState,
  readSolved,
  saveSolved,
} from '../lib/endgames';
import { matePattern } from '../lib/patterns';
import { boardFen, parseFen } from '../lib/position';
import { REASON } from '../lib/tokens';
import {
  legalMove,
  moveBoard,
  opposite,
  outcome,
  type Side,
} from '../lib/xiangqi';
import { startEngine } from './engine-harness';

// Every puzzle is checked twice: by our own rules (the solution is legal and ends in mate,
// the named pattern is the one the board recognises) and by the engine (from the start it
// finds a mate in exactly the stated number of moves, and the solution's first move).
assert(ENDGAMES.length >= 50, `${ENDGAMES.length} puzzles`);
assert.equal(new Set(ENDGAMES.map((p) => p.id)).size, ENDGAMES.length);
assert.equal(new Set(ENDGAMES.map((p) => p.fen)).size, ENDGAMES.length);
for (let i = 1; i < ENDGAMES.length; i++)
  assert(ENDGAMES[i - 1].mate <= ENDGAMES[i].mate, 'easiest first');

for (const puzzle of ENDGAMES) {
  const start = parseFen(puzzle.fen);
  assert.equal(start.turn, 'red', puzzle.id);
  assert.equal(boardFen(start.board, start.turn).split(' - ')[0], puzzle.fen);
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
  assert.deepEqual(
    outcome(board, turn, [], 0),
    { winner: 'red', reason: REASON.mate },
    puzzle.id,
  );
  assert.equal(matePattern(board, 'black')?.id, puzzle.pattern, puzzle.id);
}

// Solved within the moves allowed, failed past them or by any other result.
const two = { mate: 2 };
assert.equal(endgameState(two, 1, null), 'playing');
assert.equal(endgameState(two, 2, { winner: 'red' }), 'solved');
assert.equal(endgameState(two, 2, null), 'failed');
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

const engine = await startEngine();
let checked = 0;
for (const puzzle of ENDGAMES) {
  const { best, info } = await engine.search(
    `position fen ${puzzle.fen} - - 0 1`,
    `go depth ${2 * puzzle.mate + 8}`,
    'red',
  );
  assert.equal(
    info?.mate,
    puzzle.mate,
    `${puzzle.id}: engine says ${JSON.stringify(info)}`,
  );
  assert.equal(best, puzzle.solution[0], puzzle.id);
  checked++;
}
engine.quit();
console.log(
  `endgames: ${ENDGAMES.length} puzzles, rules and engine agree on all ${checked}`,
);
process.exit(0);
