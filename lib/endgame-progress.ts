// 残局闯关's progress as one document, kept on the account so another browser signed in to it
// picks it up. Any two copies merge into the same result whichever way round and however often
// (each field a small CRDT), so a device that was offline, or two devices at once, lose nothing:
// a level keeps its best stars and its earliest first pass; passes are counted per device and
// added up; a heart, a cool-down and the level to go on with follow the latest change.

export type ProgressStars = 1 | 2 | 3;
/** A passed level: best stars `s`, the first pass's stars `f` at `t` (ms; 0 for a pass made
 * before the time was kept, which counts as earliest), and the passes `p` each device made. */
export type LevelProgress = {
  s: ProgressStars;
  f: ProgressStars;
  t: number;
  p: Record<string, number>;
};
/** A heart given (`on`) or taken back at `t`. */
export type LikedProgress = { on: boolean; t: number };
/** Help seen on a level: its cap `s` for `l` more passes elsewhere, set at `t`; `l` 0 once over. */
export type CoolingProgress = { s: 1 | 2; l: number; t: number };
export type EndgameProgress = {
  levels: Record<string, LevelProgress>;
  /** Recognised finishes in practice. Never part of the track's pass counts. */
  practised: string[];
  liked: Record<string, LikedProgress>;
  cooling: Record<string, CoolingProgress>;
  last: { id: string; t: number } | null;
};

export const emptyProgress = (): EndgameProgress => ({
  levels: {},
  practised: [],
  liked: {},
  cooling: {},
  last: null,
});

/** Level ids as the library writes them (`b-285a41`); anything else the server drops. */
const LEVEL_ID = /^[a-z]-[0-9a-f]{6}$/;
/** A device's random name (`newDevice`). */
const DEVICE_ID = /^[0-9a-z]{8,16}$/;
// Bounds on what one account may store: the library has under a thousand levels, and a person
// signs in on a handful of devices, but each clearing of a browser's data makes a new one, and
// so does each private window that signs in: one a day on the same level passes 64 in two
// months, and from then on the level's count stood still. A thousand devices a level keeps
// every pass for years at some 20 bytes a device; a counter that drops devices to stay small
// would count a dropped device twice when it syncs again.
const MAX_LEVELS = 3000;
const MAX_DEVICES = 1000;
export const PROGRESS_MAX_LENGTH = 512 * 1024;

/** Monotone set. Use the same stable cut for old clients, repeated uploads and merges. */
export function practisedIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter(
    (id): id is string =>
      typeof id === 'string' && /^[bc]-[0-9a-f]{6}$/.test(id),
  );
  return [...new Set(ids)].sort().slice(0, MAX_LEVELS);
}

export function newDevice(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) =>
    n.toString(36).padStart(2, '0'),
  ).join('');
}

const isStars = (n: unknown): n is ProgressStars =>
  n === 1 || n === 2 || n === 3;
const isTime = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
const isCount = (n: unknown): n is number => isTime(n) && n > 0 && n < 1e6;
/** A level's passes by device, past MAX_DEVICES the devices with the most kept (by name at a
 * tie). Reading and merging cut the same way, so a document read back is the one stored and a
 * count never drops on the way; cut by order of arrival, it lost the latest devices' passes. */
function capDevices(p: Record<string, number>): Record<string, number> {
  const all = Object.entries(p);
  if (all.length <= MAX_DEVICES) return p;
  return Object.fromEntries(
    all
      .sort(([a, m], [b, n]) => n - m || (a < b ? -1 : 1))
      .slice(0, MAX_DEVICES),
  );
}
const entries = (value: unknown) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.entries(value as Record<string, unknown>).filter(([id]) =>
        LEVEL_ID.test(id),
      )
    : [];

/** The document as sent, checked field by field: what does not fit is left out. Null when it
 * is not a document at all. */
