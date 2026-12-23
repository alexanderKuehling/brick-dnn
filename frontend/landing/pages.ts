/**
 * The static content pages, in English and German, made by the same generator as the landing
 * pages (plugin.ts writes them into the build):
 *
 * - the example gallery (/examples/, /de/beispiele/) and one page per built-in example, with its
 *   diagram, its layers with shapes and parameter counts and the generated code, all from
 *   examples/examples.json (made by the backend from the real example graphs and generator);
 * - the guides (/guides/, /de/anleitungen/);
 * - the pricing page (/de/preise/ here; the English one at /pricing is also the app's page,
 *   so it is written into the app's page instead, see appPages.ts);
 * - the page for AI agents (/agents/, /de/agents/): Brick DNN through its MCP server.
 * - the pages about Brick DNN itself: for lecturers (/teaching/, /de/lehre/), who is behind
 *   it (/about/, /de/ueber/) and security (/security/, /de/sicherheit/).
 *
 * Like the landing pages they are plain HTML and CSS without any script, and load nothing from
 * elsewhere.
 */
import { factsAsPlan, numbersFor, planLinesWith, translator } from '../src/billing/planCard.ts';
import { plans as plansDe } from '../src/i18n/locales/de/plans.ts';
import { plans as plansEn } from '../src/i18n/locales/en/plans.ts';
import { agentsDe } from './content/agents.de.ts';
import { agentsEn } from './content/agents.en.ts';
import { COMMON } from './content/common.ts';
import { de as landingDe } from './content/de.ts';
import { en as landingEn } from './content/en.ts';
import { examplesDe } from './content/examples.de.ts';
import { examplesEn } from './content/examples.en.ts';
import { guidesDe } from './content/guides.de.ts';
import { guidesEn } from './content/guides.en.ts';
import { infoDe } from './content/info.de.ts';
import { infoEn } from './content/info.en.ts';
import { offersDe, pricingDe } from './content/pricing.de.ts';
import { offersEn, pricingEn } from './content/pricing.en.ts';
import type {
  AgentsPageContent,
  ExampleCopy,
  ExampleGallery,
  Guide,
  GuideIndex,
  InfoPage,
  LandingContent,
  OffersPageContent,
  PricingPageContent,
} from './content/types.ts';
import {
  exampleById,
  EXAMPLES,
  exampleSlug,
  trainableParams,
  type ExampleData,
} from './examples/data.ts';
import { describeGraph, diagramSvg, formatCount, formatShape } from './examples/diagram.ts';
import { guideArt } from './guideArt.ts';
import { highlightPython } from './highlight.ts';
import { escapeHtml, picture, plainText, scriptJson, type Assets } from './html.ts';
import {
  author,
  breadcrumbList,
  organization,
  ORGANIZATION_ID,
  SOFTWARE_ID,
  softwareApplication,
  WEBSITE_ID,
} from './jsonld.ts';
import {
  alternateLinks,
  breadcrumbs,
  fontPreloads,
  siteFooter,
  siteHeader,
  type Area,
  type Chrome,
  type Crumb,
} from './layout.ts';
import { includedList, note, tag } from './signs.ts';
import {
  ABOUT_PATHS,
  absolute,
  AGENTS_PATHS,
  AUTHOR,
  DATA_PROTECTION_PATHS,
  EDITOR_PATH,
  editorExampleUrl,
  EXAMPLES_PATHS,
  GUIDES_PATHS,
  LICENSE_URL,
  MCP_URL,
  OFFERS_PATHS,
  PAGE_PATHS,
  PLANS,
  PRICING_PATHS,
  pricingPath,
  registerUrl,
  SECURITY_PATHS,
  signupUrl,
  TEACHING_PATHS,
  type Lang,
  type PlanFacts,
} from './site.ts';

const LANGS = ['en', 'de'] as const;
const LANDING: Record<Lang, LandingContent> = { en: landingEn, de: landingDe };
export const EXAMPLE_COPY: Record<Lang, { gallery: ExampleGallery; examples: ExampleCopy[] }> = {
  en: examplesEn,
  de: examplesDe,
};
export const GUIDE_COPY: Record<Lang, { index: GuideIndex; guides: Guide[] }> = {
  en: guidesEn,
  de: guidesDe,
};
export const AGENTS_COPY: Record<Lang, AgentsPageContent> = { en: agentsEn, de: agentsDe };
export const INFO_COPY: Record<Lang, InfoPage[]> = { en: infoEn, de: infoDe };
const INFO_PATHS: Record<InfoPage['id'], Record<Lang, string>> = {
  teaching: TEACHING_PATHS,
  about: ABOUT_PATHS,
  security: SECURITY_PATHS,
  dataProtection: DATA_PROTECTION_PATHS,
};
const LOCALES: Record<Lang, string> = { en: 'en_US', de: 'de_DE' };

/** When the example pages were written (their JSON-LD); the facts follow examples.json. */
export const EXAMPLES_DATE = '2026-11-16';

/** 'app-pricing' and 'legal' are pages of the app written into app.html (appPages.ts). */
export type PageKind =
  | 'home'
  | 'examples'
  | 'example'
  | 'guides'
  | 'guide'
  | 'pricing'
  | 'offers'
  | 'agents'
  | 'info'
  | 'app-pricing'
  | 'legal';

/** A page of the site: what the sitemap, llms.txt, the build check and the tests need. */
export interface PageMeta {
  kind: PageKind;
  path: string;
  lang: Lang;
  title: string;
  description: string;
  /** The page in each language; empty for a page without a counterpart (no hreflang). */
  alternates: Partial<Record<Lang, string>>;
  /** The @types its JSON-LD must have. */
  types: string[];
  /** The file in dist/. */
  file: string;
  /** The example, guide or page about Brick DNN it shows, or the legal page. */
  id?: string;
}

export function fileOf(path: string): string {
  return `${path.slice(1)}index.html`;
}

export function examplePath(lang: Lang, id: string): string {
  return `${EXAMPLES_PATHS[lang]}${exampleSlug(id)}/`;
}

