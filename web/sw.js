/** @type {{ on: boolean, version: string, shell: string[], pages: Record<string, string>, homes: string[], engine: string[], engineVersion: string }} */
const BUILD = {
  on: true,
  version: 'dev',
  shell: [],
  pages: {},
  homes: [],
  engine: [],
  engineVersion: 'dev',
};
// The service worker, served as /sw.js. vite.config.ts fills in BUILD above when it builds
// (SERVICE_WORKER there is the off switch) and lib/service-worker.ts registers it, in
// production builds only. What it touches:
// - The two pages saved at install, / for the lobby and /ai/ for the AI room, open from that
//   copy whatever the query (?room=…, ?game=…), without waiting for the network. The lobby's
//   address in each language (BUILD.homes: /zh/ and so on) opens from the copy of / too:
//   the page reads its language from the address, and all of them carry one build name. The page
//   request still goes out alongside (navigation preload), and its answer only checks that
//   the server sends the same build: see "Updates". Other page loads (/privacy.html, the
//   /api/ ones of signing in, /ai without its slash) go to the network, and fall back to a
//   saved page only for the paths it stands in for. A friend room still fails to connect
//   offline: /api/* is never saved, so no old game is shown.
// - The build's hashed files (/assets/*) and the public files the pages load come from the
//   copy saved at install: a hashed name never changes content.
// - The engine is saved the first time /ai/ opens, and then served from that copy.
// - Nothing else is saved or answered from a copy. /api/*, other methods and other origins
//   go to the network as if there were no service worker (the /api/ page loads of signing
//   in pass through unchanged, see the fetch handler), and WebSockets never reach one.
// Responses are saved as the server sent them, headers included, so /ai/ and the engine
// keep the COOP and COEP of public/_headers offline and the page stays cross-origin
// isolated.
//
// Updates: every build that changes a page or the engine writes a new version in BUILD,
// and browsers check /sw.js on each page load (or within a day). The new worker saves its
// files, takes over as soon as the old one has finished what it is answering (skipWaiting,
// clients.claim) and deletes the older copies. It reloads no tab. A page opened from the
// saved copy just after a deploy is the old build that once, and the next load is the new
// one, whichever of two ways gets there first:
// - the new worker has taken over, and answers with its own copy;
// - the page request that went out alongside came back from another build (another
//   chuhan-build name in its <meta>, see vite.config.ts). This version then marks its copy
//   of that page stale and answers loads of it from the network first, as if it saved
//   none, until a new version takes over (or the server sends this build again); and it
//   asks the browser to look for that version now. A new version that cannot install (a
//   file that will not download, a deploy half done) so leaves no one on the old site:
//   they get the new pages from the network, and the old copy only offline.
// A page the old version opened keeps loading the hashed files it asks for later (the lazy
// parts of the app) after the takeover: the new version keeps the old version's files until
// the next update takes over, and answers any /assets/ file from them.

const PREFIX = 'chuhan-';
const SHELL_CACHE = `${PREFIX}shell-${BUILD.version}`;
const ENGINE_CACHE = `${PREFIX}engine-${BUILD.engineVersion}`;
/** The pages in BUILD.shell; the rest of it is files. */
const PAGES = ['/', '/ai/'];
/** Notes kept in a shell cache beside its files, never asked for by a page. In this
 * version's cache, STALE + a page: the server sends that page from another build (see
 * "Updates"). In an older version's, KEPT: it stays until the next update. */
const STALE = '/sw-note/stale';
const KEPT = '/sw-note/kept';

