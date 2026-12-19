// The lobby's entry (index.html): web/start.tsx with the lobby ready to draw.
// The shared styles (in start.tsx) come before the lobby's own.
import './polyfills';
import { start } from './start';
import * as home from '../app/home-ui';

start({ home });
