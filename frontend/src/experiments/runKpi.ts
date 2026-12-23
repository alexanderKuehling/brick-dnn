/**
 * The figures at the top of a run's results page (design concept 5.5): the one main figure
 * with what it is and a sentence on how it was measured, and up to four quieter figures next
 * to it. The rest of the run's values go into the card "Figures" next to its curves.
 */
import type { RunDetail } from '@/api';
import { currentLocale, i18n } from '@/i18n';
import {
  formatFitTime,
  formatMetric,
  formatPercent,
  formatR2,
  headlineMetric,
} from '@/training/format';
import { metricItems, testSetOf, type MetricItem, type RunModel } from '@/training/RunView';
import { headlineKey, headlineLabel } from './headline';

export interface Kpi {
  /** "98.6%" */
  value: string;
  /** The metric it is, under the figure: "Test accuracy", "R² (validation)". */
  label: string;
  /** How it was measured: "2,958 of 3,000 test samples classified correctly." */
  sentence: string;
}

const isNumber = (value: unknown): value is number => typeof value === 'number';

/** "test accuracy" → "Test accuracy" (the German labels start with a capital already). */
function capitalized(text: string): string {
  return text.charAt(0).toLocaleUpperCase(currentLocale()) + text.slice(1);
}

/** The name of the main figure's metric, as every result figure is named (headline.ts). */
function kpiLabel(metrics: RunDetail['metrics'], fallback: string): string {
  const key = headlineKey(metrics);
  return key ? headlineLabel(key) : capitalized(fallback);
}

/**
 * The main figure of a finished run (completed or stopped): the test result if there is one,
 * else the validation result, else (marked as optimistic) the training result; for a search
 * that of its best trial. Null while it trains, when it failed, and without any figure.
 */
export function runKpi(run: RunDetail): Kpi | null {
  if (run.status !== 'completed' && run.status !== 'stopped') {
    return null;
  }
  const headline = headlineMetric(run.metrics);
  const metrics = run.metrics;
  if (!headline || !metrics) {
    return null;
  }
  const [value, name] = headline;
  const { size } = testSetOf(run);
  const count = (n: number) => n.toLocaleString(currentLocale());
  const tested = [
    metrics.test_accuracy,
    metrics.test_iou,
    metrics.test_r2,
    metrics.test_rmse,
    metrics.test_loss,
  ].some(isNumber);
  const validated = [
    metrics.val_accuracy,
    metrics.val_iou,
    metrics.val_r2,
    metrics.val_rmse,
    metrics.val_loss,
  ].some(isNumber);
  let sentence: string;
  if (tested) {
    sentence =
      isNumber(metrics.test_accuracy) && size
        ? i18n.t('training.page.kpi.correct', {
            correct: count(Math.round(metrics.test_accuracy * size)),
            total: count(size),
          })
        : size
          ? i18n.t('training.page.kpi.test', { total: count(size) })
          : i18n.t('training.page.kpi.testSet');
  } else if (validated) {
    // A test set it had but did not get to measure (stopped before the end).
    sentence =
      size || (run.config.test_split ?? 0) > 0
        ? i18n.t('training.page.kpi.notTested')
        : i18n.t('training.page.kpi.validation');
  } else {
    sentence = i18n.t('training.page.kpi.training');
  }
  const trials = run.state?.trials_total ?? run.tuning?.trials ?? 0;
  if (run.tuning && run.best_trial && trials > 0) {
    sentence = `${sentence} ${i18n.t('training.page.kpi.bestTrial', {
      trial: run.best_trial.trial,
      total: trials,
    })}`;
  }
  return { value, label: kpiLabel(metrics, name), sentence };
}

/** The values of `metricItems` one by one (the R² next to an RMSE becomes a value of its own). */
function flatItems(model: RunModel): MetricItem[] {
  return metricItems(model).flatMap((item) => (item.next ? [item, item.next] : [item]));
}

