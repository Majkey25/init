import { startMatrix } from './matrix';

/** The intro and page each own exactly one renderer, including during theme changes. */
export function startBackdrop(canvas: HTMLCanvasElement) {
  const root = document.documentElement;
  let stop = () => {};
  let themeName: string | null = null;
  const apply = () => {
    const next = root.dataset.theme ?? '';
    if (themeName === next) return;
    themeName = next;
    stop();
    canvas.width = 0; // Discard the previous theme's pixels before the next paint.
    const color = getComputedStyle(canvas).color;
    stop = next === 'matrix' ? startMatrix(canvas, color) : startDots(canvas, color);
  };
  const theme = new MutationObserver(apply);
  theme.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  apply();
  return () => {
    theme.disconnect();
    stop();
  };
}

function startDots(canvas: HTMLCanvasElement, color: string) {
  const owner = new AbortController();
  const { signal } = owner;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const page = canvas.parentElement?.closest<HTMLElement>('.page-backdrop');
  // Keep the intro on one canvas. For a scrolling page, reuse short strips
  // so crossing a row boundary never redraws the entire viewport.
  type Strip = { ctx: CanvasRenderingContext2D; top: number };
  const strips: Strip[] = [];
  let stride = 0;
  let offset = 0;
  let paintedOffset = 0;
  let frame = 0;
  let release = 0;
  let last = 0;
  let width = 0;
  let height = 0;
  let top = 0;
  let gap = 24;
  let radius = 88;
  let x = 0,
    y = 0,
    strength = 0;
  let targetX = 0,
    targetY = 0,
    targetStrength = 0;

  // Stable jitter keeps dots in place when a theme changes or the viewport resizes.
  const noise = (key: number) => {
    const n = Math.sin(key * 248.17 + 2.7) * 453.139;
    return n - Math.floor(n);
  };

  // Round the dirty rectangle out to whole cells, past the reach of the pointer.
  // This keeps the rest of the screen untouched, including on high-DPI displays.
  const paint = (
    { ctx, top: origin }: Strip,
    x0 = 0,
    y0 = origin,
    x1 = width,
    y1 = origin + stride,
  ) => {
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    // A displaced dot can cross into the adjacent strip. Draw the same
    // source row on both sides and let the canvas clip it at the seam.
    if (strength && page) {
      if (y0 === origin && origin > 0) y0 -= gap;
      if (y1 === origin + stride) y1 += gap;
    }
    for (let row = y0; row < y1; row += gap) {
      for (let col = x0; col < x1; col += gap) {
        const key = row * 137 + col;
        const px = col + gap / 2 + (noise(key) - 0.5) * 7;
        const py = row + gap / 2 + (noise(key + 1) - 0.5) * 7;
        const dx = px - x,
          dy = py - (y + offset);
        const distance = dx * dx + dy * dy;
        const weight =
          strength && distance < (radius * 2.5) ** 2
            ? strength * Math.exp(-distance / (radius * radius))
            : 0;
        const push = weight ? (weight * 31) / (Math.sqrt(distance) + 14) : 0;
        const cy = py + (dy + dx * 0.31) * push;
        if (cy < origin - 3 || cy > origin + stride + 3) continue;
        ctx.globalAlpha = 0.16 + noise(key + 2) * 0.13 + weight * 0.52;
        ctx.beginPath();
        ctx.arc(
          px + (dx - dy * 0.31) * push,
          cy,
          0.65 + noise(key + 3) * 0.47 + weight,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
  };

  const paintPointer = (oldX: number, oldY: number) => {
    paintedOffset = offset;
    const pad = radius * 2.7;
    const x0 = Math.max(0, Math.floor((Math.min(oldX, x) - pad) / gap) * gap);
    const x1 = Math.min(width, Math.ceil((Math.max(oldX, x) + pad) / gap) * gap);
    const upper = Math.floor((Math.min(oldY, y + offset) - pad) / gap) * gap;
    const lower = Math.ceil((Math.max(oldY, y + offset) + pad) / gap) * gap;
    for (const strip of strips) {
      const y0 = Math.max(strip.top, upper);
      const y1 = Math.min(strip.top + stride, lower);
      if (y0 < y1) paint(strip, x0, y0, x1, y1);
    }
  };
  const tick = (now: number) => {
    frame = 0;
    const dt = last ? now - last : 16;
    const ease = 1 - Math.exp(-dt / (targetStrength ? 73 : 180));
    const oldX = x,
      oldY = y + paintedOffset;
    x += (targetX - x) * ease;
    y += (targetY - y) * ease;
    strength += (targetStrength - strength) * ease;
    const moving =
      Math.abs(strength - targetStrength) > 0.005 ||
      Math.abs(targetX - x) + Math.abs(targetY - y) > 0.1;
    if (!moving) strength = targetStrength;
    paintPointer(oldX, oldY);
    last = moving ? now : 0;
    if (moving) frame = requestAnimationFrame(tick);
  };
  const rest = () => {
    clearTimeout(release);
    targetStrength = 0;
    if (strength && !frame) frame = requestAnimationFrame(tick);
  };
  const move = (event: PointerEvent) => {
    if (motion.matches || document.hidden || !width) return;
    targetX = event.clientX;
    targetY = event.clientY - top;
    if (!strength) {
      paintedOffset = offset;
      x = targetX;
      y = targetY;
    }
    targetStrength = 1;
    if (!frame) frame = requestAnimationFrame(tick);
    clearTimeout(release);
    release = window.setTimeout(rest, 1050);
  };
  const cancel = () => {
    cancelAnimationFrame(frame);
    clearTimeout(release);
    frame = last = strength = targetStrength = 0;
  };
  const place = (force: boolean) => {
    const first = Math.max(0, Math.floor(offset / stride) - 1);
    for (let i = first; i < first + strips.length; i++) {
      const strip = strips[i % strips.length]!;
      if (!force && strip.top === i * stride) continue;
      strip.top = i * stride;
      const { canvas: surface } = strip.ctx;
      if (page) surface.style.transform = `translateY(${strip.top}px)`;
      strip.ctx.setTransform(
        surface.width / width,
        0,
        0,
        surface.height / stride,
        0,
        -i * surface.height,
      );
      paint(strip);
    }
  };
  const followPage = () => {
    if (!strips.length || document.hidden) return;
    const oldOffset = offset;
    offset = scrollY;
    if (Math.floor(oldOffset / stride) !== Math.floor(offset / stride)) place(false);
    // An already scheduled pointer frame will cover both scroll positions.
    if (!frame && strength && offset !== oldOffset) paintPointer(x, y + paintedOffset);
  };
  const clearStrips = () => {
    for (const strip of strips) {
      if (strip.ctx.canvas === canvas) continue;
      strip.ctx.canvas.width = 0;
      strip.ctx.canvas.remove();
    }
    strips.length = 0;
  };
  const reset = () => {
    cancel();
    offset = page ? scrollY : 0;
    if (strips.length && !document.hidden) place(true);
  };
  const sizing = new ResizeObserver(([entry]) => {
    if (!entry) return;
    ({ width, height } = entry.contentRect);
    if (!width || !height) {
      cancel();
      clearStrips();
      return;
    }
    top = canvas.getBoundingClientRect().top + (page ? scrollY : 0);
    gap = width < 460 ? 21 : 24;
    radius = width < 460 ? 67 : 88;
    clearStrips();
    stride = page ? 6 * gap : height;
    // Cover a partial first strip and one spare on either side.
    const count = page ? Math.ceil(height / stride) + 3 : 1;
    const ratio = Math.min(devicePixelRatio, 2, 2560 / Math.max(width, count * stride));
    for (let i = 0; i < count; i++) {
      const surface = page ? document.createElement('canvas') : canvas;
      const pen = surface.getContext('2d');
      if (!pen) {
        clearStrips();
        return;
      }
      surface.width = Math.round(width * ratio);
      surface.height = Math.round(stride * ratio);
      if (page) {
        surface.style.height = `${stride}px`;
        page.append(surface);
      }
      pen.fillStyle = color;
      strips.push({ ctx: pen, top: 0 });
    }
    reset();
  });
  sizing.observe(canvas);
  if (page) window.addEventListener('scroll', followPage, { passive: true, signal });
  window.addEventListener('pointermove', move, { passive: true, signal });
  window.addEventListener('pointerdown', move, { passive: true, signal });
  window.addEventListener('pointercancel', rest, { signal });
  document.documentElement.addEventListener(
    'pointerleave',
    (event) => {
      // A tap leaves the viewport immediately. Let its response settle on the timer.
      if (event.pointerType !== 'touch') rest();
    },
    { signal },
  );
  document.addEventListener('visibilitychange', reset, { signal });
  motion.addEventListener('change', reset, { signal });
  return () => {
    owner.abort();
    sizing.disconnect();
    cancel();
    clearStrips();
  };
}
