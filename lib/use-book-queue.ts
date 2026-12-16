import { useEffect, useState } from 'react';
import { analysisCache } from './analysis-cache';
import { syncArchives } from './archive';
import { gameArchive } from './archive-storage';
import { verifiedAccountGames } from './archive-sync';
import { priorities, recentPerformance, type Drill } from './growth';

/** Rebuild the book's order in the isolated review document. Looking up the next
 * question must never upload the archive or start a new analysis. */
export function useBookQueue(active: boolean, signedIn: boolean) {
  const [loaded, setLoaded] = useState<{ signedIn: boolean; items: Drill[] }>();
  useEffect(() => {
    if (!active) return;
    let live = true;
    async function load() {
      const local = await gameArchive().list();
      const games = signedIn
        ? syncArchives(local, await verifiedAccountGames()).games
        : local;
      const results = await recentPerformance(
        games,
        (game, mode) => analysisCache().load(game, mode),
        () => !live,
      );
      return priorities(results.flatMap((result) => result.drills));
    }
    void load().then(
      (items) => {
        if (live) setLoaded({ signedIn, items });
      },
      () => {
        if (live) setLoaded({ signedIn, items: [] });
      },
    );
    return () => {
      live = false;
    };
  }, [active, signedIn]);
  return loaded?.signedIn === signedIn ? loaded.items : undefined;
}
