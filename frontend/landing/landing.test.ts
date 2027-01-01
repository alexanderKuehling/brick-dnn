import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { SIGNUP_SOURCES } from '../src/auth/signupSource.ts';
import { appShellPages, LEGAL_PAGES, legalInclude, renderAppShell } from './appPages.ts';
import {
  checkDist,
  checkLandingHtml,
  checkPageHtml,
  hreflangs,
  jsonLdTypes,
  LINK_PREVIEW_INCLUDE,
} from './check.ts';
import { COMMON } from './content/common.ts';
import { de as landingDe } from './content/de.ts';
import { en as landingEn } from './content/en.ts';
import { BADGE_MARKDOWN, CITATION_BIBTEX, CITATION_TEXT } from './content/info.en.ts';
import { pricingDe } from './content/pricing.de.ts';
import { pricingEn } from './content/pricing.en.ts';
import { exampleById, EXAMPLES, EXAMPLES_FILE, type ExampleData } from './examples/data.ts';
import { roundedPath, titleLines } from './examples/diagram.ts';
import { guideArt, hasOwnGuideArt } from './guideArt.ts';
import { IMAGE_DIR, imageSize, LOGO, OG_IMAGE, readImage, shotFiles } from './images.ts';
import {
  AGENTS_COPY,
  allPages,
  contentPages,
  contentShotIds,
  EXAMPLE_COPY,
  examplePath,
  GUIDE_COPY,
  guidePath,
  INFO_COPY,
  readingMinutes,
} from './pages.ts';
import {
  FONT_DIR,
  landingCss,
  minifyCss,
  PRELOADED_FONTS,
  renderStatic,
  staticPage,
} from './plugin.ts';
import {
  AI_CRAWLERS,
  CONTENT,
  plainText,
  renderLlms,
  renderPage,
  renderRobots,
  renderSecurityTxt,
  renderSitemap,
  ROBOTS_DISALLOW,
  shotIds,
  type Assets,
} from './render.ts';
import { sign } from './signs.ts';
import {
  ABOUT_PATHS,
  AGENTS_PATHS,
  APP_PAGES,
  BADGE_PATHS,
  CHANGELOG_URL,
  CONTENT_FOLDERS,
  DATA_PROTECTION_PATHS,
  EDITOR_PARAM,
  EDITOR_PATH,
  EXAMPLES_PATHS,
  FREE_CPU_MINUTES_UNCONFIRMED,
  GUIDES_PATHS,
  INLINE_SCRIPT,
  inlineScriptHash,
  OFFERS_PATHS,
  ONE_LINER,
  PAGE_PATHS,
  PLANS,
  PRICING_PATHS,
  pricingPath,
  registerUrl,
  RELEASE,
  REPOSITORY_URL,
  SECTION_IDS,
  SECURITY_PATHS,
  SECURITY_TXT_PATH,
  SEMESTER_PASS,
  signupUrl,
  TEACHING_PATHS,
  TEAM_ON_REQUEST,
} from './site.ts';

const FRONTEND = join(import.meta.dirname, '..');
const REPO = join(FRONTEND, '..');

/** Every screenshot a page of either language shows. */
const ALL_SHOT_IDS = [
  ...new Set([
    ...shotIds(CONTENT.en),
    ...shotIds(CONTENT.de),
    ...contentShotIds('en'),
    ...contentShotIds('de'),
  ]),
];

const ASSETS: Assets = {
  css: '/assets/landing-abc.css',
  fonts: ['/assets/inter-var-latin-abc.woff2', '/assets/fraunces-display-500-latin-abc.woff2'],
  favicon: '/favicon.svg',
  logo: { src: '/assets/logo-512-abc.png', width: 512, height: 512 },
  images: Object.fromEntries(
    ALL_SHOT_IDS.map((id) => [
      id,
      {
        sources: [480, 1056, 2112].map((width) => ({
          src: `/assets/${id}-${width}-abc.webp`,
          width,
          height: Math.round(width / 1.6),
        })),
      },
    ])
  ),
  ogImage: { src: '/assets/og-image-abc.jpg', width: 1200, height: 630 },
};

const LANGS = ['en', 'de'] as const;

/** app.html as the build writes it: index.html with the bundle's script and stylesheet. */
const APP_HTML = readFileSync(join(FRONTEND, 'index.html'), 'utf8')
  .replace('<script type="module" src="/src/main.tsx"></script>', '')
  .replace(
    '</head>',
    '<script type="module" crossorigin src="/assets/index-abc.js"></script>\n<link rel="stylesheet" crossorigin href="/assets/index-abc.css">\n</head>'
  );
const APP_SHELLS = new Map(
  appShellPages().map((page) => [page.path, renderAppShell(APP_HTML, page, ASSETS)])
);

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

function ldJson(doc: Document): { '@graph': Record<string, any>[] } {
  return JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!);
}

describe.each(LANGS)('landing page %s', (lang) => {
  const html = renderPage(lang, ASSETS);
  const doc = parse(html);
  const c = CONTENT[lang];

  test('passes the build check (lang, canonical, hreflang, JSON-LD, one h1)', () => {
    expect(checkLandingHtml(lang, html)).toEqual([]);
  });

  test('has its own title and description of a sensible length', () => {
    expect(doc.title).toBe(c.title);
    expect(c.title.length).toBeLessThanOrEqual(75);
    const description = doc.querySelector('meta[name="description"]')!.getAttribute('content')!;
    expect(description.length).toBeGreaterThan(80);
    expect(description.length).toBeLessThanOrEqual(170);
    const otherLang = lang === 'en' ? 'de' : 'en';
    expect(c.title).not.toBe(CONTENT[otherLang].title);
    expect(description).not.toBe(CONTENT[otherLang].description);
  });

  test('has Open Graph and Twitter meta with absolute addresses', () => {
    const meta = (name: string) =>
      doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content');
    expect(meta('og:image')).toBe(`https://brickdnn.com${ASSETS.ogImage.src}`);
    expect(meta('og:url')).toBe(
      lang === 'en' ? 'https://brickdnn.com/' : 'https://brickdnn.com/de/'
    );
    expect(meta('og:locale')).toBe(c.locale);
    expect(meta('twitter:card')).toBe('summary_large_image');
    expect(meta('twitter:image')).toBe(meta('og:image'));
  });

  test('JSON-LD: the real prices and the visible FAQ', () => {
    const graph = ldJson(doc)['@graph'];
    expect(jsonLdTypes(html)).toEqual([
      'Organization',
      'WebSite',
      'SoftwareApplication',
      'FAQPage',
    ]);
    const app = graph.find((node) => node['@type'] === 'SoftwareApplication')!;
    expect(app.offers.map((offer: any) => [offer.name, offer.price, offer.priceCurrency])).toEqual(
      PLANS.map((plan) => [plan.name, String(plan.price), 'EUR'])
    );
    expect(app.url).toBe(`https://brickdnn.com${EDITOR_PATH}`);
    expect(app.inLanguage).toEqual(['en', 'de']);
    for (const node of [app, graph.find((node) => node['@type'] === 'Organization')!]) {
      expect(node.areaServed).toEqual({ '@type': 'Continent', name: 'Europe' });
    }
    const faq = graph.find((node) => node['@type'] === 'FAQPage')!;
    const visible = [...doc.querySelectorAll('#faq h3')].map((h3) => h3.textContent);
    expect(faq.mainEntity.map((q: any) => q.name)).toEqual(visible);
    for (const [index, question] of faq.mainEntity.entries()) {
      expect(question.acceptedAnswer.text).toBe(
        doc.querySelectorAll('#faq h3 + p')[index].textContent!.replace(/\s+/g, ' ').trim()
      );
    }
  });

  test('semantic structure: sections with headings, one h1, a skip link', () => {
    expect(doc.documentElement.lang).toBe(lang);
    expect(doc.querySelectorAll('h1')).toHaveLength(1);
    for (const section of doc.querySelectorAll('section')) {
      const heading = doc.getElementById(section.getAttribute('aria-labelledby')!);
      expect(heading?.tagName).toMatch(/^H[12]$/);
    }
    expect(doc.querySelector('a.skip')!.getAttribute('href')).toBe('#main');
    expect(doc.querySelector('main#main')).not.toBeNull();
  });

  test('in-page links point to sections the inline script knows', () => {
    for (const id of SECTION_IDS) {
      expect(doc.getElementById(id), id).not.toBeNull();
    }
    for (const link of doc.querySelectorAll('a[href^="#"]')) {
      expect(SECTION_IDS).toContain(link.getAttribute('href')!.slice(1));
    }
  });

  test('loads nothing from elsewhere and needs no inline styles or other scripts', () => {
    for (const element of doc.querySelectorAll('[src], link[rel="stylesheet"], link[rel="icon"]')) {
      const url = element.getAttribute('src') ?? element.getAttribute('href')!;
      expect(url.startsWith('/')).toBe(true);
    }
    // The fonts of the first screen, from this site, fetched with the stylesheet.
    const preloads = [...doc.querySelectorAll('link[rel="preload"]')];
    expect(preloads.map((link) => link.getAttribute('href'))).toEqual(ASSETS.fonts);
    for (const link of preloads) {
      expect(link.getAttribute('as')).toBe('font');
      expect(link.getAttribute('type')).toBe('font/woff2');
      expect(link.hasAttribute('crossorigin')).toBe(true);
    }
    expect(doc.querySelectorAll('[style], style')).toHaveLength(0);
    const scripts = [...doc.querySelectorAll('script')];
    expect(scripts.filter((s) => !s.type).map((s) => s.textContent)).toEqual([INLINE_SCRIPT]);
    expect(scripts.filter((s) => s.type && s.type !== 'application/ld+json')).toHaveLength(0);
  });

  test('images have alt text and a size; screenshots several widths, lazy below the fold', () => {
    for (const img of doc.querySelectorAll('img')) {
      expect(img.hasAttribute('alt')).toBe(true);
      expect(Number(img.getAttribute('width'))).toBeGreaterThan(0);
      expect(Number(img.getAttribute('height'))).toBeGreaterThan(0);
    }
    const shots = [...doc.querySelectorAll('img[srcset]')];
    expect(shots).toHaveLength(shotIds(c).length);
    expect(shotIds(c).length).toBeGreaterThanOrEqual(12);
    for (const [index, img] of shots.entries()) {
      expect(img.getAttribute('alt')!.length, img.getAttribute('src')!).toBeGreaterThan(60);
      expect(img.getAttribute('srcset')!.split(',').length).toBeGreaterThanOrEqual(2);
      expect(img.getAttribute('sizes')).toBeTruthy();
      expect(img.getAttribute('decoding')).toBe('async');
      // Only the first (the hero) loads at once and first.
      expect(img.getAttribute('loading')).toBe(index === 0 ? null : 'lazy');
      expect(img.getAttribute('fetchpriority')).toBe(index === 0 ? 'high' : null);
    }
    expect(doc.querySelectorAll('#use-cases .rows img')).toHaveLength(c.useCases.items.length);
    expect(doc.querySelectorAll('#how-it-works .steps img')).toHaveLength(c.steps.items.length);
    expect(doc.querySelectorAll('#features .tiles img').length).toBeGreaterThanOrEqual(4);
  });

  test('alt texts are written for this language', () => {
    const otherLang = lang === 'en' ? 'de' : 'en';
    const alts = (content: typeof c) =>
      [...content.useCases.items, ...content.steps.items, ...content.features.items]
        .filter((item) => item.image)
        .map((item) => item.image!.alt);
    const mine = alts(c);
    for (const alt of mine) {
      expect(alts(CONTENT[otherLang])).not.toContain(alt);
    }
    expect(new Set(mine).size).toBe(mine.length);
  });

  test('links to the editor, pricing, the legal pages and the other language', () => {
    const hrefs = [...doc.querySelectorAll('a')].map((a) => a.getAttribute('href'));
    // The German page leads to its own pricing page (/de/preise/), which links to /pricing.
    const app = APP_PAGES.filter((path) => lang === 'en' || path !== '/pricing');
    for (const path of [signupUrl('home'), ...app, '/', '/de/', pricingPath(lang)]) {
      expect(hrefs).toContain(path);
    }
    // The page for AI agents: in the footer and in an answer of the FAQ.
    expect(hrefs.filter((href) => href === AGENTS_PATHS[lang])).toHaveLength(2);
    expect(hrefs).toContain(EXAMPLES_PATHS[lang]);
    expect(hrefs).toContain(GUIDES_PATHS[lang]);
    expect(html).toContain('mailto:alexander.kuehling@brickdnn.com');
    const other = doc.querySelector(`.lang a[hreflang="${lang === 'en' ? 'de' : 'en'}"]`)!;
    expect(other.getAttribute('lang')).toBe(lang === 'en' ? 'de' : 'en');
  });

  test('the hero: a lead of two sentences, then buttons, facts and the product', () => {
    const lead = doc.querySelector('.hero .lead')!.textContent!;
    expect(lead).toBe(c.hero.lead);
    expect(lead.split(/(?<=\.) /)).toHaveLength(2);
    expect(doc.querySelector('.hero h1 + .lead + .cta + .facts + .shot')).not.toBeNull();
  });

  test('the facts under the hero: each with a check mark that is not read out', () => {
    const facts = [...doc.querySelectorAll('.hero .facts li')];
    expect(facts.map((fact) => fact.textContent)).toEqual(c.hero.facts);
    for (const fact of facts) {
      const ticks = fact.querySelectorAll('svg.tick');
      expect(ticks).toHaveLength(1);
      expect(ticks[0].getAttribute('aria-hidden')).toBe('true');
    }
  });

  test('the pricing table lists every plan', () => {
    const rows = [...doc.querySelectorAll('#pricing tbody tr')];
    expect(rows.map((row) => row.querySelector('th')!.textContent)).toEqual(
      PLANS.map((plan) => plan.name)
    );
  });
});

