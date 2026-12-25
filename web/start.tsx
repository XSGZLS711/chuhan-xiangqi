import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { whenReady } from './ready';
import { installInkTouch } from '../lib/ink-touch';
import Club, { type Screens } from './club';
import CatchBroken from '../components/broken-page';
import { applyBoardTheme } from '../lib/board-theme';
import { holdPortrait } from '../lib/orientation';
import { LIVE } from './shell-live';
import { watchPageHeight } from './viewport';
import { startServiceWorker } from '../lib/service-worker';
import { startTelemetry } from '../lib/telemetry';
import '../app/globals.css';
import '../app/patterns.css';
import '../app/polish.css';
import '../app/room.css';
import '../app/result-screen.css';

/** Both addresses run this one program. Each page's entry (web/main.tsx for /,
 * web/ai.tsx for /ai/) only brings the screen it opens on, so its first render
 * needs no further download; the other screen loads when it is first shown. */
export function start(first: Screens) {
  // The document the visit loaded, even at /ai or /ai/index.html.
  const entry = first.game ? 'ai' : 'home';
  startTelemetry(entry);
  startServiceWorker();
  holdPortrait();
  // The lobby the page came with, already on screen (web/shell.ts), or an empty root.
  const { shell } = document.documentElement.dataset;
  if (!shell) watchPageHeight();
  applyBoardTheme();

  installInkTouch();
  const root = document.getElementById('root')!;
  const live = () => root.dispatchEvent(new Event(LIVE));
  // The first render waits for the saved language's dictionary and an old
  // browser's polyfills (web/ready.ts).
  whenReady(() => {
    if (!shell)
      return createRoot(root).render(
        <CatchBroken entry={entry} onLive={live}>
          <Club first={first} />
        </CatchBroken>,
      );
    hydrateRoot(
      root,
      <CatchBroken entry={entry} onLive={live}>
        <Club first={first} onLive={live} />
      </CatchBroken>,
      // Should the two not match (its dictionary did not come, midnight passed), React
      // draws the lobby afresh. The dialogs, not in the page, are always drawn afresh.
      { onRecoverableError() {} },
    );
  });
}
