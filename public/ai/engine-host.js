// The engine and its search threads stay off the page's UI thread.
let engine;
let started;
self.onmessage = (event) => {
  if (typeof event.data === 'string' && engine) engine.postMessage(event.data);
  else if (event.data?.type === 'net') void loadNet(event.data.url);
};
// The xiangqi network (NNUE) is gzipped: it is fetched once the engine has started, unpacked
// and written into the engine's file system, and the page switches to it between two searches.
// Fetched alongside the engine it took half a slow line, and the engine missed the page's
// 20 s to start. Without it (no DecompressionStream, no network on a first visit) the engine
// keeps its built-in evaluation.
async function loadNet(url) {
  try {
    const name = url.split('/').pop().replace(/\.gz$/, '');
    await started;
    if (!engine) throw new Error('engine not started');
    const response = await fetch(new URL(url, self.location.href));
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    let bytes = new Uint8Array(await response.arrayBuffer());
    // A server that sends the file with Content-Encoding: gzip has had it unpacked already.
    if (bytes[0] === 0x1f && bytes[1] === 0x8b)
      bytes = new Uint8Array(
        await new Response(
          new Blob([bytes])
            .stream()
            .pipeThrough(new DecompressionStream('gzip')),
        ).arrayBuffer(),
      );
    engine.FS.writeFile('/' + name, bytes);
    self.postMessage({ type: 'net', file: name });
  } catch (error) {
    self.postMessage({
      type: 'net-failed',
      message: error instanceof Error ? error.message : String(error),
    });
  }
}
started = (async () => {
  try {
    importScripts('./engine/stockfish.js');
    engine = await Stockfish({
      locateFile: (file) =>
        new URL('./engine/' + file, self.location.href).href,
      mainScriptUrlOrBlob: new URL('./engine/stockfish.js', self.location.href)
        .href,
    });
    engine.addMessageListener((line) =>
      self.postMessage({ type: 'line', line }),
    );
    self.postMessage({ type: 'loaded' });
  } catch (error) {
    self.postMessage({
      type: 'error',
      message: error instanceof Error ? error.message : String(error),
    });
  }
})();
