import {
  analysisMode,
  GAME_ANALYSIS_PROFILES,
  type AnalysisMode,
} from './analyse-game';
import type { ArchivedGame } from './archive';
import {
  analyseMove,
  completeMoveAnalysis,
  DEFAULT_ANALYSIS_CONFIG,
  createGameAnalysis,
  inBook,
  type GameAnalysis,
  type PositionEvaluation,
} from './game-analysis';

export type CachedAnalysis = {
  version: 1;
  gameId: string;
  fingerprint: string;
  profile: string;
  updatedAt: number;
  analysis: GameAnalysis;
};
/** The quick and the deep analysis of a game are kept apart, so that the deep one, started
 * and left half done, does not cost the quick one. */
export interface AnalysisCacheBackend {
  read(gameId: string, mode: AnalysisMode): Promise<unknown>;
  write(entry: CachedAnalysis): Promise<void>;
}
// A game from the opening keeps the fingerprint it had before set-up positions existed.
const fingerprint = (game: ArchivedGame) =>
  JSON.stringify([
    game.moves,
    game.finalFen,
    game.result,
    ...(game.startFen === undefined ? [] : [game.startFen]),
  ]);
const PROFILES: readonly string[] = Object.values(GAME_ANALYSIS_PROFILES);
const completed = (analysis: GameAnalysis) =>
  analysis.moves.filter((entry) => entry?.status === 'complete').length;

/** The win-probability scales an analysis may have been saved with: today's and the 400 it
 * was before. The engine's scores are the same, so an older analysis is rated again with
 * today's scale instead of being searched again. */
const SCALES: readonly number[] = [DEFAULT_ANALYSIS_CONFIG.cpScale, 400];
/** Recompute labels from validated evaluations; never trust a cached badge string. */
export function restoreAnalysisCache(
  raw: unknown,
  game: ArchivedGame,
  mode?: AnalysisMode,
): GameAnalysis | null {
  try {
    const entry = raw as CachedAnalysis;
    if (
      !entry ||
      entry.version !== 1 ||
      entry.gameId !== game.id ||
      !PROFILES.includes(entry.profile) ||
      (mode && analysisMode(entry.profile) !== mode) ||
      entry.fingerprint !== fingerprint(game) ||
      !Number.isFinite(entry.updatedAt)
    )
      return null;
    const stored = entry.analysis;
    let fresh: GameAnalysis = {
      ...createGameAnalysis(game.id, game.moves),
      profile: entry.profile,
    };
    if (
      stored.version !== 1 ||
      (stored.profile !== undefined && stored.profile !== entry.profile) ||
      stored.gameId !== game.id ||
      stored.model.kind !== 'logistic' ||
      stored.model.calibrated !== false ||
      !SCALES.includes(stored.model.config.cpScale) ||
      JSON.stringify(stored.model.config.thresholds) !==
        JSON.stringify(fresh.model.config.thresholds) ||
      !Array.isArray(stored.moves) ||
      stored.moves.length !== fresh.moves.length
    )
      return null;
    for (let i = 0; i < stored.moves.length; i++) {
      const move = stored.moves[i],
        expected = fresh.moves[i];
      if (
        move.ply !== expected.ply ||
        move.side !== expected.side ||
        move.move !== expected.move
      )
        return null;
      if (move.status === 'complete') {
        const { before, after, played } = move.analysis;
        if (!played) return null;
        fresh = completeMoveAnalysis(
          fresh,
          i + 1,
          before as PositionEvaluation,
          after as PositionEvaluation,
          played as PositionEvaluation,
        );
        const rated = fresh.moves[i];
        if (
          rated.status === 'complete' &&
          inBook(rated.analysis.rating) &&
          analysisMode(entry.profile) === 'deep' &&
          (move.analysis.unchecked === true ||
            !inBook(
              analyseMove(
                { ...expected, before, after, played },
                stored.model.config,
              ).rating,
            ))
        )
          rated.analysis.unchecked = true;
      } else if (move.status === 'failed' && typeof move.message === 'string') {
        fresh.moves[i] = {
          ...expected,
          status: 'failed',
          message: move.message.slice(0, 200),
        };
      } else if (move.status !== 'pending') return null;
    }
    return fresh;
  } catch {
    return null;
  }
}
export function createAnalysisCache(backend: AnalysisCacheBackend) {
  return {
    async load(
      game: ArchivedGame,
      mode: AnalysisMode = 'deep',
    ): Promise<GameAnalysis | null> {
      return restoreAnalysisCache(
        await backend.read(game.id, mode),
        game,
        mode,
      );
    },
    async save(game: ArchivedGame, analysis: GameAnalysis): Promise<void> {
      if (!analysis.profile)
        throw new Error('分析结果缺少引擎设置，未写入缓存');
      const entry: CachedAnalysis = {
        version: 1,
        gameId: game.id,
        fingerprint: fingerprint(game),
        profile: analysis.profile,
        updatedAt: Date.now(),
        analysis,
      };
      const validated = restoreAnalysisCache(entry, game);
      if (!validated) throw new Error('分析结果与对局不匹配，未写入缓存');
      await backend.write({ ...entry, analysis: validated });
    },
  };
}

