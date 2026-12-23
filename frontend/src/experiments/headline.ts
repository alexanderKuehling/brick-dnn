/**
 * The one number that tells most about a run, and the best run of several (the best training
 * of a network on „My networks“, the figure in a row of the runs list on a phone, the main
 * figure of a results page). The same order as `headlineMetric` in training/format.ts: a test
 * result before a validation result; accuracy, IoU (without the background where it is known) or
 * R² before an error or a loss; the
 * training result (optimistic) only without either.
 *
 * Every figure is shown with the name of its metric under it („Testgenauigkeit“, „R²
 * (Validierung)“; design concept 15.8): `headlineLabel`.
 */
import { i18n } from '@/i18n';
import { formatMetricOf, lowerIsBetter } from './columns';

/** Metric keys from the most to the least telling. */
export const HEADLINE_KEYS = [
  'test_accuracy',
  'test_fg_iou',
  'test_iou',
  'test_r2',
  'test_rmse',
  'test_loss',
  'val_accuracy',
  'val_fg_iou',
  'val_iou',
  'val_r2',
  'val_rmse',
  'val_loss',
  'train_accuracy',
  'train_loss',
] as const;

export type HeadlineKey = (typeof HEADLINE_KEYS)[number];

type Metrics = object | null | undefined;

function valueOf(metrics: Metrics, key: string): number | null {
  const value = metrics ? (metrics as Record<string, unknown>)[key] : undefined;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** The most telling metric a run has, or null. */
export function headlineKey(metrics: Metrics): HeadlineKey | null {
  return HEADLINE_KEYS.find((key) => valueOf(metrics, key) !== null) ?? null;
}

/** The name of a headline metric, as it stands under its figure: "Test accuracy". */
export function headlineLabel(key: HeadlineKey): string {
  return i18n.t(`experiments.headline.${key}`);
}

export interface Headline {
  /** e.g. `test_accuracy`. */
  key: HeadlineKey;
  value: number;
  /** "98.6%" in the language of the app. */
  text: string;
  /** "Test accuracy", "Mean IoU (test)". */
  label: string;
}

function headlineOf(key: HeadlineKey, value: number): Headline {
  return { key, value, text: formatMetricOf(key, value), label: headlineLabel(key) };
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