/** The hashed files a page loads. */
const assetsOf = (html) => [
  ...new Set(html.match(/\/assets\/[^"'`\s)?#]+/g) || []),
];
/** The build a page is from: the name vite.config.ts writes into it (BUILD.pages), which
 * changes with the page's text and public/_headers. Nothing else in the page is compared,
 * since a proxy may add its own scripts to each copy. A page built before there were names
 * is told by its hashed files; neither, and it is not one of these pages (''). */
const buildOf = (html) =>
  (html.match(/<meta name="chuhan-build" content="(\w+)">/) || [])[1] ||
  assetsOf(html)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .join(' ');

/** The page of BUILD.shell that `path` shows, if any. */
const pageOf = (path) =>
  BUILD.homes.includes(path) ? '/' : PAGES.includes(path) ? path : null;
/** The saved page that stands in for `path` when the network fails. */
const savedPage = (path) =>
  pageOf(path) === '/' ||
  path === '/index.html' ||
  BUILD.homes.includes(path + '/')
    ? '/'
    : path === '/ai' || path === '/ai/' || path === '/ai/index.html'
      ? '/ai/'
      : null;

async function saveShell() {
  const cache = await caches.open(SHELL_CACHE);
  for (const path of BUILD.shell) {
    if (await cache.match(path)) continue;
    // A hashed file the last version saved is the same file: copy it instead of fetching.
    let response = path.startsWith('/assets/')
      ? await caches.match(path)
      : undefined;
    if (!response) {
      response = await fetch(path, {
        cache: PAGES.includes(path) ? 'no-cache' : 'default',
      });
      if (!response.ok) throw new Error(`${path}: ${response.status}`);
    }
    // A page from another deploy (another build name, files this version does not have):
    // fail the install, and the browser tries again on a later load.
    if (PAGES.includes(path)) {
      const html = await response.clone().text();
      if (
        buildOf(html) !== BUILD.pages[path] ||
        assetsOf(html).some((file) => !BUILD.shell.includes(file))
      )
        throw new Error(`${path} is from another build`);
    }
    await cache.put(path, response);
  }
}

async function saveEngine() {
  const cache = await caches.open(ENGINE_CACHE);
  for (const path of BUILD.engine) {
    if (await cache.match(path)) continue;
    const response = await fetch(path);
    if (response.ok) await cache.put(path, response);
  }
}

/** Switched off: deletes every saved file and unregisters, so the next load of each tab has
 * no service worker. Done at install already: activation waits until the old version is
 * idle, and that version, finding nothing saved, sends what it still handles to the
 * network. */
async function removeAll() {
  for (const key of await caches.keys())
    if (key.startsWith(PREFIX)) await caches.delete(key);
  // Not awaited: it runs once the install (or update) under way has ended, and waiting for
  // it from inside that install would wait forever.
  void self.registration.unregister();
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      if (!BUILD.on) await removeAll();
      else {
        await saveShell();
        // Someone who came straight to /ai/ loaded the engine before this worker existed.
        const windows = await self.clients.matchAll({
          type: 'window',
          includeUncontrolled: true,
        });
        if (windows.some((c) => savedPage(new URL(c.url).pathname) === '/ai/'))
          await saveEngine().catch(() => {});
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // This version handles no requests then: open tabs work over the network.
      if (!BUILD.on) return removeAll();
      // Marked by a version that took over while this one installed (two deploys close
      // together): these files are the current ones now.
      await caches
        .open(SHELL_CACHE)
        .then((cache) => cache.delete(KEPT))
        .catch(() => {});
      for (const key of await caches.keys()) {
        if (
          !key.startsWith(PREFIX) ||
          key === SHELL_CACHE ||
          key === ENGINE_CACHE
        )
          continue;
        // The files of the version taking leave stay one more update, for the pages it
        // opened; the ones kept last time go now.
        // One that cannot be marked (storage full) goes too, and nothing here keeps the
        // takeover below from happening.
        try {
          if (key.startsWith(`${PREFIX}shell-`)) {
            const cache = await caches.open(key);
            if (!(await cache.match(KEPT))) {
              await cache.put(KEPT, new Response(''));
              continue;
            }
          }
          await caches.delete(key);
        } catch {
          await caches.delete(key).catch(() => {});
        }
      }
      // Each page request starts while the worker wakes up: it checks the build of a page
      // answered from the copy (see "Updates"), and costs no wait when the network answers.
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })(),
  );
});

/** The saved copy of `path` in `cacheName` (or in any cache), if any, read in full: one
 * deleted while it streamed (the off switch at work) would cut the request short. A copy
 * that cannot be read counts as none, so it never keeps a request from the network.
 * Status and headers come with it. */
async function copyOf(path, cacheName) {
  try {
    const saved = await caches.match(path, cacheName ? { cacheName } : {});
    return saved && new Response(await saved.blob(), saved);
  } catch {
    return undefined;
  }
}

