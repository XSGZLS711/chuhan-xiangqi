import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import GameRecord from '../components/game-record';
import { engineMove } from '../lib/ai-game';
import {
  archiveGame,
  archiveLabel,
  parseArchive,
  replayArchive,
} from '../lib/archive';
import { localePage } from '../web/home-pages';
import { AppError, errorBody, errorInfo, errorText } from '../lib/errors';
import { explainMove } from '../lib/explain';
import {
  analyseMove,
  ratingLabel,
  type AnalysisScore,
} from '../lib/game-analysis';
import {
  applyAction,
  GameError,
  newFriendRoom,
  newRoom,
  type Room,
} from '../lib/game';
import {
  detectLocale,
  homePath,
  formatDateTime,
  hasMessage,
  loadLocale,
  localeMeta,
  LOCALES,
  LOCALE_STORAGE_KEY,
  playerName,
  reasonText,
  saveLocale,
  t,
  tn,
  type Locale,
  type MessageKey,
} from '../lib/i18n';
import { en } from '../lib/locales/en';
import { vi } from '../lib/locales/vi';
import { zhMessages } from '../lib/locales/zh';
import {
  historyMoveText,
  moveText,
  vietnameseNotation,
  wxfNotation,
} from '../lib/notation';
import { resultEffect, stampWords, updateFeedback } from '../lib/presentation';
import { announcedNote, noteText } from '../lib/room-note';
import { scoreText } from '../lib/review';
import { NAME, REASON } from '../lib/tokens';
import { LocaleProvider } from '../lib/use-locale';
import { apiError } from '../lib/client-api';
import {
  initialBoard,
  label,
  moveBoard,
  notation,
  legalTargets,
  type Board,
  type Kind,
  type Move,
  type Piece,
  type Side,
} from '../lib/xiangqi';

let checks = 0;
function test(name: string, run: () => void) {
  run();
  checks++;
  console.log('✓ ' + name);
}
const CJK = /[㐀-鿿＀-￯　-〿]/;
const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const keys = Object.keys(zhMessages) as MessageKey[];

const BUNDLES = { en, vi };
test('每种语言的词典与中文有同一组键，占位符一一对应', () => {
  assert.deepEqual([...LOCALES].sort(), ['zh', ...Object.keys(BUNDLES)].sort());
  for (const [code, bundle] of Object.entries(BUNDLES)) {
    assert.deepEqual(Object.keys(bundle).sort(), [...keys].sort());
    for (const key of keys)
      assert.deepEqual(
        placeholders(bundle[key]),
        placeholders(zhMessages[key]),
        `${code} 的 ${key}：{参数} 和中文不一致`,
      );
  }
});
test('单复数键成对出现，并且各语言齐全', () => {
  const others = keys.filter((key) => key.endsWith('.other'));
  assert(others.length >= 5);
  for (const key of others)
    assert(hasMessage(key.replace(/\.other$/, '.one')), key);
  assert.equal(tn('en', 'recent.moves', 1), '1 move');
  assert.equal(tn('en', 'recent.moves', 2), '2 moves');
  assert.equal(tn('zh', 'recent.moves', 1), '1 步');
  assert.equal(tn('zh', 'recent.moves', 26), '26 步');
  // Vietnamese has no plural forms: Intl always picks other, so one is never shown and reads the same.
  assert.equal(tn('vi', 'recent.moves', 1), '1 nước');
  assert.equal(tn('vi', 'recent.moves', 26), '26 nước');
  for (const key of others) {
    const one = key.replace(/\.other$/, '.one') as MessageKey;
    assert.equal(vi[one], vi[key as MessageKey], key);
  }
});
test('英文和越南语词典里没有中文字符（语言名在 meta 里，不算）', () => {
  for (const bundle of Object.values(BUNDLES))
    for (const [key, text] of Object.entries(bundle))
      assert(!CJK.test(text), `${key}: ${text}`);
  assert.equal(localeMeta('en').name, 'English');
  assert.equal(localeMeta('zh').name, '中文');
  assert.equal(localeMeta('vi').name, 'Tiếng Việt');
  assert.equal(localeMeta('vi').htmlLang, 'vi');
  assert.equal(localeMeta('vi').notation, 'vietnamese');
});
/** Vietnamese values that may read exactly as the English ones: proper nouns. Values with no
 * letters outside their placeholders (`{side}`, `?!`, `, `) are the same in every language. */