test('the plans are those of brickdnn.com (deploy/sites/brickdnn.com/settings.env)', () => {
  const settings = readFileSync(join(REPO, 'deploy/sites/brickdnn.com/settings.env'), 'utf8');
  const plans = JSON.parse(settings.match(/^BRICKDNN_PLANS=(.*)$/m)![1]);
  expect(settings).toMatch(/^BRICKDNN_PRICE_CURRENCY=EUR$/m);
  expect(
    Object.entries(plans).map(([key, plan]: [string, any]) => ({
      key,
      name: plan.name,
      price: plan.price,
      pricePerYear: plan.price_per_year ?? null,
      cpuHoursPerMonth: plan.cpu_hours_per_month,
      storageGb: plan.storage_gb,
      cpuMinutesPerRun: plan.cpu_minutes_per_run,
      concurrentTrainings: plan.concurrent_trainings,
      overagePrice: plan.overage_price_per_cpu_hour ?? null,
      searchTrials: plan.limits?.search_trials ?? null,
      predictFileRows: plan.limits?.predict_file_rows ?? null,
      externalRunsPerMonth: plan.limits?.external_runs_per_month ?? null,
      collaborators: plan.limits?.collaborators ?? null,
      shareComparisons: (plan.features ?? []).includes('share_comparisons'),
      priority: plan.priority,
      support: plan.support,
    }))
  ).toEqual(PLANS);
  // The semester pass, the free plan before its e-mail address is confirmed, the team offer.
  const pass = plans[SEMESTER_PASS.plan];
  expect({ price: pass.pass_price, months: pass.pass_months }).toEqual({
    price: SEMESTER_PASS.price,
    months: SEMESTER_PASS.months,
  });
  expect(plans.free.cpu_minutes_unconfirmed).toBe(FREE_CPU_MINUTES_UNCONFIRMED);
  const onRequest = JSON.parse(settings.match(/^BRICKDNN_PLANS_ON_REQUEST=(.*)$/m)![1]);
  expect(onRequest.find((offer: any) => offer.key === 'team')).toEqual({
    key: 'team',
    ...TEAM_ON_REQUEST,
  });
});

test('the pricing copy states the approved prices, the pass and what plans gate', () => {
  const de = pricingDe;
  const text = JSON.stringify(de);
  for (const expected of [
    'Starter 90 €, Plus 240 €, Pro 690 €',
    'für 6 Monate für 39 €',
    '0,80 € (Starter), 0,70 € (Plus), 0,50 € (Pro)',
    '149 € pro Monat für 5 Plätze, Rechnung direkt (Kleinunternehmer nach § 19 UStG, ohne Umsatzsteuer)',
    'sind es 10 CPU-Minuten im Monat',
  ]) {
    expect(text).toContain(expected);
  }
  expect(de.row(PLANS[1])).toEqual([
    'Starter',
    '9 €',
    '12 CPU-Stunden',
    '3 GB',
    '1 CPU-Stunde',
    '1',
  ]);
  expect(de.row(PLANS[0])[2]).toBe('1 CPU-Stunde');
  const gates = de.sections.find((section) => section.id === 'unterschiede')!.html;
  expect(gates).toContain(
    '<th scope="row">Free</th><td>5</td><td>10.000</td><td>10</td><td>1</td>'
  );
  expect(gates).toContain('<th scope="row">Pro</th><td>unbegrenzt</td><td>1.000.000</td>');
  const en = landingEn.pricing;
  expect(en.row(PLANS[3])).toEqual(['Pro', '€69', '120 CPU hours', '25 GB', '6 CPU hours', '2']);
  expect(en.row(PLANS[0])[2]).toBe('1 CPU hour');
  expect(en.notes.join(' ')).toContain('Starter €90, Plus €240, Pro €690');
  expect(en.notes.join(' ')).toContain('Starter for 6 months for €39, paid once');
  expect(en.notes.join(' ')).toContain('€0.80 (Starter), €0.70 (Plus), €0.50 (Pro)');
  expect(JSON.stringify(landingEn)).not.toContain('1 CPU hours');
  expect(landingDe.pricing.notes.join(' ')).toContain('Starter 90 €, Plus 240 €, Pro 690 €');
});

test('the English pricing page has the sections and questions of the German one', () => {
  expect(pricingEn.sections).toHaveLength(pricingDe.sections.length);
  expect(pricingEn.faq.items).toHaveLength(pricingDe.faq.items.length);
  expect(pricingEn.columns).toHaveLength(pricingDe.columns.length);
  const text = JSON.stringify(pricingEn);
  for (const expected of [
    'Starter €90, Plus €240, Pro €690',
    'Starter for 6 months for €39, paid once',
    '€0.80 (Starter), €0.70 (Plus), €0.50 (Pro)',
    '€149 per month for 5 seats, invoiced directly (small business under § 19 UStG, no VAT shown)',
    'it is 10 CPU minutes per month',
    'trainings of Plus start before those of Free and Starter, those of Pro first',
    'Free on every plan: building networks, exporting code',
  ]) {
    expect(text).toContain(expected);
  }
  expect(text).not.toContain('1 CPU hours');
  expect(pricingEn.row(PLANS[1])).toEqual([
    'Starter',
    '€9',
    '12 CPU hours',
    '3 GB',
    '1 CPU hour',
    '1',
  ]);
  const gates = pricingEn.sections.find((section) => section.id === 'differences')!.html;
  expect(gates).toContain(
    '<th scope="row">Free</th><td>5</td><td>10,000</td><td>10</td><td>1</td>'
  );
  expect(gates).toContain('<th scope="row">Pro</th><td>unlimited</td><td>1,000,000</td>');
});

