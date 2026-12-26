import {
  emptyProgress,
  newDevice,
  parseProgress,
  passCount,
  practisedIds,
  type EndgameProgress,
  type LikedProgress,
} from './endgame-progress';
import type { ArchivedGame } from './archive';
import { RETIRED } from './endgames-retired';
import type { PatternId } from './patterns';
import type { Side } from './xiangqi';

/** The two parts of 残局练习: short mates to learn the patterns on (`basic`, from the MIT
 * xiangqi-lan project) and the won compositions of the Ming and Qing manuals (`classic`,
 * gathered by the GPL-3.0 canju12 project; the positions themselves are centuries old). */
export type EndgameSet = 'basic' | 'classic';
/** The manual a classic composition comes from, when the source names it. */
export type EndgameBook = 'shiqing' | 'mengru';

/** One 残局练习 puzzle: red to move, a win within `mate` moves against the AI's best defence.
 * `solution` is the engine's main line, both sides' moves as engine squares; `name` is the
 * title the source gives it (Chinese); `pattern` names the classic mate it ends in, when it
 * is one; `number` is its place in the library, from 1. Every entry is checked by
 * `tests/endgames.test.ts`: our own rules end the line in a win, and the engine finds that
 * mate and no shorter one. */
export type Endgame = {
  id: string;
  fen: string;
  mate: number;
  solution: string[];
  set: EndgameSet;
  name: string;
  book?: EndgameBook;
  pattern?: PatternId;
  number: number;
};
/** An entry as `endgames.json` stores it: the solution as one string. */
export type StoredEndgame = Omit<Endgame, 'solution' | 'number'> & {
  solution: string;
};

export const ENDGAME_SETS: readonly EndgameSet[] = ['basic', 'classic'];
/** Every puzzle starts with red to move. */
export const ENDGAME_SIDE: Side = 'red';

/** The library in its order, the basic set first, each set easiest first. */
export function readEndgames(stored: readonly StoredEndgame[]): Endgame[] {
  return stored.map((puzzle, i) => ({
    ...puzzle,
    solution: puzzle.solution.split(' '),
    number: i + 1,
  }));
}
// The library is a static file of its own, fetched the first time a page asks for it.
let library: Promise<readonly Endgame[]> | null = null;
let loaded: readonly Endgame[] | null = null;
export function loadEndgames(): Promise<readonly Endgame[]> {
  library ??= import('./endgames.json').then(
    (data) => (loaded = readEndgames(data.default as StoredEndgame[])),
  );
  return library;
}
/** The library once it has arrived, so a screen opened later draws it at once. */
export const loadedEndgames = () => loaded;
/** The level an id stands for now: itself, or for a retired one the level in its place. */
export const levelId = (id: string) => RETIRED[id] ?? id;
export const findEndgame = (list: readonly Endgame[], id: string | null) =>
  id === null
    ? null
    : (list.find((puzzle) => puzzle.id === levelId(id)) ?? null);

/** The saved games that are not levels, for 最近对局. A finished level was saved there as a game
 * until the change of 2026-12-23 was deployed. Those stay stored, and are known by their start: a level's id is the hash
 * of its position, a retired one's too. When the library cannot be had, all are shown as before. */
export async function withoutLevels(
  games: ArchivedGame[],
  load = loadEndgames,
): Promise<ArchivedGame[]> {
  const starts = new Set(
    games.flatMap((game) => (levelLike(game) ? [game.startFen!] : [])),
  );
  if (!starts.size) return games;
  try {
    const known = new Set([
      ...(await load()).map((puzzle) => puzzle.id),
      ...Object.keys(RETIRED),
    ]);
    const levels = new Set<string>();
    for (const fen of starts) {
      const hash = await positionHash(fen);
      if (known.has(`b-${hash}`) || known.has(`c-${hash}`)) levels.add(fen);
    }
    return games.filter(
      (game) => !levelLike(game) || !levels.has(game.startFen!),
    );
  } catch {
    return games;
  }
}
/** Later than the last day the site could still have saved a level. From then on a game that
 * starts like one is the player's own, from 摆棋 or 棋局工坊. One of those dated earlier cannot
 * be told from a level, and is left out with them. */
