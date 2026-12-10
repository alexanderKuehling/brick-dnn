/**
 * The app's public pages with their text in the first response: /pricing and the legal pages
 * (/imprint, /privacy, /terms, /refund, /accessibility). Without this they were an empty
 * app.html whose text the browser loads, which crawlers and website reviews (e.g. the payment
 * provider's) do not see.
 *
 * Each is app.html (the React app, which takes over in the browser as before) with the page's
 * title, description, canonical and hreflang links and JSON-LD, and the page itself in
 * `<div id="root">`: the site's header and footer (layout.ts) around
 *
 * - /pricing: the English pricing page, the counterpart of /de/preise/ (pages.ts), from the
 *   plans in site.ts;
 * - a legal page: an SSI directive with which nginx (nginx.conf) puts the server's text in,
 *   from GET /api/legal/<page>/html/ (backend: legal.legal_page_html). The texts are on the
 *   server (the imprint only there) and change without a build. Without the text (no file,
 *   no backend, `vite preview`) nginx puts in nothing and the app shows the page as before.
 *
 * React replaces the content of #root when it starts (createRoot), and the app's stylesheet
 * hides it until then (`.prerendered` in src/global.css), so people see the app as before;
 * readers without JavaScript and CSS get the plain HTML.
 */
import { COMMON } from './content/common.ts';
import { en } from './content/en.ts';
import { pricingEn } from './content/pricing.en.ts';
import { escapeHtml, type Assets } from './html.ts';
import { breadcrumbList } from './jsonld.ts';
import { breadcrumbs, type Crumb } from './layout.ts';
import {
  homeCrumb,
  jsonLdGraph,
  pageBody,
  pageMeta,
  pricingParts,
  webPage,
  type PageMeta,
} from './pages.ts';
import { note } from './signs.ts';
import { APP_PAGES, PRICING_PATHS } from './site.ts';

export const LEGAL_PAGES = ['imprint', 'privacy', 'terms', 'refund', 'accessibility'] as const;
export type LegalPageId = (typeof LEGAL_PAGES)[number];

/** Title and description of each legal page (its text comes from the server). */
const LEGAL_META: Record<LegalPageId, { title: string; description: string }> = {
  imprint: {
    title: 'Imprint – Brick DNN',
    description: 'Who runs Brick DNN and how to reach them (imprint, in German).',
  },
  privacy: {
    title: 'Privacy policy – Brick DNN',
    description:
      'How Brick DNN handles personal data: what is stored, where, for how long and your rights.',
  },
  terms: {
    title: 'Terms of use – Brick DNN',
    description: 'The terms of use of Brick DNN, including the conditions of the paid plans.',
  },
  refund: {
    title: 'Refund policy – Brick DNN',
    description: 'Refunds of the paid plans of Brick DNN and how to ask for one.',
  },
  accessibility: {
    title: 'Accessibility statement – Brick DNN',
    description: 'How accessible Brick DNN is, what is not yet, and how to report a barrier.',
  },
};

/** The folder of these files in dist/ (nginx.conf serves them only at the pages' paths). */
export const APP_PAGE_DIR = 'prerendered';

/** The address the SSI directive of a legal page includes (the backend's HTML of the text). */
export function legalFragmentPath(id: LegalPageId): string {
  return `/api/legal/${id}/html/`;
}

/** The SSI directive: the text, or nothing if the backend has none (stub of an empty block). */
export function legalInclude(id: LegalPageId): string {
  return `<!--# block name="none" --><!--# endblock --><!--# include virtual="${legalFragmentPath(id)}" stub="none" -->`;
}

/** The app's pages written by the build, in the order of APP_PAGES. */
export function appShellPages(): PageMeta[] {
  return APP_PAGES.map((path): PageMeta => {
    const id = path.slice(1);
    const file = `${APP_PAGE_DIR}/${id}.html`;
    if (path === PRICING_PATHS.en) {
      return {
        kind: 'app-pricing',
        path,
        lang: 'en',
        title: pricingEn.title,
        description: pricingEn.description,
        alternates: PRICING_PATHS,
        types: ['FAQPage', 'BreadcrumbList'],
        file,
      };
    }
    const meta = LEGAL_META[id as LegalPageId];
    return {
      kind: 'legal',
      path,
      lang: 'en',
      title: meta.title,
      description: meta.description,
      alternates: {},
      types: ['WebPage', 'BreadcrumbList'],
      file,
      id,
    };
  });
}

function legalParts(page: PageMeta): { main: string; graph: object[] } {
  const id = page.id as LegalPageId;
  const crumbs: Crumb[] = [homeCrumb('en'), { name: en.footer.legal[id], path: page.path }];
  const main = `${breadcrumbs('en', crumbs)}
${note(COMMON.en.notes.note, escapeHtml(en.footer.legalNote))}
${legalInclude(id)}`;
  return { main, graph: [webPage(page, 'WebPage'), breadcrumbList(crumbs)] };
}

/**
 * In app.html: the general tags of the app (title, description, link preview) and the
 * server-side include after them that replaces them for a shared link (nginx.conf).
 */
const PREVIEW_BLOCK =
  /[ \t]*<!--# block name="preview" -->[\s\S]*?<!--# include virtual="\/api\/link-preview\/[^"]*" stub="preview" -->\n?/;

/** app.html with `page` in it. */
export function renderAppShell(appHtml: string, page: PageMeta, assets: Assets): string {
  const { main, graph } = page.kind === 'legal' ? legalParts(page) : pricingParts(page);
  const area = page.kind === 'legal' ? 'home' : 'pricing';
  const meta = pageMeta(page, assets, jsonLdGraph(assets, graph), 'website');
  const body = pageBody(page, assets, area, main);
  const replace = (html: string, pattern: RegExp, by: string, what: string) => {
    if (!pattern.test(html)) {
      throw new Error(`app.html has no ${what}`);
    }
    return html.replace(pattern, () => by);
  };
  let html = replace(appHtml, /<html lang="[^"]*"/, `<html lang="${page.lang}"`, '<html lang>');
  // The app's general title, description and link preview, with the include that shared
  // links fill (index.html): this page has its own tags instead.
  html = replace(html, PREVIEW_BLOCK, `    ${meta}\n`, 'the block of the link preview');
  return replace(
    html,
    /<div id="root"><\/div>/,
    `<div id="root"><div class="prerendered">\n${body}\n</div></div>`,
    '<div id="root">'
  );
}
