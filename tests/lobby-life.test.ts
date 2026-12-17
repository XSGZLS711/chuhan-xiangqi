import assert from 'node:assert/strict';
import { lobbyHour, lobbyMood, WON_FRESH_MS } from '../lib/lobby-life';
import { dayNumber } from '../lib/training';
import type { Result } from '../lib/xiangqi';

const at = (hour: number) => new Date(2026, 11, 17, hour, 30);
assert.deepEqual(
  [4, 5, 9, 10, 15, 16, 18, 19, 23].map((hour) => lobbyHour(at(hour))),
  ['night', 'dawn', 'dawn', 'day', 'day', 'dusk', 'dusk', 'night', 'night'],
);

const now = new Date(2026, 11, 17, 18, 30);
const today = dayNumber(now);
const game = (
  ago: number,
  winner: Result['winner'],
  viewerSide: 'red' | null = 'red',
) => ({
  date: new Date(now.getTime() - ago).toISOString(),
  viewerSide,
  result: { winner, reason: '将死' } as Result,
});
const mood = (
  games: ReturnType<typeof game>[],
  days: number[] = [],
  streak = 0,
  visited: number | null = null,
) => lobbyMood({ games, days, streak, visited, now });

// A new player: nothing to recognise.
assert.equal(mood([]), null);
// A win in the last six hours stamps 胜, over a streak too; an older one or a loss does not.
assert.equal(mood([game(3600000, 'red')], [], 5), 'won');
assert.equal(mood([game(WON_FRESH_MS + 1, 'red')]), null);
assert.equal(mood([game(3600000, 'black')]), null);
assert.equal(mood([game(3600000, 'draw')]), null);
// A watched game is nobody's win, and only the newest game counts.
assert.equal(mood([game(3600000, 'red', null)]), null);
assert.equal(mood([game(3600000, 'black'), game(7200000, 'red')]), null);
// Two days of the daily challenge in a row light the flame.
assert.equal(mood([], [today - 1, today - 2], 2), 'streak');
assert.equal(mood([], [today - 1], 1), null);
// Three days without a game or a daily challenge: the black general dozes.
const day = 86400000;
assert.equal(mood([game(3 * day, 'black')]), 'away');
assert.equal(mood([game(2 * day, 'black')]), null);
assert.equal(mood([game(5 * day, 'black')], [today - 1]), null);
assert.equal(mood([], [today - 4]), 'away');
// Opening the lobby counts as coming back, so a player of the levels alone stays awake;
// a first visit has nothing to doze over.
assert.equal(mood([game(5 * day, 'black')], [], 0, now.getTime() - day), null);
assert.equal(
  mood([game(5 * day, 'black')], [], 0, now.getTime() - 4 * day),
  'away',
);
assert.equal(mood([], [], 0, now.getTime() - 4 * day), 'away');
console.log('lobby life checks passed');
