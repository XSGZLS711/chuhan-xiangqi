import type { ArchivedGame } from './archive';
import type { ErrorCode } from './errors';
import { t, type Params } from './i18n';

/** A failed API call: the server's Chinese text, and its error code when it sent one. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly params?: Params,
  ) {
    super(message);
  }
}
/** The `{ error, code }` an API answers with, as an `ApiError`. */
export function apiError(
  body: { error?: unknown; code?: unknown } | null | undefined,
  status: number,
  fallback: ErrorCode,
): ApiError {
  const said = typeof body?.error === 'string' && body.error;
  return new ApiError(
    said || t('zh', `err.${fallback}`),
    status,
    typeof body?.code === 'string' ? body.code : said ? undefined : fallback,
  );
}

/** All game requests stay on this origin; the player is identified by an HttpOnly cookie. */
export function gameFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  if (!path.startsWith('/api/game')) throw new Error('无效棋室请求');
  return fetch(path, { ...init, credentials: 'same-origin' });
}

/** Always at `/`, which opens in the friend's own language. */
export function invitationUrl(origin: string, roomId: string): string {
  const url = new URL('/', origin);
  url.searchParams.set('room', roomId);
  return url.href;
}

export type Account = { name: string; email: string };
/** `google` is false until sign-in is configured on the server. */
export type AccountStatus = { google: boolean; user: Account | null };
export async function fetchAccount(): Promise<AccountStatus> {
  const response = await fetch('/api/me', { credentials: 'same-origin' });
  if (!response.ok) throw new Error('账号状态读取失败');
  return response.json();
}
export async function signOutAccount(): Promise<void> {
  const response = await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'same-origin',
  });
  if (!response.ok) throw new Error('退出登录失败');
}
export async function deleteAccount(): Promise<void> {
  const response = await fetch('/api/me', {
    method: 'DELETE',
    credentials: 'same-origin',
  });
  if (!response.ok) throw new Error('删除账号失败');
}
/** Sign-in leaves for Google and comes back to `back`, a path on this site. */
export const signInPath = (back: string) =>
  '/api/auth/google?return=' + encodeURIComponent(back);

/** A signed-in player's finished games, kept on the account. Entries are unchecked
 * JSON until `parseArchive` reads them. `cursor` is when the account received the newest of
 * them (null for none), and `owner` names the account without giving its id. */
export type AccountGamesPage = {
  games: unknown[];
  next: string | null;
  cursor: number | null;
  owner: string;
};
/** A page of the list, newest first; or, with `since`, the games received since a cursor. */
export async function fetchAccountGames(
  page: { before?: string; since?: number } = {},
): Promise<AccountGamesPage> {
  const query =
    page.since !== undefined
      ? '?since=' + page.since
      : page.before
        ? '?before=' + encodeURIComponent(page.before)
        : '';
  const response = await fetch('/api/games' + query, {
    credentials: 'same-origin',
  });
  if (!response.ok) throw new Error('账号对局读取失败');
  return response.json();
}
export async function fetchAccountGame(id: string): Promise<unknown> {
  const response = await fetch('/api/games?id=' + encodeURIComponent(id), {
    credentials: 'same-origin',
  });
  if (!response.ok) throw new Error('账号对局读取失败');
  return ((await response.json()) as { game: unknown }).game;
}
/** Sending the same game twice is harmless; the server keeps the ending that came last. */
export async function uploadGame(game: ArchivedGame): Promise<void> {
  const response = await fetch('/api/games', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(game),
  });
  if (!response.ok) throw apiError(null, response.status, 'action-failed');
}
