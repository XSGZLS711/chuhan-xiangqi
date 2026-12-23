import type { SoundKind } from './presentation';
import {
  DEAL,
  dealDelay,
  moveStyle,
  pieceMotion,
  type MoveStyle,
} from './motion';
import { initialBoard, type Board } from './xiangqi';

/** Delay to impact, in seconds. Follow-up feedback comes after the landing. */
export function soundDelay(
  sounds: SoundKind[],
  index: number,
  reducedMotion = typeof matchMedia !== 'undefined' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches,
  style: MoveStyle = 'glide',
): number {
  const moving = sounds[0] === 'move' || sounds[0] === 'capture';
  if (!moving) return 0;
  const landing = reducedMotion
    ? 0
    : pieceMotion(sounds[0] === 'capture', style).landMs / 1000;
  return landing + (index ? 0.18 : 0);
}

/** Where on the stereo stage a move lands: the destination's file as the player sees
 * it, kept inside the middle half so neither ear is left alone with it.
 */
export function soundPan(square: number | null | undefined, flipped = false) {
  if (square === null || square === undefined) return 0;
  const file = (flipped ? 89 - square : square) % 9;
  return +(((file - 4) / 4) * 0.45).toFixed(3);
}

/** A move's feedback, each sound timed to the landing, placed where the piece lands and
 * carrying how it travelled: [kind, delay, pan, style] for GameAudio.play. */
export function feedbackSounds(
  sounds: SoundKind[],
  move: { before: Board; from: number; to: number } | null | undefined,
  flipped = false,
): [SoundKind, number, number, MoveStyle][] {
  const style = move ? moveStyle(move.before, move.from, move.to) : 'glide',
    pan = soundPan(move?.to, flipped);
  return sounds.map((kind, index) => [
    kind,
    soundDelay(sounds, index, undefined, style),
    pan,
    style,
  ]);
}

/** Phones that can buzz feel the same beats the ear hears (Android; iOS has no API). */
const HAPTICS: Partial<Record<SoundKind, number | number[]>> = {
  move: 10,
  capture: [16, 45, 24],
  check: [12, 70, 12],
  mate: [28, 60, 70],
  result: 20,
};
/** How much of each sound reaches the room: a knock stays close, the end rings out. */
const ROOM: Record<SoundKind, number> = {
  select: 0.05,
  deal: 0.1,
  pattern: 0.38,
  move: 0.12,
  capture: 0.2,
  undo: 0.18,
  check: 0.32,
  mate: 0.5,
  result: 0.42,
};

/** The five-note scale on G, two octaves and a step: the strings a glissando sweeps. */
const PENTATONIC = [
  196, 220, 246.94, 293.66, 329.63, 392, 440, 493.88, 587.33, 659.25, 783.99,
];

/** Every voice runs through one small wooden room (a generated impulse, no file) and a
 * gentle limiter, so stacked sounds blend instead of clipping on loud phone speakers.
 *
 * The impulse is over a hundred thousand samples, and a convolver given it works out its
 * transforms there and then: tens of milliseconds on a phone, which the first sound of a
 * game (the deal) used to spend in the middle of its own animation. So the samples are
 * computed a slice at a time and handed over (`ready`) when the page has a quiet moment;
 * until then the sounds play without the room. The work stops once `wanted` says no
 * (the table was left).
 */
