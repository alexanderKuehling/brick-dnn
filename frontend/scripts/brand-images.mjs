/**
 * The checked-in brand images that are drawn, not photographed, all from the logo
 * (public/favicon.svg) and the one line the site says about itself:
 *
 * - public/brand/link-preview.png (1200 × 630): the preview image of a shared link
 *   (/share/…, /compare/…) and of the app's own pages in chats and social networks
 *   (index.html, backend/brick_dnn_core/link_previews.py). It names no address, so it is
 *   right on every server.
 * - landing/images/og-image.jpg (1200 × 630): the same for the landing pages of brickdnn.com.
 * - landing/images/logo-512.png: the logo as PNG, for the JSON-LD of the landing pages.
 * - ../docs/images/social-preview.png (1280 × 640): the repository's social preview, to upload
 *   under GitHub → Settings → Social preview.
 *
 * They are pages of HTML rendered by Chromium, in the look of the app and the landing pages
 * (docs/design/design-concept.md): the headline in Fraunces on paper, beside it a piece of the
 * canvas with a small CNN whose layers are drawn like the editor's (a brick mark in the
 * colour of their category, the shape as a chip, ports and rounded connections). Changing a
 * word or a colour means changing it below and running this again. Playwright is not a
 * dependency of the app:
 *
 *   npm install --no-save playwright && npx playwright install chromium
 *   node scripts/brand-images.mjs
 *
 * (or a global installation: NODE_PATH="$(npm root -g)" node scripts/brand-images.mjs)
 *
 * The fonts are the app's own (src/fonts), embedded in the page, so the result does not
 * depend on the fonts of the computer.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const FRONTEND = join(import.meta.dirname, '..');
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
  console.error('Playwright is missing: npm install --no-save playwright, or set NODE_PATH.');
  process.exit(2);
}

/** The colours of the design (theme.ts, design concept 3.1): paper, ink, accent. */
const C = {
  paper: '#faf8f4',
  sunk: '#f3f0e9',
  raised: '#ffffff',
  line: '#e9e5dc',
  ink: '#1c1b2e',
  text2: '#45435a',
  dimmed: '#64617a',
  accent: '#3d36db',
  accentText: '#2f29c2',
  edge: '#8c8798',
};

/** The colours of the layers' categories (CATEGORY_COLORS in theme.ts, shade 6). */
const CATEGORY = { input: '#12b886', conv: '#7950f2', basic: '#3d36db' };

/** The layers of the drawing: a small CNN as the editor shows it (name, settings, shape). */
const LAYERS = [
  { name: 'Input', detail: '1 × 28 × 28', shape: '1 × 28 × 28', color: CATEGORY.input },
  {
    name: 'Conv2d',
    detail: '32 filters · 3×3',
    shape: '32 × 28 × 28',
    params: '320 params',
    color: CATEGORY.conv,
    selected: true,
  },
  { name: 'MaxPool2d', detail: '2×2 · stride 2', shape: '32 × 14 × 14', color: CATEGORY.conv },
  { name: 'Flatten', detail: 'to a vector', shape: '6272', color: CATEGORY.basic },
  {
    name: 'Linear',
    detail: '6272 → 10',
    shape: '10',
    params: '62.7k params',
    color: CATEGORY.basic,
  },
];

/** The piece of canvas beside the text: its distance from the top and the bottom edge. */
const CANVAS = { top: 30, bottom: 42 };

/** Where the layers sit on the canvas, in pixels from its left edge; `top` centres them. */
const NODE = { x: 118, width: 300, height: 92, gap: 14 };

const nodeTop = (height) =>
  (height - CANVAS.top - CANVAS.bottom - LAYERS.length * (NODE.height + NODE.gap) + NODE.gap) / 2;

function layer({ name, detail, shape, params, color, selected }, index, first) {
  const top = first + index * (NODE.height + NODE.gap);
  return `<div class="layer${selected ? ' selected' : ''}" style="top:${top}px;--c:${color}">
<div class="head"><i></i>${name}</div>
<div class="detail">${detail}</div>
<div class="row"><b>${shape}</b>${params ? `<span>${params}</span>` : ''}</div>
${index > 0 ? '<s class="port in"></s>' : ''}${index < LAYERS.length - 1 ? '<s class="port out"></s>' : ''}
</div>`;
}

