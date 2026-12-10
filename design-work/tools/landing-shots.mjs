// All kinds of prerendered pages in the prototype look. Usage: node landing-shots.mjs <outdir> [names]
import { shot, done } from './cap.mjs';

const OUT = process.argv[2];
const only = process.argv[3]?.split(',');
const pages = [
  ['home', '/de/'],
  ['home-en', '/'],
  ['examples', '/de/beispiele/'],
  ['example', '/de/beispiele/cnn-mnist/'],
  ['guides', '/de/anleitungen/'],
  ['guide', '/de/anleitungen/neuronales-netz-ohne-code/'],
  ['agents', '/de/agents/'],
  ['teaching', '/de/lehre/'],
  ['about', '/de/ueber/'],
  ['security', '/de/sicherheit/'],
  ['pricing', '/de/preise/'],
  ['offers', '/de/preise/angebote/'],
  ['legal', '/imprint'],
  ['notfound', '/de/gibt-es-nicht'],
];
const ctx = { api: null };
for (const [name, path] of pages) {
  if (only && !only.includes(name)) continue;
  await shot(ctx, { name, path, guest: true, viewport: [1280, 900], dsf: 1, full: true, out: `${OUT}/${name}-full.png`, lang: name.endsWith('-en') ? 'en' : 'de' });
  await shot(ctx, { name, path, guest: true, viewport: [1280, 900], out: `${OUT}/${name}-d.png`, lang: name.endsWith('-en') ? 'en' : 'de' });
  await shot(ctx, { name, path, guest: true, viewport: [390, 844], out: `${OUT}/${name}-m.png`, lang: name.endsWith('-en') ? 'en' : 'de' });
}
for (const [name, path] of [['home', '/de/'], ['example', '/de/beispiele/cnn-mnist/'], ['guide', '/de/anleitungen/neuronales-netz-ohne-code/']]) {
  if (only && !only.includes(name)) continue;
  await shot(ctx, { name, path, guest: true, viewport: [1280, 900], scheme: 'dark', out: `${OUT}/${name}-d-dark.png` });
}
await done();
