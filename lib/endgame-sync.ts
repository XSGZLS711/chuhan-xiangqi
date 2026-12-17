import { useEffect } from 'react';
import { mergeProgress, parseProgress, progressKey } from './endgame-progress';
import { apiError } from './client-api';
import { applyProgress, localProgress, syncDevice } from './endgames';
import { trainingSession } from './training';

// Signed in, 残局闯关's progress goes to the account and comes back merged with what the
// account's other devices sent. This device's keys stay the copy every screen reads, so play
// never waits on the network: a sync that fails (offline, Cloudflare out of reach) changes
// nothing here and the next one sends it all again.
export const ENDGAMES_SYNCED = 'chuhan-endgames-synced';

let signedIn = false;
let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

const storage = () => {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
};

/** One exchange with the account; false when it did not go through. An answer turning it down
 * throws, with its status. */
async function syncOnce(): Promise<boolean> {
  const store = storage();
  if (!store) return true;
  const session = trainingSession(store);
  const body = JSON.stringify(localProgress(store));
  const device = syncDevice(store);
  const response = await fetch('/api/endgames', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  if (!response.ok) throw apiError(null, response.status, 'action-failed');
  const account = parseProgress(await response.json());
  if (!account) return false;
  // Another tab may have signed out while the reply was in flight.
  if (session !== trainingSession(store) || device !== syncDevice(store))
    return false;
  // What changed here while the request was out is merged in again, and sent next time.
  const merged = mergeProgress(account, localProgress(store));
  applyProgress(store, merged, account);
  if (progressKey(merged) !== progressKey(account)) again = true;
  window.dispatchEvent(new Event(ENDGAMES_SYNCED));
  return true;
}

/** Sends this device's progress and takes the account's; one request at a time. */
export function syncEndgames(): Promise<void> {
  if (!signedIn) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    // A few rounds at most, should something here never settle with the account's copy.
    for (let round = 0; round < 3 && (round === 0 || again); round++) {
      again = false;
      await syncOnce();
    }
  })()
    .catch(() => {})
    .finally(() => (running = null));
  return running;
}

/** Signing out: what this device has reaches the account before the progress leaves this
 * browser (`forgetEndgameProgress`). Throws when it cannot, so signing out waits for a line. */
export async function settleEndgames(): Promise<void> {
  clearTimeout(timer);
  await running;
  if (!(await syncOnce())) throw new Error('endgame sync failed');
}

/** A level passed, a heart, help seen: sent a moment later, several changes in one request. */
export function endgamesChanged() {
  if (!signedIn) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncEndgames(), 1500);
}

/** Keeps the progress synced while signed in: on opening, when the network comes back and when
 * the page is shown again. */
export function useEndgameSync(isSignedIn: boolean) {
  useEffect(() => {
    signedIn = isSignedIn;
    if (!isSignedIn) return;
    void syncEndgames();
    const visible = () => {
      if (document.visibilityState === 'visible') void syncEndgames();
    };
    const online = () => void syncEndgames();
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', online);
    return () => {
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', online);
    };
  }, [isSignedIn]);
}

/** Calls `read` each time the account's progress has been written here, for a screen to read
 * the keys again; returns the unsubscribe, for an effect. */
export function onEndgamesSynced(read: () => void) {
  window.addEventListener(ENDGAMES_SYNCED, read);
  return () => window.removeEventListener(ENDGAMES_SYNCED, read);
}
