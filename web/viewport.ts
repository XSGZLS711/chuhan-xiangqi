// Chrome on Android can lay out a document that arrives through a view
// transition as if it had the whole screen, then fit it to the visible area
// once the transition ends: the page jumps. The page it came from was already
// at rest in the same window, so the arriving page starts from its height.
const HANDED = 'chuhan-page-height';
let held: number | null = null;
let remeasure: (() => void) | undefined;
function restingHeight() {
  const visible = window.visualViewport;
  if (visible && Math.abs(visible.scale - 1) > 0.01) return 0;
  return Math.min(window.innerHeight, visible?.height ?? window.innerHeight);
}
/** Leaving: tell the next document how tall this window is at rest. */
export function handPageHeight() {
  try {
    const height = restingHeight();
    if (height > 0) sessionStorage.setItem(HANDED, `${innerWidth} ${height}`);
    else sessionStorage.removeItem(HANDED);
  } catch {
    // Blocked storage: the page keeps its own height.
  }
}
/** Arriving through a transition: keep that height until it has finished. */
export function holdPageHeight(transition: Promise<unknown>) {
  let handed = '';
  try {
    handed = sessionStorage.getItem(HANDED) ?? '';
    sessionStorage.removeItem(HANDED);
  } catch {
    return;
  }
  const [width, height] = handed.split(' ').map(Number);
  const own = restingHeight();
  // A rotated or zoomed window is not the one that was handed over.
  if (!(height > 0) || width !== innerWidth || !(own > 0)) return;
  // The address bar may have come back with the navigation: never taller
  // than this document can already see.
  const px = Math.min(height, own);
  const root = document.documentElement;
  held = px;
  // The game table measures the window itself (lib/use-game-viewport.ts).
  root.dataset.heldHeight = String(px);
  root.style.setProperty('--page-height', `${px}px`);
  const release = () => {
    if (held !== px) return;
    held = null;
    delete root.dataset.heldHeight;
    if (remeasure) remeasure();
    else root.style.removeProperty('--page-height');
    // Resizes during the transition were put off until now.
    window.dispatchEvent(new Event('resize'));
  };
  void transition.then(release, release);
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
