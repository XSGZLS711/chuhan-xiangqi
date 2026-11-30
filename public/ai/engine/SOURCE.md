# Fairy-Stockfish browser engine

Unmodified browser distribution: `fairy-stockfish-nnue.wasm@1.1.12`.
Downloaded from https://registry.npmjs.org/fairy-stockfish-nnue.wasm/-/fairy-stockfish-nnue.wasm-1.1.12.tgz
Package SHA-1: `6215e1649336b0109f3a42dfc75b41ed8ab417fc`.

Corresponding source (including build files):
https://github.com/fairy-stockfish/fairy-stockfish.wasm/tree/b2e693ef1e111233ce3fb40685921708b3276ed6
Source archive:
https://github.com/fairy-stockfish/fairy-stockfish.wasm/archive/b2e693ef1e111233ce3fb40685921708b3276ed6.tar.gz
Build instructions: `src/emscripten/README.md` in the corresponding source.
License: GNU GPL version 3; see Copying.txt. Contributors: see AUTHORS.

This application selects the `xiangqi` variant, one search thread fewer than the
device's logical cores (at least one, at most four), and a 32, 64 or 128 MiB hash
by device memory. Computation stays in the browser.

## Xiangqi network (NNUE)

`xiangqi-c07e94a5c7cb.nnue.gz` is the xiangqi evaluation network
`xiangqi-c07e94a5c7cb.nnue`, unmodified, compressed with `gzip -9 -n`; the page
unpacks it in the browser and hands it to the engine (`EvalFile`). It is the
network listed for xiangqi on https://fairy-stockfish.github.io/nnue/ (credited to
the Pikafish developers) and the one built into the Fairy-Stockfish-NNUE release
`xiangqi-c07e94a5c7cb`.
Downloaded from
https://raw.githubusercontent.com/fairy-stockfish/Fairy-Stockfish-NNUE/master/xiangqi-c07e94a5c7cb.nnue
SHA-256 of the network: `c07e94a5c7cbeae443ed79a8fa412875d833a7f8e04333815e39729c59d52e11`
(its name is the start of that hash).
License: distributed in that repository and in its engine releases under the GNU
GPL version 3, the same license as the engine; see Copying.txt. Pikafish states
that its networks are trained on data from the Pika Xiangqi Zero project, made
available under the Open Database License.

The 挑战 level and the analysis evaluate with the network once it has loaded;
入门 and 进阶 keep the built-in classical evaluator they were tuned with, and
every level falls back to it when the network cannot be loaded.