function guide(lang: Lang, id: string): Guide | undefined {
  return GUIDE_COPY[lang].guides.find((candidate) => candidate.id === id);
}

export function guidePath(lang: Lang, entry: Guide): string {
  return `${GUIDES_PATHS[lang]}${entry.slug}/`;
}

function exampleCopy(lang: Lang, id: string): ExampleCopy {
  const copy = EXAMPLE_COPY[lang].examples.find((candidate) => candidate.id === id);
  if (!copy) {
    throw new Error(`No ${lang} copy for the example “${id}” (content/examples.${lang}.ts)`);
  }
  return copy;
}

/** The content pages (without the landing pages). */
export function contentPages(): PageMeta[] {
  const pages: PageMeta[] = [];
  for (const lang of LANGS) {
    const gallery = EXAMPLE_COPY[lang].gallery;
    pages.push({
      kind: 'examples',
      path: EXAMPLES_PATHS[lang],
      lang,
      title: gallery.title,
      description: gallery.description,
      alternates: EXAMPLES_PATHS,
      types: ['CollectionPage', 'BreadcrumbList'],
      file: fileOf(EXAMPLES_PATHS[lang]),
    });
    for (const example of EXAMPLES) {
      const copy = exampleCopy(lang, example.id);
      const path = examplePath(lang, example.id);
      pages.push({
        kind: 'example',
        path,
        lang,
        title: copy.title,
        description: copy.description,
        alternates: { en: examplePath('en', example.id), de: examplePath('de', example.id) },
        types: ['TechArticle', 'BreadcrumbList'],
        file: fileOf(path),
        id: example.id,
      });
    }
    const index = GUIDE_COPY[lang].index;
    pages.push({
      kind: 'guides',
      path: GUIDES_PATHS[lang],
      lang,
      title: index.title,
      description: index.description,
      alternates: GUIDES_PATHS,
      types: ['CollectionPage', 'BreadcrumbList'],
      file: fileOf(GUIDES_PATHS[lang]),
    });
    for (const entry of GUIDE_COPY[lang].guides) {
      const path = guidePath(lang, entry);
      const pair: Partial<Record<Lang, string>> = {};
      for (const other of LANGS) {
        const counterpart = guide(other, entry.id);
        if (counterpart) {
          pair[other] = guidePath(other, counterpart);
        }
      }
      pages.push({
        kind: 'guide',
        path,
        lang,
        title: entry.title,
        description: entry.description,
        alternates: pair.en && pair.de ? pair : {},
        types:
          entry.type === 'HowTo'
            ? ['Article', 'HowTo', 'BreadcrumbList']
            : ['Article', 'BreadcrumbList'],
        file: fileOf(path),
        id: entry.id,
      });
    }
  }
  for (const lang of LANGS) {
    pages.push({
      kind: 'agents',
      path: AGENTS_PATHS[lang],
      lang,
      title: AGENTS_COPY[lang].title,
      description: AGENTS_COPY[lang].description,
      alternates: AGENTS_PATHS,
      types: ['WebPage', 'SoftwareApplication', 'BreadcrumbList'],
      file: fileOf(AGENTS_PATHS[lang]),
    });
    for (const info of INFO_COPY[lang]) {
      const path = INFO_PATHS[info.id][lang];
      pages.push({
        kind: 'info',
        path,
        lang,
        title: info.title,
        description: info.description,
        alternates: INFO_PATHS[info.id],
        types: [info.id === 'about' ? 'AboutPage' : 'WebPage', 'BreadcrumbList'],
        file: fileOf(path),
        id: info.id,
      });
    }
  }
  pages.push({
    kind: 'pricing',
    path: PRICING_PATHS.de,
    lang: 'de',
    title: pricingDe.title,
    description: pricingDe.description,
    alternates: PRICING_PATHS,
    types: ['FAQPage', 'BreadcrumbList'],
    file: fileOf(PRICING_PATHS.de),
  });
  for (const lang of LANGS) {
    pages.push({
      kind: 'offers',
      path: OFFERS_PATHS[lang],
      lang,
      title: OFFERS_COPY[lang].title,
      description: OFFERS_COPY[lang].description,
      alternates: OFFERS_PATHS,
      types: ['WebPage', 'BreadcrumbList'],
      file: fileOf(OFFERS_PATHS[lang]),
    });
  }
  return pages;
}

/** Every page of the site: the landing pages first. */
export function allPages(): PageMeta[] {
  const home = LANGS.map((lang): PageMeta => ({
    kind: 'home',
    path: PAGE_PATHS[lang],
    lang,
    title: LANDING[lang].title,
    description: LANDING[lang].description,
    alternates: PAGE_PATHS,
    types: ['Organization', 'WebSite', 'SoftwareApplication', 'FAQPage'],
    file: fileOf(PAGE_PATHS[lang]),
  }));
  return [...home, ...contentPages()];
}

/** The screenshots the content pages of a language show (the guides'). */
export function contentShotIds(lang: Lang): string[] {
  const ids = GUIDE_COPY[lang].guides.flatMap((entry) =>
    entry.sections.flatMap((section) => (section.image ? [section.image.id] : []))
  );
  return [...new Set(ids)];
}

// ------------------------------------------------------------------------------ the frame

function head(page: PageMeta, assets: Assets, jsonLd: object, ogType: string): string {
  return `<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${pageMeta(
  page,
  assets,
  jsonLd,
  ogType,
  `<meta name="color-scheme" content="light dark">
<link rel="icon" type="image/svg+xml" href="${assets.favicon}">
${fontPreloads(assets.fonts)}
<link rel="stylesheet" href="${assets.css}">`
)}
</head>`;
}

/**
 * What a page says about itself in <head>: title, description, canonical and hreflang links,
 * Open Graph, JSON-LD (`extra` goes after the links). The app's pages (appPages.ts) put these
 * into app.html, which has its own charset, viewport, icon and stylesheets.
 */
