import { surface, tau, clamp, mix, arrow } from './surface';

const symbols = [
  'M12 1C13.5 9 15 10.5 23 12 15 13.5 13.5 15 12 23 10.5 15 9 13.5 1 12 9 10.5 10.5 9 12 1Z',
  'M2 17h4v-4h4V9h4V5h4V2M5 21h4v-4h4v-4h4V9h4M3 4h3v3H3zM18 18h3v3h-3z',
  'M2 8a2 2 0 0 1 2-2h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z',
  'M2 10v4m4-8v12m4-16v20m4-14v8m4-11v14m4-9v4',
];

// A fluted tube swept along a trefoil. Cache the lit cross-section, then depth-sort
// the ribs on each pose instead of applying hundreds of gradients every frame.
function enamel(matrix: boolean) {
  const stamp = document.createElement('canvas');
  stamp.width = stamp.height = 256;
  const ctx = stamp.getContext('2d')!;
  const paint = ctx.createRadialGradient(87, 58, 1, 128, 128, 128);
  const blue = [
    '#ffffff',
    '#ccdfff',
    '#769bff',
    '#365afb',
    '#1e30d6',
    '#101789',
    '#070b48',
    '#506cff',
    '#c0e0ff',
  ];
  const green = [
    '#ffffff',
    '#cdffe5',
    '#6efdab',
    '#16d472',
    '#008842',
    '#034128',
    '#01140e',
    '#16d472',
    '#bbffdd',
  ];
  [0, 0.16, 0.31, 0.49, 0.63, 0.77, 0.89, 0.967, 1].forEach((stop, i) =>
    paint.addColorStop(stop, (matrix ? green : blue)[i]!),
  );
  ctx.fillStyle = paint;
  ctx.beginPath();
  ctx.arc(128, 128, 127.5, 0, tau);
  ctx.fill();
  return stamp;
}

