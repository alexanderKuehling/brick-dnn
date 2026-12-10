/**
 * The diagram of an example: an inline SVG made at build time, laid out like the example in the
 * editor (the positions of the graph, connections from left to right) and drawn like its canvas
 * (docs/design/design-concept.md, 6.2 and 6.3): a layer is a card with the "brick" of its
 * category before its name and its output shape in a chip, connections run at right angles
 * with round corners. Its colours are classes of landing.css, so it follows the light and dark
 * scheme and needs no inline styles (the pages' Content-Security-Policy allows none).
 */
import type { ExampleData, ExampleEdge, ExampleNode } from './data.ts';

/** Texts of a diagram in the page's language. */
export interface DiagramLabels {
  /** The output of a node that is not a tensor shape. */
  kernel: string;
  model: string;
  classes: string;
  /** "1,234 parameters" (neural layers) or "3 hyperparameters" (kernels). */
  params: (count: number) => string;
  hyperparameters: (count: number) => string;
}

const WIDTH = 220;
const LINE = 26;
const PAD = 14;
/** A layer's box: its title lines, the output and possibly the parameters. */
const TITLE_FONT = 20;
const TEXT_FONT = 19;
/** The corners of a layer's card (8 px on the page) and of its shape chip. */
const RADIUS = 13;
const CHIP_RADIUS = 7;
/** The "brick" before the name: its place, its size and the space to the name. */
const MARK = { x: 14, width: 20.5, height: 13.5, gap: 8 };
const TEXT_X = MARK.x + MARK.width + MARK.gap;
/** JetBrains Mono's advance (0.6 em), for the width of the chip around a shape. */
const MONO_ADVANCE = 0.6;
const CHIP_PAD = 8;
/** The space between the name and the chip below it. */
const CHIP_GAP = 6;
/** The round corners of connections, as on the canvas (React Flow's borderRadius). */
const EDGE_RADIUS = 18;
/** Rendered at this share of the editor's size (14 px titles); wider diagrams scroll. */
export const DIAGRAM_SCALE = 0.62;
/** Corridors of connections that go around boxes keep this distance from them. */
const GAP = 24;

interface Box {
  node: ExampleNode;
  x: number;
  y: number;
  height: number;
  title: string[];
  lines: string[];
}

/** The size of a number for people: `1234567` → `1,234,567` (`.` for German). */
export function formatCount(value: number, lang: 'en' | 'de'): string {
  return value.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US');
}

/** A shape without the batch dimension, e.g. `32 × 28 × 28`. */
export function formatShape(shape: number[]): string {
  return shape.join(' × ');
}

/**
 * What flows out of a node, as the editor shows it: a shape, a kernel, a model (into an
 * ensemble: `feedsEnsemble`) or the classes of a classifier.
 */
export function outputText(
  node: ExampleNode,
  labels: DiagramLabels,
  feedsEnsemble: boolean
): string {
  if (node.output_kind === 'kernel') {
    return labels.kernel;
  }
  if (node.output_kind === 'estimator' && feedsEnsemble) {
    return labels.model;
  }
  return node.output_shape ? formatShape(node.output_shape) : labels.classes;
}

/**
 * Splits a long type name at its capitals (`HistGradientBoostingClassifier` → 3 lines), so
 * that it fits next to the brick (`ExpSineSquared`, 14 characters, is the widest that does).
 */
export function titleLines(type: string, maxChars = 14): string[] {
  if (type.length <= maxChars) {
    return [type];
  }
  const words = type.match(/[A-Z][a-z0-9]*|[a-z0-9]+|[A-Z]+(?![a-z])/g) ?? [type];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (current && (current + word).length > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current += word;
    }
  }
  lines.push(current);
  return lines;
}

function escapeXml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function boxes(example: ExampleData, labels: DiagramLabels): Box[] {
  const sources = new Set(example.edges.map((edge) => edge.source));
  return example.nodes.map((node) => {
    const title = titleLines(node.type);
    const lines = [outputText(node, labels, sources.has(node.id))];
    if (node.num_params) {
      lines.push(
        node.output_kind === 'tensor'
          ? labels.params(node.num_params)
          : labels.hyperparameters(node.num_params)
      );
    }
    const height = PAD * 2 + (title.length + lines.length) * LINE + CHIP_GAP - 4;
    return { node, x: node.position.x, y: node.position.y, height, title, lines };
  });
}

/**
 * Where a single connection leaves or enters a layer: at the same height below its top for
 * all layers (between its name and its chip), so that a row of layers is joined by straight
 * lines whatever their heights.
 */
const PORT_Y = PAD + TITLE_FONT + 7;

/** The y of the connection into `box` for its `index`th of `count` incoming connections. */
function entryY(box: Box, index: number, count: number): number {
  if (count <= 1) {
    return box.y + PORT_Y;
  }
  return box.y + box.height * (0.3 + (0.45 * index) / (count - 1));
}

