const duration = 1500;
const steps = (duration / 1000) * 60;

// Sample ballistic arcs once per release. Playback and reversal only change
// transform and opacity, without reading layout or running a frame loop.
function flight(
  cx: number,
  cy: number,
  width: number,
  height: number,
  index: number,
  mark: boolean,
  ledges: DOMRect[],
  viewport: number,
) {
  const frames: Keyframe[] = [];
  const spread = Math.min(1, viewport / 900);
  const gravity = 2250;
  const direction = index < 5 ? -1 : 1;
  // Fan out from the space. On wide layouts the last letters reach the chat.
  const outward = Math.max(0, index - 7) * Math.min(110, Math.max(0, viewport - 900) / 4);
  let vx = ((index - 4.5) * 55 + outward + (mark ? -85 : 0)) * spread;
  let vy = mark ? -260 * Math.sqrt(spread) : -((index * 31) % 105);
  let spin = (mark ? -1.9 : 1) * direction * (1.3 + ((index * 17) % 29) / 10);
  let x = cx;
  let y = cy;
  let angle = 0;
  let hits = 0;
  let next = 0;
  const dt = 1 / 60;
  for (let i = 0; i <= steps; i++) {
    const time = i * dt;
    const scale = 1 - Math.min(1, time * 2.5) * (mark ? 0.1 : 0.36);
    const previousHits = hits;
    if (i) {
      x += vx * dt;
      y += (vy + gravity * dt * 0.5) * dt;
      vy += gravity * dt;
      angle += spin * dt;
      const cos = Math.abs(Math.cos(angle));
      const sin = Math.abs(Math.sin(angle));
      const radius = (cos * height + sin * width) * scale * 0.5;
      const side = (cos * width + sin * height) * scale * 0.5;
      // Only catch a falling piece on the lip of each successive element.
      while (next < ledges.length && y + radius >= ledges[next]!.top) {
        const edge = ledges[next++]!;
        if (vy < 0 || x < edge.left || x > edge.right) continue;
        y = edge.top - radius;
        vy *= mark ? -0.5 : -0.38;
        vx *= 0.82;
        spin = -spin * 0.65 + vx * 0.012;
        hits++;
      }
      if (x < side || x > viewport - side) {
        x = Math.max(side, Math.min(viewport - side, x));
        vx *= -0.65;
        spin *= -0.7;
      }
    }
    // Interpolate between samples, keeping the exact contact frames.
    if (i % 2 && hits === previousHits) continue;
    frames.push({
      offset: i / steps,
      transform: `translate(${(x - cx).toFixed(2)}px, ${(y - cy).toFixed(2)}px) rotate(${angle.toFixed(3)}rad) scale(${scale.toFixed(3)})`,
      opacity: Math.max(
        0,
        Math.min(1, (steps - i) / 20, 1 - Math.min(time * 1.15, 0.52) - hits * 0.09),
      ),
    });
  }
  return frames;
}

export function fallingName(signal: AbortSignal) {
  const title = document.querySelector<HTMLElement>('.hero__identity [data-scramble]');
  const name = title?.closest<HTMLElement>('[data-text]')?.dataset.text;
  if (!title || !name || !title.animate) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let active: Animation[] = [];
  let layer: HTMLElement | undefined;
  let armed = scrollY <= 40;
  let width = innerWidth;

  const reset = () => {
    for (const animation of active) animation.cancel();
    active = [];
    layer?.remove();
    layer = undefined;
  };

  const release = () => {
    const box = title.getBoundingClientRect();
    if (box.bottom < -innerHeight * 0.45 || !box.width) return;
    const ledges = Array.from(
      document.querySelectorAll('.hero__actions a, .hero .ask, .hero .workbench'),
      (item) => item.getBoundingClientRect(),
    ).filter((r) => r.width);
    const range = document.createRange();
    for (const role of document.querySelectorAll('.hero .statement span')) {
      range.selectNodeContents(role);
      ledges.push(...range.getClientRects());
    }
    ledges.sort((a, b) => a.top - b.top);
    const viewport = document.documentElement.clientWidth;
    const em = parseFloat(getComputedStyle(title).fontSize);
    // Measure the full word with its real kerning, even mid-intro when the
    // visible label can still contain scrambled characters.
    layer = document.createElement('span');
    layer.style.cssText =
      'position:absolute;inset:0;white-space:nowrap;pointer-events:none;user-select:none';
    const text = document.createTextNode(name);
    layer.append(text);
    title.after(layer);
    const glyphs = Array.from(name, (letter, i) => {
      range.setStart(text, i);
      range.setEnd(text, i + 1);
      return { letter, i, rect: range.getBoundingClientRect() };
    });
    layer.replaceChildren();
    for (const { letter, i, rect } of glyphs) {
      if (letter === ' ') continue;
      // The gap above the x-height in Mona Sans separates the caron, dot
      // and acute. Two complementary clips keep their exact designed shapes.
      const split = 'ějý'.includes(letter);
      for (const mark of split ? [false, true] : [false]) {
        const piece = document.createElement('span');
        piece.textContent = letter;
        const center = mark ? 0.195 : split ? 0.59 : 0.5;
        piece.style.cssText = `position:absolute;top:0;left:${rect.left - box.left}px;transform-origin:50% ${center}em`;
        if (split)
          piece.style.clipPath = mark
            ? 'inset(-0.2em -0.2em calc(100% - 0.3em))'
            : 'inset(0.3em -0.2em -0.2em)';
        layer.append(piece);
        const frames = flight(
          rect.left + rect.width / 2,
          box.top + em * center,
          mark ? em * 0.25 : rect.width,
          em * (mark ? 0.15 : split ? 0.55 : 0.72),
          i,
          mark,
          ledges,
          viewport,
        );
        active.push(
          piece.animate(frames, {
            duration,
            delay: ((i * 43) % 115) + (mark ? 0 : 35),
            fill: 'both',
          }),
        );
      }
    }
    const restore = title.animate([{ opacity: 0 }, { opacity: 1 }], {
      delay: duration - 90,
      duration: 240,
      easing: 'ease-out',
      fill: 'both',
    });
    active.push(restore);
    restore.onfinish = reset;
  };
  const scroll = () => {
    if (scrollY < 12) {
      if (!armed && active.length) {
        for (const a of active) a.updatePlaybackRate(-2.5);
      }
      armed = true;
    } else if (armed && scrollY > 40) {
      armed = false;
      if (
        motion.matches ||
        document.hidden ||
        document.documentElement.classList.contains('intro-active')
      )
        return;
      if (active.length) {
        for (const a of active) a.updatePlaybackRate(1);
      } else release();
    }
  };
  window.addEventListener('scroll', scroll, { passive: true, signal });
  // Mobile browser chrome changes height during the very scroll that starts the fall.
  window.addEventListener(
    'resize',
    () => {
      if (innerWidth !== width) reset();
      width = innerWidth;
    },
    { signal },
  );
  motion.addEventListener('change', reset, { signal });
  document.addEventListener('visibilitychange', reset, { signal });
  return reset;
}
