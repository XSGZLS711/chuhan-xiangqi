import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/postcss';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

// The service worker (web/sw.js): the site installs as an app, its two pages open offline,
// and the AI engine stays on the device. The off switch: set this to false and deploy.
// Every browser that has the worker then installs a version that deletes its saved files
// and unregisters itself on its next page load (at the latest within a day), and the pages
// stop registering it. Back on: true, and deploy.
const SERVICE_WORKER = true;

// Production sends these headers from public/_headers. The dev server serves
// public files itself, so it needs them too: the AI engine worker must carry
// the same isolation headers as its page.
const aiIsolationHeaders = {
  name: 'ai-isolation-headers',
  configureServer(server: {
    middlewares: {
      use: (
        handler: (
          req: { url?: string },
          res: { setHeader: (name: string, value: string) => void },
          next: () => void,
        ) => void,
      ) => void;
    };
  }) {
    server.middlewares.use((req, res, next) => {
      const path = req.url?.split('?')[0];
      if (path === '/' || path === '/index.html' || path?.startsWith('/ai')) {
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
      }
      next();
    });
  },
};

/** Writes sw.js from web/sw.js: what it saves, and a version that changes with any of it, so
 * each deploy that changes a page or the engine installs a new worker. */
const serviceWorker: Plugin = {
  name: 'service-worker',
  // After the HTML pages are in the bundle.
  enforce: 'post',
  generateBundle(_options, bundle) {
    if (this.environment.name !== 'client') return;
    const file = (path: string) =>
      readFileSync(fileURLToPath(new URL('.' + path, import.meta.url)));
    const hash = (parts: (string | Uint8Array)[]) => {
      const sha = createHash('sha256');
      for (const part of parts) sha.update(part);
      return sha.digest('hex').slice(0, 16);
    };
    // Each page names its build, headers included: a saved page whose name differs from
    // the server's is out of date (compare in web/sw.js), even when only its text or
    // public/_headers changed.
    const headers = file('/public/_headers');
    const pages: Record<string, string> = {};
    const html = ['index.html', 'ai/index.html'].map((name) => {
      const page = bundle[name];
      if (page?.type !== 'asset') throw new Error(`没有 ${name}`);
      const source = page.source.toString();
      const id = hash([source, headers]);
      pages[name === 'index.html' ? '/' : '/ai/'] = id;
      page.source = source.replace(
        '</head>',
        `<meta name="chuhan-build" content="${id}"></head>`,
      );
      return page.source;
    });
    // The public files the pages load: the tab icon, the move sound and the called 吃 and 将军
    // (lib/game-audio.ts).
    const loaded = [
      '/icon.svg',
      '/art/generals.webp',
      '/art/crossing.svg',
      '/art/streak.svg',
      '/sounds/move.mp3',
      '/sounds/calls/capture.mp3',
      '/sounds/calls/check.mp3',
    ];
    const engine = [
      '/ai/engine-host.js',
      '/ai/engine/stockfish.js',
      '/ai/engine/stockfish.wasm',
      '/ai/engine/stockfish.worker.js',
      // ENGINE_NET in lib/ai-game.ts.
      '/ai/engine/xiangqi-c07e94a5c7cb.nnue.gz',
    ];
    const shell = [
      '/',
      '/ai/',
      ...Object.keys(bundle)
        .filter((name) => name.startsWith('assets/'))
        .sort()
        .map((name) => '/' + name),
      ...loaded,
    ];
    const template = file('/web/sw.js').toString();
    const engineVersion = hash(engine.map((path) => file('/public' + path)));
    const build = SERVICE_WORKER
      ? {
          on: true,
          version: hash([
            template,
            JSON.stringify(shell),
            ...html,
            ...loaded.map((path) => file('/public' + path)),
            engineVersion,
          ]),
          shell,
          pages,
          engine,
          engineVersion,
        }
      : {
          on: false,
          version: 'off',
          shell: [],
          pages: {},
          engine: [],
          engineVersion: 'off',
        };
    const source = template.replace(
      /^const BUILD = \{[\s\S]*?\};$/m,
      `const BUILD = ${JSON.stringify(build)};`,
    );
    if (source === template) throw new Error('web/sw.js 缺少 BUILD 行');
    this.emitFile({ type: 'asset', fileName: 'sw.js', source });
  },
};

/** The lobby page loads what only a room draws after it has drawn (app/room-ui.ts). A room
 * link needs it at once, so there the page asks for it alongside its own files. */
const roomPreload: Plugin = {
  name: 'room-preload',
  enforce: 'post',
  generateBundle(_options, bundle) {
    if (this.environment.name !== 'client') return;
    const page = bundle['index.html'];
    const room = Object.values(bundle).find(
      (file) =>
        file.type === 'chunk' &&
        file.facadeModuleId?.endsWith('/app/room-ui.ts'),
    );
    if (page?.type !== 'asset' || room?.type !== 'chunk')
      throw new Error('没有 index.html 或 app/room-ui.ts');
    const html = page.source.toString();
    const files = [room.fileName, ...room.imports]
      .map((name) => '/' + name)
      .filter((path) => !html.includes(path));
    page.source = html.replace(
      '</head>',
      `<script>if(/[?&]room=/.test(location.search))${JSON.stringify(files)}.forEach(function(h){var l=document.createElement('link');l.rel='modulepreload';l.crossOrigin='';l.href=h;document.head.appendChild(l)})</script></head>`,
    );
  },
};

