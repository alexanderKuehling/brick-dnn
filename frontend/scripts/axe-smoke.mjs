#!/usr/bin/env node
/**
 * Accessibility smoke check of a running Brick DNN (docs/accessibility.md): opens the main
 * pages in Chromium, in English and German and in the light and dark theme, and runs axe-core
 * (WCAG 2.0, 2.1 and 2.2, levels A and AA) on each. It needs Playwright with Chromium (not a
 * dependency of the app; e.g. `npm install -g playwright && npx playwright install chromium`)
 * and an app with its API, e.g. `make backend` and `npm run dev`.
 *
 *   node scripts/axe-smoke.mjs                       # http://localhost:5173, logged out
 *   BASE_URL=http://127.0.0.1:5917 A11Y_USER=alice A11Y_PASSWORD=… node scripts/axe-smoke.mjs
 *
 * With A11Y_USER and A11Y_PASSWORD it also checks the pages behind the login (my networks,
 * the sections of the settings and the account menu, the training panel and a finished run in
 * it and on its results page, if there is one, the header's menus and the steps of phones);
 * logged in, the app speaks the language saved on the account. A11Y_PAGES limits the check to
 * some pages. Screenshots and a JSON
 * report go to A11Y_OUT (default: a new folder in the system's temp folder). The exit code is
 * 1 if a page has a violation with the impact "serious" or "critical".
 *
 * Not part of CI: it needs a browser and a running server. The component tests (vitest,
 * `src/a11y`) run axe on the main components on every push.
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AxeBuilder } from '@axe-core/playwright';

const require = createRequire(import.meta.url);

/** Playwright from this project or, failing that, a global installation (NODE_PATH). */
function loadPlaywright() {
  const places = [undefined, ...(process.env.NODE_PATH ?? '').split(':').filter(Boolean)];
  for (const place of places) {
    try {
      return place
        ? require(require.resolve('playwright', { paths: [place] }))
        : require('playwright');
    } catch {
      // Try the next place.
    }
  }
  console.error('Playwright is missing: npm install -g playwright, then set NODE_PATH.');
  process.exit(2);
}

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:5173').replace(/\/$/, '');
const USER = process.env.A11Y_USER;
const PASSWORD = process.env.A11Y_PASSWORD;
const OUT = process.env.A11Y_OUT ?? mkdtempSync(join(tmpdir(), 'brickdnn-a11y-'));
const LANGUAGES = (process.env.A11Y_LANGUAGES ?? 'en,de').split(',');
const SCHEMES = (process.env.A11Y_SCHEMES ?? 'light,dark').split(',');
/** Only these pages (by name, comma-separated), e.g. A11Y_PAGES=help-menu,steps-phone. */
const ONLY = process.env.A11Y_PAGES?.split(',');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Pages without a login. `prepare` brings the page into the state to check. */
const PUBLIC_PAGES = [
  { name: 'login', path: '/login' },
  { name: 'register', path: '/register' },
  { name: 'forgot-password', path: '/forgot-password' },
  { name: 'editor', path: '/app' },
  { name: 'pricing', path: '/pricing' },
  { name: 'imprint', path: '/imprint' },
  { name: 'privacy', path: '/privacy' },
  { name: 'terms', path: '/terms' },
  { name: 'refund', path: '/refund' },
  { name: 'accessibility', path: '/accessibility' },
  { name: 'not-found', path: '/no-such-page' },
  // The header's help menu of visitors (with the prices, language and design).
  { name: 'help-menu-visitor', path: '/app', prepare: (page) => openMenu(page, /^(Help|Hilfe)$/) },
  // The guest demo (docs/design/wireframe.md 1.5): the steps with the server's examples, the
  // example table, the training panel with "Sign in to train", the examples and one of them.
  { name: 'data-visitor', path: '/data' },
  {
    name: 'training-panel-visitor',
    path: '/app',
    prepare: async (page) => {
      await page.keyboard.press('Control+Enter');
      await page.getByRole('dialog').waitFor({ timeout: 10000 });
      await page.waitForTimeout(1200);
    },
  },
  { name: 'runs-visitor', path: '/runs' },
  { name: 'run-page-visitor', path: '/runs', prepare: (page) => openExample(page) },
  {
    name: 'run-page-visitor-explanation',
    path: '/runs',
    prepare: (page) => openExample(page, '?tab=explanation'),
  },
  { name: 'steps-phone-visitor', path: '/runs', viewport: { width: 390, height: 844 } },
  // The editor on phones (layers one below the other), its two sheets, and the data flow tour.
  { name: 'editor-phone', path: '/app', viewport: { width: 390, height: 844 } },
  {
    name: 'editor-phone-palette',
    path: '/app',
    viewport: { width: 390, height: 844 },
    prepare: (page) => openSheet(page, /^(Add a layer|Schicht hinzufügen)$/),
  },
  {
    name: 'editor-phone-properties',
    path: '/app',
    viewport: { width: 390, height: 844 },
    prepare: (page) => openSheet(page, /^(Show properties|Eigenschaften anzeigen)$/),
  },
  {
    name: 'data-flow-tour',
    path: '/app',
    prepare: async (page) => {
      await page.getByRole('button', { name: /^(How data flows|Wie die Daten fließen)$/ }).click();
      await page
        .getByRole('region', { name: /^(How data flows|Wie die Daten fließen)$/ })
        .waitFor();
      await page.waitForTimeout(800);
    },
  },
  // The layout building blocks on one page: only with `npm run dev` (a build shows the 404).
  { name: 'layout-blocks', path: '/__layout' },
];