const SAME_AS_ENGLISH: Partial<Record<MessageKey, string>> = {
  'brand.name': 'the brand, a proper noun',
};
test('越南语没有漏翻：和英文相同的值只能是白名单里的专有名词，空值只在英文也为空时', () => {
  const same = keys.filter(
    (key) =>
      vi[key] === en[key] && /\p{L}/u.test(vi[key].replace(/\{\w+\}/g, '')),
  );
  assert.deepEqual(same, Object.keys(SAME_AS_ENGLISH));
  for (const key of keys) assert.equal(vi[key] === '', en[key] === '', key);
  // Vietnamese letters are there, not ASCII left over from a draft.
  assert(
    keys.filter((key) =>
      /[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(vi[key]),
    ).length > 400,
  );
});
test('t：占位符替换，缺参数时原样保留', () => {
  assert.equal(t('en', 'room.round', { n: 3 }), 'Game 3');
  assert.equal(t('zh', 'room.round', { n: 3 }), '第 3 局');
  assert.equal(t('en', 'room.round'), 'Game {n}');
  assert.equal(t('zh', 'room.pill.toMove', { side: '红方' }), '红方走棋');
});
test('棋子名与 xiangqi.label 一致，两种语言都有', () => {
  const sides: Side[] = ['red', 'black'];
  const kinds: Kind[] = ['k', 'a', 'e', 'h', 'r', 'c', 'p'];
  for (const side of sides)
    for (const kind of kinds) {
      const piece = { side, kind, id: 'x' } satisfies Piece;
      assert.equal(
        t('zh', `piece.${side}.${kind}` as MessageKey),
        label(piece),
      );
      assert(t('en', `piece.${side}.${kind}` as MessageKey).length > 2);
      assert(t('vi', `piece.${side}.${kind}` as MessageKey).length >= 2);
    }
  assert.equal(
    t('vi', 'piece.named', { side: 'Đỏ', piece: t('vi', 'piece.red.r') }),
    'Xe Đỏ',
  );
});

test('语言选择：zh 开头读中文，vi 开头读越南语，其余读英文，存下来的优先，存储坏了不影响', () => {
  assert.equal(detectLocale(['zh-CN', 'en']), 'zh');
  assert.equal(detectLocale(['zh-Hant-TW']), 'zh');
  assert.equal(detectLocale(['zh']), 'zh');
  assert.equal(detectLocale(['en-US', 'zh-CN']), 'en');
  assert.equal(detectLocale(['vi']), 'vi');
  assert.equal(detectLocale(['vi-VN', 'en']), 'vi');
  assert.equal(detectLocale(['VI-vn']), 'vi');
  assert.equal(detectLocale(['en-US', 'vi-VN']), 'en');
  assert.equal(detectLocale(['fr-FR']), 'en');
  assert.equal(detectLocale([]), 'en');
  assert.equal(detectLocale(undefined), 'en');
  const store = (value: string | null) => ({ getItem: () => value });
  assert.equal(loadLocale(store('zh'), ['en']), 'zh');
  assert.equal(loadLocale(store('en'), ['zh-CN']), 'en');
  assert.equal(loadLocale(store('fr'), ['zh-CN']), 'zh');
  assert.equal(loadLocale(store(null), ['en-GB']), 'en');
  assert.equal(loadLocale(store(null), ['vi-VN']), 'vi');
  assert.equal(loadLocale(store('vi'), ['zh-CN']), 'vi');
  // A choice saved before Vietnamese existed still holds for a Vietnamese browser.
  assert.equal(loadLocale(store('zh'), ['vi-VN']), 'zh');
  assert.equal(loadLocale(store('en'), ['vi-VN']), 'en');
  assert.equal(
    loadLocale(
      {
        getItem: () => {
          throw new Error('blocked');
        },
      },
      ['zh-CN'],
    ),
    'zh',
  );
  assert.equal(loadLocale(null, ['en']), 'en');
  // An address that names a language wins; a room's or the AI page's names none.
  assert.equal(loadLocale(store('zh'), ['en'], '/vi/'), 'vi');
  assert.equal(loadLocale(store(null), ['vi-VN'], '/en/'), 'en');
  assert.equal(loadLocale(store('vi'), ['en'], '/ai/'), 'vi');
  assert.equal(loadLocale(store('vi'), ['en'], '/fr/'), 'vi');
  const written: string[] = [];
  saveLocale({ setItem: (key, value) => written.push(key, value) }, 'en');
  assert.deepEqual(written, [LOCALE_STORAGE_KEY, 'en']);
  assert.doesNotThrow(() =>
    saveLocale(
      {
        setItem: () => {
          throw new Error('full');
        },
      },
      'zh',
    ),
  );
  assert.deepEqual([...LOCALES], ['zh', 'en', 'vi']);
});

// ---- WXF notation ----
const at = (square: string) => engineMove(square + square)!.from;
const mk = (pieces: [Side, Kind, string][]): Board => {
  const board: Board = Array(90).fill(null);
  pieces.forEach(([side, kind, square], i) => {
    board[at(square)] = { side, kind, id: `${side}-${kind}-${i}` };
  });
  return board;
};
const wxf = (board: Board, from: string, to: string) =>
  wxfNotation(board, at(from), at(to));

test('WXF：开局的常见着法（炮二平五、马二进三、马8进7 …）', () => {
  const start = initialBoard();
  assert.equal(wxf(start, 'h3', 'e3'), 'C2=5');
  assert.equal(wxf(start, 'h1', 'g3'), 'H2+3');
  assert.equal(wxf(start, 'b1', 'c3'), 'H8+7');
  assert.equal(wxf(start, 'h10', 'g8'), 'H8+7');
  assert.equal(wxf(start, 'b3', 'e3'), 'C8=5');
  assert.equal(wxf(start, 'b8', 'e8'), 'C2=5');
  assert.equal(wxf(start, 'i1', 'i2'), 'R1+1');
  assert.equal(wxf(start, 'a1', 'a2'), 'R9+1');
  assert.equal(wxf(start, 'g4', 'g5'), 'P3+1');
  assert.equal(wxf(start, 'c7', 'c6'), 'P3+1');
});
test('WXF：一盘棋的前几步按序记谱', () => {
  const moves = ['h3e3', 'h10g8', 'h1g3', 'i10h10', 'i1h1', 'b8e8'];
  const expected = ['C2=5', 'H8+7', 'H2+3', 'R9=8', 'R1=2', 'C2=5'];
  let board = initialBoard();
  const got = moves.map((token) => {
    const { from, to } = engineMove(token)!;
    const text = wxfNotation(board, from, to);
    board = moveBoard(board, from, to);
    return text;
  });
  assert.deepEqual(got, expected);
});
test('WXF：后退、平移、象仕将兵的落点用路数，车炮兵用步数', () => {
  assert.equal(wxf(mk([['red', 'r', 'a2']]), 'a2', 'a1'), 'R9-1');
  assert.equal(wxf(mk([['red', 'r', 'a2']]), 'a2', 'i2'), 'R9=1');
  assert.equal(wxf(mk([['red', 'e', 'c1']]), 'c1', 'e3'), 'E7+5');
  assert.equal(wxf(mk([['red', 'e', 'e3']]), 'e3', 'c1'), 'E5-7');
  assert.equal(wxf(mk([['red', 'a', 'd1']]), 'd1', 'e2'), 'A6+5');
  assert.equal(wxf(mk([['red', 'k', 'e1']]), 'e1', 'e2'), 'K5+1');
  assert.equal(wxf(mk([['red', 'k', 'e1']]), 'e1', 'd1'), 'K5=6');
  assert.equal(wxf(mk([['red', 'p', 'c4']]), 'c4', 'c5'), 'P7+1');
  assert.equal(wxf(mk([['red', 'p', 'e6']]), 'e6', 'd6'), 'P5=6');
  assert.equal(wxf(mk([['red', 'c', 'b3']]), 'b3', 'b10'), 'C8+7');
  assert.equal(wxf(mk([['black', 'p', 'c7']]), 'c7', 'c6'), 'P3+1');
  assert.equal(wxf(mk([['black', 'p', 'i5']]), 'i5', 'h5'), 'P9=8');
  assert.equal(wxf(mk([['black', 'k', 'e10']]), 'e10', 'e9'), 'K5+1');
  assert.equal(wxf(mk([['black', 'h', 'h8']]), 'h8', 'g10'), 'H8-7');
  assert.equal(wxf(mk([['black', 'c', 'h8']]), 'h8', 'h3'), 'C8+5');
});
test('WXF：同一路两个同种棋子，前者记 +，后者记 -（红黑方向相反）', () => {
  const red = mk([
    ['red', 'r', 'a3'],
    ['red', 'r', 'a5'],
  ]);
  assert.equal(wxf(red, 'a5', 'a7'), '+R+2');
  assert.equal(wxf(red, 'a3', 'a4'), '-R+1');
  assert.equal(wxf(red, 'a3', 'b3'), '-R=8');
  const black = mk([
    ['black', 'r', 'a8'],
    ['black', 'r', 'a6'],
  ]);
  // Black's front piece is the one nearer red's side, the larger row.
  assert.equal(wxf(black, 'a6', 'a5'), '+R+1');
  assert.equal(wxf(black, 'a8', 'b8'), '-R=2');
  const horses = mk([
    ['red', 'h', 'c3'],
    ['red', 'h', 'c5'],
  ]);
  assert.equal(wxf(horses, 'c5', 'd7'), '+H+6');
  assert.equal(wxf(horses, 'c3', 'e4'), '-H+5');
  const advisors = mk([
    ['red', 'a', 'e1'],
    ['red', 'a', 'e3'],
  ]);
  assert.equal(wxf(advisors, 'e3', 'd4'), '+A+6');
  assert.equal(wxf(advisors, 'e1', 'd2'), '-A+6');
});
test('WXF：一路三个以上的兵，前 +、后 -，中间的从前往后数', () => {
  const three = mk([
    ['red', 'p', 'e5'],
    ['red', 'p', 'e6'],
    ['red', 'p', 'e7'],
  ]);
  assert.equal(wxf(three, 'e7', 'e8'), '+P+1');
  assert.equal(wxf(three, 'e6', 'd6'), '2P=6');
  assert.equal(wxf(three, 'e5', 'f5'), '-P=4');
  const five = mk(
    (['c4', 'c5', 'c6', 'c7', 'c8'] as const).map(
      (square): [Side, Kind, string] => ['red', 'p', square],
    ),
  );
  assert.equal(wxf(five, 'c8', 'c9'), '+P+1');
  assert.equal(wxf(five, 'c7', 'b7'), '2P=8');
  assert.equal(wxf(five, 'c6', 'b6'), '3P=8');
  assert.equal(wxf(five, 'c5', 'b5'), '4P=8');
  assert.equal(wxf(five, 'c4', 'b4'), '-P=8');
  const black = mk([
    ['black', 'p', 'e6'],
    ['black', 'p', 'e5'],
    ['black', 'p', 'e4'],
  ]);
  assert.equal(wxf(black, 'e4', 'e3'), '+P+1');
  assert.equal(wxf(black, 'e5', 'd5'), '2P=4');
  assert.equal(wxf(black, 'e6', 'f6'), '-P=6');
  const pair = mk([
    ['red', 'p', 'e6'],
    ['red', 'p', 'e7'],
  ]);
  assert.equal(wxf(pair, 'e7', 'e8'), '+P+1');
  assert.equal(wxf(pair, 'e6', 'e7'), '-P+1');
});
test('WXF：吃子不改变记谱；moveText 的中文分支就是原来的 notation', () => {
  const board = mk([
    ['red', 'c', 'b3'],
    ['black', 'p', 'b7'],
    ['black', 'h', 'b9'],
  ]);
  assert.equal(wxf(board, 'b3', 'b7'), 'C8+4');
  const start = initialBoard();
  for (const [from, to] of [
    [70, 67],
    [88, 69],
    [7, 24],
    [89, 80],
  ])
    assert.equal(
      moveText(start, from, to, 'chinese'),
      notation(start, from, to),
    );
});
/** Random games: every legal move is written in the expected shape, and the move played has
 * a text no other legal move shares. The only ambiguity is two files that each hold two of
 * the same piece, which the notations (like the Chinese one) do not tell apart.
 */
function randomGames(write: typeof wxfNotation, shape: RegExp) {
  let seed = 11;
  const random = () =>
    (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  let compared = 0;
  for (let game = 0; game < 12; game++) {
    let board = initialBoard();
    let side: Side = 'red';
    for (let ply = 0; ply < 80; ply++) {
      const moves: [number, number][] = [];
      board.forEach((piece, from) => {
        if (piece?.side === side)
          for (const to of legalTargets(board, from)) moves.push([from, to]);
      });
      if (!moves.length) break;
      const doubled = new Set<string>();
      let ambiguous = false;
      const files = new Map<string, number>();
      board.forEach((piece, i) => {
        if (piece?.side === side) {
          const key = `${piece.kind}:${i % 9}`;
          files.set(key, (files.get(key) ?? 0) + 1);
        }
      });
      for (const [key, count] of files)
        if (count > 1) {
          const kind = key.split(':')[0];
          if (doubled.has(kind)) ambiguous = true;
          doubled.add(kind);
        }
      const byText = new Map<string, number>();
      for (const [from, to] of moves) {
        const text = write(board, from, to);
        assert.match(text, shape);
        byText.set(text, (byText.get(text) ?? 0) + 1);
      }
      const [from, to] = moves[Math.floor(random() * moves.length)];
      if (!ambiguous) {
        assert.equal(byText.get(write(board, from, to)), 1);
        compared++;
      }
      board = moveBoard(board, from, to);
      side = side === 'red' ? 'black' : 'red';
    }
  }
  assert(compared > 500);
}
test('WXF：随机对局里每一步都有唯一的记谱，并能还原成那一步', () =>
  randomGames(wxfNotation, /^([+\-2-5]?[KAEHRCP]|[KAEHRCP][1-9])[+\-=][1-9]$/));

// ---- Vietnamese notation ----
const vn = (board: Board, from: string, to: string) =>
  vietnameseNotation(board, at(from), at(to));

test('越南记谱：开局的常见着法（P2-5、M2.3、M8.7 …），和 WXF 同一套路数', () => {
  const start = initialBoard();
  assert.equal(vn(start, 'h3', 'e3'), 'P2-5');
  assert.equal(vn(start, 'h1', 'g3'), 'M2.3');
  assert.equal(vn(start, 'b1', 'c3'), 'M8.7');
  assert.equal(vn(start, 'h10', 'g8'), 'M8.7');
  assert.equal(vn(start, 'b3', 'e3'), 'P8-5');
  assert.equal(vn(start, 'b8', 'e8'), 'P2-5');
  assert.equal(vn(start, 'i1', 'i2'), 'X1.1');
  assert.equal(vn(start, 'a1', 'a2'), 'X9.1');
  assert.equal(vn(start, 'g4', 'g5'), 'B3.1');
  assert.equal(vn(start, 'c7', 'c6'), 'B3.1');
  assert.equal(vn(start, 'c1', 'e3'), 'T7.5');
  assert.equal(vn(start, 'f1', 'e2'), 'S4.5');
});
test('越南记谱：一盘棋的前几步按序记谱', () => {
  const moves = ['h3e3', 'h10g8', 'h1g3', 'i10h10', 'i1h1', 'b8e8'];
  const expected = ['P2-5', 'M8.7', 'M2.3', 'X9-8', 'X1-2', 'P2-5'];
  let board = initialBoard();
  const got = moves.map((token) => {
    const { from, to } = engineMove(token)!;
    const text = vietnameseNotation(board, from, to);
    board = moveBoard(board, from, to);
    return text;
  });
  assert.deepEqual(got, expected);
});
test('越南记谱：退用 /，平用 -，象仕将兵的落点用路数，车炮兵用步数，将是 Tg', () => {
  assert.equal(vn(mk([['red', 'r', 'i2']]), 'i2', 'i1'), 'X1/1');
  assert.equal(vn(mk([['red', 'r', 'a2']]), 'a2', 'a1'), 'X9/1');
  assert.equal(vn(mk([['red', 'r', 'a2']]), 'a2', 'i2'), 'X9-1');
  assert.equal(vn(mk([['red', 'e', 'c1']]), 'c1', 'e3'), 'T7.5');
  assert.equal(vn(mk([['red', 'e', 'e3']]), 'e3', 'c1'), 'T5/7');
  assert.equal(vn(mk([['red', 'a', 'd1']]), 'd1', 'e2'), 'S6.5');
  assert.equal(vn(mk([['red', 'k', 'e1']]), 'e1', 'e2'), 'Tg5.1');
  assert.equal(vn(mk([['red', 'k', 'e1']]), 'e1', 'd1'), 'Tg5-6');
  assert.equal(vn(mk([['red', 'p', 'c4']]), 'c4', 'c5'), 'B7.1');
  assert.equal(vn(mk([['red', 'p', 'e6']]), 'e6', 'd6'), 'B5-6');
  assert.equal(vn(mk([['red', 'c', 'b3']]), 'b3', 'b10'), 'P8.7');
  assert.equal(vn(mk([['black', 'p', 'c7']]), 'c7', 'c6'), 'B3.1');
  assert.equal(vn(mk([['black', 'p', 'i5']]), 'i5', 'h5'), 'B9-8');
  assert.equal(vn(mk([['black', 'k', 'e10']]), 'e10', 'e9'), 'Tg5.1');
  assert.equal(vn(mk([['black', 'h', 'h8']]), 'h8', 'g10'), 'M8/7');
  assert.equal(vn(mk([['black', 'c', 'h8']]), 'h8', 'h3'), 'P8.5');
});
test('越南记谱：同一路两个同种棋子，前者记 t，后者记 s，写在字母后面、代替路数', () => {
  const red = mk([
    ['red', 'r', 'a3'],
    ['red', 'r', 'a5'],
  ]);
  assert.equal(vn(red, 'a5', 'a7'), 'Xt.2');
  assert.equal(vn(red, 'a3', 'a4'), 'Xs.1');
  assert.equal(vn(red, 'a3', 'b3'), 'Xs-8');
  const black = mk([
    ['black', 'r', 'a8'],
    ['black', 'r', 'a6'],
  ]);
  // Black's front piece is the one nearer red's side, the larger row.
  assert.equal(vn(black, 'a6', 'a5'), 'Xt.1');
  assert.equal(vn(black, 'a8', 'b8'), 'Xs-2');
  const cannons = mk([
    ['red', 'c', 'e3'],
    ['red', 'c', 'e5'],
  ]);
  // The Luật Cờ Tướng's own example: Pt/1, the front cannon one step back.
  assert.equal(vn(cannons, 'e5', 'e4'), 'Pt/1');
  const horses = mk([
    ['red', 'h', 'c3'],
    ['red', 'h', 'c5'],
  ]);
  assert.equal(vn(horses, 'c5', 'd7'), 'Mt.6');
  assert.equal(vn(horses, 'c3', 'e4'), 'Ms.5');
  const advisors = mk([
    ['red', 'a', 'd1'],
    ['red', 'a', 'd3'],
  ]);
  assert.equal(vn(advisors, 'd3', 'e2'), 'St/5');
  assert.equal(vn(advisors, 'd1', 'e2'), 'Ss.5');
});
test('越南记谱：一路三个兵记 t、g、s；四五个兵时中间的从前往后编号，写在字母前', () => {
  const three = mk([
    ['red', 'p', 'e5'],
    ['red', 'p', 'e6'],
    ['red', 'p', 'e7'],
  ]);
  assert.equal(vn(three, 'e7', 'e8'), 'Bt.1');
  assert.equal(vn(three, 'e6', 'd6'), 'Bg-6');
  assert.equal(vn(three, 'e5', 'f5'), 'Bs-4');
  const five = mk(
    (['c4', 'c5', 'c6', 'c7', 'c8'] as const).map(
      (square): [Side, Kind, string] => ['red', 'p', square],
    ),
  );
  assert.equal(vn(five, 'c8', 'c9'), 'Bt.1');
  assert.equal(vn(five, 'c7', 'b7'), '2B-8');
  assert.equal(vn(five, 'c6', 'b6'), '3B-8');
  assert.equal(vn(five, 'c5', 'b5'), '4B-8');
  assert.equal(vn(five, 'c4', 'b4'), 'Bs-8');
  const black = mk([
    ['black', 'p', 'e6'],
    ['black', 'p', 'e5'],
    ['black', 'p', 'e4'],
  ]);
  assert.equal(vn(black, 'e4', 'e3'), 'Bt.1');
  assert.equal(vn(black, 'e5', 'd5'), 'Bg-4');
  assert.equal(vn(black, 'e6', 'f6'), 'Bs-6');
  const pair = mk([
    ['red', 'p', 'e6'],
    ['red', 'p', 'e7'],
  ]);
  assert.equal(vn(pair, 'e7', 'e8'), 'Bt.1');
  assert.equal(vn(pair, 'e6', 'e7'), 'Bs.1');
});
test('越南记谱：吃子不改变记谱；moveText 按风格选用三种记谱', () => {
  const board = mk([
    ['red', 'c', 'b3'],
    ['black', 'p', 'b7'],
    ['black', 'h', 'b9'],
  ]);
  assert.equal(vn(board, 'b3', 'b7'), 'P8.4');
  const start = initialBoard();
  const { from, to } = engineMove('h3e3')!;
  assert.equal(moveText(start, from, to, 'chinese'), '炮二平五');
  assert.equal(moveText(start, from, to, 'wxf'), 'C2=5');
  assert.equal(moveText(start, from, to, 'vietnamese'), 'P2-5');
});
test('越南记谱：随机对局里每一步都有唯一的记谱，并能还原成那一步', () =>
  randomGames(
    vietnameseNotation,
    /^(Tg[1-9]|[SPXMTB][1-9]|[SXPMT][ts]|B[tgs]|[2-4]B)[./-][1-9]$/,
  ));
test('历史着法在英文里按局面重算，不翻译存下来的中文', () => {
  const room = newRoom('r', { id: 'red', name: NAME.player }, 0, 1000);
  applyAction(room, 'black', { action: 'join', name: NAME.player }, 1000);
  applyAction(room, 'red', { action: 'move', from: 70, to: 67 }, 1000);
  applyAction(room, 'black', { action: 'move', from: 7, to: 24 }, 1000);
  const [one, two] = room.history;
  assert.equal(one.text, '炮二平五');
  assert.equal(historyMoveText(one, 'wxf'), 'C2=5');
  assert.equal(historyMoveText(two, 'wxf'), 'H8+7');
  assert.equal(historyMoveText(one, 'chinese'), '炮二平五');
  // An old room stored a simplified 车: the Chinese side still draws 車.
  assert.equal(
    historyMoveText({ ...one, text: '车一进一' }, 'chinese'),
    '車一进一',
  );
  assert.equal(historyMoveText({ ...one, text: '车一进一' }, 'wxf'), 'C2=5');
  assert.equal(historyMoveText(one, 'vietnamese'), 'P2-5');
  assert.equal(historyMoveText(two, 'vietnamese'), 'M8.7');
  assert.equal(
    historyMoveText({ ...one, text: '车一进一' }, 'vietnamese'),
    'P2-5',
  );
});
test('棋谱列表：英文显示 WXF，越南语显示越南记谱，没有语言提供者时仍是中文', () => {
  const room = newRoom('r', { id: 'red', name: NAME.player }, 0, 1000);
  applyAction(room, 'black', { action: 'join', name: NAME.player }, 1000);
  applyAction(room, 'red', { action: 'move', from: 70, to: 67 }, 1000);
  applyAction(room, 'black', { action: 'move', from: 7, to: 24 }, 1000);
  const record = (extra = {}) =>
    createElement(GameRecord, {
      history: room.history,
      index: 2,
      onNavigate: () => {},
      onLive: () => {},
      ...extra,
    });
  const english = renderToStaticMarkup(
    createElement(
      LocaleProvider,
      { page: 'home', initialLocale: 'en' },
      record(),
    ),
  );
  assert(english.includes('C2=5') && english.includes('H8+7'));
  assert(english.includes('Previous move'));
  assert(!CJK.test(english));
  const chinese = renderToStaticMarkup(
    createElement(
      LocaleProvider,
      { page: 'home', initialLocale: 'zh' },
      record(),
    ),
  );
  assert(chinese.includes('炮二平五') && chinese.includes('上一步'));
  assert.equal(renderToStaticMarkup(record()), chinese);
  const vietnamese = renderToStaticMarkup(
    createElement(
      LocaleProvider,
      { page: 'home', initialLocale: 'vi' },
      record(),
    ),
  );
  assert(vietnamese.includes('P2-5') && vietnamese.includes('M8.7'));
  assert(vietnamese.includes('Nước trước'));
  assert(!CJK.test(vietnamese));
});

// ---- Stored tokens are shown in the viewer's language, and only then ----
const REASONS = [
  REASON.mate,
  REASON.stalemate,
  REASON.timeout,
  REASON.perpetual,
  REASON.chase,
  REASON.kill,
  REASON.agreed,
  REASON.repetition,
  REASON.quiet,
  REASON.material,
  REASON.resigned.red,
  REASON.resigned.black,
];
test('终局原因：中文原样，英文、越南语翻译，不认识的原因照原样显示', () => {
  for (const reason of REASONS) {
    assert.equal(reasonText('zh', reason), reason);
    assert(!CJK.test(reasonText('en', reason)), reason);
    assert(!CJK.test(reasonText('vi', reason)), reason);
  }
  assert.equal(reasonText('vi', REASON.mate), 'Chiếu bí');
  assert.equal(reasonText('vi', REASON.resigned.red), 'Đỏ xin thua');
  assert.equal(reasonText('vi', '以后新增的原因'), '以后新增的原因');
  assert.equal(reasonText('en', REASON.mate), 'Checkmate');
  assert.equal(reasonText('en', REASON.stalemate), 'No legal moves');
  assert.equal(reasonText('en', REASON.resigned.black), 'Black resigned');
  assert.equal(reasonText('en', '以后新增的原因'), '以后新增的原因');
  assert.equal(reasonText('en', 'toString'), 'toString');
});
test('默认名字：中文原样，英文翻译；用户自己起的名字不动', () => {
  assert.equal(playerName('zh', NAME.player), '棋友');
  assert.equal(playerName('en', NAME.player), 'Player');
  assert.equal(playerName('en', NAME.me), 'You');
  assert.equal(playerName('en', NAME.ai), 'Xiangqi AI');
  assert.equal(playerName('en', '老张'), '老张');
  assert.equal(playerName('en', 'Alice'), 'Alice');
  assert.equal(playerName('vi', NAME.player), 'Bạn cờ');
  assert.equal(playerName('vi', NAME.ai), 'AI cờ tướng');
  assert.equal(playerName('vi', 'Minh'), 'Minh');
});
test('存储用的口令没有改动（旧存档、旧房间靠它们比对）', () => {
  assert.deepEqual(REASONS, [
    '将死',
    '困毙',
    '超时',
    '长将判负',
    '长捉判负',
    '长杀判负',
    '双方同意和棋',
    '三次重复局面',
    '连续 60 回合未吃子',
    '双方均无进攻子力',
    '红方认输',
    '黑方认输',
  ]);
  assert.deepEqual(
    [NAME.player, NAME.me, NAME.ai],
    ['棋友', '我方', '象棋 AI'],
  );
  const room = newRoom('r', { id: 'a', name: NAME.me }, 0, 1000);
  applyAction(room, 'b', { action: 'join', name: NAME.ai }, 1000);
  applyAction(room, 'a', { action: 'resign' }, 1000);
  assert.deepEqual(room.result, { winner: 'black', reason: '红方认输' });
  assert.equal(room.players.red?.name, '我方');
  assert.equal(room.players.black?.name, '象棋 AI');
});
test('旧存档照常读取、重放，并能用英文、越南语标注', () => {
  const room = newRoom(
    'old',
    { id: 'red', name: NAME.me },
    0,
    Date.parse('2026-06-15T12:00:00Z'),
  );
  applyAction(room, 'black', { action: 'join', name: NAME.ai }, 1000);
  applyAction(room, 'red', { action: 'move', from: 70, to: 67 }, 1000);
  applyAction(room, 'red', { action: 'resign' }, 1000);
  const game = archiveGame(room, {
    id: 'ai:old:1',
    date: '2026-06-15T12:00:00.000Z',
    mode: { kind: 'ai', level: 'medium' },
    viewerSide: 'red',
  });
  // What an archive written before this change looks like, byte for byte.
  const stored = JSON.parse(JSON.stringify(game));
  assert.equal(stored.result.reason, '红方认输');
  assert.deepEqual(stored.players, { red: '我方', black: '象棋 AI' });
  const parsed = parseArchive(stored)!;
  assert.deepEqual(replayArchive(parsed).result, game.result);
  assert.deepEqual(archiveLabel(parsed), { opponent: '象棋 AI', result: '负' });
  assert.deepEqual(archiveLabel(parsed, 'en'), {
    opponent: 'Xiangqi AI',
    result: 'Lost',
  });
  assert.equal(
    archiveLabel({ ...parsed, viewerSide: null }, 'en').result,
    'Black won',
  );
  assert.equal(
    archiveLabel({ ...parsed, viewerSide: null }, 'en').opponent,
    'You / Xiangqi AI',
  );
  assert.equal(archiveLabel({ ...parsed, viewerSide: null }).result, '黑方胜');
  assert.deepEqual(archiveLabel(parsed, 'vi'), {
    opponent: 'AI cờ tướng',
    result: 'Thua',
  });
  assert.equal(
    archiveLabel({ ...parsed, viewerSide: null }, 'vi').result,
    'Đen thắng',
  );
  assert.match(formatDateTime('vi', parsed.date), /2026/);
  assert.match(formatDateTime('en', parsed.date), /2026/);
  assert.equal(
    formatDateTime('zh', parsed.date),
    new Date(parsed.date).toLocaleString('zh-CN'),
  );
});

// ---- Ink stamps ----
test('印章：中文字样不变，英文、越南语显示各自的词，换语言即时生效', () => {
  const mate = resultEffect({ winner: 'red', reason: REASON.mate }, 'x');
  assert.equal(mate.title, '绝杀');
  assert.equal(stampWords('en', mate).title, 'Mate');
  assert.equal(stampWords('en', mate).detail, 'Red wins · Checkmate');
  assert.equal(stampWords('zh', mate).detail, '红方获胜 · 将死');
  const check = {
    ...resultEffect({ winner: 'red', reason: REASON.mate }, 'y'),
    text: {
      title: 'stamp.check' as const,
      detail: 'stamp.check.detail' as const,
      side: 'black' as const,
    },
  };
  assert.equal(stampWords('zh', check).word, '将');
  assert.equal(stampWords('en', check).word, 'Check');
  assert.equal(stampWords('en', check).detail, 'Black must answer');
  for (const reason of [
    REASON.stalemate,
    REASON.timeout,
    REASON.perpetual,
    REASON.resigned.red,
    REASON.quiet,
    REASON.material,
  ]) {
    const words = stampWords(
      'en',
      resultEffect({ winner: 'black', reason }, 'z', true),
    );
    assert(!CJK.test(words.title + words.detail), reason);
    assert(words.detail.startsWith('Exploring · '));
    const vietnamese = stampWords(
      'vi',
      resultEffect({ winner: 'black', reason }, 'z', true),
    );
    assert(!CJK.test(vietnamese.title + vietnamese.detail), reason);
    assert(vietnamese.detail.startsWith('Thử nước · '));
  }
  assert.equal(stampWords('vi', mate).title, 'Chiếu bí');
  assert.equal(stampWords('vi', mate).detail, 'Đỏ thắng · Chiếu bí');
  assert.equal(stampWords('vi', check).word, 'Chiếu');
  assert.equal(stampWords('vi', check).detail, 'Đen phải đỡ chiếu');
  const draw = resultEffect({ winner: 'draw', reason: REASON.agreed }, 'd');
  assert.equal(draw.title, '和棋');
  assert.equal(stampWords('en', draw).title, 'Draw');
  assert.equal(stampWords('en', draw).detail, 'Draw by agreement');
  const feedback = updateFeedback(
    {
      id: 'r',
      round: 1,
      version: 1,
      history: [],
      result: null,
      turn: 'red',
      board: initialBoard(),
    },
    {
      id: 'r',
      round: 1,
      version: 2,
      history: [
        {
          side: 'red',
          captured: { side: 'black', kind: 'h', id: 'h' },
          check: false,
        } as Move,
      ],
      result: null,
      turn: 'black',
      board: initialBoard(),
    },
  );
  assert.equal(feedback.effect?.title, '吃');
  assert.equal(stampWords('en', feedback.effect!).title, 'Capture');
  assert.equal(stampWords('vi', feedback.effect!).title, 'Ăn');
});

// ---- Errors ----
test('错误码：每个码都有每种语言，AppError 的 message 仍是中文', () => {
  const codes = keys.filter((key) => key.startsWith('err.'));
  assert(codes.length >= 50);
  for (const key of codes) {
    const code = key.slice(4) as never;
    const error = new AppError(code, { n: 4 });
    assert.equal(error.message, t('zh', key, { n: 4 }));
    assert.equal(error.code, code);
    assert(en[key].length > 8);
    assert(vi[key].length > 8);
  }
  const full = new GameError('room-full', 409);
  assert.equal(full.status, 409);
  assert.equal(full.message, '棋桌已坐满，你可以观战。');
});
test('接口错误同时带中文 error 和 code；客户端按当前语言显示，认不出的码用 error', () => {
  assert.deepEqual(errorBody('sign-in-required'), {
    error: '请先登录。',
    code: 'sign-in-required',
  });
  assert.deepEqual(errorBody('analysis-ply-incomplete', { n: 7 }), {
    error: '第 7 步未获得完整评分，请重试',
    code: 'analysis-ply-incomplete',
  });
  const served = apiError(errorBody('room-full'), 409, 'action-failed');
  assert.equal(served.code, 'room-full');
  assert.equal(
    errorText('zh', errorInfo(served, 'action-failed')),
    '棋桌已坐满，你可以观战。',
  );
  assert.equal(
    errorText('en', errorInfo(served, 'action-failed')),
    'The table is full, but you can watch.',
  );
  assert.equal(
    errorText('vi', errorInfo(served, 'action-failed')),
    'Bàn cờ đã đủ người, bạn có thể vào xem.',
  );
  assert.equal(
    errorText(
      'vi',
      errorInfo(
        new AppError('analysis-ply-incomplete', { n: 3 }),
        'analysis-failed',
      ),
    ),
    'Nước 3 chưa có điểm đánh giá đầy đủ. Hãy thử lại.',
  );
  const newer = apiError(
    { error: '一个新的错误。', code: 'added-later' },
    400,
    'action-failed',
  );
  assert.equal(
    errorText('en', errorInfo(newer, 'action-failed')),
    '一个新的错误。',
  );
  const bare = apiError({ error: '旧服务器的话。' }, 400, 'action-failed');
  assert.equal(bare.code, undefined);
  assert.equal(
    errorText('en', errorInfo(bare, 'action-failed')),
    '旧服务器的话。',
  );
  const empty = apiError({}, 500, 'action-failed');
  assert.equal(
    errorText('en', errorInfo(empty, 'action-failed')),
    'That did not go through.',
  );
  assert.equal(
    errorText('zh', errorInfo(empty, 'action-failed')),
    '操作未成功。',
  );
  const analysis = errorInfo(
    new AppError('analysis-ply-incomplete', { n: 3 }),
    'analysis-failed',
  );
  assert.equal(
    errorText('en', analysis),
    'Move 3 did not get a complete score. Please try again.',
  );
  assert.equal(errorText('zh', analysis), '第 3 步未获得完整评分，请重试');
  assert.equal(
    errorText(
      'en',
      errorInfo(new TypeError('Failed to fetch'), 'network-unstable'),
    ),
    'Failed to fetch',
  );
  assert.equal(
    errorText('en', errorInfo('not an error', 'network-unstable')),
    'The network looks unstable. Please try again in a moment.',
  );
  assert.equal(hasMessage('err.room-full'), true);
  assert.equal(hasMessage('err.nope'), false);
});

// ---- Room notes ----
const played = () => {
  const room: Room = newRoom('n', { id: 'red', name: NAME.player }, 0, 1000);
  return room;
};
test('房间提示：旧的纯文字原样显示，新的按语言生成', () => {
  const room = played();
  assert.deepEqual(room.note, { key: 'table-ready' });
  assert.equal(noteText('zh', room, 'chinese'), '棋桌已备好，等待好友入座');
  assert.equal(
    noteText('en', room, 'wxf'),
    'The table is set. Waiting for a friend to sit down.',
  );
  const legacy = { ...room, note: '好友已入座，红方先行' };
  assert.equal(noteText('en', legacy, 'wxf'), '好友已入座，红方先行');
  applyAction(room, 'b', { action: 'join', name: NAME.player }, 1000);
  assert.equal(noteText('zh', room, 'chinese'), '好友已入座，红方先行');
  applyAction(room, 'red', { action: 'move', from: 70, to: 67 }, 1000);
  assert.equal(noteText('zh', room, 'chinese'), '炮二平五');
  assert.equal(noteText('en', room, 'wxf'), 'C2=5');
  applyAction(room, 'b', { action: 'move', from: 25, to: 70 }, 1000);
  assert.equal(noteText('zh', room, 'chinese'), '炮8进5');
  assert.equal(noteText('en', room, 'wxf'), 'C8+5');
  applyAction(room, 'red', { action: 'undo' }, 1000);
  assert.equal(noteText('zh', room, 'chinese'), '红方悔了一步 · 炮8进5');
  assert.equal(noteText('en', room, 'wxf'), 'Red took back a move · C8+5');
  applyAction(room, 'b', { action: 'offer-draw' }, 1000);
  applyAction(room, 'red', { action: 'respond', accept: false }, 1000);
  assert.equal(noteText('zh', room, 'chinese'), '红方婉拒了提和');
  assert.equal(noteText('en', room, 'wxf'), 'Red declined the draw offer');
  applyAction(room, 'red', { action: 'resign' }, 1000);
  assert.equal(noteText('zh', room, 'chinese'), '红方认输');
  assert.equal(noteText('en', room, 'wxf'), 'Red resigned');
  applyAction(room, 'red', { action: 'offer-rematch' }, 1000);
  assert.equal(noteText('en', room, 'wxf'), 'Red invites a restart');
  applyAction(room, 'b', { action: 'ready' }, 1000);
  assert.equal(noteText('zh', room, 'chinese'), '交换先后手，新一局开始');
  assert.equal(
    noteText('en', room, 'wxf'),
    'Sides swapped. A new game begins.',
  );
  assert(!CJK.test(noteText('en', room, 'wxf')));
  assert.equal(
    noteText('vi', room, 'vietnamese'),
    'Đã đổi màu quân. Ván mới bắt đầu.',
  );
});
test('房间提示：越南语用越南记谱', () => {
  const room = played();
  applyAction(room, 'b', { action: 'join', name: NAME.player }, 1000);
  assert.equal(
    noteText('vi', room, 'vietnamese'),
    'Bạn cờ đã vào bàn. Đỏ đi trước.',
  );
  applyAction(room, 'red', { action: 'move', from: 70, to: 67 }, 1000);
  assert.equal(noteText('vi', room, 'vietnamese'), 'P2-5');
  applyAction(room, 'b', { action: 'move', from: 25, to: 70 }, 1000);
  assert.equal(noteText('vi', room, 'vietnamese'), 'P8.5');
  applyAction(room, 'red', { action: 'undo' }, 1000);
  assert.equal(
    noteText('vi', room, 'vietnamese'),
    'Đỏ đã đi lại một nước · P8.5',
  );
  applyAction(room, 'red', { action: 'resign' }, 1000);
  assert.equal(noteText('vi', room, 'vietnamese'), 'Đỏ xin thua');
});
test('房间提示：只弹对方婉拒提和，其余都不弹', () => {
  const room = played();
  const view = (you: 'red' | 'black' | null) => ({
    ...structuredClone(room),
    you,
  });
  // Each step: what red, black and a spectator see before and after.
  const step = (act: () => void) => {
    const before = { red: view('red'), black: view('black'), none: view(null) };
    act();
    const after = { red: view('red'), black: view('black'), none: view(null) };
    return (['red', 'black', 'none'] as const).map((who) => {
      const told = announcedNote(before[who], after[who]);
      return told && noteText('zh', { ...after[who], note: told }, 'chinese');
    });
  };
  const quiet = [null, null, null];
  assert.deepEqual(
    step(() =>
      applyAction(room, 'b', { action: 'join', name: NAME.player }, 1000),
    ),
    quiet,
  );
  assert.deepEqual(
    step(() =>
      applyAction(room, 'red', { action: 'move', from: 70, to: 67 }, 1000),
    ),
    quiet,
  );
  assert.deepEqual(
    step(() => applyAction(room, 'red', { action: 'undo' }, 1000)),
    quiet,
  );
  applyAction(room, 'b', { action: 'offer-draw' }, 1000);
  assert.deepEqual(
    step(() =>
      applyAction(room, 'red', { action: 'respond', accept: false }, 1000),
    ),
    [null, '红方婉拒了提和', '红方婉拒了提和'],
  );
  // A second refusal is told again. A draw is offered once on a board, so moves come between.
  applyAction(room, 'red', { action: 'move', from: 54, to: 45 }, 1500);
  applyAction(room, 'b', { action: 'offer-draw' }, 2000);
  assert.deepEqual(
    step(() =>
      applyAction(room, 'red', { action: 'respond', accept: false }, 2000),
    ),
    [null, '红方婉拒了提和', '红方婉拒了提和'],
  );
  // Taking back one's own offer is not a refusal.
  applyAction(room, 'b', { action: 'move', from: 27, to: 36 }, 2200);
  applyAction(room, 'b', { action: 'offer-draw' }, 2500);
  assert.deepEqual(
    step(() => applyAction(room, 'b', { action: 'cancel-offer' }, 2500)),
    quiet,
  );
  // A chat message changes the room but not the note.
  assert.deepEqual(
    step(() =>
      applyAction(room, 'red', { action: 'chat', phrase: 'greet' }, 3000),
    ),
    quiet,
  );
  applyAction(room, 'red', { action: 'resign' }, 4000);
  assert.deepEqual(
    step(() => applyAction(room, 'b', { action: 'undo' }, 4000)),
    quiet,
  );
  // Going back to the 准备 table, changing the next game there and the swap for a new game
  // stay quiet too.
  applyAction(room, 'b', { action: 'resign' }, 5000);
  assert.deepEqual(
    step(() => applyAction(room, 'b', { action: 'offer-rematch' }, 5000)),
    quiet,
  );
  assert.deepEqual(
    step(() =>
      applyAction(room, 'red', { action: 'settings', mode: 'xiangqi' }, 5000),
    ),
    quiet,
  );
  assert.deepEqual(
    step(() => applyAction(room, 'b', { action: 'ready' }, 5000)),
    quiet,
  );
  // A first look at a room, or another room, tells nothing.
  assert.equal(announcedNote(null, view('red')), null);
  assert.equal(
    announcedNote({ ...view('red'), id: 'other' }, view('red')),
    null,
  );
});
test('需同意的房间：对方婉拒悔棋也弹出提示，三种语言都有', () => {
  const room = newFriendRoom('ask', { id: 'red', name: '红' }, 0, 1000);
  applyAction(room, 'b', { action: 'join', name: '黑' }, 1000);
  applyAction(room, 'red', { action: 'ready' }, 1000);
  applyAction(room, 'b', { action: 'ready' }, 1000);
  applyAction(room, 'red', { action: 'move', from: 70, to: 67 }, 1000);
  applyAction(room, 'red', { action: 'undo' }, 1000);
  const before = { ...structuredClone(room), you: 'red' as const };
  applyAction(room, 'b', { action: 'respond', accept: false }, 2000);
  const told = announcedNote(before, { ...structuredClone(room), you: 'red' });
  assert.deepEqual(told, {
    key: 'declined',
    side: 'black',
    offer: 'undo',
    at: 2000,
  });
  const as = (locale: 'zh' | 'en' | 'vi') =>
    noteText(locale, room, locale === 'zh' ? 'chinese' : 'wxf');
  assert.equal(as('zh'), '黑方婉拒了悔棋');
  assert.equal(as('en'), 'Black declined the takeback');
  assert.equal(as('vi'), 'Đen đã từ chối cho đi lại');
  // Black, who said no, is not told; nor is red when red withdraws the request.
  assert.equal(
    announcedNote(
      { ...before, you: 'black' },
      { ...structuredClone(room), you: 'black' },
    ),
    null,
  );
});
test('房间的字段保持原样：note 之外没有新增，历史里仍存中文着法', () => {
  const room = played();
  applyAction(room, 'b', { action: 'join', name: NAME.player }, 1000);
  applyAction(room, 'red', { action: 'move', from: 70, to: 67 }, 1000);
  assert.deepEqual(
    Object.keys(room).sort(),
    [
      'board',
      'chat',
      'clockMinutes',
      'clocks',
      'createdAt',
      'history',
      'id',
      'note',
      'offer',
      'players',
      'quiet',
      'result',
      'round',
      'turn',
      'turnAt',
    ].sort(),
  );
  assert.equal(room.history[0].text, '炮二平五');
});

// ---- Commentary ----
test('讲解：英文是自然的英文句子，着法用 WXF，越南语用越南记谱，中文输出不变', () => {
  const before = initialBoard();
  const { from, to } = engineMove('i1i2')!;
  const move: Move = {
    from,
    to,
    side: 'red',
    text: notation(before, from, to),
    captured: null,
    check: false,
    before,
    clocks: { red: 0, black: 0 },
    quietBefore: 0,
  };
  const evaluation = (score: number, pv: string[]) => ({
    score: { kind: 'cp' as const, value: score },
    depth: 12,
    pv,
  });
  const result = analyseMove({
    ply: 1,
    side: 'red',
    move: 'i1i2',
    before: evaluation(0, ['h1g3', 'h10g8']),
    after: evaluation(-300, ['h8h1']),
    played: evaluation(-300, ['i1i2', 'h8h1']),
  });
  const chinese = explainMove(move, result);
  assert.deepEqual(chinese, explainMove(move, result, 'zh'));
  assert.deepEqual(chinese.problem, [
    '红車走开后，红马失去保护，黑方可以炮8进7吃掉它。',
  ]);
  const english = explainMove(move, result, 'en');
  assert.deepEqual(english.problem, [
    'With the Red Chariot gone, the Red Horse is no longer protected. Black can capture it with C8+7.',
  ]);
  assert.equal(
    english.reason[0],
    'The engine prefers H2+3. Evaluation afterwards: Even; main line: H2+3, H8+7.',
  );
  assert(english.certain);
  for (const text of [...english.problem, ...english.reason])
    assert(!CJK.test(text), text);
  // The notation is its own choice: English text can still use the Chinese notation.
  assert.match(explainMove(move, result, 'en', 'chinese').problem[0], /炮8进7/);
  assert.equal(scoreText({ kind: 'cp', value: 133 }, 'en'), 'Red +133');
  assert.equal(scoreText({ kind: 'cp', value: -767 }, 'en'), 'Black +767');
  assert.equal(scoreText({ kind: 'cp', value: 4 }, 'en'), 'Even');
  assert.equal(
    scoreText({ kind: 'mate', winner: 'red', plies: 5 }, 'en'),
    'Red mates in 3',
  );
  assert.equal(scoreText({ kind: 'result', winner: 'draw' }, 'en'), 'Draw');
  assert.equal(scoreText(null, 'en'), 'Analyzing…');
  assert.equal(ratingLabel('en', 'blunder'), '??');
  assert.equal(ratingLabel('en', 'blunder', true), 'Blunder');
  assert.equal(ratingLabel('zh', 'blunder'), '错');
  // Vietnamese reads the same analysis with its own notation.
  const vietnamese = explainMove(move, result, 'vi');
  assert.deepEqual(vietnamese.problem, [
    'Khi Xe Đỏ rời đi, Mã Đỏ không còn được bảo vệ. Đen có thể ăn nó bằng P8.7.',
  ]);
  assert.equal(
    vietnamese.reason[0],
    'Máy thích M2.3 hơn. Đánh giá sau đó: Cân bằng; biến chính: M2.3, M8.7.',
  );
  assert.equal(scoreText({ kind: 'cp', value: 133 }, 'vi'), 'Đỏ +133');
  assert.equal(
    scoreText({ kind: 'mate', winner: 'black', plies: 5 }, 'vi'),
    'Đen chiếu bí sau 3 nước',
  );
  assert.equal(ratingLabel('vi', 'blunder', true), 'Sai lầm nghiêm trọng');
});

test('讲解：同样的局面在每种语言里各个模板都填满了参数', () => {
  const cp = (value: number): AnalysisScore => ({ kind: 'cp', value });
  const line = (score: AnalysisScore, pv: string[]) => ({
    score,
    depth: 12,
    pv,
  });
  const apply = (tokens: string[], start = initialBoard()) =>
    tokens.reduce((board, token) => {
      const { from, to } = engineMove(token)!;
      return moveBoard(board, from, to);
    }, start);
  const explain = (
    before: Board,
    side: Side,
    token: string,
    lines: {
      best: string[];
      actual: string[];
      bestScore?: AnalysisScore;
      playedScore?: AnalysisScore;
    },
    locale: Locale,
  ) => {
    const { from, to } = engineMove(token)!;
    const move: Move = {
      from,
      to,
      side,
      text: notation(before, from, to),
      captured: before[to],
      check: false,
      before,
      clocks: { red: 0, black: 0 },
      quietBefore: 0,
    };
    const played = lines.playedScore ?? cp(side === 'red' ? -300 : 300);
    const result = analyseMove({
      ply: 1,
      side,
      move: token,
      before: line(lines.bestScore ?? cp(0), lines.best),
      after: line(played, lines.actual.slice(1)),
      played: line(played, lines.actual),
    });
    return explainMove(move, result, locale);
  };
  const hung = apply(['i1i2', 'b8e8']);
  const attacked = apply(['i1i2', 'a10a9']);
  const fork = mk([
    ['red', 'k', 'e1'],
    ['red', 'h', 'c3'],
    ['black', 'k', 'd10'],
    ['black', 'r', 'b6'],
    ['black', 'h', 'f6'],
    ['black', 'p', 'd6'],
  ]);
  const cases: [
    string,
    (locale: Locale) => ReturnType<typeof explainMove>[],
  ][] = [
    [
      'hung',
      (locale) => [
        explain(
          hung,
          'red',
          'i2h2',
          { best: ['h1g3'], actual: ['i2h2', 'h8h2'] },
          locale,
        ),
      ],
    ],
    [
      'ignored',
      (locale) => [
        explain(
          attacked,
          'red',
          'g4g5',
          { best: ['h1g3', 'a9d9'], actual: ['g4g5', 'h8h1'] },
          locale,
        ),
      ],
    ],
    [
      'fork',
      (locale) => [
        explain(
          fork,
          'red',
          'e1e2',
          {
            best: ['c3d5'],
            actual: ['e1e2', 'b6b5'],
            bestScore: cp(300),
            playedScore: cp(0),
          },
          locale,
        ),
      ],
    ],
    [
      'missed capture',
      (locale) => [
        explain(
          apply(['i1i2', 'b8e8', 'i2h2']),
          'black',
          'e8e4',
          {
            best: ['h8h2', 'h1g3'],
            actual: ['e8e4', 'h2h8'],
            bestScore: cp(-650),
            playedScore: cp(-100),
          },
          locale,
        ),
      ],
    ],
    [
      'mates',
      (locale) => [
        explain(
          initialBoard(),
          'red',
          'h3e3',
          {
            best: ['b3e3'],
            actual: ['h3e3', 'h10g8', 'h1g3', 'i10h10'],
            playedScore: { kind: 'mate', winner: 'black', plies: 3 },
          },
          locale,
        ),
        explain(
          initialBoard(),
          'red',
          'i1i2',
          {
            best: ['h3e3'],
            actual: ['i1i2', 'h10g8'],
            bestScore: { kind: 'mate', winner: 'red', plies: 1 },
            playedScore: cp(0),
          },
          locale,
        ),
      ],
    ],
  ];
  const sentences: Record<string, Record<string, string[]>> = {};
  for (const locale of LOCALES) {
    sentences[locale] = {};
    for (const [name, run] of cases) {
      const texts = run(locale).flatMap((c) => [...c.problem, ...c.reason]);
      for (const text of texts) {
        assert(!/[{}]/.test(text), `${locale} ${name}: ${text}`);
        if (locale !== 'zh')
          assert(!CJK.test(text), `${locale} ${name}: ${text}`);
      }
      sentences[locale][name] = texts;
    }
  }
  const { en: english, vi: vietnamese } = sentences;
  assert.deepEqual(english.hung, [
    'R1=2 puts the Red Chariot where the Black Cannon can capture it for free.',
    'The engine prefers H2+3. Evaluation afterwards: Even; main line: H2+3.',
  ]);
  assert.deepEqual(english.ignored, [
    'Black was already attacking the Red Horse, and this move does not deal with it.',
    'H2+3 moves the attacked Red Horse to safety.',
  ]);
  assert.equal(
    english.fork[1],
    'H7+6 attacks the Black Chariot and the Black Horse at once, and Black cannot save both.',
  );
  assert.deepEqual(english['missed capture'], [
    'This misses a chance to win material: C8+6 captures the Red Chariot.',
    'In the recommended line (C8+6), Black nets about 9 points of material.',
  ]);
  assert.deepEqual(english.mates.slice(0, 1), [
    'This allows Black to mate in 2: H8+7, H2+3, R9=8.',
  ]);
  assert(english.mates.includes('This misses a forced mate.'));
  assert(
    english.mates.includes(
      'A mate in 1 was available, starting with C2=5: C2=5.',
    ),
  );
  // The same sentences in Vietnamese, with the moves in Vietnamese notation.
  assert.deepEqual(vietnamese.hung, [
    'X1-2 đưa Xe Đỏ tới chỗ Pháo Đen có thể ăn không mất gì.',
    'Máy thích M2.3 hơn. Đánh giá sau đó: Cân bằng; biến chính: M2.3.',
  ]);
  assert.equal(
    vietnamese.fork[1],
    'M7.6 bắt đôi Xe Đen và Mã Đen cùng lúc, Đen không giữ được cả hai.',
  );
  assert.deepEqual(vietnamese['missed capture'], [
    'Nước này bỏ lỡ cơ hội được quân: P8.6 ăn được Xe Đỏ.',
    'Theo biến gợi ý (P8.6), Đen được khoảng 9 điểm quân.',
  ]);
  assert(
    vietnamese.mates.includes(
      'Nước này để Đen chiếu bí sau 2 nước: M8.7, M2.3, X9-8.',
    ),
  );
});

// ---- Nothing Chinese is left in the code that builds the English interface ----
/** Chinese that stays: the graphics (seals, river, avatars, lobby art) and guard errors
 * that are never shown (anything shown has a code). */
const ALLOWED: Record<string, string[]> = {
  'lib/tokens.ts': ['*'],
  'lib/xiangqi.ts': ['*'],
  // The characters a Chinese game record is written in, which the importer reads.
  'lib/record.ts': ['*'],
  'lib/locales/zh.ts': ['*'],
  // Each language is named in its own script in the language menu.
  'lib/i18n.ts': ['中文'],
  'app/page.tsx': ['楚', '帅', '将'],
  'components/ai-game.tsx': ['楚', '帅', '将'],
  'components/position-editor.tsx': ['楚'],
  'components/endgame-list.tsx': ['楚'],
  'components/chess-board.tsx': ['楚 河', '漢 界'],
  'components/result-screen.tsx': ['帅', '将'],
  // Full-width parentheses: trimming a long Google display name, not interface text.
  'worker/google.ts': ['（', '）'],
  'lib/ai-game.ts': ['无效棋盘坐标'],
  'lib/ai-engine.ts': ['无效的限定搜索着法'],
  'lib/archive.ts': ['只能保存已结束的完整对局'],
  'lib/archive-storage.ts': [
    '本地存储不可用',
    '存档数据库打开超时',
    '存档数据库被占用',
  ],
  'lib/analysis-cache.ts': [
    '分析结果与对局不匹配，未写入缓存',
    '分析结果缺少引擎设置，未写入缓存',
    '分析缓存打开超时',
    '分析缓存被其他页面占用',
  ],
  'lib/client-api.ts': [
    '无效棋室请求',
    '账号状态读取失败',
    '退出登录失败',
    '删除账号失败',
    '账号对局读取失败',
  ],
  'lib/game-analysis.ts': [
    '无效走棋方',
    '评级阈值必须在 0 到 1 之间严格递增',
    '分数换算尺度必须为有限正数',
    '分数必须为有限数',
    '杀棋距离必须为非负整数',
    '无效评分类型',
    '无效引擎记谱',
    '搜索深度必须为非负整数',
    '胜率损失必须在 0 到 1 之间',
    '步号必须从 1 开始',
    '已终局的局面不能继续评级走子',
    '限定搜索与实际着法不一致',
    '候选着必须是列表',
    '候选着缺少着法',
    '缺少对局标识',
    '存档中没有这一步',
  ],
};
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts') ? [path] : [];
  });
}
test('规则弹窗的悔棋说法与建房时的三个选项一致，隐私页删账号的路径与界面一致', () => {
  for (const locale of LOCALES) {
    const rule = t(locale, 'rules.2.body');
    for (const key of ['undo.ask', 'undo.never', 'undo.free'] as const)
      assert(rule.includes(t(locale, key)), `${locale} 没提到 ${key}`);
  }
  const privacy = readFileSync('public/privacy.html', 'utf8').replace(
    /\s+/g,
    ' ',
  );
  const zh = privacy.slice(privacy.indexOf('<h2>删除账号</h2>'));
  const english = privacy.slice(privacy.indexOf('Deleting your account'));
  for (const key of [
    'profile.title',
    'club.settings',
    'account.delete',
  ] as const) {
    assert(zh.slice(0, 80).includes(t('zh', key)), key);
    assert(english.slice(0, 140).includes(t('en', key)), key);
  }
});
test('每种语言一个大厅网址：网页、hreflang、站点地图和隔离响应头都列全', () => {
  const index = readFileSync('index.html', 'utf8');
  const sitemap = readFileSync('public/sitemap.xml', 'utf8');
  const headers = readFileSync('public/_headers', 'utf8');
  for (const locale of LOCALES) {
    const url = `https://chuhanxiangqi.com${homePath(locale)}`;
    assert(index.includes(`hreflang="${locale}" href="${url}"`), url);
    assert(sitemap.includes(`<loc>${url}</loc>`), url);
    assert(headers.includes(`\n${homePath(locale)}*\n`), url);
    const page = localePage(index, locale);
    const { htmlLang } = localeMeta(locale);
    assert(page.includes(`<html lang="${htmlLang}">`));
    assert(page.includes(`<link rel="canonical" href="${url}" />`));
    assert(page.includes(`<title>${t(locale, 'meta.home.title')}</title>`));
    assert.equal(
      page.split(t(locale, 'meta.home.description')).length - 1,
      4,
      '描述、分享卡片两处、结构化数据',
    );
    assert.doesNotThrow(() =>
      JSON.parse(page.match(/ld\+json">([\s\S]*?)<\/script>/)![1]),
    );
  }
  assert(
    !/rel="canonical"|"og:url"/.test(index),
    '/ 上写了规范网址，邀请链接会变成首页',
  );
});
const withoutComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
test('components/、app/、lib/、worker/、web/ 里没有写死的中文（词典与白名单除外）', () => {
  const files = ['components', 'app', 'lib', 'worker', 'web'].flatMap(sources);
  assert(files.length > 60);
  const leaks: string[] = [];
  for (const file of files) {
    const allowed = ALLOWED[file] ?? [];
    if (allowed.includes('*')) continue;
    let code = withoutComments(readFileSync(file, 'utf8'));
    for (const literal of allowed) code = code.split(literal).join('');
    code.split('\n').forEach((line, i) => {
      if (CJK.test(line))
        leaks.push(`${file}:${i + 1}: ${line.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(leaks, []);
  // The allowlist itself must not rot: every entry is still in its file.
  for (const [file, literals] of Object.entries(ALLOWED))
    for (const literal of literals)
      if (literal !== '*')
        assert(
          readFileSync(file, 'utf8').includes(literal),
          `${file} 不再含有 ${literal}`,
        );
});

console.log(`${checks} i18n checks passed`);
