import Matter from 'matter-js';
import { watchSignalEdge } from './signal';

const { Bodies, Body, Composite, Engine, Sleeping } = Matter;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const step = 1000 / 120;

function createScene(title: HTMLElement, name: string, canvas: HTMLCanvasElement) {
  // Document coordinates keep the play area attached to the hero while scrolling.
  const box = title.getBoundingClientRect();
  const top = box.top + scrollY;
  const em = parseFloat(getComputedStyle(title).fontSize);
  const width = document.body.clientWidth;
  const ribbon = canvas.getBoundingClientRect();
  const waveTop = ribbon.top + scrollY;
  let floor = waveTop + ribbon.height;
  const ceiling = document.querySelector('.header')!.getBoundingClientRect().height;
  const engine = Engine.create({ enableSleeping: true, gravity: { x: 0, y: 1.95, scale: 0.001 } });
  const wall = (x: number, y: number, w: number, h: number, radius = 0) =>
    Bodies.rectangle(x, y, w, h, { isStatic: true, chamfer: { radius } });
  const scenery: Matter.Body[] = [];
  let panel: Matter.Bounds | undefined;
  const range = document.createRange();
  for (const element of document.querySelectorAll(
    '.hero__actions a, .hero .ask, .hero .workbench, .hero__portrait, .hero .statement',
  )) {
    const rect = element.getBoundingClientRect();
    if (!rect.width) continue;
    const x = rect.left + rect.width / 2;
    const y = rect.top + scrollY + rect.height / 2;
    if (element.matches('.hero__portrait')) {
      scenery.push(Bodies.circle(x, y, rect.width / 2, { isStatic: true }));
    } else if (element.matches('.statement')) {
      // Exclude the blank space beside each line of a wrapping job title.
      for (const role of element.children) {
        range.selectNodeContents(role);
        for (const r of range.getClientRects()) {
          scenery.push(
            wall(r.left + r.width / 2, r.top + scrollY + r.height / 2, r.width, r.height, 3),
          );
        }
      }
    } else if (element.matches('.ask, .workbench')) {
      // Narrow gutters cannot fit a letter. Close them instead of trapping it.
      if (rect.left < em && width - rect.right < em) floor = rect.top + scrollY;
      else {
        const right = width - rect.right < em ? width : rect.right;
        const card = wall((rect.left + right) / 2, y, right - rect.left, rect.height, 20);
        scenery.push(card);
        panel = card.bounds;
      }
    } else {
      scenery.push(wall(x, y, rect.width, rect.height, 20));
    }
  }
  const margin = em * 0.1;
  // The full-width mobile panel already stops the pieces above the wave.
  const count = floor > waveTop ? Math.ceil(width / 18) : 0;
  const pitch = width / Math.max(1, count);
  const surface = Array.from({ length: count }, (_, i) =>
    wall((i + 0.5) * pitch, waveTop + 50, 2 * pitch, 100),
  );
  scenery.push(
    ...surface,
    wall(margin - 50, floor / 2, 100, floor),
    wall(width - margin + 50, floor / 2, 100, floor),
    wall(width / 2, floor + 50, width, 100),
    wall(width / 2, ceiling - 50, width, 100),
  );

  // Measure the unsplit name to preserve kerning, even during the intro scramble.
  const layer = document.createElement('span');
  layer.className = 'name-parts no-print';
  const text = document.createTextNode(name);
  layer.append(text);
  title.after(layer);
  const glyphs = Array.from(name, (letter, i) => {
    range.setStart(text, i);
    range.setEnd(text, i + 1);
    return { letter, i, rect: range.getBoundingClientRect() };
  });
  layer.replaceChildren();
  const pieces = glyphs.flatMap(({ letter, i, rect }) => {
    if (letter === ' ') return [];
    // Preserve the actual caron, dot and acute with complementary clips in
    // the gap above Mona Sans's x-height. Each gets its own body and handle.
    const split = 'ějý'.includes(letter);
    return (split ? [false, true] : [false]).map((mark) => {
      const element = document.createElement('span');
      element.className = 'name-piece';
      const ink = document.createElement('span');
      ink.textContent = letter;
      const start = mark || 'MTl'.includes(letter) ? 0.13 : letter === 't' ? 0.17 : 0.33;
      const end = mark ? 0.28 : 'jpyý'.includes(letter) ? 1.04 : 0.87;
      const h = em * (end - start);
      const w = mark ? em * (letter === 'ě' ? 0.44 : 0.21) : rect.width;
      const home = { x: rect.left + rect.width / 2, y: top + (em * (start + end)) / 2 };
      element.style.width = w + 'px';
      element.style.height = h + 'px';
      ink.style.top = -start + 'em';
      if (split)
        ink.style.clipPath = mark
          ? 'inset(-0.2em -0.2em calc(100% - 0.3em))'
          : 'inset(0.3em -0.2em -0.2em)';
      element.append(ink);
      layer.append(element);
      const body = Bodies.rectangle(home.x, home.y, w, h, {
        chamfer: { radius: Math.min(w, h) * 0.22 },
        friction: 0.43,
        restitution: mark ? 0.64 : 0.44,
        frictionAir: 0.006,
        sleepThreshold: 32,
      });
      const spread = Math.min(1, width / 900);
      const outward = Math.max(0, i - 7) * clamp((width - 900) / 4, 0, 110);
      const velocity = {
        x: (((i - 4.5) * 78 + outward + (mark ? -85 : 0)) * spread) / 60,
        y: mark ? -4.6 * Math.sqrt(spread) : -((i * 31) % 105) / 60,
      };
      const spin = (mark ? -0.12 : 0.056) * (i < 5 ? -1 : 1);
      return { element, body, home, w, h, velocity, spin };
    });
  });
  Composite.add(engine.world, [...scenery, ...pieces.map((p) => p.body)]);

  type Piece = (typeof pieces)[number];
  let held:
    | {
        piece: Piece;
        id: number;
        dx: number;
        dy: number;
        x: number;
        y: number;
        time: number;
        vx: number;
        vy: number;
      }
    | undefined;
  let returning = true;
  let frame = 0,
    last = 0,
    accumulated = 0;

  const draw = () => {
    for (const { element, body, w, h } of pieces) {
      const x = body.position.x - box.left - w / 2;
      const y = body.position.y - top - h / 2;
      element.style.transform = `translate3d(${x}px,${y}px,0) rotate(${body.angle}rad)`;
    }
  };
  const pause = () => {
    cancelAnimationFrame(frame);
    frame = last = accumulated = 0;
  };
  const dispose = () => {
    unwatch();
    pause();
    layer.remove();
    Engine.clear(engine);
    Composite.clear(engine.world, false);
  };
  const tick = (now: number) => {
    frame = 0;
    const dt = last ? Math.min(50, now - last) : 1000 / 60;
    last = now;
    if (returning) {
      // Pull from the actual resting or thrown pose, by the shortest rotation.
      const retain = Math.exp(-dt / 90);
      let settled = true;
      for (const { body, home } of pieces) {
        const dx = (body.position.x - home.x) * retain;
        const dy = (body.position.y - home.y) * retain;
        const angle = Math.atan2(Math.sin(body.angle), Math.cos(body.angle)) * retain;
        Body.setPosition(body, { x: home.x + dx, y: home.y + dy });
        Body.setAngle(body, angle);
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(angle) * em > 0.35) settled = false;
      }
      if (settled) {
        pause();
        layer.hidden = true;
        return;
      }
    } else {
      accumulated += dt;
      while (accumulated >= step) {
        Engine.update(engine, step);
        // A fast mode change can sweep an entire segment past a tiny accent
        // between physics steps. Keep the centre on the playable side.
        for (const { body, w, h } of pieces) {
          if (body.isStatic || body.position.y < waveTop) continue;
          const x = body.position.x;
          const y = heightAt(x);
          if (body.position.y <= y) continue;
          Body.setPosition(body, { x, y: y - Math.min(w, h) / 2 });
          if (body.velocity.y > 0) Body.setVelocity(body, { x: body.velocity.x, y: 0 });
        }
        accumulated -= step;
      }
    }
    const moving = returning || pieces.some((p) => !p.body.isSleeping && !p.body.isStatic);
    // Keep a viewport of headroom for fast reversals. Always draw the final
    // pose, even when the letters settle while the hero is far offscreen.
    if (!moving || scrollY <= floor + innerHeight) draw();
    if (moving) wake();
    else pause();
  };
  function wake() {
    if (!frame && !document.hidden && !layer.hidden) frame = requestAnimationFrame(tick);
  }

  // Moving or releasing a support must wake letters that settled during a long hold.
  const wakePile = () => {
    for (const { body } of pieces) Sleeping.set(body, false);
    wake();
  };
  let edge: Float32Array | undefined;
  const heightAt = (x: number) => {
    if (!edge) return Math.min(waveTop, floor);
    const index = clamp((x / width) * (edge.length - 1), 0, edge.length - 1);
    const i = Math.floor(index);
    const y = edge[i]!;
    return waveTop + y + ((edge[i + 1] ?? y) - y) * (index - i);
  };
  // A held body is static. Follow the moving surface even if the pointer stops.
  const dragPosition = ({
    piece: { body, w, h },
    x: targetX,
    y: targetY,
  }: NonNullable<typeof held>) => {
    const c = Math.abs(Math.cos(body.angle)),
      s = Math.abs(Math.sin(body.angle));
    const rx = (w * c + h * s) / 2,
      ry = (h * c + w * s) / 2;
    let x = clamp(targetX, margin + rx, width - margin - rx);
    const limit = heightAt(x) - ry;
    let y = clamp(targetY, ceiling + ry, limit);
    if (
      panel &&
      x + rx > panel.min.x &&
      x - rx < panel.max.x &&
      y + ry > panel.min.y &&
      y - ry < panel.max.y
    ) {
      // Pick the nearest accessible edge, including the underside of the form.
      const side =
        panel.max.x + 2 * rx + margin < width && x > (panel.min.x + panel.max.x) / 2
          ? panel.max.x + rx
          : panel.min.x - rx;
      const vertical =
        panel.max.y + ry <= limit && y > (panel.min.y + panel.max.y) / 2
          ? panel.max.y + ry
          : panel.min.y - ry;
      if (Math.abs(side - x) < Math.abs(vertical - y)) x = side;
      else y = vertical;
    }
    return { x, y };
  };
  const unwatch = count
    ? watchSignalEdge(canvas, (samples) => {
        edge = samples;
        // Overlap short, sloped supports so even the dot of the j can roll across seams.
        let left = heightAt(0);
        surface.forEach((segment, i) => {
          const right = heightAt((i + 1) * pitch);
          const angle = Math.atan2(right - left, pitch);
          Body.setAngle(segment, angle);
          Body.setPosition(segment, {
            x: (i + 0.5) * pitch - 50 * Math.sin(angle),
            y: (left + right) / 2 + 50 * Math.cos(angle),
          });
          left = right;
        });
        if (held) Body.setPosition(held.piece.body, dragPosition(held));
        if (!returning) wakePile();
      })
    : () => {};
  const drop = (e?: PointerEvent) => {
    if (!held || (e && e.pointerId !== held.id)) return;
    const { piece, id, dx, dy, time, vx, vy } = held;
    held = undefined;
    delete piece.element.dataset.held;
    if (piece.element.hasPointerCapture(id)) piece.element.releasePointerCapture(id);
    Body.setStatic(piece.body, false);
    wakePile();
    const throwIt = e?.type === 'pointerup' && e.timeStamp - time < 100;
    Body.setVelocity(piece.body, throwIt ? { x: vx, y: vy } : { x: 0, y: 0 });
    Body.setAngularVelocity(
      piece.body,
      throwIt ? clamp((dx * vy - dy * vx) / (em * em), -0.23, 0.23) : 0,
    );
  };
  for (const piece of pieces) {
    const { element, body } = piece;
    element.onpointerdown = (e) => {
      if (held || returning || e.button !== 0) return;
      // The enlarged touch area of a neighbour can overlap a small accent.
      const point = { x: e.pageX, y: e.pageY };
      const target = pieces.find((p) => Matter.Vertices.contains(p.body.vertices, point)) ?? piece;
      target.element.setPointerCapture(e.pointerId);
      target.element.dataset.held = '';
      Body.setStatic(target.body, true);
      held = {
        piece: target,
        id: e.pointerId,
        x: target.body.position.x,
        y: target.body.position.y,
        dx: e.pageX - target.body.position.x,
        dy: e.pageY - target.body.position.y,
        time: e.timeStamp,
        vx: 0,
        vy: 0,
      };
    };
    element.onpointermove = (e) => {
      if (!held || held.id !== e.pointerId) return;
      held.x = e.pageX - held.dx;
      held.y = e.pageY - held.dy;
      const { x, y } = dragPosition(held);
      const scale = 1000 / 60 / Math.max(8, e.timeStamp - held.time);
      held.vx = clamp((x - body.position.x) * scale, -22, 22);
      held.vy = clamp((y - body.position.y) * scale, -22, 22);
      held.time = e.timeStamp;
      Body.setPosition(body, { x, y });
      wakePile();
    };
    element.onpointerup = element.onpointercancel = element.onlostpointercapture = drop;
  }
  draw();
  return {
    dispose,
    width,
    pause: () => {
      drop();
      pause();
    },
    wake,
    setReturning(value: boolean) {
      if (value === returning) return;
      drop();
      returning = value;
      if (!value) {
        layer.hidden = false;
        for (const { body, velocity, spin } of pieces) {
          Sleeping.set(body, false);
          Body.setVelocity(body, velocity);
          Body.setAngularVelocity(body, spin);
        }
      }
      wake();
    },
  };
}

