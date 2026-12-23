/**
 * What each screenshot shows. A shot opens `path` in the app (as `user`, with the `storage`
 * entries and the navigation `state` it names) in a window of `viewport` (or of what
 * `viewport(ctx)` says for the language), and `take` prepares the page and returns the
 * part of it to keep, in CSS pixels. `display` is the width the landing page shows it at; the
 * script writes it in a phone width, that width and twice that (or in `widths`).
 *
 * Selectors use roles and the app's visible texts, taken from TEXTS in the language of the
 * screenshots (`--lang`); a text missing there is looked for in English.
 *
 * The parts are measured from the page where they can be (a card, a dialog, a heading), so that
 * they follow the layout; the fixed rectangles are those of the editor, whose canvas fits the
 * network into the window. The small pictures under the steps and above the features are cut
 * to 8 : 5 on the landing page (landing.css), so they are taken in that proportion.
 */

import { NAMES } from './setup.mjs';

/**
 * The texts of the app the shots look for (src/i18n/locales, and backend/locale for the names
 * of the preparation's steps and what an assistant did).
 */
export const TEXTS = {
  en: {
    filters64: '64 filters',
    howDataFlows: 'How data flows',
    next: 'Next',
    code: 'Code',
    dateParts: 'Date parts',
    goToColumn: 'Go to column',
    predictions: 'Predictions',
    agentActivity: 'Agent activity',
    generatedCode: 'Generated code',
    yourDatasets: 'Your datasets',
    readyToTrain: 'Ready to train',
    predict: 'Predict',
    filesOfThisRun: 'Files of this run',
    trainingCurves: 'Training curves',
    confusionMatrix: 'Confusion matrix',
    rows: 'Rows',
    trials: 'Trials',
    showWhatMatters: 'Show what matters',
    whyTheModelDecides: 'Why the model decides',
    comments: 'Comments',
  },
  de: {
    filters64: '64 Filter',
    howDataFlows: 'Wie die Daten fließen',
    next: 'Weiter',
    code: 'Code',
    dateParts: 'Datumsbestandteile',
    goToColumn: 'Zur Spalte',
    predictions: 'Vorhersagen',
    agentActivity: 'Agenten-Aktivität',
    generatedCode: /^Code für .* erzeugt/,
    yourDatasets: 'Ihre Datensätze',
    readyToTrain: 'Bereit zum Training',
    predict: 'Vorhersagen',
    filesOfThisRun: 'Dateien dieses Trainings',
    trainingCurves: 'Trainingskurven',
    confusionMatrix: 'Konfusionsmatrix',
    rows: 'Zeilen',
    trials: 'Versuche',
    showWhatMatters: 'Zeigen, was zählt',
    whyTheModelDecides: 'Warum das Modell so entscheidet',
    comments: 'Kommentare',
  },
};

const t = (ctx, key) => TEXTS[ctx.lang]?.[key] ?? TEXTS.en[key];

/** The editor's working copy, so that the editor opens with this network. */
function draft(graph, name) {
  return { 'brickdnn:draft': JSON.stringify({ doc: graph, name, projectId: null }) };
}

/** A saved network as the editor's working copy (it then edits it live with others). */
function projectDraft(project, role) {
  return {
    'brickdnn:draft': JSON.stringify({
      doc: project.graph,
      name: project.name,
      projectId: project.id,
      version: project.version ?? null,
      role,
      saved: true,
    }),
  };
}

/** The bounding box of an element, grown by `pad` pixels and kept inside the viewport. */
async function box(page, locator, pad = 0) {
  const b = await locator.boundingBox();
  const { width, height } = page.viewportSize();
  const x = Math.max(0, b.x - pad);
  const y = Math.max(0, b.y - pad);
  return {
    x,
    y,
    width: Math.min(width, b.x + b.width + pad) - x,
    height: Math.min(height, b.y + b.height + pad) - y,
  };
}

/** A part `width` wide in the proportions of the small pictures on the landing page (8 : 5). */
function eightByFive(x, y, width) {
  return { x, y, width, height: Math.round((width * 5) / 8) };
}

/** Scrolls the element that scrolls `locator`'s content so that it starts at the top. */
async function scrollIntoTop(locator, offset = 0) {
  await locator.evaluate((element, offset) => {
    let host = element.parentElement;
    while (
      host &&
      !(
        host.scrollHeight > host.clientHeight + 4 &&
        /auto|scroll/.test(getComputedStyle(host).overflowY)
      )
    ) {
      host = host.parentElement;
    }
    if (host) {
      host.scrollTop +=
        element.getBoundingClientRect().top - host.getBoundingClientRect().top - offset;
    }
  }, offset);
}