function roomImpulse(
  c: BaseAudioContext,
  wanted: () => boolean,
  ready: (impulse: AudioBuffer) => void,
) {
  const seconds = 1.2,
    length = Math.ceil(c.sampleRate * seconds),
    impulse = c.createBuffer(2, length, c.sampleRate);
  // Fixed seeds keep the room the same on every load; each ear hears its own walls.
  const walls = [0, 1].map((channel) => ({
    data: impulse.getChannelData(channel),
    period: 211 + channel * 37,
    seed: 7 + channel * 101,
    low: 0,
  }));
  let from = 0;
  const slice = () => {
    if (!wanted()) return;
    const to = Math.min(length, from + 4096);
    for (const wall of walls)
      for (let i = from; i < to; i++) {
        const t = i / c.sampleRate;
        wall.seed = (wall.seed * 16807) % 2147483647;
        // Wood and paper swallow the highs first: a one-pole low-pass that closes as it
        // decays.
        const warmth = 0.55 - 0.4 * Math.min(1, t / seconds);
        wall.low += ((wall.seed / 2147483647) * 2 - 1 - wall.low) * warmth;
        const early = t < 0.035 && i % wall.period < 3 ? 0.6 : 0;
        wall.data[i] =
          (wall.low + early) * Math.exp(-t * 5.2) * Math.min(1, t * 400);
      }
    from = to;
    if (from < length) setTimeout(slice, 0);
    else quiet(() => wanted() && ready(impulse));
  };
  slice();
}
/** Runs `work` (tens of milliseconds) when no frame is waiting on the page, or after a few
 * seconds whatever is going on. Safari has no idle callback: it runs after a pause. */
function quiet(work: () => void) {
  if (typeof requestIdleCallback !== 'function') {
    setTimeout(work, 600);
    return;
  }
  const until = Date.now() + 4000;
  const wait = (deadline: IdleDeadline) => {
    if (deadline.timeRemaining() >= 30 || Date.now() >= until) work();
    else
      requestIdleCallback(wait, { timeout: Math.max(1, until - Date.now()) });
  };
  requestIdleCallback(wait, { timeout: 4000 });
}
/** What can bring an interrupted context back without a tap. */
const WAKE_EVENTS = ['pageshow', 'focus', 'online'];
/** How often a context just asked to run is looked at, and how many looks a doubtful one
 * gets before it is replaced (2.5 s: a slow phone or a Bluetooth headset opens within that).
 * Doubled for each replacement in a row, up to 20 s. */
const LOOK_MS = 250,
  LOOKS = 10,
  LOOKS_MAX = 80;
/** The last context that opened as it should, on any screen of the page. `sure` once two in a
 * row agree: the first after a page load may be the one that did not reach the device. */
let usual: { baseLatency: number; sampleRate: number; sure: boolean } | null =
  null;
const hidden = () =>
  typeof document !== 'undefined' && document.visibilityState === 'hidden';

/** A recorded wooden knock (CC0, see public/sounds/SOURCE.md) with synthesized
 * air, drum and woodblock around it; the synthesized knock stands in until the
 * recording has loaded. Nothing plays before a tap unlocks audio.
 */
