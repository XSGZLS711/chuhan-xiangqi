import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canUndoAiTurn,
  createAiMatch,
  playAiMove,
  undoAiTurn,
  resignAiMatch,
  ruleSafeMoves,
  loadAiSetup,
  aiLaunch,
  parseAiLaunch,
  saveAiSetup,
  AI_SETUP_KEY,
  slipMove,
  type AiMatch,
  offerAiDraw,
  answerAiDraw,
  aiAcceptsDraw,
  aiOffersDraw,
  AI_DRAW,
  squareToEngine,
  engineMove,
  boardFen,
  historyPosition,
  parseEngineInfo,
  describeLine,
  aiMovePause,
  pauseLeft,
  AI_PAUSE,
  AI_LEVELS,
  ENGINE_NET,
  engineHash,
  engineThreads,
  parseEngineLine,
} from '../lib/ai-game';
import { CLASSICS } from '../lib/classics';
import { OPENING_PATTERNS, MATE_PATTERNS } from '../lib/patterns';
import {
  changeSides,
  createOpeningMatch,
  openingFor,
  openingQuery,
  openingReply,
  parseOpeningLaunch,
  planProblem,
  recordPlan,
  type OpeningPlan,
} from '../lib/opening-practice';
import {
  OPENINGS_KEY,
  OPENINGS_LIMIT,
  readOpenings,
  removeWork,
  countWork,
  ownsWork,
  readWorks,
  renameWork,
  saveOpening,
  saveWork,
} from '../lib/opening-store';
import {
  cleanName,
  goalReached,
  parsePlay,
  parseWork,
  planFor,
  playQuery,
  workMatch,
  workQuery,
  workType,
  type OwnEndgame,
  type Work,
} from '../lib/workshop';
import { parseFen } from '../lib/position';
import {
  handicapBoard,
  handicapOf,
  handicapProblem,
  handicapText,
  turned,
} from '../lib/handicap';
import {
  aiRecord,
  archiveGame,
  fromStandard,
  parseArchive,
  replayArchive,
} from '../lib/archive';
import { parseRecord, parseRecordLink } from '../lib/record';
import '../lib/locales/en';
import { initialBoard, type Board } from '../lib/xiangqi';
import { BrowserEngine } from '../lib/ai-engine';

