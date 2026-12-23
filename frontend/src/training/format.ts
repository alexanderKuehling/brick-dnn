import type {
  Dataset,
  HistoryEntry,
  LrSchedule,
  Optimizer,
  RunDetail,
  RunLoss,
  RunMetrics,
  RunQueue,
  RunStatus,
  RunSummary,
  TrainingPlan,
  TrialParams,
  TunableSetting,
  TuningConfig,
} from '@/api/types';
import type { StatusKind } from '@/components/status';
import { currentLanguage, currentLocale, i18n, lowerCase } from '@/i18n';
import { isClassicalRun, isHybridRun } from './classical';
import { classicalParamLabel, metricInSentence } from './search';

/** Not finished yet: waiting in the queue or training. */
export const ACTIVE_STATUSES: readonly RunStatus[] = ['queued', 'starting', 'preparing', 'running'];

/** The data a run trained on, as the training panel names it ("Random test data"). */
export function runDatasetName(dataset: { kind: string | null; name: string | null }): string {
  return dataset.kind === 'random' ? i18n.t('training.source.tabs.random') : (dataset.name ?? '–');
}

export function isActive(status: RunStatus | null | undefined): boolean {
  return !!status && ACTIVE_STATUSES.includes(status);
}

export const STATUS_LABELS: Record<RunStatus, string> = {
  get queued() {
    return i18n.t('ui.training.format.queued2');
  },
  get starting() {
    return i18n.t('ui.training.format.starting');
  },
  get preparing() {
    return i18n.t('ui.training.format.preparing');
  },
  get running() {
    return i18n.t('ui.training.format.running');
  },
  get completed() {
    return i18n.t('ui.training.format.completed');
  },
  get stopped() {
    return i18n.t('ui.training.format.stopped');
  },
  get failed() {
    return i18n.t('ui.training.format.failed');
  },
};

/** The sign of each state (components/status): starting and preparing run without progress. */
export const STATUS_KINDS: Record<RunStatus, StatusKind> = {
  queued: 'waiting',
  starting: 'running',
  preparing: 'running',
  running: 'running',
  completed: 'done',
  stopped: 'stopped',
  failed: 'failed',
};

/** 0.9812 → "98.1%". */
export function formatPercent(value: number | null | undefined, digits = 1): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString(currentLocale(), {
        style: 'percent',
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })
    : '–';
}

/** Losses and other metrics: four significant digits, no exponent. */
export function formatMetric(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '–';
  }
  return value.toLocaleString(currentLocale(), { maximumSignificantDigits: 4 });
}

