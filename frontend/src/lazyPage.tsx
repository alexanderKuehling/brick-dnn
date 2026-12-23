import { lazy, useState, type ComponentType } from 'react';

/** A page of its own chunk: `preload` fetches it before it is shown. */
export type LazyPage<P extends object> = ComponentType<P> & { preload: () => Promise<void> };

/**
 * A page loaded on first use (`React.lazy` for a named export): `lazyPage(() =>
 * import('./data/DataPage'), 'DataPage')`. App.tsx shows its routes in one `<Suspense>`.
 *
 * A page that was preloaded renders right away, without the Suspense fallback: React shows
 * what follows a fallback only 300 ms later, so a step change would slide in an empty page
 * (components/flow/pageTransition.ts).
 *
 * After a deploy, an open page can ask for a chunk that is gone. main.tsx then reloads the
 * page (`vite:preloadError` with `preventDefault`), and Vite resolves the import with
 * `undefined` instead of failing. The page keeps waiting for the reload instead of failing
 * with "Cannot read properties of undefined".
 */
export function lazyPage<M, K extends keyof M>(
  load: () => Promise<M>,
  name: K
): M[K] extends ComponentType<infer P extends object> ? LazyPage<P> : never {
  let loaded: ComponentType<object> | null = null;
  const fetchPage = () =>
    load().then((module) => {
      if (!module) {
        return new Promise<never>(() => {});
      }
      loaded = module[name] as ComponentType<object>;
      return { default: loaded };
    });
  const Waiting = lazy(fetchPage);
  function Page(props: object) {
    // Chosen once per mount, so that a page never remounts when its chunk arrives.
    const [Content] = useState<ComponentType<object>>(() => loaded ?? Waiting);
    return <Content {...props} />;
  }
  Page.preload = () => (loaded ? Promise.resolve() : fetchPage().then(() => undefined));
  return Page as never;
}
