/**
 * The editor on a phone (docs/design/wireframe.md 2.3, design concept 6.6): the layers one
 * below the other in the order data flows through them, each as wide as the screen. The
 * positions are only for showing: the network keeps the layout of wider screens, which is
 * what is saved.
 *
 * A connection to the next layer in the list is a short line between the two. Any other
 * connection (a skip connection, the second input of a merge, a parallel branch) runs as a
 * bracket in a lane on the right: out of the source's right side, down (or up) the lane and
 * into the target's right side. Connections whose spans overlap get lanes of their own.
 */

/** Space between the screen's edge and the layers. */
export const PHONE_MARGIN = 12;
/** Above the first layer. */
export const PHONE_TOP = 12;
/** Between two layers (the length of the line that joins them, design concept 6.6). */
export const PHONE_GAP = 16;
/** A layer before it was measured. */
export const PHONE_NODE_HEIGHT = 64;
/** Below the last layer, so that it can scroll above the islands at the bottom of the canvas. */
export const PHONE_BOTTOM = 64;
/** Room between the layers' right edge and the first lane, and between lanes. */
export const LANE_START = 10;
export const LANE_STEP = 8;
/** More lanes than this share the last one, so that the layers keep their width. */
export const MAX_LANES = 5;
/** The layers are never narrower than this (a very narrow window scrolls sideways). */
export const MIN_NODE_WIDTH = 220;

interface LayoutNode {
  id: string;
  measured?: { height?: number };
}

interface LayoutEdge {
  id: string;
  source: string;
  target: string;
}

export interface PhoneLayout {
  /** The layers top to bottom. */
  order: string[];
  /** Where each layer is (its top left corner, in the canvas's units). */
  positions: Map<string, { x: number; y: number }>;
  /** How wide every layer is. */
  nodeWidth: number;
  /** For each connection drawn as a bracket: its lane (0 nearest the layers). */
  lanes: Map<string, number>;
  /** The x of each lane. */
  laneX: (lane: number) => number;
  /** From the top of the canvas to the bottom of the last layer, with room below it. */
  height: number;
}

/**
 * The layers in the order data flows through them: a layer comes after all layers that feed
 * it, a chain stays together (a layer's output comes right after it when it can), and
 * otherwise the order of the network (which is the order they were added in).
 */
export function phoneOrder(nodes: LayoutNode[], edges: LayoutEdge[]): string[] {
  const index = new Map(nodes.map((node, at) => [node.id, at]));
  const inputs = new Map(nodes.map((node) => [node.id, 0]));
  const outputs = new Map<string, string[]>(nodes.map((node) => [node.id, []]));
  for (const edge of edges) {
    if (index.has(edge.source) && index.has(edge.target) && edge.source !== edge.target) {
      inputs.set(edge.target, (inputs.get(edge.target) ?? 0) + 1);
      outputs.get(edge.source)!.push(edge.target);
    }
  }
  const byIndex = (a: string, b: string) => index.get(a)! - index.get(b)!;
  const ready = nodes.filter((node) => inputs.get(node.id) === 0).map((node) => node.id);
  const order: string[] = [];
  const placed = new Set<string>();
  let last: string | null = null;
  while (ready.length > 0) {
    ready.sort(byIndex);
    // The chain goes on: the first output of the last layer that is ready now.
    const next: string = (last && outputs.get(last)!.find((id) => ready.includes(id))) ?? ready[0];
    ready.splice(ready.indexOf(next), 1);
    order.push(next);
    placed.add(next);
    last = next;
    for (const target of outputs.get(next)!) {
      const left = inputs.get(target)! - 1;
      inputs.set(target, left);
      if (left === 0) {
        ready.push(target);
      }
    }
  }
  // A cycle (the editor does not allow one) cannot be ordered: those layers come last.
  nodes.forEach((node) => !placed.has(node.id) && order.push(node.id));
  return order;
}

/**
 * Lanes for the connections that do not join neighbours in `order`: every connection spans
 * the rows from its source to its target, and two whose spans overlap (or touch) get
 * different lanes; the inner ones are nearer to the layers.
 */
export function bracketLanes(order: string[], edges: LayoutEdge[]): Map<string, number> {
  const row = new Map(order.map((id, at) => [id, at]));
  const spans = edges
    .filter((edge) => row.has(edge.source) && row.has(edge.target))
    .map((edge) => {
      const from = row.get(edge.source)!;
      const to = row.get(edge.target)!;
      return {
        id: edge.id,
        start: Math.min(from, to),
        end: Math.max(from, to),
        next: to === from + 1,
      };
    })
    .filter((span) => !span.next)
    // Short spans first: they take the inner lanes, the long ones go around them.
    .sort((a, b) => a.end - a.start - (b.end - b.start) || a.start - b.start);
  const lanes = new Map<string, number>();
  const taken: { start: number; end: number }[][] = [];
  for (const span of spans) {
    let lane = taken.findIndex((used) =>
      used.every((other) => span.end < other.start || span.start > other.end)
    );
    if (lane === -1) {
      lane = taken.length;
      taken.push([]);
    }
    taken[lane].push(span);
    lanes.set(span.id, Math.min(lane, MAX_LANES - 1));
  }
  return lanes;
}

/** The phone layout for a canvas `width` wide. */
export function phoneLayout(nodes: LayoutNode[], edges: LayoutEdge[], width: number): PhoneLayout {
  const order = phoneOrder(nodes, edges);
  const lanes = bracketLanes(order, edges);
  const laneCount = lanes.size === 0 ? 0 : Math.max(...lanes.values()) + 1;
  const gutter = laneCount === 0 ? 0 : LANE_START + laneCount * LANE_STEP;
  const nodeWidth = Math.max(MIN_NODE_WIDTH, Math.floor(width - 2 * PHONE_MARGIN - gutter));
  const heights = new Map(nodes.map((node) => [node.id, node.measured?.height]));
  const positions = new Map<string, { x: number; y: number }>();
  let y = PHONE_TOP;
  for (const id of order) {
    positions.set(id, { x: PHONE_MARGIN, y });
    y += (heights.get(id) ?? PHONE_NODE_HEIGHT) + PHONE_GAP;
  }
  return {
    order,
    positions,
    nodeWidth,
    lanes,
    laneX: (lane) => PHONE_MARGIN + nodeWidth + LANE_START + lane * LANE_STEP,
    height: y - PHONE_GAP + PHONE_BOTTOM,
  };
}
