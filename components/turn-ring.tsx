/** Round the avatar of the side to move in a friend room (Lucian, 2026-12-18): an arc that
 * drains with its time and turns red for the last ten seconds (`turnRing` in
 * lib/presentation.ts), or, in a room with no clock, a short arc circling. The arc only
 * changes with the page's clock tick; what moves without end (the circling, the red beat)
 * turns the HTML box round the drawing, so it stays on the compositor (REVIEW.md). Its look
 * is in app/room.css. */
const R = 46,
  ROUND = 2 * Math.PI * R;

export default function TurnRing({
  ring,
}: {
  ring: { fraction: number; low: boolean } | null;
}) {
  return (
    <span
      className={`turn-ring ${ring ? (ring.low ? 'low' : '') : 'untimed'}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100">
        <circle className="turn-ring-track" cx="50" cy="50" r={R} />
        <circle
          className="turn-ring-arc"
          cx="50"
          cy="50"
          r={R}
          strokeDasharray={ring ? ROUND : `${ROUND / 4} ${ROUND}`}
          strokeDashoffset={ring ? ROUND * (1 - ring.fraction) : 0}
        />
      </svg>
    </span>
  );
}
