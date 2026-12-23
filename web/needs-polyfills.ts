/** Whether this browser lacks a function web/legacy-polyfills.ts adds. In a file of its own
 * for the page's head (web/head.ts), which asks before anything else has loaded. */
export const needsLegacyPolyfills = () =>
  !(
    'at' in Array.prototype &&
    'findLast' in Array.prototype &&
    'findLastIndex' in Array.prototype &&
    'hasOwn' in Object &&
    'at' in String.prototype &&
    'replaceAll' in String.prototype
  );
