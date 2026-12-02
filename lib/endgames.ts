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
export function loadEndgames(): Promise<readonly Endgame[]> {
  library ??= import('./endgames.json').then((data) =>
    readEndgames(data.default as StoredEndgame[]),
  );
  return library;
}
/** The level an id stands for now: itself, or for a retired one the level in its place. */
export const levelId = (id: string) => RETIRED[id] ?? id;
export const findEndgame = (list: readonly Endgame[], id: string | null) =>
  id === null
    ? null
    : (list.find((puzzle) => puzzle.id === levelId(id)) ?? null);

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

// Solved puzzles are remembered on this device only, a convenience: losing them loses nothing.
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
// once it is passed. On this device only, like the stars.
export const LAST_KEY = 'chuhan-endgames-last';
export function readLast(storage: Pick<Storage, 'getItem'> | null) {
  try {
    return storage?.getItem(LAST_KEY) || null;
  } catch {
    return null;
  }
}
export function saveLast(storage: Pick<Storage, 'setItem'> | null, id: string) {
  try {
    storage?.setItem(LAST_KEY, id);
  } catch {
    /* The lobby then opens the map, as before. */
  }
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

/** Stars for a solved puzzle: three on your own, two with a hint, one after the answer.
 * Taking a move back costs nothing. */
export type Stars = 1 | 2 | 3;
export function starsFor(help: { hint: boolean; answer: boolean }): Stars {
  return help.answer ? 1 : help.hint ? 2 : 3;
}

/** A level is open when it is the first of its track or the one before it is passed; a
 * passed level stays open, so one solved before the levels were locked is never shut. */
export function isOpen(
  list: readonly Endgame[],
  passed: ReadonlyMap<string, Stars>,
  id: string,
): boolean {
  const at = list.findIndex((puzzle) => puzzle.id === id);
  if (at < 0) return false;
  if (passed.has(id) || at === 0) return true;
  const before = list[at - 1];
  return before.set !== list[at].set || passed.has(before.id);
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

// The best stars of each passed level, on this device only like the solved list. A level in
// the solved list without stars was solved before stars were given: it counts as three.
export const STARS_KEY = 'chuhan-endgames-stars';
export function readStars(
  storage: Pick<Storage, 'getItem'> | null,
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
) {
  const cooling = readCooling(storage);
  cooling.set(id, {
    stars: Math.min(cooling.get(id)?.stars ?? 3, stars) as 1 | 2,
    left: COOL_LEVELS,
  });
  writeObject(storage, COOLING_KEY, Object.fromEntries(cooling));
}
/** A pass of `id` with `stars`: its best stars, its record, and one level nearer for every
 * other level cooling down. Returns the record as it was before, and as it is now. */
export function savePass(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  id: string,
  stars: Stars,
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
  for (const [other, c] of cooling)
    if (other !== id)
      if (c.left > 1) cooling.set(other, { ...c, left: c.left - 1 });
      else cooling.delete(other);
  writeObject(storage, COOLING_KEY, Object.fromEntries(cooling));
  saveStars(storage, id, stars);
  return { best, record: after };
}

// The levels marked with a heart, oldest first; this device only, like the stars.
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
): string[] {
  const liked = readLiked(storage);
  const next = liked.includes(id)
    ? liked.filter((x) => x !== id)
    : [...liked, id];
  writeObject(storage, LIKED_KEY, next);
  return next;
}