export function pageMeta(
  page: PageMeta,
  assets: Assets,
  jsonLd: object,
  ogType: string,
  extra = ''
): string {
  const url = absolute(page.path);
  const og = absolute(assets.ogImage.src);
  const other = page.lang === 'en' ? 'de' : 'en';
  const hreflang = alternateLinks(page.alternates);
  const localeAlternate = page.alternates[other]
    ? `\n<meta property="og:locale:alternate" content="${LOCALES[other]}">`
    : '';
  return `<title>${escapeHtml(page.title)}</title>
<meta name="description" content="${escapeHtml(page.description)}">
<link rel="canonical" href="${url}">${hreflang ? `\n${hreflang}` : ''}${extra ? `\n${extra}` : ''}
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="Brick DNN">
<meta property="og:title" content="${escapeHtml(page.title)}">
<meta property="og:description" content="${escapeHtml(page.description)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${LOCALES[page.lang]}">${localeAlternate}
<meta property="og:image" content="${og}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="${assets.ogImage.width}">
<meta property="og:image:height" content="${assets.ogImage.height}">
<meta property="og:image:alt" content="${escapeHtml(LANDING[page.lang].ogImageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(page.title)}">
<meta name="twitter:description" content="${escapeHtml(page.description)}">
<meta name="twitter:image" content="${og}">
<script type="application/ld+json">${scriptJson(jsonLd)}</script>`;
}

/** The JSON-LD of a page: the organisation and the page's own entries. */
export function jsonLdGraph(assets: Assets, graph: object[]): object {
  return { '@context': 'https://schema.org', '@graph': [organization(assets), ...graph] };
}

/** The visible page: skip link, the site's header, `main` and the site's footer. */
export function pageBody(
  page: PageMeta,
  assets: Assets,
  area: Area,
  main: string,
  fallback?: Partial<Record<Lang, string>>
): string {
  const chrome: Chrome = {
    lang: page.lang,
    alternates: page.alternates,
    fallback,
    area,
    favicon: assets.favicon,
  };
  return `<a class="skip" href="#main">${escapeHtml(COMMON[page.lang].skipLink)}</a>
${siteHeader(chrome)}
<main id="main" tabindex="-1" class="page"><div class="wrap">
${main}
</div></main>
${siteFooter(chrome)}`;
}

function shell(
  page: PageMeta,
  assets: Assets,
  area: Area,
  main: string,
  graph: object[],
  ogType = 'article',
  fallback?: Partial<Record<Lang, string>>
): string {
  return `<!doctype html>
<html lang="${page.lang}" dir="ltr">
${head(page, assets, jsonLdGraph(assets, graph), ogType)}
<body>
${pageBody(page, assets, area, main, fallback)}
</body>
</html>
`;
}

function section(id: string, title: string, body: string): string {
  return `<section id="${id}" aria-labelledby="${id}-title">
<h2 id="${id}-title">${escapeHtml(title)}</h2>
${body}
</section>`;
}

export function homeCrumb(lang: Lang): Crumb {
  return { name: COMMON[lang].nav.home, path: PAGE_PATHS[lang] };
}

export function webPage(page: PageMeta, type: string, extra: object = {}): object {
  return {
    '@type': type,
    '@id': `${absolute(page.path)}#page`,
    url: absolute(page.path),
    name: page.title,
    description: page.description,
    inLanguage: page.lang,
    isPartOf: { '@id': WEBSITE_ID },
    publisher: { '@id': ORGANIZATION_ID },
    ...extra,
  };
}

// ------------------------------------------------------------------------------ examples

function frameworkOf(example: ExampleData): 'pytorch' | 'scikit-learn' | 'pytorch+scikit-learn' {
  return example.framework;
}

/** A parameter value as the table shows it: `[3, 3]` → `3×3`. */
function formatValue(value: unknown): string {
  if (Array.isArray(value)) {
    return value.every((item) => typeof item === 'number')
      ? value.join('×')
      : JSON.stringify(value);
  }
  if (value === null) {
    return 'None';
  }
  return String(value);
}

function settingsCell(params: Record<string, unknown>, lang: Lang): string {
  const entries = Object.entries(params);
  if (!entries.length) {
    return `<span class="muted">${escapeHtml(COMMON[lang].example.defaults)}</span>`;
  }
  return entries
    .map(([key, value]) => `<code>${escapeHtml(key)}=${escapeHtml(formatValue(value))}</code>`)
    .join(' ');
}

function paramsCell(node: ExampleData['nodes'][number], lang: Lang): string {
  const t = COMMON[lang].example.diagram;
  if (!node.num_params) {
    return node.num_params === 0 ? '0' : '–';
  }
  return node.output_kind === 'tensor'
    ? formatCount(node.num_params, lang)
    : escapeHtml(t.hyperparameters(node.num_params));
}

function totalCell(example: ExampleData, lang: Lang): string {
  const t = COMMON[lang].example;
  if (example.family === 'neural' && example.total_params !== null) {
    return formatCount(example.total_params, lang);
  }
  if (example.family === 'hybrid' && example.neural_params !== null) {
    return escapeHtml(`${t.diagram.params(example.neural_params)} + ${example.estimator}`);
  }
  if (example.total_params) {
    return escapeHtml(t.diagram.hyperparameters(example.total_params));
  }
  return escapeHtml(t.noParams);
}

function layerTable(example: ExampleData, copy: ExampleCopy, lang: Lang): string {
  const t = COMMON[lang].example;
  const sources = new Set(example.edges.map((edge) => edge.source));
  const rows = example.nodes.map((node) => {
    const output =
      node.output_kind === 'kernel'
        ? t.diagram.kernel
        : node.output_kind === 'estimator' && sources.has(node.id)
          ? t.diagram.model
          : node.output_shape
            ? formatShape(node.output_shape)
            : t.diagram.classes;
    return `<tr><th scope="row"><code>${escapeHtml(node.id)}</code></th><td>${escapeHtml(node.type)}</td><td class="settings">${settingsCell(node.params, lang)}</td><td class="shape">${escapeHtml(output)}</td><td class="num">${paramsCell(node, lang)}</td></tr>`;
  });
  return `<div class="table" role="region" aria-labelledby="layers-caption" tabindex="0">
<table class="layers">
<caption id="layers-caption">${escapeHtml(t.tableCaption(copy.name))}</caption>
<thead><tr>${t.columns.map((column, index) => `<th scope="col"${index === 4 ? ' class="num"' : ''}>${escapeHtml(column)}</th>`).join('')}</tr></thead>
<tbody>
${rows.join('\n')}
</tbody>
<tfoot><tr><th scope="row" colspan="4">${escapeHtml(t.total)}</th><td class="num">${totalCell(example, lang)}</td></tr></tfoot>
</table>
</div>`;
}

