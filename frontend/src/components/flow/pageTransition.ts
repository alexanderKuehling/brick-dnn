/**
 * Changing the step of the way (Data · Network · Training · Results) with a view transition
 * (design concept 7.2): the old page fades out 12 px against the direction of the way, the new
 * one comes 12 px from the direction of the way, and the marker of the step bar glides to the
 * new step (it lives in the header, which stays). global.css has the animations.
 *
 * The app uses `BrowserRouter`, whose `<Link viewTransition>` is ignored (React Router starts
 * view transitions only in its data routers), so the step links start the transition
 * themselves, as React Router would: `document.startViewTransition` around a synchronous
 * navigation. Browsers without view transitions navigate as before; the new page then only
 * fades in (`usePageEntrance`). With less motion asked for, nothing moves.
 */
import { useLayoutEffect, type MouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { resolvePath, useLocation, useNavigate, type To } from 'react-router-dom';
import { DURATION, EASE } from '@/motion';
import { loadStepPage } from '@/stepPages';

/** Where the way goes: to a later step ("forward") or back. Read by global.css. */
const DIRECTION = 'data-flow-direction';

type Direction = 'forward' | 'back';

/** A step change without view transitions: the next page fades in (see usePageEntrance). */
let pendingEntrance: Direction | null = null;

/** Counts the step changes, so that one that waited for its page knows whether it is the last. */
let latestChange = 0;

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function supportsViewTransitions(): boolean {
  return typeof document !== 'undefined' && typeof document.startViewTransition === 'function';
}

const plainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * The click handler of a step link: after `before` (which may take the click, e.g. the
 * editor opening its training panel), it navigates to `to` inside a view transition.
 */
export function useStepNavigation() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  return (to: To, state: unknown, direction: Direction, before?: (event: MouseEvent) => void) =>
    (event: MouseEvent) => {
      before?.(event);
      if (event.defaultPrevented || !plainClick(event) || reducedMotion()) {
        return;
      }
      // The step of the page that is open: the page stays, nothing comes in.
      const target = resolvePath(to, pathname);
      if (target.pathname === pathname && target.search === search) {
        return;
      }
      if (!supportsViewTransitions()) {
        pendingEntrance = direction;
        return;
      }
      event.preventDefault();
      const change = () => {
        const root = document.documentElement;
        root.setAttribute(DIRECTION, direction);
        const transition = document.startViewTransition(() => {
          flushSync(() => navigate(to, { state }));
        });
        void transition.finished.finally(() => root.removeAttribute(DIRECTION));
      };
      // The first visit of a page loads its chunk: the change starts once it is there.
      const loading = loadStepPage(target.pathname);
      if (loading) {
        latestChange += 1;
        const mine = latestChange;
        // Another step clicked meanwhile wins.
        void loading.then(() => mine === latestChange && change());
      } else {
        latestChange += 1;
        change();
      }
    };
}

/**
 * Browsers without view transitions: after a step change the new page comes 12 px from the
 * direction of the way and fades in (200 ms), on the main region `id`.
 */
export function usePageEntrance(id: string): void {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    const direction = pendingEntrance;
    pendingEntrance = null;
    const main = document.getElementById(id);
    if (!direction || !main || typeof main.animate !== 'function') {
      return;
    }
    const from = direction === 'forward' ? 12 : -12;
    main.animate(
      [
        { opacity: 0, transform: `translateX(${from}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: DURATION.t2, easing: EASE.out }
    );
  }, [id, pathname]);
}

/** Mounted once inside the router: the entrance of a new page without view transitions. */
export function PageEntrance({ id }: { id: string }): null {
  usePageEntrance(id);
  return null;
}
