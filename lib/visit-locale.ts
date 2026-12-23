import { loadLocale, saveLocale, savedLocale, type Locale } from './i18n';

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The language this page speaks: the one its address names, else the saved choice, else the
 * browser's. The head's script (web/head.ts), the first render and the reports all ask here. */
export const visitLocale = (): Locale =>
  loadLocale(
    storage(),
    typeof navigator === 'undefined' ? undefined : navigator.languages,
    typeof location === 'undefined' ? undefined : location.pathname,
  );
export const chosenLocale = () => savedLocale(storage());
export const chooseLocale = (locale: Locale) => saveLocale(storage(), locale);