/** Whether this version's copy of the page at `path` is from another build than the
 * server's. Each page is judged by its own copy: a deploy may change only one of them. */
async function stale(path) {
  try {
    return !!(await caches.match(STALE + path, { cacheName: SHELL_CACHE }));
  } catch {
    return false;
  }
}

/** Compares the build of the page the server sent for `path` with the saved page's, and
 * notes the outcome: another build asks the browser to look for the new version and marks
 * the copy stale (see "Updates"); the same build takes the mark off. An answer that is
 * not one of these pages (an error, a redirect, the sign-in page of a café's Wi-Fi)
 * changes nothing. */
async function compare(path, fresh) {
  try {
    const response = await fresh;
    if (!response || !response.ok || response.redirected) return;
    const theirs = buildOf(await response.text());
    // Opened once, before the page is read from it: the off switch may delete the saved
    // files meanwhile, and opening the cache after that would make it anew. An empty one
    // is this very call having done so.
    const cache = await caches.open(SHELL_CACHE);
    const saved = await cache.match(path);
    if (!saved && !(await cache.keys()).length)
      await caches.delete(SHELL_CACHE);
    if (!theirs || !saved) return;
    const same = buildOf(await saved.text()) === theirs;
    if (same) await cache.delete(STALE + path);
    else {
      // The browser's own check on this load may have found nothing yet, or failed.
      self.registration.update().catch(() => {});
      await cache.put(STALE + path, new Response(''));
    }
  } catch {
    // Offline, or the cache could not be read: nothing learnt.
  }
}

/** The answer to a page load, and the work that goes on after it (`after`, which never
 * fails): see the notes at the top. */
async function page(event, path) {
  // Asked for at once, so the browser keeps the preloaded answer for this worker.
  const preload = Promise.resolve(event.preloadResponse);
  const shown = pageOf(path);
  if (shown && !(await stale(shown))) {
    const saved = await copyOf(shown, SHELL_CACHE);
    if (saved) {
      // Browsers without navigation preload (Safari before 15.4) fetch the page here.
      const fresh = preload.then(
        (preloaded) => preloaded || fetch(path, { cache: 'no-cache' }),
      );
      return { response: saved, after: compare(shown, fresh) };
    }
  }
  try {
    const response = (await preload) || (await fetch(event.request));
    return {
      response,
      after: shown ? compare(shown, response.clone()) : Promise.resolve(),
    };
  } catch (error) {
    const saved = savedPage(path);
    const response = saved && (await copyOf(saved, SHELL_CACHE));
    if (response) return { response, after: Promise.resolve() };
    throw error;
  }
}

async function engineFile(event, path) {
  const saved = await copyOf(path, ENGINE_CACHE);
  if (saved) return saved;
  const response = await fetch(event.request);
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(
      caches
        .open(ENGINE_CACHE)
        .then((cache) => cache.put(path, copy))
        .catch(() => {}),
    );
  }
  return response;
}

async function shellFile(event, path) {
  return (await copyOf(path, SHELL_CACHE)) || fetch(event.request);
}

if (BUILD.on)
  self.addEventListener('fetch', (event) => {
    const { request } = event;
    const url = new URL(request.url);
    const path = url.pathname;
    if (request.method !== 'GET' || url.origin !== self.location.origin) return;
    // Navigation preload has already sent every page request, the /api/ ones of signing in
    // included: the answer is that response, or the saved page checked against it, so no
    // request goes out twice where the browser preloads.
    if (request.mode === 'navigate') {
      const answer = page(event, path);
      event.respondWith(answer.then((a) => a.response));
      // Called during dispatch, where every browser accepts it.
      event.waitUntil(answer.then((a) => a.after).catch(() => {}));
    } else if (path.startsWith('/api/')) return;
    else if (BUILD.engine.includes(path))
      event.respondWith(engineFile(event, path));
    else if (BUILD.shell.includes(path) && !PAGES.includes(path))
      event.respondWith(shellFile(event, path));
    // A hashed file of the version before, asked for by a page it opened.
    else if (path.startsWith('/assets/'))
      event.respondWith(copyOf(path).then((saved) => saved || fetch(request)));
  });
