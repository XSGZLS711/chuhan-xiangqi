/** Round the avatar of the side to move in a friend room (Lucian, 2026-12-18): an arc that
 * drains with its time and turns red for the last ten seconds (`turnRing` in
 * lib/presentation.ts), or, in a room with no clock, a short arc circling. Its look is in
 * app/room.css. */
const R = 46,
  ROUND = 2 * Math.PI * R;

export default function TurnRing({
  ring,
}: {
  ring: { fraction: number; low: boolean } | null;
}) {
  return (
    <svg
      className={`turn-ring ${ring ? (ring.low ? 'low' : '') : 'untimed'}`}
      viewBox="0 0 100 100"
      aria-hidden="true"
    >
      <circle className="turn-ring-track" cx="50" cy="50" r={R} />
      <circle
        className="turn-ring-arc"
        cx="50"
        cy="50"
        r={R}
        strokeDasharray={ring ? ROUND : `${ROUND / 4} ${ROUND}`}
        style={
          ring ? { strokeDashoffset: ROUND * (1 - ring.fraction) } : undefined
        }
      />
    </svg>
  );
}
