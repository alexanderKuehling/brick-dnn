/**
 * Hyperparameter search: the objective metrics that rank the trials, and what a search of a
 * classical model can vary (see docs/training.md#hyperparameter-search). The same as
 * backend/brickdnn/training/objectives.py and classical_tuning.py; the server checks again.
 */
import type {
  ClassicalTuningSpace,
  ClassicalValue,
  TrainingPlan,
  TrainingTask,
  TuningMetric,
  TuningRange,
} from '@/api/types';
import { currentLanguage, currentLocale, i18n } from '@/i18n';

// --------------------------------------------------------------------------
// Objective metrics
// --------------------------------------------------------------------------

export interface MetricInfo {
  name: TuningMetric;
  label: string;
  /** True: higher is better. */
  maximize: boolean;
  /** null: any task. */
  task: 'classification' | 'regression' | 'segmentation' | null;
  /** Needs exactly two classes. */
  binary: boolean;
  /** Shown as a percentage. */
  percent: boolean;
}

export const METRICS: MetricInfo[] = [
  {
    name: 'loss',
    get label() {
      return i18n.t('ui.training.search.loss');
    },
    maximize: false,
    task: null,
    binary: false,
    percent: false,
  },
  {
    name: 'accuracy',
    get label() {
      return i18n.t('ui.training.search.accuracy');
    },
    maximize: true,
    task: 'classification',
    binary: false,
    percent: true,
  },
  {
    name: 'balanced_accuracy',
    get label() {
      return i18n.t('ui.training.search.balancedAccuracy');
    },
    maximize: true,
    task: 'classification',
    binary: false,
    percent: true,
  },
  {
    name: 'macro_f1',
    get label() {
      return i18n.t('ui.training.search.macroF1');
    },
    maximize: true,
    task: 'classification',
    binary: false,
    percent: false,
  },
  {
    name: 'roc_auc',
    label: 'ROC AUC',
    maximize: true,
    task: 'classification',
    binary: true,
    percent: false,
  },
  {
    name: 'pr_auc',
    label: 'PR AUC',
    maximize: true,
    task: 'classification',
    binary: true,
    percent: false,
  },
  {
    name: 'rmse',
    label: 'RMSE',
    maximize: false,
    task: 'regression',
    binary: false,
    percent: false,
  },
  { name: 'mae', label: 'MAE', maximize: false, task: 'regression', binary: false, percent: false },
  { name: 'r2', label: 'R²', maximize: true, task: 'regression', binary: false, percent: false },
  // Without the background where there is one.
  { name: 'iou', label: 'IoU', maximize: true, task: 'segmentation', binary: false, percent: true },
  {
    name: 'dice',
    label: 'Dice',
    maximize: true,
    task: 'segmentation',
    binary: false,
    percent: true,
  },
];

export function metricInfo(name: TuningMetric | null | undefined): MetricInfo {
  return METRICS.find((metric) => metric.name === name) ?? METRICS[0];
}

/**
 * The metrics a search can rank its trials by: the loss always; the others need a single
 * class output (classification), a single value (regression) or a class for every pixel
 * (segmentation), ROC and PR AUC two classes.
 * `task` comes from the training check (null: not known yet, only the loss).
 */
export function availableMetrics(
  task: TrainingTask | 'classification' | 'regression' | null | undefined,
  numClasses: number | null | undefined
): MetricInfo[] {
  return METRICS.filter(
    (metric) =>
      metric.task === null || (metric.task === task && (!metric.binary || numClasses === 2))
  );
}

/**
 * "classification" or "regression" for a single class output or a single value (the runs
 * with a final evaluation), otherwise null (segmentation, several outputs).
 */
export function evaluationTask(plan: TrainingPlan): 'classification' | 'regression' | null {
  if (plan.targets.length !== 1) {
    return null;
  }
  const target = plan.targets[0];
  if (target.kind === 'class') {
    return 'classification';
  }
  if (target.kind === 'value' && target.shape.reduce((a, b) => a * b, 1) === 1) {
    return 'regression';
  }
  return null;
}

/** The metrics a search on the data of `plan` can rank by (null plan: not known yet). */
export function planMetrics(plan: TrainingPlan | null | undefined): MetricInfo[] | null {
  if (!plan) {
    return null;
  }
  const task = plan.task === 'segmentation' ? plan.task : evaluationTask(plan);
  return availableMetrics(task, plan.num_classes);
}

