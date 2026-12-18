// Chrome on Android can lay out a document that arrives through a view
// transition as if it had the whole screen, then fit it to the visible area
// once the transition ends: the page jumps. The page it came from was already
// at rest in the same window, so the arriving page starts from its height.
const HANDED = 'chuhan-page-height';
let held: number | null = null;
let fallback = 0;
let remeasure: (() => void) | undefined;
function restingHeight() {
  const visible = window.visualViewport;
  if (visible && Math.abs(visible.scale - 1) > 0.01) return 0;
  // With the keyboard open the visible height is not the window's.
  const focused = document.activeElement;
  if (
    focused instanceof HTMLElement &&
    (focused.matches('input, textarea, select') || focused.isContentEditable)
  )
    return 0;
  return Math.min(window.innerHeight, visible?.height ?? window.innerHeight);
}
/** Leaving: tell the next document how tall this window is at rest. */
export function handPageHeight() {
  try {
    const height = restingHeight();
    if (height > 0) sessionStorage.setItem(HANDED, `${innerWidth} ${height}`);
    else sessionStorage.removeItem(HANDED);
  } catch {
    // Blocked storage: the next page keeps its own height.
  }
}
/** Arriving: start from the height handed over, before the first render.
 * `releasePageHeight` gives it back, after the transition if there is one. */
export function holdPageHeight() {
  if (held !== null) return;
  let handed = '';
  try {
    handed = sessionStorage.getItem(HANDED) ?? '';
    sessionStorage.removeItem(HANDED);
  } catch {
    return;
  }
  const [width, height] = handed.split(' ').map(Number);
  // A rotated window is not the one that was handed over.
  if (!(height > 0) || width !== innerWidth) return;
  setHeld(height);
  // In case the page never hears how its arrival went.
  fallback = window.setTimeout(releasePageHeight, 3000);
}
function setHeld(height: number) {
  // The address bar may have come back with the navigation: never taller
  // than this document can see. Before its first layout it may not know.
  const own = restingHeight();
  held = own > 0 ? Math.min(height, own) : height;
  const root = document.documentElement;
  // The game table measures the window itself (lib/use-game-viewport.ts).
  root.dataset.heldHeight = String(held);
  root.style.setProperty('--page-height', `${held}px`);
}
export function releasePageHeight(after?: Promise<unknown>) {
  if (held === null) return;
  clearTimeout(fallback);
  if (after) setHeld(held);
  const px = held;
  const release = () => {
    if (held !== px) return;
    held = null;
    const root = document.documentElement;
    delete root.dataset.heldHeight;
    if (remeasure) remeasure();
    else root.style.removeProperty('--page-height');
    // Resizes during the transition were put off until now.
    window.dispatchEvent(new Event('resize'));
  };
  if (after) void after.then(release, release);
  else release();
}

/** Prefer native dynamic viewport units. Only override them when the visible
 * area is smaller, or the browser has no dvh support. */
export function watchPageHeight() {
  const visible = window.visualViewport;
  const root = document.documentElement;
  const dynamic = CSS.supports('height', '100dvh');

  // System insets can change without either viewport firing a resize. Measure
  // the same safe rectangle as the CSS, independently of any page's content.
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:var(--safe-height);visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  const compact = (height: number) => {
    root.toggleAttribute('data-short', height <= 650);
    // A narrow create dialog needs extra room for wrapped timing hints.
    root.toggleAttribute('data-compact-menu', height <= 740);
  };
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(([entry]) => compact(entry.contentRect.height));

  let frame = 0;
  const measure = () => {
    frame = 0;
    // Preserve the current layout during pinch zoom.
    if (visible && Math.abs(visible.scale - 1) > 0.01) return;
    if (held !== null) return;
    const layout = window.innerHeight;
    const height = Math.min(layout, visible?.height ?? layout);
    if (height <= 0) return;
    if (dynamic && layout - height < 1)
      root.style.removeProperty('--page-height');
    else root.style.setProperty('--page-height', `${height}px`);
    if (!observer) compact(probe.offsetHeight);
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };
  remeasure = measure;
  measure();
  observer?.observe(probe);
  visible?.addEventListener('resize', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
}
