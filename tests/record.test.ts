import assert from 'node:assert/strict';
import {
  createAiMatch,
  historyPosition,
  playAiMove,
  resignAiMatch,
} from '../lib/ai-game';
import {
  archiveGame,
  deserializeArchive,
  replayArchive,
  serializeArchive,
} from '../lib/archive';
import { AppError } from '../lib/errors';
import { LOCALES, notationFor } from '../lib/i18n';
import {
  boardFen,
  canStand,
  isOpening,
  parseFen,
  positionProblem,
  START_FEN,
  startPosition,
  withIds,
  type Position,
} from '../lib/position';
import {
  bestReading,
  parseRecord,
  parseRecordLink,
  readMove,
  recordLink,
  recordText,
  RecordMoveError,
  replayRecord,
} from '../lib/record';
import { REASON } from '../lib/tokens';
import {
  initialBoard,
  legalTargets,
  moveBoard,
  notation,
  type Board,
  type Kind,
  type Result,
  type Side,
} from '../lib/xiangqi';

let passed = 0;
function test(name: string, run: () => void) {
  try {
    run();
    passed++;
  } catch (error) {
    console.error(`✗ ${name}`);
    throw error;
  }
}
const code = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error instanceof AppError ? error.code : String(error);
  }
  return null;
};
const plain = (b: Board) => b.map((p) => (p ? p.side[0] + p.kind : null));

/** A board from rows written top (black) to bottom (red), `.` empty, red in capitals. */
function rows(...lines: string[]): Board {
  const kinds: Record<string, Kind> = {
    k: 'k',
    a: 'a',
    e: 'e',
    h: 'h',
    r: 'r',
    c: 'c',
    p: 'p',
  };
  return withIds(
    lines
      .join('')
      .split('')
      .map((ch) =>
        ch === '.'
          ? null
          : {
              side: ch === ch.toUpperCase() ? 'red' : 'black',
              kind: kinds[ch.toLowerCase()],
              id: '',
            },
      ),
  );
}

// A deterministic stream of numbers, so a failing game can be replayed.
function random(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
}
/** Random legal moves from `start` until the game ends or `plies` are played. */
function randomGame(start: Position, plies: number, seed: number) {
  const next = random(seed);
  let match = createAiMatch('red', 'medium', 1, start);
  const moves: { from: number; to: number }[] = [];
  for (let i = 0; i < plies && !match.room.result; i++) {
    const { board, turn } = match.room;
    const options = board.flatMap((p, from) =>
      p?.side === turn
        ? legalTargets(board, from).map((to) => ({ from, to }))
        : [],
    );
    // Prefer pawn moves now and then, so files with two or three soldiers come up.
    const pawns = options.filter((m) => board[m.from]!.kind === 'p');
    const pool = pawns.length && next() < 0.35 ? pawns : options;
    const move = pool[Math.floor(next() * pool.length)];
    moves.push(move);
    match = playAiMove(match, move.from, move.to);
  }
  return { moves, room: match.room };
}

const ENDGAME = parseFen('4k4/9/9/9/9/9/9/9/4A4/3AK1R2 w');

test('the opening FEN reads as the opening, with the opening ids', () => {
  const start = parseFen(START_FEN);
  assert.deepEqual(start.board, initialBoard());
  assert.equal(start.turn, 'red');
  assert.ok(isOpening(start));
  assert.equal(boardFen(start.board, start.turn), START_FEN);
});

test('FEN round-trips, accepts other letters and keeps ids unique', () => {
  for (const fen of [
    '3k5/4a4/9/9/9/9/9/9/4A4/3AK1R2 b - - 0 1',
    '2bak4/4a4/4b4/9/2p6/9/9/4B4/4A4/2BAK4 w - - 0 1',
    'r1bakab1r/9/1cn4cn/p1p1p1p1p/9/9/P1P1P1P1P/1CN4CN/9/R1BAKAB1R w - - 0 1',
  ]) {
    const { board, turn } = parseFen(fen);
    assert.equal(boardFen(board, turn), fen);
    const ids = board.flatMap((p) => (p ? [p.id] : []));
    assert.equal(new Set(ids).size, ids.length);
  }
  // Elephants as e, horses as h, red to move as r; anything after the side is ignored.
  assert.equal(
    boardFen(
      parseFen(
        'rheakaehr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RHEAKAEHR r 7',
      ).board,
      'red',
    ),
    START_FEN,
  );
});

