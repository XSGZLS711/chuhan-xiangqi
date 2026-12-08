import { useEffect, useRef, useState } from 'react';
import type { BoardEffect } from '@/lib/presentation';
import { REASON } from '@/lib/tokens';
import type { Result } from '@/lib/xiangqi';

// When the result screen opens and what it plays, apart from the screen itself
// (components/result-screen.tsx), so a page can follow a game without loading the screen.

/** Opens the result screen once for each game that ends while the page is open: a game
 * already over when the page loads, or one returned to from the review, does not open it
 * again. A game ended by a move waits for that move to land; a resignation, a timeout or an
 * agreed draw follows at once. The end's stamp and sound wait for the screen (`endSounds`).
 * `game` names the finished game (null while it is in play), and differs for an ending taken
 * back and reached again; `ended` is false while the
 * position is being reviewed or explored, which hides the screen. */
export function useResultScreen(
  game: string | null,
  ended: boolean,
  result: Result | null,
) {
  const [shown, setShown] = useState<string | null>(null);
  const [wasEnded, setWasEnded] = useState(ended);
  const seen = useRef(game);
  // Leaving the finished position (the review, an exploration) closes the screen for good.
  if (ended !== wasEnded) {
    setWasEnded(ended);
    if (!ended) setShown(null);
  }
  const delay =
    result &&
    (
      [
        REASON.resigned.red,
        REASON.resigned.black,
        REASON.timeout,
        REASON.agreed,
      ] as string[]
    ).includes(result.reason)
      ? 250
      : 650;
  useEffect(() => {
    if (!game || seen.current === game) return;
    const timer = setTimeout(() => {
      seen.current = game;
      setShown(game);
    }, delay);
    return () => clearTimeout(timer);
  }, [game, delay]);
  return {
    open: ended && !!game && shown === game,
    close: () => setShown(null),
  };
}

/** The end of a game is sounded with its stamp on the result screen, not as it happens. */
export const endSounds = <T extends string>(sounds: T[], live: boolean) =>
  live ? sounds.filter((kind) => kind !== 'mate' && kind !== 'result') : sounds;

/** The stamp a game ends with, which the result screen plays rather than the page. */
export const isEndEffect = (effect: BoardEffect | null) =>
  effect?.kind === 'mate' || effect?.kind === 'result';
