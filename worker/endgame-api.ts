import {
  emptyProgress,
  mergeProgress,
  parseProgress,
  progressKey,
  PROGRESS_MAX_LENGTH,
} from '../lib/endgame-progress';
import { errorBody, type ErrorCode } from '../lib/errors';
import { player } from './accounts';
import { sameOrigin } from './identity';

// 残局闯关's progress kept on the account. The page sends what it has; the account keeps both
// merged and answers with the result, which the page then writes back. Sending the same thing
// twice changes nothing, so a page cut off mid-request simply sends again later.
const noStore = { 'Cache-Control': 'no-store, private' };
const fail = (code: ErrorCode, status: number) =>
  Response.json(errorBody(code), { status, headers: noStore });
// Two devices writing at once: the later one reads again and merges once more.
const ATTEMPTS = 4;

export async function syncEndgames(
  req: Request,
  db: D1Database,
  now = Date.now(),
) {
  const refused = sameOrigin(req);
  if (refused) return refused;
  const me = await player(req, db);
  if (!me.signedIn) return fail('sign-in-required', 401);
  const raw = await req.text();
  if (raw.length > PROGRESS_MAX_LENGTH) return fail('request-too-large', 413);
  let sent = null;
  try {
    sent = parseProgress(JSON.parse(raw));
  } catch {}
  // Never shown: the page syncs quietly and keeps its own copy whatever the answer.
  if (!sent) return fail('action-failed', 400);
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const row = await db
      .prepare('SELECT data, version FROM endgame_progress WHERE user_id = ?')
      .bind(me.id)
      .first<{ data: string; version: number }>();
    const stored = row
      ? (parseProgress(JSON.parse(row.data)) ?? emptyProgress())
      : emptyProgress();
    const merged = mergeProgress(stored, sent);
    const data = progressKey(merged);
    if (row && data === progressKey(stored))
      return Response.json(merged, { headers: noStore });
    const { meta } = await (
      row
        ? db
            .prepare(
              'UPDATE endgame_progress SET data = ?, version = version + 1, updated_at = ? WHERE user_id = ? AND version = ?',
            )
            .bind(data, now, me.id, row.version)
        : db
            .prepare(
              'INSERT INTO endgame_progress (user_id, data, version, updated_at) VALUES (?, ?, 0, ?) ON CONFLICT DO NOTHING',
            )
            .bind(me.id, data, now)
    ).run();
    if (meta.changes) return Response.json(merged, { headers: noStore });
  }
  return fail('unavailable', 503);
}
