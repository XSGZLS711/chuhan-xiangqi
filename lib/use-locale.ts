import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  LOCALE_STORAGE_KEY,
  homePath,
  localeMeta,
  localeOfPath,
  messagesLoaded,
  notationFor,
  t as translate,
  tn as translatePlural,
  type Locale,
  type MessageKey,
  type Params,
  type PluralKey,
} from './i18n';
import { forgetCanonical } from './canonical';
import { loadMessages } from './locale-loader';
import { chooseLocale, chosenLocale, visitLocale } from './visit-locale';
import type { NotationStyle } from './notation';

export type Translate = (key: MessageKey, params?: Params) => string;
export type TranslatePlural = (
  key: PluralKey,
  count: number,
  params?: Params,
) => string;
export type LocaleState = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: Translate;
  tn: TranslatePlural;
  /** How moves are written in this locale. */
  notation: NotationStyle;
};
const bind = (
  locale: Locale,
  setLocale: (locale: Locale) => void,
): LocaleState => ({
  locale,
  setLocale,
  t: (key, params) => translate(locale, key, params),
  tn: (key, count, params) => translatePlural(locale, key, count, params),
  notation: notationFor(locale),
});
// Without a provider (tests, server rendering) the interface is Chinese, as it always was.
const Context = createContext<LocaleState>(bind('zh', () => {}));

/** The current locale and `t` bound to it. Switching re-renders in place: nothing reloads. */
export const useLocale = () => useContext(Context);

/** Keeps an address that names a language naming the one shown: switching at /vi/, or going
 * back to it after switching elsewhere. `/` and the other pages name none and stay. */
function nameLocale(locale: Locale) {
  const named = localeOfPath(location.pathname);
  if (!named || named === locale) return;
  forgetCanonical();
  history.replaceState(
    history.state,
    '',
    homePath(locale) + location.search + location.hash,
  );
}

/** Both entry points share one saved choice. `page` picks the title and description. */
export function LocaleProvider({
  page,
  initialLocale,
  children,
}: {
  page: 'home' | 'ai';
  /** Skips the saved choice and the browser's language, for tests. */
  initialLocale?: Locale;
  children?: ReactNode;
}) {
  // The pages wait for the saved language's dictionary before their first render
  // (web/ready.ts). Should that download have failed, they open in Chinese, the one always
  // here, and switch once it arrives.
  const [wanted, setWanted] = useState(() => ({
    locale: initialLocale ?? visitLocale(),
    chosen: false,
  }));
  const [locale, setLocaleState] = useState<Locale>(() =>
    messagesLoaded(wanted.locale) ? wanted.locale : 'zh',
  );
  // A new object each time, so that asking again after a failed download tries again.
  const show = useCallback((next: Locale, chosen = false) => {
    setWanted({ locale: next, chosen });
    if (messagesLoaded(next)) setLocaleState(next);
  }, []);
  useEffect(() => {
    if (messagesLoaded(wanted.locale)) return;
    let current = true;
    loadMessages(wanted.locale).then(
      () => {
        // A later choice wins over a slow download.
        if (current) setLocaleState(wanted.locale);
      },
      () => {
        // A tab opened before a deploy asks for a file the new build has replaced. The
        // choice is saved, so the page loaded again opens in it. Offline before the service
        // worker kept that dictionary, or for another tab's choice, the page stays in the
        // language it shows until the next choice or page load.
        if (current && wanted.chosen && navigator.onLine) location.reload();
      },
    );
    return () => {
      current = false;
    };
  }, [wanted]);
  const setLocale = useCallback(
    (next: Locale) => {
      chooseLocale(next);
      show(next, true);
    },
    [show],
  );
  // Another tab, or the other entry point, changed the language.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === LOCALE_STORAGE_KEY)
        show(visitLocale());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [show]);
  useEffect(() => {
    // Whoever came by a language's address with no choice of their own keeps that language
    // on the pages whose address names none.
    const named = localeOfPath(location.pathname);
    if (named && !chosenLocale()) chooseLocale(named);
  }, []);
  useEffect(() => {
    const follow = () => nameLocale(wanted.locale);
    follow();
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, [wanted]);
  // The static pages are Chinese; the rest follows the choice at run time.
  useEffect(() => {
    document.documentElement.lang = localeMeta(locale).htmlLang;
    const kind = page === 'ai' ? 'ai' : 'home';
    document.title = translate(locale, `meta.${kind}.title`);
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute('content', translate(locale, `meta.${kind}.description`));
  }, [locale, page]);
  const value = useMemo(() => bind(locale, setLocale), [locale, setLocale]);
  return createElement(Context.Provider, { value }, children);
}