/** Which values stand next to the main figure, in this order (at most four). */
const KEY_ORDER = [
  'valAccuracy',
  'valIou',
  'valRmse',
  'valR2',
  'trainAccuracy',
  'valDice',
  'valLoss',
  'bestTrial',
  'keptEpoch',
  'bestEpoch',
  'params',
];
const KEY_COUNT = 4;

/** The quieter figures next to the main one: of a neural network's run, or a classical one. */
export function keyFigures(model: RunModel): MetricItem[] {
  if (model.classicalRun || model.hybridRun) {
    return classicalFigures(model);
  }
  const items = flatItems(model);
  return KEY_ORDER.map((key) => items.find((item) => item.key === key))
    .filter((item): item is MetricItem => item !== undefined)
    .slice(0, KEY_COUNT);
}

/**
 * A classical model (or the model of a hybrid network): its result and loss on the validation
 * rows, the best trial of a search, and how long the fit took. The rest is in its tiles.
 */
function classicalFigures(model: RunModel): MetricItem[] {
  const { run, state, classification, tuning, bestTrial, trialsTotal } = model;
  const metrics = run.metrics;
  const fit = state?.classical ?? null;
  const items: MetricItem[] = [];
  if (classification && isNumber(metrics?.val_accuracy)) {
    items.push({
      key: 'valAccuracy',
      label: i18n.t('ui.training.RunView.validationAccuracy'),
      value: formatPercent(metrics.val_accuracy),
    });
  }
  if (!classification && isNumber(metrics?.val_r2)) {
    items.push({ key: 'valR2', label: 'R²', value: formatR2(metrics.val_r2) });
  }
  if (!classification && isNumber(metrics?.val_rmse)) {
    items.push({
      key: 'valRmse',
      label: i18n.t('ui.training.RunView.validationRmse'),
      value: formatMetric(metrics.val_rmse),
    });
  }
  if (isNumber(metrics?.val_loss)) {
    items.push({
      key: 'valLoss',
      label: i18n.t('ui.training.RunView.validationLoss'),
      value: formatMetric(metrics.val_loss),
    });
  }
  if (tuning && bestTrial) {
    items.push({
      key: 'bestTrial',
      label: i18n.t('ui.training.RunView.bestTrial'),
      value: String(bestTrial.trial),
      total: trialsTotal || undefined,
    });
  }
  if (fit && isNumber(fit.fit_seconds)) {
    items.push({
      key: 'fitTime',
      label: i18n.t('ui.training.RunView.fitTime'),
      value: formatFitTime(fit.fit_seconds),
    });
  }
  return items.slice(0, KEY_COUNT);
}

/**
 * The values of the card "Figures" (a neural network's run): those not next to the main
 * figure, and the results on the test set that the main figure does not show.
 */
export function moreFigures(model: RunModel, shown: MetricItem[]): MetricItem[] {
  const keys = new Set(shown.map((item) => item.key));
  const rest = flatItems(model).filter((item) => !keys.has(item.key));
  const { result } = testSetOf(model.run);
  if (!result) {
    return rest;
  }
  const kpi = headlineMetric(model.run.metrics)?.[1];
  const test: MetricItem[] = [];
  const add = (key: string, label: string, value: number | null | undefined, text: string) => {
    if (isNumber(value) && label.toLocaleLowerCase() !== kpi?.toLocaleLowerCase()) {
      test.push({ key, label, value: text });
    }
  };
  add(
    'testDice',
    i18n.t('training.page.testDice'),
    model.foreground ? result.fg_dice : result.dice,
    formatPercent((model.foreground ? result.fg_dice : result.dice) ?? null)
  );
  add(
    'testPixelAccuracy',
    i18n.t('training.page.testPixelAccuracy'),
    result.pixel_accuracy,
    formatPercent(result.pixel_accuracy ?? null)
  );
  add('testR2', i18n.t('training.page.testR2'), result.r2, formatR2(result.r2 ?? null));
  add(
    'testRmse',
    i18n.t('ui.training.RunView.testRmse'),
    result.rmse,
    formatMetric(result.rmse ?? null)
  );
  add('testLoss', i18n.t('ui.training.RunView.testLoss'), result.loss, formatMetric(result.loss));
  return [...rest, ...test];
}
