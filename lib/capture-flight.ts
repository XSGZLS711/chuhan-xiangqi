/**
 * The flight of a taken piece to its captor's tray: knocked off its square (a covered one
 * first jumps up and turns over to show what it was), it follows one smooth arc, turning
 * over once slowly while the axis it turns on wanders, lands on its rim in the tray and
 * settles like a coin. Pure: the frames are worked out here and drawn by
 * components/capture-flight.ts with the Web Animations API.
 *
 * The orientation is a quaternion per frame, so the lighting of both faces follows the
 * way each one really faces; the light comes from the upper left.
 */
export type FlightMaterial = 'wood' | 'jade' | 'ink';
export type FlightFrame = {
  offset: number;
  transform?: string;
  opacity?: number;
};
type Quaternion = readonly [number, number, number, number];
type Vector = readonly [number, number, number];

/** Seconds of each part: the covered piece's jump and turn, its pause, the arc and the
 * coin settling in the tray. */
export const FLIGHT_TIMING = {
  reveal: 0.22,
  hold: 0.14,
  tip: 0.05,
  fly: 1,
  settle: 0.55,
} as const;
const FPS = 40;
/** How high the arc goes, as extra scale: 1 + HEIGHT / 2 at the top. */
const HEIGHT = 0.62;
/** Degrees turned over in the air; the last few are lost as the rim lands. */
const TURN = 345;

// How each material takes the light: shine sharpness, its strength and how dark the face
// gets turned away from the light (wood is matt, jade glows softly, lacquer gleams).
const MATERIAL: Record<
  FlightMaterial,
  { p: number; gain: number; dark: number }
> = {
  wood: { p: 6, gain: 0.42, dark: 0.5 },
  jade: { p: 18, gain: 0.75, dark: 0.32 },
  ink: { p: 48, gain: 1, dark: 0.62 },
};

