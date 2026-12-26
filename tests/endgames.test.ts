import assert from 'node:assert/strict';
import { engineMove } from '../lib/ai-game';
import {
  emptyProgress,
  mergeProgress,
  passCount,
  parseProgress,
  progressKey,
  type EndgameProgress,
} from '../lib/endgame-progress';
import {
  ENDGAME_SETS,
  chapterOf,
  currentLevel,
  endgameChapters,
  endgameState,
  forgetEndgameProgress,
  ATTEMPT_KEY,
  readAttempt,
  saveAttempt,
  findEndgame,
  isOpen,
  levelId,
  levelPlace,
  loadEndgames,
  nextLevel,
  readSolved,
  readLast,
  readStars,
  readCooling,
  readLiked,
  readPractised,
  savePractised,
  SYNC_KEY,
  readRecords,
  saveSolved,
  saveHelp,
  saveLast,
  savePass,
  saveStars,
  starCap,
  starsFor,
  toggleLiked,
  COOL_LEVELS,
  starTotals,
  applyProgress,
  localProgress,
  withoutLevels,
  type Endgame,
  type Stars,
} from '../lib/endgames';
import type { ArchivedGame } from '../lib/archive';
import { matePattern } from '../lib/patterns';
import { boardFen, parseFen } from '../lib/position';
import { REASON } from '../lib/tokens';
import { RETIRED } from '../lib/endgames-retired';
import {
  inCheck,
  legalMove,
  moveBoard,
  opposite,
  outcome,
  type Side,
} from '../lib/xiangqi';
import { startEngine } from './engine-harness';

// Every puzzle is checked by our own rules: the solution is legal, red wins at its end (mate,
// or 困毙 in a few classic compositions) after exactly the stated number of red moves, and
// the named pattern is the one the board recognises. The engine then confirms the forced
// mate in that many moves, for a spread of puzzles or, with `--all`, for every one.
const ENDGAMES = await loadEndgames();
assert(ENDGAMES.length >= 500, `${ENDGAMES.length} puzzles`);
assert.equal(new Set(ENDGAMES.map((p) => p.id)).size, ENDGAMES.length);
assert.equal(new Set(ENDGAMES.map((p) => p.fen)).size, ENDGAMES.length);
for (let i = 1; i < ENDGAMES.length; i++) {
  const [before, puzzle] = [ENDGAMES[i - 1], ENDGAMES[i]];
  const sets =
    ENDGAME_SETS.indexOf(before.set) - ENDGAME_SETS.indexOf(puzzle.set);
  assert(
    sets < 0 || (sets === 0 && before.mate <= puzzle.mate),
    'easiest first',
  );
  assert.equal(puzzle.number, i + 1);
}
for (const set of ENDGAME_SETS)
  assert(
    ENDGAMES.some((puzzle) => puzzle.set === set),
    set,
  );
