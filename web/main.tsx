import './polyfills';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { puzzleTransitions } from './puzzle-transition';
import { installInkTouch } from '../lib/ink-touch';
import Home from '../app/page';
import { applyBoardTheme } from '../lib/board-theme';
import { holdPortrait } from '../lib/orientation';
import { startServiceWorker } from '../lib/service-worker';
import { startTelemetry } from '../lib/telemetry';
import { LocaleProvider } from '../lib/use-locale';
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
applyBoardTheme();

installInkTouch();
const root = createRoot(document.getElementById('root')!);
const render = () =>
  root.render(
    <LocaleProvider page="home">
      <Home returning={returning} />
    </LocaleProvider>,
  );
// The card must already be laid out when the browser captures its destination.
if (returning) flushSync(render);
else render();
