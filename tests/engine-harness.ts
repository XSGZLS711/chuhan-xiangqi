import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEngineInfo, type EngineInfo } from '../lib/ai-game';
import type { Side } from '../lib/xiangqi';

/** The vendored Fairy-Stockfish WASM, driven over UCI the way the browser drives it: one
 * search at a time, each answered with the last full score and the best move. */
export async function startEngine() {
  const factory = createRequire(import.meta.url)(
    resolve('public/ai/engine/stockfish.js'),
  );
  const engine = await factory({
    wasmBinary: readFileSync('public/ai/engine/stockfish.wasm'),
  });
  let waiting: ((line: string) => void) | null = null;
  engine.addMessageListener((line: string) => waiting?.(line));
  const until = (done: (line: string) => boolean) =>
    new Promise<void>((settle) => {
      waiting = (line) => {
        if (done(line)) {
          waiting = null;
          settle();
        }
      };
    });
  const ready = until((line) => line === 'uciok');
  engine.postMessage('uci');
  await ready;
  for (const command of [
    'setoption name UCI_Variant value xiangqi',
    'setoption name Use NNUE value false',
    'setoption name Threads value 1',
  ])
    engine.postMessage(command);
  const ok = until((line) => line === 'readyok');
  engine.postMessage('isready');
  await ok;
  return {
    /** Search `position` (a UCI `position …` line) with `go`, e.g. `go depth 12`. */
    async search(position: string, go: string, turn: Side) {
      let info: EngineInfo | null = null;
      let best = '';
      const done = until((line) => {
        const next = parseEngineInfo(line, turn);
        if (next) info = next;
        if (!line.startsWith('bestmove ')) return false;
        best = line.split(' ')[1];
        return true;
      });
      engine.postMessage(position);
      engine.postMessage(go);
      await done;
      return { best, info: info as EngineInfo | null };
    },
    quit() {
      engine.postMessage('quit');
    },
  };
}
