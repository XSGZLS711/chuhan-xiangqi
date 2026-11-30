import assert from 'node:assert/strict';
import { createAiMatch, engineMove, historyPosition } from '../lib/ai-game';
import { parseFen } from '../lib/position';
import { legalMove } from '../lib/xiangqi';
import { startEngine } from './engine-harness';

// The engine starts from a set-up position as it is sent (`position fen …`), plays a
// legal move there, and sees what is there to see.
const engine = await startEngine();
const cases = [
  // Red mates in two: the chariot drives the lone general off the back rank and follows.
  { fen: '4k4/9/9/9/9/9/9/9/4A4/3AK1R2 w', mate: 2 },
  // Black to move in a set-up position, red a chariot up.
  { fen: '3k5/9/9/9/9/9/9/9/9/R3K4 b', mate: null },
];
let checked = 0;
for (const { fen, mate } of cases) {
  const start = parseFen(fen);
  const match = createAiMatch('red', 'easy', 1, start);
  const position = historyPosition(match.room);
  assert.match(position, /^position fen /);
  const { best, info } = await engine.search(
    position,
    'go depth 8',
    start.turn,
  );
  const move = engineMove(best);
  assert(move, `${fen}: ${best}`);
  assert(legalMove(start.board, move.from, move.to, start.turn), fen);
  if (mate !== null) assert.equal(info?.mate, mate, fen);
  checked++;
}
engine.quit();
console.log(`Real WASM from set-up positions: ${checked} positions searched`);
process.exit(0);