test('FEN problems are named', () => {
  assert.equal(
    code(() => parseFen('')),
    'fen-invalid',
  );
  assert.equal(
    code(() => parseFen('9/9/9 w')),
    'fen-invalid',
  );
  assert.equal(
    code(() => parseFen('4k5/9/9/9/9/9/9/9/9/4K4 w')),
    'fen-invalid',
  );
  assert.equal(
    code(() => parseFen('4k4/9/9/9/9/9/9/9/9/4K4 x')),
    'fen-invalid',
  );
  assert.equal(
    code(() => parseFen('4k4/9/9/9/9/9/9/9/9/9 w')),
    'position-kings',
  );
  assert.equal(
    code(() => parseFen('k8/9/9/9/9/9/9/9/9/4K4 w')),
    'position-kings',
  );
  assert.equal(
    code(() => parseFen('4k4/9/9/9/9/9/9/9/4K4/4K4 w')),
    'position-kings',
  );
  assert.equal(
    code(() => parseFen('4k4/9/9/9/9/4A4/9/9/9/3K5 w')),
    'position-place',
  );
  assert.equal(
    code(() => parseFen('4k4/9/9/9/9/9/9/9/4P4/3K5 w')),
    'position-place',
  );
  assert.equal(
    code(() => parseFen('4k4/9/9/9/9/9/9/9/RRR6/3K5 w')),
    'position-count',
  );
  // The generals face each other with red to move: black just left its general en prise.
  assert.equal(
    code(() => parseFen('4k4/9/9/9/9/9/9/9/9/4K4 w')),
    'position-check',
  );
  // Black to move is mated already.
  assert.equal(
    code(() => parseFen('R3k4/8R/9/9/9/9/9/9/9/3K5 b')),
    'position-over',
  );
  assert.equal(positionProblem(ENDGAME.board, ENDGAME.turn), null);
});

test('each piece has the points it can stand on', () => {
  const count = (side: Side, kind: Kind) =>
    Array.from({ length: 90 }, (_, i) => i).filter((i) =>
      canStand(side, kind, i),
    ).length;
  for (const side of ['red', 'black'] as Side[]) {
    assert.equal(count(side, 'k'), 9);
    assert.equal(count(side, 'a'), 5);
    assert.equal(count(side, 'e'), 7);
    assert.equal(count(side, 'p'), 55);
    assert.equal(count(side, 'r'), 90);
  }
  // The opening stands.
  initialBoard().forEach(
    (p, i) => p && assert.ok(canStand(p.side, p.kind, i), p.id),
  );
});

test('a game from a set-up position starts the engine from its FEN', () => {
  const match = createAiMatch('black', 'easy', 1, ENDGAME);
  assert.equal(
    historyPosition(match.room),
    `position fen ${boardFen(ENDGAME.board, 'red')}`,
  );
  const next = playAiMove(match, 87, 78);
  assert.equal(
    historyPosition(next.room),
    `position fen ${boardFen(ENDGAME.board, 'red')} moves g1g2`,
  );
  assert.deepEqual(startPosition(next.room).board, ENDGAME.board);
  assert.equal(
    historyPosition(createAiMatch('red', 'easy').room),
    'position startpos',
  );
});

test('Chinese records read in any common spelling', () => {
  const read = parseRecord(
    '1. 炮二平五 馬８進７\n2. 傌二進三 車9平8 3. 俥一平二 砲8进4 4.兵七进一 卒７进１',
  );
  assert.equal(read.style, 'chinese');
  const texts: string[] = [];
  let { board } = read.start;
  for (const m of read.moves) {
    texts.push(notation(board, m.from, m.to));
    board = moveBoard(board, m.from, m.to);
  }
  assert.deepEqual(texts, [
    '炮二平五',
    '马8进7',
    '马二进三',
    '車9平8',
    '車一平二',
    '炮8进4',
    '兵七进一',
    '卒7进1',
  ]);
  // Written without spaces too.
  assert.equal(parseRecord('炮二平五马8进7马二进三').moves.length, 3);
});