/** Labels that are names and keep their capital letter. */
const NAMES: TuningMetric[] = ['iou', 'dice'];

/** The metric inside a sentence: "balanced accuracy", "macro F1", "ROC AUC", "the loss". */
export function metricInSentence(name: TuningMetric | null | undefined): string {
  const { name: metric, label } = metricInfo(name);
  if (metric === 'loss') {
    return i18n.t('ui.training.search.theLoss');
  }
  // German nouns keep their capital letter.
  return currentLanguage() === 'en' && /^[A-Z][a-z]/.test(label) && !NAMES.includes(metric)
    ? label[0].toLowerCase() + label.slice(1)
    : label;
}

/** "higher is better" or "lower is better". */
export function metricDirection(name: TuningMetric | null | undefined): string {
  return metricInfo(name).maximize
    ? i18n.t('ui.training.search.higherIsBetter')
    : i18n.t('ui.training.search.lowerIsBetter');
}

/** A value of the metric as shown in tables: "93.1%", "0.912" or "–". */
export function formatMetricValue(
  name: TuningMetric | null | undefined,
  value: number | null | undefined
): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '–';
  }
  if (metricInfo(name).percent) {
    return value.toLocaleString(currentLocale(), {
      style: 'percent',
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
  }
  return value.toLocaleString(currentLocale(), { maximumSignificantDigits: 4 });
}

// --------------------------------------------------------------------------
// Classical models
// --------------------------------------------------------------------------

/** A brick parameter a classical search can vary. */
export interface Tunable {
  name: string;
  label: string;
  kind: 'float' | 'int' | 'choice' | 'bool' | 'gamma';
  min: number;
  max: number;
  /** `min` itself is not allowed (e.g. C > 0). */
  minExclusive: boolean;
  /** How a range is drawn by default. */
  scale: 'log' | 'linear';
  /** choice and bool: the values to tick; gamma: the names besides numbers. */
  options: ClassicalValue[];
  /** A list may hold "none" (null: no limit). */
  none: boolean;
  /** What the form suggests. */
  default: TuningRange | ClassicalValue[];
  help?: string;
}

/** `label`: the label in the language of the app, read when it is shown. */
const tunable = (
  name: string,
  label: () => string,
  kind: Tunable['kind'],
  defaults: Tunable['default'],
  extra: Partial<Tunable> = {}
): Tunable => ({
  name,
  get label() {
    return label();
  },
  kind,
  min: 0,
  max: 1e6,
  minExclusive: false,
  scale: 'log',
  options: [],
  none: false,
  default: defaults,
  ...extra,
});

const CLASS_WEIGHT = tunable(
  'class_weight',
  () => i18n.t('ui.training.search.classWeights'),
  'choice',
  ['none', 'balanced'],
  {
    options: ['none', 'balanced'],
  }
);
const BOOSTING = [
  tunable(
    'learning_rate',
    () => i18n.t('ui.training.search.learningRate'),
    'float',
    { min: 0.01, max: 0.3 },
    { max: 10, minExclusive: true }
  ),
  tunable('max_iter', () => i18n.t('ui.training.search.maxIterations'), 'int', [100, 200, 500], {
    min: 1,
    max: 10_000,
  }),
  tunable(
    'max_leaf_nodes',
    () => i18n.t('ui.training.search.maxLeavesPerTree'),
    'int',
    { min: 15, max: 127 },
    { min: 2, max: 4096 }
  ),
  tunable('max_depth', () => i18n.t('ui.training.search.maxDepth'), 'int', [null, 3, 6], {
    min: 1,
    max: 100,
    none: true,
    get help() {
      return i18n.t('ui.training.search.noneNoLimit');
    },
  }),
  tunable(
    'min_samples_leaf',
    () => i18n.t('ui.training.search.minRowsPerLeaf'),
    'int',
    { min: 5, max: 100 },
    { min: 1 }
  ),
  tunable(
    'l2_regularization',
    () => i18n.t('ui.training.search.l2Regularisation'),
    'float',
    [0, 0.1, 1, 10],
    { max: 1e4 }
  ),
];
// XGBoost, LightGBM, CatBoost (classical_tuning.py): early stopping picks the trees.
type SearchLabel =
  | 'classWeights'
  | 'columnSample'
  | 'depth'
  | 'l1Regularisation'
  | 'l2Regularisation'
  | 'learningRate'
  | 'maxDepth'
  | 'maxLeavesPerTree'
  | 'maxTrees'
  | 'minChildWeight'
  | 'minRowsPerLeaf'
  | 'positiveClassWeight'
  | 'rowSample';
/** A label of ui.training.search, read when it is shown. */
const label = (key: SearchLabel) => () => i18n.t(`ui.training.search.${key}`);
const LIBRARY_RATE = tunable(
  'learning_rate',
  label('learningRate'),
  'float',
  { min: 0.01, max: 0.3 },
  { max: 10, minExclusive: true }
);
const libraryTrees = (name: string, values: number[]) =>
  tunable(name, label('maxTrees'), 'int', values, { min: 1, max: 20_000 });
const share = (name: string, key: SearchLabel) =>
  tunable(
    name,
    label(key),
    'float',
    { min: 0.5, max: 1 },
    { max: 1, minExclusive: true, scale: 'linear' }
  );
const XGBOOST = [
  LIBRARY_RATE,
  libraryTrees('n_estimators', [200, 500, 1000]),
  tunable('max_depth', label('maxDepth'), 'int', [3, 6, 9], { min: 1, max: 30 }),
  tunable('min_child_weight', label('minChildWeight'), 'float', { min: 1, max: 10 }, { max: 1e4 }),
  share('subsample', 'rowSample'),
  share('colsample_bytree', 'columnSample'),
  tunable('reg_alpha', label('l1Regularisation'), 'float', [0, 0.1, 1], { max: 1e4 }),
  tunable('reg_lambda', label('l2Regularisation'), 'float', [0.1, 1, 10], { max: 1e4 }),
];
const LIGHTGBM = [
  LIBRARY_RATE,
  libraryTrees('n_estimators', [200, 500, 1000]),
  tunable(
    'num_leaves',
    label('maxLeavesPerTree'),
    'int',
    { min: 15, max: 127 },
    { min: 2, max: 131_072 }
  ),
  tunable('max_depth', label('maxDepth'), 'int', [null, 6, 10], {
    min: 1,
    max: 100,
    none: true,
    get help() {
      return i18n.t('ui.training.search.noneNoLimit');
    },
  }),
  tunable('min_child_samples', label('minRowsPerLeaf'), 'int', { min: 5, max: 100 }, { min: 1 }),
  share('subsample', 'rowSample'),
  share('colsample_bytree', 'columnSample'),
  tunable('reg_alpha', label('l1Regularisation'), 'float', [0, 0.1, 1], { max: 1e4 }),
  tunable('reg_lambda', label('l2Regularisation'), 'float', [0, 0.1, 1, 10], { max: 1e4 }),
];
const CATBOOST = [
  LIBRARY_RATE,
  libraryTrees('iterations', [500, 1000, 2000]),
  tunable('depth', label('depth'), 'int', [4, 6, 8], { min: 1, max: 16 }),
  tunable('l2_leaf_reg', label('l2Regularisation'), 'float', { min: 1, max: 10 }, { max: 1e4 }),
];
const SVM = [
  tunable('C', () => 'C', 'float', { min: 0.1, max: 100 }, { minExclusive: true }),
  tunable(
    'gamma',
    () => i18n.t('ui.training.search.gamma'),
    'gamma',
    { min: 0.001, max: 1 },
    {
      max: 1e4,
      minExclusive: true,
      options: ['scale', 'auto'],
      get help() {
        return i18n.t('ui.training.search.numbersOrScaleAndAuto');
      },
    }
  ),
  tunable('kernel', () => i18n.t('ui.training.search.kernel'), 'choice', ['rbf', 'linear'], {
    options: ['linear', 'poly', 'rbf', 'sigmoid'],
  }),
];
const RESTARTS = tunable(
  'n_restarts_optimizer',
  () => i18n.t('ui.training.search.optimizerRestarts'),
  'int',
  [0, 2, 5],
  {
    max: 20,
    scale: 'linear',
  }
);

/** What each classical model can tune, by brick type. */
export const CLASSICAL_TUNABLES: Record<string, Tunable[]> = {
  HistGradientBoostingRegressor: BOOSTING,
  HistGradientBoostingClassifier: [...BOOSTING, CLASS_WEIGHT],
  XGBRegressor: XGBOOST,
  XGBClassifier: [
    ...XGBOOST,
    tunable('scale_pos_weight', label('positiveClassWeight'), 'float', [1, 5, 20], {
      minExclusive: true,
    }),
  ],
  LGBMRegressor: LIGHTGBM,
  LGBMClassifier: [...LIGHTGBM, CLASS_WEIGHT],
  CatBoostRegressor: CATBOOST,
  CatBoostClassifier: [
    ...CATBOOST,
    tunable('auto_class_weights', label('classWeights'), 'choice', ['none', 'Balanced'], {
      options: ['none', 'Balanced', 'SqrtBalanced'],
    }),
  ],
  SVR: [
    ...SVM,
    tunable('epsilon', () => i18n.t('ui.training.search.epsilon'), 'float', { min: 0.01, max: 1 }),
  ],
  SVC: [...SVM, CLASS_WEIGHT],
  GaussianProcessRegressor: [
    tunable(
      'alpha',
      () => i18n.t('ui.training.search.alpha'),
      'float',
      { min: 1e-10, max: 0.01 },
      { max: 1e3 }
    ),
    tunable(
      'normalize_y',
      () => i18n.t('ui.training.search.normalizeTargets'),
      'bool',
      [true, false],
      {
        options: [true, false],
      }
    ),
    RESTARTS,
  ],
  GaussianProcessClassifier: [RESTARTS],
};

/** What a search of each model varies unless the user chooses otherwise. */
export const DEFAULT_CLASSICAL_PARAMS: Record<string, string[]> = {
  HistGradientBoostingRegressor: ['learning_rate', 'max_leaf_nodes', 'min_samples_leaf'],
  HistGradientBoostingClassifier: ['learning_rate', 'max_leaf_nodes', 'min_samples_leaf'],
  XGBRegressor: ['learning_rate', 'max_depth', 'min_child_weight'],
  XGBClassifier: ['learning_rate', 'max_depth', 'min_child_weight'],
  LGBMRegressor: ['learning_rate', 'num_leaves', 'min_child_samples'],
  LGBMClassifier: ['learning_rate', 'num_leaves', 'min_child_samples'],
  CatBoostRegressor: ['learning_rate', 'depth', 'l2_leaf_reg'],
  CatBoostClassifier: ['learning_rate', 'depth', 'l2_leaf_reg'],
  SVR: ['C', 'gamma'],
  SVC: ['C', 'gamma'],
  GaussianProcessRegressor: ['alpha'],
  GaussianProcessClassifier: ['n_restarts_optimizer'],
};

/** The label of a classical model's parameter, in the language of the app; null if unknown. */
export function classicalParamLabel(name: string): string | null {
  for (const items of Object.values(CLASSICAL_TUNABLES)) {
    const item = items.find((tunable) => tunable.name === name);
    if (item) {
      return item.label;
    }
  }
  return null;
}

export const FOLDS = { min: 2, max: 10, default: 5 } as const;

/** A tick-able parameter in the settings form. */
export interface ParamState {
  on: boolean;
  /** Numbers: a range (random search only) or a list. */
  mode: 'range' | 'list';
  min: number | string;
  max: number | string;
  scale: 'log' | 'linear';
  /** Numbers as typed, separated by commas ("0, 0.1, 1"; "none" where allowed). */
  text: string;
  /** choice and bool parameters: the ticked options (as strings). */
  choices: string[];
}

const valueText = (value: ClassicalValue) => (value === null ? 'none' : String(value));

/** The form state of a parameter from its defaults (ticked if `on`). */
export function defaultParamState(item: Tunable, on: boolean): ParamState {
  const range = !Array.isArray(item.default) ? item.default : null;
  const list = Array.isArray(item.default) ? item.default : null;
  return {
    on,
    mode: range ? 'range' : 'list',
    min: range ? range.min : '',
    max: range ? range.max : '',
    scale: item.scale,
    // A grid needs lists: a range starts as a list of its two ends.
    text: range
      ? `${range.min}, ${range.max}`
      : list && item.kind !== 'choice' && item.kind !== 'bool'
        ? list.map(valueText).join(', ')
        : '',
    choices: list && (item.kind === 'choice' || item.kind === 'bool') ? list.map(String) : [],
  };
}

/** The form state of every parameter of `model`, with what was saved before. */
export function paramStates(
  model: string,
  saved: Record<string, Partial<ParamState>> | undefined
): Record<string, ParamState> {
  const defaults = DEFAULT_CLASSICAL_PARAMS[model] ?? [];
  return Object.fromEntries(
    (CLASSICAL_TUNABLES[model] ?? []).map((item) => {
      const base = defaultParamState(item, defaults.includes(item.name));
      const kept = saved?.[item.name];
      return [item.name, kept && typeof kept === 'object' ? { ...base, ...kept } : base];
    })
  );
}

/** A number field: '' for empty, NaN for not a number. */
function parseNumber(value: number | string): number | '' {
  if (typeof value === 'number') {
    return value;
  }
  const text = value.trim().replace(/[\s,]/g, '');
  return text === '' ? '' : Number(text);
}

function checkNumber(item: Tunable, value: number): string | null {
  if (!Number.isFinite(value)) {
    return i18n.t('ui.training.search.enterNumbers');
  }
  if (item.kind === 'int' && !Number.isInteger(value)) {
    return i18n.t('ui.training.search.wholeNumbers');
  }
  const low = item.minExclusive ? value <= item.min : value < item.min;
  if (low || value > item.max) {
    const bound = item.minExclusive
      ? i18n.t('ui.training.search.greaterThan')
      : i18n.t('ui.training.search.atLeast');
    return i18n.t('ui.training.search.atMost', {
      bound,
      min: item.min.toLocaleString(currentLocale()),
      max: item.max.toLocaleString(currentLocale()),
    });
  }
  return null;
}

/** The values of a list as the API takes them; an error message if one is wrong. */
export function parseList(item: Tunable, state: ParamState): ClassicalValue[] | string {
  if (item.kind === 'choice' || item.kind === 'bool') {
    if (state.choices.length === 0) {
      return i18n.t('ui.training.search.chooseAtLeastOne');
    }
    return item.options.filter((option) => state.choices.includes(String(option)));
  }
  const parts = state.text
    .split(/[,;\s]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return i18n.t('ui.training.search.enterAtLeastOneValue');
  }
  const values: ClassicalValue[] = [];
  for (const part of parts) {
    const word = part.toLowerCase();
    if (item.none && word === 'none') {
      values.push(null);
    } else if (item.kind === 'gamma' && item.options.includes(word)) {
      values.push(word);
    } else {
      const number = Number(part);
      const error = checkNumber(item, number);
      if (error) {
        return `${part}: ${error.toLowerCase()}`;
      }
      values.push(number);
    }
  }
  return [...new Set(values)];
}

/** Problems with the range of a parameter (null: fine). */
export function rangeError(item: Tunable, state: ParamState): string | null {
  const lo = parseNumber(state.min);
  const hi = parseNumber(state.max);
  if (lo === '' || hi === '') {
    return i18n.t('ui.training.search.enterBothEnds');
  }
  const error = checkNumber(item, lo) ?? checkNumber(item, hi);
  if (error) {
    return error;
  }
  if (lo > hi) {
    return i18n.t('ui.training.search.theMinimumIsLargerThan');
  }
  if (state.scale === 'log' && lo <= 0) {
    return i18n.t('ui.training.search.aLogRangeNeedsA');
  }
  return null;
}

/** Whether a parameter is given as a range (numbers in a random search only). */
export function usesRange(item: Tunable, state: ParamState, grid: boolean): boolean {
  return !grid && state.mode === 'range' && item.kind !== 'choice' && item.kind !== 'bool';
}

/** The search space of the ticked parameters for the API. */
export function classicalSpace(
  model: string,
  states: Record<string, ParamState>,
  grid: boolean
): ClassicalTuningSpace {
  const space: ClassicalTuningSpace = {};
  for (const item of CLASSICAL_TUNABLES[model] ?? []) {
    const state = states[item.name];
    if (!state?.on) {
      continue;
    }
    if (usesRange(item, state, grid)) {
      const lo = parseNumber(state.min);
      const hi = parseNumber(state.max);
      space[item.name] = {
        min: typeof lo === 'number' ? lo : 0,
        max: typeof hi === 'number' ? hi : 0,
        ...(state.scale === 'linear' ? { scale: 'linear' as const } : {}),
      };
    } else {
      const values = parseList(item, state);
      space[item.name] = typeof values === 'string' ? [] : values;
    }
  }
  return space;
}

/** Combinations of the listed values, or null if a range makes them unlimited. */
export function classicalCombinations(
  model: string,
  states: Record<string, ParamState>,
  grid: boolean
): number | null {
  let count = 1;
  for (const item of CLASSICAL_TUNABLES[model] ?? []) {
    const state = states[item.name];
    if (!state?.on) {
      continue;
    }
    if (usesRange(item, state, grid)) {
      return null;
    }
    const values = parseList(item, state);
    count *= typeof values === 'string' ? 0 : values.length;
  }
  return count;
}
