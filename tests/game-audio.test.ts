import assert from 'node:assert/strict';
import { mock } from 'node:test';
import {
  feedbackSounds,
  GameAudio,
  soundDelay,
  soundPan,
} from '../lib/game-audio';
import { initialBoard } from '../lib/xiangqi';
import { pieceMotion } from '../lib/motion';

type Source = {
  frequency: number;
  start: number;
  stops: number[];
};
const sources: Source[] = [];
/** The node handed out for each source, so a test can see which recording it plays. */
const nodes: { buffer?: { url?: string }; start(at: number): void }[] = [];
const pans: number[] = [];
let rooms = 0;
/** Each context made and each room's convolver, so a test can interrupt one and see the
 * other get its impulse. */
const contexts: AudioContextStub[] = [];
const convolvers: { buffer: unknown }[] = [];
const param = (set: (value: number) => void = () => {}) => ({
  setValueAtTime: set,
  exponentialRampToValueAtTime() {},
});
const connection = { connect() {}, disconnect() {} };
class AudioContextStub {
  state = 'running';
  currentTime = 10;
  sampleRate = 48000;
  destination = {};
  resumes = 0;
  baseLatency = 0.01;
  onerror: (() => void) | null = null;
  onstatechange: (() => void) | null = null;
  constructor() {
    contexts.push(this);
  }
  async resume() {
    this.resumes++;
  }
  async close() {
    this.state = 'closed';
  }
  addEventListener(type: string, heard: () => void) {
    if (type === 'error') this.onerror = heard;
  }
  // A fetched recording "decodes" to a buffer that remembers its URL.
  async decodeAudioData(url: string) {
    return {
      url,
      duration: 0.5,
      sampleRate: 48000,
      getChannelData: () => new Float32Array(64),
    };
  }
  createOscillator() {
    return this.source();
  }
  createBufferSource() {
    return this.source();
  }
  source() {
    const entry: Source = { frequency: 0, start: -1, stops: [] };
    sources.push(entry);
    const node = {
      ...connection,
      frequency: param((value) => (entry.frequency = value)),
      playbackRate: { value: 1 },
      start(at: number) {
        entry.start = at;
      },
      stop(at = 10) {
        entry.stops.push(at);
      },
      addEventListener() {},
    };
    nodes.push(node);
    return node;
  }
  createGain() {
    return { ...connection, gain: param() };
  }
  createBiquadFilter() {
    return { ...connection, frequency: param(), Q: { value: 0 } };
  }
  createBuffer(_channels: number, length: number) {
    assert(length > 0, '音频缓冲区至少需要一帧');
    return { getChannelData: () => new Float32Array(length) };
  }
  createDynamicsCompressor() {
    const value = () => ({ value: 0 });
    return {
      ...connection,
      threshold: value(),
      knee: value(),
      ratio: value(),
      attack: value(),
      release: value(),
    };
  }
  createConvolver() {
    rooms++;
    const room = { ...connection, buffer: null };
    convolvers.push(room);
    return room;
  }
  createStereoPanner() {
    const pan = { value: 0 };
    let wired = false;
    return {
      ...connection,
      pan,
      // Record the placement once it is set, on the panner's first connection.
      connect() {
        if (!wired) pans.push(pan.value);
        wired = true;
      },
    };
  }
}
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 0.00001, `${actual} != ${expected}`);
const original = globalThis.AudioContext;
globalThis.AudioContext = AudioContextStub as unknown as typeof AudioContext;
try {
  for (const kind of ['move', 'capture'] as const) {
    const audio = new GameAudio();
    sources.length = 0;
    audio.play(kind, 0.3);
    assert.equal(sources.length, 0, '用户解锁之前保持安静');
    audio.unlock();
    const landing = pieceMotion(kind === 'capture').landMs / 1000;
    near(soundDelay([kind], 0, false), landing);
    near(soundDelay([kind, 'mate'], 1, false), landing + 0.18);
    audio.play(kind, landing);
    const body = sources.find(
      (source) => source.frequency > 200 && source.frequency < 300,
    )!;
    assert(body, '必须有木击主体');
    near(body.start, 10 + landing);
    if (kind === 'capture') {
      assert(sources[0].start < body.start, '呼声必须先于落地重击');
      near(sources[0].stops[0], body.start);
    } else {
      const taps = sources.filter(
        (source) => source.frequency > 200 && source.frequency < 300,
      );
      assert.equal(taps.length, 2);
      near(taps[1].start - taps[0].start, 0.055);
    }
    audio.silence();
    assert(
      sources.every((source) => source.stops.length === 2),
      '静音必须取消所有已调度声源',
    );
    audio.close();

    sources.length = 0;
    const reduced = new GameAudio();
    reduced.unlock();
    const immediate = soundDelay([kind], 0, true);
    assert.equal(immediate, 0);
    reduced.play(kind, immediate);
    assert(sources.every((source) => source.start >= 10));
    near(
      sources.find(
        (source) => source.frequency > 200 && source.frequency < 300,
      )!.start,
      10,
    );
    reduced.close();
  }
  // Placement follows the file as the player sees it, and stays inside the middle half.
  assert.equal(soundPan(4), 0);
  assert.equal(soundPan(null), 0);
  assert.equal(soundPan(9 * 9), -0.45);
  assert.equal(soundPan(9 * 9, true), 0.45);
  assert.equal(soundPan(0, true), 0.45);
  // Every sound shares one room and limiter; a placed one goes through its panner.
  sources.length = 0;
  pans.length = 0;
  rooms = 0;
  const placed = new GameAudio();
  placed.unlock();
  for (const kind of ['select', 'undo', 'check', 'mate', 'result'] as const)
    placed.play(kind, 0, soundPan(80));
  assert.equal(rooms, 1, '整局共用一个房间混响');
  assert.deepEqual(pans, [0.45, 0.45, 0.45, 0.45, 0.45]);
  assert(sources.every((source) => source.start >= 10));
  placed.close();
  // Phones buzz on the beat; muting cancels a buzz that has not come yet.
  const buzzes: unknown[] = [];
  Object.defineProperty(globalThis.navigator, 'vibrate', {
    value: (pattern: unknown) => buzzes.push(pattern),
    configurable: true,
  });
  const felt = new GameAudio();
  felt.unlock();
  felt.play('select');
  felt.play('move');
  felt.play('capture', 0.05);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(buzzes, [10], '选子不震，落子轻震');
  felt.silence();
  await new Promise((resolve) => setTimeout(resolve, 60));
  assert.deepEqual(buzzes, [10], '静音必须取消未到的震动');
  felt.close();
  // Each way of travelling lands at its own time, and the sound waits for it.
  for (const style of ['gallop', 'leap', 'charge'] as const)
    near(
      soundDelay(['capture'], 0, false, style),
      pieceMotion(true, style).landMs / 1000,
    );
  const opening = initialBoard();
  const vault = feedbackSounds(
    ['capture', 'check'],
    { before: opening, from: 70, to: 7 },
    false,
  );
  assert.deepEqual(
    vault.map(([kind, , pan, style]) => [kind, pan, style]),
    [
      ['capture', 0.338, 'leap'],
      ['check', 0.338, 'leap'],
    ],
  );
  assert(vault[1][1] > vault[0][1], '将军声在落地之后');
  // A cannon's flight starts before its landing; nothing sounds before the move.
  sources.length = 0;
  const flight = new GameAudio();
  flight.unlock();
  flight.play('capture', vault[0][1], 0, 'leap');
  assert(sources.every((source) => source.start >= 10));
  assert(sources.some((source) => source.start < 10 + vault[0][1] - 0.1));
  flight.play('capture', 0, 0, 'leap');
  // The deal knocks once for each of the 32 pieces (synthesized: two voices each).
  sources.length = 0;
  flight.play('deal');
  assert.equal(sources.length, 64);
  flight.close();
  assert.equal(soundDelay(['undo'], 0, false), 0);
  assert.equal(soundDelay(['result'], 0, false), 0);
  console.log(
    '✓ 音效落地调度、双击间隔、减少动态效果、静音取消、声像、混响和震动',
  );

  // The room's impulse is worked out a slice at a time after unlocking and handed to the
  // convolver in a quiet moment: the first sound of a game (the deal) never waits for it.
  const idle: ((deadline: { timeRemaining(): number }) => void)[] = [];
  Object.assign(globalThis, {
    requestIdleCallback: (work: (typeof idle)[number]) => idle.push(work),
  });
  try {
    const lazy = new GameAudio();
    lazy.unlock();
    const room = convolvers.at(-1)!;
    sources.length = 0;
    lazy.play('deal');
    assert.equal(sources.length, 64);
    assert.equal(room.buffer, null, '第一声不等房间混响算好');
    for (let i = 0; i < 400 && !idle.length; i++)
      await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(idle.length, 1, '算好后等页面空闲');
    idle.shift()!({ timeRemaining: () => 8 });
    assert.equal(room.buffer, null, '页面正忙（要出下一帧）时先不装');
    assert.equal(idle.length, 1);
    idle.shift()!({ timeRemaining: () => 49 });
    assert(room.buffer, '空闲时装上混响');
    lazy.close();
    // Leaving the table stops the work.
    const left = new GameAudio();
    left.unlock();
    const abandoned = convolvers.at(-1)!;
    left.close();
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(idle.length, 0);
    assert.equal(abandoned.buffer, null);
  } finally {
    Reflect.deleteProperty(globalThis, 'requestIdleCallback');
  }
  console.log('✓ 房间混响分片算、空闲时装，开局第一声不被它卡住');

  // A call, another app or the lock screen interrupts the context. It is asked to run
  // again when that happens, when the page comes back and by the next sound, instead of
  // staying silent until the player's next tap.
  const listeners = new Map<string, Set<() => void>>();
  const listen = {
    addEventListener(type: string, heard: () => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(heard);
    },
    removeEventListener(type: string, heard: () => void) {
      listeners.get(type)?.delete(heard);
    },
  };
  const fire = (type: string) =>
    listeners.get(type)?.forEach((heard) => heard());
  const page = { visibilityState: 'visible', ...listen };
  Object.assign(globalThis, { document: page, ...listen });
  try {
    const woken = new GameAudio();
    woken.unlock();
    const context = contexts.at(-1)!;
    let asked = context.resumes;
    context.state = 'interrupted';
    context.onstatechange!();
    assert.equal(context.resumes, ++asked, '被打断后立刻请它恢复');
    sources.length = 0;
    woken.play('move');
    woken.clip('/sounds/phrases/zh-greet.mp3');
    assert.equal(sources.length, 0, '停着时不排声音，免得恢复后迟到');
    assert.equal(context.resumes, (asked += 2), '下一声也会叫它');
    page.visibilityState = 'hidden';
    context.onstatechange!();
    woken.play('move');
    fire('online');
    assert.equal(context.resumes, asked, '页面在后台时不叫');
    page.visibilityState = 'visible';
    for (const type of ['visibilitychange', 'pageshow', 'focus', 'online']) {
      fire(type);
      assert.equal(context.resumes, ++asked, `${type} 时叫它恢复`);
    }
    context.state = 'running';
    context.onstatechange!();
    fire('focus');
    assert.equal(context.resumes, asked, '在响的时候不多此一举');
    woken.play('move');
    assert(sources.length > 0, '恢复后照常出声');
    woken.close();
    assert(
      [...listeners.values()].every((heard) => heard.size === 0),
      '关闭时撤掉监听',
    );
    context.state = 'suspended';
    context.onstatechange!();
    assert.equal(context.resumes, asked, '关闭后的旧音频不再理会');
  } finally {
    for (const key of ['document', 'addEventListener', 'removeEventListener'])
      Reflect.deleteProperty(globalThis, key);
  }
  console.log('✓ 音频被系统打断后自己恢复，不用等下一次点击');

  // A context the device refused while it opened stays silent though it says `running`. It is
  // replaced within the same game, not only when the player leaves the table.
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    /** `ms` of the clock running on whichever contexts are open, unless `stuck`. */
    const pass = (ms: number, stuck?: AudioContextStub) => {
      for (let i = 0; i < ms; i += 250) {
        for (const c of contexts)
          if (c.state === 'running' && c !== stuck) c.currentTime += 0.25;
        mock.timers.tick(250);
      }
    };
    const heals = (what: string, spoil: (c: AudioContextStub) => void) => {
      const audio = new GameAudio();
      audio.unlock();
      const bad = contexts.at(-1)!;
      spoil(bad);
      pass(2250, bad);
      assert.equal(contexts.at(-1), bad, `${what}：先等一等`);
      pass(500, bad);
      const next = contexts.at(-1)!;
      assert.notEqual(next, bad, `${what}：换新的`);
      assert.equal(bad.state, 'closed', `${what}：旧的关掉`);
      sources.length = 0;
      audio.play('move');
      assert(sources.length > 0, `${what}：换完就有声音`);
      const opened = contexts.length;
      pass(30_000);
      audio.unlock();
      pass(30_000);
      assert.equal(contexts.length, opened, `${what}：好的不再换`);
      audio.close();
    };
    // The first context after a page load may be the silent one: what it says is not taken
    // for the rule, so a good one after it is tried again once, not three times.
    const first = new GameAudio();
    first.unlock();
    contexts.at(-1)!.baseLatency = 0.02;
    pass(30_000);
    first.close();
    const good = new GameAudio();
    good.unlock();
    pass(30_000);
    const opened = contexts.length;
    assert.equal(contexts.at(-2)!.state, 'closed');
    assert.equal(
      contexts.at(-3)!.baseLatency,
      0.02,
      '第一个不作准：只多试一次',
    );
    good.close();
    good.unlock();
    pass(30_000);
    assert.equal(contexts.length, opened + 1);
    // One a browser holds back until a tap is left for that tap.
    good.close();
    good.unlock();
    contexts.at(-1)!.state = 'suspended';
    pass(30_000);
    assert.equal(contexts.length, opened + 2, '等点击的不换');
    contexts.at(-1)!.state = 'running';
    good.unlock();
    pass(30_000);
    assert.equal(contexts.length, opened + 2, '正常打开的不换');
    good.close();
    heals('时钟不走', () => {});
    heals('静音替身', (c) => {
      c.baseLatency = 0.02;
      c.currentTime++;
    });
    heals('设备报错', (c) => {
      const asked = c.resumes;
      c.onerror!();
      c.state = 'suspended';
      c.onstatechange!();
      assert.equal(c.resumes, asked, '报错的不再叫它恢复');
      c.state = 'running';
      sources.length = 0;
    });
    // A headset changes the latency for good: a few tries, then it is believed.
    const headset = new GameAudio();
    headset.unlock();
    const before = contexts.length;
    const plug = () => contexts.forEach((c) => (c.baseLatency = 0.03));
    for (let i = 0; i < 480; i++) {
      plug();
      pass(250);
    }
    assert.equal(contexts.length - before, 3, '换了耳机：试三次就认');
    // Safari's latency follows the sample rate, and there a new context waits for a tap.
    const known = contexts.length;
    headset.close();
    headset.unlock();
    contexts.at(-1)!.sampleRate = 44100;
    contexts.at(-1)!.baseLatency = 0.04;
    pass(30_000);
    assert.equal(contexts.length, known + 1, '采样率也变了：是换了设备，不换');
    headset.close();
    // Closing stops the looking.
    const left = new GameAudio();
    left.unlock();
    left.close();
    const closed = contexts.length;
    pass(30_000);
    assert.equal(contexts.length, closed, '离开后不再打开');
  } finally {
    mock.timers.reset();
  }
  console.log('✓ 打开时设备没接上的音频，几秒内自己换新的');

  // The player's music or audiobook keeps playing: the page's audio session mixes, and
  // nothing goes through the system voice, which iOS lets pause other apps.
  const session = { type: 'auto' },
    spoken: unknown[] = [];
  const speech = {
    getVoices: () => [{ lang: 'zh-CN' }],
    speak: (utterance: unknown) => spoken.push(utterance),
    cancel() {},
  };
  Object.defineProperty(globalThis, 'navigator', {
    value: { audioSession: session },
    configurable: true,
  });
  Object.assign(globalThis, {
    speechSynthesis: speech,
    SpeechSynthesisUtterance: class {},
  });
  try {
    const mixing = new GameAudio();
    mixing.unlock();
    assert.equal(session.type, 'ambient', '音效与后台音乐混音，不打断它');
    for (const kind of ['capture', 'check', 'mate'] as const) mixing.play(kind);
    mixing.silence();
    mixing.close();
    assert.equal(spoken.length, 0, '不用系统语音，免得暂停后台音频');
  } finally {
    Reflect.deleteProperty(globalThis, 'speechSynthesis');
    Reflect.deleteProperty(globalThis, 'SpeechSynthesisUtterance');
  }
  console.log('✓ 不打断后台音乐与有声书');

  // 「吃」 and 「将军」 are recordings played at the landing, through Web Audio like everything else.
  Object.defineProperty(globalThis, 'location', {
    value: { origin: 'https://chuhan.test' },
    configurable: true,
  });
  const fetched: string[] = [],
    originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: URL) => {
    fetched.push(url.pathname);
    return { ok: true, arrayBuffer: async () => url.pathname };
  }) as unknown as typeof fetch;
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  try {
    const caller = new GameAudio();
    caller.unlock();
    await settle();
    assert(fetched.includes('/sounds/calls/capture.mp3'), '解锁时预载「吃」');
    assert(fetched.includes('/sounds/calls/check.mp3'), '解锁时预载「将军」');
    const call = (url: string) =>
      sources.filter((_, i) => nodes[i].buffer?.url === url);
    sources.length = nodes.length = 0;
    caller.play('capture', 0.3);
    await settle();
    const eat = call('/sounds/calls/capture.mp3');
    assert.equal(eat.length, 1, '吃子喊一声「吃」');
    near(eat[0].start, 10.3);
    sources.length = nodes.length = 0;
    caller.play('move', 0.3);
    caller.play('check', 0.48);
    await settle();
    assert.equal(call('/sounds/calls/capture.mp3').length, 0);
    const check = call('/sounds/calls/check.mp3');
    assert.equal(check.length, 1, '将军喊一声「将军」');
    near(check[0].start, 10.48);
    // A capture that checks calls only 「将军」, as the system voice used to.
    sources.length = nodes.length = 0;
    caller.play('capture', 0.3);
    caller.play('check', 0.48);
    await settle();
    const both = [
      ...call('/sounds/calls/capture.mp3'),
      ...call('/sounds/calls/check.mp3'),
    ].filter((source) => source.start >= 0 && !source.stops.length);
    assert.equal(both.length, 1);
    near(both[0].start, 10.48);
    sources.length = nodes.length = 0;
    const greeting = '/sounds/phrases/zh-greet.mp3';
    caller.clip(greeting);
    caller.silence();
    await settle();
    assert.equal(call(greeting).length, 0, '离开时仍在加载的语音不能迟到');
    caller.clip(greeting);
    await settle();
    assert.equal(call(greeting).length, 1, '下一局仍可使用已加载的语音');
    caller.close();
  } finally {
    globalThis.fetch = originalFetch;
    Reflect.deleteProperty(globalThis, 'location');
  }
  console.log('✓ 吃子、将军时在落地那一刻喊出录好的「吃」「将军」');
} finally {
  globalThis.AudioContext = original;
}