/**
 * The connections between the layers, as the editor draws a network that wraps into the next
 * row: out of the right port, back below the layer and into the left port of the next one,
 * with rounded corners and an arrow at the end.
 */
function connections(first) {
  const r = 9;
  const left = NODE.x - 22;
  const right = NODE.x + NODE.width + 22;
  const paths = [];
  const arrows = [];
  for (let i = 0; i < LAYERS.length - 1; i++) {
    const y1 = first + i * (NODE.height + NODE.gap) + NODE.height / 2;
    const y2 = y1 + NODE.height + NODE.gap;
    const mid = y1 + NODE.height / 2 + NODE.gap / 2;
    const x1 = NODE.x + NODE.width;
    const x2 = NODE.x - 10;
    paths.push(
      `M${x1} ${y1}H${right - r}Q${right} ${y1} ${right} ${y1 + r}V${mid - r}` +
        `Q${right} ${mid} ${right - r} ${mid}H${left + r}Q${left} ${mid} ${left} ${mid + r}` +
        `V${y2 - r}Q${left} ${y2} ${left + r} ${y2}H${x2}`
    );
    arrows.push(`M${x2 - 1} ${y2 - 6}L${x2 + 9} ${y2}L${x2 - 1} ${y2 + 6}Z`);
  }
  return `<svg class="edges" xmlns="http://www.w3.org/2000/svg">
<path d="${paths.join('')}" fill="none" stroke="${C.edge}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
<path d="${arrows.join('')}" fill="${C.edge}"/>
</svg>`;
}

function page({ width, height, logo, fonts, title, lines, foot }) {
  const first = nodeTop(height);
  return `<!doctype html><meta charset="utf-8"><style>
  @font-face { font-family: Inter; font-weight: 100 900; src: url(data:font/woff2;base64,${fonts.inter}) format('woff2'); }
  @font-face { font-family: Fraunces; font-weight: 500; src: url(data:font/woff2;base64,${fonts.fraunces}) format('woff2'); }
  @font-face { font-family: 'JetBrains Mono'; font-weight: 100 800; src: url(data:font/woff2;base64,${fonts.mono}) format('woff2'); }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { position: relative; overflow: hidden; width: ${width}px; height: ${height}px;
    background: ${C.paper}; color: ${C.ink}; font-family: Inter, sans-serif; }
  .text { position: absolute; top: 0; bottom: 12px; left: 80px; width: ${width - 640}px;
    display: flex; flex-direction: column; justify-content: center; }
  .brand { display: flex; align-items: center; gap: 14px; font-size: 30px; font-weight: 700;
    letter-spacing: -0.02em; }
  .brand img { width: 52px; height: 52px; }
  h1 { margin: 44px 0 0; font-family: Fraunces, serif; font-size: 66px; font-weight: 500;
    line-height: 1.04; letter-spacing: -0.02em; }
  p { margin: 26px 0 0; color: ${C.text2}; font-size: 24px; line-height: 1.5; }
  .foot { margin-top: 36px; color: ${C.accentText}; font-size: 21px; font-weight: 600; }
  .canvas { position: absolute; top: ${CANVAS.top}px; right: -24px; bottom: ${CANVAS.bottom}px;
    width: 560px;
    border: 1px solid ${C.line}; border-radius: 22px; background-color: ${C.sunk};
    background-image: radial-gradient(rgb(28 27 46 / 16%) 1.2px, transparent 1.4px);
    background-size: 22px 22px; background-position: 11px 11px;
    box-shadow: inset 0 1px 2px rgb(28 27 46 / 4%); }
  .edges { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
  .layer { position: absolute; left: ${NODE.x}px; width: ${NODE.width}px; height: ${NODE.height}px;
    padding: 11px 16px 0; border: 1px solid ${C.line}; border-radius: 16px; background: ${C.raised};
    box-shadow: 0 1px 2px rgb(28 27 46 / 4%), 0 10px 24px -10px rgb(28 27 46 / 16%); }
  .layer.selected { border-color: ${C.accent};
    box-shadow: 0 0 0 1px ${C.accent}, 0 0 0 6px rgb(61 54 219 / 18%),
      0 2px 4px rgb(28 27 46 / 4%), 0 18px 40px -12px rgb(28 27 46 / 18%); }
  .head { display: flex; align-items: center; gap: 10px; font-size: 18px; font-weight: 600;
    letter-spacing: -0.005em; }
  .head i { width: 18px; height: 12px; border-radius: 4px; background: var(--c);
    box-shadow: inset 0 -2px 0 rgb(0 0 0 / 18%); }
  .detail { margin: 1px 0 0 28px; color: ${C.dimmed}; font-size: 15px; }
  .row { position: absolute; right: 16px; bottom: 10px; left: 16px; display: flex;
    justify-content: space-between; align-items: center; color: ${C.dimmed};
    font-family: 'JetBrains Mono', monospace; font-size: 13px; }
  .row b { padding: 3px 9px; border-radius: 7px; background: ${C.sunk}; color: ${C.ink};
    font-size: 14px; font-weight: 500; }
  .port { position: absolute; top: ${NODE.height / 2 - 8}px; width: 15px; height: 15px;
    border: 3px solid var(--c); border-radius: 50%; background: ${C.raised}; }
  .port.in { left: -8px; }
  .port.out { right: -8px; }
  .bar { position: absolute; right: 0; bottom: 0; left: 0; height: 12px; background: ${C.accent}; }
</style>
<div class="text">
<div class="brand"><img src="data:image/svg+xml;base64,${logo}" alt="">Brick DNN</div>
<h1>${title}</h1>
<p>${lines}</p>
${foot ? `<div class="foot">${foot}</div>` : ''}
</div>
<div class="canvas">${connections(first)}
${LAYERS.map((item, index) => layer(item, index, first)).join('\n')}</div>
<div class="bar"></div>`;
}

