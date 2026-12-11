import { useEffect, useId, useRef, useState } from 'react';
import { IconArrowBackUp, IconEye } from '@tabler/icons-react';
import { Button, Group, Loader, Paper, Stack, Text, Title, VisuallyHidden } from '@mantine/core';
import type {
  ColumnInfo,
  DataSource,
  PipelineStep,
  PrepSettings,
  SplitInfo,
  StepCatalog,
  StepReport,
  StepSpec,
} from '@/api/types';
import { i18n, useTranslation } from '@/i18n';
import { usePrepAccess } from '../prepAccess';
import { columnsBefore, finalColumns, insertStep, stepSpec } from '../steps';
import { AddStepMenu } from './AddStepMenu';
import { StepCard } from './StepCard';
import { canMoveStep, duplicateStep, MAX_STEPS, moveStep, restoreStep } from './stepList';
import { TargetSplitCard } from './TargetSplitCard';
import classes from './PipelineEditor.module.css';

export interface PipelineEditorProps {
  catalog: StepCatalog;
  steps: PipelineStep[];
  onStepsChange: (steps: PipelineStep[]) => void;
  settings: PrepSettings;
  onSettingsChange: (settings: PrepSettings) => void;
  /** Reports of the last preview, by step id. */
  reports: Record<string, StepReport>;
  /** Columns of the main source (input of the first step). */
  sourceColumns: ColumnInfo[];
  /** All data sources of the user (for join / append). */
  sources: DataSource[];
  currentSourceId: number;
  /** Step whose output is previewed (null: the end of the pipeline). */
  upto: string | null;
  onUptoChange: (id: string | null) => void;
  previewing: boolean;
  /** Resolved task from the preview. */
  task: 'classification' | 'regression' | null;
  splitCounts: number[] | null;
  /** Where and how the last preview assigned the split (group split). */
  splitInfo?: SplitInfo | null;
}

/** How long "Undo" stays available after deleting a step. */
const UNDO_MS = 10_000;