/** A text that is not part of a button ("Vorhersagen" is a heading and the Predict button). */
const textOutsideButtons = (page, text) =>
  page
    .getByText(text, { exact: true })
    .and(page.locator('xpath=//*[not(ancestor-or-self::button)]'))
    .first();

/** A card of a page (SectionCard), found by its title. */
const card = (page, title) =>
  page.locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });

/** The results page of a finished run, open at a section of its register (`?tab=`). */
const runPage = (key, tab) => (ctx) => `/runs/${ctx.runs[key].id}${tab ? `?tab=${tab}` : ''}`;

/** The minimap and the zoom buttons would cover corners of a small part of the canvas. */
const CANVAS_ONLY = '.react-flow__minimap, .react-flow__controls { display: none; }';

/** Scrolls the page so that `locator` is `offset` pixels below the top (under the header). */
async function scrollTo(locator, offset) {
  await locator.evaluate(
    (element, offset) => window.scrollBy(0, element.getBoundingClientRect().top - offset),
    offset
  );
}

/** The card (Mantine Paper) that holds `locator`. */
async function paperOf(locator) {
  return locator.evaluate((element) => {
    const paper = element.closest('.mantine-Paper-root');
    const { x, y, width, height } = paper.getBoundingClientRect();
    return { x, y, width, height };
  });
}

