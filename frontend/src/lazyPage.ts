import { lazy, type ComponentType } from 'react';

/**
 * A page loaded on first use (`React.lazy` for a named export): `lazyPage(() =>
 * import('./data/DataPage'), 'DataPage')`. App.tsx shows its routes in one `<Suspense>`.
 */
export function lazyPage<M, K extends keyof M>(
  load: () => Promise<M>,
  name: K
): M[K] extends ComponentType<infer P> ? ComponentType<P> : never {
  return lazy(() =>
    load().then((module) => ({ default: module[name] as ComponentType<object> }))
  ) as never;
}
