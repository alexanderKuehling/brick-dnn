/**
 * The landing pages and the files for crawlers (robots.txt, sitemap.xml, llms.txt) as text.
 * Pure functions: plugin.ts writes their output into the build and serves it in development.
 */
import { appShellPages } from './appPages.ts';
import { COMMON } from './content/common.ts';
import { de } from './content/de.ts';
import { en } from './content/en.ts';
import type { Item, LandingContent } from './content/types.ts';
import { escapeHtml, picture, plainText, scriptJson, type Assets } from './html.ts';
import {
  LANGUAGES,
  organization,
  ORGANIZATION_ID,
  SOFTWARE_ID,
  softwareApplication,
  WEBSITE_ID,
} from './jsonld.ts';
import { alternateLinks, fontPreloads, siteFooter, siteHeader, type Chrome } from './layout.ts';
import { allPages, llmsSections } from './pages.ts';
import {
  absolute,
  AGENTS_PATHS,
  APP_PAGES,
  CONTACT_EMAIL,
  DOCS_URL,
  EDITOR_PATH,
  EXAMPLES_PATHS,
  GUIDES_PATHS,
  INLINE_SCRIPT,
  LICENSE_URL,
  OFFERS_PATHS,
  PAGE_PATHS,
  PLANS,
  pricingPath,
  REPOSITORY_URL,
  SECURITY_ADVISORY_URL,
  SECURITY_PATHS,
  SECURITY_TXT_PATH,
  signupUrl,
  SITE_URL,
  TEACHING_PATHS,
  type Lang,
} from './site.ts';

export { escapeHtml, picture, plainText, type Assets, type ImageAsset } from './html.ts';

export const CONTENT: Record<Lang, LandingContent> = { en, de };

/** The screenshot ids a page shows: the hero's and those of the sections' items. */
export function shotIds(c: LandingContent): string[] {
  const ids = [c.hero.image.id];
  for (const item of [...c.useCases.items, ...c.steps.items, ...c.features.items]) {
    if (item.image) {
      ids.push(item.image.id);
    }
  }
  return [...new Set(ids)];
}

const other = (lang: Lang): Lang => (lang === 'en' ? 'de' : 'en');

export function structuredData(c: LandingContent, assets: Assets): object {
  const page = absolute(PAGE_PATHS[c.lang]);
  const website = WEBSITE_ID;
  const software = SOFTWARE_ID;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization(assets),
      {
        '@type': 'WebSite',
        '@id': website,
        url: `${SITE_URL}/`,
        name: 'Brick DNN',
        inLanguage: LANGUAGES,
        publisher: { '@id': ORGANIZATION_ID },
      },
      softwareApplication({
        license: LICENSE_URL,
        codeRepository: REPOSITORY_URL,
        screenshot: shotIds(c).map((id) => absolute(assets.images[id].sources.at(-1)!.src)),
        featureList: c.featureList,
        publisher: { '@id': ORGANIZATION_ID },
      }),
      {
        '@type': 'FAQPage',
        '@id': page,
        url: page,
        name: c.title,
        description: c.description,
        inLanguage: c.lang,
        isPartOf: { '@id': website },
        about: { '@id': software },
        mainEntity: c.faq.items.map((item) => ({
          '@type': 'Question',
          name: item.question,
          acceptedAnswer: { '@type': 'Answer', text: plainText(item.html) },
        })),
      },
    ],
  };
}

function head(c: LandingContent, assets: Assets): string {
  const page = absolute(PAGE_PATHS[c.lang]);
  const alt = CONTENT[other(c.lang)];
  const og = absolute(assets.ogImage.src);
  return `<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>${INLINE_SCRIPT}</script>
<title>${escapeHtml(c.title)}</title>
<meta name="description" content="${escapeHtml(c.description)}">
<link rel="canonical" href="${page}">
${alternateLinks(PAGE_PATHS)}
<meta name="color-scheme" content="light dark">
<link rel="icon" type="image/svg+xml" href="${assets.favicon}">
${fontPreloads(assets.fonts)}
<link rel="stylesheet" href="${assets.css}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Brick DNN">
<meta property="og:title" content="${escapeHtml(c.title)}">
<meta property="og:description" content="${escapeHtml(c.description)}">
<meta property="og:url" content="${page}">
<meta property="og:locale" content="${c.locale}">
<meta property="og:locale:alternate" content="${alt.locale}">
<meta property="og:image" content="${og}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="${assets.ogImage.width}">
<meta property="og:image:height" content="${assets.ogImage.height}">
<meta property="og:image:alt" content="${escapeHtml(c.ogImageAlt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(c.title)}">
<meta name="twitter:description" content="${escapeHtml(c.description)}">
<meta name="twitter:image" content="${og}">
<meta name="twitter:image:alt" content="${escapeHtml(c.ogImageAlt)}">
<script type="application/ld+json">${scriptJson(structuredData(c, assets))}</script>
</head>`;
}

