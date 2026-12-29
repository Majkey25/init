const tau = 2 * Math.PI;
const clamp = (n: number, low = 0, high = 1) => Math.min(high, Math.max(low, n));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Keep the last painted edge for the name, which loads only after scrolling.
const edges = new WeakMap<HTMLCanvasElement, Float32Array>();
export function watchSignalEdge(canvas: HTMLCanvasElement, update: (edge: Float32Array) => void) {
  const sync = () => {
    const edge = edges.get(canvas);
    if (edge) update(edge);
  };
  sync();
  canvas.addEventListener('signal-edge', sync);
  return () => canvas.removeEventListener('signal-edge', sync);
}

type Blend = [number, number, number];

// sin(column + row) = sin(column) cos(row) + cos(column) sin(row).
// Cache only the last grid. The animated phase belongs to the row, so
// even a three-way blend needs no trigonometry in the vertex loop.
function makeGrid(cols: number) {
  function basis(frequency: number, gain: (u: number) => number) {
    const sin = new Float64Array(cols + 1);
    const cos = new Float64Array(cols + 1);
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const angle = u * tau * frequency;
      const scale = gain(u);
      sin[i] = Math.sin(angle) * scale;
      cos[i] = Math.cos(angle) * scale;
    }
    return { sin, cos };
  }
  return {
    cols,
    low: basis(1.65, () => 0.63),
    high: basis(3.1, () => 0.26),
    beat: basis(3.2, (u) => Math.exp(-((u - 0.49) ** 2) * 14)),
    reflection: basis(2, (u) => 0.73 * Math.sin(u * tau * 0.5)),
    tail: basis(4, () => 0.28),
  };
}
let grid: ReturnType<typeof makeGrid> | undefined;

export function traceSignal(
  ctx: Pick<
    CanvasRenderingContext2D,
    'beginPath' | 'lineTo' | 'stroke' | 'lineWidth' | 'globalAlpha'
  >,
  width: number,
  height: number,
  edge: Float32Array,
  bends: Float32Array,
  {
    weights,
    start,
    kick,
    pressure,
    pointer,
  }: {
    weights: Blend;
    start: number;
    kick: number;
    pressure: number;
    pointer: number;
  },
) {
  const [strings, pulse, echo] = weights;
  const rows = width < 600 ? 48 : 76;
  const cols = edge.length - 1;
  if (grid?.cols !== cols) grid = makeGrid(cols);
  const { low, high, beat, reflection, tail } = grid;
  const burst = kick * 0.28;
  const phase = 2.4 * start + burst;
  // Reserve room for the largest possible wave in the current blend.
  // Ease only the pointer displacement near the boundary, never clip a strand.
  const amplitude = 0.385 * (1 - start) * (1 - 0.18 * Math.abs(pressure) - 0.1 * kick);
  const room = 0.48 - amplitude * (1.1 * strings + 1.16 * pulse + 1.01 * echo);
  edge.fill(height);
  for (let i = 0; i <= cols; i++) {
    const distance = i / cols - pointer;
    const pull = 0.52 * pressure * Math.exp(-distance * distance * 55);
    const ripple =
      burst * Math.sin(Math.abs(distance) * 23 + kick * 7) * Math.exp(-distance * distance * 5);
    bends[i] = room * Math.tanh((0.385 * (pull + ripple)) / room);
  }
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    const offset = (t - 0.5) * 2;
    ctx.globalAlpha = j % 12 === 0 ? 0.98 : 0.43 + 0.24 * Math.cos(offset * 4);
    ctx.lineWidth = j % 12 === 0 ? 1.3 : 0.86;
    ctx.beginPath();
    const lowPhase = offset * 1.12 - phase + 0.12;
    const highPhase = -offset * 0.68 - phase + 0.45;
    const beatPhase = phase - offset * 0.88;
    const reflectionPhase = phase + offset * 2.7;
    const tailPhase = offset + phase;
    const lowCos = Math.cos(lowPhase),
      lowSin = Math.sin(lowPhase);
    const highCos = Math.cos(highPhase),
      highSin = Math.sin(highPhase);
    const beatCos = Math.cos(beatPhase),
      beatSin = Math.sin(beatPhase);
    const reflectionCos = Math.cos(reflectionPhase),
      reflectionSin = Math.sin(reflectionPhase);
    const tailCos = Math.cos(tailPhase),
      tailSin = Math.sin(tailPhase);
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      // Blends can retain tiny weights. Skip only exact zeros.
      let wave = 0;
      if (strings !== 0) {
        const harmonic =
          low.sin[i]! * lowCos +
          low.cos[i]! * lowSin +
          high.sin[i]! * highCos +
          high.cos[i]! * highSin +
          0.21 * offset;
        wave = strings * harmonic;
      }
      if (pulse !== 0)
        wave += pulse * (beat.sin[i]! * beatCos + beat.cos[i]! * beatSin + 0.16 * offset);
      if (echo !== 0) {
        wave +=
          echo *
          (reflection.sin[i]! * reflectionCos +
            reflection.cos[i]! * reflectionSin +
            tail.cos[i]! * tailCos -
            tail.sin[i]! * tailSin);
      }
      const y = height * (0.5 + amplitude * wave + bends[i]!);
      edge[i] = Math.min(edge[i]!, y);
      ctx.lineTo(width * u, y);
    }
    ctx.stroke();
  }
}