/** Each dictionary but Chinese, and the polyfills for old browsers, are files of their own
 * that the first render waits for (web/ready.ts). Both pages' heads start them at once, before
 * the page's own scripts: the dictionary of the saved or browser language (`loadLocale` in
 * lib/i18n.ts), run render-blocking so that it is in before the first frame, and the
 * polyfills where a function web/polyfills.ts tests for is missing. */
const localePreload: Plugin = {
  name: 'locale-preload',
  enforce: 'post',
  generateBundle(_options, bundle) {
    if (this.environment.name !== 'client') return;
    const chunks = Object.values(bundle).filter(
      (file) => file.type === 'chunk' && file.isDynamicEntry,
    );
    const dictionaries: Record<string, string> = {};
    let legacy = '';
    for (const chunk of chunks) {
      if (chunk.type !== 'chunk') continue;
      const id = chunk.facadeModuleId ?? '';
      const locale = id.match(/\/lib\/locales\/(\w+)\.ts$/)?.[1];
      if (locale) dictionaries[locale] = '/' + chunk.fileName;
      if (id.endsWith('/web/legacy-polyfills.ts'))
        legacy = '/' + chunk.fileName;
    }
    if (!dictionaries.en || !dictionaries.vi || !legacy)
      throw new Error('没有找到英文、越南文词典或旧浏览器补丁的文件');
    const script =
      '<script>(function(){' +
      `var d=${JSON.stringify(dictionaries)},l=null,s;` +
      // LOCALE_STORAGE_KEY, then detectLocale: the same choice lib/i18n.ts makes.
      `try{l=localStorage.getItem(${JSON.stringify('chuhan-locale')})}catch(e){}` +
      'if(l!=="zh"&&!d.hasOwnProperty(l)){l=((navigator.languages||[]).filter(Boolean)[0]||"").split("-")[0].toLowerCase();if(l!=="zh"&&l!=="vi")l="en"}' +
      'if(l!=="zh"){s=document.createElement("script");s.type="module";s.crossOrigin="";s.setAttribute("blocking","render");s.src=d[l];document.head.appendChild(s)}' +
      'var A=Array.prototype,S=String.prototype;' +
      'if(!("at"in A&&"findLast"in A&&"findLastIndex"in A&&"hasOwn"in Object&&"at"in S&&"replaceAll"in S)){s=document.createElement("link");s.rel="modulepreload";s.crossOrigin="";' +
      `s.href=${JSON.stringify(legacy)};document.head.appendChild(s)}` +
      '})()</script>';
    for (const name of ['index.html', 'ai/index.html']) {
      const page = bundle[name];
      if (page?.type !== 'asset') throw new Error(`没有 ${name}`);
      const html = page.source.toString();
      // Right after the https redirect, the first script in the head.
      const at = html.indexOf('</script>') + '</script>'.length;
      if (at < '</script>'.length)
        throw new Error(`${name} 的 head 里没有脚本`);
      page.source = html.slice(0, at) + script + html.slice(at);
    }
  },
};

// The oldest browsers the pages are built for: those with all of ES2020 (Chrome and Edge 80,
// Firefox 72, Safari 13.1). Vite's own default is Chrome 111 and Safari 16.4, which leaves
// the Baidu app, phone WebViews that are not updated and other in-app browsers on an older
// Chromium with a blank page. Functions those browsers lack come from web/polyfills.ts.
// The engine on /ai/ still needs cross-origin isolation, which only newer ones give.
const BROWSER_TARGETS = [
  'es2020',
  'chrome80',
  'edge80',
  'firefox72',
  'safari13.1',
];

export default defineConfig({
  plugins: [
    aiIsolationHeaders,
    react(),
    cloudflare(),
    // Vite replaces the two entry tags in a build. Keep the same render
    // timing as in development so pagereveal can match the puzzle to its tile.
    {
      name: 'puzzle-entry',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler: (html) =>
          html.replace(
            '<script type="module" crossorigin src=',
            '<script type="module" blocking="render" crossorigin src=',
          ),
      },
    },
    roomPreload,
    localePreload,
    serviceWorker,
  ],
  // Whether the pages register the worker or remove it (lib/service-worker.ts).
  define: { __SERVICE_WORKER__: JSON.stringify(SERVICE_WORKER) },
  css: { postcss: { plugins: [tailwindcss()] } },
  resolve: { alias: { '@': projectRoot } },
  environments: {
    // Two HTML pages, / and /ai/, with one program (web/start.tsx): each only
    // preloads the screen it opens on. The Worker environment has its own entry.
    client: {
      build: {
        target: BROWSER_TARGETS,
        // Minifying drops the bundled packages' notices, so they are listed here.
        license: { fileName: 'third-party-licenses.md' },
        rolldownOptions: {
          input: {
            main: fileURLToPath(new URL('./index.html', import.meta.url)),
            ai: fileURLToPath(new URL('./ai/index.html', import.meta.url)),
          },
        },
      },
    },
  },
});
