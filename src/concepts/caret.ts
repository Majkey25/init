/** Variant A: one caret resolves the portrait, bends the name and scrubs the project reel. */

const REST = 0.5; // Portrait share left of the resting caret: one eye photographed, one engraved.
const SWEEP = 1500;
const SAMPLES = 128;
const BLEED = 1.4; // The engraving canvas is wider than the portrait, so loose strokes can drift.

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const ramp = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const make = (className: string, tag = 'span') => {
  const element = document.createElement(tag);
  element.className = className;
  return element;
};

function readPixels(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SAMPLES;
  const context = canvas.getContext('2d');
  if (!context) return;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, SAMPLES, SAMPLES);
  return context.getImageData(0, 0, SAMPLES, SAMPLES).data;
}

/** Stroke weight per sample. The neutral studio backdrop drops out and leaves a cutout. */
function toTones(pixels: Uint8ClampedArray, dark: boolean) {
  return Float32Array.from({ length: SAMPLES * SAMPLES }, (_, index) => {
    const [r = 0, g = 0, b = 0, a = 0] = pixels.subarray(index * 4, index * 4 + 4);
    const light = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
    const backdrop = ramp(0.56, 0.64, light) * (1 - ramp(0.05, 0.12, chroma));
    const weight = dark ? (light - 0.12) / 0.62 : (0.84 - light) / 0.62;
    return (a / 255) * (1 - backdrop) * clamp(weight);
  });
}

/** Trace the portrait right of the caret: fine lines beside it, loose coarse strokes further out. */
function engrave(path: Pick<Path2D, 'rect'>, tones: Float32Array, size: number, cut: number) {
  const unit = size / SAMPLES;
  const stroke = (x: number, y: number, width: number, height: number, fill: number) => {
    let sum = 0;
    for (let row = y; row < y + height; row++)
      for (let column = x; column < x + width; column++) sum += tones[row * SAMPLES + column]!;
    const tone = sum / (width * height);
    if (tone < 0.05) return;
    const distance = (x + width / 2) / SAMPLES - cut;
    // The drift peaks at the portrait edge, so strokes never reach the copy beside it.
    const center = (cut + distance + 0.3 * (distance / (1 - cut)) ** 3) * size;
    const thickness = width * unit * fill * tone ** 1.1;
    const gap = width > 2 ? height * unit * 0.16 : -0.3; // Fine segments overlap into one line.
    path.rect(center - thickness / 2, y * unit + gap / 2, thickness, height * unit - gap);
  };
  const visit = (x: number, y: number, step: number) => {
    const distance = (x + step / 2) / SAMPLES - cut;
    const noise = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    if (step > 2 && distance < (step === 8 ? 0.36 : 0.22) + noise * 0.07) {
      const half = step / 2;
      for (const [dx, dy] of [
        [0, 0],
        [half, 0],
        [0, half],
        [half, half],
      ] as const)
        visit(x + dx, y + dy, half);
    } else if (distance > 0) {
      if (step === 2) for (const row of [y, y + 1]) stroke(x, row, 2, 1, 0.86);
      else stroke(x, y, step, step, step === 4 ? 0.7 : 0.5);
    }
  };
  for (let y = 0; y < SAMPLES; y += 8) for (let x = 0; x < SAMPLES; x += 8) visit(x, y, 8);
}

/** Letter widths in em at the narrow, normal and wide cuts of Mona Sans. */
type Widths = readonly [narrow: number, normal: number, wide: number];

const widthAt = ([narrow, normal, wide]: Widths, stretch: number) =>
  stretch < 100
    ? narrow + ((normal - narrow) * (stretch - 75)) / 25
    : normal + ((wide - normal) * (stretch - 100)) / 25;

/** Letters widen with distance from the caret, while the word always fills its measure. */
function fit(letters: readonly Widths[], distances: readonly number[], measure: number) {
  const at = (base: number) => distances.map((distance) => clamp(base + 60 * distance, 75, 125));
  let low = -60;
  let high = 125;
  for (let pass = 0; pass < 14; pass++) {
    const middle = (low + high) / 2;
    const total = at(middle).reduce((sum, value, i) => sum + widthAt(letters[i]!, value), 0);
    if (total > measure) high = middle;
    else low = middle;
  }
  return at(low);
}

