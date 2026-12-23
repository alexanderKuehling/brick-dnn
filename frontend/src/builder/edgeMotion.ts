/**
 * Motion on the canvas (docs/design/design-concept.md 7.3 and 7.5): what the layers and
 * connections need to know that is not part of the network.
 *
 * - Connections someone has just made draw themselves, from the source to the target
 *   (`markDrawn`, read by the connection when it appears within a second).
 * - Layers someone has just added settle into place (`markAdded`).
 * - While the canvas is panned, zoomed or a layer dragged, the dots of the data flow stand
 *   still (`setCanvasMoving`, `onCanvasMoving`): nothing else moves while the hand does.
 */
import { DURATION, FLOW_DOT_MS } from '@/motion';

/** At most this many connections show the data flowing at a time (design concept 7.3). */
export const MAX_FLOWING = 12;

/** How long a dot takes along one connection. */
export const FLOW_MS = FLOW_DOT_MS;

/** Something marked counts as new for so long (it must appear on the canvas by then). */
const FRESH_MS = 1000;

const drawn = new Map<string, number>();
const added = new Map<string, number>();

function mark(into: Map<string, number>, ids: string[]): void {
  const now = Date.now();
  into.forEach((at, id) => now - at >= FRESH_MS && into.delete(id));
  ids.forEach((id) => into.set(id, now));
}

/** Whether an id was marked in the last second (so also when it appears twice in that time). */
function take(from: Map<string, number>, id: string): boolean {
  const at = from.get(id);
  return at !== undefined && Date.now() - at < FRESH_MS;
}

/** The connections (edge ids) were just made by the user: they draw themselves. */
export function markDrawn(...ids: string[]): void {
  mark(drawn, ids);
}

/** Whether the connection should draw itself (it was just made). */
export function takeDrawn(id: string): boolean {
  return take(drawn, id);
}

/** The layer (node id) was just added by the user: it settles into place. */
export function markAdded(...ids: string[]): void {
  mark(added, ids);
}

/** Whether the layer should settle into place (it was just added). */
export function takeAdded(id: string): boolean {
  return take(added, id);
}

type MovingListener = (moving: boolean) => void;
const movingListeners = new Set<MovingListener>();
let moving = false;

/** The canvas is (no longer) being panned, zoomed or a layer dragged on it. */
export function setCanvasMoving(value: boolean): void {
  if (value !== moving) {
    moving = value;
    movingListeners.forEach((listener) => listener(value));
  }
}

export function canvasMoving(): boolean {
  return moving;
}

/** Called when the canvas starts or stops moving; returns the unsubscribe function. */
export function onCanvasMoving(listener: MovingListener): () => void {
  movingListeners.add(listener);
  return () => movingListeners.delete(listener);
}

/** Whether the system asks for less motion (read when an animation would start). */
export function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** The drawing of a new connection: the line grows from its source in this time. */
export const DRAW_MS = DURATION.t3;
