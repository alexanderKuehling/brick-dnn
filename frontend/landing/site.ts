/**
 * Facts the landing pages (/ and /de/) share: addresses, plans and the inline script.
 *
 * The pages are static HTML made at build time (plugin.ts), so search engines and AI
 * assistants read them without JavaScript. Everything here must be true for brickdnn.com:
 * the plans are those of deploy/sites/brickdnn.com/settings.env (landing.test.ts compares them).
 */
import { createHash } from 'node:crypto';

export const SITE_URL = 'https://brickdnn.com';
/** Where the editor lives (the React app's route; `/` inside the app leads there too). */
export const EDITOR_PATH = '/app';
/**
 * The query parameter of a link into the editor (`/app?example=<id>` opens an example). A link
 * to `/` with it goes on to the editor; any other query on `/` (`?utm_source=…`, `?fbclid=…`,
 * `?ref=…`) shows the landing page. nginx.conf checks the same parameter.
 */
export const EDITOR_PARAM = 'example';
export const CONTACT_EMAIL = 'alexander.kuehling@brickdnn.com';
export const REPOSITORY_URL = 'https://github.com/alexanderKuehling/brick-dnn';
export const DOCS_URL = `${REPOSITORY_URL}/tree/main/docs`;
export const LICENSE_URL = 'https://www.apache.org/licenses/LICENSE-2.0';
export type Lang = 'en' | 'de';

/**
 * The one line about Brick DNN. The landing pages' descriptions start with it, and the app's
 * page (index.html), the README and the "Made with Brick DNN" line of shared pages
 * (src/i18n/locales/<lang>/brand.ts) say the same; landing.test.ts compares them. The English
 * one is also the description of the organisation and of the application in every page's
 * JSON-LD (the same everywhere, so they read as one).
 */
export const ONE_LINER: Record<Lang, string> = {
  en: 'The deep-learning lab for courses: build neural networks from bricks, see every tensor shape and keep the readable PyTorch code.',
  de: 'Das Deep-Learning-Praktikum für Kurse: neuronale Netze aus Bausteinen bauen, jede Tensorform sehen und den lesbaren PyTorch-Code behalten.',
};

/** The path of each language's page. */
export const PAGE_PATHS: Record<Lang, string> = { en: '/', de: '/de/' };

/**
 * The static content pages (pages.ts), made by the same generator: the example gallery, the
 * guides and the German pricing page. Every path ends with a slash; nginx.conf serves these
 * folders with the landing pages' strict Content-Security-Policy and redirects a path without
 * the slash to the one with it.
 */
export const EXAMPLES_PATHS: Record<Lang, string> = { en: '/examples/', de: '/de/beispiele/' };
export const GUIDES_PATHS: Record<Lang, string> = { en: '/guides/', de: '/de/anleitungen/' };
/**
 * The pricing pages. /de/preise/ is a content page; /pricing is also the app's page where plans
 * are bought, so its text is written into the app's page (appPages.ts) and the app takes over.
 */
export const PRICING_PATHS: Record<Lang, string> = { en: '/pricing', de: '/de/preise/' };
export const PRICING_DE_PATH = PRICING_PATHS.de;
/**
 * The printable price sheet of the offers on request (team, course licences, support for a
 * server of one's own), linked from the pricing pages' line about them: a content page, also
 * below /pricing, which nginx.conf serves as a folder of its own.
 */
export const OFFERS_PATHS: Record<Lang, string> = {
  en: '/pricing/offers/',
  de: '/de/preise/angebote/',
};
/** When the prices of the price sheet were last checked (it says "As of …"). */
export const OFFERS_DATE: Record<Lang, string> = { en: '3 December 2026', de: '3. Dezember 2026' };
/** The page for AI agents: Brick DNN used through its MCP server (agents.<lang>.ts). */
export const AGENTS_PATHS: Record<Lang, string> = { en: '/agents/', de: '/de/agents/' };
/**
 * Pages about Brick DNN itself (content/info.<lang>.ts): for lecturers, who is behind it, and
 * how accounts and data are protected.
 */
export const TEACHING_PATHS: Record<Lang, string> = { en: '/teaching/', de: '/de/lehre/' };
export const ABOUT_PATHS: Record<Lang, string> = { en: '/about/', de: '/de/ueber/' };
export const SECURITY_PATHS: Record<Lang, string> = { en: '/security/', de: '/de/sicherheit/' };
/** The fact sheet for data-protection officers, below the page for lecturers. */
export const DATA_PROTECTION_PATHS: Record<Lang, string> = {
  en: '/teaching/data-protection/',
  de: '/de/lehre/datenschutz/',
};
/** The folders of the content pages (nginx.conf has a location for exactly these). */
export const CONTENT_FOLDERS = [
  EXAMPLES_PATHS.en,
  GUIDES_PATHS.en,
  AGENTS_PATHS.en,
  TEACHING_PATHS.en,
  ABOUT_PATHS.en,
  SECURITY_PATHS.en,
  OFFERS_PATHS.en,
  EXAMPLES_PATHS.de,
  GUIDES_PATHS.de,
  PRICING_DE_PATH,
  AGENTS_PATHS.de,
  TEACHING_PATHS.de,
  ABOUT_PATHS.de,
  SECURITY_PATHS.de,
] as const;