// Levels used to be saved in 最近对局. Each is told from a game by its start, a retired one's
// included; a position of the player's own against the same AI, a drawn-up opening and a game
// between friends stay, and so does everything when the library cannot be had.
{
  const saved = (startFen?: string, more: Partial<ArchivedGame> = {}) =>
    ({
      id: `${startFen}`,
      mode: { kind: 'ai', level: 'grandmaster' },
      viewerSide: 'red',
      date: '2026-12-01T08:00:00.000Z',
      ...(startFen ? { startFen } : {}),
      ...more,
    }) as ArchivedGame;
  const start = (fen: string) => {
    const { board, turn } = parseFen(fen);
    return boardFen(board, turn);
  };
  const levels = ENDGAMES.map(({ fen }) => saved(start(fen)));
  levels.push(saved(start('4k4/9/9/9/9/9/9/R8/4C4/3K5 w')));
  const [level] = ENDGAMES;
  const games = [
    saved(),
    saved(start('4k4/9/9/9/9/9/9/R8/3C5/3K5 w')),
    saved(start(level.fen), { mode: { kind: 'friend' } }),
    saved(start(level.fen), { mode: { kind: 'ai', level: 'easy' } }),
    saved(start(level.fen), { viewerSide: 'black' }),
    // Set up by the player, since levels stopped being saved.
    saved(start(level.fen), { date: '2027-01-02T08:00:00.000Z' }),
  ];
  assert.deepEqual(await withoutLevels([...levels, ...games]), games);
  assert.deepEqual(
    await withoutLevels([levels[0], games[0]], () =>
      Promise.reject(new Error('offline')),
    ),
    [levels[0], games[0]],
  );
  // Without a likely one, the library is not even asked for.
  assert.deepEqual(
    await withoutLevels(games.slice(0, 1), () => assert.fail()),
    games.slice(0, 1),
  );
}
// Every level shows its name on the map, so no two in a part share one (2026-12-05: the basic
// set's numbers renumbered in order, the classic set's repeated titles numbered).
for (const set of ENDGAME_SETS) {
  const names = ENDGAMES.filter((puzzle) => puzzle.set === set).map(
    (p) => p.name,
  );
  const repeated = names.filter((name, i) => names.indexOf(name) !== i);
  assert.deepEqual(repeated, [], `${set}: names used twice`);
  // One way of telling namesakes apart, ·一 ·二 (no -10, （二） or ②, as the sources had).
  const odd = names.filter(
    (name) => !/^\p{Script=Han}+(·[一二三四五六七八九十]+)?$/u.test(name),
  );
  assert.deepEqual(odd, [], `${set}: names written another way`);
}

for (const puzzle of ENDGAMES) {
  const start = parseFen(puzzle.fen);
  assert.equal(start.turn, 'red', puzzle.id);
  assert.equal(boardFen(start.board, start.turn).split(' - ')[0], puzzle.fen);
  assert(puzzle.name, puzzle.id);
  assert.equal(puzzle.book === undefined || puzzle.set === 'classic', true);
  assert.equal(puzzle.solution.length, 2 * puzzle.mate - 1, puzzle.id);
  let { board } = start,
    turn: Side = start.turn;
  for (const token of puzzle.solution) {
    const move = engineMove(token);
    assert(
      move && legalMove(board, move.from, move.to, turn),
      `${puzzle.id} ${token}`,
    );
    board = moveBoard(board, move.from, move.to);
    turn = opposite(turn);
  }
  const result = outcome(board, turn, [], 0);
  assert.equal(result?.winner, 'red', puzzle.id);
  assert(
    result.reason === REASON.mate || result.reason === REASON.stalemate,
    puzzle.id,
  );
  assert.equal(matePattern(board, 'black')?.id, puzzle.pattern, puzzle.id);
}
assert.equal(findEndgame(ENDGAMES, ENDGAMES[3].id), ENDGAMES[3]);
assert.equal(findEndgame(ENDGAMES, 'm2-gone'), null);

// Solved within the moves allowed, failed past them or by any other result.
const two = { mate: 2 };
assert.equal(endgameState(two, 1, null), 'playing');
assert.equal(endgameState(two, 2, { winner: 'red' }), 'solved');
// Out of moves: the defence answers first, then the level is failed.
assert.equal(endgameState(two, 2, null, 'black'), 'reply');
assert.equal(endgameState(two, 2, null, 'red'), 'failed');
assert.equal(endgameState(two, 2, null), 'failed');
assert.equal(endgameState(two, 2, { winner: 'black' }, 'red'), 'failed');
assert.equal(endgameState(two, 1, null, 'black'), 'playing');
assert.equal(endgameState(two, 3, { winner: 'red' }), 'failed');
assert.equal(endgameState(two, 1, { winner: 'draw' }), 'failed');
const store = new Map<string, string>();
const storage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
};
saveSolved(storage, 'a');
saveSolved(storage, 'a');
saveSolved(storage, 'b');
assert.deepEqual([...readSolved(storage)], ['a', 'b']);
store.set('chuhan-endgames-solved', 'not json');
assert.equal(readSolved(storage).size, 0);
assert.equal(readSolved(null).size, 0);

