import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Edge } from '@xyflow/react';
import type { LayerFlowNode } from './graph';
import type { PhoneFlowEdge } from './PhoneEdge';
import { phoneLayout, type PhoneLayout } from './phoneLayout';

/**
 * The width of an element, followed as it changes (0 before it is measured). `mounted`: the
 * element is rendered (the ref is set), which may happen after the first render.
 */
export function useWidth(ref: RefObject<HTMLElement | null>, mounted = true): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return undefined;
    }
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, mounted]);
  return width;
}

export interface PhoneCanvas {
  nodes: LayerFlowNode[];
  edges: Edge[];
  /** The phone layout; null on wider screens. */
  layout: PhoneLayout | null;
}

/**
 * The canvas as a phone shows it (phoneLayout.ts): the layers one below the other, as wide as
 * the canvas, not draggable, and their connections as lines and brackets. On wider screens the
 * nodes and edges pass unchanged. Only what is drawn changes: the network keeps its layout.
 */
export function usePhoneCanvas(
  phone: boolean,
  nodes: LayerFlowNode[],
  edges: Edge[],
  width: number
): PhoneCanvas {
  // Recomputed when the structure, a layer's height or the width changes, not on selection.
  const shapeKey = phone
    ? JSON.stringify([
        nodes.map((node) => [node.id, node.measured?.height ?? null]),
        edges.map((edge) => [edge.id, edge.source, edge.target]),
        width,
      ])
    : '';
  const layout = useMemo(() => {
    if (!phone) {
      return null;
    }
    const [sizes, links, canvasWidth] = JSON.parse(shapeKey) as [
      [string, number | null][],
      [string, string, string][],
      number,
    ];
    return phoneLayout(
      sizes.map(([id, height]) => ({ id, measured: { height: height ?? undefined } })),
      links.map(([id, source, target]) => ({ id, source, target })),
      canvasWidth
    );
  }, [phone, shapeKey]);

  const nodeCache = useRef(new WeakMap<LayerFlowNode, LayerFlowNode>());
  const phoneNodes = useMemo(() => {
    if (!layout) {
      return nodes;
    }
    return nodes.map((node) => {
      const position = layout.positions.get(node.id) ?? node.position;
      const cached = nodeCache.current.get(node);
      if (
        cached &&
        cached.position.x === position.x &&
        cached.position.y === position.y &&
        cached.style?.width === layout.nodeWidth
      ) {
        return cached;
      }
      const shown = {
        ...node,
        // Drawn by VerticalLayerNode (flow.ts); the network's own nodes stay 'layer'.
        type: 'vertical',
        position,
        draggable: false,
        style: { ...node.style, width: layout.nodeWidth },
      } as unknown as LayerFlowNode;
      nodeCache.current.set(node, shown);
      return shown;
    });
  }, [nodes, layout]);

  const edgeCache = useRef(new WeakMap<Edge, Edge>());
  const phoneEdges = useMemo(() => {
    if (!layout) {
      return edges;
    }
    return edges.map((edge) => {
      const lane = layout.lanes.get(edge.id);
      const laneX = lane === undefined ? undefined : layout.laneX(lane);
      const cached = edgeCache.current.get(edge) as PhoneFlowEdge | undefined;
      if (cached && cached.data?.laneX === laneX) {
        return cached;
      }
      const shown: PhoneFlowEdge = {
        ...(edge as PhoneFlowEdge),
        type: 'phone',
        data: { ...edge.data, laneX },
        // A line to the next layer needs no arrow: it always points down.
        markerEnd: laneX === undefined ? undefined : edge.markerEnd,
      };
      edgeCache.current.set(edge, shown);
      return shown;
    });
  }, [edges, layout]);

  return { nodes: phoneNodes, edges: phoneEdges, layout };
}
