/**
 * Texts of the content pages that are not tied to one page: the navigation, and the labels of
 * the example pages, the guides and the pricing page. The pages' own copy is in
 * examples.<lang>.ts, guides.<lang>.ts and pricing.de.ts.
 */
import type { DiagramLabels } from '../examples/diagram.ts';
import type { Lang } from '../site.ts';

export interface CommonTexts {
  nav: {
    label: string;
    siteLabel: string;
    breadcrumbs: string;
    home: string;
    examples: string;
    guides: string;
    pricing: string;
    editor: string;
    /** The page for AI agents (footer, breadcrumbs). */
    agents: string;
    /** The pages about Brick DNN itself (info.<lang>.ts), in the footer and the breadcrumbs. */
    teaching: string;
    about: string;
    security: string;
    dataProtection: string;
    /** The link from the landing page's section for universities to the page for lecturers. */
    teachingMore: string;
  };
  skipLink: string;
  /** "Updated 16 November 2026". */
  date: (iso: string) => string;
  by: string;
  published: string;
  updated: string;
  example: {
    openEditor: string;
    toCode: string;
    facts: {
      framework: string;
      task: string;
      params: string;
      model: string;
      layers: string;
      input: string;
    };
    frameworks: Record<'pytorch' | 'scikit-learn' | 'pytorch+scikit-learn', string>;
    tasks: Record<'classification' | 'regression' | 'segmentation' | 'sequence', string>;
    whatTitle: string;
    whenTitle: string;
    networkTitle: string;
    trainTitle: string;
    codeTitle: string;
    relatedTitle: string;
    guidesTitle: string;
    diagramCaption: string;
    diagramScroll: string;
    diagramTitle: (name: string) => string;
    tableCaption: (name: string) => string;
    columns: [string, string, string, string, string];
    total: string;
    /** The parameter total of a classical model, which has no trainable parameters. */
    noParams: string;
    defaults: string;
    /** `loop`: what the training loop of the script reads (null: it has none). */
    codeIntro: (
      framework: ExampleFramework,
      filename: string,
      loop: 'csv' | 'masks' | null
    ) => string;
    codeLabel: string;
    diagram: DiagramLabels;
  };
  guide: {
    relatedExamples: string;
    moreGuides: string;
    contents: string;
    tryIt: string;
    /** On a card of the guides' overview: “Read guide →”. */
    read: string;
    /** On a card of the guides' overview: “8 min read”. */
    readingTime: (minutes: number) => string;
  };
  /** The lead words of the notes (signs.ts, note): “Tip.”, “Good to know.”. */
  notes: {
    discount: string;
    goodToKnow: string;
    tip: string;
    note: string;
  };
}

export type ExampleFramework = 'pytorch' | 'scikit-learn' | 'pytorch+scikit-learn';

const MONTHS_DE = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];
const MONTHS_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function parts(iso: string): [number, number, number] {
  const [year, month, day] = iso.split('-').map(Number);
  return [year, month, day];
}

const count = (value: number, lang: Lang) =>
  value.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US');

