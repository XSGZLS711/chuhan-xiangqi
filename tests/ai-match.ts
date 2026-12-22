// Engine matches for calibrating the AI levels: two settings of the vendored engine play each
// other from a set of openings, each opening twice with the colours swapped.
//   npm run match:ai -- --a=hard --b=hard-classical --games=112 --parallel=2
// A setting is a level of AI_LEVELS played the way the AI room plays it (`hard`, with
// --threads search threads and a 64 MiB hash), or that level with the engine settings before
// the network (`hard-classical`: no NNUE, one thread, 16 MiB hash, the level's parameters of
// then). `medium:skill=-2,nnue=1` overrides a level's parameters; `fresh=1` plays it as with the
// analysis on (see Setting). Not part of CI: a full
// match takes hours.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import {
  AI_LEVELS,
  ENGINE_NET,
  createAiMatch,
  engineMove,
  historyPosition,
  parseEngineInfo,
  playAiMove,
  ruleSafeMoves,
  slipMove,
  type AiLevel,
  type AiMatch,
} from '../lib/ai-game';
import type { Side } from '../lib/xiangqi';

type Setting = {
  name: string;
  nnue: boolean;
  threads: number;
  hash: number;
  skill: number;
  depth: number;
  time: number;
  slip?: number;
  /** Empty the hash before every search. In the AI room the analysis of the player's turn runs
   * on the device's threads, and going back to a level's one thread empties it. */
  fresh?: number;
};
/** The levels as they were before NNUE (classical evaluation, one thread, 16 MiB). */
const CLASSICAL: Partial<
  Record<AiLevel, { skill: number; depth: number; time: number }>
> = {
  easy: { skill: -10, depth: 4, time: 250 },
  medium: { skill: 0, depth: 9, time: 650 },
  hard: { skill: 20, depth: 16, time: 1500 },
};
const args = Object.fromEntries(
  process.argv
    .slice(2)
    .map((a) => /^--([^=]+)=(.*)$/.exec(a))
    .filter((m): m is RegExpExecArray => !!m)
    .map((m) => [m[1], m[2]]),
);
const threads = Number(args.threads ?? 1);
function setting(spec: string): Setting {
  const [base, overrides = ''] = spec.split(':');
  const classical = base.endsWith('-classical');
  const level = base.replace(/-classical$/, '') as AiLevel;
  if (!Object.hasOwn(AI_LEVELS, level))
    throw new Error(`unknown level ${base}`);
  const before = CLASSICAL[level];
  if (classical && !before) throw new Error(`no ${base} before the network`);
  // A level's own thread count (AI_LEVELS) wins over --threads, as in the AI room.
  const s: Setting =
    before && classical
      ? { name: spec, nnue: false, threads: 1, hash: 16, ...before }
      : { name: spec, threads, hash: 64, ...AI_LEVELS[level] };
  for (const pair of overrides.split(',').filter(Boolean)) {
    const [key, value] = pair.split('=');
    (s as Record<string, unknown>)[key] =
      key === 'nnue' ? value === '1' || value === 'true' : Number(value);
  }
  return s;
}
const A = setting(args.a ?? 'hard');
const B = setting(args.b ?? 'hard-classical');
const parallel = Number(args.parallel ?? 2);

// Popular first moves for each side, in engine coordinates; every pairing is an opening.
const RED = ['b3e3', 'c1e3', 'c4c5', 'b1c3', 'b3d3', 'h1g3', 'g4g5', 'b3f3'];
const BLACK = ['h8e8', 'b10c8', 'h10g8', 'c10e8', 'g7g6', 'c7c6', 'b8e8'];
const openings = RED.flatMap((r) => BLACK.map((b) => [r, b]));
const games = Number(args.games ?? openings.length * 2);

const factory = createRequire(import.meta.url)(
  resolve('public/ai/engine/stockfish.js'),
);
const wasmBinary = readFileSync('public/ai/engine/stockfish.wasm');
const net = gunzipSync(readFileSync(resolve('public', ENGINE_NET.slice(1))));

type Engine = {
  send: (c: string) => void;
  wait: (match: (line: string) => boolean) => Promise<string>;
  lines: string[];
};
async function start(s: Setting): Promise<Engine> {
  const e = await factory({ wasmBinary });
  const waiters: {
    match: (l: string) => boolean;
    done: (l: string) => void;
  }[] = [];
  const lines: string[] = [];
  e.addMessageListener((line: string) => {
    lines.push(line);
    for (const w of waiters.slice())
      if (w.match(line)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.done(line);
      }
  });
  const engine: Engine = {
    send: (c) => e.postMessage(c),
    wait: (match) => new Promise((done) => waiters.push({ match, done })),
    lines,
  };
  const file = ENGINE_NET.split('/').pop()!.replace(/\.gz$/, '');
  if (s.nnue) e.FS.writeFile('/' + file, net);
  engine.send('uci');
  await engine.wait((l) => l === 'uciok');
  [
    'setoption name UCI_Variant value xiangqi',
    `setoption name Use NNUE value ${s.nnue}`,
    ...(s.nnue ? [`setoption name EvalFile value ${file}`] : []),
    `setoption name Threads value ${s.threads}`,
    `setoption name Hash value ${s.hash}`,
  ].forEach(engine.send);
  engine.send('isready');
  await engine.wait((l) => l === 'readyok');
  return engine;
}

