// Inlined into the lobby's pages right after #root (`lobbyPages` in vite.config.ts). They come
// with the lobby already drawn, and with the styles it needs, so that it shows while the
// program is still on its way; React then takes that same lobby over (web/start.tsx). What
// depends on the visitor is written in here, before the first frame, the way the lobby's
// first render does it: React keeps what it finds and does not correct it. Where web/head.ts
// found another screen to open, or an old browser, #root is emptied instead.
import { applyBoardTheme } from '../lib/board-theme';
import { fillIn, type Locale } from '../lib/i18n';
import { lobbyHour } from '../lib/lobby-life';
import {
  dailyCard,
  dayNumber,
  trainingDays,
  trainingStorage,
  type DAILY_CARD_KEYS,
} from '../lib/training';
import { LIVE } from './shell-live';
import { watchPageHeight } from './viewport';

/** Filled in by the build. */
declare const TEXTS: Record<
  Locale,
  Record<(typeof DAILY_CARD_KEYS)[number], string>
>;
/** The address of the page's own script. */
declare const PROGRAM: string;

const root = document.getElementById('root')!;
const locale = document.documentElement.dataset.shell as Locale | undefined;

function fill(locale: Locale) {
  // `/` carries every language, a language's own address only its own.
  const drawn = document.querySelector<HTMLTemplateElement>(
    `template[data-lobby="${locale}"]`,
  );
  if (drawn) root.replaceChildren(drawn.content);
  const now = new Date();
  root.querySelector<HTMLElement>('.lobby-welcome')!.dataset.hour =
    lobbyHour(now);
  const card = dailyCard(
    trainingDays(trainingStorage()),
    dayNumber(now),
    (key, params) => fillIn(TEXTS[locale][key], params),
  );
  const daily = root.querySelector<HTMLElement>('.lobby-daily')!;
  daily.setAttribute('aria-label', card.label);
  if (card.complete) daily.dataset.complete = '';
  daily.querySelector('.club-calendar b')!.textContent = String(card.date);
  daily.querySelector('.club-fire')!.lastChild!.textContent = card.streak;
  applyBoardTheme();
  watchPageHeight();
}

/** A tap before the program can answer it waits, and the last one is made again then. Should
 * the program not download, links work as plain links and a button loads the page again. */
function holdTaps() {
  let tapped: HTMLElement | null = null;
  const hold = (event: MouseEvent) => {
    if (
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const target =
      event.target instanceof Element &&
      event.target.closest<HTMLElement>('a[href], button');
    if (!target) return;
    event.preventDefault();
    event.stopPropagation();
    tapped = target;
  };
  const release = () => {
    document.removeEventListener('click', hold, true);
    window.removeEventListener('error', failed, true);
    if (tapped?.isConnected) tapped.click();
  };
  const failed = (event: Event) => {
    if (
      !(event.target instanceof HTMLScriptElement) ||
      event.target.getAttribute('src') !== PROGRAM
    )
      return;
    document.addEventListener('click', ({ target }) => {
      if (target instanceof Element && target.closest('button'))
        location.reload();
    });
    release();
  };
  document.addEventListener('click', hold, true);
  // A file that fails to load tells its own element only, so listen on the way down.
  window.addEventListener('error', failed, true);
  root.addEventListener(LIVE, release, { once: true });
}

if (locale) {
  fill(locale);
  holdTaps();
} else root.textContent = '';
delete root.dataset.drawn;
document
  .querySelectorAll('template[data-lobby]')
  .forEach((template) => template.remove());
