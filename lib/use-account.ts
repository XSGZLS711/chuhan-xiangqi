import { useEffect, useState } from 'react';
import type { MessageKey } from './i18n';
import { useLocale } from './use-locale';
import { forgetAccountGames, settleArchive } from './archive-sync';
import { gameArchive } from './archive-storage';
import { settleEndgames } from './endgame-sync';
import { clearTraining } from './training';
import { forgetEndgameProgress } from './endgames';
import {
  ApiError,
  deleteAccount,
  fetchAccount,
  signInPath,
  signOutAccount,
  type AccountStatus,
} from './client-api';

// The server sends people back with ?login=failed when Google sign-in did not finish.
const failedSignIn = () =>
  typeof location !== 'undefined' &&
  new URLSearchParams(location.search).get('login') === 'failed';

const storage = () => {
  try {
    return localStorage;
  } catch {
    return null;
  }
};

/** Signing out, before the reload: what the account keeps (最近对局, 残局 progress) is sent up
 * and then leaves this browser, so the next person to sign in here neither sees it nor gets it
 * in their own account. */
export async function signOutHere(): Promise<void> {
  try {
    await settleEndgames();
    await settleArchive();
  } catch (error) {
    // The session ended while the page was open (it ran out, or another tab signed out):
    // nothing can reach the account any more, so this browser is cleared all the same.
    if (!(error instanceof ApiError && error.status === 401)) throw error;
  }
  await signOutAccount();
  await gameArchive().clear();
  forgetEndgameProgress(storage());
  clearTraining(storage());
}

/** Deleting the account ends the session too. Keep local games as promised in
 * the confirmation, but do not pass daily results or drill marks to the next player. */
export async function deleteAccountHere() {
  await deleteAccount();
  clearTraining(storage());
}

export function useAccount() {
  const { t } = useLocale();
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [busy, setBusy] = useState(false);
  // A dictionary key, not a sentence, so a language switch rewrites it in place.
  const [notice, setNotice] = useState<MessageKey | null>(() =>
    failedSignIn() ? 'account.notice.signin' : null,
  );
  useEffect(() => {
    if (failedSignIn()) {
      const url = new URL(location.href);
      url.searchParams.delete('login');
      history.replaceState(
        history.state,
        '',
        url.pathname + url.search + url.hash,
      );
    }
    let live = true;
    fetchAccount()
      .then((value) => live && setStatus(value))
      // Without the account service the page still plays, just without sign-in.
      .catch(() => live && setStatus({ google: false, user: null }));
    return () => {
      live = false;
    };
  }, []);
  async function leave(request: () => Promise<void>, failure: MessageKey) {
    setBusy(true);
    try {
      await request();
      forgetAccountGames();
      location.reload();
    } catch {
      setBusy(false);
      setNotice(failure);
    }
  }
  return {
    google: status?.google ?? false,
    user: status?.user ?? null,
    busy,
    notice: notice && t(notice),
    clearNotice: () => setNotice(null),
    signIn: () =>
      location.assign(signInPath(location.pathname + location.search)),
    /** Reloads afterwards so rooms see this browser as anonymous again (`signOutHere`). */
    signOut: () => leave(signOutHere, 'account.notice.signout'),
    deleteAccount: () => {
      if (confirm(t('account.confirmDelete')))
        void leave(deleteAccountHere, 'account.notice.delete');
    },
  };
}