/** The caret continues as the position marker of the project reel. */
function scrub(signal: AbortSignal) {
  const showcase = document.querySelector<HTMLElement>('.work-showcase');
  const stage = showcase?.querySelector<HTMLElement>('.work-stage');
  const reel = showcase?.querySelector<HTMLElement>('.work-reel');
  const controls = showcase?.querySelector<HTMLElement>('.work-controls');
  if (!showcase || !stage || !reel || !controls) return;

  // The arrow buttons and the focusable reel stay the accessible controls.
  const track = make('caret-scrub', 'div');
  track.setAttribute('aria-hidden', 'true');
  const ticks = Array.from({ length: (reel.children.length - 1) * 4 + 1 }, () =>
    make('caret-tick'),
  );
  track.append(...ticks, make('caret-mark'));
  controls.before(track);

  const read = () => {
    if (!showcase.classList.contains('is-pinned'))
      return { position: reel.scrollLeft, travel: reel.scrollWidth - reel.clientWidth };
    // Keep a signed offset so seeking also works before the stage reaches its sticky top.
    const padding = parseFloat(getComputedStyle(showcase).paddingTop);
    return {
      position:
        parseFloat(getComputedStyle(stage).top) - showcase.getBoundingClientRect().top - padding,
      travel: showcase.offsetHeight - stage.offsetHeight - padding,
    };
  };
  let frame = 0;
  const update = () => {
    frame = 0;
    const { position, travel } = read();
    const at = travel > 0 ? clamp(position / travel) : 0;
    track.style.setProperty('--at', String(at));
    ticks.forEach((tick, index) => {
      const near = Math.exp(-(((index / Math.max(1, ticks.length - 1) - at) / 0.05) ** 2));
      const idle = index % 4 ? 0.2 : 0.45;
      tick.style.transform = `scaleY(${(idle + (1 - idle) * near).toFixed(3)})`;
    });
  };
  const queue = () => {
    frame ||= requestAnimationFrame(update);
  };
  const seek = (event: PointerEvent) => {
    const bounds = track.getBoundingClientRect();
    const { position, travel } = read();
    const target = clamp((event.clientX - bounds.left) / bounds.width) * travel;
    if (showcase.classList.contains('is-pinned'))
      scrollTo({ top: scrollY + target - position, behavior: 'instant' });
    else reel.scrollTo({ left: target, behavior: 'instant' });
  };
  track.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    track.setPointerCapture(event.pointerId);
    seek(event);
  });
  track.addEventListener('pointermove', (event) => {
    if (track.hasPointerCapture(event.pointerId)) seek(event);
  });
  addEventListener('scroll', queue, { passive: true, signal });
  reel.addEventListener('scroll', queue, { passive: true, signal });
  const sizes = new ResizeObserver(queue);
  sizes.observe(showcase);
  sizes.observe(reel);
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    sizes.disconnect();
  });
}

