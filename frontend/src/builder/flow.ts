import { useMemo } from 'react';
import { MarkerType, type Edge, type Node } from '@xyflow/react';
import type { MantineTheme } from '@mantine/core';
import type { LayerSpec } from '@/api/types';
import { i18n } from '@/i18n';
import { categoryColor } from '@/theme';
import { edgeId, type LayerFlowNode, type LayerNodeData } from './graph';
import { inputSlots, isFeatureEdge, outputKind, slotFor } from './kinds';
import { LayerNode, VerticalLayerNode } from './LayerNode';
import { FlowEdge } from './MotionEdge';
import { PhoneEdge } from './PhoneEdge';
import classes from './Flow.module.css';

/** The builder and read-only views (share links) draw layers and connections alike. */
export const nodeTypes = { layer: LayerNode, vertical: VerticalLayerNode };

/**
 * The connections of the editor: smoothstep with soft bends (in place of React Flow's own, so
 * that a new one draws itself and data can flow along it: MotionEdge.tsx), and on phones the
 * lines and brackets of the phone layout (phoneLayout.ts).
 */
export const edgeTypes = { smoothstep: FlowEdge, phone: PhoneEdge };

/**
 * Connections keep the right angles of the rows (smoothstep), with soft bends instead of
 * circuit-diagram corners, and a small arrow in the colour of the line
 * (docs/design/design-concept.md, 6.3; the line itself is styled in global.css).
 */
export const EDGE_DEFAULTS = {
  type: 'smoothstep',
  pathOptions: { borderRadius: 18 },
  markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: 'var(--bd-edge)' },
} as const;

/** The arrow of connections that carry a kernel, in the colour of the kernels. */
const KERNEL_MARKER = {
  type: MarkerType.ArrowClosed,
  width: 14,
  height: 14,
  color: 'var(--mantine-color-pink-5)',
} as const;

/** The arrow of connections that carry a classical model into an ensemble. */
const ESTIMATOR_MARKER = {
  type: MarkerType.ArrowClosed,
  width: 14,
  height: 14,
  color: 'var(--mantine-color-grape-6)',
} as const;

/** How connections that carry something else than data look: class and arrow. */
const EDGE_LOOKS = {
  kernel: { className: classes.kernelEdge, markerEnd: KERNEL_MARKER },
  estimator: { className: classes.estimatorEdge, markerEnd: ESTIMATOR_MARKER },
} as const;

/** The arrow of the boundary of a hybrid network: the features into a classical model. */
const FEATURES_MARKER = {
  type: MarkerType.ArrowClosed,
  width: 14,
  height: 14,
  color: 'var(--mantine-color-teal-6)',
} as const;

/** The boundary of a hybrid network: neural layers hand their features to a classical model. */
const FEATURES_LOOK = {
  className: classes.featuresEdge,
  markerEnd: FEATURES_MARKER,
  get label() {
    return i18n.t('builder.node.featuresEdge');
  },
} as const;

export function makeEdge(source: string, target: string): Edge {
  return { id: edgeId(source, target), source, target, ...EDGE_DEFAULTS };
}

export function withEdgeStyle(edges: Edge[]): Edge[] {
  return edges.map((edge) => ({ ...edge, ...EDGE_DEFAULTS }));
}

/**
 * Edges as the canvas draws them: a connection into a brick with several inputs (a Gaussian
 * process: features and kernel) ends at the handle of the input that takes what its source
 * puts out; kernel connections are dashed, connections that carry a classical model into an
 * ensemble dotted, and the features from the last neural layer into a classical model (the
 * boundary of a hybrid network) teal and labelled. The graph document has no handles; they
 * follow from the bricks (see
 * kinds.ts). Unchanged edges keep their identity.
 */
export function decorateEdges(
  edges: Edge[],
  typeOf: (id: string) => string | undefined,
  specs: Record<string, LayerSpec>
): Edge[] {
  return edges.map((edge) => {
    const source = specs[typeOf(edge.source) ?? ''];
    const target = specs[typeOf(edge.target) ?? ''];
    const kind = outputKind(source);
    const slots = inputSlots(target);
    const handle = slots.length > 1 ? (slotFor(slots, kind) ?? slots[0]).name : undefined;
    const look = isFeatureEdge(source, target)
      ? FEATURES_LOOK
      : kind === 'tensor'
        ? null
        : EDGE_LOOKS[kind];
    const label = look && 'label' in look ? look.label : undefined;
    if (
      (edge.targetHandle ?? undefined) === handle &&
      (edge.className ?? undefined) === look?.className &&
      (edge.label ?? undefined) === label
    ) {
      return edge;
    }
    return {
      ...edge,
      targetHandle: handle,
      className: look?.className,
      markerEnd: look?.markerEnd ?? EDGE_DEFAULTS.markerEnd,
      label,
    };
  });
}

/** `decorateEdges` for a canvas; only recomputed when the edges or the layer types change. */
export function useDecoratedEdges(
  edges: Edge[],
  nodes: LayerFlowNode[],
  specs: Record<string, LayerSpec>
): Edge[] {
  // Moving layers changes `nodes` all the time, their types rarely.
  const typesKey = JSON.stringify(nodes.map((node) => [node.id, node.data.type]));
  return useMemo(() => {
    const types = new Map(JSON.parse(typesKey) as [string, string][]);
    return decorateEdges(edges, (id) => types.get(id), specs);
  }, [edges, typesKey, specs]);
}

/**
 * From this many layers on, the canvas draws them with the first level of depth instead of
 * the second (docs/design/design-concept.md, 7.5): big networks stay smooth to drag and zoom.
 */
export const CROWDED_NODES = 150;

/**
 * The layers in the minimap have the radius of their cards (14, in units of the canvas): at
 * the minimap's scale, small bricks with corners of about 3 px.
 */
export const MINIMAP_NODE_RADIUS = 14;

/** Colours layers in the minimap by category, like on the canvas. */
export function miniMapColor(theme: MantineTheme, specs: Record<string, LayerSpec>) {
  return (node: Node) =>
    theme.colors[categoryColor(specs[(node.data as LayerNodeData).type]?.category)]?.[6] ??
    theme.colors.gray[6];
}