export function parseProgress(value: unknown): EndgameProgress | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const progress = emptyProgress();
  progress.practised = practisedIds(raw.practised);
  for (const [id, level] of entries(raw.levels).slice(0, MAX_LEVELS)) {
    const { s, f, t, p } = (level ?? {}) as Partial<LevelProgress>;
    if (!isStars(s) || !isStars(f) || !isTime(t)) continue;
    const passes: Record<string, number> = {};
    if (p && typeof p === 'object')
      for (const [device, n] of Object.entries(p))
        if (DEVICE_ID.test(device) && isCount(n)) passes[device] = n;
    progress.levels[id] = { s, f, t, p: capDevices(passes) };
  }
  for (const [id, liked] of entries(raw.liked).slice(0, MAX_LEVELS)) {
    const { on, t } = (liked ?? {}) as Partial<LikedProgress>;
    if (typeof on === 'boolean' && isTime(t)) progress.liked[id] = { on, t };
  }
  for (const [id, cooling] of entries(raw.cooling).slice(0, MAX_LEVELS)) {
    const { s, l, t } = (cooling ?? {}) as Partial<CoolingProgress>;
    if ((s === 1 || s === 2) && isTime(l) && l < 100 && isTime(t))
      progress.cooling[id] = { s, l, t };
  }
  const last = raw.last as { id?: unknown; t?: unknown } | null | undefined;
  if (last && typeof last.id === 'string' && LEVEL_ID.test(last.id))
    if (isTime(last.t)) progress.last = { id: last.id, t: last.t };
  return progress;
}

function mergeLevel(a: LevelProgress, b: LevelProgress): LevelProgress {
  const first = a.t < b.t || (a.t === b.t && a.f <= b.f) ? a : b;
  const p = { ...a.p };
  for (const [device, n] of Object.entries(b.p))
    p[device] = Math.max(p[device] ?? 0, n);
  return {
    s: Math.max(a.s, b.s) as ProgressStars,
    f: first.f,
    t: first.t,
    p: capDevices(p),
  };
}
// The later change wins; at the same instant `tie` decides, so either order gives one result.
function later<T extends { t: number }>(
  a: T | undefined,
  b: T | undefined,
  tie: (a: T, b: T) => T,
) {
  if (!a || !b) return (a ?? b) as T;
  return a.t === b.t ? tie(a, b) : a.t > b.t ? a : b;
}
function mergeRecords<T>(
  a: Record<string, T>,
  b: Record<string, T>,
  merge: (a: T | undefined, b: T | undefined) => T,
) {
  const out: Record<string, T> = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)]))
    out[id] = merge(a[id], b[id]);
  return out;
}

export function mergeProgress(
  a: EndgameProgress,
  b: EndgameProgress,
): EndgameProgress {
  return {
    practised: practisedIds([...a.practised, ...b.practised]),
    levels: mergeRecords(a.levels, b.levels, (x, y) =>
      x && y ? mergeLevel(x, y) : (x ?? y)!,
    ),
    liked: mergeRecords(a.liked, b.liked, (x, y) =>
      later(x, y, (x) => (x.on ? x : y!)),
    ),
    cooling: mergeRecords(a.cooling, b.cooling, (x, y) =>
      later(x, y, (x, y) =>
        x.l !== y.l ? (x.l < y.l ? x : y) : x.s <= y.s ? x : y,
      ),
    ),
    last:
      later(a.last ?? undefined, b.last ?? undefined, (x, y) =>
        x.id <= y.id ? x : y,
      ) ?? null,
  };
}

/** Passes of a level, every device's together. */
export const passCount = (level: LevelProgress) =>
  Object.values(level.p).reduce((sum, n) => sum + n, 0);

/** The same document written the same way, to tell whether a merge changed anything. */
export function progressKey(progress: EndgameProgress): string {
  const sorted = <T>(record: Record<string, T>) =>
    Object.fromEntries(
      Object.keys(record)
        .sort()
        .map((id) => [id, record[id]]),
    );
  return JSON.stringify({
    practised: practisedIds(progress.practised),
    levels: sorted(
      Object.fromEntries(
        Object.entries(progress.levels).map(([id, l]) => [
          id,
          { ...l, p: sorted(l.p) },
        ]),
      ),
    ),
    liked: sorted(progress.liked),
    cooling: sorted(progress.cooling),
    last: progress.last,
  });
}
