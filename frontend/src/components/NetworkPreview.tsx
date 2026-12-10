/**
 * A small picture of a network for its card on „My networks“ (design concept 5.3): its layers
 * as little raised tiles with the brick of their category, in the order data flows through
 * them, row by row, joined where one feeds the next. At most 24 layers (four rows of six);
 * a bigger network shows its first rows. It is decoration: the card names the network and
 * counts its layers in words.
 */
import { useMemo } from 'react';
import type { GraphDocument, LayerCatalog } from '@/api';
import { categoryColor } from '@/theme';
import classes from './NetworkPreview.module.css';

/** At most this many layers are drawn. */
export const PREVIEW_LAYERS = 24;

const TILE_W = 40;
const TILE_H = 14;
const GAP_X = 14;
const GAP_Y = 16;
const PAD = 12;

/** The ids of the layers in the order data reaches them (inputs first, stable otherwise). */
export function flowOrder(graph: Pick<GraphDocument, 'nodes' | 'edges'>): string[] {
  const ids = graph.nodes.map((node) => node.id);
  const known = new Set(ids);
  const incoming = new Map(ids.map((id) => [id, 0]));
  const next = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const edge of graph.edges) {
    if (known.has(edge.source) && known.has(edge.target) && edge.source !== edge.target) {
      incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
      next.get(edge.source)?.push(edge.target);
    }
  }
  const order: string[] = [];
  const placed = new Set<string>();
  // Kahn's algorithm, always taking the earliest ready layer of the document.
  for (;;) {
    const ready = ids.find((id) => !placed.has(id) && (incoming.get(id) ?? 0) === 0);
    if (ready === undefined) {
      break;
    }
    placed.add(ready);
    order.push(ready);
    for (const target of next.get(ready) ?? []) {
      incoming.set(target, (incoming.get(target) ?? 0) - 1);
    }
  }
  // A cycle (an invalid network) keeps the rest in the document's order.
  return [...order, ...ids.filter((id) => !placed.has(id))];
}

/** Columns per row: four up to twelve layers, six for more. */
function columnsFor(count: number): number {
  return count <= 12 ? Math.max(1, Math.min(4, count)) : 6;
}

interface Tile {
  id: string;
  x: number;
  y: number;
  color: string;
}

export function previewLayout(
  graph: Pick<GraphDocument, 'nodes' | 'edges'>,
  categories: Record<string, string | undefined> = {}
): { tiles: Tile[]; links: [Tile, Tile][]; width: number; height: number } {
  const types = new Map(graph.nodes.map((node) => [node.id, node.type]));
  const order = flowOrder(graph).slice(0, PREVIEW_LAYERS);
  const columns = columnsFor(order.length);
  const rows = Math.max(1, Math.ceil(order.length / columns));
  const tiles = order.map((id, index) => ({
    id,
    x: PAD + (index % columns) * (TILE_W + GAP_X),
    y: PAD + Math.floor(index / columns) * (TILE_H + GAP_Y),
    color: categoryColor(categories[types.get(id) ?? '']),
  }));
  const at = new Map(tiles.map((tile, index) => [tile.id, index]));
  const joined = new Set(graph.edges.map((edge) => `${edge.source}>${edge.target}`));
  // A line joins neighbours in a row where the first feeds the second.
  const links: [Tile, Tile][] = [];
  tiles.forEach((tile, index) => {
    const following = tiles[index + 1];
    if (
      following &&
      following.y === tile.y &&
      joined.has(`${tile.id}>${following.id}`) &&
      at.has(following.id)
    ) {
      links.push([tile, following]);
    }
  });
  return {
    tiles,
    links,
    width: PAD * 2 + columns * TILE_W + (columns - 1) * GAP_X,
    height: PAD * 2 + rows * TILE_H + (rows - 1) * GAP_Y,
  };
}

/** The category of every layer type the catalogue knows (`Conv2d` → `Convolution`). */
export function layerCategories(catalog: LayerCatalog | null): Record<string, string> {
  return Object.fromEntries((catalog?.layers ?? []).map((spec) => [spec.type, spec.category]));
}

export interface NetworkPreviewProps {
  graph: Pick<GraphDocument, 'nodes' | 'edges'>;
  /** Layer type → category, for the colour of each brick; unknown types are gray. */
  categories?: Record<string, string | undefined>;
  className?: string;
}

export function NetworkPreview({ graph, categories, className }: NetworkPreviewProps) {
  const { tiles, links, width, height } = useMemo(
    () => previewLayout(graph, categories),
    [graph, categories]
  );
  return (
    <div className={className ? `${classes.root} ${className}` : classes.root} aria-hidden>
      {tiles.length > 0 && (
        <svg
          className={classes.svg}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="xMidYMid meet"
          focusable="false"
          data-layers={tiles.length}
        >
          {links.map(([from, to]) => (
            <path
              key={`${from.id}>${to.id}`}
              className={classes.link}
              d={`M${from.x + TILE_W} ${from.y + TILE_H / 2}H${to.x}`}
            />
          ))}
          {tiles.map((tile) => (
            <g key={tile.id} transform={`translate(${tile.x} ${tile.y})`}>
              <rect className={classes.tile} width={TILE_W} height={TILE_H} rx={4.5} />
              <rect
                className={classes.brick}
                x={5}
                y={4.5}
                width={8}
                height={5}
                rx={1.5}
                style={{ fill: `var(--mantine-color-${tile.color}-6)` }}
              />
            </g>
          ))}
        </svg>
      )}
    </div>
  );
}
