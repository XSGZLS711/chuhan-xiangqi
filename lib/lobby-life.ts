import type { ArchivedGame } from './archive';
import { dayNumber } from './training';

/** The light over the lobby's two generals, by the device's own clock. */
export type LobbyHour = 'dawn' | 'day' | 'dusk' | 'night';
export function lobbyHour(date: Date): LobbyHour {
  const hour = date.getHours();
  if (hour >= 5 && hour < 10) return 'dawn';
  if (hour >= 10 && hour < 16) return 'day';
  if (hour >= 16 && hour < 19) return 'dusk';
  return 'night';
}

/** What the generals show about the player, from this device's own records:
 * a 胜 seal just after a win, a flame for a daily streak, a doze after a long absence. */
export type LobbyMood = 'won' | 'streak' | 'away' | null;
export const WON_FRESH_MS = 6 * 3600000;
export const AWAY_DAYS = 3;
export function lobbyMood({
  games,
  days,
  streak,
  now,
}: {
  /** Newest first, as the archive lists them. */
  games: readonly Pick<ArchivedGame, 'date' | 'viewerSide' | 'result'>[];
  /** Days with a daily challenge solved. */
  days: Iterable<number>;
  streak: number;
  now: Date;
}): LobbyMood {
  const newest = games[0];
  const played = newest ? Date.parse(newest.date) : NaN;
  if (
    newest?.viewerSide &&
    newest.result.winner === newest.viewerSide &&
    now.getTime() - played >= 0 &&
    now.getTime() - played < WON_FRESH_MS
  )
    return 'won';
  if (streak >= 2) return 'streak';
  let last = Number.isNaN(played) ? -Infinity : dayNumber(new Date(played));
  for (const day of days) last = Math.max(last, day);
  if (last > -Infinity && dayNumber(now) - last >= AWAY_DAYS) return 'away';
  return null;
}