const LEVELS_SAVED_BEFORE = '2027-01-01';
const levelLike = ({ mode, startFen, viewerSide, date }: ArchivedGame) =>
  !!startFen &&
  date < LEVELS_SAVED_BEFORE &&
  viewerSide === ENDGAME_SIDE &&
  mode.kind === 'ai' &&
  mode.level === 'grandmaster';
/** The part of a level's id after its set: the pieces and the side to move. */
async function positionHash(fen: string) {
  const position = fen.split(' ', 2).join(' ');
  const digest = await crypto.subtle.digest(
    'SHA-1',
    new TextEncoder().encode(position),
  );
  return [...new Uint8Array(digest, 0, 3)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** Where a puzzle stands: `played` moves of the solver so far, the game's result, and the
 * side to move. Once the solver's moves run out without a win, the defence has the last word
 * (`reply`): its answer, often the mate the solver had to keep it from, before the level is
 * failed. */
export type EndgameState = 'playing' | 'reply' | 'solved' | 'failed';
export function endgameState(
  puzzle: Pick<Endgame, 'mate'>,
  played: number,
  result: { winner: Side | 'draw' } | null,
  turn: Side = ENDGAME_SIDE,
): EndgameState {
  if (result)
    return result.winner === ENDGAME_SIDE
      ? played <= puzzle.mate
        ? 'solved'
        : 'failed'
      : 'failed';
  if (played < puzzle.mate) return 'playing';
  return turn === ENDGAME_SIDE ? 'failed' : 'reply';
}

// Solved puzzles are remembered on this device, and on the account when signed in
// (`localProgress`).
export const SOLVED_KEY = 'chuhan-endgames-solved';
export function readSolved(
  storage: Pick<Storage, 'getItem'> | null,
): Set<string> {
  try {
    const value: unknown = JSON.parse(storage?.getItem(SOLVED_KEY) ?? '[]');
    return new Set(
      Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [],
    );
  } catch {
    return new Set();
  }
}
export function saveSolved(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  id: string,
) {
  try {
    const solved = readSolved(storage);
    solved.add(id);
    storage?.setItem(SOLVED_KEY, JSON.stringify([...solved]));
  } catch {
    /* Storage may be full or blocked; the puzzle still counts on screen. */
  }
}

// The level to go on with, for the lobby's 继续: the last one opened, or the one after it
// once it is passed. Kept like the stars.
export const LAST_KEY = 'chuhan-endgames-last';
export function readLast(storage: Pick<Storage, 'getItem'> | null) {
  try {
    return storage?.getItem(LAST_KEY) || null;
  } catch {
    return null;
  }
}
export function saveLast(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  id: string,
  now = Date.now(),
) {
  try {
    storage?.setItem(LAST_KEY, id);
  } catch {
    /* The lobby then opens the map, as before. */
  }
  touch(storage, (meta) => (meta.last = now));
}

/** 残局闯关: the library as chapters on two tracks, each played in order. The basic set has a
 * chapter for each length of mate; the classic set too, its few short ones (mate in 3 or
 * less, `upTo`) together. */
export type EndgameChapter = {
  id: string;
  set: EndgameSet;
  mate: number;
  upTo: boolean;
  puzzles: readonly Endgame[];
};
const SHORT_CLASSIC = 3;
export function endgameChapters(list: readonly Endgame[]): EndgameChapter[] {
  const chapters: EndgameChapter[] = [];
  for (const puzzle of list) {
    const upTo = puzzle.set === 'classic' && puzzle.mate <= SHORT_CLASSIC;
    const mate = upTo ? SHORT_CLASSIC : puzzle.mate;
    const id = `${puzzle.set}-${mate}`;
    let chapter = chapters.find((c) => c.id === id);
    if (!chapter) {
      chapter = { id, set: puzzle.set, mate, upTo, puzzles: [] };
      chapters.push(chapter);
    }
    (chapter.puzzles as Endgame[]).push(puzzle);
  }
  return chapters;
}
export const chapterOf = (chapters: readonly EndgameChapter[], id: string) =>
  chapters.find((c) => c.puzzles.some((p) => p.id === id)) ?? null;

/** Chapter and level numbering restart on each track. */
export function levelPlace(library: readonly Endgame[], puzzle: Endgame) {
  const chapters = endgameChapters(library).filter((c) => c.set === puzzle.set);
  const chapter = chapterOf(chapters, puzzle.id);
  return chapter
    ? {
        chapter: chapters.indexOf(chapter) + 1,
        n: chapter.puzzles.findIndex((p) => p.id === puzzle.id) + 1,
      }
    : null;
}

/** Stars for a solved puzzle: three on your own, two with a hint, one after the answer.
 * Taking a move back costs nothing. */
export type Stars = 1 | 2 | 3;
export function starsFor(help: { hint: boolean; answer: boolean }): Stars {
  return help.answer ? 1 : help.hint ? 2 : 3;
}

/** Previously passed levels stay playable. Only an unbroken run of passes opens a
 * new level. An isolated pass in an older save cannot open the one after it. */
export function isOpen(
  list: readonly Endgame[],
  passed: ReadonlyMap<string, Stars>,
  id: string,
): boolean {
  const at = list.findIndex((puzzle) => puzzle.id === id);
  if (at < 0) return false;
  if (passed.has(id)) return true;
  for (let i = at - 1; i >= 0 && list[i].set === list[at].set; i--)
    if (!passed.has(list[i].id)) return false;
  return true;
}

// Practice lights its own node. Replaying it from the map before the track
// reaches it stays in practice, even after repeated wins.
export const PRACTISED_KEY = 'chuhan-endgames-practised';
export function readPractised(
  storage: Pick<Storage, 'getItem'> | null,
  device = syncDevice(storage),
) {
  // Older tabs clear SYNC_KEY on sign-out but do not know PRACTISED_KEY.
  // Their next user must never inherit or upload the previous user's marks.
  const saved = readObject(storage, PRACTISED_KEY);
  return new Set<string>(
    device && saved.device === device ? practisedIds(saved.ids) : [],
  );
}
export function savePractised(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  id: string,
) {
  if (!storage) return false;
  const device = deviceOf(storage, readMeta(storage));
  const ids = readPractised(storage, device);
  if (ids.has(id)) return true;
  writeObject(storage, PRACTISED_KEY, {
    device,
    ids: practisedIds([...ids, id]),
  });
  return readPractised(storage).has(id);
}
/** Where a track goes on: its first open level not yet passed, else its last. */
export function currentLevel(
  list: readonly Endgame[],
  passed: ReadonlyMap<string, Stars>,
  set: EndgameSet = 'basic',
): Endgame | null {
  const track = list.filter((puzzle) => puzzle.set === set);
  return (
    track.find((p) => !passed.has(p.id) && isOpen(list, passed, p.id)) ??
    track.at(-1) ??
    null
  );
}
/** The level after `id` on its track, or null after the last. */
export function nextLevel(
  list: readonly Endgame[],
  id: string,
): Endgame | null {
  const at = list.findIndex((puzzle) => puzzle.id === id);
  const next = list[at + 1];
  return at >= 0 && next && next.set === list[at].set ? next : null;
}

// Passes this tab could not store (a blocked or full browser store). The tab
// keeps them, for the level that played them and for the map it returns to.
const unsavedPasses = new Map<string, Stars>();
export function keepUnsaved(id: string, stars: Stars) {
  if ((unsavedPasses.get(id) ?? 0) < stars) unsavedPasses.set(id, stars);
  return new Map(unsavedPasses);
}
export function unsavedStars(): ReadonlyMap<string, Stars> {
  return new Map(unsavedPasses);
}

// The best stars of each passed level, kept like the solved list. A level in
// the solved list without stars was solved before stars were given: it counts as three.
export const STARS_KEY = 'chuhan-endgames-stars';
export function readStars(
  storage: Pick<Storage, 'getItem'> | null,
  unsaved?: ReadonlyMap<string, Stars>,
): Map<string, Stars> {
  const stars = new Map<string, Stars>();
  for (const id of readSolved(storage)) stars.set(id, 3);
  try {
    const value: unknown = JSON.parse(storage?.getItem(STARS_KEY) ?? '{}');
    if (value && typeof value === 'object' && !Array.isArray(value))
      for (const [id, n] of Object.entries(value))
        if (n === 1 || n === 2 || n === 3) stars.set(id, n);
  } catch {
    /* Unreadable: the solved list alone. */
  }
  // A blocked or full browser store should not break a run in this tab.
  unsaved?.forEach((n, id) => {
    if ((stars.get(id) ?? 0) < n) stars.set(id, n);
  });
  // A retired level is no longer there to count.
  for (const id of stars.keys()) if (id in RETIRED) stars.delete(id);
  return stars;
}
export function saveStars(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  id: string,
  stars: Stars,
) {
  // Read before it joins the solved list, which would count it as three.
  const all = readStars(storage);
  all.set(id, Math.max(all.get(id) ?? 0, stars) as Stars);
  try {
    storage?.setItem(STARS_KEY, JSON.stringify(Object.fromEntries(all)));
  } catch {
    /* As with the solved list: the level still counts on screen. */
  }
  saveSolved(storage, id);
}
/** Levels passed and stars earned, for the lobby and the map. */
export function starTotals(stars: ReadonlyMap<string, Stars>) {
  let total = 0;
  for (const n of stars.values()) total += n;
  return { passed: stars.size, stars: total };
}

// What this device remembers of each passed level beside its best stars: the stars of the
// first pass and how many times it was passed. A level passed before this was kept has no
// record; it shows its best stars alone.
export type LevelRecord = { first: Stars; passes: number };
export const RECORD_KEY = 'chuhan-endgames-record';
// Help seen on a level is remembered until COOL_LEVELS other levels are passed: until then a
// pass there earns no more than that help allows (2 after 提示, 1 after 答案), so the answer
// cannot be replayed from memory straight away for three stars.
export type Cooling = { stars: 1 | 2; left: number };
export const COOLING_KEY = 'chuhan-endgames-help';
export const COOL_LEVELS = 3;

function readObject(storage: Pick<Storage, 'getItem'> | null, key: string) {
  try {
    const value: unknown = JSON.parse(storage?.getItem(key) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
function writeObject(
  storage: Pick<Storage, 'setItem'> | null,
  key: string,
  value: unknown,
) {
  try {
    storage?.setItem(key, JSON.stringify(value));
  } catch {
    /* Full or blocked: the screen still shows it until the page closes. */
  }
}
const isStars = (n: unknown): n is Stars => n === 1 || n === 2 || n === 3;

export function readRecords(
  storage: Pick<Storage, 'getItem'> | null,
): Map<string, LevelRecord> {
  const records = new Map<string, LevelRecord>();
  for (const [id, r] of Object.entries(readObject(storage, RECORD_KEY))) {
    const { first, passes } = (r ?? {}) as Partial<LevelRecord>;
    if (isStars(first) && typeof passes === 'number' && passes > 0)
      records.set(id, { first, passes });
  }
  return records;
}
export function readCooling(
  storage: Pick<Storage, 'getItem'> | null,
): Map<string, Cooling> {
  const cooling = new Map<string, Cooling>();
  for (const [id, c] of Object.entries(readObject(storage, COOLING_KEY))) {
    const { stars, left } = (c ?? {}) as Partial<Cooling>;
    if ((stars === 1 || stars === 2) && typeof left === 'number' && left > 0)
      cooling.set(id, { stars, left });
  }
  return cooling;
}
/** The most a pass of `id` can earn now. */
export const starCap = (cooling: ReadonlyMap<string, Cooling>, id: string) =>
  (cooling.get(id)?.stars ?? 3) as Stars;
/** 提示 (2) or 答案 (1) used on `id`: its cap holds until COOL_LEVELS other levels are passed. */
export function saveHelp(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  id: string,
  stars: 1 | 2,
  now = Date.now(),
) {
  const cooling = readCooling(storage);
  cooling.set(id, {
    stars: Math.min(cooling.get(id)?.stars ?? 3, stars) as 1 | 2,
    left: COOL_LEVELS,
  });
  writeObject(storage, COOLING_KEY, Object.fromEntries(cooling));
  touch(storage, (meta) => (meta.cooling[id] = now));
}
/** A pass of `id` with `stars`: its best stars, its record, and one level nearer for every
 * other level cooling down. Returns the record as it was before, and as it is now. */
export function savePass(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  id: string,
  stars: Stars,
  now = Date.now(),
) {
  const best = readStars(storage).get(id) ?? null;
  const records = readRecords(storage);
  const before = records.get(id) ?? null;
  const after: LevelRecord = {
    first: before?.first ?? best ?? stars,
    passes: (before?.passes ?? (best ? 1 : 0)) + 1,
  };
  records.set(id, after);
  writeObject(storage, RECORD_KEY, Object.fromEntries(records));
  const cooling = readCooling(storage);
  const cooled: string[] = [];
  for (const [other, c] of cooling)
    if (other !== id) {
      if (c.left > 1) cooling.set(other, { ...c, left: c.left - 1 });
      else cooling.delete(other);
      cooled.push(other);
    }
  writeObject(storage, COOLING_KEY, Object.fromEntries(cooling));
  saveStars(storage, id, stars);
  touch(storage, (meta) => {
    if (!before && !best) meta.first[id] = now;
    for (const other of cooled) meta.cooling[other] = now;
  });
  return { best, record: after };
}

// The levels marked with a heart, oldest first; kept like the stars.
export const LIKED_KEY = 'chuhan-endgames-liked';
export function readLiked(storage: Pick<Storage, 'getItem'> | null): string[] {
  try {
    const value: unknown = JSON.parse(storage?.getItem(LIKED_KEY) ?? '[]');
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}
export function toggleLiked(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  id: string,
  now = Date.now(),
): string[] {
  const liked = readLiked(storage);
  const on = !liked.includes(id);
  const next = on ? [...liked, id] : liked.filter((x) => x !== id);
  writeObject(storage, LIKED_KEY, next);
  touch(storage, (meta) => (meta.liked[id] = { on, t: now }));
  return next;
}

// What syncing with the account needs beside the keys above (`lib/endgame-progress.ts`): this
// device's name, when each change was made, and the account's copy as last received, whose other
// devices' passes are not this device's to send.
export const SYNC_KEY = 'chuhan-endgames-sync';
function deviceName(value: unknown) {
  return typeof value === 'string' && /^[0-9a-z]{8,16}$/.test(value)
    ? value
    : '';
}
export function syncDevice(storage: Pick<Storage, 'getItem'> | null) {
  return deviceName(readObject(storage, SYNC_KEY).device);
}
type SyncMeta = {
  device: string;
  first: Record<string, number>;
  liked: Record<string, LikedProgress>;
  cooling: Record<string, number>;
  last: number;
  account: EndgameProgress | null;
};
const times = (value: unknown) =>
  Object.fromEntries(
    Object.entries(value && typeof value === 'object' ? value : {}).filter(
      ([, t]) => typeof t === 'number' && Number.isSafeInteger(t) && t >= 0,
    ),
  ) as Record<string, number>;
function readMeta(storage: Pick<Storage, 'getItem'> | null): SyncMeta {
  const raw = readObject(storage, SYNC_KEY);
  const liked: Record<string, LikedProgress> = {};
  for (const [id, l] of Object.entries(
    raw.liked && typeof raw.liked === 'object' ? raw.liked : {},
  )) {
    const { on, t } = (l ?? {}) as Partial<LikedProgress>;
    if (typeof on === 'boolean' && typeof t === 'number') liked[id] = { on, t };
  }
  return {
    device: deviceName(raw.device),
    first: times(raw.first),
    liked,
    cooling: times(raw.cooling),
    last: typeof raw.last === 'number' ? raw.last : 0,
    account: raw.account ? parseProgress(raw.account) : null,
  };
}
function writeMeta(storage: Pick<Storage, 'setItem'> | null, meta: SyncMeta) {
  writeObject(storage, SYNC_KEY, meta);
}
function touch(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  change: (meta: SyncMeta) => void,
) {
  if (!storage) return;
  const meta = readMeta(storage);
  change(meta);
  writeMeta(storage, meta);
}
/** This device's name for the account's pass counts, made the first time it is asked for. */
function deviceOf(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  meta: SyncMeta,
) {
  if (!meta.device) {
    meta.device = newDevice();
    writeMeta(storage, meta);
  }
  return meta.device;
}

/** This device's progress as a document to merge with the account's. Its passes are this
 * device's own: those it has counted beyond what the account's other devices made. */
export function localProgress(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
): EndgameProgress {
  const meta = readMeta(storage);
  const device = deviceOf(storage, meta);
  const records = readRecords(storage);
  const progress = emptyProgress();
  progress.practised = [...readPractised(storage, device)];
  for (const [id, s] of readStars(storage)) {
    const record = records.get(id);
    let others = 0;
    for (const [d, n] of Object.entries(meta.account?.levels[id]?.p ?? {}))
      if (d !== device) others += n;
    const own = (record?.passes ?? 1) - others;
    progress.levels[id] = {
      s,
      f: record?.first ?? s,
      t: meta.first[id] ?? 0,
      p: own > 0 ? { [device]: own } : {},
    };
  }
  // A heart given before the times were kept counts as older than any change since, in order.
  readLiked(storage).forEach((id, i) => {
    const known = meta.liked[id];
    progress.liked[id] = known?.on ? known : { on: true, t: i + 1 };
  });
  for (const [id, l] of Object.entries(meta.liked))
    if (!l.on && !progress.liked[id]) progress.liked[id] = l;
  const cooling = readCooling(storage);
  for (const [id, c] of cooling)
    progress.cooling[id] = { s: c.stars, l: c.left, t: meta.cooling[id] ?? 0 };
  for (const [id, t] of Object.entries(meta.cooling))
    if (!cooling.has(id)) progress.cooling[id] = { s: 1, l: 0, t };
  const last = readLast(storage);
  if (last) progress.last = { id: last, t: meta.last };
  return progress;
}

/** Writes a merged document back to this device's keys; `account` is the account's copy as just
 * received. A cool-down over for a month is forgotten. */
export function applyProgress(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  progress: EndgameProgress,
  account: EndgameProgress,
  now = Date.now(),
) {
  if (!storage) return;
  const meta = readMeta(storage);
  deviceOf(storage, meta);
  const stars: Record<string, Stars> = {};
  const records: Record<string, LevelRecord> = {};
  meta.first = {};
  for (const [id, level] of Object.entries(progress.levels)) {
    stars[id] = level.s;
    records[id] = { first: level.f, passes: Math.max(1, passCount(level)) };
    if (level.t) meta.first[id] = level.t;
  }
  writeObject(storage, STARS_KEY, stars);
  writeObject(storage, PRACTISED_KEY, {
    device: meta.device,
    ids: progress.practised,
  });
  writeObject(storage, RECORD_KEY, records);
  const solved = readSolved(storage);
  for (const id of Object.keys(stars)) solved.add(id);
  writeObject(storage, SOLVED_KEY, [...solved]);
  meta.liked = progress.liked;
  writeObject(
    storage,
    LIKED_KEY,
    Object.entries(progress.liked)
      .filter(([, l]) => l.on)
      .sort(([, a], [, b]) => a.t - b.t)
      .map(([id]) => id),
  );
  const cooling: Record<string, Cooling> = {};
  meta.cooling = {};
  for (const [id, c] of Object.entries(progress.cooling)) {
    if (c.l > 0) cooling[id] = { stars: c.s, left: c.l };
    if (c.l > 0 || now - c.t < 30 * 86400000) meta.cooling[id] = c.t;
  }
  writeObject(storage, COOLING_KEY, cooling);
  if (progress.last) {
    try {
      storage.setItem(LAST_KEY, progress.last.id);
    } catch {}
    meta.last = progress.last.t;
  }
  meta.account = account;
  writeMeta(storage, meta);
}

// The try being played: the level, both sides' moves and the help it has had. A phone puts a
// page away while its app is out of sight and loads it again on the way back; the level then
// goes on from here instead of from its first position (`leftAttempt` in
// components/ai-game.tsx). Only this browser keeps it, and only the newest one.
export const ATTEMPT_KEY = 'chuhan-endgames-attempt';
export type LevelAttempt = {
  id: string;
  /** Every move so far as its two squares, red's and the AI's alike. */
  moves: [number, number][];
  hint: boolean;
  answer: boolean;
  /** Its pass is in the level's record, which one try adds to once (`savePass`). */
  counted: boolean;
  /** The try's own id, which its analysis is kept under. */
  game: string;
  /** `trainingSession` as it was: a try is not handed past a sign-out. */
  session: string | null;
};
export function saveAttempt(
  storage: Pick<Storage, 'setItem'> | null,
  attempt: LevelAttempt,
) {
  writeObject(storage, ATTEMPT_KEY, attempt);
}
const isSquare = (n: unknown) =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 90;
/** The try left on level `id` in this `session`, if that is the one kept. */
export function readAttempt(
  storage: Pick<Storage, 'getItem'> | null,
  id: string,
  session: string | null,
): LevelAttempt | null {
  const raw = readObject(storage, ATTEMPT_KEY);
  const moves: unknown = raw.moves;
  if (
    raw.id !== id ||
    (raw.session ?? null) !== session ||
    typeof raw.game !== 'string' ||
    !/^[\w-]{1,64}$/.test(raw.game) ||
    !Array.isArray(moves) ||
    moves.length > 400 ||
    !moves.every(
      (move) =>
        Array.isArray(move) && move.length === 2 && move.every(isSquare),
    )
  )
    return null;
  return {
    id,
    moves: moves as [number, number][],
    hint: raw.hint === true,
    answer: raw.answer === true,
    counted: raw.counted === true,
    game: raw.game,
    session,
  };
}

/** Signing out: the progress, which the account keeps, leaves this browser, so whoever signs in
 * here next neither sees it nor gets it merged into their own account. */
export function forgetEndgameProgress(
  storage: Pick<Storage, 'removeItem'> | null,
) {
  for (const key of [
    STARS_KEY,
    PRACTISED_KEY,
    SOLVED_KEY,
    RECORD_KEY,
    COOLING_KEY,
    LIKED_KEY,
    LAST_KEY,
    ATTEMPT_KEY,
    SYNC_KEY,
  ])
    try {
      storage?.removeItem(key);
    } catch {}
}