type Outcome = { winner: Side | 'draw'; reason: string; plies: number };
/** One game; scores are kept from red's side to adjudicate a game both engines call decided. */
async function play(
  red: Engine,
  black: Engine,
  sRed: Setting,
  sBlack: Setting,
  opening: string[],
): Promise<Outcome> {
  let match: AiMatch = createAiMatch('red', 'hard');
  for (const token of opening) {
    const m = engineMove(token)!;
    match = playAiMove(match, m.from, m.to);
  }
  for (const e of [red, black]) {
    e.send('ucinewgame');
    e.send('isready');
    await e.wait((l) => l === 'readyok');
  }
  let decided = 0;
  let drawish = 0;
  while (!match.room.result) {
    const turn = match.room.turn;
    const [e, s] = turn === 'red' ? [red, sRed] : [black, sBlack];
    e.lines.length = 0;
    if (s.fresh) e.send('setoption name Clear Hash');
    e.send(`setoption name Skill Level value ${s.skill}`);
    e.send(historyPosition(match.room));
    // As in the AI room: no move that would get the side ruled lost round a cycle.
    const safe = ruleSafeMoves(match.room);
    e.send(
      `go movetime ${s.time} depth ${s.depth}${safe ? ` searchmoves ${safe.join(' ')}` : ''}`,
    );
    const best = (await e.wait((l) => l.startsWith('bestmove '))).split(' ')[1];
    const info = e.lines
      .map((l) => parseEngineInfo(l, turn))
      .filter((i) => !!i)
      .pop();
    // The weakest levels slip as they do in the AI room.
    const move = engineMove(slipMove(match.room, s) ?? best);
    if (!move) throw new Error(`no move from ${s.name}: ${best}`);
    match = playAiMove(match, move.from, move.to);
    const score =
      info?.mate !== undefined
        ? Math.sign(info.mate) * 100000
        : (info?.cp ?? 0);
    // Both engines calling it decided for 8 plies in a row, or level for 40 after move 150.
    // A level that slips can still throw a won game away, so its games are played out.
    const slips = !!(sRed.slip || sBlack.slip);
    decided = !slips && Math.abs(score) >= 1500 ? decided + 1 : 0;
    drawish = !slips && Math.abs(score) <= 20 ? drawish + 1 : 0;
    if (decided >= 8)
      return {
        winner: score > 0 ? 'red' : 'black',
        reason: 'adjudicated',
        plies: match.room.history.length,
      };
    if (match.room.history.length >= 150 && drawish >= 40)
      return {
        winner: 'draw',
        reason: 'adjudicated',
        plies: match.room.history.length,
      };
    if (match.room.history.length >= 400)
      return { winner: 'draw', reason: 'move limit', plies: 400 };
  }
  const r = match.room.result!;
  return {
    winner: r.winner,
    reason: r.reason,
    plies: match.room.history.length,
  };
}

// --from=N resumes a match that stopped after game N - 1 (its log has the score so far).
let next = Number(args.from ?? 0);
const score = { a: 0, b: 0, draw: 0 };
const results: unknown[] = [];
// The engines are never told to quit: that ends the process under the other runners.
async function runner() {
  const ea = await start(A);
  const eb = await start(B);
  while (next < games) {
    const i = next++;
    const opening = openings[Math.floor(i / 2) % openings.length];
    const aIsRed = i % 2 === 0;
    const r = aIsRed
      ? await play(ea, eb, A, B, opening)
      : await play(eb, ea, B, A, opening);
    const aSide: Side = aIsRed ? 'red' : 'black';
    const who = r.winner === 'draw' ? 'draw' : r.winner === aSide ? 'a' : 'b';
    score[who]++;
    results.push({ i, opening, aIsRed, ...r, who });
    const n = score.a + score.b + score.draw;
    const pct = (100 * (score.a + score.draw / 2)) / n;
    console.log(
      `#${i} ${opening.join(' ')} ${aIsRed ? 'A red' : 'A black'}: ${who} (${r.reason}, ${r.plies} plies)  ` +
        `A ${score.a} / B ${score.b} / draw ${score.draw}  A scores ${pct.toFixed(1)}%`,
    );
  }
}
console.log(
  `A = ${JSON.stringify(A)}\nB = ${JSON.stringify(B)}\n${games} games, ${parallel} at a time`,
);
await Promise.all(Array.from({ length: parallel }, runner));
const n = score.a + score.b + score.draw;
const p = (score.a + score.draw / 2) / n;
// Elo difference and a rough 95% interval from the score's standard error.
const elo = (x: number) =>
  -400 * Math.log10(1 / Math.min(Math.max(x, 1e-3), 1 - 1e-3) - 1);
const se = Math.sqrt(
  (score.a * (1 - p) ** 2 + score.b * p ** 2 + score.draw * (0.5 - p) ** 2) /
    n /
    n,
);
console.log(
  `RESULT ${A.name} vs ${B.name}: +${score.a} -${score.b} =${score.draw} (${(100 * p).toFixed(1)}%), ` +
    `Elo ${elo(p).toFixed(0)} [${elo(p - 1.96 * se).toFixed(0)}, ${elo(p + 1.96 * se).toFixed(0)}]`,
);
if (args.out)
  (await import('node:fs')).writeFileSync(
    args.out,
    JSON.stringify({ A, B, score, results }, null, 1),
  );
process.exit(0);
