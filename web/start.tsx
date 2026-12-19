import React from 'react';
import { createRoot } from 'react-dom/client';
import { whenReady } from './ready';
import { installInkTouch } from '../lib/ink-touch';
import Club, { type Screens } from './club';
import { applyBoardTheme } from '../lib/board-theme';
import { holdPortrait } from '../lib/orientation';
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
  startTelemetry(first.game ? 'ai' : 'home');
  startServiceWorker();
  holdPortrait();
  watchPageHeight();
  applyBoardTheme();

  installInkTouch();
  const root = createRoot(document.getElementById('root')!);
  // The first render waits for the saved language's dictionary and an old
  // browser's polyfills (web/ready.ts).
  whenReady(() => root.render(<Club first={first} />));
}