export const SHOTS = [
  {
    // The hero: a CNN with every shape, a Conv2d selected (its parameters and receptive field),
    // the step bar above and "Train" as the one filled button. A window of 1280 px, so that
    // "Train" ends at 73 % of the picture: the landing page lets the picture run out over
    // the right edge, and that much of it stays in view (landing.css, `.hero .shot`).
    id: 'editor',
    display: 800,
    widths: [720, 1280, 2560],
    viewport: [1280, 800],
    path: () => '/app',
    storage: (ctx) => draft(ctx.examples.cnn_mnist.graph, ctx.examples.cnn_mnist.name),
    async take(page, ctx) {
      await page
        .locator('.react-flow__node')
        .filter({ hasText: t(ctx, 'filters64') })
        .first()
        .click();
      await page.mouse.move(5, 500);
      return { x: 0, y: 0, width: 1280, height: 800 };
    },
  },
  {
    // Teaching: "How data flows" steps a sample through the network.
    id: 'data-flow',
    display: 600,
    viewport: [1440, 900],
    path: () => '/app',
    storage: (ctx) => draft(ctx.examples.cnn_mnist.graph, ctx.examples.cnn_mnist.name),
    async take(page, ctx) {
      await page.addStyleTag({ content: CANVAS_ONLY });
      await page.getByRole('button', { name: t(ctx, 'howDataFlows') }).click();
      await page.waitForTimeout(800);
      for (let i = 0; i < 3; i++) {
        await page.getByRole('button', { name: t(ctx, 'next'), exact: true }).click();
        await page.waitForTimeout(600);
      }
      await page.mouse.move(5, 500);
      // The layer of this step and the card below it.
      return { x: 262, y: 448, width: 740, height: 444 };
    },
  },
  {
    // How it works, step 1: an ensemble of three classical models in the editor.
    id: 'build',
    display: 360,
    viewport: [1440, 860],
    path: () => '/app',
    storage: (ctx) =>
      draft(
        ctx.examples.voting_ensemble_classifier.graph,
        ctx.examples.voting_ensemble_classifier.name
      ),
    async take(page) {
      await page.addStyleTag({ content: CANVAS_ONLY });
      await page.mouse.move(5, 500);
      return eightByFive(270, 248, 800);
    },
  },
  {
    // Feature: a mistake marked before anything runs (a kernel larger than its input), with the
    // toolbar that names the problem and keeps "Train" until it is fixed.
    id: 'checks',
    display: 528,
    viewport: [1440, 860],
    path: () => '/app',
    storage: (ctx) => {
      const graph = structuredClone(ctx.examples.cnn_mnist.graph);
      const conv = graph.nodes.find((node) => node.id === 'conv2');
      conv.params = { ...conv.params, kernel_size: [16, 16], padding: 'valid' };
      return draft(graph, ctx.examples.cnn_mnist.name);
    },
    async take(page, ctx) {
      const node = page
        .locator('.react-flow__node')
        .filter({ hasText: t(ctx, 'filters64') })
        .first();
      await node.click();
      await page.waitForTimeout(800);
      await page.mouse.move(5, 500);
      return eightByFive(244, 58, 852);
    },
  },
  {
    // Reproducible code: the PyTorch code of the CNN.
    id: 'code-export',
    display: 600,
    viewport: [1440, 960],
    path: () => '/app',
    storage: (ctx) => draft(ctx.examples.cnn_mnist.graph, ctx.examples.cnn_mnist.name),
    async take(page, ctx) {
      await page.getByRole('button', { name: t(ctx, 'code'), exact: true }).click();
      await page.waitForTimeout(1200);
      await page.mouse.move(700, 500);
      await page.mouse.wheel(0, 310);
      await page.waitForTimeout(500);
      await page.mouse.move(1300, 900);
      return box(page, page.locator('.mantine-Modal-content'));
    },
  },
  {
    // Tabular research data: the preparation's steps and the prepared table.
    id: 'data-prep',
    display: 600,
    // Low enough for the steps' list to scroll the second step to the top.
    viewport: [1280, 800],
    path: (ctx) => `/data/${ctx.prep}`,
    async take(page, ctx) {
      await page.waitForTimeout(1500);
      // The steps from the date parts on (fill, outliers and categories below).
      await scrollIntoTop(page.getByText(t(ctx, 'dateParts')).first(), 28);
      // The table from the measurements on (after the date parts and categories).
      await page.getByPlaceholder(t(ctx, 'goToColumn')).click();
      await page.getByRole('option', { name: 'rainfall_mm' }).click();
      await page.evaluate(() => document.activeElement?.blur());
      await page.waitForTimeout(800);
      await page.mouse.move(5, 790);
      return { x: 260, y: 56, width: 1020, height: 744 };
    },
  },
  {
    // Segmentation: predictions of the U-Net on validation images next to the true masks.
    id: 'segmentation',
    display: 600,
    viewport: [1000, 1000],
    path: runPage('unet', 'evaluation'),
    async take(page, ctx) {
      const heading = textOutsideButtons(page, t(ctx, 'predictions'));
      await heading.waitFor();
      await page.waitForTimeout(1500);
      await scrollTo(heading, 140);
      await page.waitForTimeout(800);
      // Inside the card: its title, the legend and the first rows of images.
      const top = (await heading.boundingBox()).y - 16;
      return { x: 40, y: top, width: 920, height: 550 };
    },
  },
  {
    // The AI assistant: what it did in the account, on the agent activity page.
    id: 'agent-activity',
    display: 600,
    viewport: [1440, 1000],
    path: () => '/settings/activity',
    async take(page, ctx) {
      await page.getByText(t(ctx, 'generatedCode')).first().waitFor();
      const head = await card(page, t(ctx, 'agentActivity')).boundingBox();
      // The head of the page and the first five entries (each names the assistant's token).
      const fifth = await page.locator('li').filter({ hasText: NAMES.token }).nth(4).boundingBox();
      const y = head.y - 16;
      return { x: head.x - 16, y, width: head.width + 32, height: fifth.y + fifth.height - y };
    },
  },
  {
    // How it works, step 2: the training panel with data, settings and the fit check.
    id: 'training-setup',
    display: 336,
    viewport: [1440, 1000],
    path: () => '/app',
    storage: (ctx) => draft(ctx.mlpGraph, 'MLP: high yield'),
    state: (ctx) => ({ openTraining: true, dataset: ctx.dataset }),
    async take(page, ctx) {
      const heading = page.getByText(t(ctx, 'yourDatasets'), { exact: true }).first();
      await heading.waitFor();
      await page.getByText(t(ctx, 'readyToTrain')).first().waitFor();
      await page.waitForTimeout(1000);
      const drawer = await page.locator('.mantine-Drawer-content').boundingBox();
      // The first step's question, the three sources as cards and the check below them.
      const cards = await page.getByRole('radiogroup').first().boundingBox();
      return eightByFive(drawer.x, cards.y - 53, 560);
    },
  },
  {
    // How it works, step 3: the files of a finished run, on its results page.
    id: 'export',
    display: 336,
    viewport: [780, 1000],
    path: runPage('cnn', 'files'),
    async take(page, ctx) {
      await card(page, t(ctx, 'filesOfThisRun')).waitFor();
      await page.waitForTimeout(800);
      // From the run's actions (Predict, the weights) to the list of its files.
      const actions = await page.getByRole('button', { name: t(ctx, 'predict') }).boundingBox();
      return eightByFive(10, actions.y - 16, 760);
    },
  },
  {
    // Feature: loss and accuracy per epoch of the CNN on MNIST.
    id: 'training-curves',
    display: 528,
    viewport: [1440, 1000],
    path: runPage('cnn'),
    async take(page, ctx) {
      const curves = card(page, t(ctx, 'trainingCurves'));
      await curves.waitFor();
      await page.waitForTimeout(1500);
      const b = await curves.boundingBox();
      return eightByFive(b.x - 10, b.y - 6, b.width + 20);
    },
  },
  {
    // Feature: the confusion matrix of the CNN on the validation images.
    id: 'evaluation',
    display: 528,
    viewport: [860, 1000],
    path: runPage('cnn', 'evaluation'),
    async take(page, ctx) {
      const heading = page.getByText(t(ctx, 'confusionMatrix'), { exact: true }).first();
      await heading.waitFor();
      await page.waitForTimeout(1500);
      await scrollTo(heading, 140);
      await page.waitForTimeout(800);
      // Inside the card: from the switch between validation and test data to the caption below
      // the matrix (not the table per class).
      const b = await heading.boundingBox();
      return eightByFive(38, b.y - 49, 788);
    },
  },
  {
    // Feature: the trials of a hyperparameter search of gradient boosting.
    id: 'search-results',
    display: 528,
    // The German sentence on the best trial takes a second line: a slightly wider window keeps
    // the part ending below the list of trials, not through one of them.
    viewport: (ctx) => [ctx.lang === 'de' ? 960 : 930, 1000],
    path: runPage('boosting'),
    async take(page, ctx) {
      const heading = page.getByText(t(ctx, 'trials'), { exact: true }).first();
      await heading.waitFor();
      await page.waitForTimeout(1500);
      await scrollTo(heading, 400);
      await page.waitForTimeout(800);
      // Inside the card: the rows of the best model (from their table's head) and the trials,
      // whose list scrolls on below the part.
      const head = page.getByRole('columnheader', { name: t(ctx, 'rows'), exact: true });
      const end = await paperOf(head);
      return eightByFive(end.x + 10, (await head.boundingBox()).y - 4, end.width - 20);
    },
  },
  {
    // Feature: which features the gradient boosting model relies on.
    id: 'explain',
    display: 528,
    viewport: [940, 1000],
    path: runPage('boosting', 'explanation'),
    async take(page, ctx) {
      await page.getByRole('button', { name: t(ctx, 'showWhatMatters') }).click();
      await page.waitForTimeout(15000);
      const panel = page.getByText(t(ctx, 'whyTheModelDecides')).first();
      await scrollTo(panel, 140);
      await page.waitForTimeout(800);
      // The card with the importances, and "Explain the model" below it.
      const b = await paperOf(panel);
      return eightByFive(b.x - 10, b.y - 10, b.width + 20);
    },
  },
  {
    // Feature: working together, a second person in the network and a comment on a layer.
    id: 'collaboration',
    display: 528,
    viewport: [1280, 800],
    path: () => '/app',
    storage: (ctx) => projectDraft(ctx.shared, 'owner'),
    async take(page, ctx, open) {
      await page.addStyleTag({ content: CANVAS_ONLY });
      const other = await open({
        user: 'other',
        storage: () => projectDraft(ctx.shared, 'editor'),
      });
      await other.goto(new URL('/app', page.url()).href, { waitUntil: 'networkidle' });
      await other.waitForTimeout(2000);
      await other.locator('.react-flow__node').filter({ hasText: 'Conv2d' }).first().click();
      await page.waitForTimeout(2500);
      // The comments of the network next to the canvas.
      await page
        .getByRole('button', { name: new RegExp(t(ctx, 'comments')) })
        .first()
        .click();
      await page.waitForTimeout(1500);
      await page.mouse.move(5, 800);
      // The canvas from the toolbar on, and the comments next to it.
      return eightByFive(240, 56, 1040);
    },
  },
];

/** Adds the examples to the context (the shots need their graphs). */
export async function prepareContext(ctx, base) {
  const response = await fetch(`${base}/api/examples/`);
  ctx.examples = Object.fromEntries((await response.json()).map((item) => [item.id, item]));
  return ctx;
}