function exampleMeta(example: ExampleData, lang: Lang): string {
  const t = COMMON[lang].example;
  const params = trainableParams(example);
  const parts = [t.frameworks[frameworkOf(example)]];
  if (params !== null) {
    parts.push(t.diagram.params(params));
  } else if (example.estimator) {
    parts.push(example.estimator);
  }
  return parts.map(escapeHtml).join(' · ');
}

function exampleCards(ids: string[], lang: Lang): string {
  return `<ul class="cards">${ids
    .map((id) => {
      const copy = exampleCopy(lang, id);
      const example = exampleById(id);
      return `<li><h3><a href="${examplePath(lang, id)}">${escapeHtml(copy.name)}</a></h3><p>${copy.summary}</p><p class="meta">${exampleMeta(example, lang)}</p></li>`;
    })
    .join('\n')}</ul>`;
}

function guideCards(entries: Guide[], lang: Lang, level = 3): string {
  return `<ul class="cards">${entries
    .map(
      (entry) =>
        `<li><h${level}><a href="${guidePath(lang, entry)}">${escapeHtml(entry.h1)}</a></h${level}><p>${entry.summary}</p></li>`
    )
    .join('\n')}</ul>`;
}

function inputShapes(example: ExampleData): string {
  return example.nodes
    .filter((node) => node.type === 'Input')
    .map((node) => formatShape(node.output_shape ?? []))
    .join(' + ');
}

function renderExample(page: PageMeta, assets: Assets): string {
  const lang = page.lang;
  const t = COMMON[lang].example;
  const example = exampleById(page.id!);
  const copy = exampleCopy(lang, example.id);
  const framework = frameworkOf(example);
  const crumbs: Crumb[] = [
    homeCrumb(lang),
    { name: COMMON[lang].nav.examples, path: EXAMPLES_PATHS[lang] },
    { name: copy.name, path: page.path },
  ];
  const params = trainableParams(example);
  const facts: [string, string][] = [
    [t.facts.framework, t.frameworks[framework]],
    [t.facts.task, t.tasks[copy.task]],
    [t.facts.input, inputShapes(example)],
    [t.facts.layers, String(example.nodes.length)],
    params !== null
      ? [t.facts.params, formatCount(params, lang)]
      : [t.facts.model, example.estimator ?? ''],
  ];
  const diagram = diagramSvg(
    example,
    t.diagram,
    t.diagramTitle(copy.name),
    describeGraph(example, t.diagram)
  );
  const wide = diagram.width > 1088;
  const filename = `${example.id}.py`;
  // What the training loop of the script reads: a CSV file, or images with masks; or none.
  const loop = !/^def train\(/m.test(example.code)
    ? null
    : /^def load_mask\(/m.test(example.code)
      ? 'masks'
      : 'csv';
  const guides = GUIDE_COPY[lang].guides.filter((entry) => entry.examples.includes(example.id));

  const main = `${breadcrumbs(lang, crumbs)}
<article class="doc">
<header class="page-head">
<p class="kicker">${escapeHtml(COMMON[lang].nav.examples)} · ${escapeHtml(t.frameworks[framework])}</p>
<h1>${escapeHtml(copy.h1)}</h1>
<p class="lead">${copy.lead}</p>
<p class="cta"><a class="button" href="${escapeHtml(editorExampleUrl(example.id, 'example'))}">${escapeHtml(t.openEditor)}</a> <a class="button secondary" href="#code">${escapeHtml(t.toCode)}</a></p>
<dl class="facts-list">${facts.map(([term, value]) => `<div><dt>${escapeHtml(term)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl>
</header>
${section('what', t.whatTitle, `<div class="prose">${copy.what.map((html) => `<p>${html}</p>`).join('\n')}</div>`)}
${section('when', t.whenTitle, `<ul class="checks prose">${copy.when.map((html) => `<li>${html}</li>`).join('\n')}</ul>`)}
${section(
  'network',
  t.networkTitle,
  `<figure class="diagram${wide ? ' wide' : ''}">
<div class="scroll" role="region" tabindex="0" aria-labelledby="diagram-caption">${diagram.svg}</div>
<figcaption id="diagram-caption">${escapeHtml(t.diagramCaption)}${wide ? ` ${escapeHtml(t.diagramScroll)}` : ''}</figcaption>
</figure>
${layerTable(example, copy, lang)}`
)}
${section('train', t.trainTitle, `<div class="prose"><p>${copy.train}</p></div>`)}
${section(
  'code',
  t.codeTitle,
  `<div class="prose"><p>${t.codeIntro(framework, filename, loop)}</p></div>
<pre class="code" tabindex="0" aria-label="${escapeHtml(`${t.codeLabel}: ${filename}`)}"><code>${highlightPython(example.code)}</code></pre>
<p class="cta"><a class="button" href="${escapeHtml(editorExampleUrl(example.id, 'example'))}">${escapeHtml(t.openEditor)}</a></p>`
)}
${section('related', t.relatedTitle, exampleCards(copy.related, lang))}
${guides.length ? section('guides', t.guidesTitle, guideCards(guides, lang)) : ''}
</article>`;

  const url = absolute(page.path);
  const graph = [
    {
      '@type': 'TechArticle',
      '@id': `${url}#article`,
      headline: copy.h1,
      name: copy.title,
      description: copy.description,
      url,
      mainEntityOfPage: url,
      inLanguage: lang,
      author: author(),
      publisher: { '@id': ORGANIZATION_ID },
      isPartOf: { '@id': WEBSITE_ID },
      datePublished: EXAMPLES_DATE,
      dateModified: EXAMPLES_DATE,
      image: absolute(assets.ogImage.src),
      about: { '@id': SOFTWARE_ID },
      proficiencyLevel: 'Beginner',
      hasPart: {
        '@type': 'SoftwareSourceCode',
        name: filename,
        programmingLanguage: 'Python',
        runtimePlatform: t.frameworks[framework],
        codeSampleType: 'full solution',
        license: LICENSE_URL,
      },
    },
    breadcrumbList(crumbs),
  ];
  return shell(page, assets, 'examples', main, graph);
}

function renderGallery(page: PageMeta, assets: Assets): string {
  const lang = page.lang;
  const gallery = EXAMPLE_COPY[lang].gallery;
  const crumbs: Crumb[] = [homeCrumb(lang), { name: COMMON[lang].nav.examples, path: page.path }];
  const listed = gallery.groups.flatMap((group) => group.ids);
  const main = `${breadcrumbs(lang, crumbs)}
<header class="page-head">
<h1>${escapeHtml(gallery.h1)}</h1>
<p class="lead">${gallery.intro}</p>
</header>
${gallery.groups
  .map((group, index) =>
    section(
      `group-${index + 1}`,
      group.title,
      `<p class="intro">${group.intro}</p>\n${exampleCards(group.ids, lang)}`
    )
  )
  .join('\n')}
${note(COMMON[lang].notes.goodToKnow, gallery.note, { extraClass: 'page-note' })}`;
  const graph = [
    webPage(page, 'CollectionPage', {
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: listed.map((id, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: absolute(examplePath(lang, id)),
          name: exampleCopy(lang, id).h1,
        })),
      },
    }),
    breadcrumbList(crumbs),
  ];
  return shell(page, assets, 'examples', main, graph, 'website');
}

