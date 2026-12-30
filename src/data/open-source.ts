interface Text {
  cs: string;
  en: string;
}

interface Contribution {
  project: string;
  href: string;
  text: Text;
  changes?: (Text & { href: string })[];
  /** More merged pull requests exist than `changes` lists. */
  more?: boolean;
}

const merged = (repository: string) =>
  `https://github.com/${repository}/pulls?q=is%3Apr+is%3Amerged+author%3AMajkey25`;
const proposed = (repository: string) =>
  `https://github.com/${repository}/pulls?q=is%3Apr+author%3AMajkey25`;
const pull = (repository: string, number: number) =>
  `https://github.com/${repository}/pull/${number}`;

const t3code = 'pingdotgg/t3code';
const tone3000 = 'tone-3000/nam-a2-engine';
const musicMetadata = 'Borewit/music-metadata';
const nushell = 'nushell/nu_scripts';

// Public PRs that maintainers merged outside my account, my school (StudentTraineeCenter)
// and the T3 theme gallery, which merges themes automatically. Verified 30 December 2026.
export const openSource = {
  merged: 40,
  repositories: 18,
  search:
    'https://github.com/search?q=author%3AMajkey25+is%3Apr+is%3Amerged+is%3Apublic+-user%3AMajkey25+-user%3AStudentTraineeCenter+-repo%3ASunkenInTime%2Ft3-themes&type=pullrequests',
  openSearch:
    'https://github.com/search?q=author%3AMajkey25+is%3Apr+is%3Aopen+draft%3Afalse+is%3Apublic+-user%3AMajkey25&type=pullrequests',
} as const;

export const contributions: Contribution[] = [
  {
    project: 'T3 Code',
    href: merged(t3code),
    text: {
      cs: 'Načtení starších zpráv v jednom dlouhém vlákně trvalo 24 sekund. Server při něm četl i výstupy nástrojů, které nikdo neotevřel. Teď je přeskočí.',
      en: 'Loading earlier messages in one long thread took 24 seconds. The server was reading tool output that nobody had opened. Now it skips it.',
    },
    changes: [
      { cs: 'starší zprávy', en: 'earlier messages', href: pull(t3code, 62974) },
      { cs: 'hledání v dlouhých výpisech', en: 'search in long logs', href: pull(t3code, 61409) },
      { cs: 'předčítání', en: 'Read Aloud', href: pull(t3code, 62517) },
      { cs: 'JSX v přiloženém kódu', en: 'JSX in attached code', href: pull(t3code, 62578) },
      { cs: 'čínské a korejské diffy', en: 'Chinese and Korean diffs', href: pull(t3code, 65977) },
    ],
    more: true,
  },
  {
    project: 'TONE3000',
    href: merged(tone3000),
    text: {
      cs: 'Engine A2 přehrává modely kytarových aparátů. Na mikrokontrolerech teď při startu provede asi 40× méně instrukcí. Zrychlil jsem ho i na Windows.',
      en: 'The A2 engine plays guitar amp models. On microcontrollers it now starts with about 40 times fewer instructions. I also made it faster on Windows.',
    },
    changes: [
      { cs: 'mikrokontrolery', en: 'microcontrollers', href: pull(tone3000, 12) },
      { cs: 'Windows', en: 'Windows', href: pull(tone3000, 10) },
      { cs: 'Clang', en: 'Clang', href: pull(tone3000, 17) },
    ],
  },
  {
    project: 'music-metadata',
    href: merged(musicMetadata),
    text: {
      cs: 'Opravil jsem výpočet délky některých nahrávek AIFF a čtení formátu WavPack. Zrychlil jsem také zpracování MP4 a AAC.',
      en: 'I fixed the duration of some AIFF recordings and a WavPack parsing bug. I also sped up MP4 and AAC parsing.',
    },
    changes: [
      { cs: 'AIFF', en: 'AIFF', href: pull(musicMetadata, 3131) },
      { cs: 'WavPack', en: 'WavPack', href: pull(musicMetadata, 3208) },
      { cs: 'kapitoly v MP4', en: 'MP4 chapters', href: pull(musicMetadata, 3249) },
      { cs: 'hlavičky MP4', en: 'MP4 headers', href: pull(musicMetadata, 3256) },
      { cs: 'AAC', en: 'AAC', href: pull(musicMetadata, 3251) },
    ],
  },
  {
    project: 'Nushell',
    href: merged(nushell),
    text: {
      cs: 'Doplňování příkazů nově zná Bun, skripty z pnpm a skripty z npm i v podsložkách projektu.',
      en: 'Tab completion now knows Bun commands, pnpm scripts and npm scripts in nested project folders.',
    },
    changes: [
      { cs: 'Bun', en: 'Bun', href: pull(nushell, 1335) },
      { cs: 'npm', en: 'npm', href: pull(nushell, 1339) },
      { cs: 'pnpm', en: 'pnpm', href: pull(nushell, 1342) },
    ],
  },
  {
    project: 'Oh My Zsh',
    href: pull('ohmyzsh/ohmyzsh', 14365),
    text: {
      cs: 'Když jste odinstalaci zrušili, výchozí shell už mohl být změněný. Skript se teď nejdřív zeptá.',
      en: 'If you cancelled the uninstall, your login shell could already have changed. The script now asks first.',
    },
  },
  {
    project: 'Pipenv',
    href: pull('pypa/pipenv', 7164),
    text: {
      cs: 'V prostředí s 600 nainstalovanými balíčky se příkaz pipenv sync zkrátil z 2,8 na 1,9 sekundy.',
      en: 'With 600 packages already installed, pipenv sync dropped from 2.8 to 1.9 seconds.',
    },
  },
  {
    project: 'smart_open',
    href: pull('piskvorky/smart_open', 1084),
    text: {
      cs: 'Čtení řádku o velikosti 4 MiB po malých částech se zkrátilo z 537 na 5 milisekund.',
      en: 'Reading a 4 MiB line in small pieces dropped from 537 to 5 milliseconds.',
    },
  },
  {
    project: 'pgcli',
    href: pull('dbcli/pgcli', 1722),
    text: {
      cs: 'Zpracování 100 dlouhých dotazů z historie pro našeptávání se zkrátilo z 322 na 20 milisekund.',
      en: 'Processing 100 long queries from the history for autocompletion dropped from 322 to 20 milliseconds.',
    },
  },
];

export const otherProjects = {
  bat: pull('sharkdp/bat', 4256),
  tone: pull('Tonejs/Tone.js', 1565),
  argus: pull('Ray-lea/Argus', 636),
  spacetime: pull('spencermountain/spacetime', 586),
  didl: merged('StevenLooman/python-didl-lite'),
  morphe:
    'https://github.com/search?q=org%3AMorpheApp+author%3AMajkey25+is%3Apr+is%3Amerged&type=pullrequests',
  piko: merged('crimera/piko'),
  imagemagick: pull('ImageMagick/Website', 191),
} as const;

export const inReview = {
  excalidraw: proposed('excalidraw/excalidraw'),
  whisper: proposed('openai/whisper'),
  mermaid: proposed('mermaid-js/mermaid'),
  jq: proposed('jqlang/jq'),
  jest: proposed('jestjs/jest'),
  rollup: proposed('rollup/rollup'),
  reactRouter: proposed('remix-run/react-router'),
} as const;
