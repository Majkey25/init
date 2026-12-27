import type { ImageMetadata } from 'astro';
import type { Lang } from './i18n';
import { slug } from './site';
import littleAI from './assets/projects/little-ai.png';
import horizons from './assets/projects/pixel-horizons.png';
import lensvia from './assets/projects/lensvia.png';
import analyzer from './assets/projects/music-analyzer.png';
import bass from './assets/projects/bass-foundry.png';
import airwave from './assets/projects/airwave-revival.png';
import factory from './assets/projects/little-clip-factory.png';
import margin from './assets/projects/margin.png';
import cameras from './assets/projects/local-camera-wall.jpg';
import board from './assets/projects/project-board.webp';
import scan from './assets/projects/scanglint.png';
import tuner from './assets/projects/intoniva.png';
import weather from './assets/projects/rainreel.png';
import band from './assets/projects/wethegods.jpg';
import glass from './assets/projects/skloservis-brod.jpg';

// Keep icons cacheable even when the same URL is used in the assistant's project data.
const icons = import.meta.glob<string>('./assets/project-icons/*.{svg,webp}', {
  eager: true,
  import: 'default',
  query: '?url&no-inline',
});

export function projectIcon(name: string) {
  const path = `./assets/project-icons/${slug(name)}`;
  const icon = icons[`${path}.svg`] ?? icons[`${path}.webp`];
  if (!icon) throw new Error(`Missing project icon for ${name} at ${path}.{svg,webp}`);
  return icon;
}

// Existing public product images, shared by the work reel and their case studies.
export const projectMedia: Record<
  string,
  | {
      image: ImageMetadata;
      alt: Record<Lang, string>;
      source: string;
    }
  | undefined
> = {
  'Little AI': {
    image: littleAI,
    alt: {
      en: 'A diagram connects text to the next token above a list of interactive AI lessons.',
      cs: 'Schéma ukazuje cestu od textu k dalšímu tokenu. Pod ním je přehled interaktivních lekcí o AI.',
    },
    source: 'https://majkey25.github.io/little-ai/',
  },
  'Pixel Horizons': {
    image: horizons,
    alt: {
      en: 'Pixel Horizons themes for T3 Code. A windmill stands beside a stream in a moonlit meadow.',
      cs: 'Motivy Pixel Horizons pro T3 Code. Na louce osvětlené měsícem stojí u potoka větrný mlýn.',
    },
    source: 'https://github.com/Majkey25/t3-pixel-themes/blob/HEAD/assets/horizons.gif',
  },
  Lensvia: {
    image: lensvia,
    alt: {
      en: 'Lensvia illustration showing the same lighthouse and sailboat on a phone and a computer monitor.',
      cs: 'Ilustrace Lensvia se stejným záběrem majáku a plachetnice na telefonu a monitoru počítače.',
    },
    source: 'https://github.com/Majkey25/SeliaCam/blob/HEAD/docs/media/preview.png',
  },
  'Music Analyzer': {
    image: analyzer,
    alt: {
      en: 'Bass waveform above six bars of tablature, with Drop F tuning selected.',
      cs: 'Průběh basové stopy nad šesti takty tabulatury pro ladění Drop F.',
    },
    source: 'https://github.com/Majkey25/music-analyzer/blob/HEAD/docs/screenshots/tablature.png',
  },
  'Bass Foundry': {
    image: bass,
    alt: {
      en: 'Clean channel with two illuminated VU meters, drive controls and an equaliser.',
      cs: 'Kanál Clean se dvěma podsvícenými měřáky, ovládáním zkreslení a ekvalizérem.',
    },
    source: 'https://github.com/Majkey25/Bass-Foundry/blob/HEAD/docs/clean.png',
  },
  'Airwave Revival': {
    image: airwave,
    alt: {
      en: 'Goggles display with a compass pointing northwest and a speedometer waiting for GPS.',
      cs: 'Displej brýlí s kompasem mířícím na severozápad a rychloměrem čekajícím na signál GPS.',
    },
    source: 'https://github.com/Majkey25/airwave-revival/blob/HEAD/docs/speed.png',
  },
  'Little Clip Factory': {
    image: factory,
    alt: {
      en: 'Two presses feed paperclips onto a conveyor while drones collect resources in a nearby forest.',
      cs: 'Dva lisy pokládají kancelářské sponky na pás a drony sbírají suroviny v nedalekém lese.',
    },
    source: 'https://majkey25.github.io/little-clip-factory/',
  },
  Margin: {
    image: margin,
    alt: {
      en: 'Markdown source on the left and a live preview of the same headings and lists on the right.',
      cs: 'Vlevo zdrojový text v Markdownu, vpravo náhled stejných nadpisů a seznamů.',
    },
    source: 'https://github.com/Majkey25/margin-md/blob/HEAD/docs/images/editor.png',
  },
  'Local Camera Wall': {
    image: cameras,
    alt: {
      en: 'A large workshop view beside two smaller sample feeds showing the entrance and car park.',
      cs: 'Velký záběr dílny vedle dvou menších ukázkových záběrů na vstup a parkoviště.',
    },
    source: 'https://github.com/Majkey25/local-camera-wall/blob/HEAD/docs/dashboard.jpg',
  },
  'Project board': {
    image: board,
    alt: {
      en: 'Project board showing planned work, development, code review and testing with demo projects.',
      cs: 'Project board s ukázkovými projekty ve sloupcích plánování, vývoje, kontroly kódu a testování.',
    },
    source:
      'https://github.com/Majkey25/project-board-showcase/blob/HEAD/assets/shot-board-dark.webp',
  },
  ScanGlint: {
    image: scan,
    alt: {
      en: 'Earlier ScanIt result screen with a scanned document and PDF sharing controls. The app is now called ScanGlint.',
      cs: 'Starší obrazovka výsledku ScanIt s dokumentem a sdílením PDF. Aplikace se nyní jmenuje ScanGlint.',
    },
    source: 'https://github.com/Majkey25/ScanIt/blob/HEAD/docs/images/screenshots/result.png',
  },
  Intoniva: {
    image: tuner,
    alt: {
      en: 'Intoniva tuner screen showing guitar strings, detected pitch and cents deviation.',
      cs: 'Obrazovka ladičky Intoniva se strunami kytary, rozpoznaným tónem a odchylkou v centech.',
    },
    source:
      'https://github.com/Majkey25/Intoniva/blob/HEAD/docs/store/source-captures/2026-10-03/en-US/1_tuner.png',
  },
  RainReel: {
    image: weather,
    alt: {
      en: 'RainReel app showing current conditions in Prague and an hourly forecast.',
      cs: 'Aplikace RainReel s aktuálním počasím v Praze a hodinovou předpovědí.',
    },
    source:
      'https://github.com/Majkey25/Selia-Weather/blob/HEAD/docs/store/captures/2026-10-11/en-US/01-weather.png',
  },
  WeTheGods: {
    image: band,
    alt: {
      en: 'WeTheGods website artwork, with its logo over a live concert photograph.',
      cs: 'Obrázek z webu WeTheGods s logem kapely a fotografií z koncertu.',
    },
    source: 'https://github.com/Majkey25/WeTheGods/blob/HEAD/public/og.jpg',
  },
  'Skloservis Brod': {
    image: glass,
    alt: {
      en: 'Glass office partitions photographed for the Skloservis Brod website.',
      cs: 'Fotografie skleněných kancelářských příček z webu Skloservis Brod.',
    },
    source:
      'https://github.com/Majkey25/skloservis-brod/blob/HEAD/src/assets/gallery/office-glass-corridor.jpg',
  },
};
