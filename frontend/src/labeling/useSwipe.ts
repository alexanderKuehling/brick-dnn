import { useRef, type TouchEvent } from 'react';

/** How far a finger moves sideways before it counts as a swipe. */
export const SWIPE_DISTANCE = 56;
/** The edges of the screen belong to the browser (back and forward on iPhones). */
const EDGE = 24;

interface Start {
  x: number;
  y: number;
}

/**
 * Swiping through items on phones: to the left the next one, to the right the previous one. The
 * element follows the finger a little. Scrolling, zooming with two fingers and swipes from the
 * edge of the screen stay the browser's; the buttons do the same without a gesture.
 */
export function useSwipe(onNext: () => void, onPrevious: () => void) {
  const start = useRef<Start | null>(null);

  const release = (element: HTMLElement) => {
    start.current = null;
    element.style.transform = '';
  };
  const moved = (event: TouchEvent<HTMLElement>): number => {
    const touch = event.changedTouches[0];
    if (!start.current || !touch) {
      return 0;
    }
    const dx = touch.clientX - start.current.x;
    const dy = touch.clientY - start.current.y;
    return Math.abs(dx) > 1.5 * Math.abs(dy) ? dx : 0;
  };

  return {
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      const touch = event.touches[0];
      const zoomed = (window.visualViewport?.scale ?? 1) > 1.01;
      const atEdge = touch.clientX < EDGE || touch.clientX > window.innerWidth - EDGE;
      if (event.touches.length > 1 || zoomed || atEdge) {
        release(event.currentTarget);
        return;
      }
      start.current = { x: touch.clientX, y: touch.clientY };
    },
    onTouchMove: (event: TouchEvent<HTMLElement>) => {
      const dx = moved(event);
      event.currentTarget.style.transform = dx ? `translateX(${Math.round(dx / 3)}px)` : '';
    },
    onTouchEnd: (event: TouchEvent<HTMLElement>) => {
      const dx = moved(event);
      release(event.currentTarget);
      if (dx <= -SWIPE_DISTANCE) {
        onNext();
      } else if (dx >= SWIPE_DISTANCE) {
        onPrevious();
      }
    },
    onTouchCancel: (event: TouchEvent<HTMLElement>) => release(event.currentTarget),
  };
}
