// The first script of both pages, inlined into their heads (`headScript` in vite.config.ts).
// It starts what the first render waits for (web/ready.ts) before the page's own scripts:
// the dictionary of the language this visit speaks, and an old browser's polyfills.
import { isHomePath, localeMeta } from '../lib/i18n';
import { visitLocale } from '../lib/visit-locale';
import { needsLegacyPolyfills } from './needs-polyfills';

/** The hashed files, filled in by the build. Chinese is in the main bundle. */
declare const DICTIONARIES: Record<string, string>;
declare const LEGACY_POLYFILLS: string;

const locale = visitLocale();
const page = document.documentElement;
page.lang = localeMeta(locale).htmlLang;
// A plain visit to the lobby in a current browser sees the one in the page at once
// (web/shell.ts). Links from elsewhere may carry the sender's marks; any other query, or a
// history entry with something to restore, opens another screen.
if (
  isHomePath(location.pathname) &&
  [...new URLSearchParams(location.search).keys()].every((name) =>
    /^(utm_\w+|fbclid|gclid|zarsrc)$/.test(name),
  ) &&
  !history.state &&
  !needsLegacyPolyfills() &&
  CSS.supports('height', '100dvh')
)
  page.dataset.shell = locale;
if (locale in DICTIONARIES) {
  const script = document.createElement('script');
  script.type = 'module';
  script.crossOrigin = '';
  // With nothing else to show, it has to be in before the first frame.
  if (!page.dataset.shell) script.setAttribute('blocking', 'render');
  script.src = DICTIONARIES[locale];
  document.head.appendChild(script);
}
if (needsLegacyPolyfills()) {
  const link = document.createElement('link');
  link.rel = 'modulepreload';
  link.crossOrigin = '';
  link.href = LEGACY_POLYFILLS;
  document.head.appendChild(link);
}