export function orbit(hero: HTMLElement, signal: AbortSignal) {
  const cs = document.documentElement.lang === 'cs';
  const art = hero.querySelector<HTMLElement>('.concept-art')!;
  const projects = Array.from(document.querySelectorAll<HTMLAnchorElement>('.work-scene')).slice(
    0,
    4,
  );
  if (!projects.length) return;
  const name = hero.querySelector<HTMLElement>('.name .glitch-label')!;
  name.innerHTML = '<span>Matěj</span><span>Teplý<i>.</i></span>';
  const role = hero.querySelector<HTMLElement>('.hero__copy .muted')!;
  role.prepend(hero.querySelector('.hero__portrait')!);
  hero.querySelector('.hero__identity')!.prepend(role);
  art.innerHTML = `
    <div class="orb-scene">
      <div class="orb-track"></div>
      <canvas aria-hidden="true"></canvas>
      ${projects.map((_, i) => `<button class="orb-node" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${symbols[i]}"/></svg></button>`).join('')}
    </div>
    <div class="orb-caption">
      <button type="button" aria-label="${cs ? 'Předchozí projekt' : 'Previous project'}">${arrow(180)}</button>
      <a aria-live="polite"><small></small><strong></strong>${arrow(-45)}</a>
      <button type="button" aria-label="${cs ? 'Další projekt' : 'Next project'}">${arrow(0)}</button>
    </div>`;
  const canvas = art.querySelector('canvas')!;
  const nodes = Array.from(art.querySelectorAll<HTMLButtonElement>('.orb-node'));
  const caption = art.querySelector<HTMLAnchorElement>('.orb-caption a')!;
  const titles = projects.map((item) => item.querySelector('h3')!.textContent!.trim());
  let target = 0;
  let angle = -0.65;
  let x = 0,
    y = 0,
    tx = 0,
    ty = 0;
  let intro = 0;
  let stamp: HTMLCanvasElement;
  let wasGreen: boolean;
  const wake = surface(canvas, signal, (ctx, w, h, dt, reduced) => {
    const green = document.documentElement.dataset.theme === 'matrix';
    if (!stamp || green !== wasGreen) stamp = enamel((wasGreen = green));
    const follow = reduced ? 1 : 1 - Math.exp(-dt / 105);
    angle = mix(angle, target, follow);
    x = mix(x, reduced ? 0 : tx, follow);
    y = mix(y, reduced ? 0 : ty, follow);
    intro = reduced ? 1 : clamp(intro + dt / 1080);
    const lag = (1 - intro) ** 3;
    const a = (angle * Math.PI) / 2 + x * 0.39 - 0.23;
    const b = y * 0.52 + 0.16 + lag * 1.1;
    const size = Math.min(w, h) * 0.126;
    const points = [];
    for (let i = 0; i < 320; i++) {
      const t = (i * tau) / 320;
      const r = (2.12 + 0.8 * Math.cos(3 * t)) * (1 - lag * 0.46);
      const u = r * Math.cos(2 * t + a);
      const v = r * Math.sin(2 * t + a);
      const z = 1.16 * Math.sin(3 * t) + lag * 1.2 * Math.cos(t);
      const depth = z * Math.cos(b) - v * Math.sin(b);
      const perspective = 11 / (11 - depth);
      points.push({
        x: w / 2 + u * size * perspective,
        y: h / 2 + (v * Math.cos(b) + z * Math.sin(b)) * size * perspective,
        z: depth,
        r: size * (0.73 + 0.065 * Math.sin(t * 6 + angle)) * perspective * (1 - 0.68 * lag),
      });
    }
    points.sort((a, b) => a.z - b.z);
    for (const p of points) ctx.drawImage(stamp, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    nodes.forEach((node, i) => {
      const t = ((i - angle) * tau) / nodes.length + 2.45;
      const dx = Math.cos(t) * 0.455 * w,
        dy = Math.sin(t) * 0.365 * h;
      node.style.transform = `translate(-50%,-50%) translate(${dx * 0.92 + dy * 0.39}px,${dy * 0.92 - dx * 0.39}px) rotate(${Math.cos(t) * 12}deg) scale(${(1 - lag * 0.68) * (0.9 + 0.12 * Math.sin(t))})`;
    });
    return intro < 1 || Math.abs(target - angle) + Math.abs(tx - x) + Math.abs(ty - y) > 0.002;
  });
  const select = (step: number) => {
    target = step;
    const current = ((target % nodes.length) + nodes.length) % nodes.length;
    nodes.forEach((node, i) => node.setAttribute('aria-pressed', String(i === current)));
    caption.href = projects[current]!.getAttribute('href')!;
    caption.querySelector('small')!.textContent = '0' + (current + 1) + ' / 0' + nodes.length;
    caption.querySelector('strong')!.textContent = titles[current]!;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
      caption.animate(
        [
          { opacity: 0.25, translate: '0 6px' },
          { opacity: 1, translate: '0 0' },
        ],
        { duration: 280, easing: 'ease-out' },
      );
    wake();
  };
  nodes.forEach((node, i) => {
    node.setAttribute('aria-label', titles[i]!);
    node.addEventListener(
      'click',
      () => select(i - Math.round((i - target) / nodes.length) * nodes.length),
      { signal },
    );
  });
  art
    .querySelectorAll('.orb-caption button')
    .forEach((btn, i) =>
      btn.addEventListener('click', () => select(target + (i ? 1 : -1)), { signal }),
    );
  let down: number | undefined;
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      down = e.clientX;
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!e.isPrimary) return;
      const rect = canvas.getBoundingClientRect();
      tx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ty = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      if (down !== undefined) tx += clamp((e.clientX - down) / rect.width, -1, 1) * 4;
      wake();
    },
    { signal },
  );
  canvas.addEventListener(
    'pointerup',
    (e) => {
      if (down === undefined || !e.isPrimary) return;
      select(target + (e.clientX - down < -20 ? -1 : 1));
      down = undefined;
      tx = ty = 0;
      wake();
    },
    { signal },
  );
  for (const event of ['pointercancel', 'lostpointercapture', 'pointerleave'])
    canvas.addEventListener(
      event,
      () => {
        down = undefined;
        tx = ty = 0;
        wake();
      },
      { signal },
    );
  select(0);
}
