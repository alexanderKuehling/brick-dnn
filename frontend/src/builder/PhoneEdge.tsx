import { memo } from 'react';
import { useInternalNode, type Edge, type EdgeProps } from '@xyflow/react';
import { MotionPath, type MotionEdgeData } from './MotionEdge';

/** What the phone layout (phoneLayout.ts) tells a connection: `laneX`, the x of its lane. */
export type PhoneFlowEdge = Edge<MotionEdgeData, 'phone'>;

/** Radius of the bends of a bracket (the soft corners of design concept 6.3). */
const BEND = 8;

/** The middle of a layer's right side, in the canvas's units. */
function rightSide(node: ReturnType<typeof useInternalNode>): { x: number; y: number } | null {
  if (!node) {
    return null;
  }
  const { x, y } = node.internals.positionAbsolute;
  return { x: x + (node.measured.width ?? 0), y: y + (node.measured.height ?? 0) / 2 };
}

/**
 * A connection in the phone layout: a straight line down to the next layer, or a bracket in
 * its lane on the right that ends with the arrow at the target's right side.
 */
function PhoneEdgeView({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  style,
  markerEnd,
  label,
  labelStyle,
  labelBgStyle,
  interactionWidth,
}: EdgeProps<PhoneFlowEdge>) {
  const from = rightSide(useInternalNode(source));
  const to = rightSide(useInternalNode(target));
  const laneX = data?.laneX;
  if (laneX === undefined || !from || !to) {
    return (
      <MotionPath
        id={id}
        path={`M ${sourceX},${sourceY} L ${targetX},${targetY}`}
        style={style}
        label={label}
        labelX={sourceX + 12}
        labelY={(sourceY + targetY) / 2}
        labelStyle={labelStyle}
        labelBgStyle={labelBgStyle}
        interactionWidth={interactionWidth}
        flowing={data?.flowing}
      />
    );
  }
  const down = to.y >= from.y ? 1 : -1;
  const bend = Math.min(BEND, Math.abs(to.y - from.y) / 2, (laneX - from.x) / 2);
  const path = [
    `M ${from.x},${from.y}`,
    `H ${laneX - bend}`,
    `Q ${laneX},${from.y} ${laneX},${from.y + down * bend}`,
    `V ${to.y - down * bend}`,
    `Q ${laneX},${to.y} ${laneX - bend},${to.y}`,
    `H ${to.x + 1}`,
  ].join(' ');
  return (
    <MotionPath
      id={id}
      path={path}
      style={style}
      markerEnd={markerEnd}
      label={label}
      labelX={laneX}
      labelY={(from.y + to.y) / 2}
      labelStyle={labelStyle}
      labelBgStyle={labelBgStyle}
      interactionWidth={interactionWidth}
      flowing={data?.flowing}
    />
  );
}

export const PhoneEdge = memo(PhoneEdgeView);