// 残局闯关: every puzzle in exactly one chapter, in library order, each chapter one length of
// mate (the classic set's short ones together), the basic set's chapters first.
const chapters = endgameChapters(ENDGAMES);
assert.deepEqual(
  chapters.flatMap((c) => c.puzzles),
  [...ENDGAMES],
);
for (const c of chapters)
  for (const p of c.puzzles) {
    assert.equal(p.set, c.set);
    assert(c.upTo ? p.mate <= c.mate : p.mate === c.mate, p.id);
  }
assert.deepEqual(
  chapters.map((c) => c.id),
  [
    'basic-1',
    'basic-2',
    'basic-3',
    'basic-4',
    'classic-3',
    'classic-4',
    'classic-5',
    'classic-6',
    'classic-7',
    'classic-8',
    'classic-9',
    'classic-10',
  ],
);
assert.equal(chapterOf(chapters, ENDGAMES[0].id)?.id, 'basic-1');
assert.deepEqual(levelPlace(ENDGAMES, ENDGAMES[2]), { chapter: 1, n: 3 });
for (const [index, chapter] of chapters.entries()) {
  const track = chapters
    .slice(0, index + 1)
    .filter((c) => c.set === chapter.set);
  assert.deepEqual(levelPlace(ENDGAMES, chapter.puzzles[0]), {
    chapter: track.length,
    n: 1,
  });
}

