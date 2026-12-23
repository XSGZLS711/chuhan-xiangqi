// Build time only (vite.config.ts): the lobby's page in each language, made from the built
// index.html. All of them run the same program; each says in its head, to search engines and
// link previews, what it is in its own language.
import { LOCALES, homePath, localeMeta, t, type Locale } from '../lib/i18n';
import '../lib/locales/en';
import '../lib/locales/vi';

const SITE = 'https://chuhanxiangqi.com';
const OG_LOCALE: Record<Locale, string> = {
  zh: 'zh_CN',
  en: 'en_US',
  vi: 'vi_VN',
};

const text = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** Replaces the one place `pattern` finds, and stops the build when index.html has changed
 * so that there is none, or more. */
function swap(html: string, pattern: RegExp, value: string) {
  const found = html.match(new RegExp(pattern, 'g'))?.length ?? 0;
  if (found !== 1)
    throw new Error(`index.html has ${found} matches for ${pattern}`);
  return html.replace(pattern, () => value);
}
const meta = (html: string, name: string, value: string) =>
  swap(
    html,
    new RegExp(`<meta\\s+(name|property)="${name}"\\s+content="[^"]*"\\s*/>`),
    `<meta ${name.startsWith('og:') ? 'property' : 'name'}="${name}" content="${text(value)}" />`,
  );

/** `/vi/index.html` and so on, from the built index.html. */
export function localePage(html: string, locale: Locale) {
  const title = t(locale, 'meta.home.title');
  const description = t(locale, 'meta.home.description');
  const url = SITE + homePath(locale);
  let page = swap(
    html,
    /<html lang="[^"]*">/,
    `<html lang="${localeMeta(locale).htmlLang}">`,
  );
  page = swap(page, /<title>[^<]*<\/title>/, `<title>${text(title)}</title>`);
  for (const name of ['description', 'og:description', 'twitter:description'])
    page = meta(page, name, description);
  for (const name of ['og:title', 'twitter:title'])
    page = meta(page, name, title);
  page = swap(
    page,
    /<meta property="og:locale" content="[^"]*" \/>\s*(<meta property="og:locale:alternate" content="[^"]*" \/>\s*)+/,
    [
      `<meta property="og:locale" content="${OG_LOCALE[locale]}" />`,
      ...LOCALES.filter((other) => other !== locale).map(
        (other) =>
          `<meta property="og:locale:alternate" content="${OG_LOCALE[other]}" />`,
      ),
      // `/` has neither (see index.html); invitations never use this address.
      `<link rel="canonical" href="${url}" />`,
      `<meta property="og:url" content="${url}" />`,
      '',
    ].join('\n    '),
  );
  return swap(
    page,
    /"description": "[^"]*"/,
    `"description": ${JSON.stringify(description).replace(/</g, '\\u003c')}`,
  );
}