// ------------------------------------------------------------------------------ guides

/** Words a minute, for the reading time on the cards of the overview. */
const READING_SPEED = 200;

/** Roughly how long a guide takes to read, in whole minutes: its text, without the markup. */
export function readingMinutes(entry: Guide): number {
  const html = [
    entry.lead,
    ...entry.sections.flatMap((part) => [
      part.title,
      part.html,
      ...(part.steps ?? []).flatMap((step) => [step.title, step.html]),
      part.image?.caption ?? '',
      part.after ?? '',
    ]),
    ...(entry.faq?.items ?? []).flatMap((item) => [item.question, item.html]),
  ].join(' ');
  const words = plainText(html).split(' ').filter(Boolean).length;
  return Math.max(1, Math.round(words / READING_SPEED));
}

function renderGuide(page: PageMeta, assets: Assets): string {
  const lang = page.lang;
  const t = COMMON[lang];
  const entry = guide(lang, page.id!)!;
  const crumbs: Crumb[] = [
    homeCrumb(lang),
    { name: t.nav.guides, path: GUIDES_PATHS[lang] },
    { name: entry.h1, path: page.path },
  ];
  const url = absolute(page.path);
  const sections = entry.sections.map((part) => {
    const steps = part.steps
      ? `<ol class="howto">${part.steps.map((step) => `<li><h3>${escapeHtml(step.title)}</h3><p>${step.html}</p></li>`).join('\n')}</ol>`
      : '';
    const image = part.image
      ? `<figure class="frame">${picture(assets.images[part.image.id], part.image.alt, 'article', 736)}<figcaption>${escapeHtml(part.image.caption)}</figcaption></figure>`
      : '';
    return section(
      part.id,
      part.title,
      `<div class="prose">${part.html}</div>${steps}${image}${part.after ? `<div class="prose">${part.after}</div>` : ''}`
    );
  });
  if (entry.faq) {
    sections.push(
      section(
        'faq',
        entry.faq.title,
        `<div class="faq">${entry.faq.items
          .map((item) => `<div><h3>${escapeHtml(item.question)}</h3><p>${item.html}</p></div>`)
          .join('\n')}</div>`
      )
    );
  }
  const others = GUIDE_COPY[lang].guides.filter((other) => other.id !== entry.id);
  const main = `${breadcrumbs(lang, crumbs)}
<article class="doc guide">
<header class="page-head">
<p class="kicker">${escapeHtml(t.nav.guides)}</p>
<h1>${escapeHtml(entry.h1)}</h1>
<p class="lead">${entry.lead}</p>
<p class="byline">${escapeHtml(t.by)} ${escapeHtml(AUTHOR.name)} · ${escapeHtml(t.updated)} <time datetime="${entry.modified}">${escapeHtml(t.date(entry.modified))}</time></p>
</header>
<div class="guide-layout">
<nav class="toc" aria-labelledby="toc-title"><h2 id="toc-title">${escapeHtml(t.guide.contents)}</h2><ol>${[
    ...entry.sections,
    ...(entry.faq ? [{ id: 'faq', title: entry.faq.title }] : []),
  ]
    .map((part) => `<li><a href="#${part.id}">${escapeHtml(part.title)}</a></li>`)
    .join('')}</ol></nav>
<div class="guide-text">
${sections.join('\n')}
</div>
</div>
${section('examples', t.guide.relatedExamples, exampleCards(entry.examples, lang))}
${section('more', t.guide.moreGuides, guideCards(others, lang))}
<p class="cta"><a class="button" href="${signupUrl('guide')}">${escapeHtml(t.guide.tryIt)}</a></p>
</article>`;

  const images = contentImages(entry, assets);
  const article = {
    '@type': 'Article',
    '@id': `${url}#article`,
    headline: entry.h1,
    name: entry.title,
    description: entry.description,
    url,
    mainEntityOfPage: url,
    inLanguage: lang,
    author: author(),
    publisher: { '@id': ORGANIZATION_ID },
    isPartOf: { '@id': WEBSITE_ID },
    about: { '@id': SOFTWARE_ID },
    datePublished: entry.published,
    dateModified: entry.modified,
    image: images.length ? images : [absolute(assets.ogImage.src)],
  };
  const graph: object[] = [article];
  if (entry.type === 'HowTo') {
    graph.push({
      '@type': 'HowTo',
      '@id': `${url}#howto`,
      name: entry.h1,
      description: entry.description,
      url,
      inLanguage: lang,
      author: author(),
      datePublished: entry.published,
      dateModified: entry.modified,
      ...(entry.totalTime ? { totalTime: entry.totalTime } : {}),
      tool: [{ '@type': 'HowToTool', name: 'Brick DNN' }],
      step: entry.sections.flatMap((part) =>
        (part.steps ?? []).map((step, index) => ({
          '@type': 'HowToStep',
          name: step.title,
          text: plainText(step.html),
          url: `${url}#${part.id}`,
          position: index + 1,
        }))
      ),
    });
  }
  if (entry.faq) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      url,
      name: entry.faq.title,
      inLanguage: lang,
      isPartOf: { '@id': WEBSITE_ID },
      mainEntity: entry.faq.items.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: plainText(item.html) },
      })),
    });
  }
  graph.push(breadcrumbList(crumbs));
  return shell(page, assets, 'guides', main, graph);
}