export function formatBytes(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes)) {
    return '–';
  }
  const units = [i18n.t('ui.training.format.bytes'), 'KB', 'MB', 'GB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 10 ? 0 : 1;
  const shown = value.toLocaleString(currentLocale(), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${shown} ${units[unit]}`;
}

/** Progress of an upload, both in the unit of the total: "12.3 MB of 48.0 MB". */
export function formatBytesOf(sent: number, total: number): string {
  const units = [i18n.t('ui.training.format.bytes'), 'KB', 'MB', 'GB'];
  let scale = 1;
  let unit = 0;
  while (total / scale >= 1024 && unit < units.length - 1) {
    scale *= 1024;
    unit += 1;
  }
  const format = (bytes: number) =>
    `${(unit === 0 ? bytes : bytes / scale).toLocaleString(currentLocale(), {
      minimumFractionDigits: unit === 0 ? 0 : 1,
      maximumFractionDigits: unit === 0 ? 0 : 1,
    })} ${units[unit]}`;
  return i18n.t('ui.training.format.of', { sent: format(sent), total: format(total) });
}

/** R² (coefficient of determination): 0.91234 → "0.912". */
export function formatR2(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toFixed(3) : '–';
}

/** A fit time: 0.42 → "0.4 s", 7.25 → "7.3 s", longer ones like formatDuration. */
export function formatFitTime(seconds: number | null | undefined): string {
  if (typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0 && seconds < 10) {
    return `${seconds < 0.05 ? '< 0.1' : seconds.toFixed(1)} s`;
  }
  return formatDuration(seconds);
}

/** 42 → "42 s", 192 → "3 min 12 s", 3900 → "1 h 5 min". */
export function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return '–';
  }
  const total = Math.round(seconds);
  if (total < 60) {
    return `${total} s`;
  }
  const minutes = Math.floor(total / 60);
  if (minutes < 60) {
    return total % 60
      ? i18n.t('ui.training.format.minS', { minutes, value: total % 60 })
      : `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  return minutes % 60
    ? i18n.t('ui.training.format.hMin', { hours, value: minutes % 60 })
    : `${hours} h`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) {
    return '–';
  }
  return new Date(iso).toLocaleString(currentLocale(), { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatCompact(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '–';
  }
  return value.toLocaleString(currentLocale(), {
    notation: 'compact',
    maximumFractionDigits: Math.abs(value) < 1000 ? 0 : 1,
  });
}

/** "150 rows · 4 features · 3 classes" for an uploaded dataset. */
export function datasetDetails(dataset: Dataset): string {
  const { info } = dataset;
  const parts: string[] = [];
  type Counted = 'rows' | 'features' | 'classes' | 'images' | 'imagesWithMasks';
  const count = (n: number | null | undefined, what: Counted) =>
    typeof n === 'number'
      ? i18n.t(`ui.training.format.${what}`, { count: n, n: n.toLocaleString(currentLocale()) })
      : null;
  if (dataset.kind === 'csv') {
    parts.push(count(info.num_samples, 'rows') ?? '', count(info.num_features, 'features') ?? '');
    if (info.num_classes && info.target_kind !== 'number') {
      parts.push(count(info.num_classes, 'classes') ?? '');
    } else if (info.target_kind === 'number') {
      parts.push(i18n.t('ui.training.format.numericTarget'));
    }
  } else if (dataset.kind === 'segmentation') {
    parts.push(
      count(info.num_samples, 'imagesWithMasks') ?? '',
      count(info.num_classes, 'classes') ?? ''
    );
  } else {
    parts.push(count(info.num_samples, 'images') ?? '', count(info.num_classes, 'classes') ?? '');
  }
  parts.push(formatBytes(dataset.size_bytes));
  return parts.filter(Boolean).join(' · ');
}

/**
 * The classes of a segmentation dataset with the share of their pixels, largest first:
 * "background 86%, circle 6%, square 5% …" (at most `max` classes). Null if not known.
 */
export function classShares(dataset: Dataset, max = 4): string | null {
  const names = dataset.info.class_names ?? [];
  const shares = dataset.info.segmentation?.class_pixel_share ?? [];
  if (names.length === 0 || shares.length !== names.length) {
    return null;
  }
  const sorted = names
    .map((name, index) => ({ name, share: shares[index] }))
    .sort((a, b) => b.share - a.share);
  const percent = (share: number) =>
    share > 0 && share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`;
  const shown = sorted.slice(0, max).map((entry) => `${entry.name} ${percent(entry.share)}`);
  return shown.join(', ') + (sorted.length > max ? ' …' : '');
}

/**
 * What the inspection of a segmentation dataset left out or found odd: "2 images without a
 * mask · 1 mask resized to its image". Null if there is nothing to say.
 */
export function segmentationNotes(dataset: Dataset): string | null {
  const found = dataset.info.segmentation;
  if (!found) {
    return null;
  }
  type Said = 'imagesWithoutAMask' | 'masksWithoutAnImage' | 'masksResized';
  const say = (count: number | undefined, what: Said) =>
    count
      ? i18n.t(`ui.training.format.${what}`, { count, n: count.toLocaleString(currentLocale()) })
      : null;
  const notes = [
    say(found.unmatched_images, 'imagesWithoutAMask'),
    say(found.unmatched_masks, 'masksWithoutAnImage'),
    say(found.mask_size_mismatches, 'masksResized'),
    found.ignore_index !== null && found.ignore_index !== undefined
      ? i18n.t('ui.training.format.pixelsIgnored', { value: found.ignore_index })
      : null,
  ].filter(Boolean);
  return notes.length > 0 ? notes.join(' · ') : null;
}

/** Rows of a predefined split (datasets from the Data tab): "840 / 180 / 180". */
export function formatSplit(counts: number[]): string {
  return counts.map((count) => count.toLocaleString(currentLocale())).join(' / ');
}

/** Shares of a predefined split in percent, rounded to one decimal: [70, 15, 15]. */
export function splitPercents(counts: number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  return counts.map((count) => (total > 0 ? Math.round((count / total) * 1000) / 10 : 0));
}

// --------------------------------------------------------------------------
// Hyperparameter search
// --------------------------------------------------------------------------

/** Settings a search can vary, in display order. */
export const TUNABLE_SETTINGS: TunableSetting[] = [
  'learning_rate',
  'batch_size',
  'optimizer',
  'weight_decay',
  'lr_schedule',
  'loss',
  'focal_gamma',
  'label_smoothing',
  'huber_delta',
];

export const SETTING_LABELS: Record<TunableSetting, string> = {
  get learning_rate() {
    return i18n.t('ui.training.format.learningRate');
  },
  get batch_size() {
    return i18n.t('ui.training.format.batchSize');
  },
  get optimizer() {
    return i18n.t('ui.training.format.optimizer');
  },
  get weight_decay() {
    return i18n.t('ui.training.format.weightDecay');
  },
  get lr_schedule() {
    return i18n.t('ui.training.format.lrSchedule');
  },
  get loss() {
    return i18n.t('ui.training.format.loss');
  },
  get focal_gamma() {
    return i18n.t('ui.training.format.focalGamma');
  },
  get label_smoothing() {
    return i18n.t('ui.training.format.labelSmoothing');
  },
  get huber_delta() {
    return i18n.t('ui.training.format.huberDelta');
  },
};

/** The losses by name (backend/brickdnn/training/losses.py). */
export const LOSS_NAMES: Record<string, string> = {
  get auto() {
    return i18n.t('ui.training.format.automatic');
  },
  get cross_entropy() {
    return i18n.t('ui.training.format.crossEntropy');
  },
  get weighted_cross_entropy() {
    return i18n.t('ui.training.format.weightedCrossEntropy');
  },
  get focal() {
    return i18n.t('ui.training.format.focalLoss');
  },
  get cross_entropy_dice() {
    return i18n.t('ui.training.format.crossEntropyDice');
  },
  get dice() {
    return i18n.t('ui.training.format.diceLoss');
  },
  get mse() {
    return i18n.t('ui.training.format.meanSquaredError');
  },
  get mae() {
    return i18n.t('ui.training.format.meanAbsoluteError');
  },
  get huber() {
    return i18n.t('ui.training.format.huberLoss');
  },
};

/** How the learning rate changes (backend/brickdnn/training/schedule.py). */
const SCHEDULE_LABELS: Record<LrSchedule, string> = {
  get constant() {
    return i18n.t('ui.training.format.scheduleConstant');
  },
  get cosine() {
    return i18n.t('ui.training.format.scheduleCosine');
  },
  get one_cycle() {
    return i18n.t('ui.training.format.scheduleOneCycle');
  },
  get step() {
    return i18n.t('ui.training.format.scheduleStep');
  },
};

const OPTIMIZER_LABELS: Record<Optimizer, string> = {
  get adam() {
    return i18n.t('ui.training.format.adam');
  },
  get adamw() {
    return i18n.t('ui.training.format.adamw');
  },
  sgd: 'SGD',
};

/** A setting value as people write it: 0.00312, 64, "Adam". */
export function formatSetting(name: TunableSetting, value: number | string | undefined): string {
  if (value === undefined) {
    return '–';
  }
  if (name === 'optimizer') {
    return OPTIMIZER_LABELS[value as Optimizer] ?? String(value);
  }
  if (name === 'lr_schedule') {
    return SCHEDULE_LABELS[value as LrSchedule] ?? String(value);
  }
  if (name === 'loss') {
    return LOSS_NAMES[String(value)] ?? String(value);
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return String(value);
  }
  return name === 'batch_size' || Number.isInteger(value) ? String(value) : searchedNumber(value);
}

/** A searched number in the format of the language (0.0604 / 0,0604), three significant digits. */
function searchedNumber(value: number): string {
  return value.toLocaleString(currentLocale(), { maximumSignificantDigits: 3, useGrouping: false });
}

/**
 * The prefix of the training settings of a hybrid network's neural layers in the params of a
 * trial ("neural.learning_rate"), as the backend names them.
 */
export const NEURAL_PREFIX = 'neural.';

/** The params of a hybrid network's trial: its neural settings and its brick parameters. */
function splitParams(params: TrialParams): [TrialParams, TrialParams] {
  const neural: TrialParams = {};
  const rest: TrialParams = {};
  for (const [name, value] of Object.entries(params)) {
    if (name.startsWith(NEURAL_PREFIX)) {
      neural[name.slice(NEURAL_PREFIX.length)] = value;
    } else {
      rest[name] = value;
    }
  }
  return [neural, rest];
}

/** Whether the parameters are brick parameters of a classical model (not training settings). */
function isBrickParams(names: string[]): boolean {
  return names.some((name) => !(TUNABLE_SETTINGS as string[]).includes(name));
}

/** "Max. depth" → "max. depth", but "C" and "L2 regularisation" stay as they are. */
const inSentence = (label: string) =>
  currentLanguage() === 'en' && /^[A-Z][a-z]/.test(label)
    ? label[0].toLowerCase() + label.slice(1)
    : label;

/**
 * "learning rate 0.00312, batch size 64, Adam" (like the engine's messages); for a classical
 * model "C 3.16, gamma scale".
 */
export function describeParams(params: TrialParams): string {
  const [neural, rest] = splitParams(params);
  if (Object.keys(neural).length > 0) {
    // A hybrid network that searched its neural settings too.
    const text = i18n.t('ui.training.format.neuralLayers', {
      describeParams: describeParams(neural),
    });
    return Object.keys(rest).length > 0 ? `${text}; ${describeParams(rest)}` : text;
  }
  const names = Object.keys(params).filter((name) => params[name] !== undefined);
  if (isBrickParams(names)) {
    return names
      .map((name) => `${inSentence(paramLabel(name))} ${formatParam(name, params[name])}`)
      .join(', ');
  }
  return TUNABLE_SETTINGS.filter((name) => params[name] !== undefined)
    .map((name) => {
      const value = formatSetting(name, params[name] as number | string);
      const plain = name === 'optimizer' || name === 'loss';
      return plain ? value : `${lowerCase(SETTING_LABELS[name])} ${value}`;
    })
    .join(', ');
}

/** The settings a search varies, in display order. */
export function searchedSettings(tuning: TuningConfig | null | undefined): TunableSetting[] {
  if (!tuning) {
    return [];
  }
  const space = tuning.space as Record<string, unknown>;
  return TUNABLE_SETTINGS.filter((name) => space[name] !== undefined);
}

/**
 * What a search varies, in display order: the training settings of a network, or the brick
 * parameters of a classical model (in the order of the search space).
 */
export function searchedParams(tuning: TuningConfig | null | undefined): string[] {
  if (!tuning) {
    return [];
  }
  const names = Object.keys(tuning.space);
  if (tuning.neural_space) {
    // A hybrid network: the neural settings first, then the brick parameters (maybe none).
    const neural = tuning.neural_space as Record<string, unknown>;
    const settings = TUNABLE_SETTINGS.filter((name) => neural[name] !== undefined);
    return [...settings.map((name) => `${NEURAL_PREFIX}${name}`), ...names];
  }
  return isBrickParams(names) ? names : searchedSettings(tuning);
}

/** "Learning rate", "Max. leaves per tree", "C"; "Neural batch size" for a hybrid network. */
export function paramLabel(name: string): string {
  if (name.startsWith(NEURAL_PREFIX)) {
    const setting = name.slice(NEURAL_PREFIX.length) as TunableSetting;
    return i18n.t('ui.training.format.neural', {
      value: lowerCase(SETTING_LABELS[setting] ?? setting),
    });
  }
  return SETTING_LABELS[name as TunableSetting] ?? classicalParamLabel(name) ?? name;
}

/** A searched value as people write it: 0.00312, 64, "Adam", "balanced", "none". */
export function formatParam(name: string, value: unknown): string {
  if (name.startsWith(NEURAL_PREFIX)) {
    return formatParam(name.slice(NEURAL_PREFIX.length), value);
  }
  if ((TUNABLE_SETTINGS as string[]).includes(name)) {
    return formatSetting(name as TunableSetting, value as number | string | undefined);
  }
  if (value === undefined) {
    return '–';
  }
  if (value === null || value === 'none') {
    return i18n.t('ui.training.format.noValue');
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Number.isInteger(value) ? String(value) : searchedNumber(value);
  }
  return String(value);
}

/**
 * The loss a network trains with and the settings it uses, e.g. "Focal loss (gamma 2,
 * balanced class weights 0.51, 24.6)": from the run's state, before that from its settings
 * (runs of older versions said "cross_entropy" for every task: a regression's is the mean
 * squared error). Null for classical models, ensembles and when it is not known.
 */
export function lossText(run: RunDetail): string | null {
  if (run.kind === 'ensemble' || run.family === 'ensemble' || isClassicalRun(run)) {
    return null;
  }
  const found: RunLoss | null | undefined = run.state?.loss;
  const config = run.config;
  const task = run.task ?? run.state?.task ?? null;
  let name = found?.name ?? config.loss ?? 'auto';
  if (name === 'auto' || (name === 'cross_entropy' && task === 'regression')) {
    name =
      task === 'regression' ? 'mse' : task === 'demo' || task === null ? 'auto' : 'cross_entropy';
  }
  if (name === 'auto') {
    return null;
  }
  const parts: string[] = [];
  const gamma = found
    ? found.focal_gamma
    : name === 'focal'
      ? (config.focal_gamma ?? 2)
      : undefined;
  if (gamma !== undefined) {
    parts.push(i18n.t('ui.training.format.gamma', { gamma }));
  }
  const smoothing = found ? found.label_smoothing : config.label_smoothing;
  if (smoothing && ['cross_entropy', 'weighted_cross_entropy'].includes(name)) {
    parts.push(i18n.t('ui.training.format.labelSmoothingValue', { smoothing }));
  }
  const delta = found
    ? found.huber_delta
    : name === 'huber'
      ? (config.huber_delta ?? 1)
      : undefined;
  if (delta !== undefined) {
    parts.push(i18n.t('ui.training.format.deltaStandardDeviations', { delta }));
  }
  const weights = found?.class_weights;
  if (found?.class_weights_from && Array.isArray(weights)) {
    const shown = weights.slice(0, 6).map((weight) => formatParam('weight', weight));
    const more = weights.length > 6 ? ' …' : '';
    const weightsText = `${shown.join(', ')}${more}`;
    parts.push(
      found.class_weights_from === 'balanced'
        ? i18n.t('ui.training.format.balancedClassWeights', { weights: weightsText })
        : i18n.t('ui.training.format.classWeights', { weights: weightsText })
    );
  } else if (found?.class_weights_from) {
    parts.push(i18n.t('ui.training.format.classWeightsGiven'));
  }
  const label = LOSS_NAMES[name] ?? found?.label ?? name;
  return parts.length > 0 ? `${label} (${parts.join(', ')})` : label;
}

/** The schedule of the learning rate of a run, e.g. "Cosine" (null: it is constant). */
export function scheduleText(run: RunDetail): string | null {
  const schedule = run.config.lr_schedule ?? 'constant';
  return schedule === 'constant' || isClassicalRun(run)
    ? null
    : formatSetting('lr_schedule', schedule);
}

/** The changes of the training images of a run, e.g. "Flip left-right, rotate" (null: none). */
export function augmentText(run: RunDetail): string | null {
  const augment = run.config.augment;
  const names = Array.isArray(augment) ? augment : Object.keys(augment ?? {});
  return names.length > 0 ? names.map((name) => imageChange(name)).join(', ') : null;
}

/** A change of the training images by its name, without its strength. */
export function imageChange(name: string): string {
  const key = `training.settings.augment.${name}`;
  return i18n.exists(key)
    ? i18n.t(key as 'training.settings.augment.rotate').replace(/ \([^)]*\)$/, '')
    : name;
}

/** "search · 10 trials" or "grid search · 6 trials". */
export function searchLabel(tuning: TuningConfig): string {
  const method =
    tuning.method === 'grid'
      ? i18n.t('ui.training.format.gridSearch')
      : i18n.t('ui.training.format.search');
  return `${method} · ${i18n.t('ui.training.format.trials', { count: tuning.trials })}`;
}

/** "starts in about 4 minutes": the estimated wait of a queued run; null if unknown. */
export function startsIn(seconds: number | null | undefined): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  if (seconds < 20) {
    return i18n.t('ui.training.format.startsInAMoment');
  }
  if (seconds < 90) {
    return i18n.t('ui.training.format.startsInAboutAMinute');
  }
  if (seconds < 90 * 60) {
    return i18n.t('ui.training.format.startsInAboutMinutes', { round: Math.round(seconds / 60) });
  }
  const hours = Math.round(seconds / 3600);
  return i18n.t('ui.training.format.startsInAbout', {
    hours,
    value: hours === 1 ? i18n.t('ui.training.format.hour') : i18n.t('ui.training.format.hours'),
  });
}

/**
 * Where a queued run waits, e.g. "Queued — position 3, starts in about 4 minutes" (the start
 * is the server's rough estimate).
 */
export function queueText(queue: RunQueue | null | undefined): string {
  if (!queue) {
    return i18n.t('ui.training.format.queuedOnly');
  }
  const place = i18n.t('ui.training.format.queuedPosition', { position: queue.position });
  if (!queue.worker_online) {
    return i18n.t('ui.training.format.waitingForATrainingWorker', { place });
  }
  if (queue.blocked_by === 'account') {
    return i18n.t('ui.training.format.startsAfterYourRunningTraining', { place });
  }
  const start = startsIn(queue.estimated_wait_seconds);
  return start ? `${place}, ${start}` : place;
}

/**
 * How much of a running training is done (0 to 1), from its finished epochs, or trials of a
 * search; null when that cannot be told: it is not running yet, a classical model is fitted
 * in one go, a hybrid network learns its features and then fits its model.
 */
export function runShare(run: RunSummary): number | null {
  if (run.status !== 'running' || isClassicalRun(run) || isHybridRun(run)) {
    return null;
  }
  const epochs = run.epochs > 0 ? Math.min(run.epochs_done, run.epochs) / run.epochs : null;
  const trials = run.tuning && run.tuning.trials > 0 ? run.tuning.trials : null;
  if (trials) {
    const done = Math.min(run.trials_done, trials);
    return Math.min(1, (done + (done < trials ? (epochs ?? 0) : 0)) / trials);
  }
  return epochs;
}

/**
 * Short progress text for the toolbar, e.g. "Epoch 3/10", "Trial 2/10", "Preparing", "Queued
 * #3" or "Fitting" (classical models have no epochs).
 */
export function progressLabel(run: RunSummary): string {
  if (run.status === 'queued' && run.queue) {
    return i18n.t('ui.training.format.queued', { position: run.queue.position });
  }
  if (run.status === 'running' && isClassicalRun(run)) {
    return i18n.t('ui.training.format.fitting');
  }
  if (run.status === 'running' && isHybridRun(run)) {
    // The epochs learn the features, then the classical model is fitted, or its search runs
    // its trials. A search of the neural settings learns them in every trial.
    const search = run.tuning && run.tuning.trials > 0 ? run.tuning : null;
    const trial =
      search &&
      i18n.t('ui.training.format.trialOf', {
        trial: Math.min(run.trials_done + 1, search.trials),
        trials: search.trials,
      });
    if (search?.neural_space && trial) {
      return trial;
    }
    const learning =
      run.trials_done === 0 &&
      run.epochs_done < run.epochs &&
      run.config.feature_training !== 'frozen';
    return learning
      ? i18n.t('ui.training.format.epoch', { value: run.epochs_done + 1, epochs: run.epochs })
      : (trial ?? i18n.t('ui.training.format.fitting'));
  }
  if (run.status === 'running' && run.tuning && run.tuning.trials > 0) {
    const total = run.tuning.trials;
    return i18n.t('ui.training.format.trial', { min: Math.min(run.trials_done + 1, total), total });
  }
  if (run.status === 'running' && run.epochs > 0) {
    return i18n.t('ui.training.format.epoch2', {
      min: Math.min(run.epochs_done + 1, run.epochs),
      epochs: run.epochs,
    });
  }
  return STATUS_LABELS[run.status];
}

/**
 * Whether the run predicts a class for every pixel: it reports mean IoU, Dice and pixel
 * accuracy instead of an accuracy or an RMSE.
 */
export function isSegmentation(run: RunSummary, history: HistoryEntry[] = []): boolean {
  return (
    run.task === 'segmentation' ||
    typeof run.metrics?.val_iou === 'number' ||
    history.some((entry) => typeof entry.val_iou === 'number')
  );
}

/**
 * Whether a segmentation run leaves the background out of its main IoU and Dice. The mean over
 * all classes is shown for older runs and for masks without a background.
 */
export function leavesOutBackground(run: RunSummary | RunDetail): boolean {
  const state = 'state' in run ? run.state?.segmentation : null;
  return typeof state?.background === 'number' || typeof run.metrics?.val_fg_iou === 'number';
}

/** The IoU of one image: without the background where the server says so. */
export function mainIou(values: {
  iou?: number | null;
  fg_iou?: number | null;
}): number | null | undefined {
  return values.fg_iou === undefined ? values.iou : values.fg_iou;
}

/** Whether the run is about classes (accuracy) rather than values (RMSE). */
export function isClassification(run: RunSummary, history: HistoryEntry[] = []): boolean {
  if (run.task === 'classification') {
    return true;
  }
  if (run.task === 'regression' || run.task === 'segmentation') {
    return false;
  }
  return (
    typeof run.metrics?.val_accuracy === 'number' ||
    history.some((entry) => typeof entry.val_accuracy === 'number') ||
    // Runs without validation data only have training accuracies.
    history.some((entry) => typeof entry.train_accuracy === 'number')
  );
}

/**
 * Whether a run of a neural network shows its R² next to the RMSE: regressions. Their history
 * entries carry `val_r2` (null when the validation targets are all equal); runs of older
 * versions, which did not report it, have no R² anywhere and show none.
 */
export function reportsR2(run: RunSummary, history: HistoryEntry[]): boolean {
  if (isClassification(run, history)) {
    return false;
  }
  const values = [run.metrics?.val_r2, run.metrics?.test_r2, ...history.map((h) => h.val_r2)];
  if (values.some((value) => typeof value === 'number')) {
    return true;
  }
  return run.task === 'regression' && history.every((entry) => 'val_r2' in entry);
}

/** Whether a test set result exists (only after the end of a run with a test set). */
export function hasTestResult(metrics: RunMetrics | null | undefined): boolean {
  return (
    typeof metrics?.test_accuracy === 'number' ||
    typeof metrics?.test_iou === 'number' ||
    typeof metrics?.test_rmse === 'number' ||
    typeof metrics?.test_loss === 'number'
  );
}

/**
 * The most telling number of a run and what it is, e.g. ["98.1%", "test accuracy"]: the test
 * result if there is one, otherwise the validation result, and for a run without either the
 * training result (marked as optimistic).
 */
export function headlineMetric(metrics: RunMetrics | null | undefined): [string, string] | null {
  if (!metrics) {
    return null;
  }
  if (typeof metrics.test_accuracy === 'number') {
    return [formatPercent(metrics.test_accuracy), i18n.t('ui.training.format.testAccuracy')];
  }
  // Segmentation: the IoU says more than the pixel accuracy (most pixels are background), and
  // most without the background, which nearly every network finds.
  if (typeof metrics.test_fg_iou === 'number') {
    return [formatPercent(metrics.test_fg_iou), i18n.t('ui.training.format.testForegroundIou')];
  }
  if (typeof metrics.test_iou === 'number') {
    return [formatPercent(metrics.test_iou), i18n.t('ui.training.format.testMeanIou')];
  }
  // Regression: R² says more than an RMSE in the units of the target.
  if (typeof metrics.test_r2 === 'number') {
    return [formatR2(metrics.test_r2), i18n.t('ui.training.format.testR2')];
  }
  if (typeof metrics.test_rmse === 'number') {
    return [formatMetric(metrics.test_rmse), i18n.t('ui.training.format.testRmse')];
  }
  if (typeof metrics.test_loss === 'number') {
    return [formatMetric(metrics.test_loss), i18n.t('ui.training.format.testLoss')];
  }
  if (typeof metrics.val_accuracy === 'number') {
    return [formatPercent(metrics.val_accuracy), i18n.t('ui.training.format.validationAccuracy')];
  }
  if (typeof metrics.val_fg_iou === 'number') {
    return [
      formatPercent(metrics.val_fg_iou),
      i18n.t('ui.training.format.validationForegroundIou'),
    ];
  }
  if (typeof metrics.val_iou === 'number') {
    return [formatPercent(metrics.val_iou), i18n.t('ui.training.format.validationMeanIou')];
  }
  if (typeof metrics.val_r2 === 'number') {
    return [formatR2(metrics.val_r2), i18n.t('ui.training.format.validationR2')];
  }
  if (typeof metrics.val_rmse === 'number') {
    return [formatMetric(metrics.val_rmse), i18n.t('ui.training.format.validationRmse')];
  }
  if (typeof metrics.val_loss === 'number') {
    return [formatMetric(metrics.val_loss), i18n.t('ui.training.format.validationLoss')];
  }
  if (typeof metrics.train_accuracy === 'number') {
    return [
      formatPercent(metrics.train_accuracy),
      i18n.t('ui.training.format.trainingAccuracyOptimistic'),
    ];
  }
  if (typeof metrics.train_loss === 'number') {
    return [formatMetric(metrics.train_loss), i18n.t('ui.training.format.trainingLossOptimistic')];
  }
  return null;
}

/**
 * The headline result of a run, e.g. "validation accuracy 98.1%", "test accuracy 97.5%" or
 * "best trial 3, test accuracy 97.5%".
 */
export function resultText(run: RunSummary): string | null {
  const headline = headlineMetric(run.metrics);
  if (!headline) {
    return null;
  }
  const text = `${headline[1]} ${headline[0]}`;
  return run.tuning && run.best_trial
    ? i18n.t('ui.training.format.bestTrial', { trial: run.best_trial.trial, text })
    : text;
}

/**
 * Which weights a finished run keeps, e.g. "Weights from epoch 7 (lowest validation loss) ·
 * stopped early after epoch 12". Null while the epochs are not over and for older runs.
 */
export function weightsNote(run: RunDetail): string | null {
  if (isClassicalRun(run)) {
    return null; // Fitted once: there is only one model.
  }
  const state = run.state;
  const epoch = state?.weights_epoch;
  if (typeof epoch !== 'number') {
    return null;
  }
  const last = state?.history.at(-1)?.epoch ?? run.epochs_done;
  const best = epoch !== last && run.config.restore_best !== false;
  const by = run.config.select_by ?? 'loss';
  const parts = [
    best
      ? by === 'loss'
        ? i18n.t('ui.training.format.weightsFromEpochBest', { epoch })
        : i18n.t('ui.training.format.weightsFromEpochBestBy', {
            epoch,
            metric: metricInSentence(by),
          })
      : i18n.t('ui.training.format.weightsFromEpoch', { epoch }),
  ];
  if (state?.stopped_early) {
    parts.push(i18n.t('ui.training.format.stoppedEarlyAfterEpoch', { epoch: last }));
  } else if (epoch !== last) {
    parts.push(i18n.t('ui.training.format.epochsTrained', { count: last ?? 0 }));
  }
  return parts.join(' · ');
}

/**
 * How the inputs were prepared (`state.preprocessing`) as a JSON file to download with the
 * weights: normalisation statistics of the training data, image size or CSV columns and class
 * names. Null for random test data and runs without it.
 */
export function preprocessingJson(run: RunDetail): string | null {
  const pre = run.state?.preprocessing;
  if (!pre || !pre.kind || pre.kind === 'demo') {
    return null;
  }
  return `${JSON.stringify(pre, null, 2)}\n`;
}

// --------------------------------------------------------------------------
// "How to use the weights" snippet
// --------------------------------------------------------------------------

function numberList(value: unknown): number[] | null {
  return Array.isArray(value) && value.every((v) => typeof v === 'number') ? value : null;
}

function stringList(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((v) => typeof v === 'string') ? value : null;
}

function pyList(values: number[]): string {
  return `[${values.map((v) => Number(v.toPrecision(6))).join(', ')}]`;
}

function pyStrings(values: string[], max = 20): string {
  const shown = values.slice(0, max).map((value) => JSON.stringify(value));
  return `[${shown.join(', ')}${values.length > max ? ', ...' : ''}]`;
}

/**
 * Python code that loads the trained weights and prepares inputs the way the training did.
 * Follows ``state.preprocessing`` written by the engine: ``{"kind": "image", channels, height,
 * width, layout, mean, std, class_names}``, ``{"kind": "tabular", columns, mean, std,
 * target_mean, target_std, class_names}`` or ``{"kind": "demo"}``.
 */
export function weightsSnippet(run: RunDetail, scriptName: string, weightsName: string): string {
  if (isClassicalRun(run)) {
    return classicalSnippet(run, weightsName);
  }
  if (isHybridRun(run)) {
    return hybridSnippet(run, scriptName, weightsName);
  }
  const pre = run.state?.preprocessing ?? {};
  const plan: Partial<TrainingPlan> = run.plan ?? {};
  const module = scriptName.replace(/\.py$/, '');
  const mean = numberList(pre.mean);
  const std = numberList(pre.std);
  const classNames =
    stringList(pre.class_names) ?? run.state?.class_names ?? plan.class_names ?? null;
  const image =
    pre.kind === 'image'
      ? (pre as { channels?: number; height?: number; width?: number; layout?: string })
      : (plan.image ?? null);

  const lines = [
    'import torch',
    ...(image ? ['import torchvision.transforms.functional as TF', 'from PIL import Image'] : []),
    '',
    `from ${module} import NeuralNetwork  # the downloaded script`,
    '',
    'model = NeuralNetwork()',
    `model.load_state_dict(torch.load("${weightsName}", map_location="cpu"))`,
    'model.eval()',
    '',
  ];

  if (pre.kind === 'demo' || run.dataset.kind === 'random') {
    const shape = plan.inputs?.[0]?.shape;
    lines.push(
      '# Trained on random test data: good for testing, not for real predictions.',
      `x = torch.randn(1, ${shape && shape.length > 0 ? shape.join(', ') : '...'})`
    );
  } else if (image) {
    const mode = image.channels === 3 ? 'RGB' : 'L';
    lines.push(
      '# Prepare an image exactly like during training:',
      `image = Image.open("example.png").convert("${mode}")`,
      `image = image.resize((${image.width}, ${image.height}), Image.BILINEAR)`,
      'x = TF.to_tensor(image)  # channels × height × width, pixels scaled to 0..1'
    );
    if (mean && std) {
      lines.push(`x = TF.normalize(x, mean=${pyList(mean)}, std=${pyList(std)})`);
    }
    if (image.layout === 'flat') {
      lines.push('x = x.flatten()');
    } else if (image.layout === 'hw') {
      lines.push('x = x[0]  # the network expects height × width');
    }
    lines.push('x = x.unsqueeze(0)  # a batch of one image');
  } else if (pre.kind === 'tabular') {
    const columns = stringList(pre.columns) ?? [];
    lines.push(
      `# One row of features in the order of the CSV columns:`,
      `# ${columns.join(', ')}`,
      `features = [0.0] * ${columns.length || mean?.length || 1}  # replace with your values`
    );
    if (mean && std) {
      lines.push(
        '# Standardise them like during training:',
        `mean = torch.tensor(${pyList(mean)})`,
        `std = torch.tensor(${pyList(std)})`,
        'x = (torch.tensor([features]) - mean) / std'
      );
    } else {
      lines.push('x = torch.tensor([features])');
    }
  } else {
    lines.push('x = ...  # a batch of inputs, prepared like the training data');
    if (Object.keys(pre).length > 0) {
      lines.push(`# Preprocessing used in training: ${JSON.stringify(pre)}`);
    }
  }

  lines.push('', 'with torch.no_grad():', '    output = model(x)');
  const targetMean = pre.target_mean;
  const targetStd = pre.target_std;
  const mask = plan.targets?.[0]?.kind === 'mask' ? plan.targets[0] : null;
  if (mask && classNames && pre.kind !== 'demo') {
    // Segmentation: one class per pixel, saved as an image whose pixel values are the classes.
    lines.push(
      '',
      `classes = ${pyStrings(classNames)}`,
      mask.binary
        ? 'mask = (output[0, 0] > 0).to(torch.uint8)  # 1 where the score is positive'
        : 'mask = output.argmax(dim=1)[0].to(torch.uint8)  # the class of every pixel',
      'for index, name in enumerate(classes):',
      '    print(f"{name}: {(mask == index).float().mean().item():.1%} of the pixels")',
      'Image.fromarray(mask.numpy()).save("mask.png")'
    );
  } else if (classNames && classNames.length > 0 && pre.kind !== 'demo') {
    lines.push(
      '',
      `classes = ${pyStrings(classNames)}`,
      'print(classes[output.argmax(dim=1).item()])'
    );
  } else if (typeof targetMean === 'number' && typeof targetStd === 'number') {
    lines.push(
      '',
      '# The network learned standardised targets; convert back to the units of the CSV:',
      `print(output.item() * ${Number(targetStd.toPrecision(6))} + ${Number(targetMean.toPrecision(6))})`
    );
  } else {
    lines.push('print(output)');
  }
  return `${lines.join('\n')}\n`;
}

/**
 * Python code that loads a fitted classical model (the scikit-learn pipeline saved with
 * joblib) and predicts one row, like `inference.usage_snippet` on the server. The pipeline
 * standardises the features itself; `state.preprocessing` gives their order.
 */
/**
 * A hybrid network from its ZIP file (`archiveName`): the neural layers compute the features
 * of the rows, the classical model predicts from them.
 */
export function hybridSnippet(run: RunDetail, scriptName: string, archiveName: string): string {
  const pre = run.state?.preprocessing ?? {};
  const stem = archiveName.replace(/\.zip$/, '');
  const module = scriptName.replace(/\.py$/, '');
  const columns = stringList(pre.columns);
  const mean = numberList(pre.mean);
  const std = numberList(pre.std);
  const lines = [
    'import joblib',
    'import torch',
    `from ${module} import FeatureExtractor  # ${module}.py from the ZIP file`,
    '',
    'extractor = FeatureExtractor()',
    `checkpoint = torch.load("${stem}.features.pt", map_location="cpu", weights_only=True)`,
    'extractor.load_state_dict(checkpoint["state_dict"])',
    'extractor.eval()',
    `bundle = joblib.load("${stem}.joblib")  # a pickle: only load files you trust`,
    'model = bundle["model"]  # fitted on the learned features',
    '',
  ];
  if (pre.kind === 'tabular' && columns && mean && std) {
    lines.push(
      `# Input columns in this order: ${columns.join(', ')}`,
      `MEAN = torch.tensor(${pyList(mean)})`,
      `STD = torch.tensor(${pyList(std)})`,
      `rows = [${pyList(mean)}]  # one list of ${columns.length} values per sample`,
      'x = (torch.tensor(rows, dtype=torch.float32) - MEAN) / STD'
    );
  } else {
    const shape = run.plan?.inputs?.[0]?.shape ?? [];
    lines.push(`x = torch.randn(1, ${shape.join(', ')})  # prepared like the training inputs`);
  }
  lines.push(
    'with torch.no_grad():',
    '    features = extractor(x).double().numpy()  # the learned features'
  );
  const target = typeof pre.target === 'string' ? pre.target : 'target';
  if (run.task === 'classification' || run.plan?.classical?.task === 'classification') {
    lines.push(
      "probabilities = model.predict_proba(features)  # one column per bundle['class_names']",
      'print([bundle["class_names"][i] for i in probabilities.argmax(axis=1)])'
    );
  } else {
    lines.push(`print(model.predict(features).tolist())  # predicted ${target}`);
  }
  return `${lines.join('\n')}\n`;
}

export function classicalSnippet(run: RunDetail, modelName: string): string {
  const pre = run.state?.preprocessing ?? {};
  const classical = run.plan?.classical ?? null;
  const estimator =
    classical?.estimator ??
    run.state?.classical?.estimator ??
    i18n.t('ui.training.RunView.theModel');
  const four = (values: number[]) => `[${values.map((v) => Number(v.toPrecision(4))).join(', ')}]`;
  const columns = stringList(pre.columns);
  const mean = numberList(pre.mean);
  const lines = [
    'import joblib',
    '',
    `bundle = joblib.load("${modelName}")  # a pickle: only load files you trust`,
    `model = bundle["model"]  # scikit-learn Pipeline: StandardScaler, then ${estimator}`,
    '',
  ];
  if (pre.kind === 'tabular' && columns && mean) {
    lines.push(
      `# Features in this order: ${columns.join(', ')}`,
      `rows = [${four(mean)}]  # one list of ${columns.length} values per sample, as in the CSV`
    );
  } else {
    const n = run.plan?.inputs?.[0]?.shape?.[0] ?? 1;
    lines.push(
      '# Trained on random test data: the predictions mean nothing.',
      `rows = [${four(Array<number>(n).fill(0))}]  # one list of ${n} values per sample`
    );
  }
  const target = typeof pre.target === 'string' ? pre.target : 'target';
  const classification =
    run.task === 'classification' ||
    classical?.task === 'classification' ||
    (stringList(pre.class_names)?.length ?? 0) > 0;
  if (classification) {
    lines.push(
      "probabilities = model.predict_proba(rows)  # one column per bundle['class_names']",
      'print([bundle["class_names"][i] for i in probabilities.argmax(axis=1)])'
    );
  } else if ((classical?.type ?? estimator) === 'GaussianProcessRegressor') {
    lines.push(
      'mean, std = model.predict(rows, return_std=True)',
      `print(mean.tolist(), std.tolist())  # predicted ${target} and its uncertainty`
    );
  } else {
    lines.push(`print(model.predict(rows).tolist())  # predicted ${target}`);
  }
  return `${lines.join('\n')}\n`;
}
