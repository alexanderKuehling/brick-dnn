import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  IconChevronRight,
  IconHourglassHigh,
  IconLogin2,
  IconPlayerPlay,
  IconUsers,
  IconWand,
} from '@tabler/icons-react';
import {
  Alert,
  Anchor,
  Button,
  Group,
  List,
  Loader,
  Paper,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import {
  api,
  ApiError,
  type Analysis,
  type Dataset,
  type GraphDocument,
  type ImageGroups,
  type QueuePreview,
  type RunDetail,
  type RunSummary,
  type TrainingStatus,
} from '@/api';
import { LimitNotice, limitOf, limitTitle, type Limit } from '@/billing/LimitNotice';
import { formatCount } from '@/builder/format';
import { GuestNote } from '@/components/GuestNote';
import { StatusGlyph } from '@/components/status';
import { currentLocale, i18n, useTranslation } from '@/i18n';
import { AccountLink, CostEstimate } from '@/usage/CostEstimate';
import { UsageIndicator } from '@/usage/UsageIndicator';
import { useCostEstimate } from '@/usage/useCostEstimate';
import { useUsage } from '@/usage/useUsage';
import type { TrainingProject } from './access';
import { classicalMaxRows, MODEL_KINDS, trainingFamily } from './classical';
import { DataSourcePicker } from './DataSourcePicker';
import { ExampleTraining } from './ExampleTraining';
import { isSegmentationSource } from './fit';
import { formatSetting, startsIn } from './format';
import { CLASSICAL_TUNABLES, planMetrics } from './search';
import {
  effectiveSource,
  fitsBuiltin,
  loadSettings,
  lossScopeFor,
  maxSegmentationBatch,
  parseField,
  saveSettings,
  toConfig,
  toTuning,
  validateSettings,
  type SettingsValues,
  type SourceChoice,
} from './settings';
import { SettingsForm, type ClassicalSettings, type HybridSettings } from './SettingsForm';
import { CostLine, WIZARD_STEPS, WizardFooter, WizardStepper, type WizardStep } from './SetupSteps';
import { useCompatibility, type CompatibilityState } from './useCompatibility';
import type { DatasetFitController } from './useDatasetFit';
import type { DataController } from './useDatasets';
import wizard from './Wizard.module.css';

interface SetupViewProps {
  status: TrainingStatus;
  doc: GraphDocument;
  networkName: string;
  /** The saved network the trainings are started in (its members see them), if any. */
  project?: TrainingProject | null;
  analysis: Analysis | null;
  activeRun: RunSummary | null;
  /** Who started `activeRun`, if it was someone else. */
  activeRunBy?: string | null;
  /** Data source and uploads; kept by useTraining so they survive closing the panel. */
  data: DataController;
  onStarted: (run: RunDetail) => void;
  onOpenRun: (id: string) => void;
  onShowProblems: () => void;
  /**
   * Called when the server says training is unavailable (503) or busy (409: another training
   * runs or, with a training queue, too many of the account's trainings are waiting).
   */
  onRefresh: () => void;
  /**
   * The builder's check of the network against the chosen dataset, with the action that adapts
   * the network to it (see useDatasetFit). Without it, the view checks the network itself.
   */
  fit?: DatasetFitController | null;
  /**
   * A visitor without an account (the guest demo, docs/design/wireframe.md 1.5): the same
   * setup with the sample datasets, without the server's check and costs; the main action is
   * "Sign in to train" and the example of a finished training is shown below.
   */
  guest?: GuestSetup | null;
}

export interface GuestSetup {
  onLogin: () => void;
  onRegister?: () => void;
}

// Mantine's list items do not wrap next to the bullet on narrow screens without this.
const WRAPPING_LIST = {
  item: { whiteSpace: 'normal' },
  itemWrapper: { display: 'inline' },
} as const;

interface StartError {
  message: string;
  errors?: string[];
  busy?: boolean;
  /** A budget or the storage quota does not allow it (HTTP 403 with a budget code). */
  budget?: string;
  /** Which limit refused it, with the plan that lifts it (see LimitNotice). */
  limit?: Limit | null;
}

const BUDGET_CODES = ['budget_exceeded', 'estimate_too_high', 'storage_quota_exceeded'] as const;

function budgetTitle(code: string): string {
  return (BUDGET_CODES as readonly string[]).includes(code)
    ? i18n.t(`training.setup.budget.${code as (typeof BUDGET_CODES)[number]}`)
    : i18n.t('training.setup.budget.other');
}

export function SetupView({
  status,
  doc,
  networkName,
  project = null,
  analysis,
  activeRun,
  activeRunBy = null,
  data,
  onStarted,
  onOpenRun,
  onShowProblems,
  onRefresh,
  fit = null,
  guest = null,
}: SetupViewProps) {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<SettingsValues>(loadSettings);
  const [runName, setRunName] = useState('');
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<StartError | null>(null);
  const headingId = useId();
  const [step, setStep] = useState<WizardStep>('data');
  // Where the last change of step went: the new step slides in from there (none at first).
  const [direction, setDirection] = useState<'forward' | 'back' | null>(null);
  // The steps the user has opened: a step gets its check once it was seen and is complete.
  const [visited, setVisited] = useState<Set<WizardStep>>(() => new Set(['data']));
  // The first step's question takes the focus only after a change of step (on opening the
  // panel the focus stays where the panel puts it).
  const focusHeading = visited.size > 1;
  const { source: choice, datasets, reloadDatasets } = data;

  // Refresh the list whenever the view is shown (it is kept while the panel is closed).
  useEffect(reloadDatasets, [reloadDatasets]);

  const choose = (next: SourceChoice) => {
    data.setSource(next);
    setStartError(null);
  };
  const changeSettings = (next: SettingsValues) => {
    setSettings(next);
    saveSettings(next);
  };

  const source = effectiveSource(status, choice, datasets);
  const { choice: effective, ref, upload, name: datasetName } = source;

  const empty = doc.nodes.length === 0;
  const networkValid = !empty && analysis?.valid === true;
  // Visitors have no check (it needs an account): nothing is asked for them.
  const ownCheck = useCompatibility(doc, ref, networkValid && !fit && !guest);
  const compatibility = fit && !guest ? fit.compatibility : ownCheck;
  const check = compatibility.result;

  // A classical model (scikit-learn) is fitted once: fewer settings; its search varies the
  // parameters of the model brick (if the server offers it). A hybrid network has the
  // settings of a network for its features, and a search of its classical model that can
  // vary the training settings of the neural layers too.
  const family = trainingFamily(analysis);
  const model = family !== 'neural' ? (analysis?.classical ?? null) : null;
  const maxRows = classicalMaxRows(status, analysis);
  const classicalSearch = Boolean(
    model && status.classical?.tuning && CLASSICAL_TUNABLES[model.type]
  );
  const classical: ClassicalSettings | null =
    model && family === 'classical'
      ? {
          model: MODEL_KINDS[model.type] ?? model.estimator,
          maxRows,
          optimisesKernel: model.kernel !== null,
          type: classicalSearch ? model.type : null,
        }
      : null;
  const hybrid: HybridSettings | null =
    model && family === 'hybrid'
      ? {
          model: MODEL_KINDS[model.type] ?? model.estimator,
          features: analysis?.hybrid?.features ?? null,
          maxRows,
          type: classicalSearch ? model.type : null,
        }
      : null;
  const searchType = classical?.type ?? hybrid?.type ?? null;
  const search = settings.search && ((!classical && !hybrid) || searchType !== null);
  // The objective metrics the data allows (from the check; null while it is not known).
  const metrics = compatibility.fresh ? planMetrics(check?.plan) : null;

  const builtinSource = choice.tab === 'builtin';
  // A class for every pixel: the batch size is limited by the memory a batch needs, which the
  // check of the network reports (plan.segmentation) for the limit of this server.
  const segmentationSource = !classical && !hybrid && isSegmentationSource(source);
  const maxBatch = segmentationSource
    ? maxSegmentationBatch(
        compatibility.fresh ? check?.plan?.segmentation : null,
        status.segmentation?.batch_memory_mb
      )
    : null;
  const segmentation = useMemo(
    () => (segmentationSource ? { maxBatch } : null),
    [segmentationSource, maxBatch]
  );
  // The losses the form offers follow the task of the data (from the check; a segmentation
  // knows its task before); classical models have none.
  const checkedPlan = compatibility.fresh ? (check?.plan ?? null) : null;
  const classicalModel = classical !== null;
  const lossScope = useMemo(() => {
    if (classicalModel) {
      return null;
    }
    const scope = lossScopeFor(checkedPlan);
    if (segmentationSource) {
      return scope?.task === 'segmentation' ? scope : { task: 'segmentation' as const };
    }
    return scope;
  }, [classicalModel, checkedPlan, segmentationSource]);
  // Datasets made in the Data tab bring their own split; the share fields are not used.
  const predefinedSplit = choice.tab === 'upload' ? (upload?.info.predefined_split ?? null) : null;
  // Images of one patient or video stay together, unless the data brings its own split.
  const named = choice.tab === 'upload' && !predefinedSplit ? upload?.info.groups : null;
  const groups = named?.count ? (named as ImageGroups) : null;
  const hasGroups = groups !== null;
  // The training can change the images of a network that learns from images.
  const images = !classicalModel && Boolean(checkedPlan?.image);
  const errors = validateSettings(settings, {
    classical: classical && { maxRows, model: searchType },
    hybrid: hybrid && { model: searchType },
    segmentation,
    validationRows: predefinedSplit && predefinedSplit.length === 3 ? predefinedSplit[1] : null,
    metrics: metrics && metrics.map((metric) => metric.name),
    loss: lossScope,
  });
  if (builtinSource) {
    // Built-in datasets always test on their official test images: the test share is not used.
    delete errors.test_split;
  }
  if (predefinedSplit) {
    delete errors.val_split;
    delete errors.test_split;
  }
  // With a training queue (a worker trains) a new training simply waits for its turn;
  // without one the server refuses a start while it is busy.
  const queueing = status.queue != null;
  const blockedByActive = !queueing && activeRun !== null && status.max_concurrent_runs <= 1;
  const settingsValid = Object.keys(errors).length === 0;

  // The settings as they are sent: for the start and for the estimate of its CPU time.
  const knownDevice = status.devices.some((d) => d.id === settings.device);
  const isClassical = classical !== null;
  const isHybrid = hybrid !== null;
  const config = useMemo(
    () =>
      // A remembered device may not exist on this server (any more).
      toConfig(
        { ...settings, device: knownDevice ? settings.device : 'auto' },
        {
          builtin: builtinSource,
          classical: isClassical,
          hybrid: isHybrid,
          segmentation: segmentationSource,
          loss: lossScope,
          groups: hasGroups,
          images,
        }
      ),
    [
      settings,
      knownDevice,
      builtinSource,
      isClassical,
      isHybrid,
      segmentationSource,
      lossScope,
      hasGroups,
      images,
    ]
  );
  const tuning = useMemo(
    () =>
      (isClassical || isHybrid) && !searchType
        ? null
        : toTuning(settings, searchType, { hybrid: isHybrid, loss: lossScope }),
    [settings, isClassical, isHybrid, searchType, lossScope]
  );
  // The usage of the month, and a counter that asks for it and the estimate again: after
  // a start, when the user allowed extra compute, and when the tab gets the focus back
  // (the plan may have been changed in the tab the upgrade button opened).
  const { usage, reload: reloadUsage } = useUsage(!guest);
  const [budgetsChanged, setBudgetsChanged] = useState(0);
  const recheckBudgets = useCallback(() => {
    setBudgetsChanged((n) => n + 1);
    reloadUsage();
    setStartError(null);
  }, [reloadUsage]);
  useEffect(() => {
    const onFocus = () => setBudgetsChanged((n) => n + 1);
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, []);
  const cost = useCostEstimate(
    doc,
    ref,
    config,
    tuning,
    !guest && networkValid && ref !== null && check?.ok === true && settingsValid,
    600,
    budgetsChanged
  );
  const refusedByBudget = cost.fresh && cost.budget?.allowed === false;

  const canStart =
    networkValid &&
    ref !== null &&
    !compatibility.loading &&
    check?.ok !== false &&
    settingsValid &&
    !blockedByActive &&
    !refusedByBudget;

  const deleteDataset = (dataset: Dataset) =>
    modals.openConfirmModal({
      title: i18n.t('training.setup.deleteTitle', { name: dataset.name }),
      children: <Text size="sm">{i18n.t('training.setup.deleteText')}</Text>,
      labels: { confirm: i18n.t('common.delete'), cancel: i18n.t('common.cancel') },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          await data.remove(dataset);
        } catch (error) {
          notifications.show({
            color: 'red',
            title: i18n.t('training.setup.deleteFailed'),
            message: (error as Error).message,
          });
        }
      },
    });

  const start = async () => {
    if (!ref || starting) {
      return;
    }
    setStarting(true);
    setStartError(null);
    try {
      const run = await api.training.runs.create({
        name: runName.trim() || networkName.trim() || i18n.t('builder.untitled'),
        graph: doc,
        dataset: ref,
        config,
        ...(tuning ? { tuning } : {}),
        ...(project ? { project: project.id } : {}),
      });
      if (run.budget_warning) {
        notifications.show({ color: 'yellow', message: run.budget_warning, autoClose: 10000 });
      }
      onStarted(run);
    } catch (error) {
      const message = (error as Error).message;
      const code =
        error instanceof ApiError ? (error.data as { code?: unknown } | null)?.code : null;
      const limit = limitOf(error);
      if (error instanceof ApiError && error.status === 403 && typeof code === 'string') {
        setStartError({ message, budget: code, limit });
        reloadUsage();
      } else if (error instanceof ApiError && error.status === 409) {
        setStartError({ message, busy: true, limit });
        onRefresh();
      } else if (error instanceof ApiError && error.status === 503) {
        setStartError({ message });
        onRefresh();
      } else if (error instanceof ApiError && error.status === 400) {
        const data = error.data as { errors?: unknown } | null;
        const list = Array.isArray(data?.errors) ? data.errors.map(String) : undefined;
        setStartError({ message, errors: list && list.length > 1 ? list : undefined });
      } else {
        setStartError({ message });
      }
    } finally {
      setStarting(false);
    }
    // Why it did not start is said in the last step ("Start now" starts from the first).
    goTo('review');
  };

  // The three steps (wireframe 2.4): each is complete when what it asks for is usable; a
  // step can be opened when the ones before it are complete.
  const dataReady = networkValid && ref !== null && check?.ok !== false;
  const complete = (key: WizardStep) =>
    key === 'data' ? dataReady : key === 'settings' ? settingsValid : canStart;
  const reachable = (key: WizardStep) =>
    key === 'data' || (dataReady && (key === 'settings' || settingsValid));
  const stepIndex = WIZARD_STEPS.indexOf(step);
  const goTo = (next: WizardStep) => {
    if (next === step) {
      return;
    }
    setVisited((seen) => new Set(seen).add(next));
    // The new step comes from the direction of the way (concept 7.2, Wizard.module.css).
    setDirection(WIZARD_STEPS.indexOf(next) > stepIndex ? 'forward' : 'back');
    setStep(next);
  };
  const next = WIZARD_STEPS[stepIndex + 1] as WizardStep | undefined;
  const previous = WIZARD_STEPS[stepIndex - 1] as WizardStep | undefined;
  const startLabel = search ? t('training.setup.startSearch') : t('training.setup.start');

  const summaryRows: { term: string; value: ReactNode }[] = [
    {
      term: t('training.wizard.review.network'),
      value:
        analysis?.total_params != null
          ? t('training.wizard.networkLine', {
              name: networkName || t('builder.untitled'),
              params: formatCount(analysis.total_params),
            })
          : networkName || t('builder.untitled'),
    },
    {
      term: t('training.wizard.review.data'),
      // The check's summary names the dataset ("Classification into 10 classes (MNIST, …)").
      value:
        (check?.ok ? check.plan?.summary : null) ?? datasetName ?? t('training.source.tabs.random'),
    },
    {
      term: t('training.wizard.review.settings'),
      value: settingsLine(settings, { classical: isClassical, segmentation: segmentationSource }),
    },
    ...(search
      ? [
          {
            term: t('training.wizard.review.search'),
            value: t('training.wizard.searchOn'),
          },
        ]
      : []),
  ];

  const activeNotice = blockedByActive && activeRun && (
    <Alert color="blue" icon={<StatusGlyph kind="running" />} title={t('training.setup.running')}>
      <Text size="sm">
        {activeRunBy
          ? t('training.setup.stillTrainingBy', {
              name: activeRun.name,
              user: activeRunBy,
            })
          : t('training.setup.stillTraining', { name: activeRun.name })}
      </Text>
      <Anchor
        component="button"
        type="button"
        size="sm"
        fw={550}
        mt={4}
        onClick={() => onOpenRun(activeRun.id)}
      >
        {t('training.setup.showIt')}
      </Anchor>
    </Alert>
  );

  return (
    <div className={wizard.setup}>
      <WizardStepper
        step={step}
        done={(key) => key !== 'review' && complete(key) && visited.has(key)}
        reachable={reachable}
        onStep={goTo}
      />

      <div className={wizard.content} key={step} data-direction={direction ?? undefined}>
        {step === 'data' && (
          <>
            {guest && <GuestNote withLink={!guest.onRegister} />}
            {empty && (
              <Alert color="gray" icon={<StatusGlyph kind="info" />}>
                {t('training.setup.empty')}
              </Alert>
            )}
            {!empty && analysis && !analysis.valid && (
              <Alert
                color="red"
                icon={<StatusGlyph kind="failed" />}
                title={t('builder.page.hasProblems')}
              >
                <Text size="sm">{t('training.setup.fixFirst')}</Text>
                <Button size="compact-sm" variant="default" mt="xs" onClick={onShowProblems}>
                  {t('training.setup.showProblems')}
                </Button>
              </Alert>
            )}
            {activeNotice}
            <section aria-labelledby={headingId}>
              <StepHeading id={headingId} focus={focusHeading}>
                {t('training.wizard.dataQuestion')}
              </StepHeading>
              <DataSourcePicker
                status={status}
                choice={effective}
                onChange={choose}
                datasets={datasets}
                datasetsError={data.datasetsError}
                onReloadDatasets={reloadDatasets}
                uploading={data.uploading}
                uploadProgress={data.uploadProgress}
                uploadError={data.uploadError}
                uploadLimit={data.uploadLimit}
                onDismissUploadError={data.dismissUploadError}
                onUpload={data.upload}
                onCancelUpload={data.cancelUpload}
                onDelete={deleteDataset}
                guest={Boolean(guest)}
                fits={(dataset) => fitsBuiltin(doc, dataset)}
              >
                {/* Visitors have no check (it needs an account). */}
                {networkValid && ref && !guest && (
                  <CheckResult
                    {...compatibility}
                    datasetName={datasetName}
                    canAdapt={fit !== null}
                    onAdapt={fit?.adapt ?? null}
                  />
                )}
              </DataSourcePicker>
            </section>
            {guest && <ExampleTraining networkName={networkName} />}
          </>
        )}

        {step === 'settings' && (
          <section aria-labelledby={headingId}>
            <StepHeading
              id={headingId}
              focus={focusHeading}
              sentence={isClassical ? undefined : t('training.wizard.settingsSentence')}
            >
              {isClassical
                ? t('training.wizard.classicalQuestion')
                : t('training.wizard.settingsQuestion')}
            </StepHeading>
            <SettingsForm
              values={settings}
              onChange={changeSettings}
              errors={errors}
              devices={status.devices}
              defaultDevice={status.default_device}
              builtin={builtinSource}
              predefinedSplit={predefinedSplit}
              classical={classical}
              hybrid={hybrid}
              segmentation={segmentation}
              metrics={metrics}
              loss={lossScope}
              groups={groups}
              images={images}
            />
          </section>
        )}

        {step === 'review' && (
          <section aria-labelledby={headingId}>
            <StepHeading
              id={headingId}
              focus={focusHeading}
              sentence={canStart || guest ? t('training.wizard.reviewSentence') : undefined}
            >
              {canStart || guest
                ? t('training.wizard.reviewReady')
                : t('training.wizard.reviewNotReady')}
            </StepHeading>
            <Stack gap="md">
              {activeNotice}
              {!dataReady && (
                <Text size="sm" c="red.8">
                  {t('training.wizard.fixData')}
                </Text>
              )}
              {!settingsValid && (
                <Text size="sm" c="red.8">
                  {t('training.wizard.fixSettings', { count: Object.keys(errors).length })}
                </Text>
              )}
              <dl className={wizard.summary}>
                {summaryRows.map((row) => (
                  <Fragment key={row.term}>
                    <dt>{row.term}</dt>
                    <dd>{row.value}</dd>
                  </Fragment>
                ))}
              </dl>
              <TextInput
                label={t('training.settings.name')}
                placeholder={networkName || t('builder.untitled')}
                value={runName}
                onChange={(event) => setRunName(event.currentTarget.value)}
                maxLength={120}
              />
              {networkValid && ref && check?.ok && settingsValid && (
                <Stack gap="xs">
                  <CostEstimate state={cost} onChanged={recheckBudgets} />
                  {cost.fresh && <QueueHint queue={cost.queue} />}
                </Stack>
              )}
              {/* Said once: where a limit's message is shown, the line below stays quiet. */}
              <UsageIndicator
                usage={usage}
                newTab
                quiet={refusedByBudget || Boolean(startError?.limit)}
              />
              {startError && (
                <StartErrorNotice
                  error={startError}
                  queueing={queueing}
                  estimate={cost.estimate?.cpu_minutes ?? null}
                  activeRun={activeRun}
                  onOpenRun={onOpenRun}
                  onChanged={recheckBudgets}
                />
              )}
              {project?.shared && (
                <Group gap={6} wrap="nowrap">
                  <IconUsers size={14} color="var(--mantine-color-dimmed)" aria-hidden />
                  <Text size="xs" c="dimmed">
                    {t('training.setup.visible')}
                  </Text>
                </Group>
              )}
              {!guest && canStart && (
                // A remark, not news: no live region.
                <Alert color="gray" icon={<StatusGlyph kind="info" />} role="note">
                  {t('training.wizard.closeNote')}
                </Alert>
              )}
            </Stack>
          </section>
        )}
      </div>

      {/* Stays at the bottom of the panel while the step above it scrolls. */}
      <WizardFooter
        left={
          guest ? (
            guest.onRegister && (
              <Text size="sm" c="dimmed">
                {t('guest.noAccount')}{' '}
                <Anchor component="button" type="button" size="sm" onClick={guest.onRegister}>
                  {t('guest.signUpFree')}
                </Anchor>
              </Text>
            )
          ) : (
            <CostLine state={cost} />
          )
        }
      >
        {previous && (
          <Button variant="subtle" color="gray" onClick={() => goTo(previous)}>
            {t('training.wizard.back')}
          </Button>
        )}
        {guest ? (
          <>
            {next && (
              <Button variant="default" onClick={() => goTo(next)} disabled={!reachable(next)}>
                {t('training.wizard.next')}
              </Button>
            )}
            <Button
              leftSection={<IconLogin2 size={16} />}
              onClick={guest.onLogin}
              disabled={!networkValid || !settingsValid || ref === null}
            >
              {t('guest.signInToTrain')}
            </Button>
          </>
        ) : next ? (
          <>
            {step === 'data' && canStart && (
              <Tooltip label={t('training.wizard.startNowHint')} multiline w={240}>
                <Button
                  variant="subtle"
                  onClick={() => void start()}
                  loading={starting}
                  aria-label={`${t('training.wizard.startNow')}: ${startLabel}`}
                >
                  {t('training.wizard.startNow')}
                </Button>
              </Tooltip>
            )}
            <Button
              rightSection={<IconChevronRight size={16} />}
              onClick={() => goTo(next)}
              disabled={!reachable(next)}
            >
              {t('training.wizard.next')}
            </Button>
          </>
        ) : (
          <Button
            leftSection={<IconPlayerPlay size={16} />}
            onClick={() => void start()}
            loading={starting}
            disabled={!canStart}
          >
            {startLabel}
          </Button>
        )}
      </WizardFooter>
    </div>
  );
}