const PRIVATE_PAGES = [
  { name: 'editor-logged-in', path: '/app' },
  {
    name: 'training-panel',
    path: '/app',
    prepare: async (page) => {
      await page.keyboard.press('Control+Enter');
      await page.getByRole('dialog').waitFor({ timeout: 10000 });
      await page.waitForTimeout(800);
    },
  },
  // The setup's steps after Data (docs/design/wireframe.md 2.4), with Advanced and Search open.
  {
    name: 'training-panel-settings',
    path: '/app',
    prepare: async (page) => {
      await openSetupStep(page, 1);
      for (const name of [/^(Advanced settings|Erweiterte Einstellungen)$/, /^(Search|Suche)$/]) {
        await page.getByRole('dialog').getByRole('button', { name }).click();
      }
      await page.waitForTimeout(400);
    },
  },
  {
    name: 'training-panel-review',
    path: '/app',
    prepare: (page) => openSetupStep(page, 2),
  },
  {
    name: 'run-view',
    path: '/app',
    prepare: async (page) => {
      await page.keyboard.press('Control+Enter');
      const dialog = page.getByRole('dialog');
      await dialog.waitFor({ timeout: 10000 });
      await dialog.getByRole('tab').last().click();
      // All of the user's runs, not only those of the network on the canvas.
      const all = dialog.getByText(/All my runs|Alle meine Trainings|Alle eigenen/);
      if (await all.count()) {
        await all.first().click();
      }
      const run = dialog.locator('[data-run-id], button:has-text("MLP")').first();
      await run.click({ timeout: 5000 });
      await page.waitForTimeout(1500);
    },
  },
  // The results page of the newest finished run (/runs/:id), and its evaluation.
  { name: 'run-page', path: '/runs', prepare: (page) => openRunPage(page) },
  {
    name: 'run-page-evaluation',
    path: '/runs',
    prepare: (page) => openRunPage(page, '?tab=evaluation'),
  },
  // An example of the guest demo opened with an account (read only, no note).
  { name: 'run-page-example', path: '/runs', prepare: (page) => openExample(page) },
  { name: 'data', path: '/data' },
  // Labeling (docs/labeling.md): the rows of a table without a target value (the first own
  // preparation that offers them), images one at a time and as a grid (the first label set of
  // images), and the shortcuts. Skipped when the account has none.
  { name: 'label-rows', path: '/data', prepare: (page) => openLabelRows(page) },
  { name: 'label-images', path: '/data', prepare: (page) => openLabelSet(page) },
  {
    name: 'label-images-grid',
    path: '/data',
    prepare: async (page) => {
      await openLabelSet(page);
      // The segmented control's radio is visually hidden: click its label.
      await page
        .locator('label', { hasText: /^(Grid|Raster)$/ })
        .first()
        .click();
      await page.waitForTimeout(800);
    },
  },
  {
    name: 'label-shortcuts',
    path: '/data',
    prepare: async (page) => {
      await openLabelSet(page);
      await page
        .getByRole('button', { name: /^(Keyboard shortcuts|Tastenkürzel)$/ })
        .first()
        .click();
      await page.getByRole('dialog').waitFor({ timeout: 5000 });
    },
  },
  // Labeling together (phase E): the dialog of the first label set of images.
  {
    name: 'label-team',
    path: '/data',
    prepare: async (page) => {
      await openLabelSet(page);
      await page
        .getByRole('button', { name: /^(More|Mehr|Weitere)/ })
        .last()
        .click();
      await page
        .getByRole('menuitem', { name: /^(Label together|Gemeinsam kennzeichnen)/ })
        .click();
      await page.getByRole('dialog').last().waitFor({ timeout: 5000 });
      await page.waitForTimeout(1200);
    },
  },
  // The mask editor (phase D): the first label set of masks.
  { name: 'label-masks', path: '/data', prepare: (page) => openLabelSet(page, 'segmentation') },
  {
    name: 'label-images-phone',
    path: '/data',
    viewport: { width: 390, height: 844 },
    prepare: (page) => openLabelSet(page),
  },
  { name: 'networks', path: '/networks' },
  { name: 'runs', path: '/runs' },
  // The settings: every section (on phones /settings is the list of them).
  { name: 'settings', path: '/settings' },
  { name: 'settings-profile', path: '/settings/profile' },
  { name: 'settings-security', path: '/settings/security' },
  { name: 'settings-plan', path: '/settings/plan' },
  { name: 'settings-agents', path: '/settings/agents' },
  { name: 'settings-activity', path: '/settings/activity' },
  { name: 'settings-data', path: '/settings/data' },
  { name: 'settings-delete', path: '/settings/delete' },
  {
    name: 'account-menu',
    path: '/networks',
    prepare: async (page) => {
      await page.locator('[data-tour="account-menu"]').click();
      await page.getByRole('menu').waitFor({ timeout: 5000 });
      await page.waitForTimeout(600);
    },
  },
  // The header: the help menu, the network switcher, the steps at the bottom of phones.
  { name: 'help-menu', path: '/networks', prepare: (page) => openMenu(page, /^(Help|Hilfe)$/) },
  {
    name: 'network-switcher',
    path: '/runs',
    // Outside the editor the network's name is the button ("Small CNN, Switch network").
    prepare: (page) => openMenu(page, /(Switch network|Netz wechseln)$/),
  },
  { name: 'steps-phone', path: '/runs', viewport: { width: 390, height: 844 } },
];