test('WXF, Vietnamese and square records read', () => {
  const wxf = parseRecord('1. C2=5 H8+7 2. H2+3 R9=8 3. R1=2 C2.1');
  assert.equal(wxf.style, 'wxf');
  assert.equal(wxf.moves.length, 6);
  const vi = parseRecord('1. P2-5 M8.7 2. M2.3 X9-8');
  assert.equal(vi.style, 'vietnamese');
  assert.deepEqual(vi.moves, wxf.moves.slice(0, 4));
  assert.deepEqual(parseRecord('C2=5H8+7H2+3R9=8').moves, vi.moves);
  assert.deepEqual(parseRecord('P2-5M8.7M2.3X9-8'), vi);
  const iccs = parseRecord('h2e2 h9g7 h0g2 i9h9');
  assert.equal(iccs.style, 'iccs');
  assert.deepEqual(iccs.moves, wxf.moves.slice(0, 4));
  const uci = parseRecord('h3e3, h10g8, h1g3, i10h10');
  assert.equal(uci.style, 'uci');
  assert.deepEqual(uci.moves, wxf.moves.slice(0, 4));
});

test('same pieces on one file are read by their place', () => {
  // Two red chariots on file 1 (column 8), three red soldiers on file 5 (column 4).
  const board = rows(
    '...k.....',
    '.........',
    '....P...R',
    '....P....',
    '....P...R',
    '.........',
    '.........',
    '.........',
    '.........',
    '....K....',
  );
  const front = readMove(board, 'red', '前車进一', 'chinese');
  assert.deepEqual(front, { from: 26, to: 17 });
  assert.deepEqual(readMove(board, 'red', '車前进一', 'chinese'), front);
  assert.deepEqual(readMove(board, 'red', '+R+1', 'wxf'), front);
  assert.deepEqual(readMove(board, 'red', 'Xt.1', 'vietnamese'), front);
  assert.deepEqual(readMove(board, 'red', '后車平二', 'chinese'), {
    from: 44,
    to: 43,
  });
  assert.deepEqual(readMove(board, 'red', '中兵平四', 'chinese'), {
    from: 31,
    to: 32,
  });
  assert.deepEqual(readMove(board, 'red', '2P=4', 'wxf'), { from: 31, to: 32 });
  assert.deepEqual(readMove(board, 'red', 'Bg-4', 'vietnamese'), {
    from: 31,
    to: 32,
  });
  assert.equal(readMove(board, 'red', '車一进一', 'chinese'), null);
});

test('two advisors or elephants on one file also read by the file', () => {
  const advisors = parseFen('5k3/9/9/9/9/9/9/3A5/9/3AK4 w').board;
  const elephants = parseFen('5k3/9/9/9/9/6B2/9/9/9/4K1B2 w').board;
  const black = parseFen('3ak4/9/3a5/9/9/9/9/9/9/5K3 b').board;
  const cases: [Board, Side, [string, string, string], [string, string]][] = [
    [advisors, 'red', ['仕六退五', 'A6-5', 'S6/5'], ['前仕退五', '后仕退五']],
    [advisors, 'red', ['仕六进五', 'A6+5', 'S6.5'], ['后仕进五', '前仕进五']],
    [elephants, 'red', ['相三退五', 'E3-5', 'T3/5'], ['前相退五', '后相退五']],
    [elephants, 'red', ['相三进五', 'E3+5', 'T3.5'], ['后相进五', '前相进五']],
    [black, 'black', ['士4退5', 'A4-5', 'S4/5'], ['前士退5', '后士退5']],
  ];
  for (const [
    board,
    side,
    [chinese, wxf, vietnamese],
    [placed, wrong],
  ] of cases) {
    const move = readMove(board, side, placed, 'chinese');
    assert.ok(move, placed);
    assert.deepEqual(readMove(board, side, chinese, 'chinese'), move, chinese);
    assert.deepEqual(readMove(board, side, wxf, 'wxf'), move, wxf);
    assert.deepEqual(
      readMove(board, side, vietnamese, 'vietnamese'),
      move,
      vietnamese,
    );
    assert.equal(readMove(board, side, wrong, 'chinese'), null, wrong);
    // What we write keeps the place.
    assert.equal(notation(board, move.from, move.to), placed);
  }
  assert.equal(
    parseRecord(
      '炮二平五 马8进7 马二进三 士4进5 车一平二 士5进6 兵三进一 士6进5',
    ).moves.length,
    8,
  );
  // Two horses on one file can both go the same way, so the file alone names neither.
  assert.equal(
    code(() => parseRecord('FEN: 3k5/9/9/9/9/3N5/9/3N5/9/4K4 w\n马六进七')),
    'record-move',
  );
});

