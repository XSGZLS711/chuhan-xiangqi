import './polyfills';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { puzzleTransitions } from './puzzle-transition';
import { installInkTouch } from '../lib/ink-touch';
import Club from './club';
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
import '../app/profile.css';
import '../app/lobby.css';

const returning = puzzleTransitions('home');
startTelemetry('home');
startServiceWorker();
holdPortrait();
watchPageHeight();
applyBoardTheme();
// The board skin may have changed while the lobby waited in the cache.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) applyBoardTheme();
});

installInkTouch();
const root = createRoot(document.getElementById('root')!);
const render = () => root.render(<Club returning={returning} />);
// The card must already be laid out when the browser captures its destination.
if (returning) flushSync(render);
else render();
