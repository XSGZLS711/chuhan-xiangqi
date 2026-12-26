import {
  ARCHIVE_LIMIT,
  endedAgain,
  newestGames,
  parseArchive,
  syncArchives,
  type ArchivedGame,
} from './archive';
import { gameArchive, getArchivedGame } from './archive-storage';
import {
  ApiError,
  fetchAccountGame,
  fetchAccountGames,
  uploadGame,
  type AccountGamesPage,
} from './client-api';

// This browser's copy of the account's games, so that opening the lobby asks only for the
// games the account received since the last look, not all 200 again. It also tells which
// games the account already has, so none is sent twice.
export const ACCOUNT_GAMES = 'chuhan-account-games';
// Once a week the whole list is read again, in case the account dropped some.
export const ACCOUNT_REFRESH_MS = 7 * 86400000;

export type AccountGames = {
  /** The account the copy belongs to (`AccountGamesPage.owner`). */
  owner: string;
  /** When the account received the newest game here: the next look asks from then on. */
  cursor: number;
  /** When the whole list was last read. */
  read: number;
  games: ArchivedGame[];
};

const valid = (values: unknown[]) =>
  values.flatMap((value) => {
    const game = parseArchive(value);
    return game ? [game] : [];
  });

const storage = () => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** The stored copy, or null when there is none or it cannot be read. */
export function readAccountGames(
  store: Pick<Storage, 'getItem'> | null = storage(),
): AccountGames | null {
  try {
    const value = JSON.parse(
      store?.getItem(ACCOUNT_GAMES) ?? 'null',
    ) as Partial<AccountGames> | null;
    if (
      !value ||
      typeof value.owner !== 'string' ||
      !Number.isSafeInteger(value.cursor) ||
      !Number.isSafeInteger(value.read) ||
      !Array.isArray(value.games)
    )
      return null;
    return {
      owner: value.owner,
      cursor: value.cursor!,
      read: value.read!,
      games: newestGames(valid(value.games)),
    };
  } catch {
    return null;
  }
}

function writeAccountGames(copy: AccountGames) {
  try {
    storage()?.setItem(ACCOUNT_GAMES, JSON.stringify(copy));
  } catch {}
}

/** Signing out or deleting the account leaves no copy of its games behind. */
export function forgetAccountGames() {
  try {
    storage()?.removeItem(ACCOUNT_GAMES);
  } catch {}
}

/** The copy after a look at the account: `pages` are the whole list, or (with `copy`) the
 * games received since `copy.cursor`. A page from another account starts the copy afresh. */
export function nextAccountGames(
  copy: AccountGames | null,
  pages: AccountGamesPage[],
  now: number,
): AccountGames {
  const owner = pages[0]?.owner ?? copy?.owner ?? '';
  const kept = copy?.owner === owner ? copy : null;
  const cursors = pages.flatMap((page) =>
    page.cursor === null ? [] : [page.cursor],
  );
  return {
    owner,
    cursor: Math.max(kept?.cursor ?? 0, ...cursors),
    read: kept ? kept.read : now,
    games: newestGames([
      ...pages.flatMap((page) => valid(page.games)),
      ...(kept?.games ?? []),
    ]),
  };
}

/** Every game the account keeps, newest first; the server holds 200 at most. */
async function wholeList(): Promise<AccountGamesPage[]> {
  const pages: AccountGamesPage[] = [];
  let count = 0;
  let before: string | null = null;
  do {
    const page = await fetchAccountGames({ before: before ?? undefined });
    pages.push(page);
    count += page.games.length;
    before = page.games.length ? page.next : null;
  } while (before && count < ARCHIVE_LIMIT);
  return pages;
}

/** Signed in, 最近对局 shows this browser's games with the account's. Local games the
 * account lacks, or has with an earlier ending, go up in the background, one at a time; any
 * that fail go next visit. */
export async function syncAccountArchive(
  local: ArchivedGame[],
  now = Date.now(),
): Promise<ArchivedGame[]> {
  const copy = readAccountGames();
  let next: AccountGames;
  if (copy && now - copy.read < ACCOUNT_REFRESH_MS) {
    const page = await fetchAccountGames({ since: copy.cursor });
    next =
      page.owner === copy.owner
        ? nextAccountGames(copy, [page], now)
        : nextAccountGames(null, await wholeList(), now);
  } else next = nextAccountGames(null, await wholeList(), now);
  writeAccountGames(next);
  const { games, upload } = syncArchives(local, next.games);
  void (async () => {
    for (const game of upload) await uploadToAccount(game);
  })().catch(() => {});
  return games;
}

/** The book is read-only. A session can expire without signing out here,
 * so a signed-in flag alone cannot identify the owner of the cached list. */
export async function verifiedAccountGames(): Promise<ArchivedGame[]> {
  const copy = readAccountGames();
  if (!copy?.owner) return [];
  const page = await fetchAccountGames({ since: copy.cursor }).catch(
    () => null,
  );
  return page?.owner === copy.owner
    ? nextAccountGames(copy, [page], Date.now()).games
    : [];
}

/** Sends a finished game to the account, unless the copy here shows the account has it, ended
 * this way or later. */
export async function uploadToAccount(game: ArchivedGame): Promise<void> {
  const copy = readAccountGames();
  const kept = copy?.games.find((entry) => entry.id === game.id);
  if (kept && !endedAgain(game, kept)) return;
  await uploadGame(game);
  // Read again: the lobby may have rewritten the copy while this was on its way.
  const latest = readAccountGames();
  if (latest && latest.owner === copy?.owner)
    writeAccountGames({
      ...latest,
      games: newestGames([game, ...latest.games]),
    });
}

/** Signing out: the games here that the account lacks go up first, since 最近对局 then
 * leaves this browser. A game the account turns down (it reads it as broken) is passed over;
 * no answer at all throws, so signing out waits for a line. */
export async function settleArchive(): Promise<void> {
  for (const game of (await gameArchive().list()).reverse())
    try {
      await uploadToAccount(game);
    } catch (error) {
      if (!(error instanceof ApiError && [400, 413].includes(error.status)))
        throw error;
    }
}

/** A game from 最近对局: this browser's copy, otherwise the account's, also when the list
 * shows a later ending from there. */
export async function findArchivedGame(id: string): Promise<ArchivedGame> {
  let own: ArchivedGame | null = null;
  let failure: unknown;
  try {
    own = await getArchivedGame(id);
  } catch (error) {
    failure = error;
  }
  const kept = readAccountGames()?.games.find((game) => game.id === id);
  const behind = own && kept && endedAgain(kept, own) && !endedAgain(own, kept);
  if (own && !behind) return own;
  // Ask with the current session even if an earlier account cached this id.
  const game = parseArchive(await fetchAccountGame(id).catch(() => null));
  if (game?.id === id) return game;
  if (own) return own;
  throw failure;
}