/** Target & split settings and the list of preparation steps with their reports. */
export function PipelineEditor({
  catalog,
  steps,
  onStepsChange,
  settings,
  onSettingsChange,
  reports,
  sourceColumns,
  sources,
  currentSourceId,
  upto,
  onUptoChange,
  previewing,
  task,
  splitCounts,
  splitInfo = null,
}: PipelineEditorProps) {
  useTranslation();
  const headingId = useId();
  // Viewers of a shared preparation look at the steps; others only use the main table.
  const { readOnly, sharedBy } = usePrepAccess();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [added, setAdded] = useState<string | null>(null);
  const [deleted, setDeleted] = useState<{ step: PipelineStep; index: number } | null>(null);
  // Every step id used so far: new steps never get the id of a deleted one.
  const usedIds = useRef(new Set<string>());

  useEffect(() => {
    for (const step of steps) {
      usedIds.current.add(step.id);
    }
  }, [steps]);

  /** Ids new steps must not get (deleted steps, steps with a report). */
  const reservedIds = () => [...usedIds.current, ...Object.keys(reports)];

  useEffect(() => {
    if (!deleted) {
      return undefined;
    }
    const timer = window.setTimeout(() => setDeleted(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [deleted]);

  const hasOtherSources = sources.some((source) => source.id !== currentSourceId);
  const limit =
    steps.length >= MAX_STEPS
      ? i18n.t('ui.data.PipelineEditor.aPreparationCanHaveAtMost', { max: MAX_STEPS })
      : null;
  const uptoIndex = upto === null ? -1 : steps.findIndex((step) => step.id === upto);

  const toggle = (id: string) => {
    const next = new Set(expanded);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setExpanded(next);
  };

  const addStep = (spec: StepSpec, params: Record<string, unknown> = {}) => {
    const next = insertStep(catalog, steps, { type: spec.type, params }, null, {
      reserved: reservedIds(),
    });
    const created = next.find((step) => !steps.some((old) => old.id === step.id));
    onStepsChange(next);
    if (created) {
      // New steps open their settings, which usually need a choice (columns …).
      setExpanded(new Set(expanded).add(created.id));
      setAdded(created.id);
    }
  };

  const replace = (index: number, step: PipelineStep) =>
    onStepsChange(steps.map((s, i) => (i === index ? step : s)));

  const remove = (index: number) => {
    const step = steps[index];
    onStepsChange(steps.filter((_, i) => i !== index));
    setDeleted({ step, index });
    if (upto === step.id) {
      onUptoChange(null);
    }
  };

  const undo = () => {
    if (deleted) {
      onStepsChange(restoreStep(catalog, steps, deleted.step, deleted.index, reservedIds()));
      setDeleted(null);
    }
  };

  // The target can come from another table: a join brings it in (offered in Target & split).
  const joinSpec = catalog.steps.find((spec) => spec.type === 'join');
  const joinUnavailable = sharedBy
    ? i18n.t('ui.data.PipelineEditor.onlyCanJoinOtherTables', { sharedBy })
    : hasOtherSources
      ? null
      : i18n.t('ui.data.PipelineEditor.importThatTableAsWell');
  /** With a single other table: choose it, and a key column both tables have (e.g. id). */
  const joinDefaults = (): Record<string, unknown> => {
    const others = sources.filter((source) => source.id !== currentSourceId);
    if (others.length !== 1) {
      return {};
    }
    const there = new Set(others[0].columns.map((column) => column.name));
    const shared = sourceColumns.map((column) => column.name).filter((name) => there.has(name));
    const key = shared.find((name) => /(^|[_\s-])id$/i.test(name) || /^id$/i.test(name));
    const keyColumn = key ?? (shared.length === 1 ? shared[0] : undefined);
    return { source: others[0].id, ...(keyColumn ? { left_on: [keyColumn] } : {}) };
  };

  const onAddJoin =
    joinSpec && !readOnly && !limit && joinUnavailable === null
      ? () => addStep(joinSpec, joinDefaults())
      : undefined;

  const addMenu = (fullWidth: boolean) => (
    <AddStepMenu
      catalog={catalog}
      onAdd={addStep}
      combineDisabled={
        sharedBy
          ? i18n.t('ui.data.PipelineEditor.combiningTablesNeeds', { sharedBy })
          : hasOtherSources
            ? null
            : i18n.t('ui.data.PipelineEditor.importAnotherTableFirst')
      }
      disabled={limit}
      buttonProps={
        // Secondary under the steps, tertiary in the heading of the list (wireframe 4.1).
        fullWidth
          ? { variant: 'default', fullWidth: true }
          : { size: 'compact-sm', variant: 'subtle' }
      }
    />
  );

  return (
    <Stack gap="lg" className={classes.editor}>
      <TargetSplitCard
        settings={settings}
        onSettingsChange={onSettingsChange}
        columns={finalColumns(steps, reports, sourceColumns)}
        task={task}
        splitCounts={splitCounts}
        splitInfo={splitInfo}
        readOnly={readOnly}
        onAddJoin={onAddJoin}
        joinUnavailable={joinUnavailable}
      />

      <section aria-labelledby={headingId} aria-busy={previewing}>
        <Group justify="space-between" mb="sm" wrap="nowrap">
          <Group gap={8} wrap="nowrap">
            <Title order={3} size="h5" id={headingId}>
              {i18n.t('ui.data.PipelineEditor.steps')}
            </Title>
            {steps.length > 0 && (
              <Text size="sm" c="dimmed">
                {steps.length}
              </Text>
            )}
            <span aria-live="polite" className={classes.live}>
              {previewing && (
                <>
                  <Loader size={12} aria-hidden />
                  <VisuallyHidden>
                    {i18n.t('ui.data.PipelineEditor.updatingThePreview')}
                  </VisuallyHidden>
                </>
              )}
            </span>
          </Group>
          {!readOnly && addMenu(false)}
        </Group>

        {uptoIndex >= 0 && (
          <Paper withBorder radius="lg" p="xs" mb="xs" className={classes.uptoBanner}>
            <Group gap="xs" justify="space-between" wrap="nowrap">
              <Text size="sm" className={classes.reportLine}>
                <IconEye size={16} aria-hidden />
                <span>
                  {i18n.t('ui.data.PipelineEditor.thePreviewShowsTheData', {
                    value: uptoIndex + 1,
                    value2:
                      uptoIndex < steps.length - 1
                        ? i18n.t('ui.data.PipelineEditor.laterStepsDoNotRun')
                        : '.',
                  })}
                </span>
              </Text>
              <Button size="compact-xs" variant="subtle" onClick={() => onUptoChange(null)}>
                {i18n.t('ui.data.PipelineEditor.showAllSteps')}
              </Button>
            </Group>
          </Paper>
        )}

        {deleted && (
          <Paper withBorder radius="lg" p="xs" mb="xs" role="status">
            <Group gap="xs" justify="space-between" wrap="nowrap">
              <Text size="sm" truncate>
                {i18n.t('ui.data.PipelineEditor.deleted', {
                  value: stepSpec(catalog, deleted.step.type)?.label ?? deleted.step.type,
                })}
              </Text>
              <Button
                size="compact-xs"
                variant="subtle"
                leftSection={<IconArrowBackUp size={14} />}
                onClick={undo}
              >
                {i18n.t('ui.data.PipelineEditor.undo')}
              </Button>
            </Group>
          </Paper>
        )}

        {steps.length === 0 ? (
          <Paper withBorder radius="lg" p="md" className={classes.empty}>
            <Text size="sm" fw={500}>
              {i18n.t('ui.data.PipelineEditor.noStepsYet')}
            </Text>
            {!readOnly && (
              <Text size="sm" c="dimmed" mt={4}>
                {i18n.t('ui.data.PipelineEditor.addStepsToCleanAnd')}
              </Text>
            )}
          </Paper>
        ) : (
          <ol className={classes.stepList}>
            {steps.map((step, index) => (
              <StepCard
                key={step.id}
                step={step}
                index={index}
                spec={stepSpec(catalog, step.type)}
                report={reports[step.id]}
                columns={columnsBefore(steps, index, reports, sourceColumns)}
                sources={sources}
                currentSourceId={currentSourceId}
                expanded={expanded.has(step.id)}
                onToggle={() => toggle(step.id)}
                onChange={(next) => replace(index, next)}
                onMove={(delta) => onStepsChange(moveStep(catalog, steps, index, delta))}
                canMoveUp={canMoveStep(catalog, steps, index, -1)}
                canMoveDown={canMoveStep(catalog, steps, index, 1)}
                onDuplicate={() => onStepsChange(duplicateStep(steps, index, reservedIds()))}
                onDelete={() => remove(index)}
                previewed={upto === step.id}
                notRun={uptoIndex >= 0 && index > uptoIndex}
                onPreviewToggle={() => onUptoChange(upto === step.id ? null : step.id)}
                previewing={previewing}
                scrollIntoView={added === step.id}
                readOnly={readOnly}
              />
            ))}
          </ol>
        )}

        {steps.length >= 3 && !readOnly && <div className={classes.addBottom}>{addMenu(true)}</div>}
      </section>
    </Stack>
  );
}
