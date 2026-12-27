# Matěj Teplý

Personal site of Matěj Teplý (Majkey), AI/ML engineer and backend developer:
**[init-chat.majkeylab.workers.dev](https://init-chat.majkeylab.workers.dev/)**

[![CI](https://github.com/Majkey25/init/actions/workflows/ci.yml/badge.svg)](https://github.com/Majkey25/init/actions/workflows/ci.yml)
[![Astro](https://img.shields.io/badge/Astro-7-BC52EE?logo=astro&logoColor=white)](https://astro.build)

## What is here

- **Home** has a short introduction, a gallery of selected projects and links to the full pages. The gallery pins while scrolling sideways. Reduced motion and short viewports use native horizontal scrolling.
- **/services/**: AI strategy, integration, training, software development and working approach.
- **/about/**: biography, experience, education, skills, credentials and music.
- **/contact/**: project enquiries, the contact form and protected email controls.
- **Site assistant**: ask about my work and get a streamed answer with numbered sources from this
  site and my public repositories. A Cloudflare Worker with AI Search and OpenAI; see
  [`chat/README.md`](chat/README.md). It appears only when the build is given its API address.
- **/work/&lt;project&gt;/**: one page per selected project, written as problem → approach →
  result (with measured numbers and known limits where I have them).
- **[/work/](https://init-chat.majkeylab.workers.dev/work/)**: public projects, grouped.
- Decorative motion is off under `prefers-reduced-motion`. A fullscreen boot sequence plays once per tab, headings decode on each page opening, content
  rises in, hovering a project quiets the others and splits its name for a moment, the assistant's panel
  slides in, answers stream behind a caret and their sources follow one by one, and the theme
  switch opens as a circle from its button. Pointer hover briefly decodes visual action labels while their accessible names stay unchanged. Light and dark themes use accent dots that scroll with the content. They also react to the pointer unless reduced motion is enabled. Only Matrix uses falling characters. A cursor glow follows fine pointers. A blue line tracks reading progress on every page, including with
  reduced motion. Each page keeps its own brief content entrance.
- Scrolling down releases the homepage name into draggable letters and marks. Matter.js loads on demand and stops stepping when the pieces settle. Returning to the top reassembles the name.
- On desktop, an animated wireframe workbench fills the hero's assistant slot while AI is off.
  It is removed automatically when the assistant is enabled. The configured assistant has a
  bottom-right launcher on desktop and phones; phone navigation uses a native menu popover.
- Light and dark theme (follows the system, remembers a manual choice), a session-only Matrix surprise offered randomly as the third to eighth theme choice, and a print stylesheet. Theme progress survives navigation within the tab; an information icon beside the control offers a hint.

## Editing

### Adding a project

Write the English and Czech versions together. Both need a problem, an approach, a result and an `as_of` value. Each entry also needs at least one HTTPS link. Every project gets a detail page. Set `featured.order` to put it first in the project sequence. A featured project appears in the home gallery when its name also has an entry in [project media](src/project-media.ts).

```mermaid
flowchart TD
    YAML["projects.yaml"] --> Validate["Validate both languages"]
    Validate --> List["Work index and project pages"]
    Validate --> Choice{"Featured with an image?"}
    Choice -->|Yes| Gallery["Home gallery"]
    List --> Build["Static output"]
    Gallery --> Build
    Build --> Check["Check sitemap coverage"]
```

Add a square SVG or WebP to [project icons](src/assets/project-icons) using the project's URL slug, for example `little-ai.svg`. The build checks that every project has an icon. When renaming a project, rename its icon and check incoming links as well as the new page. Compare [the project records](src/data/projects.yaml) with [the schema](src/content.config.ts) if the build fails.

### Checking the output

After a build, `python3 scripts/check_sitemap.py dist` checks that the sitemap
covers every indexable page. CI runs this check on the generated site.

## Stack

Astro 7 (static), plain CSS, Mona Sans (its width axis gives the name its expanded cut) through
the Astro Fonts API. The assistant is a native custom element and `<dialog>`, no framework. CI runs
Prettier, `astro check`, the build, the Worker's type check and tests, and Lighthouse CI. The
canonical host is Cloudflare. GitHub Pages only redirects legacy links, preserving paths,
queries and anchors; its old full-site deployment workflow remains disabled.
Astro's built-in client router prefetches internal pages and swaps their content without a full
reload. Page listeners, animation loops and pending chat work are released before each swap;
theme choice and saved conversations survive, and each incoming heading still decodes.
An open tab reloads once when CI deploys a new revision, keeping its scripts consistent.
The manual `Deploy to Cloudflare`
workflow defaults to static assets and requires the shared CodeQL gate, audits, types, tests
and build before deployment. Its `enable_ai` input enables the configured assistant only after
the account, retrieval and security release checks pass. Both modes use immutable caching and security headers
([`public/_headers`](public/_headers)).
