import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  EdgeLabelRenderer,
  EdgeText,
  getSmoothStepPath,
  useStore,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { EASE } from '@/motion';
import {
  canvasMoving,
  DRAW_MS,
  FLOW_MS,
  onCanvasMoving,
  reducedMotion,
  takeDrawn,
} from './edgeMotion';
import classes from './Flow.module.css';

/** What the canvas tells a connection beyond the network (BuilderPage, phoneLayout.ts). */
export interface MotionEdgeData extends Record<string, unknown> {
  /** Data flows along it now (the tour's step, a running training): a dot travels along. */
  flowing?: boolean;
  /** Phones: the x of its lane, for a connection that does not join neighbours. */
  laneX?: number;
}

export type MotionFlowEdge = Edge<MotionEdgeData>;

/** Points along a path for the dot's keyframes (its transform: composited, off the main thread). */
const SAMPLES = 24;

interface MotionPathProps {
  id: string;
  path: string;
  style?: CSSProperties;
  markerEnd?: string;
  label?: ReactNode;
  labelX?: number;
  labelY?: number;
  labelStyle?: CSSProperties;
  labelBgStyle?: CSSProperties;
  interactionWidth?: number;
  flowing?: boolean;
}

/**
 * A connection's path (design concept 7.3): a new one draws itself from its source to its
 * target (320 ms); while data flows along it, a dot in the accent travels its length (900 ms a
 * round) and stands still while the canvas moves. With less motion the line appears at once
 * and a flowing one is drawn in the accent instead (the same information, without movement).
 */
export function MotionPath({
  id,
  path,
  style,
  markerEnd,
  label,
  labelX,
  labelY,
  labelStyle,
  labelBgStyle,
  interactionWidth = 20,
  flowing = false,
}: MotionPathProps) {
  const pathRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<HTMLDivElement>(null);
  const still = flowing && reducedMotion();
  // The dot keeps its size on the screen when the canvas is zoomed out (in steps of 10 %).
  const zoom = useStore((state) => Math.round(state.transform[2] * 10) / 10);

  // Drawn once, when the user has just made it.
  useLayoutEffect(() => {
    const element = pathRef.current;
    if (!element || !takeDrawn(id) || reducedMotion() || !element.getTotalLength) {
      return;
    }
    const length = element.getTotalLength();
    element.animate(
      [
        { strokeDasharray: `${length} ${length}`, strokeDashoffset: `${length}` },
        { strokeDasharray: `${length} ${length}`, strokeDashoffset: '0' },
      ],
      { duration: DRAW_MS, easing: EASE.out }
    );
  }, [id]);

  // The dot: keyframes of its position along the path, which the browser plays on its own.
  useEffect(() => {
    const element = pathRef.current;
    const dot = dotRef.current;
    if (!flowing || still || !element || !dot || !element.getTotalLength || !dot.animate) {
      return undefined;
    }
    const length = element.getTotalLength();
    const frames = Array.from({ length: SAMPLES + 1 }, (_, index) => {
      const point = element.getPointAtLength((length * index) / SAMPLES);
      return { transform: `translate(${point.x}px, ${point.y}px)` };
    });
    const animation = dot.animate(frames, {
      duration: FLOW_MS,
      iterations: Infinity,
      easing: 'linear',
    });
    if (canvasMoving()) {
      animation.pause();
    }
    const stop = onCanvasMoving((moving) => (moving ? animation.pause() : animation.play()));
    return () => {
      stop();
      animation.cancel();
    };
  }, [flowing, still, path]);

  return (
    <>
      <path
        ref={pathRef}
        id={id}
        d={path}
        fill="none"
        className={`react-flow__edge-path${flowing ? ` ${classes.flowing}` : ''}`}
        style={style}
        markerEnd={markerEnd}
      />
      {interactionWidth ? (
        <path
          d={path}
          fill="none"
          strokeOpacity={0}
          strokeWidth={interactionWidth}
          className="react-flow__edge-interaction"
        />
      ) : null}
      {label && labelX !== undefined && labelY !== undefined ? (
        <EdgeText
          x={labelX}
          y={labelY}
          label={label}
          labelStyle={labelStyle}
          labelBgStyle={labelBgStyle}
        />
      ) : null}
      {flowing && !still && (
        <EdgeLabelRenderer>
          <div ref={dotRef} className={classes.flowDot} aria-hidden>
            <span
              className={classes.flowDotMark}
              style={zoom < 1 ? { transform: `scale(${1 / Math.max(zoom, 0.2)})` } : undefined}
            />
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/** The canvas's connections on wider screens: smoothstep with soft bends (design concept 6.3). */
function FlowEdgeView(props: EdgeProps<MotionFlowEdge>) {
  const options = (props as { pathOptions?: { borderRadius?: number; offset?: number } })
    .pathOptions;
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX: props.sourceX,
    sourceY: props.sourceY,
    sourcePosition: props.sourcePosition,
    targetX: props.targetX,
    targetY: props.targetY,
    targetPosition: props.targetPosition,
    borderRadius: options?.borderRadius,
    offset: options?.offset,
  });
  return (
    <MotionPath
      id={props.id}
      path={path}
      style={props.style}
      markerEnd={props.markerEnd}
      label={props.label}
      labelX={labelX}
      labelY={labelY}
      labelStyle={props.labelStyle}
      labelBgStyle={props.labelBgStyle}
      interactionWidth={props.interactionWidth}
      flowing={props.data?.flowing}
    />
  );
}

export const FlowEdge = memo(FlowEdgeView);
