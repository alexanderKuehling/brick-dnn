/**
 * The finished example runs of the guest demo (`/api/examples/runs/`, read only), for visitors
 * without an account: the step bar counts them as their results. Loaded once per page load and
 * shared by every page; a failure leaves the list empty and is tried again on the next page.
 */
import { useEffect, useState } from 'react';
import { api, type RunSummary } from '@/api';

let examples: Promise<RunSummary[]> | null = null;

export function loadExampleRuns(): Promise<RunSummary[]> {
  examples ??= Promise.resolve()
    .then(() => api.exampleRuns.list())
    .then((list) => (Array.isArray(list) ? list : []))
    .catch(() => {
      // A server without the demo, or offline: no examples, and asked again later.
      examples = null;
      return [];
    });
  return examples;
}

/** For tests. */
export function resetExampleRuns(): void {
  examples = null;
}

/** The example runs (null while they load, or when `enabled` is false). */
export function useExampleRuns(enabled: boolean, page?: string): RunSummary[] | null {
  const [list, setList] = useState<RunSummary[] | null>(null);
  useEffect(() => {
    if (!enabled) {
      setList(null);
      return undefined;
    }
    let current = true;
    void loadExampleRuns().then((found) => current && setList(found));
    return () => {
      current = false;
    };
  }, [enabled, page]);
  return list;
}