void test('Fairy coordinates round-trip all squares, including rank 10', () => {
  for (let i = 0; i < 90; i++)
    assert.deepEqual(engineMove(squareToEngine(i) + squareToEngine(89 - i)), {
      from: i,
      to: 89 - i,
    });
  assert.equal(squareToEngine(0), 'a10');
  assert.equal(squareToEngine(89), 'i1');
  for (const token of ['a0a1', 'a11a1', 'j1a1', '0000', '(none)', 'a1a2q'])
    assert.equal(engineMove(token), null);
});
void test('FEN and full move history preserve engine position and side', () => {
  let match = createAiMatch('black', 'hard');
  assert.equal(
    boardFen(match.room.board, 'red'),
    'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
  );
  match = playAiMove(playAiMove(match, 54, 45), 27, 36);
  assert.equal(
    historyPosition(match.room),
    'position startpos moves a4a5 a7a6',
  );
  assert.equal(historyPosition(match.room, 1), 'position startpos moves a4a5');
  assert.equal(historyPosition(match.room, 0), 'position startpos');
  assert.match(boardFen(match.room.board, 'black'), / b - - 0 1$/);
});
void test('Red undo restores a human decision with or without a completed AI reply', () => {
  const start = createAiMatch('red', 'medium');
  const pending = playAiMove(start, 54, 45);
  for (const match of [pending, playAiMove(pending, 27, 36)]) {
    const undo = undoAiTurn(match);
    assert.deepEqual(undo.room.board, initialBoard());
    assert.equal(undo.room.turn, 'red');
    assert.equal(undo.room.history.length, 0);
    assert(undo.revision > match.revision);
  }
  assert.equal(start.room.history.length, 0);
  assert.equal(pending.room.history.length, 1);
});
void test('Black undo keeps the initial AI move and returns control to black', () => {
  const opening = playAiMove(createAiMatch('black', 'easy'), 54, 45);
  const pending = playAiMove(opening, 27, 36);
  for (const match of [pending, playAiMove(pending, 56, 47)]) {
    const undo = undoAiTurn(match);
    assert.equal(undo.room.turn, 'black');
    assert.equal(undo.room.history.length, 1);
    assert.deepEqual(undo.room.board, opening.room.board);
  }
});
void test('Opening practice lets the computer complete each line once and never undoes the setup', () => {
  for (const id of OPENING_PATTERNS) {
    const opening = openingFor(id)!;
    const entry = CLASSICS.find((item) => item.id === id)!;
    const query = new URLSearchParams(openingQuery(opening, 'starter'));
    assert.deepEqual(parseOpeningLaunch(query), {
      ...opening,
      level: 'starter',
      gallery: false,
    });
    for (const level of ['starter', 'grandmaster'] as const) {
      const setup = createOpeningMatch(opening, level, 2);
      assert.equal(setup.level, level);
      assert.equal(setup.room.round, 2);
      assert.equal(setup.room.history.length, entry.moves.length - 1);
      assert(!canUndoAiTurn(setup));
      assert.equal(undoAiTurn(setup), setup);
      const reply = openingReply(opening, setup)!;
      assert.deepEqual(reply, entry.moves.at(-1));
      assert.equal(openingReply(opening, resignAiMatch(setup)), null);
      const ready = playAiMove(setup, ...reply);
      assert.equal(ready.room.turn, ready.human);
      assert.equal(ready.human, entry.moves.length === 1 ? 'black' : 'red');
      assert.deepEqual(
        ready.room.history.map(({ from, to }) => [from, to]),
        entry.moves,
      );
      assert.equal(openingReply(opening, ready), null);
      assert.equal(undoAiTurn(ready), ready);
      assert(!canUndoAiTurn(resignAiMatch(ready)));
      const pending =
        ready.human === 'red'
          ? playAiMove(ready, 54, 45)
          : playAiMove(ready, 27, 36);
      assert.equal(openingReply(opening, pending), null);
      const answered =
        ready.human === 'red'
          ? playAiMove(pending, 27, 36)
          : playAiMove(pending, 54, 45);
      for (const game of [pending, answered, resignAiMatch(answered)]) {
        assert(canUndoAiTurn(game));
        const undone = undoAiTurn(game);
        assert.equal(undone.room.turn, ready.human);
        assert.equal(historyPosition(undone.room), historyPosition(ready.room));
        assert(!canUndoAiTurn(undone));
      }
    }
  }
});
void test('Central Cannon starts from the standard board and accepts either black reply', () => {
  const opening = openingFor('central-cannon')!;
  const start = createOpeningMatch(opening, 'novice');
  assert.deepEqual(start.room.board, initialBoard());
  const ready = playAiMove(start, ...openingReply(opening, start)!);
  assert.equal(ready.room.history[0].text, '炮二平五');
  for (const token of ['h10g8', 'h8e8']) {
    const { from, to } = engineMove(token)!;
    const played = playAiMove(ready, from, to);
    assert.equal(
      historyPosition(played.room),
      'position startpos moves h3e3 ' + token,
    );
    assert.equal(played.room.turn, 'red');
    assert.equal(openingReply(opening, played), null);
  }
  assert.equal(createAiMatch('black', 'novice').preset, undefined);
});
void test('A chosen opening can be played from either side', () => {
  for (const id of OPENING_PATTERNS)
    for (const human of ['red', 'black'] as const) {
      const opening = { ...openingFor(id)!, human };
      const query = openingQuery(opening, 'hard', true);
      assert.deepEqual(parseOpeningLaunch(new URLSearchParams(query)), {
        ...opening,
        level: 'hard',
        gallery: true,
      });
      let match = createOpeningMatch(opening, 'hard');
      const reply = openingReply(opening, match);
      // The computer makes the last move itself only when it is its own.
      const last = opening.moves.length % 2 ? 'red' : 'black';
      assert.equal(!!reply, last !== human);
      if (reply) match = playAiMove(match, ...reply);
      assert.equal(match.room.history.length, opening.moves.length);
      assert.equal(openingReply(opening, match), null);
      assert(!canUndoAiTurn(match));
      if (match.room.turn === human) continue;
      // The computer moves first after the opening: nothing of the player's to take back.
      match =
        human === 'red' ? playAiMove(match, 27, 36) : playAiMove(match, 54, 45);
      assert(!canUndoAiTurn(match));
      assert.equal(undoAiTurn(match), match);
    }
});
// Red's left horse, both horses, the left chariot.
const HANDICAPS = [[82], [82, 88], [81]];
const own = (off: number[], moves: OpeningPlan['moves'] = []): OpeningPlan => ({
  id: null,
  moves,
  off,
});
void test('A handicap takes pieces off, never a general, and never bares the generals', () => {
  const [horse, horses, chariot] = HANDICAPS;
  for (const quick of HANDICAPS)
    for (const off of [quick, turned(quick)]) {
      assert.equal(handicapProblem(off), null);
      assert.deepEqual(
        handicapOf(handicapBoard(off)),
        [...off].sort((a, b) => a - b),
      );
    }
  assert.equal(handicapProblem([]), null);
  assert.equal(handicapProblem([31, 58]), 'handicap-facing');
  for (const bad of [
    null,
    'b1',
    [4],
    [85],
    [40],
    [82, 82],
    [82.5],
    ['82'],
    [-1],
    [90],
  ])
    assert.equal(handicapProblem(bad), 'bad-request', JSON.stringify(bad));
  assert.equal(
    handicapOf(playAiMove(createAiMatch('red', 'easy'), 64, 67).room.board),
    null,
  );
  const text = (off: number[], viewer: 'red' | 'black' | null = 'red') =>
    handicapText('zh', off, viewer, 'ai');
  assert.equal(text(horse), '我让单马');
  assert.equal(text(turned(horses)), 'AI 让双马');
  assert.equal(text(turned(horses), 'black'), '我让双马');
  assert.equal(
    handicapText('zh', turned(chariot), 'red', 'friend'),
    '对方让单车',
  );
  assert.equal(text(horses, null), '红方让双马');
  assert.equal(text([0, 1, 19]), 'AI 让车马炮');
  assert.equal(text([0, 82]), '我让单马 · AI 让单车');
  assert.equal(text([0, 1, 19, 27, 29]), 'AI 让 5 子');
  assert.equal(
    handicapText('en', turned(horses), 'red', 'ai'),
    'AI gives 2 horses',
  );
});
void test('An own opening starts the game it describes, whichever side it is played from', () => {
  const off = turned(HANDICAPS[1]);
  const plan = own(off, [[70, 67]]);
  for (const human of ['red', 'black'] as const) {
    const opening = { ...plan, human };
    assert.deepEqual(
      parseOpeningLaunch(new URLSearchParams(openingQuery(opening, 'easy'))),
      { ...opening, level: 'easy', gallery: false },
    );
    let match = createOpeningMatch(opening, 'easy');
    const reply = openingReply(opening, match);
    if (reply) match = playAiMove(match, ...reply);
    assert.equal(match.preset, 1);
    assert.equal(match.room.history[0].text, '炮二平五');
    assert.equal(
      historyPosition(match.room),
      'position fen r1bakab1r/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1 moves h3e3',
    );
    // It is saved, and replays, with what was set out before play.
    const game = archiveGame(resignAiMatch(match).room, {
      id: 'own',
      date: new Date(0).toISOString(),
      mode: { kind: 'ai', level: 'easy' },
      viewerSide: human,
      preset: match.preset,
    });
    assert.equal(game.preset, 1);
    assert(game.startFen);
    assert.deepEqual(replayArchive(game).board, match.room.board);
  }
  // Over before the computer made the last move: still a chosen opening, and no lost game
  // against this level.
  const early = resignAiMatch(
    createOpeningMatch(openingFor('central-cannon')!, 'easy'),
  );
  const options = {
    id: 'early',
    date: new Date(0).toISOString(),
    mode: { kind: 'ai', level: 'easy' },
    viewerSide: 'black',
  } as const;
  const cut = archiveGame(early.room, { ...options, preset: early.preset });
  assert.deepEqual(cut.moves, []);
  assert.equal(cut.preset, 1);
  assert(!fromStandard(cut));
  assert.deepEqual(aiRecord([cut], 'easy'), { won: 0, drawn: 0, lost: 0 });
  assert.deepEqual(parseArchive(cut), cut);
  assert.equal(replayArchive(cut).result?.winner, 'red');
  // A handicap alone sets nothing out, and the giver stays the giver on the other side.
  const alone = createOpeningMatch({ ...own(off), human: 'red' }, 'easy');
  assert.equal(alone.preset, undefined);
  assert.equal(alone.room.board.filter(Boolean).length, 30);
  assert.deepEqual(changeSides(own(off)).off, turned(off));
  assert.equal(changeSides(plan), plan);
});
void test('A pasted record becomes an opening only from the standard set, with play left', () => {
  assert.deepEqual(
    recordPlan(parseRecord('炮二平五 马8进7')),
    own(
      [],
      [
        [70, 67],
        [7, 24],
      ],
    ),
  );
  const code = (run: () => unknown) => {
    try {
      run();
    } catch (error) {
      return (error as { code?: string }).code;
    }
  };
  assert.equal(
    code(() => recordPlan(parseRecord('4k4/9/9/9/9/9/9/9/4A4/R3K4 w'))),
    'opening-start',
  );
  const mate = 'h3e3 a7a6 e3e7 i7i6 b3b5 a6a5 b5e5';
  assert.equal(
    code(() => recordPlan(parseRecord('?moves=' + mate.split(' ').join('+')))),
    'opening-finished',
  );
  assert.equal(planProblem(own([], [[70, 7]])), null);
  assert.equal(
    planProblem(
      own(
        [],
        [
          [70, 71],
          [70, 71],
        ],
      ),
    ),
    'illegal-move',
  );
  for (const query of [
    'opening=own',
    'opening=own&moves=h3h9',
    'opening=own&fen=4k4/9/9/9/9/9/9/9/4A4/R3K4+w',
    'opening=own&moves=' + mate.split(' ').join('+'),
    'opening=own&moves=h3e3&game=one',
  ])
    assert.equal(parseOpeningLaunch(new URLSearchParams(query)), null, query);
});
void test('Saved openings keep their giver, and rows of another kind', () => {
  let stored: string | null = JSON.stringify([
    { kind: 'puzzle', id: 'later' },
    7,
  ]);
  const store = {
    getItem: () => stored,
    setItem: (_: string, value: string) => void (stored = value),
  };
  assert.deepEqual(readOpenings(store), []);
  const plan = own(turned(HANDICAPS[1]));
  assert(saveOpening(store, plan, '  让双马  ', 'red', 1));
  assert(saveOpening(store, own([], [[70, 67]]), '中炮', 'black', 2));
  const [cannon, horses] = readOpenings(store);
  assert.deepEqual(cannon.plan, { ...own([], [[70, 67]]), name: '中炮' });
  assert.deepEqual(horses.plan, { ...plan, name: '让双马' });
  assert.equal(planFor(horses, 'red'), horses.plan);
  assert.deepEqual(planFor(horses, 'black').off, HANDICAPS[1]);
  assert(removeWork(store, cannon.id));
  assert.equal(readOpenings(store).length, 1);
  assert(stored!.includes('"puzzle"') && stored!.includes('7'));
  for (let i = 1; i < OPENINGS_LIMIT; i++)
    assert(saveOpening(store, plan, 'x', 'red'));
  assert(!saveOpening(store, plan, 'x', 'red'));
  stored = '{"not":"a list"}';
  assert.deepEqual(readOpenings(store), []);
  assert(!saveOpening(null, plan, 'x', 'red'));
  assert.equal(OPENINGS_KEY, 'chuhan-openings-v1');
});
const ownEndgame = (goal: OwnEndgame['goal'], fen: string): OwnEndgame => ({
  kind: 'endgame',
  name: '巷口那盘',
  goal,
  position: parseFen(fen),
});
const LONE_CHARIOT = '3k5/9/9/9/7r1/9/9/4B4/4A4/2BAK4';
void test('棋局工坊 keeps openings, handicaps and endgames in one list', () => {
  let stored: string | null = JSON.stringify([{ kind: 'later', id: 'x' }]);
  const store = {
    getItem: () => stored,
    setItem: (_: string, value: string) => void (stored = value),
  };
  const draw = ownEndgame('draw', LONE_CHARIOT + ' w');
  const line = own([], [[70, 67]]);
  const handicap = own(turned(HANDICAPS[1]));
  assert(saveOpening(store, line, '中炮', 'red', 1));
  assert(saveOpening(store, handicap, '让双马', 'red', 2));
  assert(saveWork(store, draw, 3));
  assert.deepEqual(
    readWorks(store).map(({ work, done }) => [workType(work), done]),
    [
      ['endgame', 0],
      ['handicap', 0],
      ['opening', 0],
    ],
  );
  // The AI game's list has the openings alone.
  assert.equal(readOpenings(store).length, 2);
  // The same position with another goal is another one; the name does not matter.
  assert(ownsWork(store, { ...draw, name: '别的名字' }));
  assert(!ownsWork(store, { ...draw, goal: 'win' }));
  countWork(store, { ...draw, name: '别的名字' });
  countWork(store, draw);
  countWork(store, { ...draw, goal: 'win' });
  const [saved] = readWorks(store);
  assert.equal(saved.done, 2);
  assert(renameWork(store, saved.id, '  士象\n全守单车 '));
  assert.deepEqual(readWorks(store)[0], {
    ...saved,
    work: { ...draw, name: '士象 全守单车' },
  });
  // Each kind has its own room in the list.
  for (let i = 1; i < OPENINGS_LIMIT; i++) assert(saveWork(store, draw));
  assert(!saveWork(store, draw));
  assert(saveOpening(store, line, '还能存', 'red'));
  assert(stored!.includes('"later"'));
});
void test('A link to a work carries its name, goal and side, and opens as a plain game elsewhere', () => {
  const works: Work[] = [
    ownEndgame('win', LONE_CHARIOT + ' b'),
    ownEndgame('free', LONE_CHARIOT + ' w'),
    {
      kind: 'opening',
      side: 'black',
      plan: { ...own([], [[70, 67]]), name: '中炮 & 50%' },
    },
    {
      kind: 'opening',
      side: 'red',
      plan: { ...own(turned(HANDICAPS[1])), name: '让双马' },
    },
  ];
  for (const work of works) {
    const query = new URLSearchParams(workQuery(work));
    assert.deepEqual(parseWork(query), work);
    assert.equal(parsePlay(query, work), null);
    // Pages from before read the position and the moves, and nothing launches by itself.
    const record = parseRecordLink('?' + query.toString())!;
    assert.equal(
      record.moves.length,
      work.kind === 'opening' ? work.plan.moves.length : 0,
    );
    assert.equal(parseOpeningLaunch(query), null);
    const play = new URLSearchParams(
      playQuery(work, { human: 'red', level: 'easy' }),
    );
    assert.deepEqual(parseWork(play), work);
    // A goal fixes who plays and against whom.
    assert.deepEqual(
      parsePlay(play, work),
      work === works[0]
        ? { human: 'black', level: 'grandmaster' }
        : { human: 'red', level: 'easy' },
    );
  }
  const parse = (query: string) => parseWork(new URLSearchParams(query));
  const link = workQuery(works[0]);
  assert.equal(parse(link.replace('share=win', 'share=later')), null);
  assert.equal(parse(link.replace(/&name=.*/, '')), null);
  assert.equal(parse(link.replace('3k5', '9')), null);
  assert.equal(parse('share=opening&name=x&fen=' + LONE_CHARIOT + ' w'), null);
  assert.equal(parse('share=win&name=x&moves=h2e2'), null);
  assert.equal(cleanName('\u202e' + '长'.repeat(30)), '长'.repeat(20));
});
void test('A goal is reached by the side to move; to hold a draw a win is as good', () => {
  const win = ownEndgame('win', LONE_CHARIOT + ' w');
  const draw = { ...win, goal: 'draw' as const };
  const result = (winner: 'red' | 'black' | 'draw') => ({ winner, reason: '' });
  assert(goalReached(win, result('red')) && goalReached(draw, result('red')));
  assert(
    !goalReached(win, result('draw')) && goalReached(draw, result('draw')),
  );
  assert(!goalReached(draw, result('black')) && !goalReached(draw, null));
  const match = workMatch(draw, { human: 'red', level: 'grandmaster' }, 3);
  assert.deepEqual(
    [match.room.turn, match.room.round, match.preset],
    ['red', 3, undefined],
  );
});
void test('Mates, unknown patterns and links for other game modes do not launch opening practice', () => {
  const parse = (query: string) =>
    parseOpeningLaunch(new URLSearchParams(query));
  assert.equal(parse('?opening=central-cannon')?.level, 'medium');
  for (const id of [...MATE_PATTERNS, '', 'other', 'constructor']) {
    assert.equal(parse('?opening=' + id), null);
  }
  for (const mode of [
    'moves=h3e3',
    'game=one',
    'edit',
    'endgames',
    'endgame=b-one',
    'mate=b-one',
    'daily',
    'level=constructor',
  ]) {
    assert.equal(parse('?opening=central-cannon&' + mode), null);
  }
});
void test('Resigning a game that ended meanwhile leaves its result alone', () => {
  const match = resignAiMatch(createAiMatch('red', 'medium'));
  assert.equal(match.room.result?.winner, 'black');
  assert.equal(resignAiMatch(match), match);
});
void test('Undo reopens a resigned game, including resignation before the first move', () => {
  for (const human of ['red', 'black'] as const) {
    const match = resignAiMatch(createAiMatch(human, 'medium'));
    assert(match.room.result);
    assert.equal(undoAiTurn(match).room.result, null);
  }
});
void test('A draw offer waits for the other side, and only an agreed draw ends the game', () => {
  for (const human of ['red', 'black'] as const) {
    const ai = human === 'red' ? 'black' : 'red';
    const start = createAiMatch(human, 'medium');
    const asked = offerAiDraw(start, human);
    assert.deepEqual(asked.room.offer, { kind: 'draw', side: human });
    // The position did not change, so the analysis of it stays valid.
    assert.equal(asked.revision, start.revision);
    assert.equal(asked.drawOfferedAt, undefined);
    assert.equal(start.room.offer, null);
    // Nobody answers their own offer, and a second offer does not replace the first.
    assert.equal(answerAiDraw(asked, human, true), asked);
    assert.equal(offerAiDraw(asked, ai), asked);

    const refused = answerAiDraw(asked, ai, false);
    assert.equal(refused.room.result, null);
    assert.equal(refused.room.offer, null);
    // The refusal also carries its time (`at`), which a friend room's banner reads.
    const { at, ...note } = refused.room.note as { at?: number };
    assert.deepEqual(note, { key: 'declined', side: ai, offer: 'draw' });
    assert.equal(typeof at, 'number');
    assert.equal(refused.revision, asked.revision);

    const agreed = answerAiDraw(asked, ai, true);
    assert.deepEqual(agreed.room.result, {
      winner: 'draw',
      reason: '双方同意和棋',
    });
    assert(agreed.revision > asked.revision);
    assert.equal(undoAiTurn(agreed).room.result, null);
    // Answered once, the offer is gone: a second press changes nothing.
    assert.equal(answerAiDraw(agreed, ai, true), agreed);
    assert.equal(answerAiDraw(refused, ai, true), refused);
    assert.equal(offerAiDraw(agreed, human), agreed);

    // The AI's own offer is remembered, and playing on turns it down.
    const offered = offerAiDraw(start, ai);
    assert.equal(offered.drawOfferedAt, 0);
    const taken = answerAiDraw(offered, human, true);
    assert.equal(taken.room.result?.winner, 'draw');
  }
  const offered = offerAiDraw(createAiMatch('red', 'easy'), 'black');
  const played = playAiMove(offered, 54, 45);
  assert.equal(played.room.offer, null);
  assert.equal(played.room.result, null);
  assert.equal(played.drawOfferedAt, 0);
});
void test('The AI agrees to a draw when it stands worse, or level once the game is under way', () => {
  const info = (cp: number) => ({ depth: 12, cp, pv: [] });
  const at = (human: 'red' | 'black', played: number) => {
    const match = playAiMove(createAiMatch(human, 'hard'), 54, 45);
    match.room.history = Array.from(
      { length: played },
      () => match.room.history[0],
    );
    return match;
  };
  const { worse, acceptBelow, acceptAfter } = AI_DRAW;
  // Scores are red's; the AI is black against a red human.
  for (const [human, sign] of [
    ['red', -1],
    ['black', 1],
  ] as const) {
    const early = at(human, acceptAfter - 1);
    const late = at(human, acceptAfter);
    assert.equal(aiAcceptsDraw(early, info(0)), false);
    assert.equal(aiAcceptsDraw(early, info(sign * (worse + 1))), false);
    assert.equal(aiAcceptsDraw(early, info(sign * worse)), true);
    assert.equal(aiAcceptsDraw(late, info(0)), true);
    assert.equal(aiAcceptsDraw(late, info(sign * acceptBelow)), true);
    assert.equal(aiAcceptsDraw(late, info(sign * (acceptBelow + 1))), false);
    assert.equal(aiAcceptsDraw(late, info(sign * 900)), false);
    // A forced mate outweighs any score: against the AI it takes the draw, for it never.
    assert.equal(
      aiAcceptsDraw(early, { depth: 9, mate: -sign * 3, pv: [] }),
      true,
    );
    assert.equal(
      aiAcceptsDraw(late, { depth: 9, mate: sign * 3, pv: [] }),
      false,
    );
    // No search result, no agreement.
    assert.equal(aiAcceptsDraw(late, null), false);
  }
});
void test('The AI offers a draw only in a long, level, quiet game, and not again at once', () => {
  const info = (cp: number) => ({ depth: 12, cp, pv: [] });
  const { offerWithin, offerAfter, offerQuiet, offerGap } = AI_DRAW;
  const at = (played: number, quiet: number, drawOfferedAt?: number) => {
    const match = playAiMove(createAiMatch('red', 'medium'), 54, 45);
    match.room.history = Array.from(
      { length: played },
      () => match.room.history[0],
    );
    match.room.quiet = quiet;
    return { ...match, drawOfferedAt };
  };
  const ripe = at(offerAfter, offerQuiet);
  assert.equal(aiOffersDraw(ripe, info(0)), true);
  assert.equal(aiOffersDraw(ripe, info(offerWithin)), true);
  assert.equal(aiOffersDraw(ripe, info(-offerWithin)), true);
  assert.equal(aiOffersDraw(ripe, info(offerWithin + 1)), false);
  assert.equal(aiOffersDraw(ripe, info(-offerWithin - 1)), false);
  assert.equal(aiOffersDraw(ripe, { depth: 9, mate: 4, pv: [] }), false);
  assert.equal(aiOffersDraw(ripe, { depth: 9, mate: -4, pv: [] }), false);
  assert.equal(aiOffersDraw(ripe, null), false);
  assert.equal(aiOffersDraw(at(offerAfter - 1, offerQuiet), info(0)), false);
  assert.equal(aiOffersDraw(at(offerAfter, offerQuiet - 1), info(0)), false);
  // Turned down, it waits before asking again, also when moves were taken back in between.
  const asked = offerAfter + 10;
  assert.equal(
    aiOffersDraw(at(asked + offerGap - 1, offerQuiet, asked), info(0)),
    false,
  );
  assert.equal(
    aiOffersDraw(at(asked + offerGap, offerQuiet, asked), info(0)),
    true,
  );
  assert.equal(aiOffersDraw(at(offerAfter, offerQuiet, asked), info(0)), false);
  // An offer already on the table is not doubled.
  assert.equal(aiOffersDraw(offerAiDraw(ripe, 'red'), info(0)), false);
});
void test('The search leaves out a move that would get its side ruled lost for chasing', () => {
  const token = (from: number, to: number) =>
    squareToEngine(from) + squareToEngine(to);
  const play = (match: AiMatch, tokens: string[]) =>
    tokens.reduce((m, t) => {
      const move = engineMove(t)!;
      return playAiMove(m, move.from, move.to);
    }, match);
  // From the opening: a chariot runs after an unguarded cannon along its rank. The chaser's
  // own move would bring the position back a third time.
  const cycle = ['f2d2', 'd8f8', 'd2f2', 'f8d8'];
  const lead = ['a1a2', 'b8d8', 'a2d2', 'd8f8', 'd2f2', 'f8d8'];
  const opened = play(createAiMatch('black', 'hard'), lead);
  assert.equal(ruleSafeMoves(opened.room), undefined);
  const twice = play(opened, cycle);
  assert.equal(twice.room.result, null);
  const safe = ruleSafeMoves(twice.room);
  assert(safe && safe.length > 30);
  assert(!safe.includes('f2d2'));
  assert(safe.includes('f2e2'));
  assert.deepEqual(play(twice, ['f2d2']).room.result, {
    winner: 'black',
    reason: '长捉判负',
  });
  // The side being chased has nothing to avoid.
  assert.equal(ruleSafeMoves(play(opened, cycle.slice(0, 1)).room), undefined);

  // When it is the other side's reply that closes the cycle, the chase is left out a move early.
  const at = (row: number, col: number) => row * 9 + col;
  const board: Board = Array(90).fill(null);
  for (const [square, side, kind] of [
    [at(0, 3), 'black', 'k'],
    [at(9, 5), 'red', 'k'],
    [at(4, 8), 'red', 'r'],
    [at(2, 2), 'black', 'h'],
  ] as const)
    board[square] = { side, kind, id: String(square) };
  const start = createAiMatch('black', 'hard');
  start.room.board = board;
  const round = [
    token(at(4, 8), at(2, 8)),
    token(at(2, 2), at(4, 3)),
    token(at(2, 8), at(4, 8)),
    token(at(4, 3), at(2, 2)),
  ];
  const near = play(start, [...round, ...round.slice(0, 2)]);
  const left = ruleSafeMoves(near.room);
  assert(left && !left.includes(round[2]));
  assert(left.includes(token(at(2, 8), at(3, 8))));
  assert.deepEqual(play(near, round.slice(2)).room.result, {
    winner: 'black',
    reason: '长捉判负',
  });
});
void test('Evaluation always uses red perspective, discards bounds, and validates the PV', () => {
  const line = 'info depth 8 multipv 1 score cp 120 nodes 500 pv a4a5 a7a6';
  assert.equal(parseEngineInfo(line, 'red')?.cp, 120);
  assert.equal(parseEngineInfo(line, 'black')?.cp, -120);
  assert.equal(
    parseEngineInfo(line.replace('cp 120', 'mate -3'), 'black')?.mate,
    3,
  );
  assert.equal(
    parseEngineInfo(line.replace('cp 120', 'cp 120 lowerbound'), 'red'),
    null,
  );
  assert.equal(
    parseEngineInfo(line.replace('multipv 1', 'multipv 2'), 'red'),
    null,
  );
  assert.equal(
    describeLine(initialBoard(), 'red', ['a4a5', 'a7a6', 'a5a10']).length,
    2,
  );
});