function open(hero: HTMLElement, portrait: HTMLImageElement, signal: AbortSignal) {
  const heading = hero.querySelector<HTMLElement>('h1.name');
  const label = heading?.querySelector<HTMLElement>('.glitch-label');
  const art = hero.querySelector<HTMLElement>('.concept-art');
  const canvas = make('caret-engraving', 'canvas') as HTMLCanvasElement;
  const context = canvas.getContext('2d');
  const pixels = readPixels(portrait);
  if (!heading || !label || !art || !context || !pixels) return;

  // The name exists twice: in ink on the page and as a negative over the resolved photo.
  const text = label.dataset.text ?? '';
  const setName = () => {
    const name = make('caret-name');
    for (const word of text.split(' ')) {
      const group = make('caret-word');
      for (const letter of word) {
        const glyph = make('caret-letter');
        glyph.textContent = letter;
        group.append(glyph);
      }
      name.append(group);
    }
    return name;
  };
  const ink = setName();
  const negative = make('name caret-negative', 'div');
  negative.append(setName());
  const line = make('caret-line', 'div');
  art.setAttribute('aria-hidden', 'true');
  art.append(canvas, make('caret-beam', 'div'), negative, line);
  label.append(ink);

  const letterNodes = (name: Element) => [...name.querySelectorAll<HTMLElement>('.caret-letter')];
  const copies = letterNodes(negative);
  const letters = letterNodes(ink).map((node, index) => ({
    nodes: [node, copies[index]!],
    widths: [0, 0, 0] as [number, number, number],
    x: 0,
  }));
  let start = 0;
  const words = [...ink.children].map((node) => {
    const own = letters.slice(start, (start += node.children.length));
    return { node: node as HTMLElement, letters: own, measure: 0 };
  });

  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const box = { left: 0, width: 1, disc: 0, size: 1, exit: 1, top: 0, bottom: 0 };
  let tones = new Float32Array();
  let color = '';
  let pointer: { x: number; onArt: boolean } | undefined;
  let cut = REST;
  let shown = 0;
  let focus = 0;
  let sweep = quiet.matches ? 1 : 0;
  let last = 0;
  let frame = 0;

  const draw = () => {
    hero.style.setProperty('--cut', shown.toFixed(4));
    const scale = canvas.width / (box.size * BLEED);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, box.size * BLEED, box.size);
    context.fillStyle = color;
    context.beginPath();
    engrave(context, tones, box.size, shown);
    context.fill();
  };
  const bend = () => {
    for (const word of words) {
      const distances = word.letters.map(({ x }) => Math.abs(x - focus) / (box.width / 2));
      const stretches = fit(
        word.letters.map(({ widths }) => widths),
        distances,
        word.measure,
      );
      word.letters.forEach(({ nodes }, index) => {
        const value = `${stretches[index]!.toFixed(1)}%`;
        for (const node of nodes)
          if (node.style.fontStretch !== value) node.style.fontStretch = value;
      });
    }
  };
  const tick = (now: number) => {
    const elapsed = Math.max(0, now - last);
    last = now;
    const still = quiet.matches;
    const blend = still ? 1 : 1 - Math.exp(-elapsed / 110);
    sweep = still ? 1 : Math.min(1, sweep + elapsed / SWEEP);
    // Scrolling away finishes the pass, so the portrait leaves fully resolved.
    const idle = still ? REST : REST + (1 - REST) * clamp(scrollY / box.exit);
    const target = pointer?.onArt ? clamp((pointer.x - box.disc) / box.size) : idle;
    cut += (target - cut) * blend;
    shown = cut * ramp(0, 1, sweep);
    const aim = pointer?.x ?? box.disc + shown * box.size;
    focus += (aim - focus) * blend;
    const settled = sweep === 1 && Math.abs(target - cut) < 5e-4 && Math.abs(aim - focus) < 0.3;
    if (settled) {
      shown = cut = target;
      focus = aim;
      line.classList.add('is-set');
    }
    draw();
    bend();
    frame = settled ? 0 : requestAnimationFrame(tick);
  };
  const wake = () => {
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const measure = () => {
    const bounds = hero.getBoundingClientRect();
    const disc = portrait.getBoundingClientRect();
    const name = heading.getBoundingClientRect();
    const em = parseFloat(getComputedStyle(heading).fontSize);
    Object.assign(box, {
      left: bounds.left,
      width: bounds.width,
      disc: disc.left - bounds.left,
      size: disc.width,
      exit: (disc.bottom + scrollY) * 0.8,
      top: name.top + scrollY,
      bottom: name.bottom + scrollY,
    });
    for (const word of words) {
      const { left, width } = word.node.getBoundingClientRect();
      // Every letter overlaps its neighbours by the tracking set in caret.css.
      word.measure = width / em + 0.016 * word.letters.length;
      word.letters.forEach((letter, index) => {
        letter.x = left - bounds.left + ((index + 0.5) * width) / word.letters.length;
      });
    }
    const density = Math.min(2, devicePixelRatio);
    canvas.width = Math.round(box.size * BLEED * density);
    canvas.height = Math.round(box.size * density);
    if (!pointer) focus = box.disc + shown * box.size;
    // Resizing clears the canvas, so redraw before the browser paints.
    draw();
    bend();
    wake();
  };
  const paint = () => {
    const style = getComputedStyle(canvas);
    color = style.color;
    tones = toTones(pixels, style.colorScheme === 'dark');
    wake();
  };

  // Letter widths scale with the font size, so one reading per cut is enough.
  const em = parseFloat(getComputedStyle(heading).fontSize);
  [75, 100, 125].forEach((stretch, cutIndex) => {
    for (const { nodes } of letters) nodes[0]!.style.fontStretch = `${stretch}%`;
    for (const { nodes, widths } of letters)
      widths[cutIndex] = nodes[0]!.getBoundingClientRect().width / em;
  });
  paint();
  measure();
  if (scrollY > box.exit) sweep = 1;
  const sizes = new ResizeObserver(measure);
  sizes.observe(hero);
  const theme = new MutationObserver(paint);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  const point = (event: PointerEvent) => {
    if (quiet.matches) return;
    const x = event.clientX - box.left;
    const overPortrait = x >= box.disc && x <= box.disc + box.size;
    pointer = {
      x,
      onArt: event.pageY <= box.bottom && (overPortrait || event.pageY >= box.top),
    };
    wake();
  };
  const release = () => {
    pointer = undefined;
    wake();
  };
  hero.addEventListener('pointerdown', point, { signal });
  hero.addEventListener('pointermove', point, { passive: true, signal });
  hero.addEventListener('pointerleave', release, { signal });
  // A resting mouse must not hold the caret back while the page scrolls.
  addEventListener('scroll', release, { passive: true, signal });
  quiet.addEventListener('change', release, { signal });
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    sizes.disconnect();
    theme.disconnect();
  });
}

export function caret(hero: HTMLElement, signal: AbortSignal) {
  if (signal.aborted) return;
  scrub(signal);
  const portrait = hero.querySelector<HTMLImageElement>('.hero__portrait');
  if (!portrait) return;
  // Without a decoded portrait, caret.css keeps its complete static layout.
  // fonts.ready can resolve before first layout requests the variable font.
  const family = getComputedStyle(hero).fontFamily;
  Promise.all([portrait.decode(), document.fonts.load(`800 32px ${family}`, 'Matěj Teplý')]).then(
    () => {
      if (!signal.aborted) open(hero, portrait, signal);
    },
    () => {},
  );
}
