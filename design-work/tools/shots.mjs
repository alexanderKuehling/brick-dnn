// Screens of the real app. Usage: node shots.mjs <outdir> [names] [cssfile]
import { readFileSync } from 'node:fs';
import { context, shot, done, draft, NAMES } from './cap.mjs';

const OUT = process.argv[2];
const only = process.argv[3] && process.argv[3] !== 'all' ? process.argv[3].split(',') : null;
const css = process.argv[4] ? readFileSync(process.argv[4], 'utf8') : null;
const ctx = await context();
if (!only) {
  console.log('runs', ctx.runs.map((r) => `${r.name}:${r.status}`).join(' | '));
  console.log('projects', ctx.projects.map((p) => p.name).join(' | '));
  console.log('preps', ctx.preps.map((p) => p.id + ':' + p.name).join(' | '));
}
const cnn = ctx.examples.cnn_mnist.graph;
const cnnRun = ctx.run(NAMES.cnn);
const D = [1280, 900];
const M = [390, 844];
const ed = { path: '/app', storage: draft(cnn, NAMES.cnn) };
const runState = { openTraining: true, run: String(cnnRun.id) };
const prep = `/data/${ctx.preps[0]?.id ?? ''}`;
const base = [
  { name: 'landing', path: '/de/', guest: true },
  { name: 'editor', ...ed },
  { name: 'editor-sel', ...ed, act: async (p) => { await p.locator('.react-flow__node').nth(1).click(); } },
  { name: 'run', ...ed, state: runState },
  { name: 'train-setup', ...ed, state: { openTraining: true } },
  { name: 'data', path: prep },
  { name: 'projects', path: '/projects' },
  { name: 'runs', path: '/runs' },
  { name: 'account', path: '/account' },
  { name: 'tokens', path: '/tokens' },
  { name: 'activity', path: '/activity' },
  { name: 'pricing', path: '/pricing', guest: true },
  { name: 'pricing-de', path: '/de/preise/', guest: true },
  { name: 'register', path: '/register', guest: true },
  { name: 'login', path: '/login', guest: true },
];
const specs = [];
for (const b of base) {
  for (const [suffix, viewport] of [['d', D], ['m', M]]) {
    for (const scheme of ['light', 'dark']) {
      specs.push({ ...b, name: `${b.name}-${suffix}-${scheme}`, viewport, scheme });
    }
  }
}
specs.push({ name: 'landing-full-d-light', path: '/de/', guest: true, viewport: D, full: true, dsf: 1 });
specs.push({ name: 'account-full-d-light', path: '/account', viewport: D, full: true, dsf: 1 });
specs.push({ name: 'pricing-full-d-light', path: '/pricing', guest: true, viewport: D, full: true, dsf: 1 });
specs.push({ name: 'editor-en-d-light', ...ed, viewport: D, lang: 'en' });
const toSection = (id, dy = -20) => async (p) => {
  await p.evaluate(([id, dy]) => { const el = document.querySelector(id); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY + dy); }, [id, dy]);
  await p.waitForTimeout(900);
};
specs.push({ name: 'landing-section', path: '/de/', guest: true, viewport: [1280, 1000], act: toSection('#use-cases') });
specs.push({ name: 'landing-section-dark', path: '/de/', guest: true, viewport: [1280, 1000], scheme: 'dark', act: toSection('#use-cases') });
specs.push({ name: 'landing-steps', path: '/de/', guest: true, viewport: [1280, 1000], act: toSection('#how-it-works') });
specs.push({ name: 'landing-pricing', path: '/de/', guest: true, viewport: [1280, 1000], act: toSection('#pricing') });

for (const s of specs) {
  if (only && !only.some((o) => (o.endsWith('*') ? s.name.startsWith(o.slice(0, -1)) : s.name === o))) continue;
  await shot(ctx, { ...s, css, out: `${OUT}/${s.name}.png` });
}
await done();
