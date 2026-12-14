// The installed app on a phone stays upright when the phone turns. Only an installed app
// may hold the screen (Chrome and Edge on Android; Safari has no lock at all), so a page in
// a browser tab turns with the phone as before, and its landscape layouts stay. Tablets and
// unfolded foldables turn freely, since their landscape layout is the desktop one; the
// manifest names no orientation for the same reason, as older Android would hold a tablet
// upright too.

/** A phone: the screen's short side under 600 CSS px. */
const PHONE_SHORT_SIDE = 600;

export function holdPortrait() {
  const orientation = screen.orientation as
    | (ScreenOrientation & { lock?: (o: string) => Promise<void> })
    | undefined;
  if (
    !orientation?.lock ||
    Math.min(screen.width, screen.height) >= PHONE_SHORT_SIDE ||
    !matchMedia('(display-mode: standalone), (display-mode: fullscreen)')
      .matches
  )
    return;
  // Rejected where the browser will not hold it: nothing to do then.
  orientation.lock('portrait').catch(() => {});
}
