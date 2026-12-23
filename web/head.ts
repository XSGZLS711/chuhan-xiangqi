// The first script of both pages, inlined into their heads (`headScript` in vite.config.ts).
// It starts what the first render waits for (web/ready.ts) before the page's own scripts:
// the dictionary of the language this visit speaks, and an old browser's polyfills.
import { localeMeta } from '../lib/i18n';
import { visitLocale } from '../lib/visit-locale';
import { needsLegacyPolyfills } from './needs-polyfills';

/** The hashed files, filled in by the build. Chinese is in the main bundle. */
declare const DICTIONARIES: Record<string, string>;
declare const LEGACY_POLYFILLS: string;

const locale = visitLocale();
document.documentElement.lang = localeMeta(locale).htmlLang;
if (locale in DICTIONARIES) {
  // Render-blocking, so that it is in before the first frame.
  const script = document.createElement('script');
  script.type = 'module';
  script.crossOrigin = '';
  script.setAttribute('blocking', 'render');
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
