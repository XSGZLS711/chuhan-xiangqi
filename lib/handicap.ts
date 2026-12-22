import type { ErrorCode } from './errors';
import { t, type Locale, type MessageKey } from './i18n';
import { positionProblem } from './position';
import { initialBoard, type Board, type Kind, type Side } from './xiangqi';

/** 让子: the squares of the opening that stand empty when a game starts. Pure, like the rules. */
export type Handicap = number[];

/** The handicaps offered at a tap, on red's side: the left horse, both, the left chariot. */
export const HANDICAPS: readonly Handicap[] = [[82], [82, 88], [81]];

/** The same handicap given by the other side. */
export const turned = (off: Handicap): Handicap =>
  off.map((n) => 89 - n).sort((a, b) => a - b);
/** The handicap as a player on `side` sees it, both sides alike: `off` on the board with red
 * near for red, turned for black. The same call puts it back on the board. */
export const seenBy = (off: Handicap, side: Side): Handicap =>
  side === 'red' ? off : turned(off);
export const sameHandicap = (a: Handicap, b: Handicap) =>
  a.length === b.length && a.every((n) => b.includes(n));

/** The opening without the squares given away. */
export function handicapBoard(off: Handicap): Board {
  return initialBoard().map((p, n) => (off.includes(n) ? null : p));
}

/** The handicap a starting board amounts to, or null when it is not the opening less some
 * pieces. */
export function handicapOf(board: Board): Handicap | null {
  const off: Handicap = [];
  const full = initialBoard();
  for (let n = 0; n < 90; n++) {
    const p = board[n],
      home = full[n];
    if (p ? p.side !== home?.side || p.kind !== home.kind : home?.kind === 'k')
      return null;
    if (home && !p) off.push(n);
  }
  return off;
}

/** Why a game cannot start with these squares empty, or null when it can. The value may come
 * from outside: anything but distinct squares of the opening, the generals' aside, is refused. */
export function handicapProblem(off: unknown): ErrorCode | null {
  if (!Array.isArray(off) || new Set(off).size !== off.length)
    return 'bad-request';
  const full = initialBoard();
  if (
    !off.every(
      (n) => Number.isInteger(n) && full[n as number] && full[n]!.kind !== 'k',
    )
  )
    return 'bad-request';
  // Red moves first, so with both central soldiers gone the generals face each other.
  return positionProblem(handicapBoard(off), 'red') && 'handicap-facing';
}

const ORDER: Kind[] = ['r', 'h', 'c', 'a', 'e', 'p'];
/** What one side gives, in words: 单马, 双马, 车马炮, or how many when it is a long list. */
export function givenPieces(locale: Locale, squares: Handicap): string {
  const full = initialBoard();
  const counts = ORDER.map(
    (kind) =>
      [kind, squares.filter((n) => full[n]?.kind === kind).length] as const,
  ).filter(([, n]) => n);
  if (counts.length > 3)
    return t(locale, 'handicap.many', { n: squares.length });
  return counts
    .map(([kind, n]) =>
      t(
        locale,
        n > 2
          ? 'handicap.some'
          : n === 2
            ? 'handicap.two'
            : counts.length === 1
              ? 'handicap.only'
              : 'handicap.one',
        { n, piece: t(locale, `handicap.piece.${kind}` as MessageKey) },
      ),
    )
    .join(t(locale, 'handicap.join'));
}

/** Who gives what, as `viewer` reads it: 对方让双马. Without a seat it names the sides. */
export function handicapText(
  locale: Locale,
  off: Handicap,
  viewer: Side | null,
  opponent: 'ai' | 'friend',
): string {
  return (['red', 'black'] as Side[])
    .map((side) => {
      const squares = off.filter((n) => (n > 44 ? 'red' : 'black') === side);
      if (!squares.length) return '';
      const pieces = givenPieces(locale, squares);
      return viewer
        ? t(
            locale,
            side === viewer
              ? 'handicap.gives.me'
              : opponent === 'ai'
                ? 'handicap.gives.ai'
                : 'handicap.gives.friend',
            { pieces },
          )
        : t(locale, 'handicap.gives.side', {
            side: t(locale, side === 'red' ? 'side.red' : 'side.black'),
            pieces,
          });
    })
    .filter(Boolean)
    .join(' · ');
}
