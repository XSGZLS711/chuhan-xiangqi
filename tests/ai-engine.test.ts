import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createAiMatch,
  playAiMove,
  engineMove,
  historyPosition,
  describeLine,
  parseEngineInfo,
  squareToEngine,
} from '../lib/ai-game';
import { legalMove } from '../lib/xiangqi';
import { gunzipSync } from 'node:zlib';
import { ENGINE_NET } from '../lib/ai-game';

// Exercise the exact vendored WASM, not a mock or a JavaScript substitute.
const factory = createRequire(import.meta.url)(
  resolve('public/ai/engine/stockfish.js'),
);
const engine = await factory({
  wasmBinary: readFileSync('public/ai/engine/stockfish.wasm'),
});
const timeout = setTimeout(() => {
  console.error('Real engine timed out');
  process.exit(1);
}, 15000);
let match = createAiMatch('red', 'medium');
let positions = 0;
let scores = 0;
let restricted: string | null = null;
let restrictedScores = 0;
// The vendored network, unpacked as engine-host.js does, switched on after the classical plies.
const netFile = ENGINE_NET.split('/').pop()!.replace(/\.gz$/, '');
engine.FS.writeFile(
  '/' + netFile,
  gunzipSync(readFileSync(resolve('public', ENGINE_NET.slice(1)))),
);
let nnue: 'off' | 'searching' | 'on' = 'off';
engine.addMessageListener((line: string) => {
  try {
    if (line === `info string NNUE evaluation using ${netFile} enabled`)
      nnue = 'on';
    if (nnue !== 'off') {
      if (line.startsWith('bestmove ')) {
        assert.equal(nnue, 'on', 'the network was not switched on');
        const move = engineMove(line.split(' ')[1]);
        assert(
          move &&
            legalMove(match.room.board, move.from, move.to, match.room.turn),
        );
        console.log(`Real WASM with NNUE (${netFile}): ${line}`);
        clearTimeout(timeout);
        engine.postMessage('quit');
        setTimeout(() => process.exit(0), 50);
      }
      return;
    }
    if (line === 'uciok')
      [
        'setoption name UCI_Variant value xiangqi',
        'setoption name Use NNUE value false',
        'setoption name Threads value 1',
        'isready',
      ].forEach((c) => engine.postMessage(c));
    if (line === 'readyok') {
      engine.postMessage(historyPosition(match.room));
      engine.postMessage('go movetime 100 depth 6');
    }
    const info = parseEngineInfo(line, match.room.turn);
    if (info) {
      assert(
        describeLine(match.room.board, match.room.turn, info.pv).length > 0,
      );
      scores++;
      if (restricted) {
        assert.equal(info.pv[0], restricted);
        restrictedScores++;
      }
    }
    if (line.startsWith('bestmove ')) {
      if (restricted) {
        assert.equal(line.split(' ')[1], restricted);
        assert(restrictedScores > 0);
        console.log(
          `Real WASM: ${positions} legal plies, ${scores} scores, restricted search ${restricted}`,
        );
        nnue = 'searching';
        [
          `setoption name EvalFile value ${netFile}`,
          'setoption name Use NNUE value true',
          'setoption name Threads value 2',
          historyPosition(match.room),
          'go movetime 200 depth 8',
        ].forEach((c) => engine.postMessage(c));
        return;
      }
      const move = engineMove(line.split(' ')[1]);
      assert(move);
      assert(legalMove(match.room.board, move.from, move.to, match.room.turn));
      match = playAiMove(match, move.from, move.to);
      positions++;
      if (positions < 6) {
        engine.postMessage(historyPosition(match.room));
        engine.postMessage('go movetime 100 depth 6');
      } else {
        for (let from = 0; from < 90 && !restricted; from++)
          for (let to = 0; to < 90; to++) {
            if (legalMove(match.room.board, from, to, match.room.turn)) {
              restricted = squareToEngine(from) + squareToEngine(to);
              break;
            }
          }
        assert(restricted);
        engine.postMessage(historyPosition(match.room));
        engine.postMessage(`go movetime 100 depth 6 searchmoves ${restricted}`);
      }
    }
  } catch (e) {
    console.error(e);
    process.exit(1);
  }
});
engine.postMessage('uci');