void test('The AI replies 1.2-1.8 s after the human, sooner on its opening move', () => {
  for (const [ply, { min, max }] of [
    [0, AI_PAUSE.opening],
    [1, AI_PAUSE.reply],
    [2, AI_PAUSE.reply],
    [57, AI_PAUSE.reply],
  ] as const) {
    assert.equal(aiMovePause(ply, 0), min);
    assert.equal(aiMovePause(ply, 0.5), (min + max) / 2);
    assert.equal(aiMovePause(ply, 0.999999), max);
    // Out-of-range draws stay inside the window.
    assert.equal(aiMovePause(ply, -1), min);
    assert.equal(aiMovePause(ply, 2), max);
  }
  assert.deepEqual(AI_PAUSE.reply, { min: 1200, max: 1800 });
  assert(AI_PAUSE.opening.max <= AI_PAUSE.reply.min);
  // Math.random is the default: every pause is inside the window, and they are not all the same.
  const pauses = Array.from({ length: 200 }, () => aiMovePause(3));
  assert(pauses.every((ms) => ms >= 1200 && ms <= 1800));
  assert(new Set(pauses).size > 20);
});
void test('The search counts towards the pause, and a slower search waits no longer', () => {
  assert.equal(pauseLeft(1500, 0), 1500);
  assert.equal(pauseLeft(1500, 650), 850);
  assert.equal(pauseLeft(1500, 1500), 0);
  assert.equal(pauseLeft(1500, 2400), 0);
  // 入门 waits out the rest; a search up to 特级大师's time can outlast a short pause.
  assert.equal(pauseLeft(aiMovePause(1, 0), AI_LEVELS.easy.time), 950);
  assert.equal(pauseLeft(aiMovePause(1, 0), AI_LEVELS.grandmaster.time), 0);
  assert.equal(
    pauseLeft(aiMovePause(1, 0.999999), AI_LEVELS.grandmaster.time),
    300,
  );
});

