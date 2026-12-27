import { onPage } from '../scripts/page';
import { caret } from './caret';
import { orbit } from './orbit';
import { signal as soundscape } from './signal';

onPage((signal) => {
  const variant = document.documentElement.dataset.concept;
  const studio = document.querySelector<HTMLElement>('.studio')!;
  studio.querySelector(`[data-design="${variant}"]`)?.setAttribute('aria-current', 'true');
  studio.querySelector('[data-replay]')?.addEventListener(
    'click',
    () => {
      try {
        sessionStorage.removeItem('intro:v3');
      } catch {}
      scrollTo({ top: 0, behavior: 'instant' });
      location.reload();
    },
    { signal },
  );
  if (variant === 'original') return;
  const hero = document.querySelector<HTMLElement>('.hero:has(.concept-art)');
  if (hero) {
    if (variant === 'caret') caret(hero, signal);
    if (variant === 'orbit') orbit(hero, signal);
    if (variant === 'signal') soundscape(hero, signal);
  }
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const nodes = document.querySelectorAll<HTMLElement>(
    '.explore__link, .case__media, .part .label, .section-heading .label, .career__heading .label',
  );
  const reveal = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      reveal.unobserve(target);
      if (!motion.matches) target.classList.add('in-view');
    }
  });
  nodes.forEach((element) => reveal.observe(element));
  return () => reveal.disconnect();
});
