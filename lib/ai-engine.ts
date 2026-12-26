import { AppError } from './errors';
import {
  ENGINE_NET,
  engineHash,
  engineMove,
  engineThreads,
  parseEngineLine,
  type EngineInfo,
} from './ai-game';
import type { Side } from './xiangqi';

/** Directory of the AI room, with or without a trailing slash in the address. */
export function aiBase(): URL {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url;
}

/**
 * The engine needs SharedArrayBuffer, which browsers only allow on a
 * cross-origin-isolated page. The Worker sends the required headers for /ai/.
 */
export async function prepareAiPage(): Promise<void> {
  if (!window.crossOriginIsolated) {
    throw new AppError('engine-unsupported');
  }
}

export type SearchOptions = {
  position: string;
  turn: Side;
  /** The search time in ms; with `minDepth`, the least it searches. */
  time: number;
  depth: number;
  skill: number;
  /** Adaptive search: past `time`, go on until an exact score at `minDepth` or deeper, but
   * stop at `cap` ms. A slow device searches longer, a fast one gets deeper in the same time. */
  minDepth?: number;
  cap?: number;
  /** Lines to search (MultiPV, default 1); `onLine` hears each exact score of every rank. */
  multiPv?: number;
  onLine?: (info: EngineInfo & { multipv: number }) => void;
  /** Evaluate with the xiangqi network once it has loaded (the default); false keeps the
   * built-in evaluation, which the easier levels were tuned with. */
  nnue?: boolean;
  /** Search threads; by default the device's (engineThreads). A change resizes the hash. */
  threads?: number;
  signal: AbortSignal;
  onInfo?: (info: EngineInfo) => void;
  searchMoves?: readonly string[];
};
const AWAKE_STEP = 1000;
/** A timeout that counts only the time the page is running. A phone suspends a page in the
 * background, the engine's worker with it, and on return an ordinary timeout has long run out
 * before the engine could say anything. Counted in short steps, a suspension costs one step at
 * most. Returns what cancels it. */
function awakeTimeout(run: () => void, ms: number): () => void {
  let left = ms;
  let timer: ReturnType<typeof setTimeout>;
  const wait = () => {
    const step = Math.min(left, AWAKE_STEP);
    timer = setTimeout(() => {
      left -= step;
      if (left > 0) wait();
      else run();
    }, step);
  };
  wait();
  return () => clearTimeout(timer);
}
const aborted = () => new DOMException('Search cancelled', 'AbortError');