/** brickdnn.com's MCP server (Streamable HTTP; docs/mcp.md). */
export const MCP_URL = `${SITE_URL}/api/mcp/`;

/**
 * The page a sign-up link is on, as `?src=` on the link: the app keeps it for the tab and sends
 * it once with the sign-up, and the business report counts accounts per page (the server's
 * SIGNUP_SOURCES, frontend/src/auth/signupSource.ts). Nothing about visits is recorded.
 */
export type SignupSource = 'home' | 'agents' | 'guide' | 'example';

/** The editor, as a sign-up link of a page. */
export function signupUrl(source: SignupSource): string {
  return `${EDITOR_PATH}?src=${source}`;
}

/**
 * The app's sign-up form, as a sign-up link of a page: for buttons that say "Create a free
 * account". The app keeps `?src=` on every route (main.tsx) and opens the editor afterwards.
 */
export function registerUrl(source: SignupSource): string {
  return `/register?src=${source}`;
}

/** Where each language's visitors find the prices. */
export function pricingPath(lang: Lang): string {
  return PRICING_PATHS[lang];
}

/** What changed and when: the proof that the project is alive. */
export const CHANGELOG_URL = `${REPOSITORY_URL}/blob/main/CHANGELOG.md`;
/**
 * Status: the check that runs every 15 minutes (.github/workflows/uptime.yml) and the issues
 * it opens while the site is down.
 */
export const UPTIME_URL = `${REPOSITORY_URL}/actions/workflows/uptime.yml`;
export const OUTAGES_URL = `${REPOSITORY_URL}/issues?q=label%3Aoutage`;
/** Where a security problem is reported in private (SECURITY.md). */
export const SECURITY_ADVISORY_URL = `${REPOSITORY_URL}/security/advisories/new`;
/** The latest release, as CITATION.cff in the repository has it (landing.test.ts compares). */
export const RELEASE = { version: '1.2.0', date: '2026-12-03' };
/**
 * The "Open in Brick DNN" badge (public/badge/, docs/badge.md), by the language of its text.
 * The files keep their names: READMEs and course pages elsewhere point at them.
 */
export const BADGE_PATHS: Record<Lang, string> = {
  en: '/badge/open-in-brick-dnn.svg',
  de: '/badge/open-in-brick-dnn.de.svg',
};
/** Reporting contact for security researchers (RFC 9116), made at build time. */
export const SECURITY_TXT_PATH = '/.well-known/security.txt';

/** The author of the guides and example pages (JSON-LD). */
export const AUTHOR = { name: 'Alexander Kühling', url: 'https://github.com/alexanderKuehling' };

/** The editor with a built-in example loaded (the app reads ?example=, BuilderPage.tsx). */
export function editorExampleUrl(id: string, source?: SignupSource): string {
  return `${EDITOR_PATH}?example=${encodeURIComponent(id)}${source ? `&src=${source}` : ''}`;
}

/**
 * Pages of the React app that the landing pages link to and the sitemap lists. Each is sent
 * with its text already in the HTML (appPages.ts): /pricing from the build, the legal pages
 * with the server's texts (nginx.conf includes them with SSI).
 */
export const APP_PAGES = [
  '/pricing',
  '/imprint',
  '/privacy',
  '/terms',
  '/refund',
  '/accessibility',
] as const;

export interface PlanFacts {
  key: string;
  name: string;
  /** EUR per month incl. VAT. */
  price: number;
  /** EUR per year incl. VAT, for plans that can be paid per year. */
  pricePerYear: number | null;
  cpuHoursPerMonth: number;
  storageGb: number;
  cpuMinutesPerRun: number;
  concurrentTrainings: number;
  /** Compute beyond the allowance, EUR per CPU hour (each account switches it on). */
  overagePrice: number | null;
  /** What the plan gates (settings.env "limits" and "features"); null: no limit. */
  searchTrials: number | null;
  predictFileRows: number | null;
  externalRunsPerMonth: number | null;
  collaborators: number | null;
  /**
   * Sharing comparisons of runs by link (the plan feature share_comparisons). API tokens and AI
   * assistants have full access on every plan, the free one included: what the web app may do.
   */
  shareComparisons: boolean;
  /** The place in the training queue: a higher number starts first. */
  priority: number;
  support: 'docs' | 'email' | 'email_preferred' | 'email_1_day';
}

