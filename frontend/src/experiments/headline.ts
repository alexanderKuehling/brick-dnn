/**
 * The one number that tells most about a run, and the best run of several (the best training
 * of a network on „My networks“, the figure in a row of the trainings list on a phone). The
 * same order as `headlineMetric` in training/format.ts: a test result before a validation
 * result; accuracy, mean IoU or R² before an error or a loss.
 */
import { formatMetricOf, lowerIsBetter, metricLabel } from './columns';

/** Metric keys from the most to the least telling. */
export const HEADLINE_KEYS = [
  'test_accuracy',
  'test_iou',
  'test_r2',
  'test_rmse',
  'test_loss',
  'val_accuracy',
  'val_iou',
  'val_r2',
  'val_rmse',
  'val_loss',
] as const;

type Metrics = object | null | undefined;

function valueOf(metrics: Metrics, key: string): number | null {
  const value = metrics ? (metrics as Record<string, unknown>)[key] : undefined;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** The most telling metric a run has, or null. */
export function headlineKey(metrics: Metrics): string | null {
  return HEADLINE_KEYS.find((key) => valueOf(metrics, key) !== null) ?? null;
}

export interface Headline {
  /** e.g. `test_accuracy`. */
  key: string;
  value: number;
  /** "98.6%" in the language of the app. */
  text: string;
  /** "Accuracy · test". */
  label: string;
}

function headlineOf(key: string, value: number): Headline {
  return { key, value, text: formatMetricOf(key, value), label: metricLabel(key) };
}

/** The headline number of one run. */
export function headline(metrics: Metrics): Headline | null {
  const key = headlineKey(metrics);
  const value = key ? valueOf(metrics, key) : null;
  return key && value !== null ? headlineOf(key, value) : null;
}

/**
 * The best of several runs: by the most telling metric any of them has (runs without it are
 * not compared with those that have it), the highest value, or the lowest of an error or loss.
 */
export function bestRun<T>(
  runs: T[],
  metricsOf: (run: T) => Metrics
): { run: T; headline: Headline } | null {
  const key = HEADLINE_KEYS.find((candidate) =>
    runs.some((run) => valueOf(metricsOf(run), candidate) !== null)
  );
  if (!key) {
    return null;
  }
  const lower = lowerIsBetter(key);
  let best: { run: T; value: number } | null = null;
  for (const run of runs) {
    const value = valueOf(metricsOf(run), key);
    if (value !== null && (!best || (lower ? value < best.value : value > best.value))) {
      best = { run, value };
    }
  }
  return best && { run: best.run, headline: headlineOf(key, best.value) };
}
