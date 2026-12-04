// The held poll, a room's fallback when its socket cannot get through. Writes and Worker
// requests both stop at 100k a day on the free plan, so a poll that has nothing new waits
// on the server instead of being asked again.

/** A seat counts as present for this long after its last poll. */
export const ONLINE_MS = 18000;
/** The longest a poll waits for a change; the page aborts its request at 12 s. */
export const HOLD_MS = 8000;
