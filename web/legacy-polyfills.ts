// What core-js puts back for browsers older than ES2022 (web/polyfills.ts decides who
// downloads this). Each module installs itself only where the browser lacks it.
import 'core-js/actual/array/at';
import 'core-js/actual/array/find-last';
import 'core-js/actual/array/find-last-index';
import 'core-js/actual/object/has-own';
import 'core-js/actual/string/at';
import 'core-js/actual/string/replace-all';
