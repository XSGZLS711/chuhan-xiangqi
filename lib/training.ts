import { SYNC_KEY, syncDevice, type Endgame, type Stars } from './endgames';

/** Local calendar days. Consecutive midnights can be 23 or 25 hours apart. */
export function dayNumber(date: Date) {
  return Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000,
  );
}

/** One short composition for everyone on the same local date. A daily attempt never
 * writes to the chapter track or unlocks a level in it. */
export function dailyPuzzle(library: readonly Endgame[], day: number) {
  const pool = library.filter((p) => p.mate >= 1 && p.mate <= 3);
  // The library is ordered by difficulty. Spread consecutive days over the chapters.
  let stride = 37;
  if (pool.length % 37 === 0) stride = pool.length % 17 === 0 ? 1 : 17;

  return pool.length
    ? pool[(((day * stride) % pool.length) + pool.length) % pool.length]
    : null;
}

export type DayResult = { id: string; stars: Stars };
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
const DAYS = 'chuhan-training-days-v1';
const DRILLS = 'chuhan-training-drills-v1';
const HELP = 'chuhan-training-help-v1';
const SESSION = 'chuhan-training-session';
export function trainingStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
/** A tab opened before sign-out must not mark a correction for the next player.
 * This marker changes only on sign-out or deletion and contains no account data. */
export function trainingSession(store: Store) {
  try {
    return store ? (store.getItem(SESSION) ?? '') : null;
  } catch {
    return null;
  }
}
/** Other tabs may still be showing a player's archived games, including tabs
 * restored from the back/forward cache after that player left. */
export function watchTrainingSession(session: string | null) {
  let device = syncDevice(trainingStorage());
  function check() {
    const store = trainingStorage();
    const current = syncDevice(store);
    if (
      (session !== null && session !== trainingSession(store)) ||
      (device && device !== current)
    )
      window.location.reload();
    device = current;
  }
  function changed(event: StorageEvent) {
    if (event.key === SYNC_KEY && event.newValue === null) {
      window.location.reload();
      return;
    }
    if (event.key === SESSION || event.key === SYNC_KEY || event.key === null)
      check();
  }
  window.addEventListener('storage', changed);
  window.addEventListener('pageshow', check);
  check();
  return () => {
    window.removeEventListener('storage', changed);
    window.removeEventListener('pageshow', check);
  };
}
function read(store: Store, key: string): unknown[] {
  try {
    const rows: unknown = JSON.parse(store?.getItem(key) ?? '[]');
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}
function write(store: Store, key: string, entries: unknown[]) {
  try {
    store?.setItem(key, JSON.stringify(entries));
    return !!store;
  } catch {
    return false;
  }
}
export function trainingDays(store: Store) {
  const days = new Map<number, DayResult>();
  for (const row of read(store, DAYS)) {
    if (!Array.isArray(row)) continue;
    const [day, id, stars] = row;
    if (
      Number.isSafeInteger(day) &&
      typeof id === 'string' &&
      [1, 2, 3].includes(stars)
    )
      days.set(day, { id, stars });
  }
  return days;
}
export function saveDaily(store: Store, day: number, id: string, stars: Stars) {
  const days = trainingDays(store);
  const prior = days.get(day);
  // Another tab may have requested a hint after this attempt began.
  const earned = Math.min(stars, dailyCap(store, day, id)) as Stars;
  // A tab on the previous release can serve a different puzzle for the same day.
  if (prior && prior.stars >= earned) return true;
  days.set(day, { id, stars: earned });
  return write(
    store,
    DAYS,
    [...days]
      .sort(([a], [b]) => b - a)
      .slice(0, 3660)
      .map(([d, result]) => [d, result.id, result.stars]),
  );
}
/** A reload must not turn an assisted solve into an unassisted one. */
export function dailyCap(store: Store, day: number, id: string): Stars {
  for (const row of read(store, HELP)) {
    if (!Array.isArray(row)) continue;
    const [d, p, cap] = row;
    if (d === day && p === id && (cap === 1 || cap === 2)) return cap;
  }
  return 3;
}
export function saveDailyHelp(
  store: Store,
  day: number,
  id: string,
  cap: 1 | 2,
) {
  // A tab left open overnight must not erase the new day's cap.
  const others = read(store, HELP).filter(
    (row) => Array.isArray(row) && (row[0] !== day || row[1] !== id),
  );
  return write(store, HELP, [
    [day, id, Math.min(cap, dailyCap(store, day, id))],
    ...others.slice(0, 6),
  ]);
}
export function streak(days: ReadonlyMap<number, DayResult>, today: number) {
  let n = 0;
  const end = days.has(today) ? today : today - 1;
  while (days.has(end - n)) n++;
  return n;
}

export const DAILY_CARD_KEYS = [
  'growth.daily',
  'growth.streak',
  'growth.replay',
  'club.challenge',
  'club.days',
] as const;
/** What the lobby's daily card says on `day`. The page writes the same into the lobby it
 * shows before the program arrives (web/shell.ts). */
export function dailyCard(
  days: ReadonlyMap<number, DayResult>,
  day: number,
  t: (key: (typeof DAILY_CARD_KEYS)[number], params?: { n: number }) => string,
) {
  const n = streak(days, day);
  const solved = days.get(day);
  return {
    date: new Date(day * 86400000).getUTCDate(),
    streak: t('club.days', { n }),
    complete: !!solved,
    label: [
      t('growth.daily'),
      t('growth.streak', { n }),
      solved ? t('growth.replay', { n: solved.stars }) : t('club.challenge'),
    ].join(' · '),
  };
}

export function readDrills(store: Store) {
  return new Set(
    read(store, DRILLS).filter(
      (v): v is string => typeof v === 'string' && v.length <= 100,
    ),
  );
}
export function rememberDrill(
  store: Store,
  key: string,
  session = trainingSession(store),
) {
  if (session === null || session !== trainingSession(store)) return false;
  const entries = readDrills(store);
  entries.delete(key);
  entries.add(key);
  return (
    write(store, DRILLS, [...entries].slice(-2000)) &&
    readDrills(store).has(key)
  );
}
export function clearTraining(store: Store) {
  for (const key of [DAYS, HELP, DRILLS]) {
    try {
      store?.removeItem(key);
    } catch {
      /* local storage unavailable */
    }
  }
  try {
    store?.setItem(SESSION, Date.now() + '-' + Math.random());
  } catch {
    /* local storage unavailable */
  }
}
