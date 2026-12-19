import { needsLegacyPolyfills } from './polyfills';
import { loadLocale, messagesLoaded } from '../lib/i18n';
import { loadMessages } from '../lib/locale-loader';

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const RETRIED = 'chuhan-polyfills-retried';
/** Without its polyfills an old browser blanks at the first missing function, so a failed
 * download reloads the page once before it gives up and draws anyway. */
function polyfills(): Promise<unknown> {
  const session = (() => {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  })();
  return import('./legacy-polyfills').then(
    () => session?.removeItem(RETRIED),
    () => {
      try {
        if (session && !session.getItem(RETRIED)) {
          session.setItem(RETRIED, '1');
          location.reload();
          return new Promise(() => {});
        }
      } catch {}
    },
  );
}

/** Runs `start` (the first render) once it can draw: the saved language's dictionary is in,
 * and an old browser has its polyfills. With nothing to wait for (a Chinese page in a current
 * browser, or files already loaded) it runs at once, so the first render stays where
 * cross-document transitions expect it. A dictionary that fails to download does not hold the
 * page: it opens in Chinese and switches once the file arrives (lib/use-locale.ts). */
export function whenReady(start: () => void): void {
  const waits: Promise<unknown>[] = [];
  if (needsLegacyPolyfills()) waits.push(polyfills());
  const locale = loadLocale(storage(), navigator.languages);
  // The head usually has it evaluated by now (`localePreload` in vite.config.ts).
  if (!messagesLoaded(locale)) waits.push(loadMessages(locale));
  if (!waits.length) return start();
  void Promise.all(waits.map((wait) => wait.catch(() => {}))).then(start);
}