/**
 * The sign in front of each fact under the hero's buttons: a ring with a check, the app's sign
 * for "done" (src/components/status), coloured by landing.css.
 */
const TICK =
  '<svg class="tick" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="6.4"/><path d="m5.2 8.2 1.9 1.9 3.8-4.1"/></svg>';

function section(id: string, title: string, body: string, extraClass = ''): string {
  const cls = extraClass ? ` class="${extraClass}"` : '';
  return `<section id="${id}" aria-labelledby="${id}-title"${cls}><div class="wrap">
<h2 id="${id}-title">${escapeHtml(title)}</h2>
${body}
</div></section>`;
}

function items(list: Item[], cls: string, tag = 'ul'): string {
  return `<${tag} class="${cls}">${list
    .map((item) => `<li><h3>${escapeHtml(item.title)}</h3><p>${item.html}</p></li>`)
    .join('\n')}</${tag}>`;
}

/**
 * Items with a screenshot each: `rows` (text and image side by side, alternating), `steps`
 * (the image under the text) or `tiles` (the image above).
 */
function illustrated(list: Item[], kind: 'rows' | 'steps' | 'tiles', assets: Assets): string {
  const tag = kind === 'steps' ? 'ol' : 'ul';
  const sizes = kind === 'rows' ? 'row' : kind === 'steps' ? 'step' : 'tile';
  const display = kind === 'rows' ? 592 : kind === 'steps' ? 336 : 528;
  return `<${tag} class="${kind}">${list
    .map((item) => {
      const image = item.image
        ? `<figure class="frame">${picture(assets.images[item.image.id], item.image.alt, sizes, display)}</figure>`
        : '';
      const text = `<h3>${escapeHtml(item.title)}</h3><p>${item.html}</p>`;
      return kind === 'tiles'
        ? `<li>${image}${text}</li>`
        : `<li><div class="text">${text}</div>${image}</li>`;
    })
    .join('\n')}</${tag}>`;
}