function contentImages(entry: Guide, assets: Assets): string[] {
  return entry.sections.flatMap((part) =>
    part.image ? [absolute(assets.images[part.image.id].sources.at(-1)!.src)] : []
  );
}

/**
 * The cards of the guides' overview, one for every guide of guides.<lang>.ts in their order: a
 * drawing (guideArt.ts, with one for guides it does not know), the topic, the short title, the
 * summary and the reading time. The title is the card's only link; landing.css stretches it
 * over the whole card, so the card is one target named by its title.
 */
function guideOverview(entries: Guide[], lang: Lang): string {
  const t = COMMON[lang].guide;
  // Three cards in a row on a wide screen; with one or two left over, the first rows hold two.
  const wide = [0, 4, 2][entries.length % 3];
  const classes = (index: number) =>
    [
      'guide-card',
      index < wide ? 'wide' : '',
      // Two in a row on a tablet: with an odd number the first takes a row of its own.
      index === 0 && entries.length % 2 === 1 ? 'first' : '',
    ]
      .filter(Boolean)
      .join(' ');
  return `<ul class="guide-grid">${entries
    .map(
      (entry, index) =>
        `<li class="${classes(index)}"><div class="art-panel">${guideArt(entry.id)}</div><div class="text">${entry.topic ? `<p class="kicker">${tag(entry.topic)}</p>` : ''}<h2><a href="${guidePath(lang, entry)}">${escapeHtml(entry.short ?? entry.h1)}</a></h2><p class="summary">${entry.summary}</p><p class="foot"><span>${escapeHtml(t.readingTime(readingMinutes(entry)))}</span><span class="go" aria-hidden="true">${escapeHtml(t.read)}</span></p></div></li>`
    )
    .join('\n')}</ul>`;
}

function renderGuideIndex(page: PageMeta, assets: Assets): string {
  const lang = page.lang;
  const copy = GUIDE_COPY[lang];
  const crumbs: Crumb[] = [homeCrumb(lang), { name: COMMON[lang].nav.guides, path: page.path }];
  const main = `${breadcrumbs(lang, crumbs)}
<header class="page-head guides-head">
<h1>${escapeHtml(copy.index.h1)}</h1>
<p class="lead">${copy.index.intro}</p>
</header>
${guideOverview(copy.guides, lang)}`;
  const graph = [
    webPage(page, 'CollectionPage', {
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: copy.guides.map((entry, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: absolute(guidePath(lang, entry)),
          name: entry.h1,
        })),
      },
    }),
    breadcrumbList(crumbs),
  ];
  return shell(page, assets, 'guides', main, graph, 'website');
}

// ------------------------------------------------------------------------------ pricing

const PRICING: Record<Lang, { copy: PricingPageContent; buy: string; faq: string; app: string }> = {
  // /pricing is the app's page itself: its button signs in.
  en: { copy: pricingEn, buy: 'buy', faq: 'faq', app: '/login' },
  de: { copy: pricingDe, buy: 'buchen', faq: 'fragen', app: '/pricing' },
};

/**
 * What a plan includes on its card: the app's lines in the language of the page (the same as
 * on the app's own pricing page, src/billing/planCard.ts).
 */
function planCardLines(plan: PlanFacts, lang: Lang): string[] {
  const texts = { en: { plans: plansEn }, de: { plans: plansDe } }[lang];
  const locale = lang === 'de' ? 'de-DE' : 'en-GB';
  return planLinesWith(
    factsAsPlan(plan),
    { brief: true },
    translator(texts, locale),
    numbersFor(locale)
  ).map((line) => line.text);
}