/** Free horizontal corridors between `top` and `bottom` in the columns `left` to `right`. */
function laneBetween(
  all: Box[],
  from: number,
  to: number,
  left: number,
  right: number,
  nearTo: boolean
): number {
  const low = Math.min(from, to);
  const high = Math.max(from, to);
  const blocked = all
    .filter((b) => b.x < right && b.x + WIDTH > left && b.y + b.height > low && b.y < high)
    .map((b) => [b.y, b.y + b.height] as const)
    .sort((a, b) => a[0] - b[0]);
  const gaps: [number, number][] = [];
  let cursor = low;
  for (const [top, bottom] of blocked) {
    if (top > cursor) {
      gaps.push([cursor, top]);
    }
    cursor = Math.max(cursor, bottom);
  }
  if (high > cursor) {
    gaps.push([cursor, high]);
  }
  const usable = gaps.filter(([a, b]) => b - a >= GAP);
  if (!usable.length) {
    return (low + high) / 2;
  }
  // The corridor next to the target, so that a connection runs along its row.
  const pick = to > from === nearTo ? usable[usable.length - 1] : usable[0];
  return (pick[0] + pick[1]) / 2;
}

/** A number for the SVG: at most one decimal. */
function fmt(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * A path through `points` (each segment horizontal or vertical) with its corners rounded,
 * each by at most `radius` and half of the shorter segment next to it.
 */
export function roundedPath(points: [number, number][], radius = EDGE_RADIUS): string {
  const at = points.filter(
    ([x, y], index) => index === 0 || x !== points[index - 1][0] || y !== points[index - 1][1]
  );
  let d = `M${fmt(at[0][0])} ${fmt(at[0][1])}`;
  for (let index = 1; index < at.length - 1; index++) {
    const [px, py] = at[index - 1];
    const [x, y] = at[index];
    const [nx, ny] = at[index + 1];
    const r = Math.min(radius, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2);
    const inX = x - Math.sign(x - px) * r;
    const inY = y - Math.sign(y - py) * r;
    const outX = x + Math.sign(nx - x) * r;
    const outY = y + Math.sign(ny - y) * r;
    d += `L${fmt(inX)} ${fmt(inY)}Q${fmt(x)} ${fmt(y)} ${fmt(outX)} ${fmt(outY)}`;
  }
  const [lx, ly] = at[at.length - 1];
  return `${d}L${fmt(lx)} ${fmt(ly)}`;
}

function edgePath(
  source: Box,
  target: Box,
  y1: number,
  y2: number,
  all: Box[],
  lanes: Map<number, number>
): { d: string; points: [number, number][] } {
  const x1 = source.x + WIDTH;
  const x2 = target.x;
  const between = all.filter(
    (b) =>
      b !== source &&
      b !== target &&
      b.x < x2 &&
      b.x + WIDTH > x1 &&
      b.y < Math.max(y1, y2) + 4 &&
      b.y + b.height > Math.min(y1, y2) - 4
  );
  if (x2 - x1 >= GAP * 2 && !between.length) {
    // Forward and free: a step halfway between the two, as on the canvas.
    const middle = (x1 + x2) / 2;
    const points: [number, number][] =
      Math.abs(y2 - y1) < 1
        ? [
            [x1, y1],
            [x2, y2],
          ]
        : [
            [x1, y1],
            [middle, y1],
            [middle, y2],
            [x2, y2],
          ];
    return { d: roundedPath(points), points };
  }
  // Around the boxes: out to the right, along a free corridor, in from the left.
  let lane: number;
  if (x2 - x1 >= GAP * 2) {
    // Forward along a row that has boxes in between (a skip connection): above both rows.
    lane = Math.min(source.y, target.y) - GAP / 2;
  } else {
    lane = laneBetween(all, y1, y2, Math.min(x1, x2) - GAP, Math.max(x1, x2) + GAP, true);
    if (Math.abs(y2 - y1) < 4) {
      lane = Math.max(source.y + source.height, target.y + target.height) + GAP / 2;
    }
  }
  const key = Math.round(lane);
  const used = lanes.get(key) ?? 0;
  lanes.set(key, used + 1);
  lane += used * 8;
  const out = x1 + GAP / 2 + used * 6;
  const into = x2 - GAP / 2 - used * 6;
  const points: [number, number][] = [
    [x1, y1],
    [out, y1],
    [out, lane],
    [into, lane],
    [into, y2],
    [x2, y2],
  ];
  return { d: roundedPath(points), points };
}

/**
 * The SVG of an example. `title` and `description` name it for screen readers (the layer
 * table next to it has the same facts).
 */
export function diagramSvg(
  example: ExampleData,
  labels: DiagramLabels,
  title: string,
  description: string,
  idPrefix = 'diagram'
): { svg: string; width: number; height: number } {
  const all = boxes(example, labels);
  const byId = new Map(all.map((box) => [box.node.id, box]));
  const incoming = new Map<string, ExampleEdge[]>();
  for (const edge of example.edges) {
    incoming.set(edge.target, [...(incoming.get(edge.target) ?? []), edge]);
  }
  // Data first, then kernels; from top to bottom, as the sources are.
  for (const list of incoming.values()) {
    const rank = (edge: ExampleEdge) => (edge.kind === 'kernel' ? 1 : 0);
    list.sort(
      (a, b) =>
        rank(a) - rank(b) ||
        byId.get(a.source)!.y - byId.get(b.source)!.y ||
        byId.get(a.source)!.x - byId.get(b.source)!.x
    );
  }
  const lanes = new Map<number, number>();
  const paths: string[] = [];
  const xs: number[] = [];
  const ys: number[] = [];
  for (const box of all) {
    xs.push(box.x, box.x + WIDTH);
    ys.push(box.y, box.y + box.height);
  }
  for (const edge of example.edges) {
    const source = byId.get(edge.source)!;
    const target = byId.get(edge.target)!;
    const list = incoming.get(edge.target)!;
    const y1 = source.y + PORT_Y;
    const y2 = entryY(target, list.indexOf(edge), list.length);
    const { d, points } = edgePath(source, target, y1, y2, all, lanes);
    for (const [x, y] of points) {
      xs.push(x);
      ys.push(y);
    }
    paths.push(`<path class="edge ${edge.kind}" d="${d}" marker-end="url(#${idPrefix}-arrow)"/>`);
  }
  const margin = 12;
  const minX = Math.min(...xs) - margin;
  const minY = Math.min(...ys) - margin;
  const width = Math.max(...xs) + margin - minX;
  const height = Math.max(...ys) + margin - minY;

  const nodes = all.map((box) => {
    const cat = box.node.category.toLowerCase().replace(/[^a-z]+/g, '-');
    const parts: string[] = [
      `<rect class="box" x="${box.x}" y="${box.y}" width="${WIDTH}" height="${box.height}" rx="${RADIUS}"/>`,
    ];
    let y = box.y + PAD + TITLE_FONT - 2;
    // The brick, centred on the first line of the name; a diamond for kernels (as their ports).
    const markY = y - TITLE_FONT * 0.36 - MARK.height / 2;
    if (box.node.output_kind === 'kernel') {
      const size = MARK.height * 0.8;
      const cx = box.x + MARK.x + MARK.width / 2;
      const cy = markY + MARK.height / 2;
      parts.push(
        `<rect class="brick" x="${fmt(cx - size / 2)}" y="${fmt(cy - size / 2)}" width="${fmt(size)}" height="${fmt(size)}" rx="1.5" transform="rotate(45 ${fmt(cx)} ${fmt(cy)})"/>`
      );
    } else {
      parts.push(
        `<rect class="brick" x="${box.x + MARK.x}" y="${fmt(markY)}" width="${MARK.width}" height="${MARK.height}" rx="4"/>`
      );
    }
    for (const line of box.title) {
      parts.push(
        `<text class="title" x="${box.x + TEXT_X}" y="${y}" font-size="${TITLE_FONT}">${escapeXml(line)}</text>`
      );
      y += LINE;
    }
    y += CHIP_GAP;
    for (const [index, line] of box.lines.entries()) {
      if (index === 0) {
        // The output in a chip, under the brick: its width from the monospaced face.
        const width = line.length * TEXT_FONT * MONO_ADVANCE + CHIP_PAD * 2;
        parts.push(
          `<rect class="chip" x="${box.x + MARK.x}" y="${y - 19}" width="${fmt(width)}" height="26" rx="${CHIP_RADIUS}"/>`,
          `<text class="shape" x="${box.x + MARK.x + CHIP_PAD}" y="${y}" font-size="${TEXT_FONT}">${escapeXml(line)}</text>`
        );
      } else {
        parts.push(
          `<text class="meta" x="${box.x + MARK.x}" y="${y}" font-size="${TEXT_FONT}">${escapeXml(line)}</text>`
        );
      }
      y += LINE;
    }
    return `<g class="node cat-${cat}">${parts.join('')}</g>`;
  });

  const svgWidth = Math.round(width * DIAGRAM_SCALE);
  const svgHeight = Math.round(height * DIAGRAM_SCALE);
  const svg = `<svg class="network" xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${width} ${height}" width="${svgWidth}" height="${svgHeight}" role="img" aria-labelledby="${idPrefix}-title ${idPrefix}-desc"><title id="${idPrefix}-title">${escapeXml(title)}</title><desc id="${idPrefix}-desc">${escapeXml(description)}</desc><defs><marker id="${idPrefix}-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path class="arrow" d="M0 0L10 5L0 10z"/></marker></defs>${paths.join('')}${nodes.join('')}</svg>`;
  return { svg, width: svgWidth, height: svgHeight };
}

/** A text version of the graph for the diagram's description: "Input (784) → Linear (256) → …". */
export function describeGraph(example: ExampleData, labels: DiagramLabels): string {
  return boxes(example, labels)
    .map((box) => `${box.node.type} (${box.lines[0]})`)
    .join(example.edges.length === example.nodes.length - 1 ? ' → ' : ', ');
}