/** One engine and one serialized search: no competing analysis and play jobs. */
export class BrowserEngine {
  private worker: Worker;
  private listeners = new Set<(line: string) => void>();
  private failures = new Set<(error: Error) => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private dead = false;
  private fatalError: Error | null = null;
  /** The network the host has written into the engine's files, and whether the engine has
   * been told to use it: EvalFile is set once, `Use NNUE` per search (switching is free once
   * the file is read). */
  private netFile: string | null = null;
  private netFileSet = false;
  private nnueOn = false;
  private readonly deviceThreads = engineThreads(navigator.hardwareConcurrency);
  private threads = this.deviceThreads;
  private multiPv = 1;
  private settleNet: (on: boolean) => void = () => {};
  readonly ready: Promise<void>;
  /** Whether searches can evaluate with the xiangqi network: true once it has arrived, false
   * when it could not be loaded (the built-in evaluation stays). */
  readonly net: Promise<boolean>;
  constructor() {
    this.worker = new Worker(new URL('engine-host.js', aiBase()));
    this.net = new Promise((resolve) => (this.settleNet = resolve));
    // Fetched once the engine has started; play starts without waiting for it.
    this.worker.postMessage({ type: 'net', url: ENGINE_NET });
    this.ready = new Promise<void>((resolve, reject) => {
      const stopWaiting = awakeTimeout(
        () => this.fail(new AppError('engine-timeout')),
        20000,
      );
      const fail = (error: Error) => {
        stopWaiting();
        this.listeners.delete(line);
        this.failures.delete(fail);
        reject(error);
      };
      const line = (message: string) => {
        if (message === 'uciok') {
          [
            'setoption name UCI_Variant value xiangqi',
            'setoption name Use NNUE value false',
            `setoption name Threads value ${this.threads}`,
            `setoption name Hash value ${engineHash((navigator as { deviceMemory?: number }).deviceMemory)}`,
            'isready',
          ].forEach((c) => this.send(c));
        }
        if (message === 'readyok') {
          stopWaiting();
          this.listeners.delete(line);
          this.failures.delete(fail);
          resolve();
        }
      };
      this.listeners.add(line);
      this.failures.add(fail);
    });
    // A disposed instance may be replaced while initialization is in flight.
    void this.ready.catch(() => {});
    this.worker.onmessage = (
      event: MessageEvent<{
        type: string;
        line?: string;
        message?: string;
        file?: string;
      }>,
    ) => {
      if (event.data.type === 'loaded') this.send('uci');
      if (event.data.type === 'net' && event.data.file) {
        this.netFile = event.data.file;
        this.settleNet(true);
      }
      if (event.data.type === 'net-failed') this.settleNet(false);
      if (event.data.type === 'error')
        this.fail(new AppError('engine-start-failed'));
      if (event.data.type === 'line')
        // Snapshot: listeners may add/remove subscriptions while handling a line.
        for (const f of Array.from(this.listeners)) f(event.data.line ?? '');
    };
    this.worker.onerror = () => this.fail(new AppError('engine-stopped'));
  }
  private send(command: string) {
    if (!this.dead) this.worker.postMessage(command);
  }
  private fail(error: Error) {
    this.settleNet(false);
    this.fatalError = error;
    this.dead = true;
    for (const f of Array.from(this.failures)) f(error);
    this.worker.terminate();
  }
  dispose() {
    this.fail(aborted());
    this.listeners.clear();
    this.failures.clear();
  }
  search(options: SearchOptions): Promise<string | null> {
    const result = this.queue.then(() => this.run(options));
    this.queue = result.catch(() => {});
    return result;
  }
  private async run(o: SearchOptions): Promise<string | null> {
    await this.ready;
    if (o.signal.aborted) throw aborted();
    if (this.dead) throw this.fatalError ?? aborted();
    if (
      o.searchMoves &&
      (!o.searchMoves.length ||
        o.searchMoves.some((token) => {
          const move = engineMove(token);
          return !move || move.from === move.to;
        }))
    )
      throw new Error('无效的限定搜索着法');
    return new Promise((resolve, reject) => {
      let cancelStop: (() => void) | undefined;
      const limit = o.minDepth ? Math.max(o.time, o.cap ?? o.time) : o.time;
      const stopWaiting = awakeTimeout(
        () => this.fail(new AppError('search-timeout')),
        limit + 10000,
      );
      let soft: ReturnType<typeof setTimeout> | undefined;
      // Set by the timer itself: a timer can fire a millisecond before Date.now() says so.
      let timeUp = false;
      let deepest = 0;
      let stopping = false;
      // Past `time`, stop as soon as the best line is exact at `minDepth`.
      const enough = () => {
        if (!stopping && o.minDepth && deepest >= o.minDepth && timeUp) {
          stopping = true;
          this.send('stop');
        }
      };
      const cleanup = () => {
        stopWaiting();
        cancelStop?.();
        clearTimeout(soft);
        this.listeners.delete(line);
        this.failures.delete(failure);
        o.signal.removeEventListener('abort', stop);
      };
      const failure = (error: Error) => {
        cleanup();
        reject(error);
      };
      const line = (message: string) => {
        if (!o.signal.aborted) {
          const info = parseEngineLine(message, o.turn);
          if (info) {
            o.onLine?.(info);
            if (info.multipv === 1) {
              const { multipv: _, ...best } = info;
              o.onInfo?.(best);
              deepest = Math.max(deepest, info.depth);
              enough();
            }
          }
        }
        if (message.startsWith('bestmove ')) {
          cleanup();
          if (o.signal.aborted) reject(aborted());
          else
            resolve(
              message.split(/\s+/)[1] === '(none)'
                ? null
                : message.split(/\s+/)[1],
            );
        }
      };
      const stop = () => {
        this.send('stop');
        // Do not issue a new position until the previous bestmove acknowledges stop.
        cancelStop = awakeTimeout(
          () => this.fail(new AppError('search-stop-failed')),
          4000,
        );
      };
      this.listeners.add(line);
      this.failures.add(failure);
      o.signal.addEventListener('abort', stop, { once: true });
      const nnue = !!this.netFile && (o.nnue ?? true);
      if (nnue && !this.netFileSet) {
        // The engine reads the file when EvalFile is set, before it takes the next command.
        this.send(`setoption name EvalFile value ${this.netFile}`);
        this.netFileSet = true;
      }
      if (nnue !== this.nnueOn) {
        this.send(`setoption name Use NNUE value ${nnue}`);
        this.nnueOn = nnue;
      }
      const threads = o.threads ?? this.deviceThreads;
      if (threads !== this.threads) {
        this.send(`setoption name Threads value ${threads}`);
        this.threads = threads;
      }
      const lines = o.multiPv ?? 1;
      if (lines !== this.multiPv) {
        this.send(`setoption name MultiPV value ${lines}`);
        this.multiPv = lines;
      }
      this.send(`setoption name Skill Level value ${o.skill}`);
      this.send(o.position);
      // This vendored engine consumes every token following searchmoves as a move.
      this.send(
        `go movetime ${limit} depth ${o.depth}${o.searchMoves ? ` searchmoves ${o.searchMoves.join(' ')}` : ''}`,
      );
      // A score deep enough before `time` waits for it.
      if (o.minDepth)
        soft = setTimeout(() => {
          timeUp = true;
          enough();
        }, o.time);
    });
  }
}
