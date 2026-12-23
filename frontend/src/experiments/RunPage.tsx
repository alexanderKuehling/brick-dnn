/**
 * The results page of a training (`/runs/:id`; wireframe 2.2, design concept 5.5): the run's
 * name, state and facts, its one main figure, its actions (Predict first, the weights next to
 * it, the rest in ⋯) and its results in a register: curves, evaluation, explanation, files and
 * log. The parts are those of the training panel (src/training/RunView.tsx), arranged as a
 * page.
 *
 * The address can be reloaded and shared, and the register's section is part of it (`?tab=`).
 * Who can see the run is for the server to say (its owner, and the members of the network it
 * belongs to); a run that is gone or not shared with the user shows an empty state. While the
 * run trains, the page follows it.
 *
 * The examples of the guest demo (docs/design/wireframe.md 1.5) have the same page, read only:
 * visitors see only them, signed-in users when they open one (e.g. after signing in from it).
 * Their actions are loading the network into the editor and its code; predicting asks a visitor
 * to sign in, and their weights stay on the server.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  IconDownload,
  IconFileCode,
  IconFileText,
  IconLogin2,
  IconPlayerStop,
  IconRefresh,
  IconReplace,
  IconTrash,
  IconWand,
} from '@tabler/icons-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Drawer,
  Group,
  Paper,
  Skeleton,
  Stack,
  Tabs,
  Text,
  useMantineTheme,
  VisuallyHidden,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  api,
  ApiError,
  type DatasetRef,
  type HubCapabilities,
  type Project,
  type RunDetail,
  type RunInput,
} from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { relativeTime } from '@/collab/time';
import { GuestNote } from '@/components/GuestNote';
import {
  ActionBar,
  EmptyState,
  PageHeader,
  PageShell,
  SectionCard,
  usePhone,
  type PageAction,
} from '@/components/layout';
import { CountUp } from '@/components/motion/CountUp';
import { EDITOR_PATH } from '@/components/RedirectToEditor';
import { StatusGlyph } from '@/components/status';
import { RegisterList } from '@/components/theme/RegisterList';
import { ExplainButton } from '@/explain/ExplainButton';
import { RunExplanations } from '@/explain/RunExplanations';
import { PublishButton } from '@/huggingface/PublishButton';
import { i18n, useLanguage, useTranslation } from '@/i18n';
import { formatInteger } from '@/i18n/format';
import { useSuggestTarget } from '@/labeling/useSuggestTarget';
import {
  canDeleteRun,
  canStopRun,
  isExampleRun,
  isOwnRun,
  trainingProject,
  type TrainingScope,
} from '@/training/access';
import { isEnsemble } from '@/training/ensemble';
import { EnsembleFacts, EnsembleRunView } from '@/training/EnsembleRunView';
import { EvaluationResults } from '@/training/EvaluationResults';
import { isActive } from '@/training/format';
import { PredictionPanel } from '@/training/predict/PredictionPanel';
import { confirmDeleteRun, confirmStopRun, RunStatusLabel } from '@/training/runActions';
import {
  canPublish,
  ClassicalResults,
  CurvesHint,
  HybridPhase,
  positiveClass,
  RunCurves,
  RunFacts,
  RunLog,
  RunProgress,
  RunUsage,
  TrialsTable,
  usageTitle,
  useRunModel,
  type MetricItem,
  type RunModel,
} from '@/training/RunView';
import { ClassTable, PreviewGallery } from '@/training/SegmentationResults';
import { DETAIL_INTERVAL } from '@/training/useTraining';
import { ElsewhereBadge } from './ElsewhereBadge';
import { keyFigures, moreFigures, runKpi, type Kpi } from './runKpi';
import classes from './RunPage.module.css';

/** Run ids are UUIDs; anything else is not a run (and is not sent to the server). */
const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Inside the cards of the register: less on a phone, where every pixel of width counts. */
const CARD_PADDING = { base: 'md', sm: 'lg' };

/** The sections of the register, in this order. */
type Section = 'curves' | 'metrics' | 'evaluation' | 'explanation' | 'files' | 'log';

interface Back {
  label: string;
  to: string;
}

/**
 * A run of the user (or shared with them), else one of the examples of the guest demo. A
 * visitor without an account can only see the examples.
 */
