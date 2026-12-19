import { messagesLoaded, type Locale } from './i18n';

/** Each dictionary but Chinese is its own file, fetched the first time its language is
 * chosen. The pages' heads start that fetch before anything else when the saved or browser
 * language needs it (`localePreload` in vite.config.ts); the service worker keeps every one
 * of them, so switching works offline. */
const LOADERS: Record<Exclude<Locale, 'zh'>, () => Promise<unknown>> = {
  en: () => import('./locales/en'),
  vi: () => import('./locales/vi'),
};

const loading = new Map<Locale, Promise<void>>();
/** Resolves once `t` speaks `locale`. A failed download (offline before the worker saved the
 * file) rejects, and the next call tries again. */
export function loadMessages(locale: Locale): Promise<void> {
  if (locale === 'zh' || messagesLoaded(locale)) return Promise.resolve();
  let pending = loading.get(locale);
  if (!pending) {
    pending = LOADERS[locale]().then(
      () => {
        loading.delete(locale);
      },
      (error: unknown) => {
        loading.delete(locale);
        throw error;
      },
    );
    loading.set(locale, pending);
  }
  return pending;
}
