import {
  createAiMatch,
  engineMove,
  squareToEngine,
  type AiLevel,
} from './ai-game';
import { AppError } from './errors';
import { applyAction } from './game';
import { playerName, reasonText, sideName, t, type Locale } from './i18n';
import { historyMoveText, moveText, type NotationStyle } from './notation';
import {
  boardFen,
  isOpening,
  parseFen,
  START_FEN,
  type Position,
} from './position';
import { NAME } from './tokens';
import {
  legalMove,
  moveBoard,
  opposite,
  type Board,
  type Move,
  type Result,
  type Side,
} from './xiangqi';

/** How a pasted game record wrote its moves: one of the notations we write, or squares. ICCS
 * counts ranks 0 to 9 from red's side (`h2e2`); Fairy-Stockfish, our share links and our
 * archives count them 1 to 10 (`h3e3`). */
export type RecordStyle = NotationStyle | 'iccs' | 'uci';
export type ImportedRecord = {
  start: Position;
  moves: { from: number; to: number }[];
  style: RecordStyle | null;
  /** Who the text says won, for a game that ended off the board (resigned, on time, agreed). */
  winner?: Result['winner'];
};

/** Keep the legal prefix and the range in the original text for inline correction.
 * The public error code and message are still the same as any other record error. */
export class RecordMoveError extends AppError {
  constructor(
    readonly prefix: ImportedRecord,
    readonly token: string,
    readonly offset: number,
  ) {
    super('record-move', { n: prefix.moves.length + 1, move: token });
  }
}

/** Preview and replay stop at the same position, even for a record that carries
 * on after a repetition, a draw by material or another decided game. */
export function replayRecord(
  record: ImportedRecord,
  level: AiLevel = 'medium',
) {
  const match = createAiMatch('red', level, 1, record.start);
  const { room } = match;
  room.players = {
    red: { id: 'red', name: NAME.player },
    black: { id: 'black', name: NAME.player },
  };
  for (const move of record.moves) {
    if (room.result) break;
    applyAction(room, room.turn, { action: 'move', ...move }, room.createdAt);
  }
  return match;
}

// Recognise out-of-range numbers too: a typo is a move to correct, not a comment.
const NUM = '零一二三四五六七八九十0-9０-９';
const PIECE = '帅帥将將仕士相象車车俥伡马馬傌炮砲包兵卒';
// A move in Chinese is four characters: the piece and its file, or a place among same pieces
// (前 front, 中 middle, 后 rear, or a number) before or after the piece; then 进 forward,
// 退 back or 平 along, and a file or a number of steps.
const CHINESE = new RegExp(
  `(?:[前中后後一二三四五][${PIECE}]|[${PIECE}][前中后後${NUM}])[进進退平][${NUM}]`,
  'g',
);
// WXF: `C2=5`, `H8+7`, same pieces on a file as `+R+1` / `-P=4` / `2P+1`; some write `.` for `=`.
// Capture the token after its boundary instead of using lookbehind (Safari 13).
const WXF =
  /(?:^|[^A-Za-z])((?:[+-]|[1-5](?=[KAEBHNRCP][+\-=.]))?[KAEBHNRCP][0-9+-]?[+\-=.]\d+)(?!\d)/g;
// Vietnamese: `P2-5`, `M2.3`, `X1/1`, same pieces as `Pt/1`, `Bg.1`, `2B-4`.
const VIETNAMESE =
  /(?:^|[^\p{L}])((?:[1-5](?=B))?(?:Tg|[SMXPBT])(?:[0-9]|[tsg])?[./-]\d+)(?!\d)/gu;
const ICCS = /(?:^|[^A-Za-z\d])([a-i]\d-?[a-i]\d)(?![A-Za-z\d])/gi;
const UCI =
  /(?:^|[^A-Za-z\d])([a-i](?:10|[1-9])[a-i](?:10|[1-9]))(?![A-Za-z\d])/g;

const DIGITS: Record<string, string> = {};
'一二三四五六七八九'.split('').forEach((c, i) => (DIGITS[c] = String(i + 1)));
'１２３４５６７８９'.split('').forEach((c, i) => (DIGITS[c] = String(i + 1)));
const CHINESE_CANON: Record<string, string> = {
  ...DIGITS,
  帅: 'k',
  帥: 'k',
  将: 'k',
  將: 'k',
  仕: 'a',
  士: 'a',
  相: 'e',
  象: 'e',
  車: 'r',
  车: 'r',
  俥: 'r',
  伡: 'r',
  马: 'h',
  馬: 'h',
  傌: 'h',
  炮: 'c',
  砲: 'c',
  包: 'c',
  兵: 'p',
  卒: 'p',
  进: '+',
  進: '+',
  退: '-',
  平: '=',
  前: 'f',
  中: 'm',
  后: 'b',
  後: 'b',
};
/** Chinese text in one spelling whatever characters it was written in: `炮二平五`, `砲2平5`
 * and `炮２平５` all read `c2=5`; `马前进七` reads as `前马进七`. */
