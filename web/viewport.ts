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
  // Always this one measure: `offsetHeight` rounds, so a phone at 740.4 px went from one
  // side of the mark to the other with whichever of the callers below came last.
  const compact = () => {
    const { height } = probe.getBoundingClientRect();
    root.toggleAttribute('data-short', height <= 650);
    // A narrow create dialog needs extra room for wrapped timing hints.
    root.toggleAttribute('data-compact-menu', height <= 740);
  };
  const observer =
    typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(compact);

  let frame = 0;
  const measure = () => {
    frame = 0;
    // Preserve the current layout during pinch zoom.
    if (visible && Math.abs(visible.scale - 1) > 0.01) return;
    const layout = window.innerHeight;
    const height = Math.min(layout, visible?.height ?? layout);
    if (height <= 0) return;
    if (dynamic && layout - height < 1)
      root.style.removeProperty('--page-height');
    else root.style.setProperty('--page-height', `${height}px`);
    // With the height, not a frame's layout later: a menu open meanwhile would stick out.
    compact();
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };
  measure();
  observer?.observe(probe);
  visible?.addEventListener('resize', schedule);
  window.addEventListener('resize', schedule);
  window.addEventListener('pageshow', schedule);
}