export const MOVE_SAMPLE_URL = '/sounds/move.mp3';
/** The called 「吃」 and 「将军」 (recorded, see public/sounds/SOURCE.md), timed to the landing. */
export const CALL_URLS: Partial<Record<SoundKind, string>> = {
  capture: '/sounds/calls/capture.mp3',
  check: '/sounds/calls/check.mp3',
};
export class GameAudio {
  private context: AudioContext | null = null;
  private active = new Set<AudioScheduledSourceNode>();
  private knock: { buffer: AudioBuffer; offset: number } | null = null;
  private loading = false;
  private bus: { dry: AudioNode; wet: AudioNode | null } | null = null;
  private buzz = new Set<ReturnType<typeof setTimeout>>();
  private clips = new Map<string, Promise<AudioBuffer>>();
  private talking: AudioBufferSourceNode | null = null;
  private phrases = 0;
  private calling: AudioBufferSourceNode | null = null;
  private calls = 0;
  private listening = false;
  private checking: ReturnType<typeof setTimeout> | null = null;
  private patience = LOOKS;
  /** Whether this context was found to have opened as it should. */
  private sound = false;
  /** The context whose device reported an error: it is replaced, never resumed. */
  private failed: AudioContext | null = null;
  private wake = () => this.revive();
  unlock(): void {
    // Our sounds play over the player's music or audiobook instead of pausing it
    // (Audio Session API, Safari 17+; elsewhere Web Audio already mixes).
    const session =
      typeof navigator === 'undefined'
        ? undefined
        : (navigator as { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== 'ambient') session.type = 'ambient';
    try {
      this.start();
    } catch {
      /* Browsers without Web Audio keep the game silent. */
    }
  }
  private start() {
    const c = (this.context ??= this.open());
    if (this.failed !== c) void c.resume().catch(() => {});
    this.load(c);
    // The room is built now, well before the first sound needs it.
    this.output(c);
    this.check(c);
  }
  /** A device that refuses for a moment while a context opens leaves that context silent for
   * good: Chrome gives it a silent stand-in, whose clock runs and whose state says `running`,
   * and only a new context reaches the device again. So a level could be mute from its first
   * tap until the player left it. No property says so outright. What gives it away is an
   * `error`, a clock that never starts, or a `baseLatency` unlike the last context's (the
   * stand-in has its own) at the same sample rate. Such a context is replaced after a moment;
   * a headset can change the latency too, so if new ones still have it, it is believed. */
  private check(c: AudioContext) {
    if (this.checking !== null) return;
    const from = c.currentTime;
    let looks = 0;
    const look = () => {
      this.checking = null;
      // A page in the background is looked at again after the next tap.
      if (this.context !== c || hidden()) return;
      if (this.failed !== c) {
        const moving = c.currentTime !== from;
        // Interrupted, or waiting for a tap: `revive` and `unlock` see to those.
        if (!moving && c.state !== 'running') return;
        const { baseLatency, sampleRate } = c;
        const strange =
          !this.sound &&
          usual?.sampleRate === sampleRate &&
          usual.baseLatency !== baseLatency &&
          this.patience < (usual.sure ? LOOKS_MAX : LOOKS * 2);
        if (moving && !strange) {
          if (!this.sound)
            usual = {
              baseLatency,
              sampleRate,
              sure: usual?.baseLatency === baseLatency,
            };
          this.sound = true;
          this.patience = LOOKS;
          return;
        }
        // It may be sounding after all: let it finish.
        if (moving && this.active.size) return again();
      }
      if (++looks < this.patience) return again();
      this.patience = Math.min(this.patience * 2, LOOKS_MAX);
      this.drop();
      try {
        this.start();
      } catch {}
    };
    const again = () => {
      this.checking = setTimeout(look, LOOK_MS);
    };
    again();
  }
  /** A phone call, another app's sound, a headset or a long sleep interrupts the context,
   * and nothing used to wake it but the player's next tap on the table: the other side's
   * moves fell silent meanwhile, and the sound came back by itself some moves later. Now
   * it is asked to run again as soon as it stops, and whenever the page comes back. */
  private open() {
    const c = new AudioContext();
    c.onstatechange = () => {
      if (this.context === c) this.revive();
    };
    // Resumed at once, it would settle on the silent stand-in; a new one waits a moment.
    c.addEventListener('error', () => {
      if (this.context !== c) return;
      this.failed = c;
      this.check(c);
    });
    if (!this.listening && typeof document !== 'undefined') {
      this.listening = true;
      for (const type of WAKE_EVENTS) addEventListener(type, this.wake);
      document.addEventListener('visibilitychange', this.wake);
    }
    return c;
  }
  /** Asks a context that has stopped to run again. A browser may refuse without a tap;
   * the next tap on the table still unlocks it. */
  private revive() {
    const c = this.context;
    if (!c || c.state === 'running' || c.state === 'closed' || hidden()) return;
    if (this.failed === c) return this.check(c);
    void c.resume().catch(() => {});
  }
  /** The context, if it can sound now. One that has stopped is asked to run, and this
   * sound is left out: scheduled on a stopped clock it would play late, whenever the
   * context came back. */
  private live(): AudioContext | null {
    const c = this.context;
    if (c?.state === 'running' && this.failed !== c) return c;
    this.revive();
    return null;
  }
  silence(): void {
    for (const source of this.active) {
      try {
        source.stop();
      } catch {}
    }
    this.active.clear();
    for (const timer of this.buzz) clearTimeout(timer);
    this.buzz.clear();
    this.calls++;
    this.calling = null;
    this.phrases++;
    this.talking = null;
  }
  private load(c: AudioContext) {
    if (this.loading || typeof location === 'undefined') return;
    this.loading = true;
    for (const url of Object.values(CALL_URLS))
      void this.buffer(c, url).catch(() => {});
    void fetch(new URL(MOVE_SAMPLE_URL, location.origin))
      .then((response) =>
        response.ok
          ? response.arrayBuffer()
          : Promise.reject(new Error(response.statusText)),
      )
      .then((data) => c.decodeAudioData(data))
      .then((buffer) => {
        // Encoders pad the start; begin 3 ms before the actual impact.
        const samples = buffer.getChannelData(0);
        let peak = 0;
        for (const v of samples) peak = Math.max(peak, Math.abs(v));
        const onset = samples.findIndex((v) => Math.abs(v) > peak * 0.1);
        this.knock = {
          buffer,
          offset: Math.max(0, onset / buffer.sampleRate - 0.003),
        };
      })
      .catch(() => {
        this.loading = false;
      });
  }
  /** A short recording, fetched once and kept. */
  private buffer(c: AudioContext, url: string): Promise<AudioBuffer> {
    let loaded = this.clips.get(url);
    if (!loaded) {
      loaded = fetch(new URL(url, location.origin))
        .then((response) =>
          response.ok
            ? response.arrayBuffer()
            : Promise.reject(new Error(response.statusText)),
        )
        .then((data) => c.decodeAudioData(data));
      this.clips.set(url, loaded);
      loaded.catch(() => this.clips.delete(url));
    }
    return loaded;
  }
  /** Plays a short recording (a quick phrase), fetched once and kept; a new one cuts off the
   * one before. Before a tap has unlocked audio nothing plays. */
  clip(url: string, pan = 0): void {
    const c = this.live();
    if (!c || typeof location === 'undefined') return;
    const phrase = ++this.phrases;
    void this.buffer(c, url)
      .then((buffer) => {
        if (
          phrase !== this.phrases ||
          this.context !== c ||
          c.state !== 'running'
        )
          return;
        try {
          this.talking?.stop();
        } catch {}
        const source = c.createBufferSource(),
          // A voice stays close: the select click sends the least to the room.
          out = this.voice(c, 'select', pan, c.currentTime + buffer.duration);
        source.buffer = buffer;
        source.connect(out);
        this.talking = source;
        this.track(source);
        source.start();
      })
      .catch(() => {});
  }
  /** Calls 「吃」 or 「将军」 as the piece lands, `delay` seconds from now; a later call (the check
   * of a capture that checks) takes the place of one still waiting. A call whose recording is
   * not in yet is left out rather than heard late. */
  private call(c: AudioContext, kind: SoundKind, delay: number, pan: number) {
    const url = CALL_URLS[kind];
    if (!url || typeof location === 'undefined') return;
    const at = c.currentTime + delay,
      turn = ++this.calls;
    try {
      this.calling?.stop();
    } catch {}
    this.calling = null;
    void this.buffer(c, url)
      .then((buffer) => {
        if (turn !== this.calls || this.context !== c || c.state !== 'running')
          return;
        if (c.currentTime > at + 0.1) return;
        try {
          this.calling?.stop();
        } catch {}
        const source = c.createBufferSource(),
          out = this.voice(c, 'select', pan, at + buffer.duration);
        source.buffer = buffer;
        source.connect(out);
        this.calling = source;
        this.track(source);
        source.start(Math.max(at, c.currentTime));
      })
      .catch(() => {});
  }
  /** Lets go of the context, for good or to open another. */
  private drop() {
    this.silence();
    if (this.context) void this.context.close().catch(() => {});
    this.context = null;
    this.failed = null;
    this.sound = false;
    this.bus = null;
  }
  close(): void {
    this.drop();
    if (this.checking !== null) clearTimeout(this.checking);
    this.checking = null;
    if (this.listening) {
      this.listening = false;
      for (const type of WAKE_EVENTS) removeEventListener(type, this.wake);
      document.removeEventListener('visibilitychange', this.wake);
    }
  }
  private output(c: AudioContext) {
    if (this.bus) return this.bus;
    let out: AudioNode = c.destination;
    if (typeof c.createDynamicsCompressor === 'function') {
      const limiter = c.createDynamicsCompressor();
      limiter.threshold.value = -9;
      limiter.knee.value = 8;
      limiter.ratio.value = 5;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.2;
      limiter.connect(out);
      out = limiter;
    }
    const dry = c.createGain();
    dry.connect(out);
    let wet: AudioNode | null = null;
    if (typeof c.createConvolver === 'function') {
      const room = c.createConvolver(),
        level = c.createGain();
      roomImpulse(
        c,
        () => this.context === c,
        (impulse) => (room.buffer = impulse),
      );
      level.gain.value = 0.9;
      room.connect(level);
      level.connect(out);
      wet = room;
    }
    return (this.bus = { dry, wet });
  }
  /** One sound's channel strip: placed left or right, with a send to the room. */
  private voice(c: AudioContext, kind: SoundKind, pan: number, until: number) {
    const bus = this.output(c),
      input = c.createGain(),
      nodes: AudioNode[] = [input];
    let tail: AudioNode = input;
    if (pan && typeof c.createStereoPanner === 'function') {
      const panner = c.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      input.connect(panner);
      nodes.push(panner);
      tail = panner;
    }
    tail.connect(bus.dry);
    if (bus.wet) {
      const send = c.createGain();
      send.gain.value = ROOM[kind];
      tail.connect(send);
      send.connect(bus.wet);
      nodes.push(send);
    }
    // Leave the strip up until the room has rung out, then take it down.
    setTimeout(
      () => nodes.forEach((node) => node.disconnect()),
      (until - c.currentTime + 1.5) * 1000,
    );
    return input;
  }
  private haptic(kind: SoundKind, delay: number) {
    const pattern = HAPTICS[kind];
    if (
      pattern === undefined ||
      typeof navigator === 'undefined' ||
      typeof navigator.vibrate !== 'function'
    )
      return;
    const timer = setTimeout(() => {
      this.buzz.delete(timer);
      try {
        navigator.vibrate(pattern);
      } catch {}
    }, delay * 1000);
    this.buzz.add(timer);
  }
  private track(source: AudioScheduledSourceNode) {
    this.active.add(source);
    source.onended = () => {
      this.active.delete(source);
      source.disconnect();
    };
  }
  /** `pan` places the sound from -1 (left) to 1 (right); see soundPan. `style` is how
   * the piece travelled (lib/motion.ts), which adds its flight to the knock. */
  play(kind: SoundKind, delay = 0, pan = 0, style: MoveStyle = 'glide'): void {
    const c = this.live();
    if (!c) return;
    this.haptic(kind, delay);
    this.call(c, kind, delay, pan);
    const motion = pieceMotion(kind === 'capture', style);
    // Sounds of the flight start this long before the landing, when the move began.
    const flight = Math.min(delay, motion.landMs / 1000);
    // Capture's air leads into impact; `delay` always denotes the landing.
    const lead =
      kind === 'capture'
        ? Math.min(style === 'glide' ? 0.15 : 0.4, delay)
        : kind === 'move' && style !== 'glide'
          ? flight
          : 0;
    const start = c.currentTime + delay - lead;
    const out = this.voice(c, kind, pan, start + 2.4);
    const tone = (
      frequency: number,
      duration: number,
      volume: number,
      at = 0,
      endFrequency = frequency,
      decayAt = duration,
    ) => {
      const oscillator = c.createOscillator(),
        gain = c.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, start + at);
      oscillator.frequency.exponentialRampToValueAtTime(
        endFrequency,
        start + at + duration,
      );
      gain.gain.setValueAtTime(0.001, start + at);
      gain.gain.exponentialRampToValueAtTime(volume, start + at + 0.008);
      gain.gain.exponentialRampToValueAtTime(
        volume * 0.1,
        start + at + decayAt,
      );
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + duration);
      oscillator.connect(gain);
      gain.connect(out);
      this.track(oscillator);
      oscillator.start(start + at);
      oscillator.stop(start + at + duration + 0.02);
      oscillator.addEventListener('ended', () => gain.disconnect(), {
        once: true,
      });
    };
    // No two real moves sound the same: vary force and pitch a little.
    const recorded = (at: number, volume: number, rate: number) => {
      const knock = this.knock!,
        source = c.createBufferSource(),
        gain = c.createGain();
      source.buffer = knock.buffer;
      source.playbackRate.value = rate * (0.97 + Math.random() * 0.06);
      gain.gain.value = volume * (0.88 + Math.random() * 0.12);
      source.connect(gain);
      gain.connect(out);
      this.track(source);
      source.start(start + at, knock.offset);
      source.addEventListener('ended', () => gain.disconnect(), { once: true });
    };
    const noise = (
      frequency: number,
      endFrequency: number,
      duration: number,
      volume: number,
      at = 0,
      rise = false,
      decayAt = Math.min(0.1, duration * 0.8),
    ) => {
      const buffer = c.createBuffer(
        1,
        Math.ceil(c.sampleRate * duration),
        c.sampleRate,
      );
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++)
        samples[i] = Math.random() * 2 - 1;
      const source = c.createBufferSource(),
        filter = c.createBiquadFilter(),
        gain = c.createGain();
      source.buffer = buffer;
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(frequency, start + at);
      filter.frequency.exponentialRampToValueAtTime(
        endFrequency,
        start + at + duration,
      );
      filter.Q.value = 1.2;
      gain.gain.setValueAtTime(rise ? volume * 0.04 : volume, start + at);
      if (rise)
        gain.gain.exponentialRampToValueAtTime(
          volume,
          start + at + duration * 0.85,
        );
      else
        gain.gain.exponentialRampToValueAtTime(
          volume * 0.1,
          start + at + decayAt,
        );
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + duration);
      source.connect(filter);
      filter.connect(gain);
      gain.connect(out);
      this.track(source);
      source.start(start + at);
      source.stop(start + at + duration);
      source.addEventListener(
        'ended',
        () => {
          filter.disconnect();
          gain.disconnect();
        },
        { once: true },
      );
    };
    // A plucked silk string, after the guqin: a bright attack that bends onto pitch, with
    // overtones that die first, so the note thins into its fundamental as it rings.
    const pluck = (
      frequency: number,
      at: number,
      volume: number,
      ring = 1.6,
    ) => {
      [1, 2, 3, 4.02].forEach((partial, i) =>
        tone(
          frequency * partial * 1.005,
          ring / (1 + i * 0.9),
          volume / (1 + i * 1.6),
          at,
          frequency * partial,
          0.12 / (1 + i),
        ),
      );
      noise(frequency * 6, frequency * 4, 0.04, volume * 2.2, at, false, 0.02);
    };
    // A war drum: a skin struck hard, its pitch falling as it rings, with the slap on top.
    const taiko = (at: number, volume: number) => {
      tone(150, 0.55, 0.26 * volume, at, 50, 0.14);
      tone(240, 0.14, 0.07 * volume, at, 110, 0.05);
      noise(220, 90, 0.1, 0.7 * volume, at, false, 0.05);
    };
    // A guzheng glissando: a finger sweeping the pentatonic strings in one breath.
    const sweep = (at: number, up: boolean, volume: number) =>
      (up ? PENTATONIC : [...PENTATONIC].reverse()).forEach((frequency, i) =>
        pluck(frequency, at + i * 0.032, volume * (0.7 + 0.03 * i), 1.2),
      );
    // The sound of the flight, ending at the landing: a rising rush of air.
    const rush = (low: number, high: number, volume: number) => {
      if (flight > 0.05) noise(low, high, flight, volume, lead - flight, true);
    };
    // The horse's leg touches the board halfway through its 日.
    const hoof = () => {
      const leg = lead - (motion.landMs - motion.slideMs / 2) / 1000;
      if (style === 'gallop' && this.knock && leg >= 0)
        recorded(leg, 0.45, 1.2);
    };
    // A loaded brush dragged across paper.
    const swish = (at: number, length: number, volume: number) =>
      noise(1100, 5200, length, volume, at, true);
    // The table under the board: a short, deep thud that gives every move its weight.
    const thump = (at: number, volume: number, frequency = 72) => {
      tone(frequency, 0.22, volume, at, frequency * 0.62, 0.06);
      noise(180, 90, 0.07, volume * 2.2, at, false, 0.03);
    };
    // The crack of hard wood on hard wood: a bright transient a few milliseconds long.
    const crack = (at: number, volume: number) =>
      noise(6200, 5200, 0.025, volume, at, false, 0.008);
    // The taken piece knocked off the board, bouncing away on the table.
    const clatter = (at: number, volume: number) =>
      [0.11, 0.2, 0.27, 0.32].forEach((step, i) => {
        const level = volume * (1 - i * 0.22);
        if (this.knock) recorded(at + step, level * 0.5, 1.45 + i * 0.12);
        else {
          tone(760 + i * 90, 0.05, level * 0.05, at + step, 700 + i * 80, 0.02);
          noise(3400, 3000, 0.03, level * 0.4, at + step, false, 0.015);
        }
      });
    // Opera percussion, the sound of a decisive moment on a Chinese stage. The big gong
    // (大锣) is struck and its pitch sags as it rings; the small gong (小锣) rises; the
    // cymbals (铙钹) splash. 仓 is the big gong and the cymbals struck together.
    const gong = (at: number, volume: number, frequency = 210) => {
      [
        [1, 1],
        [1.52, 0.7],
        [2.03, 0.55],
        [2.47, 0.35],
        [3.01, 0.25],
        [3.63, 0.16],
      ].forEach(([ratio, level], i) =>
        tone(
          frequency * ratio * 1.04,
          2.4 / (1 + i * 0.45),
          volume * level * 0.1,
          at,
          frequency * ratio * 0.86,
          0.08,
        ),
      );
      noise(900, 500, 0.12, volume * 0.5, at, false, 0.05);
    };
    const smallGong = (at: number, volume: number) =>
      [
        [1, 1],
        [2.13, 0.45],
        [3.31, 0.2],
      ].forEach(([ratio, level]) =>
        tone(680 * ratio, 0.6, volume * level * 0.06, at, 780 * ratio, 0.05),
      );
    const cymbal = (at: number, volume: number, length = 0.9) => {
      noise(8200, 6800, length, volume * 0.55, at, false, 0.12);
      noise(4200, 3800, length * 0.6, volume * 0.35, at, false, 0.08);
    };
    const cang = (at: number, volume: number) => {
      gong(at, volume);
      cymbal(at, volume);
      crack(at, volume * 0.6);
    };
    // Levels follow recordings of a wooden set: about half the energy in the
    // body below 300 Hz, a third in the 3–8 kHz click, the rest in the wood.
    switch (kind) {
      case 'pattern':
        // An opening named: one stroke of the brush and a bright 台 of the small gong.
        swish(0, 0.16, 0.1);
        smallGong(0.08, 0.9);
        cymbal(0.08, 0.18, 0.35);
        break;
      case 'select':
        // The fingertip lifts a piece: felt brushing wood, a faint high tick.
        noise(5200, 4600, 0.035, 0.26, 0, false, 0.018);
        tone(1320, 0.05, 0.02, 0, 1480, 0.02);
        break;
      case 'deal':
        // The set laid out: one light knock for each piece as it lies down.
        initialBoard().forEach((piece, square) => {
          if (!piece) return;
          const at =
            (dealDelay(square) + DEAL.durationMs * DEAL.knockAt) / 1000;
          if (this.knock) recorded(at, 0.1, 1.18 + (square % 9) * 0.015);
          else {
            tone(560 + (square % 9) * 12, 0.06, 0.018, at, 520, 0.03);
            noise(3600, 3300, 0.03, 0.18, at, false, 0.02);
          }
        });
        break;
      case 'move':
        if (style === 'charge') rush(300, 1900, 0.2);
        hoof();
        // Every move lands with the table's weight under it and the crack of the wood.
        thump(lead, style === 'charge' ? 0.3 : 0.2);
        crack(lead, 0.35);
        if (this.knock) {
          recorded(lead, 1, style === 'charge' ? 0.9 : 1);
          break;
        }
        // 咚: the piece meets the board; 嗒: it settles 55 ms later.
        tone(221, 0.25, 0.08, lead, 205, 0.1);
        tone(63, 0.12, 0.06, lead, 55, 0.05);
        tone(582, 0.14, 0.05, lead, 540, 0.08);
        noise(1700, 1500, 0.08, 0.8, lead, false, 0.055);
        noise(3700, 3400, 0.05, 0.7, lead, false, 0.035);
        tone(225, 0.19, 0.04, lead + 0.055, 210, 0.08);
        noise(3900, 3600, 0.04, 0.24, lead + 0.055, false, 0.025);
        break;
      case 'capture':
        // 呼—啪: air rushes in, the piece is slammed down on the other, the table booms,
        // and the taken piece is knocked off and clatters away; 「吃」 is called (see `call`).
        if (style === 'leap') {
          // The cannon's flight: air rising to the top of the arc and falling onto the
          // target, then the blast of its landing.
          if (lead) {
            noise(500, 2600, lead * 0.55, 0.22, 0, true);
            noise(2600, 700, lead * 0.45, 0.26, lead * 0.55, true);
          }
          tone(58, 0.7, 0.24, lead, 34, 0.2);
          noise(260, 80, 0.4, 0.55, lead, false, 0.12);
        } else if (style === 'charge') rush(300, 2400, 0.3);
        else if (lead) noise(900, 4000, lead, 0.4, 0, true);
        hoof();
        if (this.knock) {
          // The same wood struck twice as one, harder and lower: a slam, not a tap.
          recorded(lead, 0.85, 0.84);
          recorded(lead + 0.008, 0.6, 0.9);
          tone(120, 0.22, 0.12, lead, 80, 0.08);
        } else {
          tone(248, 0.33, 0.15, lead, 110, 0.1);
          tone(501, 0.18, 0.09, lead, 380, 0.09);
          noise(2000, 1700, 0.08, 0.6, lead, false, 0.06);
        }
        noise(4800, 4000, 0.11, this.knock ? 0.45 : 0.65, lead, false, 0.07);
        thump(lead, style === 'leap' ? 0.5 : 0.36, 58);
        crack(lead, 0.6);
        clatter(lead, 1);
        break;
      case 'undo':
        // Time drawn backwards: a breath sucked in, and the piece lifting off the board.
        noise(700, 2600, 0.16, 0.14, 0, true);
        tone(260, 0.1, 0.05, 0.1, 380);
        break;
      case 'check':
        // 冬—仓!: the drum, then the big gong and cymbals as one, and a called 「将军」.
        taiko(0, 1.5);
        cang(0.03, 1.6);
        tone(118, 0.5, 0.18, 0.03, 70, 0.22);
        break;
      case 'mate':
        // 冬冬冬 仓 才 仓——: a drum roll, the gong and cymbals, the cymbals alone, and the
        // last 仓 struck lower and left to ring over a deep drum as the general falls.
        taiko(0, 0.8);
        taiko(0.1, 0.9);
        taiko(0.18, 1);
        cang(0.3, 1.4);
        cymbal(0.6, 0.7, 0.6);
        cang(0.86, 1.7);
        gong(0.86, 0.9, 150);
        noise(140, 90, 0.1, 0.3, 0.76, true);
        tone(62, 1.9, 0.26, 0.86, 40, 1.2);
        tone(93, 1.3, 0.1, 0.86, 50, 0.8);
        break;
      case 'result':
        // The strings swept upwards, then the tonic struck in three octaves over a drum
        // and the big gong.
        sweep(0, true, 0.05);
        taiko(0.36, 0.7);
        gong(0.36, 0.6);
        pluck(392, 0.36, 0.07, 2);
        pluck(783.99, 0.36, 0.045, 2);
        pluck(196, 0.36, 0.07, 2.6);
        pluck(98, 0.36, 0.05, 2.6);
        break;
    }
  }
}