function body(c: LandingContent, assets: Assets): string {
  const withImage = c.features.items.filter((item) => item.image);
  const withoutImage = c.features.items.filter((item) => !item.image);
  const pricingRows = PLANS.map((plan) => {
    const [name, ...cells] = c.pricing.row(plan);
    return `<tr><th scope="row">${escapeHtml(name)}</th>${cells
      .map((cell) => `<td>${escapeHtml(cell)}</td>`)
      .join('')}</tr>`;
  }).join('\n');
  const chrome: Chrome = {
    lang: c.lang,
    alternates: PAGE_PATHS,
    area: 'home',
    favicon: assets.favicon,
    source: 'home',
  };

  return `<body>
<a class="skip" href="#main">${escapeHtml(c.skipLink)}</a>
${siteHeader(chrome, [
  { href: '#use-cases', label: c.nav.useCases },
  { href: '#features', label: c.nav.features },
  { href: '#pricing', label: c.nav.pricing },
  { href: '#faq', label: c.nav.faq },
])}

<main id="main" tabindex="-1">
<section class="hero" aria-labelledby="hero-title"><div class="wrap">
<h1 id="hero-title">${escapeHtml(c.hero.title)}</h1>
<p class="lead">${escapeHtml(c.hero.lead)}</p>
<p class="cta"><a class="button" href="${signupUrl('home')}">${escapeHtml(c.hero.primary)}</a> <a class="button secondary" href="${pricingPath(c.lang)}">${escapeHtml(c.hero.secondary)}</a></p>
<ul class="facts">${c.hero.facts.map((fact) => `<li>${TICK}<span>${escapeHtml(fact)}</span></li>`).join('')}</ul>
<figure class="shot">
${picture(assets.images[c.hero.image.id], c.hero.image.alt, 'hero', 1280, true)}
<figcaption>${escapeHtml(c.hero.caption)}</figcaption>
</figure>
</div></section>

${section(
  'at-a-glance',
  c.glance.title,
  `<dl class="glance">${c.glance.items
    .map((item) => `<div><dt>${escapeHtml(item.term)}</dt><dd>${item.html}</dd></div>`)
    .join('\n')}</dl>`
)}

${section(
  'use-cases',
  c.useCases.title,
  `<p class="intro">${escapeHtml(c.useCases.intro)}</p>
${illustrated(c.useCases.items, 'rows', assets)}`
)}

${section('how-it-works', c.steps.title, illustrated(c.steps.items, 'steps', assets))}

${section(
  'features',
  c.features.title,
  `<p class="intro">${escapeHtml(c.features.intro)}</p>
${illustrated(withImage, 'tiles', assets)}
${items(withoutImage, 'grid')}`
)}

${section(
  'privacy',
  c.privacy.title,
  `<p class="intro">${escapeHtml(c.privacy.intro)}</p>
${items(c.privacy.items, 'grid two')}
<p class="more"><a href="/privacy">${escapeHtml(c.privacy.more)}</a></p>`
)}

${section(
  'teaching',
  c.teaching.title,
  `<ul class="checks">${c.teaching.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('\n')}</ul>
<p class="discount">${c.teaching.discount}</p>
<p class="more"><a href="${TEACHING_PATHS[c.lang]}">${escapeHtml(COMMON[c.lang].nav.teachingMore)}</a></p>`,
  'tinted'
)}

${section(
  'pricing',
  c.pricing.title,
  `<p class="intro">${escapeHtml(c.pricing.intro)}</p>
<div class="table" role="region" aria-labelledby="pricing-caption" tabindex="0">
<table>
<caption id="pricing-caption">${escapeHtml(c.pricing.caption)}</caption>
<thead><tr>${c.pricing.columns.map((column) => `<th scope="col">${escapeHtml(column)}</th>`).join('')}</tr></thead>
<tbody>
${pricingRows}
</tbody>
</table>
</div>
<ul class="notes">${c.pricing.notes.map((note) => `<li>${escapeHtml(note)}</li>`).join('\n')}</ul>
<p class="more"><a class="button secondary" href="${pricingPath(c.lang)}">${escapeHtml(c.pricing.more)}</a></p>`
)}

${section(
  'faq',
  c.faq.title,
  `<div class="faq">${c.faq.items
    .map((item) => `<div><h3>${escapeHtml(item.question)}</h3><p>${item.html}</p></div>`)
    .join('\n')}</div>`
)}
</main>

${siteFooter(chrome)}
</body>`;
}

export function renderPage(lang: Lang, assets: Assets): string {
  const c = CONTENT[lang];
  return `<!doctype html>
<html lang="${lang}" dir="ltr">
${head(c, assets)}
${body(c, assets)}
</html>
`;
}

/**
 * Crawlers of AI assistants and answer engines that robots.txt names: they may read the public
 * pages (so the site can be found and cited there) but, like every crawler, not the app's
 * private paths. A crawler follows only the group that names it, so that group repeats them.
 */
export const AI_CRAWLERS = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
] as const;

/** Paths no crawler should fetch: the API, accounts and the app's private pages. */
export const ROBOTS_DISALLOW = [
  '/api/',
  '/admin/',
  '/oauth/',
  '/account',
  '/tokens',
  '/activity',
  '/reset-password',
  '/verify-email',
] as const;

export function renderRobots(): string {
  // Shared links (/share/, /compare/) may be read, so that they unfold in chats; nginx.conf
  // tells search engines not to index them (X-Robots-Tag).
  const disallow = ROBOTS_DISALLOW.map((path) => `Disallow: ${path}`).join('\n');
  return `# Brick DNN (frontend/landing/render.ts)
User-agent: *
${disallow}

# AI assistants and answer engines: welcome on the public pages.
${AI_CRAWLERS.map((agent) => `User-agent: ${agent}`).join('\n')}
Allow: /
${disallow}

Sitemap: ${absolute('/sitemap.xml')}
`;
}

/**
 * /.well-known/security.txt (RFC 9116): where to report a security problem. Made with every
 * build, so the date it expires on, a year later, moves with every deploy.
 */
