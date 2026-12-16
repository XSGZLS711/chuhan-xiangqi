import { useCallback, useEffect, useRef, useState } from 'react';
import type { BrowserEngine } from './ai-engine';
import { errorInfo, type ErrorInfo } from './errors';
import { analyseGame, type AnalysisMode } from './analyse-game';
import { analysisCache } from './analysis-cache';
import type { ArchivedGame } from './archive';
import type { Room } from './game';
import { createGameAnalysis, type GameAnalysis } from './game-analysis';
import { trainingSession, trainingStorage } from './training';

type Status =
  | 'loading'
  | 'idle'
  | 'running'
  | 'cancelling'
  | 'cancelled'
  | 'complete'
  | 'error';
type State = {
  gameId: string | null;
  /** The quick analysis the review opens with, and the deep one, run on request. */
  quick: GameAnalysis | null;
  deep: GameAnalysis | null;
  /** The analysis running, or the last one run. */
  mode: AnalysisMode;
  status: Status;
  /** What went wrong, as a code to show in the viewer's language. */
  error: ErrorInfo | null;
  cacheMessage: 'read-failed' | 'write-failed' | null;
};
const initial: State = {
  gameId: null,
  quick: null,
  deep: null,
  mode: 'quick',
  status: 'loading',
  error: null,
  cacheMessage: null,
};
const complete = (analysis: GameAnalysis | null) =>
  !!analysis && analysis.moves.every((entry) => entry.status === 'complete');
const completed = (analysis: GameAnalysis | null) =>
  analysis?.moves.filter((entry) => entry.status === 'complete').length ?? 0;
/** What the review shows: the deep analysis where it has reached, the quick one elsewhere. */
function shown(state: State): GameAnalysis | null {
  const { quick, deep } = state;
  if (complete(deep) || !quick) return deep ?? quick;
  if (!completed(deep)) return quick;
  return {
    ...quick,
    moves: quick.moves.map((entry, i) =>
      deep?.moves[i]?.status === 'complete' ? deep.moves[i] : entry,
    ),
  };
}

export function useGameAnalysis(
  game: ArchivedGame | null,
  room: Room,
  engine: BrowserEngine | null,
  enabled: boolean,
) {
  const [state, setState] = useState<State>(initial);
  const [session] = useState(() => trainingSession(trainingStorage()));
  const generation = useRef(0);
  const running = useRef<AbortController | null>(null);
  const current = state.gameId === game?.id ? state : initial;
  const stopCurrentRun = useCallback(() => {
    running.current?.abort();
  }, []);
  const invalidate = useCallback(() => {
    generation.current++;
    stopCurrentRun();
  }, [stopCurrentRun]);
  useEffect(() => {
    const token = ++generation.current;
    stopCurrentRun();
    running.current = null;
    if (!game) return;
    let active = true;
    const cache = analysisCache();
    const read = (mode: AnalysisMode) =>
      cache.load(game, mode).then(
        (saved) => ({ saved, failed: false }),
        () => ({ saved: null, failed: true }),
      );
    void Promise.all([read('quick'), read('deep')]).then(([quick, deep]) => {
      if (!active || token !== generation.current) return;
      const fresh = quick.saved ?? createGameAnalysis(game.id, game.moves);
      setState({
        gameId: game.id,
        quick: fresh,
        deep: deep.saved,
        mode: complete(deep.saved) ? 'deep' : 'quick',
        status: complete(fresh) || complete(deep.saved) ? 'complete' : 'idle',
        error: null,
        cacheMessage: quick.failed || deep.failed ? 'read-failed' : null,
      });
    });
    return () => {
      active = false;
      invalidate();
    };
  }, [game, stopCurrentRun, invalidate]);
  useEffect(
    () => () => {
      stopCurrentRun();
    },
    [engine, enabled, stopCurrentRun],
  );
  function cancel() {
    running.current?.abort();
    setState((state) =>
      state.status === 'running' ? { ...state, status: 'cancelling' } : state,
    );
  }
  /** Runs the quick analysis, or the deep one once asked; a run left off resumes. */
  function run(mode: AnalysisMode) {
    const from = current[mode];
    if (
      !game ||
      !engine ||
      !enabled ||
      !current.quick ||
      running.current ||
      complete(current.deep) ||
      (mode === 'quick' && complete(current.quick))
    )
      return;
    const controller = new AbortController(),
      token = generation.current;
    running.current = controller;
    const belongs = () =>
      generation.current === token && running.current === controller;
    setState((state) => ({ ...state, mode, status: 'running', error: null }));
    void analyseGame(room, {
      gameId: game.id,
      engine,
      mode,
      signal: controller.signal,
      ...(from ? { initial: from } : {}),
      async onProgress(analysis) {
        if (!belongs()) return;
        setState((state) => ({ ...state, [mode]: analysis }));
        // A search may finish while this tab is suspended across sign-out.
        if (session !== null && session !== trainingSession(trainingStorage()))
          return;
        try {
          await analysisCache().save(game, analysis);
          if (belongs())
            setState((state) => ({ ...state, cacheMessage: null }));
        } catch {
          if (belongs())
            setState((state) => ({
              ...state,
              cacheMessage: 'write-failed',
            }));
        }
      },
    })
      .then((analysis) => {
        if (belongs())
          setState((state) => ({
            ...state,
            [mode]: analysis,
            status: 'complete',
          }));
      })
      .catch((error: unknown) => {
        if (!belongs()) return;
        if (controller.signal.aborted)
          setState((state) => ({
            ...state,
            status:
              complete(state.quick) || complete(state.deep)
                ? 'complete'
                : 'cancelled',
          }));
        else
          setState((state) => ({
            ...state,
            status: 'error',
            error: errorInfo(error, 'analysis-failed'),
          }));
      })
      .finally(() => {
        if (running.current === controller) running.current = null;
      });
  }
  const busy = current.status === 'running' || current.status === 'cancelling';
  return {
    gameId: current.gameId,
    analysis: shown(current),
    status: current.status,
    error: current.error,
    cacheMessage: current.cacheMessage,
    /** The analysis running, or the last one run: an error offers to try that one again. */
    mode: current.mode,
    /** How far the deep analysis has got, and whether it has finished. */
    deepDone: completed(current.deep),
    deepComplete: complete(current.deep),
    start: () =>
      run(
        current.status === 'error' || current.status === 'cancelled'
          ? current.mode
          : 'quick',
      ),
    deepen: () => run('deep'),
    cancel,
    enabled,
    busy,
  };
}
