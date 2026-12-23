import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cloudflare } from '@cloudflare/vite-plugin';
import tailwindcss from '@tailwindcss/postcss';
import react from '@vitejs/plugin-react';
import { build, defineConfig, type Plugin } from 'vite';
import { LOCALES, homePath, isHomePath, localeOfPath } from './lib/i18n';
import { localePage } from './web/home-pages';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));

// The service worker (web/sw.js): the site installs as an app, its two pages open offline,
// and the AI engine stays on the device. The off switch: set this to false and deploy.
// Every browser that has the worker then installs a version that deletes its saved files
// and unregisters itself on its next page load (at the latest within a day), and the pages
// stop registering it. Back on: true, and deploy.
const SERVICE_WORKER = true;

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
      const path = req.url?.split('?')[0] ?? '';
      // A build has a page for each language's lobby; here index.html answers.
      if (localeOfPath(path)) req.url = req.url!.replace(path, '/');
      if (
        isHomePath(path) ||
        path === '/index.html' ||
        path.startsWith('/ai')
      ) {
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
    const nameBuild = (path: string, names: string[]) => {
      const files = names.map((name) => {
        const page = bundle[name];
        if (page?.type !== 'asset') throw new Error(`没有 ${name}`);
        return page;
      });
      const id = hash([...files.map((page) => page.source), headers]);
      pages[path] = id;
      for (const page of files)
        page.source = page.source
          .toString()
          .replace(
            '</head>',
            `<meta name="chuhan-build" content="${id}"></head>`,
          );
      return files[0].source;
    };
    const html = [
      // The saved `/` opens at every language's address too, so they share one name.
      nameBuild('/', [
        'index.html',
        ...LOCALES.map((locale) => homePath(locale).slice(1) + 'index.html'),
      ]),
      nameBuild('/ai/', ['ai/index.html']),
    ];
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
          homes: LOCALES.map(homePath),
          engine,
          engineVersion,
        }
      : {
          on: false,
          version: 'off',
          shell: [],
          pages: {},
          homes: [],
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

/** Bundles one of the scripts written into the pages, so that it shares the program's own
 * functions. `define` fills in what only this build knows. */
async function inlineScript(entry: string, define: Record<string, unknown>) {
  const built = await build({
    configFile: false,
    logLevel: 'error',
    publicDir: false,
    resolve: { alias: { '@': projectRoot } },
    define: Object.fromEntries(
      Object.entries(define).map(([name, value]) => [
        name,
        JSON.stringify(value),
      ]),
    ),
    build: {
      write: false,
      target: BROWSER_TARGETS,
      lib: {
        entry: fileURLToPath(new URL(entry, import.meta.url)),
        formats: ['iife'],
        name: 'chuhan',
      },
    },
  });
  const code = [built]
    .flat()
    .flatMap((result) => ('output' in result ? result.output : []))
    .map((file) => (file.type === 'chunk' ? file.code : ''))
    .join('');
  return `<script>${code.trim().replace(/<\/(script)/gi, '<\\/$1')}</script>`;
}

/** Each dictionary but Chinese, and the polyfills for old browsers, are files of their own
 * that the first render waits for (web/ready.ts). Both pages' heads start them at once
 * (web/head.ts), before the page's own scripts. */
const headScript: Plugin = {
  name: 'head-script',
  enforce: 'post',
  async generateBundle(_options, bundle) {
    if (this.environment.name !== 'client') return;
    const dictionaries: Record<string, string> = {};
    let legacy = '';
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== 'chunk' || !chunk.isDynamicEntry) continue;
      const id = chunk.facadeModuleId ?? '';
      const locale = id.match(/\/lib\/locales\/(\w+)\.ts$/)?.[1];
      if (locale) dictionaries[locale] = '/' + chunk.fileName;
      if (id.endsWith('/web/legacy-polyfills.ts'))
        legacy = '/' + chunk.fileName;
    }
    if (
      LOCALES.some((locale) => locale !== 'zh' && !dictionaries[locale]) ||
      !legacy
    )
      throw new Error('没有找到某种语言的词典或旧浏览器补丁的文件');
    const script = await inlineScript('./web/head.ts', {
      DICTIONARIES: dictionaries,
      LEGACY_POLYFILLS: legacy,
    });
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

/** The lobby's page in each language, /zh/ and so on (web/home-pages.ts). */
const localePages: Plugin = {
  name: 'locale-pages',
  enforce: 'post',
  generateBundle(_options, bundle) {
    if (this.environment.name !== 'client') return;
    const page = bundle['index.html'];
    if (page?.type !== 'asset') throw new Error('没有 index.html');
    for (const locale of LOCALES)
      this.emitFile({
        type: 'asset',
        fileName: homePath(locale).slice(1) + 'index.html',
        source: localePage(page.source.toString(), locale),
      });
  },
};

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
    headScript,
    localePages,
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