async function loadRun(id: string, guest: boolean, signal: AbortSignal): Promise<RunDetail> {
  if (guest) {
    return api.exampleRuns.get(id, signal);
  }
  try {
    return await api.training.runs.get(id, signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return api.exampleRuns.get(id, signal);
    }
    throw error;
  }
}

export function RunPage() {
  useTranslation();
  const { id = '' } = useParams();
  const { user, ready } = useAuth();
  const guest = ready && !user;
  // Signed in, or known to be a visitor: who asks is known.
  const asker = ready || Boolean(user);
  const navigate = useNavigate();
  const language = useLanguage();
  const valid = RUN_ID.test(id);
  const [run, setRun] = useState<RunDetail | null>(null);
  const [error, setError] = useState<{ missing: boolean; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [project, setProject] = useState<Project | null>(null);
  const [hub, setHub] = useState<HubCapabilities | undefined>(undefined);
  const shown = run?.id === id ? run : null;

  // The run, and again every second while it is queued or trains (like the training panel).
  useEffect(() => {
    // Who asks decides where the run is looked for: wait until that is known.
    if (!valid || !asker) {
      return undefined;
    }
    const controller = new AbortController();
    let timer = 0;
    let known: RunDetail | null = null;
    setError(null);
    const load = async () => {
      try {
        const next = await loadRun(id, guest, controller.signal);
        if (controller.signal.aborted) {
          return;
        }
        known = next;
        setRun(next);
        setError(null);
        if (isActive(next.status)) {
          timer = window.setTimeout(() => void load(), DETAIL_INTERVAL);
        }
      } catch (reason) {
        if (controller.signal.aborted) {
          return;
        }
        const missing = reason instanceof ApiError && reason.status === 404;
        setError({ missing, message: (reason as Error).message });
        // A training that is followed is asked for again: the connection may come back.
        if (!missing && known && isActive(known.status)) {
          timer = window.setTimeout(() => void load(), DETAIL_INTERVAL * 5);
        }
      }
    };
    void load();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [id, valid, asker, guest, attempt]);

  // The network it belongs to: its name for the way back, the user's role for the actions.
  const projectId = shown?.project ?? null;
  useEffect(() => {
    setProject(null);
    if (projectId === null) {
      return undefined;
    }
    let current = true;
    api.projects
      .get(projectId)
      .then((found) => current && setProject(found))
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [projectId]);

  // Whether the server publishes to Hugging Face (the files section offers it then).
  useEffect(() => {
    const controller = new AbortController();
    api.training
      .status(controller.signal)
      .then((status) => setHub(status.huggingface))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  // The window is named after the run.
  const name = shown?.name;
  useEffect(() => {
    if (name) {
      document.title = i18n.t('a11y.titles.format', { page: name });
    }
  }, [name, language]);

  const scope = useMemo<TrainingScope>(
    () => ({
      username: user?.username ?? null,
      project: project ? { id: project.id, role: project.role, shared: project.shared } : null,
    }),
    [user?.username, project]
  );

  if (!valid || error?.missing) {
    return <RunMessage missing />;
  }
  if (!shown) {
    return error ? (
      <RunMessage message={error.message} onRetry={() => setAttempt((n) => n + 1)} />
    ) : (
      <RunLoading />
    );
  }

  const back: Back = isExampleRun(shown)
    ? {
        to: '/runs',
        label: guest ? i18n.t('guest.runs.allExamples') : i18n.t('training.page.allRuns'),
      }
    : shown.project !== null
      ? {
          to: `/runs?project=${shown.project}`,
          label:
            project?.id === shown.project
              ? i18n.t('training.page.allRunsOf', { name: project.name })
              : i18n.t('training.page.allRuns'),
        }
      : { to: '/runs', label: i18n.t('training.page.allRuns') };
  const props: ResultsProps = {
    run: shown,
    scope,
    hub,
    back,
    guest,
    connectionError: error?.message ?? null,
    onUpdate: setRun,
    // Gone: back to the list, without the deleted run's page in the history.
    onDeleted: () => navigate(back.to, { replace: true }),
  };
  return isEnsemble(shown) ? (
    <EnsembleResults key={shown.id} {...props} />
  ) : (
    <NetworkResults key={shown.id} {...props} />
  );
}

/** A run that is not there (or not shared with the user), or could not be loaded. */
function RunMessage({
  missing = false,
  message,
  onRetry,
}: {
  missing?: boolean;
  message?: string;
  onRetry?: () => void;
}) {
  useTranslation();
  const all = (
    <Button component={Link} to="/runs" variant={missing ? 'default' : 'subtle'}>
      {i18n.t('training.page.allRuns')}
    </Button>
  );
  return (
    <PageShell template="detail">
      <VisuallyHidden component="h1">{i18n.t('training.page.title')}</VisuallyHidden>
      <EmptyState
        art="error"
        withBorder
        title={missing ? i18n.t('training.page.notFound') : i18n.t('training.page.cannotLoad')}
        text={missing ? i18n.t('training.page.notFoundText') : message}
        action={
          missing ? (
            all
          ) : (
            <Button variant="default" onClick={onRetry}>
              {i18n.t('common.retry')}
            </Button>
          )
        }
        secondary={missing ? undefined : all}
      />
    </PageShell>
  );
}

/** The shape of the page while the run loads. */
function RunLoading() {
  useTranslation();
  return (
    <PageShell template="detail" aria-busy="true">
      <VisuallyHidden component="h1">{i18n.t('training.page.loading')}</VisuallyHidden>
      <Stack gap="md" aria-hidden>
        <Skeleton height={14} width={180} />
        <Skeleton height={34} width="45%" />
        <Skeleton height={14} width="60%" />
        <Skeleton height={72} width={320} mt="md" />
        <Skeleton height={42} width={360} />
        <Skeleton height={260} mt="lg" />
      </Stack>
    </PageShell>
  );
}

interface ResultsProps {
  run: RunDetail;
  scope: TrainingScope;
  /** A visitor without an account: the note of the guest demo, "Sign in to predict". */
  guest: boolean;
  hub?: HubCapabilities;
  back: Back;
  /** The run could not be asked for again (it is still shown). */
  connectionError: string | null;
  onUpdate: (run: RunDetail) => void;
  onDeleted: () => void;
}

/** Labeling (docs/labeling.md): what the labeled data held, so the loop shows its effect. */
function trainedWithLabels(labels: NonNullable<RunDetail['labels']>): string {
  return labels.suggested > 0
    ? i18n.t('labeling.results.withSuggestions', {
        confirmed: formatInteger(labels.confirmed),
        suggested: formatInteger(labels.suggested),
      })
    : i18n.t('labeling.results.confirmed', {
        count: labels.confirmed,
        value: formatInteger(labels.confirmed),
      });
}

/** The head of the page: the way back, the run's name, its state and its facts. */
function ResultsHeader({ run, back, facts }: { run: RunDetail; back: Back; facts: ReactNode }) {
  const ended = !isActive(run.status) && run.finished_at;
  return (
    <PageHeader
      back={back}
      title={run.name}
      status={
        <Group gap={6} wrap="nowrap">
          {run.external && <ElsewhereBadge external={run.external} />}
          <RunStatusLabel
            status={run.status}
            run={run}
            size="md"
            detail={ended ? relativeTime(ended) : undefined}
          />
        </Group>
      }
      meta={facts}
      sentence={
        run.external
          ? i18n.t('experiments.elsewhere.runNote', { count: run.external.points })
          : run.labels
            ? trainedWithLabels(run.labels)
            : undefined
      }
    />
  );
}

/** "Lost the connection …" while the page keeps showing what it knows. */
function ConnectionNote({ error }: { error: string | null }) {
  if (!error) {
    return null;
  }
  return (
    <Alert color="yellow" icon={<StatusGlyph kind="warning" />} mb="md">
      {i18n.t('training.drawer.lostConnection', { error })}
    </Alert>
  );
}

/**
 * The main figure on the paper (no card): 72 px in Inter 600 with tabular figures, the name of
 * its metric under it, a sentence on how it was measured below, and up to four quieter figures
 * on the right, each with its name under the number.
 */
function MainFigure({ kpi, figures }: { kpi: Kpi; figures: MetricItem[] }) {
  const theme = useMantineTheme();
  return (
    <div
      className={classes.hero}
      style={{ '--kpi-hero': `${theme.other.kpiSizeHero}px` } as React.CSSProperties}
    >
      <div className={classes.kpi}>
        <p className={classes.kpiLine}>
          <span className={classes.kpiValue}>
            {/* It counts up when it first comes into view (concept 7.3). */}
            <CountUp value={kpi.value} />
          </span>{' '}
          <span className={classes.kpiLabel}>{kpi.label}</span>
        </p>
        <p className={classes.kpiSentence}>{kpi.sentence}</p>
      </div>
      {figures.length > 0 && (
        // Name before number for screen readers (dt, dd); on screen the name is under it.
        <dl className={classes.figures}>
          {figures.map((item) => (
            <div key={item.key} className={classes.figure}>
              <dt>{item.label}</dt>
              <dd>
                {item.total && item.value !== '–'
                  ? i18n.t('training.page.ofTotal', { value: item.value, total: item.total })
                  : item.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/** The values of a run as a list of names and numbers between hairlines. */
function FigureList({ items }: { items: MetricItem[] }) {
  return (
    <dl className={classes.list}>
      {items.map((item) => (
        <div key={item.key} className={classes.row}>
          <dt>
            {item.label}
            {item.hint && <span className={classes.hint}>{item.hint}</span>}
          </dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The model of a run in the editor: the network as it was trained, as an unsaved copy. */
function loadState(run: RunDetail) {
  return { loadNetwork: { graph: run.graph, name: run.name } };
}

/** The data of a run as the API takes it to start a training. */
function datasetRef(dataset: RunDetail['dataset']): DatasetRef | null {
  if (dataset.kind === 'random') {
    return { kind: 'random' };
  }
  if (dataset.kind === 'builtin' && dataset.id !== null) {
    return { kind: 'builtin', id: String(dataset.id) };
  }
  if (dataset.kind === 'upload' && dataset.id !== null) {
    return { kind: 'upload', id: Number(dataset.id) };
  }
  return null;
}

/**
 * The same training again (network, data, settings, search), for "Start again" after a run
 * failed: for who started it, or for an owner or editor of its network (then it belongs to
 * the network too). Null for ensembles, runs logged elsewhere and runs without a network.
 */
export function restartInput(run: RunDetail, scope: TrainingScope): RunInput | null {
  if (isEnsemble(run) || run.external || run.graph.nodes.length === 0) {
    return null;
  }
  const inNetwork = run.project !== null && trainingProject(scope)?.id === run.project;
  const dataset = datasetRef(run.dataset);
  if (!dataset || (!isOwnRun(run, scope) && !inNetwork)) {
    return null;
  }
  const tuning = run.tuning;
  return {
    name: run.name,
    graph: run.graph,
    dataset,
    config: run.config,
    ...(tuning
      ? {
          tuning: {
            method: tuning.method,
            trials: tuning.trials,
            space: tuning.space,
            metric: tuning.metric,
            cv_folds: tuning.cv_folds,
            ...(tuning.neural_space ? { neural_space: tuning.neural_space } : {}),
          },
        }
      : {}),
    ...(inNetwork && run.project !== null ? { project: run.project } : {}),
  };
}

/**
 * The actions of a run's page (wireframe 3): Predict while it has weights, with the weights next
 * to it; "Start again" after it failed, with "View the error"; "Stop" while it trains. The code,
 * loading the network into the editor and deleting are in ⋯.
 */
function useRunActions({
  run,
  scope,
  guest,
  model,
  onUpdate,
  onDeleted,
  onShowLog,
}: {
  run: RunDetail;
  scope: TrainingScope;
  guest: boolean;
  model: RunModel | null;
  onUpdate: (run: RunDetail) => void;
  onDeleted: () => void;
  onShowLog?: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [predictOpened, setPredictOpened] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const active = isActive(run.status);
  const example = isExampleRun(run);
  const ended = run.status === 'failed' || (run.status === 'stopped' && !run.has_weights);
  const input = ended ? restartInput(run, scope) : null;

  const restart = async (body: RunInput) => {
    setRestarting(true);
    try {
      const created = await api.training.runs.create(body);
      if (created.budget_warning) {
        notifications.show({ color: 'yellow', message: created.budget_warning, autoClose: 10000 });
      }
      navigate(`/runs/${created.id}`);
    } catch (error) {
      notifications.show({
        color: 'red',
        title: i18n.t('training.page.restartFailed'),
        message: (error as Error).message,
      });
    } finally {
      setRestarting(false);
    }
  };

  const predict: PageAction | null =
    run.has_weights && !active && !run.ensemble?.broken && !example
      ? {
          label: i18n.t('ui.training.RunView.predict'),
          icon: <IconWand size={16} />,
          onClick: () => setPredictOpened(true),
        }
      : null;
  const weights: PageAction | null =
    model && run.has_weights && !example
      ? {
          label: model.modelLabel,
          icon: <IconDownload size={16} />,
          loading: model.downloading === 'weights',
          onClick: () => void model.downloadWeights(),
        }
      : null;
  const script: PageAction | null =
    model && !active && run.graph.nodes.length > 0
      ? {
          label: i18n.t('ui.training.RunView.scriptPy'),
          icon: <IconFileCode size={16} />,
          onClick: () => void model.downloadScript(),
        }
      : null;
  const load: PageAction | null =
    !isEnsemble(run) && run.graph.nodes.length > 0
      ? {
          label: i18n.t('ui.training.RunView.loadIntoEditor'),
          icon: <IconReplace size={16} />,
          onClick: () => navigate(EDITOR_PATH, { state: loadState(run) }),
        }
      : null;
  const remove: PageAction | null = canDeleteRun(run, scope)
    ? {
        label: i18n.t('ui.training.RunView.delete'),
        icon: <IconTrash size={16} />,
        danger: true,
        onClick: () => confirmDeleteRun(run, onDeleted),
      }
    : null;
  const stop: PageAction | null =
    active && canStopRun(run, scope)
      ? {
          label:
            run.status === 'queued'
              ? i18n.t('ui.training.RunView.cancel')
              : run.stop_requested
                ? i18n.t('ui.training.RunView.stopping')
                : i18n.t('ui.training.RunView.stop'),
          icon: <IconPlayerStop size={16} />,
          disabled: run.stop_requested,
          onClick: () => confirmStopRun(run, onUpdate),
        }
      : null;
  const again: PageAction | null = input
    ? {
        label: i18n.t('training.page.restart'),
        icon: <IconRefresh size={16} />,
        loading: restarting,
        onClick: () => void restart(input),
      }
    : null;
  const showError: PageAction | null =
    run.status === 'failed' && onShowLog && (run.state?.log.length ?? 0) > 0
      ? {
          label: i18n.t('training.page.showError'),
          icon: <IconFileText size={16} />,
          onClick: onShowLog,
        }
      : null;

  // A visitor asks to sign in instead of predicting (and comes back to this page).
  const signIn: PageAction | null =
    example && guest
      ? {
          label: i18n.t('guest.signInToPredict'),
          icon: <IconLogin2 size={16} />,
          onClick: () =>
            navigate('/login', { state: { from: `${location.pathname}${location.search}` } }),
        }
      : null;

  const present = (actions: (PageAction | null)[]) =>
    actions.filter((action): action is PageAction => action !== null);
  // Labeling: let this training suggest labels for the data it learned from.
  const suggest = useSuggestTarget(run, !example && !active && !ended);
  const bar = example
    ? // An example: look at it, take its network into the editor and its code.
      signIn
      ? { primary: signIn, secondary: [], more: present([script, load]) }
      : { primary: load ?? undefined, secondary: [], more: present([script]) }
    : active
      ? { primary: undefined, secondary: present([stop]), more: present([load, remove]) }
      : ended
        ? {
            primary: again ?? undefined,
            secondary: present([showError, weights]),
            more: present([script, load, remove]),
          }
        : {
            primary: predict ?? undefined,
            secondary: present([weights, suggest]),
            more: present([script, load, remove]),
          };
  const empty = !bar.primary && bar.secondary.length === 0 && bar.more.length === 0;
  return {
    bar: empty ? null : bar,
    predict: predict ? { opened: predictOpened, close: () => setPredictOpened(false) } : null,
  };
}

/** "Predict" opens a panel on the right (design concept 5.5); on a phone it fills the screen. */
function PredictPanel({
  run,
  opened,
  onClose,
}: {
  run: RunDetail;
  opened: boolean;
  onClose: () => void;
}) {
  const phone = usePhone();
  const positive = isEnsemble(run)
    ? (run.plan?.class_names?.[1] ?? run.state?.class_names?.[1])
    : positiveClass(run);
  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      position="right"
      size={phone ? '100%' : 480}
      title={i18n.t('ui.training.RunView.predict')}
      classNames={{ title: classes.panelTitle }}
      closeButtonProps={{ 'aria-label': i18n.t('common.close') }}
    >
      <Text size="sm" c="dimmed" mb="sm">
        {i18n.t('training.page.predictFor', { name: run.name })}
      </Text>
      {opened && (
        <PredictionPanel
          runId={run.id}
          runName={run.name}
          decisionThreshold={run.decision_threshold}
          positiveClass={positive}
          ensemble={isEnsemble(run)}
        />
      )}
    </Drawer>
  );
}

/** Where the register stands: its section is part of the address (`?tab=`), so it can be shared. */
function useSection(sections: Section[]): [Section | null, (section: Section) => void] {
  const [params, setParams] = useSearchParams();
  const asked = params.get('tab') as Section | null;
  const current = asked && sections.includes(asked) ? asked : (sections[0] ?? null);
  const choose = (section: Section) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (section === sections[0]) {
          next.delete('tab');
        } else {
          next.set('tab', section);
        }
        return next;
      },
      { replace: true }
    );
  return [current, choose];
}

/** A file of a run to download, for the section "Files". */
interface RunFile {
  name: string;
  text: string;
  loading?: boolean;
  onDownload: () => void;
}

function runFiles(model: RunModel): RunFile[] {
  const { run, classicalRun, hybridRun, base, modelFile, preprocessing, downloading } = model;
  const files: RunFile[] = [];
  // The weights of an example of the guest demo stay on the server.
  if (run.has_weights && !isExampleRun(run)) {
    files.push({
      name: modelFile,
      text: classicalRun
        ? i18n.t('training.page.files.model')
        : hybridRun
          ? i18n.t('training.page.files.hybrid')
          : i18n.t('training.page.files.weights'),
      loading: downloading === 'weights',
      onDownload: () => void model.downloadWeights(),
    });
  }
  if (run.graph.nodes.length > 0) {
    files.push({
      name: `${base}.py`,
      text: i18n.t('training.page.files.script'),
      loading: downloading === 'script',
      onDownload: () => void model.downloadScript(),
    });
  }
  if (preprocessing) {
    files.push({
      name: `${base}.preprocessing.json`,
      text: i18n.t('training.page.files.preprocessing'),
      onDownload: model.downloadPreprocessing,
    });
  }
  return files;
}

/** The section "Files": what to download, publishing it, and how to use it in Python. */
function FilesSection({
  model,
  scope,
  hub,
}: {
  model: RunModel;
  scope: TrainingScope;
  hub?: HubCapabilities;
}) {
  const files = runFiles(model);
  const { run, keptNote } = model;
  return (
    <Stack gap="lg">
      <SectionCard
        title={i18n.t('training.page.files.title')}
        description={i18n.t('training.page.files.text')}
        footer={
          canPublish(model, scope, hub) && hub ? <PublishButton run={run} hub={hub} /> : undefined
        }
      >
        {files.length > 0 ? (
          <ul className={classes.files}>
            {files.map((file) => (
              <li key={file.name} className={classes.file}>
                <div className={classes.fileText}>
                  <code className={classes.fileName}>{file.name}</code>
                  <Text size="sm" c="dimmed">
                    {file.text}
                  </Text>
                </div>
                <Button
                  variant="default"
                  size="sm"
                  leftSection={<IconDownload size={16} />}
                  loading={file.loading}
                  onClick={file.onDownload}
                  aria-label={i18n.t('training.page.files.downloadFile', { file: file.name })}
                >
                  {i18n.t('training.page.files.download')}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <Text size="sm" c="dimmed">
            {i18n.t('training.page.files.none')}
          </Text>
        )}
        {keptNote && !isExampleRun(run) && (
          <Text size="xs" c="dimmed" mt="sm">
            {keptNote}
          </Text>
        )}
        {isExampleRun(run) && (
          <Text size="sm" c="dimmed" mt="sm">
            {i18n.t('guest.runs.filesNote')}
          </Text>
        )}
      </SectionCard>
      {run.has_weights && (
        <SectionCard title={usageTitle(model)}>
          <RunUsage model={model} collapsible={false} />
        </SectionCard>
      )}
    </Stack>
  );
}

/** The run of a network or a classical model as a page. */
function NetworkResults({
  run,
  scope,
  hub,
  back,
  guest,
  connectionError,
  onUpdate,
  onDeleted,
}: ResultsProps) {
  useTranslation();
  const model = useRunModel(run, { scope, onUpdate });
  const {
    active,
    queued,
    classicalRun,
    hybridRun,
    classification,
    segmentation,
    threshold,
    tuning,
    history,
    state,
  } = model;
  const kpi = runKpi(run);
  const figures = keyFigures(model);
  const files = runFiles(model);

  // The register: what this run has to show.
  const sections: Section[] = [];
  if (!queued) {
    if (classicalRun) {
      if (run.status !== 'failed' || state?.classical) {
        sections.push('metrics');
      }
    } else if (history.length > 0 || active || hybridRun || tuning) {
      sections.push('curves');
    }
  }
  const evaluation = Boolean(state?.evaluation || state?.segmentation);
  if (!active && evaluation) {
    sections.push('evaluation');
  }
  if (!active && run.has_weights) {
    sections.push('explanation');
  }
  if (!active && files.length > 0) {
    sections.push('files');
  }
  if (model.logLines.length > 0) {
    sections.push('log');
  }
  const [section, setSection] = useSection(sections);

  const showLog = () => {
    setSection('log');
    window.requestAnimationFrame(() =>
      document.getElementById(registerId('log'))?.scrollIntoView({ block: 'start' })
    );
  };
  const { bar, predict } = useRunActions({
    run,
    scope,
    guest,
    model,
    onUpdate,
    onDeleted,
    onShowLog: sections.includes('log') ? showLog : undefined,
  });

  const panels: Record<Section, () => ReactNode> = {
    curves: () =>
      hybridRun ? (
        <Stack gap="lg">
          <Paper withBorder p={CARD_PADDING}>
            <Stack gap="lg">
              <HybridPhase model={model} phase={1} />
              <RunCurves model={model} heading={false} />
            </Stack>
          </Paper>
          <Paper withBorder p={CARD_PADDING}>
            <Stack gap="md">
              <HybridPhase model={model} phase={2} />
              <ClassicalResults
                run={run}
                classification={classification}
                active={active}
                threshold={threshold}
                hybrid
                withEvaluation={false}
              />
            </Stack>
          </Paper>
        </Stack>
      ) : (
        <Stack gap="lg">
          {tuning && (
            <Paper withBorder p={CARD_PADDING}>
              <TrialsTable
                tuning={tuning}
                trials={model.trials}
                total={model.trialsTotal}
                epochs={model.epochs}
                best={model.bestTrialNumber}
                active={active}
                classification={classification}
                segmentation={segmentation}
              />
            </Paper>
          )}
          <div className={classes.columns}>
            <SectionCard
              title={i18n.t('ui.training.RunView.trainingCurves')}
              action={<CurvesHint model={model} />}
            >
              <RunCurves model={model} heading={false} />
            </SectionCard>
            <SectionCard title={i18n.t('training.page.figures')}>
              <FigureList items={moreFigures(model, kpi ? figures : [])} />
              {model.keptNote && (
                <Group gap={6} wrap="nowrap" align="flex-start" mt="md">
                  <StatusGlyph kind="info" />
                  <Text size="sm" className={classes.note}>
                    {model.keptNote}
                  </Text>
                </Group>
              )}
            </SectionCard>
          </div>
        </Stack>
      ),
    metrics: () => (
      <Paper withBorder p={CARD_PADDING}>
        <ClassicalResults
          run={run}
          classification={classification}
          active={active}
          threshold={threshold}
          withEvaluation={false}
        />
      </Paper>
    ),
    evaluation: () => (
      <Stack gap="lg">
        {state?.evaluation && (
          <Paper withBorder p={CARD_PADDING}>
            <EvaluationResults
              evaluation={state.evaluation}
              classical={classicalRun || hybridRun}
              threshold={threshold}
            />
          </Paper>
        )}
        {state?.segmentation && (
          <Paper withBorder p={CARD_PADDING}>
            <Stack gap="lg">
              <ClassTable results={state.segmentation} />
              <PreviewGallery run={run} />
            </Stack>
          </Paper>
        )}
      </Stack>
    ),
    explanation: () => (
      <Stack gap="md" align="stretch">
        <RunExplanations run={run} />
        {isExampleRun(run) ? (
          // Computed in advance: other samples and methods need an account.
          <Text size="sm" c="dimmed">
            {i18n.t('guest.runs.explainNote')}
          </Text>
        ) : (
          <Group>
            <ExplainButton run={run} />
          </Group>
        )}
      </Stack>
    ),
    files: () => <FilesSection model={model} scope={scope} hub={hub} />,
    log: () => (
      <SectionCard
        title={i18n.t('training.page.tabs.log')}
        description={i18n.t('training.page.log')}
      >
        <RunLog lines={model.logLines} collapsible={false} />
      </SectionCard>
    ),
  };

  return (
    <PageShell template="detail">
      <ResultsHeader
        run={run}
        back={back}
        facts={<RunFacts model={model} scope={scope} epochs />}
      />
      {guest && <GuestNote mb="lg" />}
      <ConnectionNote error={connectionError} />
      {/* Where it stands, unless it simply finished: the main figure says that. */}
      {run.status !== 'completed' && (
        <div className={classes.progress}>
          <RunProgress
            run={run}
            headline={model.headline}
            overall={model.overall}
            stepShare={model.stepShare}
            classical={classicalRun}
          />
        </div>
      )}
      {kpi && <MainFigure kpi={kpi} figures={figures} />}
      {bar && <ActionBar {...bar} sticky className={classes.actions} />}
      {predict && <PredictPanel run={run} opened={predict.opened} onClose={predict.close} />}
      {section && (
        <Register
          sections={sections}
          section={section}
          onChange={setSection}
          counts={{ files: files.length }}
        >
          {panels[section]()}
        </Register>
      )}
    </PageShell>
  );
}

/** The register's id: Mantine names its tabs after it (`<id>-tab-<section>`). */
const REGISTER_ID = 'run-results';

function registerId(section: Section): string {
  return `${REGISTER_ID}-tab-${section}`;
}

const SECTION_LABELS: Record<Section, () => string> = {
  curves: () => i18n.t('training.page.tabs.curves'),
  metrics: () => i18n.t('training.page.tabs.metrics'),
  evaluation: () => i18n.t('training.page.tabs.evaluation'),
  explanation: () => i18n.t('training.page.tabs.explanation'),
  files: () => i18n.t('training.page.tabs.files'),
  log: () => i18n.t('training.page.tabs.log'),
};

/**
 * The register of the results (design concept 4.3): the sections as quiet words on a line,
 * the active one with a stroke of ink that glides to a new section (RegisterList); a count as a
 * small superscript. Only the active section is in the page. On a phone the row scrolls
 * sideways.
 */
function Register({
  sections,
  section,
  onChange,
  counts = {},
  children,
}: {
  sections: Section[];
  section: Section;
  onChange: (section: Section) => void;
  counts?: Partial<Record<Section, number>>;
  children: ReactNode;
}) {
  return (
    <Tabs
      value={section}
      onChange={(value) => value && onChange(value as Section)}
      keepMounted={false}
      id={REGISTER_ID}
      className={classes.register}
    >
      <RegisterList
        aria-label={i18n.t('training.page.tabs.label')}
        className={classes.registerList}
      >
        {sections.map((value) => (
          <Tabs.Tab
            key={value}
            value={value}
            rightSection={
              counts[value] ? (
                // For screen readers "Files (3)", not "Files3".
                <>
                  <VisuallyHidden>(</VisuallyHidden>
                  {counts[value]}
                  <VisuallyHidden>)</VisuallyHidden>
                </>
              ) : undefined
            }
          >
            {SECTION_LABELS[value]()}
          </Tabs.Tab>
        ))}
      </RegisterList>
      <Tabs.Panel value={section} className={classes.panel}>
        {children}
      </Tabs.Panel>
    </Tabs>
  );
}

/** An ensemble of runs as a page: its members, how they compare, its evaluation. */
function EnsembleResults({
  run,
  scope,
  back,
  guest,
  connectionError,
  onUpdate,
  onDeleted,
}: ResultsProps) {
  useTranslation();
  const navigate = useNavigate();
  const kpi = runKpi(run);
  const { bar, predict } = useRunActions({ run, scope, guest, model: null, onUpdate, onDeleted });
  return (
    <PageShell template="detail">
      <ResultsHeader run={run} back={back} facts={<EnsembleFacts run={run} scope={scope} />} />
      {guest && <GuestNote mb="lg" />}
      <ConnectionNote error={connectionError} />
      {kpi && <MainFigure kpi={kpi} figures={[]} />}
      {bar && <ActionBar {...bar} sticky className={classes.actions} />}
      {predict && <PredictPanel run={run} opened={predict.opened} onClose={predict.close} />}
      <div className={classes.ensemble}>
        <EnsembleRunView
          run={run}
          scope={scope}
          onBack={() => navigate(back.to)}
          onUpdate={onUpdate}
          onDeleted={onDeleted}
          onOpenRun={(id) => navigate(`/runs/${id}`)}
          embedded
        />
      </div>
    </PageShell>
  );
}