/** The main part and JSON-LD of a pricing page (/pricing, /de/preise/). */
export function pricingParts(page: PageMeta): { main: string; graph: object[] } {
  const { copy: c, buy, faq, app } = PRICING[page.lang];
  const crumbs: Crumb[] = [
    homeCrumb(page.lang),
    { name: COMMON[page.lang].nav.pricing, path: page.path },
  ];
  const rows = PLANS.map((plan) => {
    const [name, ...cells] = c.row(plan);
    return `<tr><th scope="row">${escapeHtml(name)}</th>${cells.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`;
  }).join('\n');
  // As on the app's page: the paid plan in the middle is the one to start with.
  const paid = PLANS.filter((plan) => plan.price > 0);
  const recommended = paid[Math.floor((paid.length - 1) / 2)]?.key;
  const cards = PLANS.map((plan) => {
    const card = c.plans.card(plan);
    const marked = plan.key === recommended;
    return `<li class="plan-card${marked ? ' recommended' : ''}">
<h3>${escapeHtml(plan.name)}${marked ? ` ${tag(c.plans.recommended)}` : ''}</h3>
<p class="price"><strong>${escapeHtml(card.price)}</strong> ${escapeHtml(card.per)}</p>${card.yearly ? `\n<p class="yearly">${escapeHtml(card.yearly)}</p>` : ''}
${includedList(planCardLines(plan, page.lang).map(escapeHtml))}${card.pass ? `\n<p class="pass">${escapeHtml(card.pass)}</p>` : ''}
</li>`;
  }).join('\n');
  const plans = `<ul class="plan-cards">
${cards}
</ul>
<details class="compare">
<summary>${escapeHtml(c.plans.compare)}</summary>
<div class="table" role="region" aria-labelledby="plans-caption" tabindex="0">
<table>
<caption id="plans-caption">${escapeHtml(c.caption)}</caption>
<thead><tr>${c.columns.map((column) => `<th scope="col">${escapeHtml(column)}</th>`).join('')}</tr></thead>
<tbody>
${rows}
</tbody>
</table>
</div>
</details>`;
  const main = `${breadcrumbs(page.lang, crumbs)}
<article class="doc">
<header class="page-head">
<h1>${escapeHtml(c.h1)}</h1>
<p class="lead">${c.lead}</p>
</header>
${section('plans', c.plans.title, plans)}
${section(buy, c.buy.title, `<div class="prose"><p>${c.buy.html}</p></div>\n<p class="cta"><a class="button" href="${app}">${escapeHtml(c.buy.button)}</a></p>`)}
${c.sections.map((part) => section(part.id, part.title, `<div class="prose">${part.html}</div>`)).join('\n')}
${section(
  faq,
  c.faq.title,
  `<div class="faq">${c.faq.items
    .map((item) => `<div><h3>${escapeHtml(item.question)}</h3><p>${item.html}</p></div>`)
    .join('\n')}</div>`
)}
</article>`;
  const graph = [
    webPage(page, 'FAQPage', {
      about: { '@id': SOFTWARE_ID },
      mainEntity: c.faq.items.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: plainText(item.html) },
      })),
    }),
    softwareApplication(),
    breadcrumbList(crumbs),
  ];
  return { main, graph };
}

function renderPricing(page: PageMeta, assets: Assets): string {
  const { main, graph } = pricingParts(page);
  return shell(page, assets, 'pricing', main, graph, 'website');
}

// ------------------------------------------------------------------------------ offers on request

const OFFERS_COPY: Record<Lang, OffersPageContent> = { en: offersEn, de: offersDe };

/**
 * The price sheet of the offers on request: one table and how an offer is invoiced, made to
 * be printed or saved as a PDF (landing.css hides the site's header and footer in print).
 */
function renderOffers(page: PageMeta, assets: Assets): string {
  const lang = page.lang;
  const c = OFFERS_COPY[lang];
  const crumbs: Crumb[] = [
    homeCrumb(lang),
    { name: COMMON[lang].nav.pricing, path: PRICING_PATHS[lang] },
    { name: c.h1, path: page.path },
  ];
  const rows = c.offers
    .map(
      (offer) =>
        `<tr id="${offer.key}"><th scope="row">${escapeHtml(offer.name)}</th><td>${offer.html}</td><td>${escapeHtml(offer.price)}</td></tr>`
    )
    .join('\n');
  const main = `${breadcrumbs(lang, crumbs)}
<article class="doc offers">
<header class="page-head">
<h1>${escapeHtml(c.h1)}</h1>
<p class="lead">${c.lead}</p>
</header>
<div class="table" role="region" aria-labelledby="offers-caption" tabindex="0">
<table>
<caption id="offers-caption">${escapeHtml(c.caption)}</caption>
<thead><tr>${c.columns.map((column) => `<th scope="col">${escapeHtml(column)}</th>`).join('')}</tr></thead>
<tbody>
${rows}
</tbody>
</table>
</div>
${c.sections.map((part) => section(part.id, part.title, `<div class="prose">${part.html}</div>`)).join('\n')}
${note(COMMON[lang].notes.tip, escapeHtml(c.print), { extraClass: 'page-note print-hint' })}
</article>`;
  const graph = [
    webPage(page, 'WebPage', { about: { '@id': SOFTWARE_ID } }),
    breadcrumbList(crumbs),
  ];
  return shell(page, assets, 'pricing', main, graph, 'website');
}

// ------------------------------------------------------------------------------ agents

function renderAgents(page: PageMeta, assets: Assets): string {
  const lang = page.lang;
  const c = AGENTS_COPY[lang];
  const crumbs: Crumb[] = [homeCrumb(lang), { name: COMMON[lang].nav.agents, path: page.path }];
  // No script on these pages: the snippets are selected with one click (landing.css).
  const snippet = (label: string, code: string) =>
    `<pre class="snippet copy" tabindex="0" aria-label="${escapeHtml(label)}"><code>${escapeHtml(code)}</code></pre>`;
  // "Create a free account" leads to the sign-up form.
  const signup = registerUrl('agents');
  const main = `${breadcrumbs(lang, crumbs)}
<article class="doc agents">
<header class="page-head">
<p class="kicker">${escapeHtml(c.kicker)}</p>
<h1>${escapeHtml(c.h1)}</h1>
<p class="lead">${escapeHtml(c.lead)}</p>
<p class="cta"><a class="button" href="${signup}">${escapeHtml(c.primary)}</a> <a class="button secondary" href="#connect">${escapeHtml(c.secondary)}</a></p>
</header>
${section(
  'how-it-works',
  c.steps.title,
  `<ol class="howto">${c.steps.items
    .map((step) => `<li><h3>${escapeHtml(step.title)}</h3><p>${step.html}</p></li>`)
    .join('\n')}</ol>
<figure class="frame">${picture(assets.images[c.image.id], c.image.alt, 'article', 736)}<figcaption>${escapeHtml(c.image.caption)}</figcaption></figure>`
)}
${section(
  'connect',
  c.connect.title,
  `<div class="prose"><p>${c.connect.intro}</p></div>
${c.connect.ways
  .map(
    (way) =>
      `<div class="prose way"><h3>${escapeHtml(way.title)}</h3><p>${way.html}</p>${way.snippet ? snippet(way.snippet.label, way.snippet.code) : ''}${way.after ? `<p>${way.after}</p>` : ''}</div>`
  )
  .join('\n')}`
)}
${section(
  'prompts',
  c.prompts.title,
  `<p class="intro">${escapeHtml(c.prompts.intro)}</p>
<ul class="prompts">${c.prompts.items
    .map(
      (item) =>
        `<li><blockquote><p>${escapeHtml(item.prompt)}</p></blockquote><p>${item.html}</p></li>`
    )
    .join('\n')}</ul>`
)}
${section(
  'guard-rails',
  c.guards.title,
  `<p class="intro">${escapeHtml(c.guards.intro)}</p>
<ul class="grid two">${c.guards.items
    .map((item) => `<li><h3>${escapeHtml(item.title)}</h3><p>${item.html}</p></li>`)
    .join('\n')}</ul>`
)}
${section(
  'pricing',
  c.pricing.title,
  `<div class="prose"><p>${c.pricing.html}</p></div>
<p class="cta"><a class="button" href="${signup}">${escapeHtml(c.primary)}</a> <a class="button secondary" href="${pricingPath(lang)}">${escapeHtml(c.pricing.button)}</a></p>`
)}
</article>`;
  const graph = [
    webPage(page, 'WebPage', {
      about: { '@id': SOFTWARE_ID },
      primaryImageOfPage: absolute(assets.images[c.image.id].sources.at(-1)!.src),
    }),
    softwareApplication(),
    breadcrumbList(crumbs),
  ];
  return shell(page, assets, 'agents', main, graph, 'website');
}

