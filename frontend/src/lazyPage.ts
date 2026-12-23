import { lazy, type ComponentType } from 'react';

/**
 * A page loaded on first use (`React.lazy` for a named export): `lazyPage(() =>
 * import('./data/DataPage'), 'DataPage')`. App.tsx shows its routes in one `<Suspense>`.
 *
 * After a deploy, an open page can ask for a chunk that is gone. main.tsx then reloads the
 * page (`vite:preloadError` with `preventDefault`), and Vite resolves the import with
 * `undefined` instead of failing. The page keeps waiting for the reload instead of failing
 * with "Cannot read properties of undefined".
 */
export function lazyPage<M, K extends keyof M>(
  load: () => Promise<M>,
  name: K
): M[K] extends ComponentType<infer P> ? ComponentType<P> : never {
  return lazy(() =>
    load().then((module) =>
      module ? { default: module[name] as ComponentType<object> } : new Promise<never>(() => {})
    )
  ) as never;
}