export function renderSecurityTxt(now: Date = new Date()): string {
  const expires = new Date(now);
  expires.setUTCFullYear(expires.getUTCFullYear() + 1);
  return `# Brick DNN (frontend/landing/render.ts)
Contact: mailto:${CONTACT_EMAIL}
Contact: ${SECURITY_ADVISORY_URL}
Expires: ${expires.toISOString().slice(0, 10)}T00:00:00.000Z
Preferred-Languages: en, de
Canonical: ${absolute(SECURITY_TXT_PATH)}
Policy: ${absolute(SECURITY_PATHS.en)}
`;
}

/** Every page of the site, each with its other language where there is one, and the app's. */
export function renderSitemap(): string {
  const pages = allPages().map((page) => {
    const links = alternateLinks(page.alternates)
      .replace(/<link rel="alternate"/g, '<xhtml:link rel="alternate"')
      .replace(/">/g, '"/>');
    return `<url><loc>${absolute(page.path)}</loc>${links ? `\n${links}\n` : ''}</url>`;
  });
  // The app's pages, with the hreflang links of /pricing and /de/preise/.
  const app = APP_PAGES.map((path) => {
    const page = appShellPages().find((candidate) => candidate.path === path);
    const links = alternateLinks(page?.alternates ?? {})
      .replace(/<link rel="alternate"/g, '<xhtml:link rel="alternate"')
      .replace(/">/g, '"/>');
    return `<url><loc>${absolute(path)}</loc>${links ? `\n${links}\n` : ''}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${[...pages, ...app].join('\n')}
</urlset>
`;
}

/** A summary for AI assistants and search (https://llmstxt.org), from the English page. */
export function renderLlms(): string {
  const c = en;
  const list = (entries: { title: string; html: string }[]) =>
    entries.map((item) => `- **${item.title}**: ${plainText(item.html)}`).join('\n');
  const columns = c.pricing.columns;
  const plans = PLANS.map((plan) => {
    const [name, price, compute, storage, longest, parallel] = c.pricing.row(plan);
    return `- **${name}**: ${price} per month; ${compute} of compute per month, ${storage} storage, ${columns[4].toLowerCase()} ${longest}, ${parallel} ${parallel === '1' ? 'training' : 'trainings'} at a time`;
  }).join('\n');
  return `# Brick DNN

> ${c.appDescription}

${c.glance.items.map((item) => `- **${item.term}**: ${plainText(item.html)}`).join('\n')}

## Use cases

${list(c.useCases.items)}

## How it works

${c.steps.items.map((item, index) => `${index + 1}. **${item.title}**: ${plainText(item.html)}`).join('\n')}

## Features

${list(c.features.items)}

## Pricing

${plainText(c.pricing.intro)} Prices in EUR per month including VAT.

${plans}

${c.pricing.notes.map((note) => `- ${note}`).join('\n')}

## ${c.privacy.title}

${plainText(c.privacy.intro)}

${list(c.privacy.items)}

## ${c.teaching.title}

${c.teaching.items.map((item) => `- ${item}`).join('\n')}
- ${plainText(c.teaching.discount)}

## FAQ

${c.faq.items.map((item) => `### ${item.question}\n\n${plainText(item.html)}`).join('\n\n')}

${llmsSections()}

## Links

- [Editor](${absolute(EDITOR_PATH)}): the web app
- [Examples](${absolute(EXAMPLES_PATHS.en)}): every built-in example with its layers, shapes and code
- [Guides](${absolute(GUIDES_PATHS.en)}): practical guides, listed above
- [Pricing](${absolute('/pricing')}): plans, limits and billing
- [Offers on request](${absolute(OFFERS_PATHS.en)}): price sheet of the team plan and course licences
- [Landing page in German](${absolute(PAGE_PATHS.de)})
- [Pricing in German](${absolute(pricingPath('de'))})
- [Documentation](${DOCS_URL}): training, data preparation, MCP server, REST API
- [MCP server](${REPOSITORY_URL}/blob/main/docs/mcp.md): connecting AI assistants
- [For AI agents](${absolute(AGENTS_PATHS.en)}): Brick DNN as a deep-learning environment for Claude and other MCP clients
- [Source code](${REPOSITORY_URL}) (Apache 2.0)
- [Privacy policy](${absolute('/privacy')}), [imprint](${absolute('/imprint')}), [terms](${absolute('/terms')}), [refund policy](${absolute('/refund')}), [accessibility](${absolute('/accessibility')}); privacy policy and terms in English translation, the German texts are binding
- Contact: ${CONTACT_EMAIL}
`;
}
