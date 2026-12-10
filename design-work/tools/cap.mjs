// Generic capture helper: logs in as ada, sets storage/state, runs actions, saves PNGs.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const pw = await import(
  process.env.PLAYWRIGHT_MODULE || '/opt/node-tools/node_modules/playwright/index.mjs'
);
const chromium = pw.chromium ?? pw.default.chromium;
const { Api, USERS, NAMES } = await import(
  process.env.SETUP ||
    '/home/user/brick-dnn/.claude/worktrees/agent-a5695d89421c92624/frontend/landing/screenshots/setup.mjs'
);
export { NAMES, chromium };
export const APP = process.env.APP || 'http://127.0.0.1:5173';
export const API = 'http://127.0.0.1:8000';

export async function context() {
  const api = new Api(API, USERS.main);
  await api.login();
  const list = (d) => (Array.isArray(d) ? d : (d.results ?? []));
  const examples = Object.fromEntries((await api.get('/api/examples/')).map((e) => [e.id, e]));
  const runs = list(await api.get('/api/training/runs/'));
  const projects = list(await api.get('/api/projects/?scope=mine'));
  const preps = list(await api.get('/api/data/preps/'));
  return { api, examples, runs, projects, preps, run: (name) => runs.find((r) => r.name === name) };
}

let browser;
export async function shot(ctx, spec) {
  browser ??= await chromium.launch({ args: ['--no-sandbox'] });
  const [width, height] = spec.viewport ?? [1280, 900];
  const lang = spec.lang ?? 'de';
  const phone = spec.mobile ?? width < 500;
  const bctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: spec.dsf ?? 2,
    colorScheme: spec.scheme ?? 'light',
    locale: lang === 'de' ? 'de-DE' : 'en-GB',
    isMobile: phone,
    hasTouch: phone,
  });
  const storage = {
    'brickdnn:guide-seen': '2026-01-01T00:00:00.000Z',
    'brickdnn:support-hint': '2026-01-01T00:00:00.000Z',
    'brickdnn:language': lang,
    'mantine-color-scheme-value': spec.scheme ?? 'light',
    ...(spec.guest ? {} : { 'brickdnn:tokens': JSON.stringify(await ctx.api.login()) }),
    ...(spec.storage ?? {}),
  };
  if (!spec.guest) {
    await ctx.api.request('PATCH', '/api/auth/account/language/', { language: lang });
  }
  await bctx.addInitScript(
    ([storage, state, css]) => {
      for (const [k, v] of Object.entries(storage)) localStorage.setItem(k, v);
      if (state && !sessionStorage.getItem('landing-state')) {
        sessionStorage.setItem('landing-state', '1');
        history.replaceState({ usr: state, key: 'landing', idx: 0 }, '');
      }
      if (css) {
        const add = () => {
          const s = document.createElement('style');
          s.dataset.proto = '1';
          s.textContent = css;
          document.head.appendChild(s);
        };
        if (document.head) add();
        else document.addEventListener('DOMContentLoaded', add);
      }
    },
    [storage, spec.state ?? null, spec.css ?? null]
  );
  const page = await bctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => console.log('pageerror', spec.name, String(e).slice(0, 200)));
  await page
    .goto(APP + spec.path, { waitUntil: 'networkidle' })
    .catch((e) => console.log('goto', spec.name, e.message.split('\n')[0]));
  await page.waitForTimeout(spec.wait ?? 1200);
  let clip;
  try {
    if (spec.act) clip = await spec.act(page);
  } catch (e) {
    console.log('act failed', spec.name, e.message.split('\n')[0]);
  }
  await page.waitForTimeout(400);
  const png = await page.screenshot({
    animations: 'disabled',
    caret: 'hide',
    fullPage: spec.full ?? false,
    ...(clip ? { clip } : {}),
  });
  await mkdir(dirname(spec.out), { recursive: true });
  await writeFile(spec.out, png);
  console.log('wrote', spec.out);
  await bctx.close();
}

/** Render a local HTML file to PNG (boards, mockups). */
export async function renderHtml(file, out, { width = 1600, height = 900, dsf = 2, scheme = 'light', full = true, selector = null } = {}) {
  browser ??= await chromium.launch({ args: ['--no-sandbox'] });
  const bctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dsf, colorScheme: scheme });
  const page = await bctx.newPage();
  page.on('pageerror', (e) => console.log('pageerror', file, String(e).slice(0, 200)));
  page.on('requestfailed', (r) => console.log('requestfailed', r.url().slice(0, 120)));
  await page.goto('file://' + file, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await mkdir(dirname(out), { recursive: true });
  if (selector) {
    await page.locator(selector).first().screenshot({ path: out, animations: 'disabled' });
  } else {
    await page.screenshot({ path: out, fullPage: full, animations: 'disabled' });
  }
  console.log('wrote', out);
  await bctx.close();
}

export async function done() {
  await browser?.close();
  browser = undefined;
}
export const draft = (graph, name) => ({
  'brickdnn:draft': JSON.stringify({ doc: graph, name, projectId: null }),
});
