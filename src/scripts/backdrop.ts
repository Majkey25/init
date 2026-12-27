import { startMatrix } from './matrix';

/** The intro and page each own exactly one renderer, including during theme changes. */
export function startBackdrop(canvas: HTMLCanvasElement) {
  const root = document.documentElement;
  let stop = () => {};
  const apply = () => {
    stop();
    canvas.width = 0; // Discard the previous theme's pixels before the next paint.
    const color = getComputedStyle(canvas).color;
    stop = root.dataset.theme === 'matrix' ? startMatrix(canvas, color) : startDots(canvas, color);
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
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const owner = new AbortController();
  const { signal } = owner;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const page = canvas.parentElement?.classList.contains('page-backdrop');
  let origin = 0;
  let offset = 0;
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
  const paint = (left: number, upper: number, right: number, lower: number) => {
    const x0 = Math.max(0, Math.floor(left / gap) * gap);
    const y0 = Math.max(0, Math.floor(upper / gap) * gap);
    const x1 = Math.min(width, Math.ceil(right / gap) * gap);
    const y1 = Math.min(height, Math.ceil(lower / gap) * gap);
    ctx.clearRect(x0, y0, x1 - x0, y1 - y0);
    for (let row = y0; row < y1; row += gap) {
      for (let col = x0; col < x1; col += gap) {
        const key = (origin + row) * 137 + col;
        const px = col + gap / 2 + (noise(key) - 0.5) * 7;
        const py = row + gap / 2 + (noise(key + 1) - 0.5) * 7;
        const dx = px - x,
          dy = py - (y + offset);
        const distance = dx * dx + dy * dy;
        const weight =
          distance < (radius * 2.5) ** 2 ? strength * Math.exp(-distance / (radius * radius)) : 0;
        const push = weight ? (weight * 31) / (Math.sqrt(distance) + 14) : 0;
        ctx.globalAlpha = 0.16 + noise(key + 2) * 0.13 + weight * 0.52;
        ctx.beginPath();
        ctx.arc(
          px + (dx - dy * 0.31) * push,
          py + (dy + dx * 0.31) * push,
          0.65 + noise(key + 3) * 0.47 + weight,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
  };

  const paintPointer = (oldX: number, oldY: number) => {
    const pad = radius * 2.7;
    paint(
      Math.min(oldX, x) - pad,
      Math.min(oldY, y + offset) - pad,
      Math.max(oldX, x) + pad,
      Math.max(oldY, y + offset) + pad,
    );
  };
  const tick = (now: number) => {
    frame = 0;
    const dt = last ? now - last : 16;
    const ease = 1 - Math.exp(-dt / (targetStrength ? 73 : 180));
    const oldX = x,
      oldY = y + offset;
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
  // The canvas scrolls with the document. Keep the pointer in viewport
  // coordinates and move the canvas by whole rows before either edge appears.
  const followPage = () => {
    if (!page || !width || !height || document.hidden) return;
    const stride = 10 * gap;
    const oldOffset = offset;
    offset = scrollY - origin;
    if ((!origin || offset >= 4 * gap) && offset <= 2 * stride && origin % gap === 0) {
      if (strength && offset !== oldOffset) paintPointer(x, y + oldOffset);
      return;
    }
    origin = Math.max(0, Math.round(scrollY / stride) - 1) * stride;
    offset = scrollY - origin;
    canvas.style.translate = `0 ${origin}px`;
    return true;
  };
  const reset = () => {
    cancel();
    followPage();
    if (!document.hidden) paint(0, 0, width, height);
  };
  const sizing = new ResizeObserver(([entry]) => {
    if (!entry) return;
    ({ width, height } = entry.contentRect);
    if (!width || !height) return;
    top = canvas.getBoundingClientRect().top + (page ? scrollY - origin : 0);
    gap = width < 460 ? 21 : 24;
    radius = width < 460 ? 67 : 88;
    const ratio = Math.min(devicePixelRatio, 2, 2560 / Math.max(1, width, height));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.fillStyle = color;
    reset();
  });
  sizing.observe(canvas);
  if (page)
    window.addEventListener(
      'scroll',
      () => {
        if (followPage()) paint(0, 0, width, height);
      },
      { passive: true, signal },
    );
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
    canvas.style.removeProperty('translate');
  };
}
