import type { Lang } from '../i18n';

export const careerWindow = { start: 2021, recent: 2023, end: 2028 };

// Use the visible part of the bar so a sliver never shows a cut-off chevron.
export function careerArrows(
  bar: { start: number; end: number; ongoing: boolean },
  left: number,
  right: number,
  iconWidth: number,
) {
  const fits = Math.min(bar.end, right) - Math.max(bar.start, left) >= iconWidth;
  // Layout offsets round to whole pixels, while the viewport can have fractional edges.
  return {
    earlier: fits && bar.start < left - 1,
    later: fits && (bar.ongoing || bar.end > right + 1),
  };
}

// Both labels use the transition month. The last full month at OKsystem is January.
export const oksystemWhen = { cs: 'červen 2025 – únor 2027', en: 'Jun 2025 – Feb 2027' };
export const seznam = {
  start: '2027-02',
  role: { cs: 'AI produktový manažer', en: 'AI Product Manager' },
  when: { cs: 'Od února 2027', en: 'From Feb 2027' },
};

const monthIndex = (date: string) => {
  const [year, month] = date.split('-').map(Number);
  return year! * 12 + month! - 1;
};

export const careerRange = (start: string, end: string | null, firstYear = careerWindow.start) => {
  const first = firstYear * 12;
  const last = careerWindow.end * 12;
  const begin = monthIndex(start);
  const from = Math.max(first, Math.min(last, begin));
  // A named end month includes the whole month; ongoing work reaches the chart edge.
  const to = end === null ? last : Math.max(from, Math.min(last, monthIndex(end) + 1));
  const position = ((from - first) / (last - first)) * 100;
  return {
    clipped: begin < first && to > first,
    start: position,
    duration: to === last ? 100 - position : ((to - from) / (last - first)) * 100,
  };
};

export const getExperience = (lang: Lang) => {
  const cs = lang === 'cs';
  const month = new Intl.DateTimeFormat(lang, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const formatMonth = (date: string) => month.format(new Date(`${date}-01T00:00:00Z`));
  return [
    {
      start: '2021-09',
      end: '2025-05',
      label: cs ? 'Strojírenství · SPŠ Zlín' : 'Mechanical Engineering · SPŠ Zlín',
      logo: 'school' as const,
    },
    {
      start: '2022-11',
      end: '2025-02',
      label: cs ? 'Programování v Azure · STC' : 'Azure Programming · STC',
      logo: 'stc' as const,
      support: true,
    },
    {
      start: '2025-06',
      end: '2027-01',
      label: 'AI / Full-Stack · OKsystem',
      when: oksystemWhen[lang],
      logo: 'oksystem' as const,
    },
    {
      start: '2025-09',
      end: null,
      label: cs ? 'Softwarové inženýrství · UTB Zlín' : 'Software Engineering · UTB Zlín',
      logo: 'utb' as const,
    },
    {
      start: '2026-05',
      end: '2026-10',
      label: cs ? 'Bezpečnost AI a red teaming' : 'AI Safety & Red Teaming',
    },
    {
      start: seznam.start,
      end: null,
      label: `${seznam.role[lang]} · Seznam.cz`,
      logo: 'seznam' as const,
      when: seznam.when[lang],
    },
  ].map((entry) => ({
    ...entry,
    when:
      entry.when ??
      `${formatMonth(entry.start)} – ${entry.end === null ? (cs ? 'dosud' : 'present') : formatMonth(entry.end)}`,
  }));
};