/** Opens a sheet of the phone editor from its action bar: the palette or the properties. */
async function openSheet(page, name) {
  await page.locator('.react-flow__node').first().waitFor({ timeout: 10000 });
  // The toolbar of wide screens has a hidden button of the same name before it.
  await page.getByRole('button', { name }).last().click({ timeout: 5000 });
  await page.getByRole('dialog').waitFor({ timeout: 5000 });
  await page.waitForTimeout(800);
}

/** Opens the training panel and goes `steps` steps on with "Next". */
async function openSetupStep(page, steps) {
  await page.keyboard.press('Control+Enter');
  const dialog = page.getByRole('dialog');
  await dialog.waitFor({ timeout: 10000 });
  for (let i = 0; i < steps; i += 1) {
    const next = dialog.getByRole('button', { name: /^(Next|Weiter)$/ });
    await next.waitFor({ timeout: 10000 });
    await page.waitForFunction((button) => !button.disabled, await next.elementHandle(), {
      timeout: 10000,
    });
    await next.click();
  }
  await page.waitForTimeout(800);
}

/** Opens a menu of the header by the name of its button. */
async function openMenu(page, name) {
  await page.getByRole('button', { name }).first().click();
  await page.getByRole('menu').waitFor({ timeout: 5000 });
  await page.waitForTimeout(400);
}

/** Opens the results page of the server's newest example (the guest demo), if it has one. */
async function openExample(page, search = '') {
  const id = await page.evaluate(async () => {
    const response = await fetch('/api/examples/runs/');
    const runs = response.ok ? await response.json() : [];
    return runs.find((run) => run.example === 'cnn_mnist')?.id ?? runs[0]?.id ?? null;
  });
  if (!id) {
    throw new Error('No example run: run `manage.py seed_example_runs --wait` first.');
  }
  await page.goto(`${BASE_URL}/runs/${id}${search}`, { waitUntil: 'networkidle' });
  await page.locator('h1').first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(1200);
}

/** The newest label set of images (or of `kind`) of the user, one image at a time. */
async function openLabelSet(page, kind = 'images') {
  const id = await page.evaluate(async (wanted) => {
    const tokens = JSON.parse(localStorage.getItem('brickdnn:tokens') ?? '{}');
    const response = await fetch('/api/labeling/sets/', {
      headers: { Authorization: `Bearer ${tokens.access}` },
    });
    const sets = response.ok ? await response.json() : [];
    return sets.find((set) => set.kind === wanted)?.id ?? null;
  }, kind);
  if (!id) {
    throw new Error('No label set of images: create the practice set first.');
  }
  await page.goto(`${BASE_URL}/data/labels/${id}`, { waitUntil: 'networkidle' });
  await page.getByRole('main').first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(1200);
}

/** "Without target value" of the first preparation that offers it. */
async function openLabelRows(page) {
  const links = page.locator('nav a[href^="/data/"]:not([href^="/data/labels/"])');
  await links.first().waitFor({ timeout: 10000 });
  for (const href of await links.evaluateAll((all) => all.map((a) => a.getAttribute('href')))) {
    await page.goto(`${BASE_URL}${href}`);
    const filter = page.getByText(/^(Without target value|Ohne Zielwert)/).first();
    try {
      await filter.waitFor({ timeout: 6000 });
    } catch {
      continue;
    }
    await filter.click();
    await page.waitForTimeout(1500);
    return;
  }
  throw new Error('No preparation with rows to label.');
}