function chineseCanon(text: string): string {
  const s = Array.from(text, (c) => CHINESE_CANON[c] ?? c).join('');
  return /^[kaerhcp][fmb]/.test(s) ? s[1] + s[0] + s.slice(2) : s;
}
const WXF_LETTERS: Record<string, string> = { N: 'H', B: 'E' };
function wxfCanon(text: string): string {
  const s = text.toUpperCase().replace(/[NB]/g, (c) => WXF_LETTERS[c]);
  // The direction is the second sign of a tandem move (`+R+1`) or the only one (`R1+1`).
  return s.slice(0, -2) + s.slice(-2).replace('.', '=');
}
const CANON: Record<RecordStyle, (text: string) => string> = {
  chinese: chineseCanon,
  wxf: wxfCanon,
  vietnamese: (text) => text,
  iccs: (text) => text.toLowerCase().replace('-', ''),
  uci: (text) => text,
};
const PATTERN: Record<RecordStyle, RegExp> = {
  chinese: CHINESE,
  wxf: WXF,
  vietnamese: VIETNAMESE,
  iccs: ICCS,
  uci: UCI,
};

function iccsSquare(file: string, rank: string) {
  return (9 - Number(rank)) * 9 + file.toLowerCase().charCodeAt(0) - 97;
}
/** The ways a legal move may be written. Two advisors or elephants on one file need no 前 or 后:
 * only the front one can retreat and only the rear one advance, so most records name the file
 * (`仕六退五`, `A6-5`). We always write the place, but read both. */
function spellings(
  board: Board,
  from: number,
  to: number,
  style: NotationStyle,
): string[] {
  const written = moveText(board, from, to, style);
  const { side, kind } = board[from]!;
  if (kind !== 'a' && kind !== 'e') return [written];
  const alone = board.map((p, i) =>
    i !== from && i % 9 === from % 9 && p?.side === side && p.kind === kind
      ? null
      : p,
  );
  return [written, moveText(alone, from, to, style)];
}
/** The legal move `token` names on `board`, or null. A written move is read by writing every
 * legal move the same way and finding the one that reads alike, so reading can never drift
 * from writing. */
export function readMove(
  board: Board,
  turn: Side,
  token: string,
  style: RecordStyle,
): { from: number; to: number } | null {
  if (style === 'uci' || style === 'iccs') {
    const m = engineMoveIn(token, style);
    return m && legalMove(board, m.from, m.to, turn) ? m : null;
  }
  const want = CANON[style](token);
  for (let from = 0; from < 90; from++) {
    if (board[from]?.side !== turn) continue;
    for (let to = 0; to < 90; to++)
      if (
        legalMove(board, from, to, turn) &&
        spellings(board, from, to, style).some((s) => CANON[style](s) === want)
      )
        return { from, to };
  }
  return null;
}
function engineMoveIn(token: string, style: 'uci' | 'iccs') {
  if (style === 'uci') return engineMove(token);
  const m = /^([a-i])([0-9])-?([a-i])([0-9])$/i.exec(token);
  return m
    ? { from: iccsSquare(m[1], m[2]), to: iccsSquare(m[3], m[4]) }
    : null;
}

// A FEN anywhere in the text. Leave validation of a supplied side to parseFen
// so a stray letter is not silently treated as red to move.
const FEN_IN_TEXT =
  /([rnbakcpehRNBAKCPEH1-9]{1,9}(?:\/[rnbakcpehRNBAKCPEH1-9]{1,9}){9})(?:\s+([A-Za-z])\b)?/;

const RESULT_WORDS =
  '(1-0|[红紅]方?[胜勝]|Red won|Đỏ thắng)|(0-1|黑方?[胜勝]|Black won|Đen thắng)|(1/2-1/2|和棋|Draw|Hòa)';
const RESULT_TAG = new RegExp(`\\[Result\\s+"\\s*(?:${RESULT_WORDS})`, 'i');
const RESULT_LINE = new RegExp(
  `^[^\\S\\n]*(?:[对對棋比]?[局赛賽]?[结結]果\\s*[:：]\\s*)?(?:${RESULT_WORDS})[^\\S\\n]*(?:·|$)`,
  'im',
);
const RESULT_LAST = new RegExp(`\\s(?:${RESULT_WORDS})\\s*$`, 'i');
/** The result a record states: in its PGN tag, else on a line of its own (as our own export
 * writes it, before the reason) or after the last move. Neither `tags` nor `body` has what a
 * comment or a variation says: a result mentioned there does not count. */