test('the result a record states is read, a mention of one is not', () => {
  const moves = '炮二平五 马8进7 马二进三 车9平8';
  const winner = (text: string) => parseRecord(text).winner;
  assert.equal(winner(`[Result "1-0"]\n1. ${moves}`), 'red');
  assert.equal(winner(`[Result "0-1"]\n1. ${moves}`), 'black');
  assert.equal(winner(`[Result "1/2-1/2"]\n1. ${moves}`), 'draw');
  assert.equal(winner(`[Result "红胜"]\n1. ${moves}`), 'red');
  assert.equal(winner(`[Result "*"]\n1. ${moves}`), undefined);
  assert.equal(winner(`${moves} 0-1\n`), 'black');
  assert.equal(winner(`${moves}\n黑胜`), 'black');
  assert.equal(winner(`对局结果：和棋\n${moves}`), 'draw');
  assert.equal(winner(`${moves}\n{此后红胜势}`), undefined);
  assert.equal(winner(`红胜率 52%\n${moves}`), undefined);
  assert.equal(winner(moves), undefined);
  // The tag comes before a comment that says otherwise.
  assert.equal(winner(`{此局\n和棋\n}\n[Result "0-1"]\n${moves}`), 'black');
  assert.equal(winner(`${moves}\n{注\n黑胜\n}`), undefined);
  assert.equal(
    winner(`{Example: [Result "0-1"]}\n[Result "1-0"]\n${moves}`),
    'red',
  );
  assert.equal(winner(`([Result "0-1"])\n${moves}`), undefined);
  // A position labelled with its goal is not a game that is over.
  assert.equal(winner('3k5/9/9/9/9/9/9/9/4R4/4K4 w\n红胜'), undefined);
  // A link carries the result; an unknown one, or one without moves, is ignored.
  const { start, moves: played } = parseRecord(moves);
  const link = recordLink('https://chuhanxiangqi.com', start, played, 'draw');
  assert.equal(parseRecordLink(link)?.winner, 'draw');
  assert.equal(winner('?moves=h3e3&result=me'), undefined);
  assert.equal(
    winner('?fen=4k4/9/9/9/9/9/9/9/4A4/3AK1R2+w&result=red'),
    undefined,
  );
});

test('a file in an older encoding reads as the text its moves are in', () => {
  // 炮二平五 馬8進7 / 馬二進三 車9平8 in Big5, and the same moves in GBK.
  const big5 =
    '312e20acb6a447a5ada4ad20b0a838b669370a322e20b0a8a447b669a45420a8ae39a5ad38';
  const gbk =
    '312e20c5dab6fec6bdcee520c2ed38bdf8370a322e20c2edb6febdf8c8fd20b3b539c6bd38';
  const read = (bytes: Buffer) =>
    bestReading(
      ['gb18030', 'big5'].map((name) => new TextDecoder(name).decode(bytes)),
    );
  // The FEN reads in either encoding; only one of them has the moves.
  for (const tag of ['', `[FEN "${START_FEN}"]\n`])
    for (const hex of [big5, gbk]) {
      const text = read(
        Buffer.concat([Buffer.from(tag), Buffer.from(hex, 'hex')]),
      );
      assert.equal(text && parseRecord(text).moves.length, 4, tag + hex);
    }
  assert.equal(read(Buffer.from('c4e3bac3', 'hex')), null);
  // A move to correct is still a record.
  assert.equal(bestReading(['你好', '炮二进九']), '炮二进九');
});