void test('Threads leave a core to the page, and the hash follows the device memory', () => {
  assert.deepEqual(
    [undefined, 0, 1, 2, 4, 8, 16].map(engineThreads),
    [1, 1, 1, 1, 3, 4, 4],
  );
  assert.deepEqual(
    [undefined, 0.5, 2, 4, 8].map(engineHash),
    [64, 32, 32, 64, 128],
  );
});

class FakeWorker {
  static latest: FakeWorker;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  commands: string[] = [];
  /** Messages that are not engine commands: the request for the network. */
  requests: unknown[] = [];
  terminated = false;
  constructor() {
    FakeWorker.latest = this;
  }
  postMessage(command: unknown) {
    if (typeof command === 'string') this.commands.push(command);
    else this.requests.push(command);
  }
  terminate() {
    this.terminated = true;
  }
  emit(line: string) {
    this.onmessage?.({ data: { type: 'line', line } });
  }
}
const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
void test('Cancelled search drains bestmove before starting next position and suppresses stale analysis', async () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldWorker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'window', {
    value: { location: { href: 'https://example.com/ai/' } },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'Worker', {
    value: FakeWorker,
    configurable: true,
  });
  const engine = new BrowserEngine();
  try {
    const worker = FakeWorker.latest;
    // The network is asked for at once, before the engine has loaded.
    assert.deepEqual(worker.requests, [{ type: 'net', url: ENGINE_NET }]);
    worker.onmessage?.({ data: { type: 'loaded' } });
    assert.equal(worker.commands[0], 'uci');
    worker.emit('uciok');
    assert(
      worker.commands.includes('setoption name UCI_Variant value xiangqi'),
    );
    worker.emit('readyok');
    await engine.ready;
    const one = new AbortController(),
      two = new AbortController(),
      three = new AbortController();
    let updates = 0;
    const options = { turn: 'red' as const, time: 100, depth: 4, skill: 0 };
    const first = engine.search({
      ...options,
      position: 'position startpos',
      signal: one.signal,
      onInfo: () => updates++,
    });
    const rejection = assert.rejects(first, { name: 'AbortError' });
    await tick();
    one.abort();
    const skipped = engine.search({
      ...options,
      position: 'position never-send',
      signal: two.signal,
    });
    const skippedRejection = assert.rejects(skipped, { name: 'AbortError' });
    two.abort();
    const third = engine.search({
      ...options,
      position: 'position startpos moves a4a5',
      searchMoves: ['a7a6'],
      signal: three.signal,
    });
    await tick();
    assert.equal(worker.commands.filter((c) => c.startsWith('go ')).length, 1);
    assert.equal(worker.commands.at(-1), 'stop');
    worker.emit('info depth 4 score cp 500 pv a4a5');
    assert.equal(updates, 0);
    worker.emit('bestmove a4a5');
    await rejection;
    await skippedRejection;
    await tick();
    assert(!worker.commands.includes('position never-send'));
    assert.equal(worker.commands.filter((c) => c.startsWith('go ')).length, 2);
    assert.equal(
      worker.commands.at(-1),
      'go movetime 100 depth 4 searchmoves a7a6',
    );
    worker.emit('bestmove a7a6');
    assert.equal(await third, 'a7a6');
    await assert.rejects(
      engine.search({
        ...options,
        position: 'position startpos',
        signal: three.signal,
        searchMoves: [],
      }),
      /限定搜索/,
    );
    const pending = engine.search({
      ...options,
      position: 'position startpos',
      signal: new AbortController().signal,
    });
    const pendingRejection = assert.rejects(pending, { name: 'AbortError' });
    await tick();
    engine.dispose();
    await pendingRejection;
    assert(worker.terminated);
  } finally {
    engine.dispose();
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (oldWorker) Object.defineProperty(globalThis, 'Worker', oldWorker);
    else Reflect.deleteProperty(globalThis, 'Worker');
  }
});
void test('The network is switched on for the searches after it arrived that want it', async () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldWorker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'window', {
    value: { location: { href: 'https://example.com/ai/' } },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'Worker', {
    value: FakeWorker,
    configurable: true,
  });
  const engine = new BrowserEngine();
  try {
    const worker = FakeWorker.latest;
    worker.onmessage?.({ data: { type: 'loaded' } });
    worker.emit('uciok');
    assert(worker.commands.includes('setoption name Use NNUE value false'));
    worker.emit('readyok');
    await engine.ready;
    const options = {
      turn: 'red' as const,
      time: 100,
      depth: 4,
      skill: 0,
      position: 'position startpos',
      signal: new AbortController().signal,
    };
    // Before the network: the built-in evaluation.
    const first = engine.search(options);
    await tick();
    assert(
      !worker.commands.some((c) => c.startsWith('setoption name EvalFile')),
    );
    worker.onmessage?.({ data: { type: 'net', file: 'xiangqi-test.nnue' } });
    assert.equal(await engine.net, true);
    worker.emit('bestmove b3e3');
    assert.equal(await first, 'b3e3');
    const from = worker.commands.length;
    const second = engine.search(options);
    await tick();
    assert.deepEqual(worker.commands.slice(from, from + 2), [
      'setoption name EvalFile value xiangqi-test.nnue',
      'setoption name Use NNUE value true',
    ]);
    worker.emit('bestmove b3e3');
    await second;
    // A level tuned without it switches it off for its search, and the next one back on; the
    // file is named once.
    const third = engine.search({ ...options, nnue: false });
    await tick();
    assert.equal(worker.commands.at(-4), 'setoption name Use NNUE value false');
    worker.emit('bestmove b3e3');
    await third;
    const fourth = engine.search(options);
    await tick();
    assert.equal(worker.commands.at(-4), 'setoption name Use NNUE value true');
    assert.equal(
      worker.commands.filter((c) => c.startsWith('setoption name EvalFile'))
        .length,
      1,
    );
    worker.emit('bestmove b3e3');
    await fourth;
    // Every level below 特级大师 searches on one thread; the next search goes back to the device's.
    const device = engineThreads(navigator.hardwareConcurrency);
    assert(worker.commands.includes(`setoption name Threads value ${device}`));
    const fifth = engine.search({ ...options, threads: 1 });
    await tick();
    assert.equal(
      worker.commands.includes('setoption name Threads value 1'),
      device !== 1,
    );
    worker.emit('bestmove b3e3');
    await fifth;
    const sixth = engine.search(options);
    await tick();
    assert.equal(
      worker.commands.filter(
        (c) => c === `setoption name Threads value ${device}`,
      ).length,
      device !== 1 ? 2 : 1,
    );
    worker.emit('bestmove b3e3');
    await sixth;
  } finally {
    engine.dispose();
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (oldWorker) Object.defineProperty(globalThis, 'Worker', oldWorker);
    else Reflect.deleteProperty(globalThis, 'Worker');
  }
});
void test('A page suspended in the background does not time a search out on return', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldWorker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'window', {
    value: { location: { href: 'https://example.com/ai/' } },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'Worker', {
    value: FakeWorker,
    configurable: true,
  });
  // One long tick is a suspension: what fell due fires once, late, as the page wakes.
  const suspended = () => t.mock.timers.tick(60000);
  const running = (seconds: number) => {
    for (let i = 0; i < seconds; i++) t.mock.timers.tick(1000);
  };
  const engine = new BrowserEngine();
  try {
    const worker = FakeWorker.latest;
    // While the engine loads.
    suspended();
    assert(!worker.terminated);
    worker.onmessage?.({ data: { type: 'loaded' } });
    worker.emit('uciok');
    worker.emit('readyok');
    await engine.ready;
    const options = {
      turn: 'red' as const,
      time: 1000,
      depth: 4,
      skill: 0,
      position: 'position startpos',
    };
    // While it searches.
    const search = engine.search({
      ...options,
      signal: new AbortController().signal,
    });
    await tick();
    suspended();
    worker.emit('bestmove b3e3');
    assert.equal(await search, 'b3e3');
    // Between the page hiding (which calls the search off) and the engine's last word.
    const hidden = new AbortController();
    const dropped = assert.rejects(
      engine.search({ ...options, signal: hidden.signal }),
      { name: 'AbortError' },
    );
    await tick();
    hidden.abort();
    suspended();
    worker.emit('bestmove b3e3');
    await dropped;
    // An engine that stays silent while the page runs is still given up on.
    const silent = assert.rejects(
      engine.search({ ...options, signal: new AbortController().signal }),
      { code: 'search-timeout' },
    );
    await tick();
    running(10);
    assert(!worker.terminated);
    running(1);
    await silent;
    assert(worker.terminated);
  } finally {
    engine.dispose();
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (oldWorker) Object.defineProperty(globalThis, 'Worker', oldWorker);
    else Reflect.deleteProperty(globalThis, 'Worker');
  }
});
void test('Without the network the engine says so and keeps its own evaluation', async () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldWorker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'window', {
    value: { location: { href: 'https://example.com/ai/' } },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'Worker', {
    value: FakeWorker,
    configurable: true,
  });
  const engine = new BrowserEngine();
  try {
    FakeWorker.latest.onmessage?.({
      data: { type: 'net-failed', message: 'offline' },
    });
    assert.equal(await engine.net, false);
  } finally {
    engine.dispose();
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (oldWorker) Object.defineProperty(globalThis, 'Worker', oldWorker);
    else Reflect.deleteProperty(globalThis, 'Worker');
  }
});
void test('MultiPV lines keep their rank; the best line alone is the score', () => {
  const line =
    'info depth 14 seldepth 20 multipv 2 score cp 30 nodes 1 nps 1 time 9 pv b3e3 h10g8';
  assert.deepEqual(parseEngineLine(line, 'black'), {
    depth: 14,
    cp: -30,
    pv: ['b3e3', 'h10g8'],
    multipv: 2,
  });
  assert.equal(parseEngineInfo(line, 'black'), null);
  assert.equal(
    parseEngineLine(
      'info depth 14 multipv 1 score cp 30 upperbound pv b3e3',
      'red',
    ),
    null,
  );
  assert.equal(
    parseEngineLine('info depth 3 score mate 2 pv b3e3', 'red')?.multipv,
    1,
  );
});
void test('An adaptive search stops once its time is up and the best line is deep enough', async () => {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldWorker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
  Object.defineProperty(globalThis, 'window', {
    value: { location: { href: 'https://example.com/ai/' } },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'Worker', {
    value: FakeWorker,
    configurable: true,
  });
  const engine = new BrowserEngine();
  try {
    const worker = FakeWorker.latest;
    worker.onmessage?.({ data: { type: 'loaded' } });
    worker.emit('uciok');
    worker.emit('readyok');
    await engine.ready;
    const best: number[] = [];
    const others: number[] = [];
    const search = engine.search({
      position: 'position startpos',
      turn: 'red',
      time: 40,
      depth: 24,
      minDepth: 12,
      cap: 400,
      skill: 20,
      multiPv: 3,
      signal: new AbortController().signal,
      onInfo: (info) => best.push(info.depth),
      onLine: (info) => info.multipv > 1 && others.push(info.multipv),
    });
    await tick();
    assert(worker.commands.includes('setoption name MultiPV value 3'));
    assert.equal(worker.commands.at(-1), 'go movetime 400 depth 24');
    // Deep enough at once, but the time is not up yet.
    worker.emit('info depth 12 multipv 1 score cp 20 pv b3e3');
    worker.emit('info depth 12 multipv 2 score cp 10 pv h3e3');
    assert.notEqual(worker.commands.at(-1), 'stop');
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(worker.commands.at(-1), 'stop');
    worker.emit('bestmove b3e3');
    assert.equal(await search, 'b3e3');
    assert.deepEqual(best, [12]);
    assert.deepEqual(others, [2]);
    // Short of the depth when the time is up: it goes on until the depth comes in.
    const slow = engine.search({
      position: 'position startpos',
      turn: 'red',
      time: 10,
      depth: 24,
      minDepth: 12,
      cap: 400,
      skill: 20,
      signal: new AbortController().signal,
    });
    await tick();
    assert(worker.commands.includes('setoption name MultiPV value 1'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    worker.emit('info depth 9 score cp 20 pv b3e3');
    assert.notEqual(worker.commands.at(-1), 'stop');
    worker.emit('info depth 12 score cp 20 pv b3e3');
    assert.equal(worker.commands.at(-1), 'stop');
    worker.emit('bestmove b3e3');
    assert.equal(await slow, 'b3e3');
  } finally {
    engine.dispose();
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (oldWorker) Object.defineProperty(globalThis, 'Worker', oldWorker);
    else Reflect.deleteProperty(globalThis, 'Worker');
  }
});

void test('the weakest levels slip now and then, the others never', () => {
  const room = createAiMatch('black', 'starter').room;
  const draws =
    (...values: number[]) =>
    () =>
      values.shift() ?? 0;
  // A draw at or above the level's slip rate keeps the engine's move.
  assert.equal(slipMove(room, AI_LEVELS.starter, draws(0.85)), null);
  // Below it, the second draw picks among the 44 opening moves.
  assert.equal(slipMove(room, AI_LEVELS.starter, draws(0.84, 0)), 'a4a5');
  const last = slipMove(room, AI_LEVELS.starter, draws(0, 0.999));
  assert(last && engineMove(last));
  assert.equal(slipMove(room, AI_LEVELS.novice, draws(0.24)), null);
  for (const level of ['easy', 'medium', 'grandmaster'] as const)
    assert.equal(slipMove(room, AI_LEVELS[level], draws(0, 0)), null);
  // The ladder runs weakest first, the two slipping levels at its foot.
  assert.deepEqual(Object.keys(AI_LEVELS).slice(0, 2), ['starter', 'novice']);
});

void test('no level searches on past the depth where its skill settles the move', () => {
  // Below skill 20 the engine picks the move at depth max(skill, 0) + 1: a deeper limit reads
  // like a stronger level and is not one (easy keeps its old one, as the ladder's fixed foot).
  for (const [level, { skill, depth }] of Object.entries(AI_LEVELS))
    if (skill < 20 && level !== 'easy')
      assert(depth <= Math.max(skill, 0) + 1, level);
});

void test('lobby launches carry only a valid side and level', () => {
  for (const human of ['red', 'black'] as const)
    for (const level of Object.keys(AI_LEVELS) as (keyof typeof AI_LEVELS)[])
      assert.deepEqual(parseAiLaunch(aiLaunch({ human, level })), {
        human,
        level,
      });
  for (const hash of [
    '',
    '#play=red',
    '#play=black.fake',
    '#play=red.constructor',
    '#play=red.easy.extra',
    '#play=blue.easy',
  ])
    assert.equal(parseAiLaunch(hash), null);
});

void test('the setup opens on the level and side last started with', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  assert.deepEqual(loadAiSetup(storage), { level: 'medium', human: 'red' });
  assert.deepEqual(loadAiSetup(null), { level: 'medium', human: 'red' });
  saveAiSetup(storage, { level: 'master', human: 'black' });
  assert.deepEqual(loadAiSetup(storage), { level: 'master', human: 'black' });
  // A game from a set-up position stores its level only.
  saveAiSetup(storage, { level: 'starter' });
  assert.deepEqual(loadAiSetup(storage), { level: 'starter', human: 'black' });
  // A level this version does not have, or anything else unreadable, gives the defaults.
  values.set(AI_SETUP_KEY, '{"level":"legend","human":"blue"}');
  assert.deepEqual(loadAiSetup(storage), { level: 'medium', human: 'red' });
  values.set(AI_SETUP_KEY, '{bad');
  assert.deepEqual(loadAiSetup(storage), { level: 'medium', human: 'red' });
  const blocked = {
    getItem: () => {
      throw new Error('blocked');
    },
    setItem: () => {
      throw new Error('blocked');
    },
  };
  assert.deepEqual(loadAiSetup(blocked), { level: 'medium', human: 'red' });
  assert.doesNotThrow(() => saveAiSetup(blocked, { level: 'easy' }));
});