test('nginx.conf allows exactly the inline script on both landing pages', () => {
  const nginx = readFileSync(join(FRONTEND, 'nginx.conf'), 'utf8');
  const hashes = nginx.match(/'sha256-[^']+'/g);
  expect(hashes).toEqual([inlineScriptHash(), inlineScriptHash()]);
  // Both pages may load the self-hosted fonts (default-src 'none' would block them).
  for (const location of ['location = / {', 'location = /de/ {']) {
    const block = nginx.split(location)[1].split('\n    }')[0];
    expect(block).toContain(`style-src 'self'; font-src 'self'; img-src 'self';`);
  }
  // Only links with the editor's parameter go on to /app; other queries show the page.
  expect(EDITOR_PARAM).toBe('example');
  expect(nginx).toMatch(/location = \/ \{\s*if \(\$arg_example\) \{\s*return 302 \/app\?\$args;/);
  expect(nginx).toContain('try_files $uri /app.html;');
});

describe('the inline script', () => {
  const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const token = (exp: number) => `${base64url({ alg: 'HS256' })}.${base64url({ exp })}.sig`;
  const now = Date.now() / 1000;

  function run(url: string, tokens?: object | string): string | null {
    const parsed = new URL(url, 'https://brickdnn.com');
    let target: string | null = null;
    const location = {
      pathname: parsed.pathname,
      search: parsed.search,
      hash: parsed.hash,
      replace: (to: string) => {
        target = to;
      },
    };
    const storage = {
      getItem: (key: string) =>
        key === 'brickdnn:tokens' && tokens !== undefined
          ? typeof tokens === 'string'
            ? tokens
            : JSON.stringify(tokens)
          : null,
    };
    new Function('location', 'localStorage', INLINE_SCRIPT)(location, storage);
    return target;
  }

  test('leaves visitors on the landing page', () => {
    expect(run('/')).toBeNull();
    expect(run('/de/')).toBeNull();
    expect(run('/#faq')).toBeNull();
    expect(run('/#pricing')).toBeNull();
    // Links shared with tracking parameters show the landing page, not the editor.
    expect(run('/?utm_source=newsletter&utm_medium=email')).toBeNull();
    expect(run('/?fbclid=IwAR0abc')).toBeNull();
    expect(run('/?ref=producthunt')).toBeNull();
    expect(run('/?sample=1')).toBeNull();
    expect(run('/?example=')).toBeNull();
  });

  test('sends old links into the editor on to /app', () => {
    expect(run('/?example=unet')).toBe('/app?example=unet');
    expect(run('/?utm_source=x&example=mlp#b')).toBe('/app?utm_source=x&example=mlp#b');
    expect(run('/#token=abc')).toBe('/app#token=abc');
    // Only on /: the German page had no old links.
    expect(run('/de/#token=abc')).toBeNull();
  });

  test('leaves logged-in users on the landing page', () => {
    const valid = { access: token(now - 10), refresh: token(now + 3600) };
    expect(run('/', valid)).toBeNull();
    expect(run('/de/', valid)).toBeNull();
    expect(run('/#faq', valid)).toBeNull();
    expect(run('/?ref=x', valid)).toBeNull();
    expect(run('/?example=unet', valid)).toBe('/app?example=unet');
  });
});

describe('the build check', () => {
  let dir: string;
  /** The app's page as the build writes it: index.html with the address of the site. */
  const APP_HTML = readFileSync(join(FRONTEND, 'index.html'), 'utf8').replaceAll(
    '%SITE_URL%',
    'https://brickdnn.com'
  );

  function write(path: string, content: string | Buffer = '') {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'landing-'));
    for (const page of allPages()) {
      write(page.file, renderStatic(page, ASSETS));
    }
    write('app.html', APP_HTML);
    for (const page of appShellPages()) {
      write(page.file, APP_SHELLS.get(page.path)!);
    }
    write('robots.txt', renderRobots());
    write('sitemap.xml', renderSitemap());
    write('llms.txt', renderLlms());
    write(SECURITY_TXT_PATH.slice(1), renderSecurityTxt());
    for (const path of [
      ASSETS.css,
      ...ASSETS.fonts,
      ASSETS.favicon,
      BADGE_PATHS.en,
      BADGE_PATHS.de,
      '/brand/link-preview.png',
      ASSETS.logo.src,
      ASSETS.ogImage.src,
      '/assets/index-abc.js',
      '/assets/index-abc.css',
      ...Object.values(ASSETS.images).flatMap((image) => image.sources.map((s) => s.src)),
    ]) {
      write(path);
    }
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test('accepts a complete build', () => {
    expect(checkDist(dir)).toEqual([]);
  });

  test('finds a missing page, hreflang, JSON-LD or asset', () => {
    rmSync(join(dir, 'de/index.html'));
    write('index.html', renderPage('en', ASSETS).replace('hreflang="de"', 'hreflang="fr"'));
    rmSync(join(dir, 'app.html'));
    // A screenshot of a guide, a German example page and an English hreflang link of a guide.
    const image = ASSETS.images.segmentation.sources[0].src;
    rmSync(join(dir, image.slice(1)));
    rmSync(join(dir, 'de/beispiele/unet/index.html'));
    const guide = staticPage('/guides/imbalanced-classes/')!;
    write(
      guide.file,
      renderStatic(guide, ASSETS).replace(
        'hreflang="de" href="https://brickdnn.com/de/anleitungen/unausgewogene-klassen/"',
        'hreflang="de" href="https://brickdnn.com/de/anleitungen/"'
      )
    );
    expect(checkDist(dir)).toEqual([
      'en: hreflang de',
      `/: ${image} is missing`,
      'de/index.html is missing',
      `/guides/image-segmentation-u-net/: ${image} is missing`,
      '/guides/imbalanced-classes/: hreflang de',
      'de/beispiele/unet/index.html is missing',
      `/de/anleitungen/bildsegmentierung-u-net/: ${image} is missing`,
      '/guides/imbalanced-classes/: /de/anleitungen/ has no hreflang link back to it',
      '/de/anleitungen/unausgewogene-klassen/: /guides/imbalanced-classes/ has no hreflang link back to it',
      'app.html is missing',
    ]);
    // A page the sitemap does not list.
    write('sitemap.xml', renderSitemap().replace('<loc>https://brickdnn.com/de/preise/</loc>', ''));
    expect(checkDist(dir)).toContain('sitemap.xml lacks /de/preise/');
    write(
      'index.html',
      renderPage('en', ASSETS).replace(/<script type="application\/ld\+json">/, '<script>')
    );
    expect(checkDist(dir)).toContain('en: valid JSON-LD');
  });

  test('finds a page without its fonts, and a font of the stylesheet that is not there', () => {
    const page = staticPage('/examples/')!;
    write(page.file, renderStatic(page, ASSETS).replace(/<link rel="preload"[^>]*>\n/, ''));
    write(ASSETS.css, "@font-face{src:url('/assets/jetbrains-mono-var-latin-abc.woff2')}");
    expect(checkDist(dir)).toEqual([
      `${ASSETS.css}: /assets/jetbrains-mono-var-latin-abc.woff2 is missing`,
      '/examples/: the preloads of its two fonts',
    ]);
  });

  test('finds an app page without the link preview of shared links, or without its image', () => {
    write('app.html', APP_HTML.replace(LINK_PREVIEW_INCLUDE, ''));
    rmSync(join(dir, 'brand/link-preview.png'));
    expect(checkDist(dir)).toEqual([
      'app.html lacks the include for the link preview of shared links',
      'app.html: /brand/link-preview.png is missing',
    ]);
    rmSync(join(dir, SECURITY_TXT_PATH.slice(1)));
    expect(checkDist(dir)).toContain('.well-known/security.txt is missing');
  });
});

/** The rules of robots.txt that apply to a crawler: the group naming it, else `*` (RFC 9309). */
function robotsRules(text: string, agent: string): string[] {
  const groups: { agents: string[]; rules: string[] }[] = [];
  let last = '';
  for (const line of text.split('\n')) {
    const [key, value] = line.split(/:\s*/, 2);
    if (key === 'User-agent') {
      if (last !== 'User-agent') {
        groups.push({ agents: [], rules: [] });
      }
      groups.at(-1)!.agents.push(value);
    } else if (key === 'Allow' || key === 'Disallow') {
      groups.at(-1)!.rules.push(`${key}: ${value}`);
    }
    if (key && !line.startsWith('#')) {
      last = key;
    }
  }
  const group =
    groups.find((candidate) => candidate.agents.includes(agent)) ??
    groups.find((candidate) => candidate.agents.includes('*'))!;
  return group.rules;
}

test('robots.txt: AI crawlers may read the public pages, nobody the private paths', () => {
  const robots = renderRobots();
  const disallow = ROBOTS_DISALLOW.map((path) => `Disallow: ${path}`);
  expect(robotsRules(robots, 'SomeSearchEngine')).toEqual(disallow);
  for (const agent of [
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
  ]) {
    expect(AI_CRAWLERS).toContain(agent);
    expect(robotsRules(robots, agent), agent).toEqual(['Allow: /', ...disallow]);
  }
  expect(disallow).not.toContain('Disallow: /share/');
  expect(disallow).toContain('Disallow: /api/');
});

test('robots.txt, sitemap.xml and llms.txt', () => {
  expect(renderRobots()).toContain('Sitemap: https://brickdnn.com/sitemap.xml');
  const sitemap = parse(renderSitemap());
  const locs = [...sitemap.querySelectorAll('loc')].map((loc) => loc.textContent);
  expect(locs).toEqual([
    ...allPages().map((page) => `https://brickdnn.com${page.path}`),
    ...APP_PAGES.map((path) => `https://brickdnn.com${path}`),
  ]);
  expect(locs).toContain('https://brickdnn.com/examples/unet/');
  expect(locs).toContain('https://brickdnn.com/de/preise/');
  expect(renderSitemap()).toContain(
    '<xhtml:link rel="alternate" hreflang="de" href="https://brickdnn.com/de/"/>'
  );
  const llms = renderLlms();
  expect(llms.startsWith('# Brick DNN\n\n> ')).toBe(true);
  for (const plan of PLANS) {
    expect(llms).toContain(`**${plan.name}**: €${plan.price} per month`);
  }
  expect(llms).toContain('Switzerland');
  expect(llms).not.toMatch(/<[a-z]/);
  // Every guide and the overviews, pricing and the legal pages, each with a description.
  for (const entry of GUIDE_COPY.en.guides) {
    expect(llms).toMatch(new RegExp(`\\(https://brickdnn\\.com${guidePath('en', entry)}\\): \\S`));
  }
  for (const path of [EXAMPLES_PATHS.en, GUIDES_PATHS.en, '/pricing']) {
    expect(llms).toMatch(new RegExp(`\\(https://brickdnn\\.com${path}\\): \\S`));
  }
  for (const path of APP_PAGES) {
    expect(llms).toContain(`(https://brickdnn.com${path})`);
  }
});

test('plainText drops markup', () => {
  expect(plainText('An <code>nn.Module</code> &amp; <q>quoted</q>')).toBe(
    'An nn.Module & “quoted”'
  );
});

test('minifyCss keeps selectors and media queries intact', () => {
  expect(
    minifyCss(
      '/* x */\na:hover ,\n.b > .c {\n  color: red;\n}\n@media (min-width: 54rem) {\n  .d { margin: 0 auto; }\n}'
    )
  ).toBe('a:hover,.b>.c{color:red}@media (min-width:54rem){.d{margin:0 auto}}');
  // The fonts' addresses and the names of the local fallbacks stay as they are.
  expect(
    minifyCss(
      "@font-face {\n  font-family: 'Inter Fallback';\n  src: local('Arial'), local('Liberation Sans');\n}\n@font-face {\n  src: url('/assets/inter-var-latin-Dx4_kXJ-l.woff2') format('woff2');\n}"
    )
  ).toBe(
    "@font-face{font-family:'Inter Fallback';src:local('Arial'),local('Liberation Sans')}@font-face{src:url('/assets/inter-var-latin-Dx4_kXJ-l.woff2') format('woff2')}"
  );
});

test("the stylesheet's fonts are the app's own files, at the address the build gives them", () => {
  const named: string[] = [];
  const css = landingCss((name, data) => {
    named.push(name);
    expect(data.length, name).toBeGreaterThan(10_000);
    return `/assets/${name.replace('.woff2', '-abc.woff2')}`;
  });
  expect(named).toEqual([
    'inter-var-latin.woff2',
    'fraunces-display-500-latin.woff2',
    'jetbrains-mono-var-latin.woff2',
  ]);
  expect([...css.matchAll(/url\(('[^']+')\)/g)].map(([, url]) => url)).toEqual(
    named.map((name) => `'/assets/${name.replace('.woff2', '-abc.woff2')}'`)
  );
  for (const name of PRELOADED_FONTS) {
    expect(named).toContain(name);
    expect(existsSync(join(FONT_DIR, name))).toBe(true);
  }
  // A font that is not there fails the build.
  expect(() => landingCss((name) => name, "src: url('no-such-font.woff2');")).toThrow();
});

test('every screenshot exists in several widths of the same proportions, and no others', () => {
  const ids = ALL_SHOT_IDS;
  for (const lang of LANGS) {
    for (const id of new Set([...shotIds(CONTENT[lang]), ...contentShotIds(lang)])) {
      const files = shotFiles(id, lang);
      expect(files.length, id).toBeGreaterThanOrEqual(2);
      // At least twice the width the page shows it at (1x and 2x screens).
      expect(files.at(-1)!.width, id).toBeGreaterThanOrEqual(640);
      for (const file of files) {
        expect(
          Math.abs(file.height / file.width - files[0].height / files[0].width),
          id
        ).toBeLessThan(0.01);
        // Optimised: no single file is large.
        expect(readImage(file.name).data.length, file.name).toBeLessThan(260_000);
      }
    }
  }
  const unused = readdirSync(IMAGE_DIR).filter(
    (name) =>
      name.endsWith('.webp') &&
      !ids.some((id) => new RegExp(`^${id}(\\.de)?-\\d+\\.webp$`).test(name))
  );
  expect(unused).toEqual([]);
  expect(() => shotFiles('no-such-shot', 'en')).toThrow();
});

test('the Open Graph image and the logo', () => {
  expect(readImage(OG_IMAGE).size).toEqual({ width: 1200, height: 630 });
  expect(readImage(LOGO).size).toEqual({ width: 512, height: 512 });
  expect(() => imageSize(new Uint8Array(32))).toThrow();
});

// ------------------------------------------------------------------------- content pages

const PAGES = contentPages();
const RENDERED = new Map([
  ...PAGES.map((page) => [page.path, renderStatic(page, ASSETS)] as const),
  ...APP_SHELLS,
]);
const KNOWN_PATHS = new Set([
  ...allPages().map((page) => page.path),
  EDITOR_PATH,
  // The app's sign-up form (site.ts, registerUrl).
  '/register',
  ...APP_PAGES,
  SECURITY_TXT_PATH,
]);

describe.each(PAGES.map((page) => [page.path, page] as const))('content page %s', (_, page) => {
  const html = RENDERED.get(page.path)!;
  const doc = parse(html);

  test('passes the build check: title, description, canonical, hreflang, JSON-LD, one h1', () => {
    expect(checkPageHtml(page, html)).toEqual([]);
    expect(doc.title).toBe(page.title);
    expect(page.title.length).toBeLessThanOrEqual(75);
    expect(page.description.length).toBeGreaterThan(80);
    expect(page.description.length).toBeLessThanOrEqual(170);
  });

  test('its language versions point at each other', () => {
    const links = hreflangs(html);
    if (!page.alternates.en) {
      expect(links).toEqual({});
      return;
    }
    expect(links[page.lang]).toBe(page.path);
    for (const lang of LANGS) {
      const other = RENDERED.get(links[lang])!;
      expect(parse(other).documentElement.lang).toBe(lang);
      expect(hreflangs(other)).toEqual(links);
      // The language switch leads there too.
      expect(doc.querySelector(`header .lang a[hreflang="${lang}"]`)!.getAttribute('href')).toBe(
        links[lang]
      );
    }
  });

  test('the JSON-LD is valid and its breadcrumbs are the visible ones', () => {
    const graph = ldJson(doc)['@graph'];
    const crumbs = graph.find((node) => node['@type'] === 'BreadcrumbList')!;
    const visible = [...doc.querySelectorAll('.crumbs a')];
    expect(crumbs.itemListElement.map((item: any) => [item.name, item.item])).toEqual(
      visible.map((a) => [a.textContent, `https://brickdnn.com${a.getAttribute('href')}`])
    );
    expect(crumbs.itemListElement.at(-1).item).toBe(`https://brickdnn.com${page.path}`);
    for (const node of graph) {
      if (['TechArticle', 'Article', 'HowTo'].includes(node['@type'])) {
        expect(node.author).toEqual({
          '@type': 'Person',
          name: 'Alexander Kühling',
          url: 'https://github.com/alexanderKuehling',
        });
        expect(node.inLanguage).toBe(page.lang);
        expect(node.datePublished).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(node.dateModified).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });

  test('JSON-LD: one organisation and application, with the same name, description and sameAs', () => {
    const graph = ldJson(doc)['@graph'];
    for (const node of graph) {
      if (['Organization', 'SoftwareApplication'].includes(node['@type'])) {
        expect(node.name).toBe('Brick DNN');
        expect(node.description).toBe(ONE_LINER.en);
        expect(node.sameAs).toEqual([REPOSITORY_URL]);
      }
    }
    expect(graph[0].url).toBe('https://brickdnn.com/');
    expect(graph[0].logo.url).toMatch(/^https:\/\/brickdnn\.com\//);
  });

  test.runIf(page.kind === 'guide')(
    'a guide: answer first, the date, a FAQPage only of visible Q&A',
    () => {
      const entry = GUIDE_COPY[page.lang].guides.find((guide) => guide.id === page.id)!;
      const lead = doc.querySelector('.page-head h1 + .lead')!.textContent!;
      expect(lead).toBe(plainText(entry.lead));
      const time = doc.querySelector('.page-head .byline time')!;
      expect(time.getAttribute('datetime')).toBe(entry.modified);
      expect(doc.querySelector('.page-head .byline')!.textContent).toContain(
        COMMON[page.lang].updated
      );
      const graph = ldJson(doc)['@graph'];
      const article = graph.find((node) => node['@type'] === 'Article')!;
      expect([article.datePublished, article.dateModified]).toEqual([
        entry.published,
        entry.modified,
      ]);
      const faq = graph.find((node) => node['@type'] === 'FAQPage')!;
      if (!entry.faq) {
        expect(faq).toBeUndefined();
        return;
      }
      const questions = [...doc.querySelectorAll('#faq h3')];
      expect(faq.mainEntity.map((q: any) => q.name)).toEqual(questions.map((h3) => h3.textContent));
      for (const [index, question] of faq.mainEntity.entries()) {
        expect(question.acceptedAnswer.text).toBe(
          questions[index].nextElementSibling!.textContent!.replace(/\s+/g, ' ').trim()
        );
      }
    }
  );

  test('every link leads somewhere that exists', () => {
    for (const a of doc.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href')!;
      if (href.startsWith('#')) {
        expect(doc.getElementById(href.slice(1)), href).not.toBeNull();
      } else if (href.startsWith('/')) {
        const [path, query] = href.split('#')[0].split('?');
        expect(KNOWN_PATHS.has(path), href).toBe(true);
        if (query) {
          expect([EDITOR_PATH, '/register']).toContain(path);
          const params = new URLSearchParams(query);
          if (params.has('example')) {
            expect(EXAMPLES.map((example) => example.id)).toContain(params.get('example'));
          }
          // A sign-up link names its page (site.ts, signupUrl); links in the text need not.
          if (params.has('src')) {
            expect(SIGNUP_SOURCES).toContain(params.get('src'));
          }
          expect([...params.keys()].every((key) => key === 'example' || key === 'src')).toBe(true);
        }
      } else {
        expect(href, href).toMatch(/^(https:\/\/github\.com\/alexanderKuehling\/|mailto:)/);
      }
    }
  });

  test('accessible: lang, headings in order, alt texts, labelled regions, no script', () => {
    expect(doc.documentElement.lang).toBe(page.lang);
    const levels = [...doc.querySelectorAll('main h1, main h2, main h3')].map((h) =>
      Number(h.tagName[1])
    );
    expect(levels[0]).toBe(1);
    for (const [index, level] of levels.entries()) {
      expect(level - (levels[index - 1] ?? 0)).toBeLessThanOrEqual(1);
    }
    for (const img of doc.querySelectorAll('main img')) {
      expect(img.getAttribute('alt')!.length).toBeGreaterThan(40);
      expect(img.getAttribute('loading')).toBe('lazy');
    }
    for (const region of doc.querySelectorAll('[tabindex="0"]')) {
      const name = region.getAttribute('aria-label') ?? region.getAttribute('aria-labelledby');
      expect(name, region.outerHTML.slice(0, 80)).toBeTruthy();
    }
    for (const section of doc.querySelectorAll('section')) {
      expect(doc.getElementById(section.getAttribute('aria-labelledby')!)?.tagName).toBe('H2');
    }
    expect([...doc.querySelectorAll('script')].map((script) => script.type)).toEqual([
      'application/ld+json',
    ]);
    expect(doc.querySelectorAll('[style], style')).toHaveLength(0);
    for (const element of doc.querySelectorAll('[src], link[href]')) {
      const url = element.getAttribute('src') ?? element.getAttribute('href')!;
      expect(url.startsWith('/') || url.startsWith('https://brickdnn.com/'), url).toBe(true);
    }
  });
});

describe('the typography of the app on the static pages (signs.ts)', () => {
  const pages = new Map([
    ...LANGS.map((lang) => [PAGE_PATHS[lang], renderPage(lang, ASSETS)] as const),
    ...RENDERED,
  ]);
  const docs = [...pages].map(([path, html]) => [path, parse(html)] as const);

  test('the signs are the shapes of StatusGlyph, hidden from screen readers', () => {
    const glyph = readFileSync(join(FRONTEND, 'src/components/status/StatusGlyph.tsx'), 'utf8');
    for (const kind of ['done', 'info', 'warning', 'failed'] as const) {
      for (const [, d] of sign(kind).matchAll(/ d="([^"]+)"/g)) {
        expect(glyph, `${kind}: ${d}`).toContain(`d="${d}"`);
      }
    }
    let count = 0;
    for (const [path, doc] of docs) {
      for (const svg of doc.querySelectorAll('svg.sign')) {
        count++;
        expect(svg.getAttribute('aria-hidden'), path).toBe('true');
        expect(svg.getAttribute('focusable'), path).toBe('false');
        expect(['done', 'info', 'warning', 'failed']).toContain(svg.getAttribute('data-kind'));
      }
    }
    expect(count).toBeGreaterThan(60);
  });

  test('hints are notes: a sign, a lead word ending in a full stop, the text, one link at most', () => {
    const notes = docs.flatMap(([path, doc]) =>
      [...doc.querySelectorAll('.note-aside')].map((element) => [path, element] as const)
    );
    for (const [path, element] of notes) {
      expect(element.querySelectorAll(':scope > svg.sign'), path).toHaveLength(1);
      const lead = element.querySelector('.note-text > .note-lead')!.textContent!;
      expect(lead, path).toMatch(/^\p{Lu}[^.]*\.$/u);
      expect(element.querySelector('.note-text')!.textContent!.length).toBeGreaterThan(
        lead.length + 20
      );
      expect(element.querySelectorAll('a').length, path).toBeLessThanOrEqual(1);
      expect(element.getAttribute('data-kind'), path).not.toBe('failed');
    }
    const at = (path: string) => notes.filter(([where]) => where === path).map(([, e]) => e);
    for (const lang of LANGS) {
      const t = COMMON[lang].notes;
      // The discount on the start page and on the page for lecturers.
      for (const path of [PAGE_PATHS[lang], TEACHING_PATHS[lang]]) {
        const discount = at(path).find((element) => element.classList.contains('discount'))!;
        expect(discount.querySelector('.note-lead')!.textContent).toBe(t.discount);
      }
      expect(at(EXAMPLES_PATHS[lang])[0].querySelector('.note-lead')!.textContent).toBe(
        t.goodToKnow
      );
      expect(at(OFFERS_PATHS[lang])[0].querySelector('.note-lead')!.textContent).toBe(t.tip);
    }
    expect(at('/imprint')[0].querySelector('.note-lead')!.textContent).toBe(COMMON.en.notes.note);
    // No hint is left as a plain paragraph of its own.
    for (const [path, doc] of docs) {
      expect(
        doc.querySelectorAll('main p.note, main p.discount:not(.note-aside)'),
        path
      ).toHaveLength(0);
    }
  });

  test('plans: what they include after the sign of "done", "Recommended" as a tag', () => {
    for (const path of [PRICING_PATHS.de, PRICING_PATHS.en]) {
      const doc = parse(pages.get(path)!);
      for (const card of doc.querySelectorAll('.plan-card')) {
        const items = [...card.querySelectorAll('ul.included > li')];
        expect(items.length, path).toBeGreaterThanOrEqual(4);
        for (const item of items) {
          expect(item.querySelector('svg.sign[data-kind="done"]'), path).not.toBeNull();
        }
      }
      const recommended = doc.querySelectorAll('.plan-card.recommended h3 .tag');
      expect(recommended, path).toHaveLength(1);
      expect(doc.querySelectorAll('.badge'), path).toHaveLength(0);
    }
  });

  test('the topic of a guide is a tag; nothing else on the pages is a coloured label', () => {
    for (const lang of LANGS) {
      const doc = parse(pages.get(GUIDES_PATHS[lang])!);
      const topics = [...doc.querySelectorAll('.guide-card .kicker > .tag')].map(
        (element) => element.textContent
      );
      expect(topics).toEqual(
        GUIDE_COPY[lang].guides.flatMap((entry) => (entry.topic ? [entry.topic] : []))
      );
    }
    for (const [path, doc] of docs) {
      expect(doc.querySelectorAll('.badge, .pill'), path).toHaveLength(0);
    }
  });
});

test('the content pages: every example and guide in both languages, unique titles', () => {
  const ids = EXAMPLES.map((example) => example.id);
  for (const lang of LANGS) {
    const copy = EXAMPLE_COPY[lang];
    expect(copy.examples.map((example) => example.id).sort()).toEqual([...ids].sort());
    // The gallery lists every example once.
    expect(copy.gallery.groups.flatMap((group) => group.ids).sort()).toEqual([...ids].sort());
    for (const example of copy.examples) {
      expect(example.related.length).toBeGreaterThanOrEqual(2);
      expect(example.related).not.toContain(example.id);
      for (const id of example.related) {
        expect(ids).toContain(id);
      }
    }
    for (const guide of GUIDE_COPY[lang].guides) {
      for (const id of guide.examples) {
        expect(ids).toContain(id);
      }
    }
  }
  expect(GUIDE_COPY.en.guides.map((guide) => guide.id)).toEqual(
    GUIDE_COPY.de.guides.map((guide) => guide.id)
  );
  expect(GUIDE_COPY.en.guides.length).toBeGreaterThanOrEqual(3);
  const titles = allPages().map((page) => page.title);
  expect(new Set(titles).size).toBe(titles.length);
  const descriptions = allPages().map((page) => page.description);
  expect(new Set(descriptions).size).toBe(descriptions.length);
  for (const page of PAGES) {
    expect(
      CONTENT_FOLDERS.some((folder) => page.path.startsWith(folder)),
      page.path
    ).toBe(true);
  }
});

describe.each(LANGS)('the guides overview in %s', (lang) => {
  const guides = GUIDE_COPY[lang].guides;
  const doc = parse(RENDERED.get(GUIDES_PATHS[lang])!);
  const cards = [...doc.querySelectorAll('.guide-grid > li.guide-card')];

  test('has a card for every guide, in their order, each one link named by its title', () => {
    expect(cards).toHaveLength(guides.length);
    expect(doc.querySelectorAll('.guide-card')).toHaveLength(guides.length);
    for (const [index, card] of cards.entries()) {
      const guide = guides[index];
      // One link, in the heading: landing.css stretches it over the card.
      const links = card.querySelectorAll('a');
      expect(links).toHaveLength(1);
      expect(links[0].getAttribute('href')).toBe(`${GUIDES_PATHS[lang]}${guide.slug}/`);
      expect(links[0].textContent).toBe(guide.short ?? guide.h1);
      expect(links[0].parentElement!.tagName).toBe('H2');
      expect(links[0].hasAttribute('aria-label')).toBe(false);
      expect(card.querySelector('.summary')!.textContent).toBe(plainText(guide.summary));
      expect(card.querySelector('.kicker')?.textContent).toBe(guide.topic);
      expect(card.querySelector('.foot')!.textContent).toContain(
        COMMON[lang].guide.readingTime(readingMinutes(guide))
      );
    }
  });

  test('the drawings and “Read guide” are decoration: hidden, and no images to load', () => {
    for (const card of cards) {
      const art = card.querySelectorAll('svg');
      expect(art).toHaveLength(1);
      expect(art[0].getAttribute('class')).toBe('art');
      expect(art[0].getAttribute('aria-hidden')).toBe('true');
      expect(art[0].querySelector('text, image, use, a')).toBeNull();
      const go = card.querySelector('.go')!;
      expect(go.textContent).toBe(COMMON[lang].guide.read);
      expect(go.getAttribute('aria-hidden')).toBe('true');
    }
    expect(doc.querySelectorAll('main img')).toHaveLength(0);
  });

  test('opens with one sentence that names deep learning', () => {
    const lead = doc.querySelector('.page-head .lead')!.textContent!;
    expect(lead).toMatch(/deep[- ]learning/i);
    expect(lead.match(/[.!?](\s|$)/g)).toHaveLength(1);
    expect(lead.length).toBeLessThan(180);
  });

  test('fills its rows on a wide screen: three cards, or two wide ones', () => {
    const wide = cards.filter((card) => card.classList.contains('wide')).length;
    expect(wide % 2).toBe(0);
    expect((cards.length - wide) % 3).toBe(0);
    // The wide ones come first.
    expect(cards.slice(0, wide).every((card) => card.classList.contains('wide'))).toBe(true);
    // Two in a row on a tablet: the first alone if their number is odd.
    expect(cards[0].classList.contains('first')).toBe(cards.length % 2 === 1);
  });
});

test('the cards of the guides: reading time from the text, a drawing for any guide', () => {
  for (const lang of LANGS) {
    for (const guide of GUIDE_COPY[lang].guides) {
      expect(readingMinutes(guide), guide.id).toBeGreaterThanOrEqual(2);
      expect(readingMinutes(guide), guide.id).toBeLessThanOrEqual(30);
      // The card is one link: its sentence has none of its own.
      expect(guide.summary).not.toMatch(/<a\b/);
    }
  }
  const guide = GUIDE_COPY.en.guides[0];
  expect(readingMinutes({ ...guide, lead: 'Short.', sections: [] })).toBe(1);
  for (const id of ['no-code', 'tabular', 'segmentation', 'imbalanced', 'gdpr', 'shape-errors']) {
    expect(hasOwnGuideArt(id), id).toBe(true);
  }
  // Guides written later: by a word of their id, else the general drawing.
  expect(hasOwnGuideArt('activation-functions')).toBe(true);
  expect(guideArt('activation-functions')).not.toBe(guideArt('no-code'));
  expect(hasOwnGuideArt('something-new')).toBe(false);
  const drawings = [
    ...GUIDE_COPY.en.guides.map((entry) => entry.id),
    'activation-functions',
    'parameters-features-data-points',
    'something-new',
  ].map(guideArt);
  expect(new Set(drawings).size).toBe(drawings.length);
  for (const svg of drawings) {
    expect(svg).toMatch(/^<svg class="art" viewBox="0 0 320 160"/);
    expect(svg).not.toMatch(/style=|<style|href=|url\(/);
  }
});

test('the German pages show screenshots of the German app, the English ones of the English', () => {
  for (const id of new Set([...shotIds(CONTENT.de), ...contentShotIds('de')])) {
    expect(
      shotFiles(id, 'de').every((file) => file.name.startsWith(`${id}.de-`)),
      id
    ).toBe(true);
  }
  for (const id of new Set([...shotIds(CONTENT.en), ...contentShotIds('en')])) {
    expect(
      shotFiles(id, 'en').every((file) => /^[a-z-]+-\d+\.webp$/.test(file.name)),
      id
    ).toBe(true);
  }
});

test('the pages say where the server is, and never that it is in the EU', () => {
  // brickdnn.com's server is in Switzerland (Infomaniak, Geneva), which is in Europe but not
  // in the EU; the privacy policy (deploy/sites/brickdnn.com/legal/privacy.md) says the same.
  const texts = [
    ...LANGS.map((lang) => renderPage(lang, ASSETS)),
    ...RENDERED.values(),
    renderLlms(),
  ].map((html) => plainText(html.replace(/<script[\s\S]*?<\/script>/g, '')));
  const wrong =
    /\b(hosted in the EU|EU[- ]servers?|servers? in the EU|EU[- ]hosting)\b|in der EU gehostet|Servern? in der EU|EU-Server/i;
  for (const text of texts) {
    expect(text).not.toMatch(wrong);
  }
  for (const lang of LANGS) {
    const home = parse(renderPage(lang, ASSETS));
    expect(home.querySelector('#privacy')!.textContent).toMatch(/Switzerland|Schweiz/);
    // The section on data in Europe leads to the privacy policy and to the GDPR guide.
    const links = [...home.querySelectorAll('#privacy a')].map((a) => a.getAttribute('href'));
    const gdpr = GUIDE_COPY[lang].guides.find((guide) => guide.id === 'gdpr')!;
    expect(links).toEqual(
      expect.arrayContaining(['/privacy', `${GUIDES_PATHS[lang]}${gdpr.slug}/`])
    );
  }
});

/** Numbers that a page may state about an example: its parameters, shapes and settings. */
function facts(example: ExampleData): Set<number> {
  const found = new Set<number>();
  const add = (value: unknown) => {
    if (typeof value === 'number') {
      found.add(value);
    }
  };
  add(example.total_params);
  add(example.neural_params);
  // The parameters of all layers of a type, e.g. of all convolutions.
  const byType = new Map<string, number>();
  for (const node of example.nodes) {
    byType.set(node.type, (byType.get(node.type) ?? 0) + (node.num_params ?? 0));
  }
  byType.forEach(add);
  for (const node of example.nodes) {
    add(node.num_params);
    add(node.output_shape?.reduce((a, b) => a * b, 1));
    const numbers = Object.values(node.params)
      .flat()
      .filter((value): value is number => typeof value === 'number');
    numbers.forEach(add);
    for (const a of numbers) {
      for (const b of numbers) {
        add(a * b);
      }
    }
  }
  return found;
}

/** Facts about the data and the server's limits, not about an example itself. */
const DATA_FACTS = new Set([2_000, 5_000, 10_000, 50_000, 60_000, 70_000, 1_000_000]);

describe.each(EXAMPLES.map((example) => [example.id, example] as const))(
  'example %s',
  (id, example) => {
    test.each(LANGS)('the numbers in the %s text are those of the example', (lang) => {
      const copy = EXAMPLE_COPY[lang].examples.find((candidate) => candidate.id === id)!;
      const text = plainText(
        [copy.description, copy.lead, ...copy.what, ...copy.when, copy.train].join(' ')
      );
      const separator = lang === 'de' ? '.' : ',';
      const allowed = facts(example);
      for (const [number] of text.matchAll(new RegExp(`\\d{1,3}(?:\\${separator}\\d{3})+`, 'g'))) {
        const value = Number(number.split(separator).join(''));
        expect(allowed.has(value) || DATA_FACTS.has(value), `${number} (${lang})`).toBe(true);
      }
    });

    test.each(LANGS)('the %s page shows the layers, the diagram and the code', (lang) => {
      const doc = parse(RENDERED.get(examplePath(lang, id))!);
      const rows = [...doc.querySelectorAll('table.layers tbody tr')];
      expect(rows.map((row) => row.querySelector('th')!.textContent)).toEqual(
        example.nodes.map((node) => node.id)
      );
      expect(doc.querySelectorAll('svg.network .node')).toHaveLength(example.nodes.length);
      expect(doc.querySelectorAll('svg.network path.edge')).toHaveLength(example.edges.length);
      expect(doc.querySelector('svg.network title')!.textContent).toBeTruthy();
      // The code on the page is exactly the generator's (examples.json).
      expect(doc.querySelector('pre.code code')!.textContent).toBe(example.code);
      expect(doc.querySelector('.page-head a.button')!.getAttribute('href')).toBe(
        `/app?example=${id}&src=example`
      );
    });
  }
);

test('examples.json: parameter counts add up, every script is PyTorch or scikit-learn', () => {
  for (const example of EXAMPLES) {
    if (example.family === 'neural') {
      expect(example.total_params).toBe(
        example.nodes.reduce((sum, node) => sum + (node.num_params ?? 0), 0)
      );
    }
    expect(example.code).toMatch(/^# Built with Brick DNN/);
    expect(example.code).toMatch(
      example.framework === 'pytorch' ? /^import torch$/m : /^from sklearn\./m
    );
  }
});

// The backend makes examples.json (python -m brickdnn.examples.export), and its tests check
// that the file is current. This test does the same when Python is there (as in CI): the
// code generator needs nothing but Python. It writes nothing.
const python = spawnSync('python3', ['--version']).status === 0;
test.skipIf(!python)('examples.json is what the backend’s generator makes now', () => {
  const result = spawnSync('python3', ['-m', 'brickdnn.examples.export', '--stdout'], {
    cwd: join(REPO, 'backend'),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  expect(result.stderr).toBe('');
  expect(result.stdout === readFileSync(EXAMPLES_FILE, 'utf8')).toBe(true);
});

test('nginx.conf serves the content pages with the strict CSP and redirects to the slash', () => {
  const nginx = readFileSync(join(FRONTEND, 'nginx.conf'), 'utf8');
  const folders = CONTENT_FOLDERS.map((folder) => folder.slice(1, -1)).join('|');
  expect(nginx).toContain(
    `location ~ ^/(${folders})(/[a-z0-9-]+)?$ {\n        return 301 /$1$2/$is_args$args;`
  );
  const block = nginx.split(`location ~ ^/(${folders})/([a-z0-9-]+/)?$ {`)[1].split('\n    }')[0];
  expect(block).toContain(
    `Content-Security-Policy "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"`
  );
  expect(block).toContain(`try_files \${uri}index.html /app.html;`);
  // Every page's address is one that location serves.
  const pattern = new RegExp(`^/(${folders})/([a-z0-9-]+/)?$`);
  for (const page of PAGES) {
    expect(page.path).toMatch(pattern);
  }
});

test('long type names in the diagram wrap at their capitals', () => {
  expect(titleLines('Conv2d')).toEqual(['Conv2d']);
  expect(titleLines('HistGradientBoostingClassifier')).toEqual([
    'HistGradient',
    'Boosting',
    'Classifier',
  ]);
  expect(titleLines('AdaptiveAvgPool2d')).toEqual(['AdaptiveAvg', 'Pool2d']);
  // Beside the brick, the widest that fits on one line is 14 characters.
  expect(titleLines('ExpSineSquared')).toEqual(['ExpSineSquared']);
  expect(titleLines('ConvTranspose2d')).toEqual(['Conv', 'Transpose2d']);
});

test('the diagram is drawn like the canvas: cards with a brick, shapes in chips, round corners', () => {
  // A step between two rows, its corners rounded by at most half of the shorter segment.
  expect(
    roundedPath([
      [0, 0],
      [50, 0],
      [50, 20],
      [100, 20],
    ])
  ).toBe('M0 0L40 0Q50 0 50 10L50 10Q50 20 60 20L100 20');
  expect(
    roundedPath([
      [0, 0],
      [0, 0],
      [30, 0],
    ])
  ).toBe('M0 0L30 0');
  const unet = parse(RENDERED.get(examplePath('en', 'unet'))!);
  const svg = unet.querySelector('svg.network')!;
  const nodes = svg.querySelectorAll('g.node');
  expect(nodes.length).toBe(exampleById('unet').nodes.length);
  for (const node of nodes) {
    expect(node.querySelectorAll('rect.box')).toHaveLength(1);
    expect(node.querySelectorAll('rect.brick')).toHaveLength(1);
    expect(node.querySelectorAll('rect.chip')).toHaveLength(1);
    expect(node.querySelector('text.shape')!.textContent).toMatch(/^\d+( × \d+)*$/);
  }
  expect(svg.querySelectorAll('.stripe, [style]')).toHaveLength(0);
  // Every connection ends at its target from the left; those with a corner round it.
  const paths = [...svg.querySelectorAll('path.edge')].map((path) => path.getAttribute('d')!);
  expect(paths).toHaveLength(exampleById('unet').edges.length);
  expect(paths.some((d) => d.includes('Q'))).toBe(true);
  expect(paths.every((d) => !d.includes('C'))).toBe(true);
});

// ------------------------------------------------------- branding: previews, badge, trust

test('every page has the meta tags of a link preview, with the preview image', () => {
  for (const page of allPages()) {
    const doc = parse(renderStatic(page, ASSETS));
    const meta = (name: string) =>
      doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)?.getAttribute('content');
    expect(meta('og:title'), page.path).toBe(page.title);
    expect(meta('og:description'), page.path).toBe(page.description);
    expect(meta('og:url'), page.path).toBe(`https://brickdnn.com${page.path}`);
    expect(meta('og:site_name'), page.path).toBe('Brick DNN');
    expect(meta('og:image'), page.path).toBe(`https://brickdnn.com${ASSETS.ogImage.src}`);
    expect(meta('og:image:width'), page.path).toBe('1200');
    expect(meta('og:image:height'), page.path).toBe('630');
    expect(meta('og:image:alt')!.length, page.path).toBeGreaterThan(20);
    expect(meta('twitter:card'), page.path).toBe('summary_large_image');
    expect(meta('twitter:title'), page.path).toBe(page.title);
    expect(meta('twitter:image'), page.path).toBe(meta('og:image'));
  }
});

test('one line about Brick DNN: the same tagline on the landing page, the app and the README', () => {
  const tagline = 'See every shape. Keep the code.';
  expect(CONTENT.en.hero.title).toBe(tagline);
  expect(CONTENT.de.hero.title).toBe('Jede Form im Blick. Der Code gehört Ihnen.');
  const app = readFileSync(join(FRONTEND, 'index.html'), 'utf8');
  expect(app).toContain(`<title>Brick DNN · ${tagline}</title>`);
  expect(readFileSync(join(REPO, 'README.md'), 'utf8')).toContain(tagline);
  expect(readFileSync(join(FRONTEND, 'scripts/brand-images.mjs'), 'utf8')).toContain(tagline);
  // And one sentence about it: the landing pages, the app's page, the README, shared pages.
  expect(app).toContain(`content="${ONE_LINER.en}"`);
  expect(readFileSync(join(REPO, 'README.md'), 'utf8')).toContain(ONE_LINER.en);
  for (const lang of LANGS) {
    expect(CONTENT[lang].description.startsWith(ONE_LINER[lang])).toBe(true);
    const brand = readFileSync(join(FRONTEND, `src/i18n/locales/${lang}/brand.ts`), 'utf8');
    expect(brand).toContain(`what: '${ONE_LINER[lang]}'`);
  }
  // Deep learning stays in what search engines read.
  for (const lang of LANGS) {
    expect(`${CONTENT[lang].title} ${CONTENT[lang].description}`).toMatch(/deep[- ]learning/i);
    expect(CONTENT[lang].title).toContain('PyTorch');
  }
  // No claim that somebody uses it: there is nobody to name yet.
  const texts = allPages().map((page) => plainText(renderStatic(page, ASSETS)));
  for (const text of texts) {
    expect(text).not.toMatch(/is used (for|in) teaching|wird in der Lehre eingesetzt/i);
  }
});

test('the logo is flat and the drawn images have their sizes', () => {
  const logo = readFileSync(join(FRONTEND, 'public/favicon.svg'), 'utf8');
  expect(logo).not.toMatch(/ellipse|polygon/);
  expect(new Set(logo.match(/#[0-9a-f]{3,6}/gi))).toEqual(new Set(['#3d36db', '#fff']));
  expect(readImage(LOGO).size).toEqual({ width: 512, height: 512 });
  const size = (path: string) => imageSize(readFileSync(join(REPO, path)));
  expect(size('frontend/public/brand/link-preview.png')).toEqual({ width: 1200, height: 630 });
  expect(size('docs/images/social-preview.png')).toEqual({ width: 1280, height: 640 });
  for (const file of ['frontend/public/brand/link-preview.png', 'docs/images/social-preview.png']) {
    expect(readFileSync(join(REPO, file)).length, file).toBeLessThan(300_000);
  }
});

describe('the pages about Brick DNN', () => {
  const pages = PAGES.filter((page) => page.kind === 'info');
  const html = (path: string) => RENDERED.get(path)!;
  const text = (path: string) => parse(html(path)).querySelector('main')!.textContent!;

  test('exist in both languages, in the sitemap, and every page links to them', () => {
    expect(pages.map((page) => page.path).sort()).toEqual(
      [TEACHING_PATHS, ABOUT_PATHS, SECURITY_PATHS, DATA_PROTECTION_PATHS]
        .flatMap((paths) => [paths.en, paths.de])
        .sort()
    );
    expect(INFO_COPY.en.map((page) => page.id)).toEqual(INFO_COPY.de.map((page) => page.id));
    const sitemap = renderSitemap();
    for (const page of pages) {
      expect(sitemap).toContain(`<loc>https://brickdnn.com${page.path}</loc>`);
      expect(page.alternates[page.lang]).toBe(page.path);
    }
    for (const page of allPages()) {
      const footer = parse(renderStatic(page, ASSETS)).querySelector('footer')!;
      const hrefs = [...footer.querySelectorAll('a')].map((a) => a.getAttribute('href'));
      for (const paths of [TEACHING_PATHS, ABOUT_PATHS, SECURITY_PATHS]) {
        expect(hrefs, page.path).toContain(paths[page.lang]);
      }
    }
    for (const lang of LANGS) {
      const home = parse(renderPage(lang, ASSETS));
      expect(home.querySelector('#teaching a[href^="/"]')!.getAttribute('href')).toBe(
        TEACHING_PATHS[lang]
      );
    }
    expect(renderLlms()).toContain(`https://brickdnn.com${TEACHING_PATHS.en}`);
  });

  test('teaching: what a course relies on, the badge, the discount and the citation', () => {
    for (const lang of LANGS) {
      const page = text(TEACHING_PATHS[lang]);
      for (const dataset of ['MNIST', 'Sentiment', 'Key lookup', 'Topics', 'Shapes', 'Cells']) {
        expect(page).toContain(dataset);
      }
      expect(page).toMatch(/Docker Compose/);
      expect(page).toMatch(lang === 'en' ? /Geneva/ : /Genf/);
      expect(page).toContain('alexander.kuehling@brickdnn.com');
      expect(page).toContain(CITATION_TEXT);
      expect(page).toContain(CITATION_BIBTEX);
      // The discount in the words of the landing page.
      expect(html(TEACHING_PATHS[lang])).toContain(CONTENT[lang].teaching.discount);
      const doc = parse(html(TEACHING_PATHS[lang]));
      expect(doc.querySelector('main img')!.getAttribute('src')).toBe(BADGE_PATHS[lang]);
      expect(doc.querySelector('.cta a')!.getAttribute('href')).toBe(EDITOR_PATH);
    }
    expect(text(TEACHING_PATHS.en)).toContain(BADGE_MARKDOWN);
    // The same snippet in the docs and the README.
    expect(readFileSync(join(REPO, 'docs/badge.md'), 'utf8')).toContain(BADGE_MARKDOWN);
    expect(readFileSync(join(REPO, 'README.md'), 'utf8')).toContain(BADGE_MARKDOWN);
    expect(readFileSync(join(REPO, 'docs/badge.md'), 'utf8')).toContain(CITATION_TEXT);
  });

  test('the citation is the one of CITATION.cff and of the released version', () => {
    const cff = readFileSync(join(REPO, 'CITATION.cff'), 'utf8');
    expect(cff).toContain(`version: "${RELEASE.version}"`);
    expect(cff).toContain(`date-released: "${RELEASE.date}"`);
    expect(cff).toContain(`repository-code: "${REPOSITORY_URL}"`);
    expect(cff).toMatch(/family-names: "Kühling"\n\s+given-names: "Alexander"/);
    expect(readFileSync(join(REPO, 'backend/pyproject.toml'), 'utf8')).toContain(
      `version = "${RELEASE.version}"`
    );
    expect(readFileSync(join(REPO, 'CHANGELOG.md'), 'utf8')).toContain(
      `## ${RELEASE.version} (${RELEASE.date})`
    );
    expect(CITATION_TEXT).toContain(RELEASE.version);
  });

  test('about: one person, the repository, the changelog, and what happens if it ends', () => {
    for (const lang of LANGS) {
      const doc = parse(html(ABOUT_PATHS[lang]));
      const page = text(ABOUT_PATHS[lang]);
      expect(page).toMatch(lang === 'en' ? /one person/ : /einer Person/);
      expect(page).toContain('Alexander Kühling');
      expect(page).toMatch(lang === 'en' ? /Geneva, Switzerland/ : /Genf, Schweiz/);
      const hrefs = [...doc.querySelectorAll('main a')].map((a) => a.getAttribute('href'));
      expect(hrefs).toEqual(
        expect.arrayContaining([
          REPOSITORY_URL,
          `${REPOSITORY_URL}/blob/main/LICENSE`,
          CHANGELOG_URL,
          '/imprint',
          '/privacy',
          '/refund',
          '/terms',
          SECURITY_PATHS[lang],
          'mailto:alexander.kuehling@brickdnn.com',
        ])
      );
      // No postal address: that is the imprint's.
      expect(page).not.toMatch(/\b\d{5}\b|straße|strasse|street/i);
      const end = doc.querySelector(lang === 'en' ? '#continuity' : '#fortbestand')!.textContent!;
      expect(end).toMatch(/90/);
      expect(end).toMatch(/Apache/);
      expect(end).toMatch(lang === 'en' ? /refunded in proportion/ : /erstatte ich anteilig/);
    }
    // The imprint is German; privacy policy and terms have an English translation.
    const about = html(ABOUT_PATHS.en);
    expect(about).toMatch(/href="\/imprint">[^<]+<\/a> \(in German\)/);
    for (const page of ['privacy', 'terms']) {
      expect(about).not.toMatch(new RegExp(`href="/${page}">[^<]+</a> \\(in German\\)`));
    }
    // The German pricing page has the commitments too.
    expect(text('/de/preise/')).toMatch(/mindestens 90 Tage/);
  });

  test('security: what is in place, how to report, and security.txt', () => {
    for (const lang of LANGS) {
      const doc = parse(html(SECURITY_PATHS[lang]));
      const page = text(SECURITY_PATHS[lang]);
      for (const fact of ['HTTPS', 'HSTS', 'Swiss Backup', '35', 'ZIP']) {
        expect(page).toContain(fact);
      }
      const hrefs = [...doc.querySelectorAll('main a')].map((a) => a.getAttribute('href'));
      expect(hrefs).toEqual(
        expect.arrayContaining([
          `${REPOSITORY_URL}/security/advisories/new`,
          'mailto:alexander.kuehling@brickdnn.com',
          SECURITY_TXT_PATH,
          `${REPOSITORY_URL}/actions/workflows/uptime.yml`,
        ])
      );
    }
    const txt = renderSecurityTxt(new Date('2026-11-19T10:00:00Z'));
    expect(txt).toContain('Contact: mailto:alexander.kuehling@brickdnn.com\n');
    expect(txt).toContain(`Contact: ${REPOSITORY_URL}/security/advisories/new\n`);
    expect(txt).toContain('Expires: 2027-11-19T00:00:00.000Z\n');
    expect(txt).toContain('Canonical: https://brickdnn.com/.well-known/security.txt\n');
    expect(txt).toContain(`Policy: https://brickdnn.com${SECURITY_PATHS.en}\n`);
    // What the page says is what SECURITY.md says.
    const policy = readFileSync(join(REPO, 'SECURITY.md'), 'utf8');
    expect(policy).toContain(`${REPOSITORY_URL}/security/advisories/new`);
    expect(policy).toContain('never from Python supplied by users');
    const nginx = readFileSync(join(FRONTEND, 'nginx.conf'), 'utf8');
    expect(nginx).toContain('\\.well-known/security\\.txt)$');
  });

  test('the fact sheet says what a course without accounts leaves on the server', () => {
    for (const lang of LANGS) {
      const page = text(DATA_PROTECTION_PATHS[lang]);
      for (const fact of ['Sentry', 'Brevo', 'Infomaniak', 'Paddle', '180', '35', 'Art. 28']) {
        expect(page).toContain(fact);
      }
      expect(page).toMatch(lang === 'en' ? /not stored/ : /nicht gespeichert/);
      expect(page).toMatch(lang === 'en' ? /No cookies/ : /Keine Cookies/);
      const crumbs = [...parse(html(DATA_PROTECTION_PATHS[lang])).querySelectorAll('.crumbs a')];
      expect(crumbs.map((a) => a.getAttribute('href'))).toEqual([
        lang === 'en' ? '/' : '/de/',
        TEACHING_PATHS[lang],
        DATA_PROTECTION_PATHS[lang],
      ]);
      expect(html(TEACHING_PATHS[lang])).toContain(`href="${DATA_PROTECTION_PATHS[lang]}"`);
    }
  });
});

// ---------------------------------------------------------------- the app's pages with text

describe("the app's pages with their text (appPages.ts)", () => {
  test('are /pricing and the legal pages, and pass the build check', () => {
    expect(appShellPages().map((page) => page.path)).toEqual([...APP_PAGES]);
    for (const page of appShellPages()) {
      expect(checkPageHtml(page, APP_SHELLS.get(page.path)!), page.path).toEqual([]);
      expect(page.description.length, page.path).toBeLessThanOrEqual(170);
    }
  });

  test('are app.html with the page in #root, and nothing of the landing pages loaded', () => {
    for (const [path, html] of APP_SHELLS) {
      const doc = parse(html);
      expect(doc.documentElement.lang, path).toBe('en');
      expect(doc.querySelectorAll('title'), path).toHaveLength(1);
      expect(doc.querySelectorAll('meta[name="description"]'), path).toHaveLength(1);
      // Their own link preview, not the app's general one nor the include of shared links.
      expect(doc.querySelectorAll('meta[property="og:title"]'), path).toHaveLength(1);
      expect(html, path).not.toMatch(/link-preview|block name="preview"/);
      expect(doc.querySelector('script[type="module"]')!.getAttribute('src')).toBe(
        '/assets/index-abc.js'
      );
      // The app's stylesheet only (it hides .prerendered until React replaces it).
      expect(
        [...doc.querySelectorAll('link[rel="stylesheet"]')].map((link) => link.getAttribute('href'))
      ).toEqual(['/assets/index-abc.css']);
      const root = doc.getElementById('root')!;
      expect(root.children).toHaveLength(1);
      expect(root.firstElementChild!.className).toBe('prerendered');
      for (const href of ['/imprint', '/privacy', '/terms', '/refund', '/accessibility']) {
        expect(root.querySelector(`footer a[href="${href}"]`), `${path} ${href}`).not.toBeNull();
      }
      // The iOS script of index.html is still there, unchanged.
      expect(html).toContain('document.querySelector(\'meta[name="viewport"]\').content');
    }
    const css = readFileSync(join(FRONTEND, 'src/global.css'), 'utf8');
    expect(css).toMatch(/\.prerendered \{\s*display: none;\s*\}/);
  });

  test('/pricing: the English pricing page with the plans of site.ts', () => {
    const html = APP_SHELLS.get('/pricing')!;
    const doc = parse(html);
    // The first table: the plans (the second is what else they differ in).
    const rows = [...doc.querySelector('#root tbody')!.children].map((row) =>
      [...row.children].map((cell) => cell.textContent)
    );
    expect(rows.map((row) => [row[0], row[1]])).toEqual(
      PLANS.map((plan) => [plan.name, `€${plan.price}`])
    );
    expect(doc.querySelector('#root h1')!.textContent).toBe('Pricing and plans');
    for (const plan of PLANS.filter((plan) => plan.overagePrice !== null)) {
      expect(html).toContain(`€${plan.overagePrice!.toFixed(2)} (${plan.name})`);
    }
    expect(html).toContain(`${SEMESTER_PASS.months} months for €${SEMESTER_PASS.price}`);
    expect(hreflangs(html)).toEqual({ en: '/pricing', de: '/de/preise/', 'x-default': '/pricing' });
    expect(doc.querySelector('header .lang a[hreflang="de"]')!.getAttribute('href')).toBe(
      PRICING_PATHS.de
    );
    const graph = ldJson(doc)['@graph'];
    const app = graph.find((node) => node['@type'] === 'SoftwareApplication')!;
    expect(app.offers.map((offer: any) => [offer.name, offer.price])).toEqual(
      PLANS.map((plan) => [plan.name, String(plan.price)])
    );
  });

  test("a legal page: the SSI directive in main, which nginx replaces by the server's text", () => {
    for (const id of LEGAL_PAGES) {
      const html = APP_SHELLS.get(`/${id}`)!;
      const main = parse(html).querySelector('#root main')!;
      expect(main.innerHTML, id).toContain(legalInclude(id));
      expect(legalInclude(id)).toBe(
        `<!--# block name="none" --><!--# endblock --><!--# include virtual="/api/legal/${id}/html/" stub="none" -->`
      );
      expect(main.textContent).toContain('the German versions are legally binding');
    }
  });
});

test('the badge files are small SVG images with their text as the accessible name', () => {
  for (const [lang, alt] of [
    ['en', 'Open in Brick DNN'],
    ['de', 'In Brick DNN öffnen'],
  ] as const) {
    const svg = readFileSync(join(FRONTEND, 'public', BADGE_PATHS[lang].slice(1)), 'utf8');
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain(`role="img" aria-label="${alt}"`);
    expect(svg).toContain(`<title>${alt}</title>`);
    expect(svg).toContain('height="28"');
    // Nothing that loads or runs: GitHub and other sites show it through an image proxy.
    expect(svg).not.toMatch(/<script|href=|<image|<style|@import|url\(http/);
    expect(svg.length).toBeLessThan(1500);
  }
});

test('shared links: the app page has general tags and the include, nginx fills it', () => {
  const app = readFileSync(join(FRONTEND, 'index.html'), 'utf8');
  // The block is what every other page gets; the include follows it and names it.
  const block = app.split('<!--# block name="preview" -->')[1].split('<!--# endblock -->')[0];
  for (const tag of ['<title>', 'name="description"', 'og:title', 'og:image', 'twitter:card']) {
    expect(block).toContain(tag);
  }
  expect(block).toContain('content="%SITE_URL%/brand/link-preview.png"');
  expect(app.split('<!--# endblock -->')[1].trimStart().startsWith(LINK_PREVIEW_INCLUDE)).toBe(
    true
  );
  // Nothing else in the page is a server-side include.
  expect(app.match(/<!--#/g)).toHaveLength(3);

  const nginx = readFileSync(join(FRONTEND, 'nginx.conf'), 'utf8');
  const shared = nginx
    .split('location ~ ^/(?<preview_kind>share|compare)/(?<preview_token>[A-Za-z0-9_-]+)/?$ {')[1]
    .split('\n    }')[0];
  for (const line of [
    'ssi on;',
    'ssi_silent_errors on;',
    `add_header Content-Security-Policy "frame-ancestors 'none'";`,
    'add_header X-Robots-Tag "noindex";',
    'try_files /app.html =404;',
  ]) {
    expect(shared).toContain(line);
  }
  const include = nginx.split('location ^~ /api/link-preview/ {')[1].split('\n    }')[0];
  for (const line of ['internal;', 'proxy_intercept_errors on;', 'proxy_read_timeout 3s;']) {
    expect(include).toContain(line);
  }
  expect(include).toMatch(/error_page [\d ]*\b404\b[\d ]*\b500\b[\d ]* = @no_link_preview;/);
  // Crawlers may read shared links (previews need that); the header keeps them out of indexes.
  expect(renderRobots()).not.toMatch(/Disallow: \/(share|compare)/);
});

test("nginx.conf serves the app's pages with their text, the legal texts with SSI", () => {
  const nginx = readFileSync(join(FRONTEND, 'nginx.conf'), 'utf8');
  const block = (start: string) => nginx.split(`${start} {`)[1].split('\n    }')[0];
  const pricing = block('location = /pricing');
  expect(pricing).toContain('try_files /prerendered/pricing.html /app.html;');
  const legal = block(`location ~ ^/(${LEGAL_PAGES.join('|')})$`);
  expect(legal).toContain('ssi on;');
  expect(legal).toContain('try_files /prerendered/$1.html /app.html;');
  for (const part of [pricing, legal]) {
    // The app's headers, as for app.html (location /).
    expect(part).toContain(`add_header Content-Security-Policy "frame-ancestors 'none'";`);
    expect(part).toContain('include /etc/nginx/security-headers.conf;');
  }
  expect(block('location ^~ /prerendered/')).toContain('return 404;');
  // The fragments are the API's (backend), which nginx passes on.
  expect(nginx).toContain('location ~ ^/((api|admin|static)/|\\.well-known/oauth-) {');
  for (const page of appShellPages()) {
    expect(page.file).toBe(`prerendered/${page.path.slice(1)}.html`);
  }
});

// ------------------------------------------- both pricing pages against brickdnn.com's settings

describe.each([
  ['en', '/pricing'],
  ['de', '/de/preise/'],
] as const)('the pricing page (%s, %s) states the plans of settings.env', (lang, path) => {
  const settings = readFileSync(join(REPO, 'deploy/sites/brickdnn.com/settings.env'), 'utf8');
  const plans: Record<string, any> = JSON.parse(settings.match(/^BRICKDNN_PLANS=(.*)$/m)![1]);
  const onRequest: any[] = JSON.parse(settings.match(/^BRICKDNN_PLANS_ON_REQUEST=(.*)$/m)![1]);
  const html = RENDERED.get(path)!;
  const text = plainText(parse(html).querySelector('main')!.innerHTML).replace(/\s+/g, ' ');
  const euro = (amount: number) => {
    const digits = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
    return lang === 'en' ? `€${digits}` : `${digits.replace('.', ',')} €`;
  };
  const count = (value: number) => value.toLocaleString(lang === 'en' ? 'en-US' : 'de-DE');
  const words = {
    en: {
      unlimited: 'unlimited',
      free: 'Free on every plan',
      offers: { course: 'course licences' },
      months: (months: number) => `${months} months`,
      refund: 'Within 14 days',
      vat: 'All prices of the plans include VAT',
    },
    de: {
      unlimited: 'unbegrenzt',
      free: 'In jedem Tarif kostenlos',
      offers: { course: 'Kurslizenzen' },
      months: (months: number) => `${months} Monate`,
      refund: 'Innerhalb von 14 Tagen',
      vat: 'Alle Preise der Tarife enthalten die Umsatzsteuer',
    },
  }[lang];
  const rows = [...parse(html).querySelectorAll('main tbody tr')].map((row) =>
    [...row.children].map((cell) => cell.textContent)
  );

  test('the plans with their monthly and yearly prices and the overage', () => {
    for (const plan of Object.values(plans)) {
      expect(rows.some((row) => row[0] === plan.name && row[1] === euro(plan.price))).toBe(true);
      if (plan.price_per_year) {
        expect(text).toContain(`${plan.name} ${euro(plan.price_per_year)}`);
      }
      if (plan.overage_price_per_cpu_hour) {
        expect(text).toContain(`${euro(plan.overage_price_per_cpu_hour)} (${plan.name})`);
      }
    }
  });

  test('the semester pass and the free plan before the address is confirmed', () => {
    const passes = Object.values(plans).filter((plan) => plan.pass_price);
    expect(passes.length).toBeGreaterThan(0);
    for (const plan of passes) {
      expect(text).toContain(plan.name);
      expect(text).toContain(euro(plan.pass_price));
      expect(text).toContain(words.months(plan.pass_months));
    }
    expect(text).toContain(`${plans.free.cpu_minutes_unconfirmed} CPU`);
  });

  test('what the plans gate, per plan', () => {
    for (const plan of Object.values(plans)) {
      const limits = plan.limits ?? {};
      const cells = [
        limits.search_trials,
        limits.predict_file_rows,
        limits.external_runs_per_month,
        limits.collaborators,
      ].map((value) => (value === undefined ? words.unlimited : count(value)));
      expect(
        rows.some((row) => row[0] === plan.name && row.slice(1, 5).join('|') === cells.join('|'))
      ).toBe(true);
    }
  });

  test('free on every plan, the offers on request, refund and VAT', () => {
    expect(text).toContain(words.free);
    for (const offer of onRequest) {
      if (offer.key === 'team') {
        expect(text).toContain(euro(offer.price));
        expect(text).toContain(String(offer.seats));
      } else {
        expect(text).toContain(words.offers[offer.key as 'course']);
      }
    }
    expect(text).toContain(words.refund);
    expect(text).toContain(words.vat);
    // The operator is a small business (§ 19 UStG): the offers on request add no VAT.
    expect(text).toContain('§ 19 UStG');
    expect(text).not.toMatch(/plus VAT|zuzüglich Umsatzsteuer|zzgl\. MwSt/);
    // The price sheet of the offers on request is linked.
    expect(parse(html).querySelector(`main a[href="${OFFERS_PATHS[lang]}"]`)).not.toBeNull();
  });

  test('what each paid plan gives, as deliverables', () => {
    const doc = parse(html);
    const id = lang === 'en' ? 'what-you-get' : 'leistungen';
    const headings = [...doc.querySelectorAll(`#${id} h3`)].map((h3) => h3.textContent!);
    const paid = PLANS.filter((plan) => plan.price > 0);
    expect(headings).toHaveLength(paid.length);
    for (const [index, plan] of paid.entries()) {
      expect(headings[index]).toContain(plan.name);
      expect(headings[index]).toContain(euro(plan.price));
    }
    expect(doc.querySelectorAll(`#${id} ul.checks > li`).length).toBeGreaterThan(paid.length * 6);
  });
});

describe.each(LANGS)('the price sheet of the offers on request in %s', (lang) => {
  const html = RENDERED.get(OFFERS_PATHS[lang])!;
  const doc = parse(html);
  const settings = readFileSync(join(REPO, 'deploy/sites/brickdnn.com/settings.env'), 'utf8');
  const onRequest: any[] = JSON.parse(settings.match(/^BRICKDNN_PLANS_ON_REQUEST=(.*)$/m)![1]);

  test('every offer of the settings with what it includes and its price', () => {
    const rows = [...doc.querySelectorAll('main tbody tr')];
    expect(rows.map((row) => row.id)).toEqual(onRequest.map((offer) => offer.key));
    const team = doc.querySelector('main tr#team')!.textContent!;
    expect(team).toContain(
      lang === 'en' ? '€149 per month for 5 seats' : '149 € pro Monat für 5 Plätze'
    );
    for (const row of rows) {
      expect(row.textContent).toContain('§ 19 UStG');
    }
    expect(html).not.toMatch(/plus VAT|zuzüglich Umsatzsteuer|zzgl\. MwSt/);
  });

  test('links the pricing page and the legal pages, and can be printed', () => {
    expect(doc.querySelector(`main a[href="${PRICING_PATHS[lang]}"]`)).not.toBeNull();
    for (const page of ['/terms', '/privacy', '/refund', '/imprint']) {
      expect(doc.querySelector(`footer a[href="${page}"]`), page).not.toBeNull();
    }
    expect(doc.querySelector('main .print-hint')).not.toBeNull();
    expect(
      doc.querySelector(`link[rel="alternate"][hreflang="${lang === 'en' ? 'de' : 'en'}"]`)
    ).not.toBeNull();
  });
});

describe.each(LANGS)('the page for AI agents in %s', (lang) => {
  const c = AGENTS_COPY[lang];
  const doc = parse(RENDERED.get(AGENTS_PATHS[lang])!);

  test('headline, one-liner and the sign-up links, which name the page', () => {
    expect(doc.querySelector('h1')!.textContent).toBe(c.h1);
    expect(doc.querySelector('.page-head .lead')!.textContent).toBe(c.lead);
    // "Create a free account" leads to the sign-up form.
    const signups = [...doc.querySelectorAll('main a.button')].filter(
      (a) => a.textContent === c.primary
    );
    expect(signups.length).toBeGreaterThanOrEqual(2);
    for (const a of signups) {
      expect(a.getAttribute('href')).toBe(registerUrl('agents'));
    }
    expect(registerUrl('agents')).toBe('/register?src=agents');
    expect(doc.querySelector('.site-header a.button')!.getAttribute('href')).toBe(
      signupUrl('agents')
    );
  });

  test('the snippets connect to the MCP server of brickdnn.com, as docs/mcp.md says', () => {
    const docs = readFileSync(join(FRONTEND, '..', 'docs', 'mcp.md'), 'utf8');
    const snippets = [...doc.querySelectorAll('pre.snippet.copy')].map((pre) => pre.textContent!);
    expect(snippets).toHaveLength(4);
    expect(snippets[0]).toBe('https://brickdnn.com/api/mcp/');
    // The command of the docs, with this site's address.
    expect(snippets[1]).toBe(
      'claude mcp add --transport http brick-dnn https://brickdnn.com/api/mcp/'
    );
    expect(docs).toContain(
      'claude mcp add --transport http brick-dnn https://example.com/api/mcp/'
    );
    expect(snippets[2]).toBe(
      'claude mcp add --transport http brick-dnn "https://brickdnn.com/api/mcp/?tools=tables"'
    );
    expect(docs).toContain(
      'claude mcp add --transport http brick-dnn "https://example.com/api/mcp/?tools=tables"'
    );
    expect(JSON.parse(snippets[3]).mcpServers['brick-dnn'].url).toBe(
      'https://brickdnn.com/api/mcp/'
    );
    for (const tool of [
      'analyze_network',
      'check_training',
      'start_training',
      'list_training_runs',
      'generate_pytorch_code',
      'publish_to_huggingface',
      'train_table',
    ]) {
      expect(doc.querySelector('main')!.textContent).toContain(tool);
      expect(docs).toContain(`\`${tool}\``);
    }
  });

  test('what the free plan includes for agents, said plainly', () => {
    const text = doc.querySelector('#pricing')!.textContent!;
    const expected = {
      en: ['save networks', 'start trainings', '15 CPU minutes per training', 'same limits'],
      de: ['Netze speichern', 'Trainings', '15 CPU-Minuten je Training', 'dieselben Grenzen'],
    }[lang];
    for (const words of expected) {
      expect(text).toContain(words);
    }
    expect(text).not.toMatch(/need a paid plan|in einem kostenpflichtigen Tarif/);
  });

  test('how it works, three prompts, the guard rails and the pricing pointer', () => {
    expect(doc.querySelectorAll('#how-it-works .howto > li')).toHaveLength(c.steps.items.length);
    expect(doc.querySelectorAll('#prompts .prompts > li blockquote')).toHaveLength(3);
    expect(doc.querySelectorAll('#guard-rails .grid > li')).toHaveLength(c.guards.items.length);
    expect(doc.querySelector(`#pricing a[href="${pricingPath(lang)}"]`)).not.toBeNull();
    expect(doc.querySelector('#how-it-works img')).not.toBeNull();
  });

  test('no emoji; "deep learning" and "MCP" in the title and the description', () => {
    expect(RENDERED.get(AGENTS_PATHS[lang])!).not.toMatch(/\p{Extended_Pictographic}/u);
    for (const field of [c.title, c.description]) {
      expect(field.toLowerCase()).toMatch(/deep[ -]learning/);
      expect(field).toContain('MCP');
    }
  });
});

test('the sign-up sources are the same in the pages, the app and the server', () => {
  const models = readFileSync(
    join(FRONTEND, '..', 'backend', 'brick_dnn_core', 'models.py'),
    'utf8'
  );
  const server = models.split('SIGNUP_SOURCES = {')[1].split('}')[0];
  expect([...server.matchAll(/^\s+"([a-z]+)":/gm)].map((match) => match[1])).toEqual([
    ...SIGNUP_SOURCES,
  ]);
  expect(signupUrl('agents')).toBe('/app?src=agents');
});