function statedWinner(
  tags: string,
  body: string,
): Result['winner'] | undefined {
  const match =
    RESULT_TAG.exec(tags) ?? RESULT_LINE.exec(body) ?? RESULT_LAST.exec(body);
  if (!match) return undefined;
  return match[1] ? 'red' : match[2] ? 'black' : 'draw';
}

/** The moves of `text` in one style from `start`: as many as are legal in a row, and the
 * first one that is not. */
function readMoves(start: Position, text: string, style: RecordStyle) {
  const moves: { from: number; to: number }[] = [];
  let { board, turn } = start;
  // A final digit can also be the boundary of the next move in a compact
  // record (C2=5H8+7). Reuse that one character on a local pattern.
  const pattern = new RegExp(PATTERN[style]);
  let match;
  while ((match = pattern.exec(text))) {
    if (style === 'wxf' || style === 'vietnamese') pattern.lastIndex--;
    const token = match[1] ?? match[0];
    const move = readMove(board, turn, token, style);
    if (!move)
      return {
        moves,
        failed: {
          token,
          offset: match.index + match[0].length - token.length,
        },
      };
    moves.push(move);
    board = moveBoard(board, move.from, move.to);
    turn = opposite(turn);
  }
  return { moves, failed: null };
}

/** A game record pasted as text: a FEN, a share link, or a list of moves in Chinese, WXF,
 * Vietnamese or square notation, from the FEN it carries or the opening. Move numbers,
 * names, results and comments in between are skipped. Throws an `AppError` when nothing
 * can be read, or naming the first move that cannot be played. */
export function parseRecord(text: string): ImportedRecord {
  const link = parseRecordLink(text);
  if (link) return link;
  // A FEN is read before anything else, and a link, a comment or a variation in brackets is
  // dropped so its letters are not read as moves.
  const fen = FEN_IN_TEXT.exec(text);
  const start = fen
    ? parseFen(`${fen[1]} ${fen[2] ?? 'w'}`)
    : parseFen(START_FEN);
  // Mask ignored text in place. A repeated illegal token must select its own
  // occurrence even after multi-line comments and variations.
  const mask = (part: string) => ' '.repeat(part.length);
  let tags = '';
  const body = (fen ? text.replace(fen[0], mask) : text)
    .replace(/https?:\/\/\S+/g, mask)
    .replace(/\{[^}]*\}|\([^)]*\)|\[[^\]]*\]/g, (part) => {
      if (part[0] === '[') tags += part;
      return mask(part);
    });
  // The style that reads the most moves wins, a clean read before one that stops at a move
  // it cannot play; that move is then the one to fix.
  let best: ReturnType<typeof readMoves> & { style: RecordStyle } = {
    style: 'chinese',
    moves: [],
    failed: null,
  };
  for (const style of Object.keys(PATTERN) as RecordStyle[]) {
    const read = { style, ...readMoves(start, body, style) };
    const tie = read.moves.length === best.moves.length;
    // A tie goes to a clean read, unless neither read a move: then the move that failed
    // first is the more useful thing to say.
    if (
      read.moves.length > best.moves.length ||
      (tie && read.moves.length > 0 && !read.failed && !!best.failed) ||
      (tie && read.moves.length === 0 && !!read.failed && !best.failed)
    )
      best = read;
  }
  if (best.failed)
    throw new RecordMoveError(
      { start, moves: best.moves, style: best.style },
      best.failed.token,
      best.failed.offset,
    );
  if (!fen && !best.moves.length) throw new AppError('record-empty');
  // A set-up position labelled 红胜 names its goal, not a game that is over.
  const winner = best.moves.length ? statedWinner(tags, body) : undefined;
  return {
    start,
    moves: best.moves,
    style: best.moves.length ? best.style : null,
    ...(winner ? { winner } : {}),
  };
}

/** Of one file read in several encodings, the text most moves are found in, or null when none
 * reads as a record: a wrong encoding still gives characters, and may leave a FEN readable. */
export function bestReading(texts: string[]): string | null {
  let best: string | null = null,
    most = -1;
  for (const text of texts) {
    let found: number;
    try {
      found = parseRecord(text).moves.length;
    } catch (error) {
      if (error instanceof AppError && error.code === 'record-empty') continue;
      // The move that cannot be played was still read as one.
      found =
        error instanceof RecordMoveError ? error.prefix.moves.length + 1 : 0;
    }
    if (found > most) [best, most] = [text, found];
  }
  return best;
}

/** The query of a share link: the start as FEN when it is not the opening, the moves as
 * engine squares. */