export const COMMON: Record<Lang, CommonTexts> = {
  en: {
    nav: {
      label: 'Site',
      siteLabel: 'Brick DNN',
      breadcrumbs: 'Breadcrumbs',
      home: 'Brick DNN',
      examples: 'Examples',
      guides: 'Guides',
      pricing: 'Pricing',
      agents: 'For AI agents',
      editor: 'Editor',
      teaching: 'Teaching',
      about: 'About',
      security: 'Security',
      dataProtection: 'Data protection',
      teachingMore: 'Brick DNN in a course: the page for lecturers',
    },
    skipLink: 'Skip to content',
    date: (iso) => {
      const [year, month, day] = parts(iso);
      return `${day} ${MONTHS_EN[month - 1]} ${year}`;
    },
    by: 'By',
    published: 'Published',
    updated: 'Updated',
    example: {
      openEditor: 'Open in the editor',
      toCode: 'See the code',
      facts: {
        framework: 'Code',
        task: 'Task',
        params: 'Trainable parameters',
        model: 'Model',
        layers: 'Bricks',
        input: 'Input',
      },
      frameworks: {
        pytorch: 'PyTorch',
        'scikit-learn': 'scikit-learn',
        'pytorch+scikit-learn': 'PyTorch + scikit-learn',
      },
      tasks: {
        classification: 'Classification',
        regression: 'Regression',
        segmentation: 'Segmentation',
        sequence: 'Text classification',
      },
      whatTitle: 'What the network does',
      whenTitle: 'When to use it',
      networkTitle: 'Layers, shapes and parameters',
      trainTitle: 'Training it in Brick DNN',
      codeTitle: 'The generated code',
      relatedTitle: 'Related examples',
      guidesTitle: 'Guides',
      diagramCaption:
        'The network as it is laid out in the editor. Each box shows the output shape (without the batch dimension) and the number of parameters.',
      diagramScroll: 'The diagram is wider than the screen: scroll it sideways.',
      diagramTitle: (name) => `Diagram of the example ${name}`,
      tableCaption: (name) =>
        `The bricks of ${name}: settings, output shape and parameters, computed by Brick DNN's shape inference`,
      columns: ['Brick', 'Type', 'Settings', 'Output', 'Parameters'],
      total: 'Total',
      noParams: 'none: fitted by scikit-learn',
      defaults: 'defaults',
      codeIntro: (framework, filename, loop) =>
        framework === 'scikit-learn'
          ? `This is the scikit-learn script that the editor’s code dialog generates from the graph above (<code>${filename}</code>). It runs on its own: <code>python ${filename}</code> fits the model to random data, <code>--csv data.csv</code> fits it to your table and saves it, <code>--predict</code> predicts new rows.`
          : framework === 'pytorch'
            ? `This is the PyTorch script that the editor’s code dialog generates from the graph above (<code>${filename}</code>): an <code>nn.Module</code> with one attribute per layer and a <code>forward</code> method, plus a check that runs a random batch through it${loop === 'csv' ? ', and, because the network takes one flat vector and returns one, a training loop for CSV files (<code>--csv data.csv</code>)' : loop === 'masks' ? ', a training loop for a folder of images and masks (<code>--data folder</code>) and the mask of a new image (<code>--predict image.png</code>)' : ''}. It needs ${loop === 'masks' ? 'PyTorch, Pillow and NumPy' : 'nothing but PyTorch'}.`
            : `This is the script that the editor’s code dialog generates from the graph above (<code>${filename}</code>): the neural layers as a PyTorch module, the classical model as a scikit-learn pipeline, and the code that trains both phases on a CSV file.`,
      codeLabel: 'Generated Python code',
      diagram: {
        kernel: 'kernel',
        model: 'model',
        classes: 'classes',
        params: (value) => `${count(value, 'en')} ${value === 1 ? 'parameter' : 'parameters'}`,
        hyperparameters: (value) =>
          `${count(value, 'en')} ${value === 1 ? 'hyperparameter' : 'hyperparameters'}`,
      },
    },
    guide: {
      relatedExamples: 'Examples to start from',
      moreGuides: 'More guides',
      contents: 'Contents',
      tryIt: 'Open the editor',
      read: 'Read guide →',
      readingTime: (minutes) => `${minutes} min read`,
    },
    notes: { discount: 'Discount.', goodToKnow: 'Good to know.', tip: 'Tip.', note: 'Note.' },
  },
  de: {
    nav: {
      label: 'Website',
      siteLabel: 'Brick DNN',
      breadcrumbs: 'Brotkrumen',
      home: 'Brick DNN',
      examples: 'Beispiele',
      guides: 'Anleitungen',
      pricing: 'Preise',
      agents: 'Für KI-Agenten',
      editor: 'Editor',
      teaching: 'Lehre',
      about: 'Über Brick DNN',
      security: 'Sicherheit',
      dataProtection: 'Datenschutz',
      teachingMore: 'Brick DNN im Kurs: die Seite für Lehrende',
    },
    skipLink: 'Zum Inhalt springen',
    date: (iso) => {
      const [year, month, day] = parts(iso);
      return `${day}. ${MONTHS_DE[month - 1]} ${year}`;
    },
    by: 'Von',
    published: 'Veröffentlicht',
    updated: 'Aktualisiert',
    example: {
      openEditor: 'Im Editor öffnen',
      toCode: 'Zum Code',
      facts: {
        framework: 'Code',
        task: 'Aufgabe',
        params: 'Trainierbare Parameter',
        model: 'Modell',
        layers: 'Bausteine',
        input: 'Eingabe',
      },
      frameworks: {
        pytorch: 'PyTorch',
        'scikit-learn': 'scikit-learn',
        'pytorch+scikit-learn': 'PyTorch + scikit-learn',
      },
      tasks: {
        classification: 'Klassifikation',
        regression: 'Regression',
        segmentation: 'Segmentierung',
        sequence: 'Textklassifikation',
      },
      whatTitle: 'Was das Netz macht',
      whenTitle: 'Wann es passt',
      networkTitle: 'Schichten, Formen und Parameter',
      trainTitle: 'Training in Brick DNN',
      codeTitle: 'Der erzeugte Code',
      relatedTitle: 'Verwandte Beispiele',
      guidesTitle: 'Anleitungen',
      diagramCaption:
        'Das Netz so, wie es im Editor angeordnet ist. Jeder Kasten zeigt die Ausgabeform (ohne Batch-Dimension) und die Zahl der Parameter.',
      diagramScroll:
        'Das Diagramm ist breiter als der Bildschirm: Sie können es seitlich verschieben.',
      diagramTitle: (name) => `Diagramm des Beispiels ${name}`,
      tableCaption: (name) =>
        `Die Bausteine von ${name}: Einstellungen, Ausgabeform und Parameter, berechnet von der Formprüfung von Brick DNN`,
      columns: ['Baustein', 'Typ', 'Einstellungen', 'Ausgabe', 'Parameter'],
      total: 'Gesamt',
      noParams: 'keine: scikit-learn passt das Modell an',
      defaults: 'Standardwerte',
      codeIntro: (framework, filename, loop) =>
        framework === 'scikit-learn'
          ? `Das ist das scikit-learn-Skript, das der Code-Dialog des Editors aus dem Graphen oben erzeugt (<code>${filename}</code>). Es läuft für sich: <code>python ${filename}</code> passt das Modell an Zufallsdaten an, <code>--csv daten.csv</code> an Ihre Tabelle und speichert es, <code>--predict</code> sagt neue Zeilen vorher.`
          : framework === 'pytorch'
            ? `Das ist das PyTorch-Skript, das der Code-Dialog des Editors aus dem Graphen oben erzeugt (<code>${filename}</code>): ein <code>nn.Module</code> mit einem Attribut je Schicht und einer <code>forward</code>-Methode, dazu ein Test, der einen zufälligen Batch durch das Netz schickt${loop === 'csv' ? ', und, weil das Netz einen flachen Vektor nimmt und einen ausgibt, eine Trainingsschleife für CSV-Dateien (<code>--csv daten.csv</code>)' : loop === 'masks' ? ', eine Trainingsschleife für einen Ordner mit Bildern und Masken (<code>--data ordner</code>) und die Maske für ein neues Bild (<code>--predict bild.png</code>)' : ''}. Es braucht ${loop === 'masks' ? 'PyTorch, Pillow und NumPy' : 'nur PyTorch'}.`
            : `Das ist das Skript, das der Code-Dialog des Editors aus dem Graphen oben erzeugt (<code>${filename}</code>): die neuronalen Schichten als PyTorch-Modul, das klassische Modell als scikit-learn-Pipeline und der Code, der beide Phasen auf einer CSV-Datei trainiert.`,
      codeLabel: 'Erzeugter Python-Code',
      diagram: {
        kernel: 'Kernel',
        model: 'Modell',
        classes: 'Klassen',
        params: (value) => `${count(value, 'de')} Parameter`,
        hyperparameters: (value) => `${count(value, 'de')} Hyperparameter`,
      },
    },
    guide: {
      relatedExamples: 'Beispiele zum Ausprobieren',
      moreGuides: 'Weitere Anleitungen',
      contents: 'Inhalt',
      tryIt: 'Editor öffnen',
      read: 'Anleitung lesen →',
      readingTime: (minutes) => `${minutes} Min. Lesezeit`,
    },
    notes: { discount: 'Rabatt.', goodToKnow: 'Gut zu wissen.', tip: 'Tipp.', note: 'Hinweis.' },
  },
};
