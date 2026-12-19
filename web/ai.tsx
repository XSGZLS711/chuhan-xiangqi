import './polyfills';
import {
  puzzleTransitions,
  returnByLinks,
  takeEndgames,
} from './puzzle-transition';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { installInkTouch } from '../lib/ink-touch';
import AiGame from '../components/ai-game';
import { applyBoardTheme } from '../lib/board-theme';
import { holdPortrait } from '../lib/orientation';
import { watchPageHeight } from './viewport';
import { startServiceWorker } from '../lib/service-worker';
import { startTelemetry } from '../lib/telemetry';
import { LocaleProvider } from '../lib/use-locale';
import '../app/globals.css';
import '../app/patterns.css';
import '../app/polish.css';
import '../app/room.css';
import '../app/result-screen.css';
import '../app/ai.css';
import '../app/review.css';
import '../app/editor.css';

const arriving = puzzleTransitions('ai');
takeEndgames();
returnByLinks();
startTelemetry('ai');
startServiceWorker();
holdPortrait();
watchPageHeight();
applyBoardTheme();

installInkTouch();
const root = createRoot(document.getElementById('root')!);
const render = () =>
  root.render(
    <LocaleProvider page="ai">
      <AiGame />
    </LocaleProvider>,
  );
// The page must already be drawn when the browser captures it.
if (arriving) flushSync(render);
else render();
