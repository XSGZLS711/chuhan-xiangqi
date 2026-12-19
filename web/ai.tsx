// The entry of /ai/ (ai/index.html): web/start.tsx with the game ready to draw.
// The shared styles (in start.tsx) come before the game's own.
import './polyfills';
import { start } from './start';
import * as game from '../app/daily-ui';

start({ game });
