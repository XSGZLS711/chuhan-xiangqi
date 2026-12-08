// Functions newer than the oldest browsers we build for (BROWSER_TARGETS in vite.config.ts):
// the Baidu app, phone WebViews that are not updated and other in-app browsers run an older
// Chromium, where one missing function blanks the page. Each core-js module installs itself
// only where the browser lacks it. Imported first by both pages.
import 'core-js/actual/array/at';
import 'core-js/actual/array/find-last';
import 'core-js/actual/array/find-last-index';
import 'core-js/actual/object/has-own';
import 'core-js/actual/string/at';
import 'core-js/actual/string/replace-all';

// WeakRef (Chrome 84, Safari 14.1), which no polyfill can make weak: Base UI's dialogs keep
// the element that had focus in one, and a missing WeakRef blanked the page as a dialog
// opened. Holding the element strongly costs only the few its list keeps.
if (typeof WeakRef === 'undefined')
  Object.defineProperty(globalThis, 'WeakRef', {
    configurable: true,
    writable: true,
    value: class WeakRef<T extends object> {
      constructor(private target: T) {}
      deref() {
        return this.target;
      }
    },
  });

// AbortSignal.timeout (Chrome 103, Safari 16), which core-js has no module for: every
// request to the room API carries one.
if (typeof AbortSignal !== 'undefined' && !('timeout' in AbortSignal))
  Object.defineProperty(AbortSignal, 'timeout', {
    configurable: true,
    writable: true,
    value: (ms: number) => {
      const controller = new AbortController();
      setTimeout(
        () =>
          controller.abort(
            new DOMException('signal timed out', 'TimeoutError'),
          ),
        ms,
      );
      return controller.signal;
    },
  });