test('export, then import, gives the same game in every language', () => {
  const starts = [
    parseFen(START_FEN),
    ENDGAME,
    parseFen('2bak4/4a4/4b4/9/2p6/9/9/4B4/4A4/2BAK4 b'),
    parseFen('r1bakab1r/9/1cn4cn/p1p1p1p1p/9/9/P1P1P1P1P/1CN4CN/9/R1BAKAB1R w'),
  ];
  let games = 0;
  starts.forEach((start, s) => {
    for (let seed = 1; seed <= 12; seed++) {
      const { moves, room } = randomGame(start, 80, seed * 31 + s);
      const result = [
        room.result,
        { winner: 'red', reason: REASON.resigned.black },
        { winner: 'black', reason: REASON.timeout },
        { winner: 'draw', reason: REASON.agreed },
      ][seed % 4] as Result | null;
      for (const locale of LOCALES) {
        const text = recordText(
          locale,
          notationFor(locale),
          {
            round: 1,
            players: { red: '我方', black: null },
            result,
            start: startPosition(room),
            history: room.history,
          },
          'https://chuhanxiangqi.com',
        );
        const read = parseRecord(text);
        assert.equal(read.winner, result?.winner, text);
        // An imported record states a result without a reason, and keeps it when exported.
        const stated = recordText(
          locale,
          notationFor(locale),
          {
            round: 1,
            players: { red: '我方', black: null },
            result: null,
            winner: result?.winner,
            start: startPosition(room),
            history: room.history,
          },
          'https://chuhanxiangqi.com',
        );
        assert.equal(parseRecord(stated).winner, result?.winner, stated);
        assert.deepEqual(plain(read.start.board), plain(start.board), text);
        assert.equal(read.start.turn, start.turn);
        assert.deepEqual(read.moves, moves, `${locale} seed ${seed}\n${text}`);
        if (moves.length) assert.equal(read.style, notationFor(locale));
        games++;
      }
      // The link alone opens the same game.
      const link = parseRecordLink(
        recordLink('https://chuhanxiangqi.com', start, moves),
      );
      assert.deepEqual(link?.moves, moves);
      assert.deepEqual(plain(link!.start.board), plain(start.board));
    }
  });
  assert.equal(games, starts.length * 12 * LOCALES.length);
});

test('a record that cannot be played says where', () => {
  assert.deepEqual(
    (() => {
      try {
        parseRecord('1. 炮二平五 炮8平5 2. 炮二平五');
      } catch (error) {
        return [(error as AppError).code, (error as AppError).params];
      }
    })(),
    ['record-move', { n: 3, move: '炮二平五' }],
  );
  assert.equal(
    code(() => parseRecord('hello there')),
    'record-empty',
  );
  assert.equal(
    code(() => parseRecord('')),
    'record-empty',
  );
  assert.equal(
    code(() => parseRecord('https://chuhanxiangqi.com/ai/?moves=h3e3+h3e3')),
    'record-move',
  );
  assert.equal(
    code(() => parseRecord('4k4/9/9/9/9/9/9/9/4A4/3AK1R2 x')),
    'fen-invalid',
  );
  // A FEN alone is a position with no moves.
  const fen = parseRecord(`  ${boardFen(ENDGAME.board, 'red')}  `);
  assert.equal(fen.moves.length, 0);
  assert.deepEqual(plain(fen.start.board), plain(ENDGAME.board));
  // So is a link to it.
  const link = recordLink('https://x.test', ENDGAME, []);
  assert.match(link, /^https:\/\/x\.test\/ai\/\?fen=/);
  assert.equal(parseRecord(link).moves.length, 0);
});

