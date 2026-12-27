/** A single input-driven clock. Moving, resizing and changing theme wake it up. */
export function surface(
  canvas: HTMLCanvasElement,
  signal: AbortSignal,
  draw: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    elapsed: number,
    reduced: boolean,
  ) => boolean,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let previous = 0;
  let width = 0;
  let height = 0;
  let visible = true;
  function paint(now: number) {
    frame = 0;
    if (!ctx || !width || !height || !visible || document.hidden || signal.aborted) {
      previous = 0;
      return;
    }
    const elapsed = previous ? Math.max(0, now - previous) : 16;
    ctx.clearRect(0, 0, width, height);
    const moving = draw(ctx, width, height, elapsed, motion.matches) && !motion.matches;
    previous = moving ? now : 0;
    if (moving) wake();
  }
  function wake() {
    if (!frame && visible && !document.hidden && !signal.aborted)
      frame = requestAnimationFrame(paint);
  }
  const resize = new ResizeObserver(([entry]) => {
    if (!entry) return;
    width = entry.contentRect.width;
    height = entry.contentRect.height;
    const ratio = Math.min(devicePixelRatio, 2, 2560 / Math.max(1, width));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    wake();
  });
  const visibility = new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting;
    wake();
  });
  const theme = new MutationObserver(wake);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  resize.observe(canvas);
  visibility.observe(canvas);
  motion.addEventListener('change', wake, { signal });
  document.addEventListener('visibilitychange', wake, { signal });
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame);
      visibility.disconnect();
      resize.disconnect();
      theme.disconnect();
    },
    { once: true },
  );
  return wake;
}

export const tau = 2 * Math.PI;
export const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const arrow = (direction: number) =>
  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="rotate:${direction}deg"><path d="M4.5 12h15m-6-6 6 6-6 6"/></svg>`;
