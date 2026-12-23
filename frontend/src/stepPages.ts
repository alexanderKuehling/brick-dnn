/**
 * The pages of the way (Data · Network · Results), each a chunk of its own (`lazyPage`). A
 * step change waits for the page it leads to (components/flow/pageTransition.ts): otherwise
 * the first visit of a page would slide in empty and its content appear afterwards.
 */
import { lazyPage } from './lazyPage';

export const BuilderPage = lazyPage(() => import('./builder/BuilderPage'), 'BuilderPage');
export const DataPage = lazyPage(() => import('./data/DataPage'), 'DataPage');
export const RunsPage = lazyPage(() => import('./experiments/RunsPage'), 'RunsPage');
export const RunPage = lazyPage(() => import('./experiments/RunPage'), 'RunPage');

const STEP_PAGES: [RegExp, { preload: () => Promise<void> }][] = [
  [/^\/app\/?$/, BuilderPage],
  [/^\/data(\/(?!labels\/)|$)/, DataPage],
  [/^\/runs\/?$/, RunsPage],
  [/^\/runs\/[^/]+\/?$/, RunPage],
];

/** How long a step change waits for its page at most; then it starts without it. */
export const PAGE_WAIT_MS = 400;

const ready = new Set<RegExp>();

/** Loads the page at `pathname`; null if it is there already or not a page of the way. */
export function loadStepPage(pathname: string): Promise<void> | null {
  const found = STEP_PAGES.find(([pattern]) => pattern.test(pathname));
  if (!found || ready.has(found[0])) {
    return null;
  }
  const loaded = found[1].preload().then(
    () => {
      ready.add(found[0]);
    },
    // Offline or gone after a deploy: the navigation shows what happens (main.tsx reloads).
    () => undefined
  );
  return Promise.race([
    loaded,
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, PAGE_WAIT_MS);
    }),
  ]);
}
