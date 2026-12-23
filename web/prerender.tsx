// Build time only (`lobbyShell` in vite.config.ts): the lobby as HTML, drawn by the program
// itself, for the page to show before the program has arrived (web/shell.ts).
import { renderToString } from 'react-dom/server';
import {
  LOCALE_STORAGE_KEY,
  LOCALES,
  homePath,
  t,
  type Locale,
} from '../lib/i18n';
import { LOBBY_HOURS } from '../lib/lobby-life';
import { DAILY_CARD_KEYS } from '../lib/training';
import * as home from '../app/home-ui';
import Club from './club';

export { localePage } from './home-pages';

/** What the lobby asks of a browser while it first draws: a first visit to `/`. */
function browser(locale: Locale): Record<string, unknown> {
  return {
    window: globalThis,
    location: new URL('https://lobby.invalid/'),
    history: { state: null },
    localStorage: {
      getItem: (key: string) => (key === LOCALE_STORAGE_KEY ? locale : null),
      setItem() {},
      removeItem() {},
    },
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
  };
}

function draw(locale: Locale) {
  const given = browser(locale);
  const before = Object.keys(given).map(
    (name) =>
      [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
  );
  for (const [name, value] of Object.entries(given))
    Object.defineProperty(globalThis, name, { configurable: true, value });
  try {
    return (
      renderToString(<Club first={{ home }} />)
        // React asks for the pictures ahead of the markup; they are right there.
        .replace(/^(<link rel="preload"[^>]*>)+/, '')
    );
  } finally {
    for (const [name, own] of before)
      if (own) Object.defineProperty(globalThis, name, own);
      else delete (globalThis as Record<string, unknown>)[name];
  }
}

/** Every form web/shell.ts may give a lobby, for the styles they need. */
export const forms = (html: string) =>
  LOBBY_HOURS.map((hour) =>
    html
      .replace(/data-hour="\w+"/, `data-hour="${hour}"`)
      .replace('class="lobby-daily"', '$& data-complete=""'),
  );

/** The lobby in each language, and the sentences its daily card is made of. */
export const lobbies = () =>
  LOCALES.map((locale) => ({
    locale,
    path: homePath(locale),
    html: draw(locale),
    texts: Object.fromEntries(
      DAILY_CARD_KEYS.map((key) => [key, t(locale, key)]),
    ),
  }));