export async function fallingName(title: HTMLElement, signal: AbortSignal) {
  const name = title.closest<HTMLElement>('[data-text]')?.dataset.text;
  const canvas = document.querySelector<HTMLCanvasElement>('.signal canvas');
  if (!name || !canvas) return;
  // A first scroll can arrive during the delayed page entrance, 10px below
  // the final position. Measure after that translation is gone.
  const entrance = canvas
    .parentElement!.getAnimations()
    .find((a) => a instanceof CSSAnimation && a.animationName === 'page-enter');
  if (entrance) await entrance.finished.catch(() => {});
  if (signal.aborted) return;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let scene: ReturnType<typeof createScene> | undefined;
  let measured = false;
  const clear = () => {
    scene?.dispose();
    scene = undefined;
  };
  const scroll = () => {
    if (!measured || motion.matches || document.hidden) return;
    if (scrollY <= 18) scene?.setReturning(true);
    else if (scrollY > 40) {
      scene ??= createScene(title, name, canvas);
      scene.setReturning(false);
    }
  };
  const hero = title.closest('.hero')!;
  const resize = new ResizeObserver((entries) => {
    // Let the first observation build the scene. A scroll can arrive first
    // and would otherwise build a second physics world in the same frame.
    measured = true;
    // At the maximum hero width only the outer walls and page margins move.
    if (
      scene?.width === document.body.clientWidth &&
      entries.every((e) => e.target === document.body)
    )
      return;
    clear();
    scroll();
  });
  resize.observe(hero);
  resize.observe(canvas);
  resize.observe(document.body);
  motion.addEventListener('change', () => (motion.matches ? clear() : scroll()), { signal });
  window.addEventListener('scroll', scroll, { passive: true, signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) scene?.pause();
      else {
        scroll();
        scene?.wake();
      }
    },
    { signal },
  );
  signal.addEventListener(
    'abort',
    () => {
      resize.disconnect();
      clear();
    },
    { once: true },
  );
}