/**
 * The question of a step ("What should the network learn from?") with a sentence below it.
 * Changing the step moves the focus here, so keyboard and screen reader users start at the top
 * of the new step.
 */
function StepHeading({
  id,
  focus,
  sentence,
  children,
}: {
  id: string;
  /** Take the focus when shown (not on the first step when the panel opens). */
  focus: boolean;
  sentence?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) {
      ref.current?.focus({ preventScroll: false });
    }
  }, [focus]);
  return (
    <div style={{ marginBottom: 'var(--mantine-spacing-md)' }}>
      <h3 id={id} ref={ref} tabIndex={-1} className={wizard.question}>
        {children}
      </h3>
      {sentence && <div className={wizard.sentence}>{sentence}</div>}
    </div>
  );
}

/** "6 epochs · learning rate 0.001 · batch 64"; a classical model: its rows and seed. */
function settingsLine(
  values: SettingsValues,
  { classical, segmentation }: { classical: boolean; segmentation: boolean }
): string {
  const number = (field: SettingsValues[keyof SettingsValues]) => {
    const value = parseField(field as string | number);
    return typeof value === 'number' ? value : null;
  };
  if (classical) {
    const rows = number(values.max_samples);
    const seed = number(values.seed);
    return [
      rows === null
        ? i18n.t('training.wizard.allRows')
        : i18n.t('training.wizard.rows', { rows: rows.toLocaleString(currentLocale()) }),
      seed === null ? null : i18n.t('training.wizard.seed', { seed }),
    ]
      .filter(Boolean)
      .join(' · ');
  }
  const epochs = number(values.epochs);
  const rate = number(values.learning_rate);
  const batch = number(segmentation ? values.segmentation_batch_size : values.batch_size);
  return [
    epochs === null ? null : i18n.t('training.wizard.epochs', { count: epochs }),
    rate === null
      ? null
      : i18n.t('training.wizard.learningRate', {
          value: rate.toLocaleString(currentLocale(), { maximumSignificantDigits: 6 }),
        }),
    batch === null ? null : i18n.t('training.wizard.batch', { value: batch }),
    formatSetting('optimizer', values.optimizer),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Why the start was refused, with what lifts it. */
function StartErrorNotice({
  error,
  queueing,
  estimate,
  activeRun,
  onOpenRun,
  onChanged,
}: {
  error: StartError;
  queueing: boolean;
  estimate: number | null;
  activeRun: RunSummary | null;
  onOpenRun: (id: string) => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Alert
      color={error.busy ? 'yellow' : 'red'}
      icon={<StatusGlyph kind={error.busy ? 'warning' : 'failed'} />}
      title={
        (error.limit && limitTitle(error.limit)) ??
        (error.busy
          ? queueing
            ? t('training.setup.tooMany')
            : t('training.setup.another')
          : error.budget
            ? budgetTitle(error.budget)
            : t('training.setup.cannotStart'))
      }
    >
      {error.limit ? (
        <LimitNotice
          info={error.limit}
          fallback={error.message}
          estimate={error.budget === 'estimate_too_high' ? estimate : null}
          newTab
          onChanged={onChanged}
        />
      ) : (
        <>
          <Text size="sm">{error.message}</Text>
          {error.budget && <AccountLink />}
        </>
      )}
      {error.errors && (
        <List styles={WRAPPING_LIST} size="sm" mt={4}>
          {error.errors.map((message) => (
            <List.Item key={message}>{message}</List.Item>
          ))}
        </List>
      )}
      {error.busy && activeRun && (
        <Button size="compact-sm" variant="default" mt="xs" onClick={() => onOpenRun(activeRun.id)}>
          {t('training.setup.openIt')}
        </Button>
      )}
    </Alert>
  );
}

/**
 * Servers with a training queue: says before the start that the training will wait, where
 * and roughly how long (the server's estimate), or that no worker is running at all. Nothing
 * when it would start right away.
 */
function QueueHint({ queue }: { queue: QueuePreview | null }) {
  const { t } = useTranslation();
  if (!queue) {
    return null;
  }
  if (!queue.worker_online) {
    return (
      <Alert
        color="yellow"
        icon={<StatusGlyph kind="warning" />}
        title={t('training.setup.noWorker')}
      >
        <Text size="sm">{t('training.setup.noWorkerText')}</Text>
      </Alert>
    );
  }
  const wait = queue.estimated_wait_seconds;
  const blocked = queue.blocked_by === 'account';
  if (!blocked && queue.position <= 1 && (wait === null || wait < 20)) {
    return null;
  }
  const start = blocked ? t('training.setup.afterYours') : startsIn(wait);
  return (
    <Group gap={6} wrap="nowrap" align="flex-start">
      <IconHourglassHigh
        size={16}
        color="var(--mantine-color-dimmed)"
        style={{ flexShrink: 0, marginTop: 2 }}
        aria-hidden
      />
      <Text size="xs" c="dimmed">
        {start
          ? t('training.setup.busyStart', { position: queue.position, start })
          : t('training.setup.busy', { position: queue.position })}
        {queue.hint ? ` ${queue.hint}` : ''}
      </Text>
    </Group>
  );
}

interface CheckResultProps extends CompatibilityState {
  datasetName: string | null;
  /** The network can be adapted here (the fixes of the result are offered). */
  canAdapt: boolean;
  /** Applies the suggested fixes; null while they are not known for the current network. */
  onAdapt: (() => void) | null;
}

function CheckResult({ result, loading, error, datasetName, canAdapt, onAdapt }: CheckResultProps) {
  const { t } = useTranslation();
  const data = datasetName ?? t('training.setup.theData');
  if (error) {
    return (
      <Alert
        color="red"
        icon={<StatusGlyph kind="failed" />}
        title={t('training.setup.cannotCheck')}
      >
        {error}
      </Alert>
    );
  }
  if (!result) {
    return (
      <Group gap="xs">
        <Loader size="xs" />
        <Text size="sm" c="dimmed">
          {t('training.setup.checking')}
        </Text>
      </Group>
    );
  }
  return (
    <Stack gap="xs" style={{ opacity: loading ? 0.6 : 1, transition: 'opacity 150ms' }}>
      {result.errors.length > 0 && (
        <Alert color="red" icon={<StatusGlyph kind="failed" />} title={t('training.setup.noFit')}>
          <List styles={WRAPPING_LIST} size="sm" spacing={4}>
            {result.errors.map((message) => (
              <List.Item key={message}>{message}</List.Item>
            ))}
          </List>
        </Alert>
      )}
      {result.ok && result.plan && (
        <Alert color="green" icon={<StatusGlyph kind="done" />} title={t('training.setup.ready')}>
          <Text size="sm">{result.plan.summary}</Text>
          {result.plan.notes.length > 0 && (
            <List styles={WRAPPING_LIST} size="xs" c="dimmed" mt={4} spacing={2}>
              {result.plan.notes.map((note) => (
                <List.Item key={note}>{note}</List.Item>
              ))}
            </List>
          )}
        </Alert>
      )}
      {result.warnings.map((message) => (
        <Alert key={message} color="yellow" icon={<StatusGlyph kind="info" />}>
          {message}
        </Alert>
      ))}
      {canAdapt && result.fixes && result.fixes.length > 0 && (
        <Paper withBorder p="sm" radius="lg">
          <Stack gap={6}>
            <Text size="sm">
              {result.ok
                ? t('training.setup.fitExactly', { name: data })
                : t('training.setup.fit', { name: data })}
            </Text>
            <List styles={WRAPPING_LIST} size="sm" spacing={2}>
              {result.fixes.map((fix) => (
                <List.Item key={fix.node}>{fix.summary}</List.Item>
              ))}
            </List>
            <Button
              size="sm"
              variant={result.ok ? 'default' : 'filled'}
              leftSection={<IconWand size={16} />}
              onClick={onAdapt ?? undefined}
              disabled={loading || !onAdapt}
              style={{ alignSelf: 'flex-start' }}
            >
              {t('training.setup.adapt', { name: data })}
            </Button>
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