// The mates in 2 keep one level for each way of winning: red's moves as piece, direction,
// capture and check, either way round, and the classic mate they end in.
const way = (puzzle: Endgame, mirror: boolean) => {
  let { board } = parseFen(puzzle.fen);
  const moves: string[] = [];
  for (const token of puzzle.solution) {
    const { from, to } = engineMove(token)!;
    const piece = board[from]!;
    const dx = Math.sign((to % 9) - (from % 9)) * (mirror ? -1 : 1);
    const dy = Math.sign(Math.floor(to / 9) - Math.floor(from / 9));
    const taken = board[to]?.kind ?? '-';
    board = moveBoard(board, from, to);
    if (piece.side === 'red')
      moves.push(
        `${piece.kind}${dx},${dy}${taken}${inCheck(board, 'black') ? '+' : ''}`,
      );
  }
  return `${moves.join(' ')}#${puzzle.pattern ?? ''}`;
};
const ways = new Map<string, string>();
for (const puzzle of chapters.find((c) => c.id === 'basic-2')!.puzzles) {
  const [a, b] = [way(puzzle, false), way(puzzle, true)];
  const key = a < b ? a : b;
  assert(!ways.has(key), `${puzzle.id} plays as ${ways.get(key)}`);
  ways.set(key, puzzle.id);
}
// A retired level is gone from the library, and the level in its place is in its chapter.
for (const [id, instead] of Object.entries(RETIRED)) {
  assert.equal(findEndgame(ENDGAMES, id)?.id, instead, id);
  assert.equal(levelId(id), instead);
  assert(!ENDGAMES.some((p) => p.id === id), id);
  assert.equal(chapterOf(chapters, instead)?.id, 'basic-2', id);
}
assert.equal(chapterOf(chapters, 'gone'), null);
assert.equal(starsFor({ hint: false, answer: false }), 3);
assert.equal(starsFor({ hint: true, answer: false }), 2);
assert.equal(starsFor({ hint: true, answer: true }), 1);
// Each track opens one level at a time from its first; a passed level never closes.
const firstClassic = ENDGAMES.find((p) => p.set === 'classic')!;
const none = new Map<string, Stars>();
assert(isOpen(ENDGAMES, none, ENDGAMES[0].id));
assert(!isOpen(ENDGAMES, none, ENDGAMES[1].id));
assert(isOpen(ENDGAMES, none, firstClassic.id));
assert(!isOpen(ENDGAMES, none, 'gone'));
assert.equal(currentLevel(ENDGAMES, none), ENDGAMES[0]);
assert.equal(currentLevel(ENDGAMES, none, 'classic'), firstClassic);
const some = new Map<string, Stars>([
  [ENDGAMES[0].id, 2],
  [ENDGAMES[5].id, 3],
]);
assert(isOpen(ENDGAMES, some, ENDGAMES[1].id));
assert(!isOpen(ENDGAMES, some, ENDGAMES[2].id));
assert(isOpen(ENDGAMES, some, ENDGAMES[5].id));
assert(!isOpen(ENDGAMES, some, ENDGAMES[6].id));
assert.equal(currentLevel(ENDGAMES, some), ENDGAMES[1]);
assert.equal(nextLevel(ENDGAMES, ENDGAMES[0].id), ENDGAMES[1]);
assert.equal(
  nextLevel(ENDGAMES, ENDGAMES[ENDGAMES.indexOf(firstClassic) - 1].id),
  null,
);
assert.equal(nextLevel(ENDGAMES, ENDGAMES.at(-1)!.id), null);
// Stars keep the best try; a puzzle solved before stars counts as three.
{
  store.clear();
  const target = ENDGAMES[6];
  assert.equal(target.pattern, 'horse-cannon');
  assert(!savePractised(null, target.id));
  assert(!savePractised(storage, 'bad'));
  for (let i = 0; i < 3; i++) {
    assert(savePractised(storage, target.id));
    assert.deepEqual([...readPractised(storage)], [target.id]);
    assert(!isOpen(ENDGAMES, readStars(storage), ENDGAMES[7].id));
    assert.equal(currentLevel(ENDGAMES, readStars(storage)), ENDGAMES[0]);
  }
  assert.deepEqual(localProgress(storage), {
    ...emptyProgress(),
    practised: [target.id],
  });
  for (const prior of ENDGAMES.slice(0, 6)) savePass(storage, prior.id, 3);
  assert.equal(currentLevel(ENDGAMES, readStars(storage)), target);
  assert(!isOpen(ENDGAMES, readStars(storage), ENDGAMES[7].id));
  savePass(storage, target.id, 2);
  assert(isOpen(ENDGAMES, readStars(storage), ENDGAMES[7].id));
  assert.equal(readRecords(storage).get(target.id)?.passes, 1);
  const tab = readStars(null, new Map([[ENDGAMES[0].id, 1]]));
  assert(isOpen(ENDGAMES, tab, ENDGAMES[1].id));
  assert(!isOpen(ENDGAMES, tab, ENDGAMES[2].id));
}
store.clear();
saveSolved(storage, 'old');
saveStars(storage, 'x', 2);
saveStars(storage, 'x', 1);
saveStars(storage, 'y', 1);
saveStars(storage, 'y', 3);
assert.deepEqual(
  [...readStars(storage)],
  [
    ['old', 3],
    ['x', 2],
    ['y', 3],
  ],
);
assert(readSolved(storage).has('x'));
assert.deepEqual(starTotals(readStars(storage)), { passed: 3, stars: 8 });
store.set('chuhan-endgames-stars', '[1]');
assert.deepEqual([...readStars(storage).keys()], ['old', 'x', 'y']);
assert.equal(readStars(null).size, 0);
// A retired level's stars no longer count.
const retiredId = Object.keys(RETIRED)[0];
saveStars(storage, retiredId, 3);
assert(!readStars(storage).has(retiredId));
// A level's record: the first pass's stars and the passes since; a level passed before
// records were kept counts its best stars as its first and that pass as one.
store.clear();
assert.deepEqual(savePass(storage, 'a', 1), {
  best: null,
  record: { first: 1, passes: 1 },
});
assert.deepEqual(savePass(storage, 'a', 3), {
  best: 1,
  record: { first: 1, passes: 2 },
});
assert.equal(readStars(storage).get('a'), 3);
saveStars(storage, 'early', 2);
assert.deepEqual(savePass(storage, 'early', 3).record, {
  first: 2,
  passes: 2,
});
store.set('chuhan-endgames-record', '{"a":{"first":4,"passes":1},"b":7}');
assert.equal(readRecords(storage).size, 0);
// Help seen caps a level at that help's stars until COOL_LEVELS other levels are passed;
// passing the level itself does not count, and the answer holds it lower than a hint.
store.clear();
saveHelp(storage, 'h', 2);
assert.equal(starCap(readCooling(storage), 'h'), 2);
saveHelp(storage, 'h', 1);
saveHelp(storage, 'h', 2);
assert.equal(starCap(readCooling(storage), 'h'), 1);
savePass(storage, 'h', 1);
assert.equal(readCooling(storage).get('h')?.left, COOL_LEVELS);
for (let i = 1; i < COOL_LEVELS; i++) savePass(storage, `o${i}`, 3);
assert.deepEqual(readCooling(storage).get('h'), { stars: 1, left: 1 });
savePass(storage, 'o0', 3);
assert.equal(starCap(readCooling(storage), 'h'), 3);
assert.equal(readCooling(storage).size, 0);
// Hearts: given, taken back, oldest first.
assert.deepEqual(readLiked(storage), []);
toggleLiked(storage, 'p');
assert.deepEqual(toggleLiked(storage, 'q'), ['p', 'q']);
assert.deepEqual(toggleLiked(storage, 'p'), ['q']);
store.set('chuhan-endgames-liked', '{"p":1}');
assert.deepEqual(readLiked(storage), []);
assert.deepEqual(readLiked(null), []);
// The level to go on with, for the lobby.
store.clear();
assert.equal(readLast(storage), null);
saveLast(storage, 'b-1');
assert.equal(readLast(storage), 'b-1');
assert.equal(readLast(null), null);

