/**
 * The user's runs for the step bar on pages other than the editor (the editor follows them
 * itself, useTraining): loaded when a page opens (at most every STALE_MS), again when the window
 * gets the focus back, and every POLL_MS while one of them trains, so that "Training, epoch 4/30"
 * is current on every page (wireframe 3). One list for the whole app, kept between pages.
 */
import { useEffect, useSyncExternalStore } from 'react';
import { api, type RunSummary } from '@/api';

export const POLL_MS = 5000;
export const STALE_MS = 15000;

let runs: RunSummary[] | null = null;
let loadedAt = 0;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function load(): Promise<void> {
  if (!loading) {
    loadedAt = Date.now();
    // The step bar is never worth an error: whatever goes wrong leaves the steps as they are.
    loading = Promise.resolve()
      .then(() => api.training.runs.list())
      .then((list) => {
        runs = list;
        emit();
      })
      .catch(() => undefined) // A server without training, or offline: the steps stay open.
      .finally(() => {
        loading = null;
      });
  }
  return loading;
}

/** Takes over a fresher list (the editor's). */
export function offerRuns(list: RunSummary[]): void {
  if (list !== runs) {
    runs = list;
    loadedAt = Date.now();
    emit();
  }
}

/** For tests and after logging out. */
export function resetRunsFeed(): void {
  runs = null;
  loadedAt = 0;
  loading = null;
  emit();
}

/**
 * The runs as last known, loaded while `enabled` (signed in, not in the editor); `page` changes
 * with every page the user opens, `polling` while a run is active.
 */
export function useRunsFeed(enabled: boolean, page: string, polling: boolean): RunSummary[] | null {
  const list = useSyncExternalStore(
    subscribe,
    () => runs,
    () => null
  );

  useEffect(() => {
    if (enabled && Date.now() - loadedAt > STALE_MS) {
      void load();
    }
  }, [enabled, page]);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    const focus = () => {
      if (Date.now() - loadedAt > STALE_MS) {
        void load();
      }
    };
    window.addEventListener('focus', focus);
    const timer = polling ? window.setInterval(() => void load(), POLL_MS) : 0;
    return () => {
      window.removeEventListener('focus', focus);
      window.clearInterval(timer);
    };
  }, [enabled, polling]);

  return list;
}