/** brickdnn.com's plans (BRICKDNN_PLANS in deploy/sites/brickdnn.com/settings.env). */
export const PLANS: PlanFacts[] = [
  {
    key: 'free',
    name: 'Free',
    price: 0,
    pricePerYear: null,
    cpuHoursPerMonth: 1,
    storageGb: 0.5,
    cpuMinutesPerRun: 15,
    concurrentTrainings: 1,
    overagePrice: null,
    searchTrials: 5,
    predictFileRows: 10_000,
    externalRunsPerMonth: 10,
    collaborators: 1,
    shareComparisons: false,
    priority: 0,
    support: 'docs',
  },
  {
    key: 'starter',
    name: 'Starter',
    price: 9,
    pricePerYear: 90,
    cpuHoursPerMonth: 12,
    storageGb: 3,
    cpuMinutesPerRun: 60,
    concurrentTrainings: 1,
    overagePrice: 0.8,
    searchTrials: 20,
    predictFileRows: 1_000_000,
    externalRunsPerMonth: 200,
    collaborators: 3,
    shareComparisons: true,
    priority: 0,
    support: 'email',
  },
  {
    key: 'plus',
    name: 'Plus',
    price: 24,
    pricePerYear: 240,
    cpuHoursPerMonth: 40,
    storageGb: 10,
    cpuMinutesPerRun: 180,
    concurrentTrainings: 1,
    overagePrice: 0.7,
    searchTrials: null,
    predictFileRows: 1_000_000,
    externalRunsPerMonth: null,
    collaborators: 10,
    shareComparisons: true,
    priority: 1,
    support: 'email_preferred',
  },
  {
    key: 'pro',
    name: 'Pro',
    price: 69,
    pricePerYear: 690,
    cpuHoursPerMonth: 120,
    storageGb: 25,
    cpuMinutesPerRun: 360,
    concurrentTrainings: 2,
    overagePrice: 0.5,
    searchTrials: null,
    predictFileRows: 1_000_000,
    externalRunsPerMonth: null,
    collaborators: null,
    shareComparisons: true,
    priority: 2,
    support: 'email_1_day',
  },
];
export const CURRENCY = 'EUR';
/** The semester pass: a plan for some months, paid once (settings.env pass_price, pass_months). */
export const SEMESTER_PASS = { plan: 'starter', price: 39, months: 6 };
/** The free plan's compute per month until the account's e-mail address is confirmed. */
export const FREE_CPU_MINUTES_UNCONFIRMED = 10;
/**
 * Offers on request (BRICKDNN_PLANS_ON_REQUEST): EUR per month for so many seats, invoiced by
 * the operator directly. The operator is a small business under § 19 UStG
 * (Kleinunternehmer): the invoice shows no VAT, so the pages never say "plus VAT" for it.
 * The plans sold through Paddle are incl. VAT.
 */
export const TEAM_ON_REQUEST = { price: 149, seats: 5 };

/**
 * The ids of the landing page's sections. A link to `/#<one of these>` stays on the page;
 * any other `#…` on `/` is an old link into the editor and goes on to /app.
 */
export const SECTION_IDS = [
  'main',
  'at-a-glance',
  'use-cases',
  'how-it-works',
  'features',
  'privacy',
  'teaching',
  'pricing',
  'faq',
] as const;

/**
 * The only script of the landing pages, inline in <head> so that it runs before anything is
 * shown. It sends old links into the editor on `/` on to the editor (/app, with query and
 * hash): `/?example=…` (nginx redirects those already) or a `#…` that is not a section of the
 * page. Other queries (`?utm_source=…`, `?fbclid=…`) stay on the landing page.
 * Everybody else stays on the landing page, logged in or not; its header leads to the editor.
 * It reads and stores nothing.
 *
 * nginx.conf allows exactly this script by its hash (Content-Security-Policy of `/` and `/de/`);
 * landing.test.ts checks that the hash there is this script's.
 */
export const INLINE_SCRIPT = `(function(){var l=location,h=l.hash.slice(1),s=${JSON.stringify([
  ...SECTION_IDS,
])},go=l.pathname=='/'&&(/[?&]${EDITOR_PARAM}=[^&]/.test(l.search)||h&&s.indexOf(h)<0);if(go)l.replace('${EDITOR_PATH}'+l.search+l.hash)})();`;

/** The CSP source that allows INLINE_SCRIPT, e.g. `'sha256-…'`. */
export function inlineScriptHash(): string {
  return `'sha256-${createHash('sha256').update(INLINE_SCRIPT).digest('base64')}'`;
}

/** The absolute address of a path on the site. */
export function absolute(path: string): string {
  return `${SITE_URL}${path}`;
}
