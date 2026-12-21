import type { CollectionEntry } from 'astro:content';
import { groups } from './site';

export const languages = ['en', 'cs'] as const;
export type Lang = (typeof languages)[number];

export const ui = {
  en: {
    services: 'Services',
    work: 'Work',
    about: 'About',
    contact: 'Contact',
    main: 'Main',
    menu: 'Menu',
    language: 'Language',
    theme: 'Switch theme',
    themeHint: 'Theme hint',
    themeSurprise: 'Try switching themes. You might find a surprise.',
    skip: 'Skip to content',
    privacy: 'Privacy',
    source: 'source',
    typography: 'set in',
    builtWith: 'built with',
    problem: 'problem',
    title: 'Matěj Teplý | AI engineering and training in Zlín',
    description:
      'I build document search tools and Android apps in Zlín. See my work on Czech grammar correction and offline transcription, or contact me about AI training.',
    allProjects: 'All projects',
    groups: 'Groups',
    caseStudy: 'project details',
    formerly: 'formerly',
    privateSource: 'source private',
    area: 'area',
    stack: 'stack',
    asOf: 'as of',
    story: ['Problem', 'Approach', 'Result'],
    example: 'example',
    links: 'Links',
    nextProject: 'Next project',
    next: 'next',
    mail: 'Mail me',
    copy: 'Copy email',
  },
  cs: {
    services: 'Služby',
    work: 'Projekty',
    about: 'O mně',
    contact: 'Kontakt',
    main: 'Hlavní navigace',
    menu: 'Menu',
    language: 'Jazyk',
    theme: 'Změnit motiv',
    themeHint: 'Nápověda k motivům',
    themeSurprise: 'Zkuste přepínat motiv. Možná objevíte překvapení.',
    skip: 'Přejít na obsah',
    privacy: 'Soukromí',
    source: 'zdrojový kód',
    typography: 'písmo',
    builtWith: 'vytvořeno v',
    problem: 'problém',
    title: 'Matěj Teplý | Vývoj a školení AI ve Zlíně',
    description:
      'Ve Zlíně vyvíjím vyhledávání v dokumentech a aplikace pro Android. Podívejte se na opravu české gramatiky a offline přepis nahrávek nebo mi napište o školení AI.',
    allProjects: 'Všechny projekty',
    groups: 'Kategorie',
    caseStudy: 'detail projektu',
    formerly: 'dříve',
    privateSource: 'neveřejný zdrojový kód',
    area: 'oblast',
    stack: 'technologie',
    asOf: 'stav projektu',
    story: ['Problém', 'Postup', 'Výsledek'],
    example: 'příklad',
    links: 'Odkazy',
    nextProject: 'Další projekt',
    next: 'další',
    mail: 'Napsat e-mail',
    copy: 'Kopírovat e-mail',
  },
};

export const groupLabels = {
  en: groups,
  cs: {
    ai: 'AI a jazyk',
    audio: 'Hudba a zvuk',
    tools: 'Vývojářské nástroje',
    web: 'Web',
    android: 'Android',
    extensions: 'Rozšíření prohlížeče',
    earlier: 'Starší a malé nástroje',
  },
};

const linkLabels: Record<string, string> = {
  Repository: 'Repozitář',
  Download: 'Stáhnout',
  'Live app': 'Otevřít aplikaci',
  Showcase: 'Prezentace',
  'Open the lab': 'Otevřít laboratoř',
  Website: 'Web',
  Open: 'Otevřít',
  'Project page': 'Stránka projektu',
  'Replay report': 'Zpráva z vyhodnocení',
};

export const projectText = (project: CollectionEntry<'projects'>['data'], lang: Lang) => ({
  ...project,
  ...(lang === 'cs' ? project.cs : {}),
  links: project.links.map((link) => ({
    ...link,
    label: lang === 'cs' ? (linkLabels[link.label] ?? link.label) : link.label,
  })),
});