function normal(v: Vector): Vector {
  const n = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / n, v[1] / n, v[2] / n];
}
const LIGHT = normal([-0.35, -0.55, 0.76]);
const HALF = normal([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function multiply(a: Quaternion, b: Quaternion): Quaternion {
  const [w1, x1, y1, z1] = a,
    [w2, x2, y2, z2] = b;
  return [
    w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
    w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
    w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
    w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
  ];
}
function around(axis: Vector, degrees: number): Quaternion {
  const [x, y, z] = normal(axis);
  const h = (degrees * Math.PI) / 360;
  const s = Math.sin(h);
  return [Math.cos(h), s * x, s * y, s * z];
}
function rotate(q: Quaternion, v: Vector): Vector {
  const r = multiply(multiply(q, [0, v[0], v[1], v[2]]), [
    q[0],
    -q[1],
    -q[2],
    -q[3],
  ]);
  return [r[1], r[2], r[3]];
}
const smooth = (u: number) => u * u * (3 - 2 * u);
const fixed = (n: number, digits: number) => +n.toFixed(digits);

type Sample = {
  t: number;
  x: number;
  y: number;
  z: number;
  scale: number;
  q: Quaternion;
};

/** Every frame of the flight from the square (0, 0) to the tray (dx, dy), in seconds. */
function samples(
  dx: number,
  dy: number,
  size: number,
  endScale: number,
  hidden: boolean,
): Sample[] {
  const length = Math.hypot(dx, dy) || 1;
  // The arc bows to one side, rightwards on the way up or down and upwards on the way
  // across, by about a seventh of its length.
  let nx = -dy / length,
    ny = dx / length;
  if (nx - ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  const bow = Math.min(length * 0.15, size * 0.8);
  const cx = dx / 2 + nx * bow,
    cy = dy / 2 + ny * bow;
  const ground = (p: number) => [
    2 * (1 - p) * p * cx + p * p * dx,
    2 * (1 - p) * p * cy + p * p * dy,
  ];
  // The piece tips over forwards, along the line it sets off on.
  const heading = (Math.atan2(cy, cx) * 180) / Math.PI + 90;
  const frames: Sample[] = [];
  let t = 0,
    lift = 0;
  if (hidden) {
    const { reveal, hold } = FLIGHT_TIMING;
    for (let i = 0; i <= reveal * FPS; i++) {
      const v = i / (reveal * FPS),
        e = 1 - (1 - v) ** 2.4;
      frames.push({
        t: v * reveal,
        x: 0,
        y: 0,
        z: 0.34 * e,
        scale: 1,
        q: multiply(
          around([0, 1, 0], 9 * Math.sin(Math.PI * v)),
          around([1, 0, 0], 180 + 180 * smooth(v)),
        ),
      });
    }
    for (let i = 1; i <= hold * FPS; i++) {
      const v = i / (hold * FPS);
      frames.push({
        t: reveal + v * hold,
        x: 0,
        y: 0,
        z: 0.34 + 0.03 * (1 - (1 - v) ** 2),
        scale: 1,
        q: around([1, 0.3, 0], 4 * Math.sin(Math.PI * v) * (1 - v)),
      });
    }
    t = reveal + hold;
    lift = 0.37;
  } else {
    // The blow tips it before it leaves the board.
    const axis: Vector = [
      Math.cos((heading * Math.PI) / 180),
      Math.sin((heading * Math.PI) / 180),
      0,
    ];
    for (let i = 0; i < 3; i++) {
      const v = i / 3;
      frames.push({
        t: v * FLIGHT_TIMING.tip,
        x: 0,
        y: 0,
        z: 0.02 * v,
        scale: 1,
        q: around(axis, -10 * v),
      });
    }
    t = FLIGHT_TIMING.tip;
    lift = 0.02;
  }
  const { fly, settle } = FLIGHT_TIMING;
  for (let i = 1; i <= fly * FPS; i++) {
    const u = i / (fly * FPS);
    const [x, y] = ground(u);
    // One slow turn, faster early, on an axis that swings round by 75° and wobbles a
    // little, the whole piece swaying as it goes.
    const turn =
      (hidden ? 0 : -10) * (1 - u) ** 2 + TURN * (1 - (1 - u) ** 1.7);
    const phi = ((heading + 75 * smooth(u)) * Math.PI) / 180;
    const a: Vector = [Math.cos(phi), Math.sin(phi), 0];
    const b: Vector = [-a[1], a[0], 0];
    frames.push({
      t: t + u * fly,
      x,
      y,
      z: lift * (1 - u) + 4 * HEIGHT * u * (1 - u),
      scale: 1 + (endScale - 1) * smooth(u),
      q: multiply(
        around([0, 0, 1], 28 * Math.sin(Math.PI * u)),
        multiply(
          around(b, 7 * Math.sin(2 * Math.PI * 2.5 * u) * (1 - u) ** 0.6),
          around(a, turn),
        ),
      ),
    });
  }
  t += fly;
  // The rim lands first, then the tilt dies away while its direction circles round.
  let psi = ((heading + 75) * Math.PI) / 180;
  for (let i = 1; i <= settle * FPS; i++) {
    const s = i / FPS;
    psi += (7 + 40 * s) / FPS;
    const z =
      s < 0.13
        ? 0.06 * 4 * (s / 0.13) * (1 - s / 0.13)
        : s < 0.21
          ? 0.015 * 4 * ((s - 0.13) / 0.08) * (1 - (s - 0.13) / 0.08)
          : 0;
    frames.push({
      t: t + s,
      x: dx,
      y: dy,
      z,
      scale: endScale,
      // The last of the tilt fades out so that it ends exactly flat.
      q: around(
        [Math.cos(psi), Math.sin(psi), 0],
        -(360 - TURN) * Math.exp(-6.5 * s) * (1 - (s / settle) ** 4),
      ),
    });
  }
  return frames;
}

function rotation(q: Quaternion) {
  const w = Math.max(-1, Math.min(1, q[0]));
  const angle = (2 * Math.acos(w) * 180) / Math.PI;
  const s = Math.sqrt(Math.max(1e-12, 1 - w * w));
  if (angle < 0.05 || angle > 359.95) return 'rotate3d(0, 0, 1, 0deg)';
  return `rotate3d(${fixed(q[1] / s, 4)}, ${fixed(q[2] / s, 4)}, ${fixed(q[3] / s, 4)}, ${fixed(angle, 2)}deg)`;
}

export type FaceLight = {
  /** Shade over the face as it turns from the light. */
  dark: FlightFrame[];
  /** The material's shine as the face turns towards the light. */
  shine: FlightFrame[];
  /** Where the band of reflected light crosses the face. */
  band: FlightFrame[];
};
export type FlightPlan = {
  /** Milliseconds from the blow to rest in the tray. */
  duration: number;
  /** When the piece reaches the tray, in ms from the blow. */
  arrive: number;
  /** When it has come out from under the piece that took it, in ms from the blow: 0 for a
   * covered one, which jumps up over the square first. */
  clear: number;
  piece: FlightFrame[];
  shadow: FlightFrame[];
  front: FaceLight;
  back: FaceLight;
};

/**
 * The flight from a square to a tray `dx`, `dy` px away, for a piece `size` px across
 * that ends `endScale` times as big. `hidden`: it was covered and turns over first.
 */
export function captureFlight({
  dx,
  dy,
  size,
  endScale,
  hidden,
  material,
}: {
  dx: number;
  dy: number;
  size: number;
  endScale: number;
  hidden: boolean;
  material: FlightMaterial;
}): FlightPlan {
  const frames = samples(dx, dy, size, endScale, hidden);
  const total = frames[frames.length - 1].t;
  const mat = MATERIAL[material];
  const unit = size / 56;
  const rest = dot([0, 0, 1], LIGHT);
  const restShine = dot([0, 0, 1], HALF) ** mat.p;
  const light = (): FaceLight => ({ dark: [], shine: [], band: [] });
  const plan: FlightPlan = {
    duration: Math.round(total * 1000),
    arrive: Math.round(
      ((hidden
        ? FLIGHT_TIMING.reveal + FLIGHT_TIMING.hold
        : FLIGHT_TIMING.tip) +
        FLIGHT_TIMING.fly) *
        1000,
    ),
    clear: 0,
    piece: [],
    shadow: [],
    front: light(),
    back: light(),
  };
  let previous: Quaternion | null = null;
  for (const { t, x, y, z, scale, q: raw } of frames) {
    const offset = fixed(t / total, 5);
    // Keep neighbouring orientations on the same side so no frame takes the long way.
    const q: Quaternion =
      previous &&
      raw[0] * previous[0] +
        raw[1] * previous[1] +
        raw[2] * previous[2] +
        raw[3] * previous[3] <
        0
        ? [-raw[0], -raw[1], -raw[2], -raw[3]]
        : raw;
    previous = q;
    const grow = fixed(scale * (1 + 0.5 * z), 4);
    // Still touching the disc on its square, by more than a sliver at the rims.
    if (!hidden && Math.hypot(x, y) < (size / 2) * (1 + grow) * 0.95)
      plan.clear = Math.round(t * 1000);
    plan.piece.push({
      offset,
      transform: `translate(${fixed(x, 1)}px, ${fixed(y, 1)}px) scale3d(${grow}, ${grow}, ${grow}) ${rotation(q)}`,
    });
    plan.shadow.push({
      offset,
      transform: `translate(${fixed(x + z * 20 * unit, 1)}px, ${fixed(y + z * 30 * unit, 1)}px) scale(${fixed(scale * (1 + 0.28 * z), 4)})`,
      opacity: fixed(0.62 * (1 - 0.6 * Math.min(z, 1)), 3),
    });
    const n = rotate(q, [0, 0, 1]);
    for (const [face, facing] of [
      [plan.front, n],
      [plan.back, [-n[0], -n[1], -n[2]]],
    ] as const) {
      const lit = Math.max(0, dot(facing, LIGHT));
      const dark = Math.min(
        0.85,
        Math.max(0, ((rest - lit) / rest) * mat.dark),
      );
      const shine =
        facing[2] > 0
          ? Math.min(
              1,
              Math.max(
                0,
                (Math.max(0, dot(facing, HALF)) ** mat.p - restShine * 0.75) *
                  mat.gain *
                  3,
              ),
            )
          : 0;
      const sweep = (facing[0] * 0.8 + facing[1] * 0.6) * 140;
      face.dark.push({ offset, opacity: fixed(dark, 3) });
      face.shine.push({ offset, opacity: fixed(shine, 3) });
      face.band.push({
        offset,
        transform: `translateX(${fixed(sweep, 1)}%) rotate(25deg)`,
      });
    }
  }
  return plan;
}
