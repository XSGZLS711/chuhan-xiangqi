import './polyfills';
import React from 'react';
import { createRoot } from 'react-dom/client';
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

startTelemetry('home');
startServiceWorker();
holdPortrait();
applyBoardTheme();

installInkTouch();
createRoot(document.getElementById('root')!).render(
  <LocaleProvider page="home">
    <Home />
  </LocaleProvider>,
);