/** Opens the results page of the user's newest finished run (any run without one). */
async function openRunPage(page, search = '') {
  const id = await page.evaluate(async () => {
    const tokens = JSON.parse(localStorage.getItem('brickdnn:tokens') ?? '{}');
    const response = await fetch('/api/training/runs/', {
      headers: { Authorization: `Bearer ${tokens.access}` },
    });
    const runs = await response.json();
    return (runs.find((run) => run.status === 'completed') ?? runs[0])?.id ?? null;
  });
  if (!id) {
    throw new Error('No run to open: train one first.');
  }
  await page.goto(`${BASE_URL}/runs/${id}${search}`, { waitUntil: 'networkidle' });
  await page.locator('h1').first().waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
}

async function login(context) {
  const response = await context.request.post(`${BASE_URL}/api/auth/token/`, {
    data: { username: USER, password: PASSWORD },
  });
  if (!response.ok()) {
    throw new Error(`Login failed: HTTP ${response.status()}`);
  }
  const tokens = await response.json();
  await context.addInitScript((value) => {
    localStorage.setItem('brickdnn:tokens', value);
  }, JSON.stringify(tokens));
}

async function check(browser, page, { language, scheme, loggedIn }) {
  const context = await browser.newContext({
    colorScheme: scheme,
    locale: language === 'de' ? 'de-DE' : 'en-US',
    viewport: page.viewport ?? { width: 1440, height: 900 },
  });
  await context.addInitScript(
    ({ language }) => {
      localStorage.setItem('brickdnn:language', language);
      // No guide over the editor.
      localStorage.setItem('brickdnn:guide-seen', new Date().toISOString());
    },
    { language }
  );
  if (loggedIn) {
    await login(context);
  }
  const tab = await context.newPage();
  const label = `${page.name} [${language}, ${scheme}]`;
  try {
    await tab.goto(`${BASE_URL}${page.path}`, { waitUntil: 'networkidle' });
    await tab.waitForTimeout(600);
    if (page.prepare) {
      await page.prepare(tab);
    }
    // Lists come in one after the other and pages fade in (wireframe 5.7): axe would measure
    // the contrast of text that is still fading in. Wait until such animations have ended
    // (the loading ring turns without end and is left alone).
    await tab
      .waitForFunction(
        () =>
          document
            .getAnimations()
            .every(
              (animation) =>
                animation.playState !== 'running' ||
                animation.effect?.getComputedTiming().iterations === Infinity
            ),
        null,
        { timeout: 5000 }
      )
      .catch(() => undefined);
    const result = await new AxeBuilder({ page: tab }).withTags(TAGS).analyze();
    await tab.screenshot({ path: join(OUT, `${page.name}-${language}-${scheme}.png`) });
    return { label, page: page.name, language, scheme, violations: result.violations };
  } catch (error) {
    return { label, page: page.name, language, scheme, error: String(error), violations: [] };
  } finally {
    await context.close();
  }
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch();
  const results = [];
  const runs = [
    ...PUBLIC_PAGES.map((page) => ({ page, loggedIn: false })),
    ...(USER && PASSWORD ? PRIVATE_PAGES.map((page) => ({ page, loggedIn: true })) : []),
  ].filter(({ page }) => !ONLY || ONLY.includes(page.name));
  for (const { page, loggedIn } of runs) {
    for (const language of LANGUAGES) {
      for (const scheme of SCHEMES) {
        const result = await check(browser, page, { language, scheme, loggedIn });
        results.push(result);
        const counts = result.violations.map((v) => `${v.id} (${v.impact}, ${v.nodes.length})`);
        console.log(
          `${result.error ? 'ERROR' : counts.length ? 'FAIL ' : 'ok   '} ${result.label}` +
            (result.error ? `: ${result.error.split('\n')[0]}` : '') +
            (counts.length ? `: ${counts.join(', ')}` : '')
        );
      }
    }
  }
  await browser.close();
  writeFileSync(join(OUT, 'axe-report.json'), JSON.stringify(results, null, 2));
  const serious = results.filter((result) =>
    result.violations.some((v) => v.impact === 'serious' || v.impact === 'critical')
  );
  console.log(`\n${results.length} checks, ${serious.length} with serious or critical violations.`);
  console.log(`Report and screenshots: ${OUT}`);
  process.exit(serious.length > 0 ? 1 : 0);
}

await main();
