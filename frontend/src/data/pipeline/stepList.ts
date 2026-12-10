/** Editing the step list: moving, duplicating, removing, and the status shown per step. */
import type { PipelineStep, StepCatalog, StepReport } from '@/api/types';
import type { StatusKind } from '@/components/status';
import { i18n } from '@/i18n';
import { newStepId, stepSpec, stepStage } from '../steps';

/** Same limit as the server (`pipeline.MAX_STEPS`). */
export const MAX_STEPS = 100;

export function isCombineStep(catalog: StepCatalog, step: PipelineStep): boolean {
  return Boolean(stepSpec(catalog, step.type)?.combine);
}

/**
 * Whether the step at `index` can move by `delta` (-1 up, +1 down). Combine steps (join,
 * append) must stay in front of all other steps and the steps that run before the split right
 * behind them, so steps of different stages never swap.
 */
export function canMoveStep(
  catalog: StepCatalog,
  steps: PipelineStep[],
  index: number,
  delta: -1 | 1
): boolean {
  const target = index + delta;
  if (index < 0 || index >= steps.length || target < 0 || target >= steps.length) {
    return false;
  }
  return stepStage(catalog, steps[index].type) === stepStage(catalog, steps[target].type);
}

export function moveStep(
  catalog: StepCatalog,
  steps: PipelineStep[],
  index: number,
  delta: -1 | 1
): PipelineStep[] {
  if (!canMoveStep(catalog, steps, index, delta)) {
    return steps;
  }
  const next = [...steps];
  [next[index], next[index + delta]] = [next[index + delta], next[index]];
  return next;
}

/**
 * A copy of the step right after it (with a new id and its own params). `reserved`: ids the
 * copy must not get (see `newStepId`).
 */
export function duplicateStep(
  steps: PipelineStep[],
  index: number,
  reserved: Iterable<string> = []
): PipelineStep[] {
  const original = steps[index];
  if (!original) {
    return steps;
  }
  const copy: PipelineStep = {
    ...original,
    id: newStepId(steps, reserved),
    params: structuredClone(original.params),
  };
  return [...steps.slice(0, index + 1), copy, ...steps.slice(index + 1)];
}

/**
 * Put a removed step back at (about) its old place, keeping combine steps first. It keeps its
 * id unless another step has it by now; `reserved` as for `duplicateStep`.
 */
export function restoreStep(
  catalog: StepCatalog,
  steps: PipelineStep[],
  step: PipelineStep,
  index: number,
  reserved: Iterable<string> = []
): PipelineStep[] {
  const stage = stepStage(catalog, step.type);
  const before = steps.filter((s) => stepStage(catalog, s.type) < stage).length;
  const upTo = steps.filter((s) => stepStage(catalog, s.type) <= stage).length;
  const position = Math.min(Math.max(index, before), upTo);
  const restored = steps.some((s) => s.id === step.id)
    ? { ...step, id: newStepId(steps, reserved) }
    : step;
  return [...steps.slice(0, position), restored, ...steps.slice(position)];
}

export type StepDisplayStatus = StepReport['status'] | 'waiting';

export const STATUS_LABELS: Record<StepDisplayStatus, string> = {
  ok: 'OK',
  get error() {
    return i18n.t('ui.data.stepList.error');
  },
  get skipped() {
    return i18n.t('ui.data.stepList.skipped');
  },
  get disabled() {
    return i18n.t('ui.data.stepList.off');
  },
  get not_run() {
    return i18n.t('ui.data.stepList.notRun');
  },
  get waiting() {
    return i18n.t('ui.data.stepList.waiting');
  },
};

/**
 * The sign of each status (components/status). Quiet when all is well: only a failed step is
 * red, so it stands out in a long list.
 */
export const STATUS_KINDS: Record<StepDisplayStatus, StatusKind> = {
  ok: 'done',
  error: 'failed',
  skipped: 'stopped',
  disabled: 'stopped',
  not_run: 'stopped',
  waiting: 'waiting',
};

export const STATUS_HINTS: Record<StepDisplayStatus, string> = {
  get ok() {
    return i18n.t('ui.data.stepList.theStepRanWithoutProblems');
  },
  get error() {
    return i18n.t('ui.data.stepList.theStepFailedTheData');
  },
  get skipped() {
    return i18n.t('ui.data.stepList.notRunBecauseAnEarlier');
  },
  get disabled() {
    return i18n.t('ui.data.stepList.turnedOffTheDataPasses');
  },
  get not_run() {
    return i18n.t('ui.data.stepList.notRunThePreviewShows');
  },
  get waiting() {
    return i18n.t('ui.data.stepList.waitingForThePreview');
  },
};

/** The status to show: the step's own switch wins over an older report. */
export function stepStatus(step: PipelineStep, report: StepReport | undefined): StepDisplayStatus {
  if (!step.enabled) {
    return 'disabled';
  }
  if (!report || report.type !== step.type || report.status === 'disabled') {
    return 'waiting';
  }
  return report.status;
}