export function recordQuery(
  start: Position,
  moves: { from: number; to: number }[],
): string {
  const query = new URLSearchParams();
  if (!isOpening(start))
    query.set('fen', boardFen(start.board, start.turn).split(' - ')[0]);
  if (moves.length)
    query.set(
      'moves',
      moves.map((m) => squareToEngine(m.from) + squareToEngine(m.to)).join(' '),
    );
  return query.toString();
}
/** The same with the result, which the moves alone do not give when a side resigned, ran out of
 * time or agreed to a draw. */
export function gameQuery(
  start: Position,
  moves: { from: number; to: number }[],
  winner?: Result['winner'] | null,
): string {
  const query = recordQuery(start, moves);
  return winner && moves.length ? `${query}&result=${winner}` : query;
}
/** A link that opens the game on the AI page, where it can be replayed and analysed. */
export function recordLink(
  origin: string,
  start: Position,
  moves: { from: number; to: number }[],
  winner?: Result['winner'] | null,
): string {
  const query = gameQuery(start, moves, winner);
  return `${origin}/ai/?${query || 'fen=' + encodeURIComponent(START_FEN.split(' - ')[0])}`;
}
/** The game a share link (or just its query) holds, or null when it is not one. Throws when
 * it is one but its position or moves are not right. */
export function parseRecordLink(text: string): ImportedRecord | null {
  const source = text.trim();
  let query: URLSearchParams;
  try {
    query = /^https?:\/\//.test(source)
      ? new URL(source).searchParams
      : source.startsWith('?')
        ? new URLSearchParams(source)
        : new URLSearchParams('');
  } catch {
    return null;
  }
  const fen = query.get('fen'),
    tokens = query.get('moves');
  if (fen === null && tokens === null) return null;
  const start = parseFen(fen ?? START_FEN);
  const moves: { from: number; to: number }[] = [];
  let { board, turn } = start;
  const field = /[?&]moves=([^&#]*)/.exec(text);
  let offset = field ? field.index + '?moves='.length : -1;
  for (const token of (tokens ?? '').split(/[\s,]+/).filter(Boolean)) {
    if (offset >= 0) offset = text.indexOf(token, offset);
    const move = engineMove(token);
    if (!move || !legalMove(board, move.from, move.to, turn))
      throw new RecordMoveError({ start, moves, style: 'uci' }, token, offset);
    if (offset >= 0) offset += token.length;
    moves.push(move);
    board = moveBoard(board, move.from, move.to);
    turn = opposite(turn);
  }
  const winner = (['red', 'black', 'draw'] as const).find(
    (side) => side === query.get('result'),
  );
  return {
    start,
    moves,
    style: moves.length ? 'uci' : null,
    ...(winner && moves.length ? { winner } : {}),
  };
}

/** What an exported record is made from. A seat nobody took has no name. */
export type RecordSource = {
  round: number;
  players: { red: string | null; black: string | null };
  result: Result | null;
  /** The result an imported record stated, when the game has none of its own. */
  winner?: Result['winner'] | null;
  start: Position;
  history: Pick<Move, 'text' | 'before' | 'from' | 'to' | 'side' | 'check'>[];
};
/** A game as a text file: its players and result, the FEN it started from, the moves in
 * `style`, a link that opens it, and the squares of every move. `parseRecord` reads it back. */
export function recordText(
  locale: Locale,
  style: NotationStyle,
  game: RecordSource,
  origin: string,
): string {
  const name = (value: string | null) =>
    value === null ? t(locale, 'export.waiting') : playerName(locale, value);
  const { result, history } = game;
  const winner = result?.winner ?? game.winner;
  const outcome =
    winner === 'draw'
      ? t(locale, 'result.draw')
      : winner &&
        t(locale, 'result.sideWon', { side: sideName(locale, winner) });
  return [
    t(locale, 'export.title', { round: game.round }),
    t(locale, 'export.players', {
      red: name(game.players.red),
      black: name(game.players.black),
    }),
    result && outcome
      ? t(locale, 'export.result', {
          outcome,
          reason: reasonText(locale, result.reason),
        })
      : (outcome ?? t(locale, 'export.inProgress')),
    t(locale, 'export.fen', {
      fen: boardFen(game.start.board, game.start.turn),
    }),
    '',
    ...history.map((m, i) =>
      t(locale, 'export.move', {
        n: i + 1,
        side: sideName(locale, m.side),
        text: historyMoveText(m, style),
        check: m.check ? t(locale, 'export.check') : '',
      }),
    ),
    '',
    t(locale, 'export.link', {
      url: recordLink(origin, game.start, history, winner),
    }),
    '',
    t(locale, 'export.coordinates'),
    ...history.map(
      (m) =>
        `${m.from % 9},${Math.floor(m.from / 9)} → ${m.to % 9},${Math.floor(m.to / 9)}`,
    ),
  ].join('\n');
}