// Synced with the account: two devices and the account's copy, merged the way the server does.
{
  const device = () => {
    const values = new Map<string, string>();
    return {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => void values.set(k, v),
    };
  };
  let account: EndgameProgress = emptyProgress();
  // What `lib/endgame-sync.ts` does: send, merge on the server, write the answer back.
  const sync = (storage: ReturnType<typeof device>) => {
    const sent = parseProgress(
      JSON.parse(JSON.stringify(localProgress(storage))),
    );
    assert(sent);
    account = mergeProgress(account, sent);
    applyProgress(
      storage,
      mergeProgress(account, localProgress(storage)),
      account,
    );
  };
  const ids = ['b-000001', 'b-000002', 'b-000003', 'b-000004', 'c-000001'];
  const [one, two, three, four, five] = ids;
  const phone = device();
  const desk = device();
  // The phone played before signing in, before the times were kept: a solved-only level, a
  // pass with its record, a heart and help seen.
  saveSolved(phone, one);
  savePass(phone, two, 2, 1000);
  savePass(phone, two, 3, 2000);
  toggleLiked(phone, five, 1500);
  saveHelp(phone, four, 1, 2500);
  saveLast(phone, three, 2600);
  savePractised(phone, four);
  savePractised(desk, five);
  // The desk too, on its own.
  savePass(desk, two, 1, 500);
  savePass(desk, three, 3, 3000);
  sync(phone);
  sync(desk);
  sync(phone);
  for (const storage of [phone, desk]) {
    assert.deepEqual([...readPractised(storage)], [four, five]);
    assert.deepEqual(Object.fromEntries(readStars(storage)), {
      [one]: 3,
      [two]: 3,
      [three]: 3,
    });
    const records = readRecords(storage);
    // The desk's first pass of `two` came earlier; passes add up over both devices.
    assert.deepEqual(records.get(two), { first: 1, passes: 3 });
    assert.deepEqual(records.get(three), { first: 3, passes: 1 });
    assert.deepEqual(readLiked(storage), [five]);
    assert.deepEqual(readCooling(storage).get(four), { stars: 1, left: 3 });
    assert.equal(readLast(storage), three);
  }
  // Syncing again sends nothing new and counts no pass twice.
  const settled = progressKey(account);
  sync(desk);
  sync(phone);
  sync(desk);
  assert.equal(progressKey(account), settled);
  // A heart taken back on one device goes on the other; a pass on the desk counts once, and
  // cools the help seen on the phone.
  toggleLiked(desk, five, 5000);
  savePass(desk, two, 3, 5100);
  sync(desk);
  sync(phone);
  assert.deepEqual(readLiked(phone), []);
  assert.equal(readRecords(phone).get(two)?.passes, 4);
  assert.deepEqual(readCooling(phone).get(four), { stars: 1, left: 2 });
  // The phone's browser data cleared: signing in again brings it all back, and its new passes
  // add to the old ones rather than replacing them.
  const cleared = device();
  sync(cleared);
  assert.equal(
    progressKey(account),
    progressKey(mergeProgress(account, localProgress(cleared))),
  );
  assert.equal(readStars(cleared).size, 3);
  savePass(cleared, two, 3, 6000);
  sync(cleared);
  sync(desk);
  assert.equal(readRecords(desk).get(two)?.passes, 5);
  // Any order of merging gives one result.
  const a = localProgress(phone);
  const b = localProgress(desk);
  assert.equal(
    progressKey(mergeProgress(a, b)),
    progressKey(mergeProgress(b, a)),
  );
  assert.equal(progressKey(mergeProgress(a, a)), progressKey(a));
  // What the server keeps is checked: odd ids, devices and values are left out.
  assert.equal(parseProgress('x'), null);
  assert.deepEqual(parseProgress({})?.practised, []);
  const huge = Array.from(
    { length: 3100 },
    (_, n) => 'b-' + n.toString(16).padStart(6, '0'),
  );
  const aLit = parseProgress({ practised: [...huge].reverse() })!;
  const bLit = parseProgress({ practised: huge.slice(0, 30) })!;
  assert.deepEqual(aLit.practised, huge.slice(0, 3000));
  assert.deepEqual(mergeProgress(aLit, bLit), mergeProgress(bLit, aLit));
  assert.deepEqual(parseProgress(JSON.parse(progressKey(aLit))), aLit);
  assert.deepEqual(
    parseProgress({
      practised: [four, four, '../x', 2, 'x-123456', 'b-1234567'],
      levels: {
        [one]: { s: 3, f: 2, t: 1, p: { abcdefgh12: 2, 'bad device': 1 } },
        'not-an-id': { s: 3, f: 3, t: 0, p: {} },
        [two]: { s: 4, f: 1, t: 0, p: {} },
      },
      liked: { [one]: { on: 'yes', t: 1 } },
      cooling: { [two]: { s: 3, l: 1, t: 1 } },
      last: { id: '../x', t: 1 },
    }),
    {
      levels: { [one]: { s: 3, f: 2, t: 1, p: { abcdefgh12: 2 } } },
      practised: [four],
      liked: {},
      cooling: {},
      last: null,
    },
  );
  // Passes from many devices (each clearing of browser data makes a new one), one request at
  // a time as the server merges them: every one counts, and reading the account's copy back
  // never loses any, up to a thousand devices on one level (a private window that signs in is
  // a new one each time: one a day on the same level for almost three years). Past that the
  // devices with the most passes stay.
  const server = (devices: number) => {
    let stored = emptyProgress();
    for (let i = 0; i < devices; i++) {
      const sent = {
        ...emptyProgress(),
        levels: {
          [one]: {
            s: 3 as const,
            f: 3 as const,
            t: 1,
            p: { [`device${String(i).padStart(4, '0')}`]: i < 3 ? 5 : 1 },
          },
        },
      };
      stored = mergeProgress(
        parseProgress(JSON.parse(progressKey(stored)))!,
        sent,
      );
    }
    return stored;
  };
  const forty = server(40);
  assert.equal(passCount(forty.levels[one]), 3 * 5 + 37);
  const many = server(1000);
  const reread = parseProgress(JSON.parse(progressKey(many)))!;
  assert.equal(progressKey(reread), progressKey(many));
  assert.equal(passCount(many.levels[one]), 3 * 5 + 997);
  const past = server(1010);
  assert.equal(passCount(past.levels[one]), 3 * 5 + 997);
  assert.equal(past.levels[one].p.device0000, 5);
  // The same through the devices themselves: seventy browsers pass one level, then two of them
  // pass it again; each pass counts once, however often they all sync.
  account = emptyProgress();
  const browsers = Array.from({ length: 70 }, () => device());
  for (const [i, browser] of browsers.entries()) {
    savePass(browser, one, 3, 10000 + i);
    sync(browser);
  }
  const passes = () => passCount(account.levels[one]);
  assert.equal(passes(), 70);
  for (const browser of browsers) sync(browser);
  assert.equal(passes(), 70);
  savePass(browsers[0], one, 3, 20000);
  savePass(browsers[69], one, 3, 20001);
  for (const browser of browsers) sync(browser);
  assert.equal(passes(), 72);
  sync(browsers[5]);
  assert.equal(readRecords(browsers[5]).get(one)?.passes, 72);
  // Signing out on a shared computer: the account's progress leaves the browser, so the next
  // person to sign in there neither sees it nor gets it merged into their own account.
  const values = new Map<string, string>();
  const shared = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, v: string) => void values.set(k, v),
    removeItem: (k: string) => void values.delete(k),
  };
  sync(shared);
  savePass(shared, five, 2, 7000);
  saveHelp(shared, three, 2, 7100);
  savePractised(shared, four);
  sync(shared);
  assert(readPractised(shared).has(four));
  assert(readStars(shared).size > 0);
  // The try being played is kept for a page the phone loads again: for that level and that
  // sign-in only, and nothing that is not a list of squares.
  const attempt = {
    id: five,
    moves: [
      [53, 49],
      [4, 5],
    ] as [number, number][],
    hint: true,
    answer: false,
    counted: true,
    game: 'd49a62bd-922c-4ec0-9db4-e871b806c008',
    session: '',
  };
  saveAttempt(shared, attempt);
  assert.deepEqual(readAttempt(shared, five, ''), attempt);
  assert.equal(readAttempt(shared, four, ''), null);
  assert.equal(readAttempt(shared, five, 'after a sign-out'), null);
  for (const broken of [
    { ...attempt, moves: [[53, 90]] },
    { ...attempt, moves: [[53]] },
    { ...attempt, moves: 'i5e5' },
    { ...attempt, moves: Array.from({ length: 401 }, () => [53, 49]) },
    { ...attempt, game: '<script>' },
    { ...attempt, game: 7 },
  ]) {
    shared.setItem(ATTEMPT_KEY, JSON.stringify(broken));
    assert.equal(readAttempt(shared, five, ''), null);
  }
  shared.setItem(ATTEMPT_KEY, '{');
  assert.equal(readAttempt(shared, five, ''), null);
  saveAttempt(shared, attempt);
  forgetEndgameProgress(shared);
  assert.equal(readAttempt(shared, five, ''), null);
  assert.equal(readPractised(shared).size, 0);
  assert.equal(readStars(shared).size, 0);
  assert.deepEqual(readLiked(shared), []);
  assert.equal(readLast(shared), null);
  assert.equal(
    progressKey(mergeProgress(emptyProgress(), localProgress(shared))),
    progressKey(emptyProgress()),
  );
  // Signing out from an older page leaves the unknown practice key behind.
  assert(savePractised(shared, four));
  shared.removeItem(SYNC_KEY);
  assert.equal(readPractised(shared).size, 0);
  assert.deepEqual(localProgress(shared).practised, []);
  assert(savePractised(shared, five));
  assert.deepEqual(localProgress(shared).practised, [five]);
}

// `go mate N` stops at the first forced mate it proves within N moves; a shorter one would
// mean the puzzle allows more moves than it needs.
const all = process.argv.includes('--all');
const sample = ENDGAMES.filter((_, i) => all || i % 20 === 0);
const engine = await startEngine();
const wrong: string[] = [];
for (const puzzle of sample) {
  const { info } = await engine.search(
    `position fen ${puzzle.fen} - - 0 1`,
    `go mate ${puzzle.mate}`,
    'red',
  );
  if (info?.mate !== puzzle.mate)
    wrong.push(`${puzzle.id} mate ${puzzle.mate}: engine says ${info?.mate}`);
}
engine.quit();
assert.deepEqual(wrong, []);
console.log(
  `endgames: ${ENDGAMES.length} puzzles by our rules, ${sample.length} confirmed by the engine`,
);
process.exit(0);