test('the preview shows the actual last position and side to move', () => {
  const three = replayRecord(parseRecord('炮二平五马8进7马二进三')).room;
  assert.equal(three.history.length, 3);
  assert.equal(three.turn, 'black');
  const expected = moveBoard(three.board, 8, 7);
  for (const source of [
    'h2e2 h9g7 h0g2 i9h9',
    '1. C2=5 H8+7 2. H2+3 R9=8',
    '1. P2-5 M8.7 2. M2.3 X9-8',
    'https://chuhanxiangqi.com/ai/?moves=h3e3+h10g8+h1g3+i10h10',
  ]) {
    const game = replayRecord(parseRecord(source)).room;
    assert.equal(game.history.length, 4);
    assert.equal(game.turn, 'red');
    assert.deepEqual(game.board, expected);
  }
  const setup = replayRecord(
    parseRecord('4k4/9/9/9/9/9/9/9/4A4/3AK1R2 b'),
  ).room;
  assert.equal(setup.turn, 'black');
  assert.equal(setup.history.length, 0);
  // The third repetition ends the game, even if more legal moves were pasted.
  const repeated = parseRecord('h0g2 h9g7 g2h0 g7h9 '.repeat(2) + 'h2e2');
  assert.equal(repeated.moves.length, 9);
  const end = replayRecord(repeated).room;
  assert.equal(end.result?.winner, 'draw');
  assert.equal(end.history.length, 8);
  assert.deepEqual(end.board, initialBoard());
});

test('an illegal move points into the original text and preserves the legal preview', () => {
  for (const [source, token] of [
    ['1. 炮二平五 炮8平5 2. 炮二平五', '炮二平五'],
    ['{🚩 炮二平五}\n炮二平五 馬８進７ (馬二進三) 炮二平十', '炮二平十'],
    ['1. C2=5 H8+7 2. C2=5', 'C2=5'],
    ['1. P2-5 M8.7 2. P2-5', 'P2-5'],
    ['h2e2 h9g7 h2e2', 'h2e2'],
    ['  https://chuhanxiangqi.com/ai/?moves=h3e3+h10g8+h3e3  ', 'h3e3'],
  ]) {
    assert.throws(
      () => parseRecord(source),
      (error: unknown) => {
        assert(error instanceof RecordMoveError, source);
        assert.deepEqual(error.params, { n: 3, move: token });
        assert.equal(error.offset, source.lastIndexOf(token));
        assert.equal(error.token, token);
        const { room } = replayRecord(error.prefix);
        assert.equal(room.history.length, 2);
        assert.equal(room.turn, 'red');
        assert.equal(room.board[67]?.kind, 'c');
        return true;
      },
    );
  }
});

test('a game from a set-up position is archived with its start and replays', () => {
  const { room } = resignAiMatch(
    playAiMove(createAiMatch('red', 'easy', 1, ENDGAME), 87, 78),
  );
  const options = {
    id: 'ai:test:1',
    date: new Date(0).toISOString(),
    mode: { kind: 'ai', level: 'easy' } as const,
    viewerSide: 'red' as const,
  };
  const game = archiveGame(room, options);
  assert.equal(game.startFen, boardFen(ENDGAME.board, 'red'));
  const back = deserializeArchive(serializeArchive(game))!;
  assert.equal(back.startFen, game.startFen);
  const replayed = replayArchive(back);
  assert.deepEqual(plain(replayed.board), plain(room.board));
  assert.deepEqual(plain(startPosition(replayed).board), plain(ENDGAME.board));
  assert.equal(replayed.result?.reason, room.result?.reason);
  // A game from the opening has no start written, as before.
  const opening = resignAiMatch(createAiMatch('red', 'easy')).room;
  assert.equal('startFen' in archiveGame(opening, options), false);
  // A start that cannot be played is refused.
  assert.equal(
    deserializeArchive(
      serializeArchive({ ...game, startFen: '4k4/9/9/9/9/9/9/9/9/4K4 w' }),
    ),
    null,
  );
});

console.log(`record: ${passed} tests passed`);
