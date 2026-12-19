// The lobby's entry (index.html): web/start.tsx with the lobby ready to draw.
import './polyfills';
import * as home from '../app/home-ui';
import { start } from './start';

start({ home });