export function startSignal(art: HTMLElement, owner: AbortSignal) {
  const canvas = art.querySelector('canvas')!;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    art.hidden = true;
    return;
  }
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  let previous = 0;
  let width = 0;
  let height = 0;
  let edge = new Float32Array(0);
  let bends = new Float32Array(0);
  let visible = false;
  let pointer = 0.5,
    lift = 0,
    pressure = 0,
    kick = 0;
  let time = 0,
    mode = 0;
  const weights: Blend = [1, 0, 0];
  function paint(now: number) {
    frame = 0;
    if (!ctx || !width || !height || !visible || document.hidden || owner.aborted) {
      previous = 0;
      return;
    }
    const dt = previous ? Math.min(80, Math.max(0, now - previous)) : 16;
    const reduced = motion.matches;
    ctx.clearRect(0, 0, width, height);
    const matrix = document.documentElement.dataset.theme === 'matrix';
    const dark = document.documentElement.dataset.theme !== 'light';
    const colors = matrix
      ? ['#04774d', '#52ffc0', '#e3ffde', '#00d882', '#32ffc0']
      : dark
        ? ['#555aff', '#90dbff', '#e1eeff', '#7683ff', '#473aff']
        : ['#3522ba', '#374eff', '#0096fe', '#5366ff', '#3920bf'];
    const ink = ctx.createLinearGradient(0, 0, width, 0);
    colors.forEach((color, i) => ink.addColorStop(i * 0.25, color));
    ctx.strokeStyle = ink;
    time = reduced ? 1800 : Math.min(time + dt, 1800);
    const start = (1 - time / 1800) ** 3;
    const ease = reduced ? 1 : 1 - Math.exp(-dt / 145);
    for (let i = 0; i < weights.length; i++) weights[i] = mix(weights[i]!, +(mode === i), ease);
    pressure = reduced ? 0 : mix(pressure, lift, ease);
    kick = reduced ? 0 : kick * Math.exp(-dt / 280);
    traceSignal(ctx, width, height, edge, bends, { weights, start, kick, pressure, pointer });
    edges.set(canvas, edge);
    canvas.dispatchEvent(new Event('signal-edge'));
    const moving =
      time < 1800 ||
      Math.abs(pressure - lift) > 0.002 ||
      kick > 0.003 ||
      1 - weights[mode]! > 0.001;
    previous = moving && !reduced ? now : 0;
    if (moving && !reduced) wake();
  }

  function wake() {
    if (!frame && visible && !document.hidden && !owner.aborted) {
      frame = requestAnimationFrame(paint);
    }
  }

  const size = new ResizeObserver(([entry]) => {
    if (!entry) return;
    width = entry.contentRect.width;
    height = entry.contentRect.height;
    const samples = Math.round(clamp(width / 5, 105, 390)) + 1;
    edge = new Float32Array(samples);
    bends = new Float32Array(samples);
    const ratio = Math.min(devicePixelRatio, 2, 2560 / Math.max(1, width));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    wake();
  });
  const visibility = new IntersectionObserver(([entry]) => {
    visible = !!entry?.isIntersecting;
    art.toggleAttribute('data-visible', visible);
    wake();
  });
  const theme = new MutationObserver(wake);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  size.observe(canvas);
  visibility.observe(art);
  motion.addEventListener('change', wake, { signal: owner });
  document.addEventListener('visibilitychange', wake, { signal: owner });
  owner.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(frame);
      visibility.disconnect();
      size.disconnect();
      theme.disconnect();
    },
    { once: true },
  );

  const point = (e: PointerEvent) => {
    if (motion.matches) return;
    const rect = canvas.getBoundingClientRect();
    pointer = clamp((e.clientX - rect.left) / rect.width);
    lift = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
    wake();
  };
  canvas.addEventListener('pointermove', point, { signal: owner });
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (motion.matches) return;
      point(e);
      kick = 1;
    },
    { signal: owner },
  );
  for (const event of ['pointerleave', 'pointerup', 'pointercancel'])
    canvas.addEventListener(
      event,
      () => {
        if (!lift) return;
        lift = 0;
        wake();
      },
      { signal: owner },
    );
  const buttons = art.querySelectorAll('button');
  buttons.forEach((button, index) =>
    button.addEventListener(
      'click',
      () => {
        mode = index;
        pointer = 0.5;
        lift = 0;
        kick = motion.matches ? 0 : 1;
        buttons.forEach((next, i) => next.setAttribute('aria-pressed', String(i === index)));
        wake();
      },
      { signal: owner },
    ),
  );
}