const TAGLINE = 'See every shape. Keep the code.';
/** The tagline in two lines, one sentence each. */
const TITLE = TAGLINE.replace('. ', '.<br>');
const LINE = 'Build neural networks from bricks. Read the PyTorch code they become.';

const IMAGES = [
  {
    file: join(FRONTEND, 'public/brand/link-preview.png'),
    width: 1200,
    height: 630,
    title: TITLE,
    lines: LINE,
    foot: '',
  },
  {
    file: join(FRONTEND, 'landing/images/og-image.jpg'),
    width: 1200,
    height: 630,
    title: TITLE,
    lines: LINE,
    foot: 'brickdnn.com',
  },
  {
    file: join(FRONTEND, '../docs/images/social-preview.png'),
    width: 1280,
    height: 640,
    title: TITLE,
    lines:
      'The deep-learning lab for courses: build neural networks from bricks, see every tensor shape and keep the readable PyTorch code.',
    foot: 'Open source · Apache 2.0',
  },
];

const font = async (name) => (await readFile(join(FRONTEND, 'src/fonts', name))).toString('base64');
const fonts = {
  inter: await font('inter-var-latin.woff2'),
  fraunces: await font('fraunces-display-500-latin.woff2'),
  mono: await font('jetbrains-mono-var-latin.woff2'),
};
const svg = await readFile(join(FRONTEND, 'public/favicon.svg'));
const logo = svg.toString('base64');
const browser = await loadPlaywright().chromium.launch({ args: ['--no-sandbox'] });
try {
  for (const image of IMAGES) {
    const tab = await browser.newPage({
      viewport: { width: image.width, height: image.height },
      deviceScaleFactor: 1,
    });
    await tab.setContent(page({ ...image, logo, fonts }));
    await tab.evaluate(() => document.fonts.ready);
    const type = image.file.endsWith('.jpg') ? { type: 'jpeg', quality: 90 } : { type: 'png' };
    await writeFile(image.file, await tab.screenshot(type));
    await tab.close();
    console.log(`${image.file} ${image.width}×${image.height}`);
  }
  // The logo alone, 512 × 512 with a transparent background.
  const tab = await browser.newPage({
    viewport: { width: 512, height: 512 },
    deviceScaleFactor: 1,
  });
  await tab.setContent(
    `<body style="margin:0"><img width="512" height="512" src="data:image/svg+xml;base64,${logo}" alt="">`
  );
  const file = join(FRONTEND, 'landing/images/logo-512.png');
  await writeFile(file, await tab.screenshot({ type: 'png', omitBackground: true }));
  console.log(`${file} 512×512`);
} finally {
  await browser.close();
}