// The deep analyses stay in the store every analysis went to before the quick one existed.
const STORES: Record<AnalysisMode, string> = {
  deep: 'analyses',
  quick: 'quick-analyses',
};
/** How many games of each mode keep their analysis on this device. */
const KEPT = 200;
export function indexedAnalysisBackend(): AnalysisCacheBackend {
  let connection: Promise<IDBDatabase> | null = null;
  function open(): Promise<IDBDatabase> {
    if (connection) return connection;
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('chuhan-analysis', 2);
      let abandoned = false;
      const fail = (error: unknown) => {
        abandoned = true;
        clearTimeout(timer);
        reject(error);
      };
      const timer = setTimeout(() => fail(new Error('分析缓存打开超时')), 2000);
      request.onupgradeneeded = () => {
        for (const store of Object.values(STORES))
          if (!request.result.objectStoreNames.contains(store))
            request.result.createObjectStore(store, { keyPath: 'gameId' });
      };
      request.onerror = () => fail(request.error);
      request.onblocked = () => fail(new Error('分析缓存被其他页面占用'));
      request.onsuccess = () => {
        clearTimeout(timer);
        const db = request.result;
        if (abandoned) {
          db.close();
          return;
        }
        db.onversionchange = () => {
          db.close();
          connection = null;
        };
        resolve(db);
      };
    }).catch((error: unknown) => {
      connection = null;
      throw error;
    });
    return connection;
  }
  return {
    async read(gameId, mode) {
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORES[mode], 'readonly');
        const request = tx.objectStore(STORES[mode]).get(gameId);
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    },
    async write(entry) {
      const db = await open();
      return new Promise<void>((resolve, reject) => {
        const name = STORES[analysisMode(entry.profile)];
        const tx = db.transaction(name, 'readwrite'),
          store = tx.objectStore(name);
        const current = store.get(entry.gameId);
        current.onsuccess = () => {
          const old = current.result as CachedAnalysis | undefined;
          // A slower tab must not overwrite a more complete checkpoint.
          if (
            old?.profile === entry.profile &&
            old.fingerprint === entry.fingerprint &&
            Array.isArray(old.analysis?.moves) &&
            completed(old.analysis) > completed(entry.analysis)
          )
            return;
          store.put(entry);
          // Saved after every move: the others are read only when a new game makes one too
          // many, and then one at a time, so that no long task holds the page up.
          const count = store.count();
          count.onsuccess = () => {
            if (count.result <= KEPT) return;
            const ages: { gameId: string; updatedAt: number }[] = [];
            const each = store.openCursor();
            each.onsuccess = () => {
              const row = each.result;
              if (row) {
                const { gameId, updatedAt } = row.value as CachedAnalysis;
                ages.push({ gameId, updatedAt });
                row.continue();
                return;
              }
              ages.sort((a, b) => b.updatedAt - a.updatedAt);
              for (const expired of ages.slice(KEPT))
                store.delete(expired.gameId);
            };
          };
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    },
  };
}
let cache: ReturnType<typeof createAnalysisCache> | null = null;
export function analysisCache() {
  return (cache ??= createAnalysisCache(indexedAnalysisBackend()));
}