// ------------------------------------------------------------------------------ about Brick DNN

function renderInfo(page: PageMeta, assets: Assets): string {
  const lang = page.lang;
  const info = INFO_COPY[lang].find((candidate) => candidate.id === page.id)!;
  const crumbs: Crumb[] = [
    homeCrumb(lang),
    // The fact sheet belongs to the page for lecturers.
    ...(info.id === 'dataProtection'
      ? [{ name: COMMON[lang].nav.teaching, path: TEACHING_PATHS[lang] }]
      : []),
    { name: COMMON[lang].nav[info.id], path: page.path },
  ];
  const main = `${breadcrumbs(lang, crumbs)}
<article class="doc">
<header class="page-head">
<p class="kicker">${escapeHtml(info.kicker)}</p>
<h1>${escapeHtml(info.h1)}</h1>
<p class="lead">${info.lead}</p>${
    info.action
      ? `\n<p class="cta"><a class="button" href="${info.action.href}">${escapeHtml(info.action.label)}</a></p>`
      : ''
  }
</header>
${info.sections.map((part) => section(part.id, part.title, part.html)).join('\n')}
</article>`;
  const graph = [
    webPage(page, info.id === 'about' ? 'AboutPage' : 'WebPage', {
      about: { '@id': info.id === 'about' ? ORGANIZATION_ID : SOFTWARE_ID },
      ...(info.id === 'teaching'
        ? { audience: { '@type': 'EducationalAudience', educationalRole: 'teacher' } }
        : {}),
    }),
    breadcrumbList(crumbs),
  ];
  return shell(page, assets, 'info', main, graph, 'website');
}

/** The HTML of a content page. */
export function renderContentPage(page: PageMeta, assets: Assets): string {
  switch (page.kind) {
    case 'example':
      return renderExample(page, assets);
    case 'examples':
      return renderGallery(page, assets);
    case 'guide':
      return renderGuide(page, assets);
    case 'guides':
      return renderGuideIndex(page, assets);
    case 'pricing':
      return renderPricing(page, assets);
    case 'offers':
      return renderOffers(page, assets);
    case 'agents':
      return renderAgents(page, assets);
    case 'info':
      return renderInfo(page, assets);
    default:
      throw new Error(`${page.path} is not a content page`);
  }
}

/** The content pages in llms.txt (Markdown). */
export function llmsSections(): string {
  const examples = EXAMPLES.map((example) => {
    const copy = exampleCopy('en', example.id);
    return `- [${copy.h1}](${absolute(examplePath('en', example.id))}): ${plainText(copy.summary)}`;
  });
  const guides = GUIDE_COPY.en.guides.map(
    (entry) => `- [${entry.h1}](${absolute(guidePath('en', entry))}): ${plainText(entry.summary)}`
  );
  const agents = AGENTS_COPY.en;
  const info = INFO_COPY.en.map(
    (entry) => `- [${entry.h1}](${absolute(INFO_PATHS[entry.id].en)}): ${entry.description}`
  );
  const german = [
    `- [${COMMON.de.nav.agents}](${absolute(AGENTS_PATHS.de)}): the page for AI agents in German`,
    ...INFO_COPY.de.map(
      (entry) =>
        `- [${entry.h1}](${absolute(INFO_PATHS[entry.id].de)}): the page “${COMMON.en.nav[entry.id]}” in German`
    ),
    `- [Beispiele](${absolute(EXAMPLES_PATHS.de)}): the example gallery in German`,
    `- [Anleitungen](${absolute(GUIDES_PATHS.de)}): the guides in German`,
    `- [Preise](${absolute(PRICING_PATHS.de)}): plans, limits and billing in German`,
    `- [Angebote auf Anfrage](${absolute(OFFERS_PATHS.de)}): the price sheet of the offers on request in German`,
  ];
  return `## ${COMMON.en.nav.agents}

${agents.lead} The MCP server is at ${MCP_URL}; the page is ${absolute(AGENTS_PATHS.en)}.

${agents.steps.items.map((step, index) => `${index + 1}. **${step.title}**: ${plainText(step.html)}`).join('\n')}

${agents.guards.title}:

${agents.guards.items.map((item) => `- **${item.title}**: ${plainText(item.html)}`).join('\n')}

${plainText(agents.pricing.html)}

## Examples

Every built-in example has a page with its layers, their output shapes and parameter counts, a diagram and the generated code (${absolute(EXAMPLES_PATHS.en)}). Each opens in the editor at ${absolute(EDITOR_PATH)}?example= followed by the id of the example, e.g. ${absolute(editorExampleUrl('unet'))}.

${examples.join('\n')}

## Guides

${guides.join('\n')}

## About Brick DNN

${info.join('\n')}

## Pages in German

${german.join('\n')}`;
}
