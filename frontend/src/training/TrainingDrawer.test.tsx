import {
  axeViolations,
  cleanup,
  openSetupStep,
  render,
  screen,
  userEvent,
  waitFor,
  within,
} from '@test-utils';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import { ModalsProvider } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { api, ApiError, type Compatibility, type CostEstimate, type ProjectRole } from '@/api';
import { i18n } from '@/i18n';
import { NO_SCOPE, type TrainingScope } from './access';
import { ANALYSIS, dataset, detail, DOC, searchDetail, STATUS, summary, TUNING } from './fixtures';
import { DEFAULT_SETTINGS, DEFAULT_SOURCE, saveSettings } from './settings';
import TrainingDrawer, { type TrainingDrawerProps } from './TrainingDrawer';
import type { DataController } from './useDatasets';
import type { TrainingController } from './useTraining';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      generate: vi.fn(),
      training: {
        status: vi.fn(),
        datasets: { list: vi.fn(), upload: vi.fn(), remove: vi.fn() },
        check: vi.fn(),
        estimate: vi.fn(),
        runs: {
          list: vi.fn(),
          get: vi.fn(),
          create: vi.fn(),
          stop: vi.fn(),
          remove: vi.fn(),
          downloadWeights: vi.fn(),
        },
      },
    },
  };
});

function dataController(overrides: Partial<DataController> = {}): DataController {
  return {
    source: DEFAULT_SOURCE,
    setSource: vi.fn(),
    selection: 0,
    preselect: vi.fn(),
    datasets: [],
    datasetsError: null,
    reloadDatasets: vi.fn(),
    uploading: null,
    uploadProgress: null,
    uploadError: null,
    dismissUploadError: vi.fn(),
    upload: vi.fn(),
    cancelUpload: vi.fn(),
    remove: vi.fn(),
    ...overrides,
  };
}

function controller(overrides: Partial<TrainingController> = {}): TrainingController {
  return {
    status: STATUS,
    statusError: null,
    reloadStatus: vi.fn(),
    runs: [],
    runsError: null,
    refreshRuns: vi.fn(),
    activeRun: null,
    scope: NO_SCOPE,
    opened: true,
    open: vi.fn(),
    close: vi.fn(),
    view: 'setup',
    showSetup: vi.fn(),
    showHistory: vi.fn(),
    openRun: vi.fn(),
    selectedRunId: null,
    detail: null,
    detailError: null,
    retryDetail: vi.fn(),
    applyRun: vi.fn(),
    forgetRun: vi.fn(),
    data: dataController(),
    ...overrides,
  };
}

function renderDrawer(props: Partial<TrainingDrawerProps> = {}) {
  const all: TrainingDrawerProps = {
    training: controller(),
    loggedIn: true,
    doc: DOC,
    networkName: 'Tiny MLP',
    analysis: ANALYSIS,
    onLogin: vi.fn(),
    onShowProblems: vi.fn(),
    onLoadNetwork: vi.fn(),
    ...props,
  };
  render(
    <MemoryRouter>
      <ModalsProvider>
        <TrainingDrawer {...all} />
      </ModalsProvider>
    </MemoryRouter>
  );
  return all;
}

const startButton = () => screen.getByRole('button', { name: 'Start training' });
/** "Next" in the footer of the setup's first two steps. */
const nextButton = () => screen.getByRole('button', { name: 'Next' });

const READY: Compatibility = {
  ok: true,
  errors: [],
  warnings: [],
  plan: {
    task: 'demo',
    summary: 'Demo data: random inputs and a hidden rule to learn (classification).',
    inputs: [],
    targets: [],
    image: null,
    num_classes: 3,
    class_names: null,
    notes: [],
  },
};

const ESTIMATE: CostEstimate = {
  cpu_minutes: 2.1,
  low_cpu_minutes: 0.7,
  high_cpu_minutes: 6.3,
  cost: 0.02,
  currency: 'EUR',
  basis: '2,048 training and 512 validation/test samples, 10 epochs',
  note: 'A rough estimate.',
  details: {},
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(api.training.datasets.list).mockResolvedValue([]);
  vi.spyOn(notifications, 'show').mockImplementation(() => '');
});

describe('TrainingDrawer', () => {
  it('explains how to install PyTorch when training is unavailable', async () => {
    const training = controller({
      status: {
        ...STATUS,
        available: false,
        reason: 'PyTorch is not installed on the server.',
        devices: [],
      },
    });
    renderDrawer({ training });
    expect(screen.getByText('PyTorch is not installed on the server.')).toBeInTheDocument();
    expect(screen.getByText('pip install torch torchvision')).toBeInTheDocument();
    expect(screen.getByText(/BRICKDNN_INSTALL_TORCH=true/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(training.reloadStatus).toHaveBeenCalled();
  });

  it('shows visitors the setup, and "Sign in to train" as its action', async () => {
    const props = renderDrawer({ loggedIn: false });
    expect(screen.getByText('You are looking at examples.')).toBeInTheDocument();
    // The data as for an account, without the server's check or costs.
    expect(screen.getByRole('radio', { name: 'Sample datasets' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start training' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Start now/ })).not.toBeInTheDocument();
    expect(api.training.check).not.toHaveBeenCalled();
    // Only the login without a way to sign up (the caller decides).
    expect(screen.queryByRole('button', { name: 'Sign up free' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sign in to train' }));
    expect(props.onLogin).toHaveBeenCalled();
  });

  it('tells visitors that their own datasets come after signing in', () => {
    renderDrawer({
      loggedIn: false,
      training: controller({
        data: dataController({ source: { ...DEFAULT_SOURCE, tab: 'upload' } }),
      }),
    });
    expect(screen.getByText(/Your own datasets come after signing in/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Upload/ })).not.toBeInTheDocument();
  });

  it('offers to sign up next to it where visitors can', async () => {
    const onRegister = vi.fn();
    const props = renderDrawer({ loggedIn: false, onRegister });
    await userEvent.click(screen.getByRole('button', { name: 'Sign up free' }));
    expect(onRegister).toHaveBeenCalled();
    expect(props.onLogin).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign in to train' })).toBeInTheDocument();
  });

  it('points to the problems of an invalid network', async () => {
    const props = renderDrawer({
      analysis: { ...ANALYSIS, valid: false, errors: [{ node: 'fc', message: 'Bad' }] },
    });
    expect(screen.getByText('The network has problems')).toBeInTheDocument();
    // The steps after Data stay closed until the network can be trained.
    expect(nextButton()).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Start now/ })).not.toBeInTheDocument();
    expect(api.training.check).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Show problems' }));
    expect(props.onShowProblems).toHaveBeenCalled();
  });

  it('blocks the start when the network does not fit the data', async () => {
    vi.mocked(api.training.check).mockResolvedValue({
      ok: false,
      errors: ['The Input expects shape 4, but the CSV file has 7 feature columns.'],
      warnings: [],
      plan: null,
    });
    renderDrawer();
    expect(await screen.findByText('Does not fit the data')).toBeInTheDocument();
    expect(screen.getByText(/but the CSV file has 7 feature columns/)).toBeInTheDocument();
    expect(nextButton()).toBeDisabled();
    expect(api.training.check).toHaveBeenCalledWith(
      expect.objectContaining({ nodes: expect.any(Array) }),
      { kind: 'random' },
      expect.any(AbortSignal)
    );
  });

  it('starts a training when the check passes', async () => {
    vi.mocked(api.training.check).mockResolvedValue({
      ok: true,
      errors: [],
      warnings: ['The network outputs 12 values, but MNIST has only 10 classes.'],
      plan: {
        task: 'demo',
        summary: 'Demo data: random inputs and a hidden rule to learn (classification).',
        inputs: [],
        targets: [],
        image: null,
        num_classes: 3,
        class_names: null,
        notes: ['The numbers say nothing about real-world accuracy.'],
      },
    });
    const created = detail({ status: 'starting' });
    vi.mocked(api.training.runs.create).mockResolvedValue(created);
    const training = controller();
    renderDrawer({ training });

    expect(await screen.findByText(/Demo data: random inputs/)).toBeInTheDocument();
    expect(screen.getByText(/only 10 classes/)).toBeInTheDocument();
    // Random test data comes last, with what it is good for.
    const sources = within(screen.getByRole('radiogroup', { name: 'Training data' }));
    expect(sources.getAllByRole('radio').map((radio) => radio.getAttribute('aria-label'))).toEqual([
      'Sample datasets',
      'Your datasets',
      'Random test data',
    ]);
    expect(sources.getByRole('radio', { name: 'Random test data' })).toBeChecked();
    expect(
      screen.getByText(/the model learns nothing meaningful from random inputs/)
    ).toBeVisible();
    await openSetupStep('review');
    await waitFor(() => expect(startButton()).toBeEnabled());
    await userEvent.click(startButton());

    expect(api.training.runs.create).toHaveBeenCalledWith({
      name: 'Tiny MLP',
      graph: DOC,
      dataset: { kind: 'random' },
      config: expect.objectContaining({ epochs: 10, batch_size: 64, optimizer: 'adam' }),
    });
    expect(training.applyRun).toHaveBeenCalledWith(created);
  });

  it('is in German when German is chosen, with German numbers but English values sent', async () => {
    await i18n.changeLanguage('de');
    vi.mocked(api.training.check).mockResolvedValue(READY);
    const created = detail({ status: 'starting' });
    vi.mocked(api.training.runs.create).mockResolvedValue(created);
    renderDrawer();

    expect(await screen.findByRole('tab', { name: 'Neues Training' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Trainings' })).toBeInTheDocument();
    expect(await screen.findByText('Bereit zum Training')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Womit soll das Netz lernen?' })
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Weiter' }));
    expect(screen.getByRole('heading', { name: 'Wie lange und wie schnell?' })).toHaveFocus();
    expect(screen.getByLabelText('Epochen')).toHaveValue('10');
    expect(screen.getByLabelText('Batchgröße')).toBeInTheDocument();
    // The learning rate shows a decimal comma …
    expect(screen.getByLabelText('Lernrate')).toHaveValue('0,001');
    await openSetupStep('review');
    const start = screen.getByRole('button', { name: 'Training starten' });
    await waitFor(() => expect(start).toBeEnabled());
    await userEvent.click(start);
    // … but the API gets numbers.
    expect(api.training.runs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({ learning_rate: 0.001, epochs: 10 }),
      })
    );
  });

  it('offers to open the running training when the server is busy', async () => {
    vi.mocked(api.training.check).mockResolvedValue({
      ok: true,
      errors: [],
      warnings: [],
      plan: null,
    });
    vi.mocked(api.training.runs.create).mockRejectedValue(
      new ApiError(409, null, 'Another training is still running.')
    );
    const training = controller();
    renderDrawer({ training });
    await openSetupStep('review');
    await waitFor(() => expect(startButton()).toBeEnabled());
    await userEvent.click(startButton());
    expect(await screen.findByText('Another training is still running.')).toBeInTheDocument();
    expect(training.refreshRuns).toHaveBeenCalled();
  });

  it('shows the estimated compute and what the run may use', async () => {
    vi.mocked(api.training.check).mockResolvedValue(READY);
    vi.mocked(api.training.estimate).mockResolvedValue({
      ...READY,
      estimate: ESTIMATE,
      budget: {
        allowed: true,
        reason: null,
        warning: null,
        run_limit_cpu_minutes: 30,
        limit_reason: 'run_limit',
        remaining_cpu_minutes: 287,
        resets_at: '2026-12-01T00:00:00Z',
      },
    });
    renderDrawer();
    // The footer of every step says it in short …
    expect(await screen.findByText('≈ 2.1 CPU min', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByText(/287 CPU min left this month/)).toBeInTheDocument();
    // … the last step in full. The estimate follows the check (both are debounced).
    await openSetupStep('review');
    const box = await screen.findByRole('region', { name: 'Estimated compute' }, { timeout: 3000 });
    expect(within(box).getByText('≈ 2.1 CPU min (0.7–6.3) · €0.02')).toBeInTheDocument();
    expect(
      within(box).getByText(
        'It may use up to 30 CPU min (the limit per training). 287 CPU min left this month, until 1 December 2026. About 136 trainings like this one fit into what is left.'
      )
    ).toBeInTheDocument();
    // The estimate is for the settings of the start.
    expect(api.training.estimate).toHaveBeenCalledWith(
      expect.objectContaining({ nodes: expect.any(Array) }),
      { kind: 'random' },
      expect.objectContaining({ epochs: 10, batch_size: 64 }),
      null,
      expect.any(AbortSignal)
    );
    await openSetupStep('review');
    await waitFor(() => expect(startButton()).toBeEnabled());
  });

  it('blocks the start when the budget is used up', async () => {
    vi.mocked(api.training.check).mockResolvedValue(READY);
    vi.mocked(api.training.estimate).mockResolvedValue({
      ...READY,
      estimate: ESTIMATE,
      budget: {
        allowed: false,
        reason: 'The monthly compute allowance of this account is used up: 301 of 300 CPU minutes.',
        warning: null,
        run_limit_cpu_minutes: null,
        limit_reason: null,
        resets_at: '2026-12-01T00:00:00Z',
        code: 'budget_exceeded',
      },
    });
    renderDrawer();
    expect(
      await screen.findByText('Not enough compute', {}, { timeout: 3000 })
    ).toBeInTheDocument();
    await openSetupStep('review');
    expect(screen.getByText('Not enough compute budget')).toBeInTheDocument();
    expect(screen.getByText(/allowance of this account is used up/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Plan & usage' })).toHaveAttribute(
      'href',
      '/settings/plan'
    );
    expect(startButton()).toBeDisabled();
  });

  it('warns when the run will probably be stopped by its limit', async () => {
    vi.mocked(api.training.check).mockResolvedValue(READY);
    vi.mocked(api.training.estimate).mockResolvedValue({
      ...READY,
      estimate: ESTIMATE,
      budget: {
        allowed: true,
        reason: null,
        warning: 'It will probably be stopped before it finishes.',
        run_limit_cpu_minutes: 1,
        limit_reason: 'budget',
        remaining_cpu_minutes: 1,
        resets_at: '2026-12-01T00:00:00Z',
      },
    });
    vi.mocked(api.training.runs.create).mockResolvedValue({
      ...detail({ status: 'starting' }),
      budget_warning: 'It will probably be stopped before it finishes.',
    });
    renderDrawer();
    await openSetupStep('review');
    expect(
      await screen.findByText(
        'It will probably be stopped before it finishes.',
        {},
        { timeout: 3000 }
      )
    ).toBeInTheDocument();
    await openSetupStep('review');
    await waitFor(() => expect(startButton()).toBeEnabled());
    await userEvent.click(startButton());
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'It will probably be stopped before it finishes.' })
    );
  });

  it('explains a start refused by a budget', async () => {
    vi.mocked(api.training.check).mockResolvedValue(READY);
    vi.mocked(api.training.estimate).mockRejectedValue(new Error('offline'));
    vi.mocked(api.training.runs.create).mockRejectedValue(
      new ApiError(
        403,
        {
          detail: 'The monthly budget of the API token “agent” is used up.',
          code: 'budget_exceeded',
        },
        'The monthly budget of the API token “agent” is used up.'
      )
    );
    renderDrawer();
    await openSetupStep('review');
    await waitFor(() => expect(startButton()).toBeEnabled());
    await userEvent.click(startButton());
    expect(await screen.findByText('Not enough compute budget')).toBeInTheDocument();
    expect(screen.getByText(/API token “agent” is used up/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Estimated compute' })).not.toBeInTheDocument();
  });

  it('says why a run was stopped by its budget', () => {
    const run = detail({
      status: 'stopped',
      message: 'Stopped: the compute budget ran out. Stopped after 3 of 10 epochs.',
      usage: {
        cpu_minutes: 12.5,
        limit_cpu_minutes: 12.5,
        estimated_cpu_minutes: 20,
        stop_reason: 'budget',
      },
      started_via: { source: 'token', name: 'agent' },
    });
    renderDrawer({ training: controller({ view: 'run', selectedRunId: run.id, detail: run }) });
    expect(screen.getByText('Stopped by the compute budget')).toBeInTheDocument();
    expect(screen.getByText(/Stopped after 3 of 10 epochs/)).toBeInTheDocument();
    expect(screen.getByText(/via “agent”/)).toBeInTheDocument();
    expect(screen.getByText(/12\.5 CPU min/)).toBeInTheDocument();
  });

  it('lists runs with their results', async () => {
    const training = controller({
      view: 'history',
      runs: [
        summary({
          id: 'r2',
          name: 'Done',
          status: 'completed',
          finished_at: '2026-10-28T10:02:00Z',
        }),
        summary({ id: 'r1', name: 'Broken', status: 'failed', metrics: null }),
      ],
    });
    renderDrawer({ training });
    expect(screen.getByText('Done')).toBeInTheDocument();
    expect(screen.getByText('95.0%')).toBeInTheDocument();
    expect(screen.getByText(/2 min/)).toBeInTheDocument();
    expect(screen.getByText('Failed')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Done'));
    expect(training.openRun).toHaveBeenCalledWith('r2');
  });

  it('shows progress, metrics and charts of a run', async () => {
    const run = detail();
    renderDrawer({
      training: controller({ view: 'run', selectedRunId: run.id, detail: run, activeRun: run }),
    });
    expect(screen.getByRole('heading', { name: 'Small CNN' })).toBeInTheDocument();
    expect(screen.getByText('Epoch 4 of 10')).toBeInTheDocument();
    expect(screen.getByText(/Step 469 of 938/)).toBeInTheDocument();
    expect(screen.getByText('Validation accuracy').nextSibling).toHaveTextContent('95.0%');
    expect(screen.getByText('Best epoch').nextSibling).toHaveTextContent('3');
    expect(screen.getByText('5.4K/s')).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: /^Loss/ })).toHaveAttribute('aria-valuenow', '3');
    expect(screen.getByRole('slider', { name: /^Accuracy/ })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Values per epoch' }));
    // The table appears when the collapse animation has started.
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(4);

    await userEvent.click(screen.getByRole('button', { name: /^Log/ }));
    expect(screen.getByText(/Downloading MNIST/)).toBeInTheDocument();
  });

  it('has no serious axe violations in the setup and in a run', async () => {
    vi.mocked(api.training.check).mockResolvedValue(READY);
    renderDrawer();
    await screen.findByText(/Demo data: random inputs/);
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
    cleanup();

    const run = detail();
    renderDrawer({
      training: controller({ view: 'run', selectedRunId: run.id, detail: run, activeRun: run }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Values per epoch' }));
    await screen.findByRole('table');
    expect(await axeViolations()).toEqual([]);
  });

  it('shows why the server ended a run, not the last state of the process', () => {
    const base = detail();
    // The process died: the API marked the run failed, state.json still says "running".
    const run = detail({
      status: 'failed',
      message: 'The training process stopped unexpectedly. Last output: Killed',
      finished_at: '2026-10-28T10:05:00Z',
      state: { ...base.state!, status: 'running', message: 'Epoch 4 of 10' },
    });
    renderDrawer({ training: controller({ view: 'run', selectedRunId: run.id, detail: run }) });
    expect(screen.getByRole('alert')).toHaveTextContent('stopped unexpectedly');
    expect(screen.queryByText('Epoch 4 of 10')).not.toBeInTheDocument();
  });

  it('stops a running training after confirmation', async () => {
    const run = detail();
    const stopped = detail({ stop_requested: true });
    vi.mocked(api.training.runs.stop).mockResolvedValue(stopped);
    const training = controller({ view: 'run', selectedRunId: run.id, detail: run });
    renderDrawer({ training });

    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Stop training' }));
    expect(api.training.runs.stop).toHaveBeenCalledWith('r1');
    await waitFor(() => expect(training.applyRun).toHaveBeenCalledWith(stopped));
  });

  it('offers the weights and loading the network of a finished run', async () => {
    const run = detail({
      status: 'completed',
      has_weights: true,
      graph: { ...DOC, nodes: DOC.nodes.slice(0, 1), edges: [] },
    });
    const props = renderDrawer({
      training: controller({ view: 'run', selectedRunId: run.id, detail: run }),
    });
    // The panel is titled with the run; it trained another network than the open one.
    expect(screen.getByRole('heading', { name: 'Run “Small CNN”' })).toBeInTheDocument();
    const hint = screen.getByTestId('other-network');
    expect(hint).toHaveTextContent('Not the network on the canvas');
    expect(screen.queryByRole('button', { name: /Stop/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Weights \(\.pt\)/ })).toBeInTheDocument();
    expect(screen.queryByText(/Weights from epoch/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Preprocessing/ })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'How to use the weights' }));
    expect(screen.getByText(/load_state_dict/)).toBeInTheDocument();

    await userEvent.click(within(hint).getByRole('button', { name: 'Load this run’s network' }));
    expect(props.onLoadNetwork).toHaveBeenCalledWith(run.graph, 'Small CNN');
    // Also in the menu of the run's actions.
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Load into editor' }));
    expect(props.onLoadNetwork).toHaveBeenCalledTimes(2);
  });

  it('has the actions of a finished run under its summary, Predict first', async () => {
    const run = detail({ status: 'completed', has_weights: true, project: 5 });
    renderDrawer({
      training: controller({
        view: 'run',
        selectedRunId: run.id,
        detail: run,
        scope: { username: 'ada', project: { id: 5, role: 'owner', shared: false } },
      }),
      doc: { ...DOC, nodes: DOC.nodes.slice(0, 1), edges: [] },
    });
    // Of the open (saved) network, but an older version of it.
    expect(screen.getByTestId('other-network')).toHaveTextContent(
      'The network has changed since this run'
    );
    const predict = screen.getByRole('button', { name: 'Predict' });
    const weights = screen.getByRole('button', { name: /Weights \(\.pt\)/ });
    expect(predict.compareDocumentPosition(weights)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    // Right under the summary, before the results.
    expect(weights.compareDocumentPosition(screen.getByText('Training loss'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    );
    // It opens the prediction form right there (PredictionPanel.test.tsx).
    expect(predict).toHaveAttribute('aria-expanded', 'false');
    // Delete is in the menu, never next to the downloads.
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(await screen.findByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
  });

  it('leads to the results page of a run', async () => {
    const onOpenResults = vi.fn();
    const run = detail({ status: 'completed', has_weights: true });
    const { unmount } = render(
      <ModalsProvider>
        <TrainingDrawer
          training={controller({ view: 'run', selectedRunId: run.id, detail: run })}
          loggedIn
          doc={DOC}
          networkName="Tiny MLP"
          analysis={ANALYSIS}
          onLogin={vi.fn()}
          onShowProblems={vi.fn()}
          onLoadNetwork={vi.fn()}
          onOpenResults={onOpenResults}
        />
      </ModalsProvider>
    );
    // Once it is done: next to the way back; Predict stays the one filled button.
    const link = screen.getByRole('link', { name: 'View results' });
    expect(link).toHaveAttribute('href', `/runs/${run.id}`);
    expect(link).toHaveAttribute('data-variant', 'subtle');
    await userEvent.click(link);
    expect(onOpenResults).toHaveBeenCalledWith(run.id);
    unmount();

    // While it trains, it is the main action (Stop is secondary).
    const running = detail();
    render(
      <ModalsProvider>
        <TrainingDrawer
          training={controller({ view: 'run', selectedRunId: running.id, detail: running })}
          loggedIn
          doc={DOC}
          networkName="Tiny MLP"
          analysis={ANALYSIS}
          onLogin={vi.fn()}
          onShowProblems={vi.fn()}
          onLoadNetwork={vi.fn()}
          onOpenResults={onOpenResults}
        />
      </ModalsProvider>
    );
    expect(screen.getByRole('link', { name: 'View results' })).toHaveAttribute(
      'data-variant',
      'filled'
    );
  });

  it('says which epoch the weights of a finished run come from', () => {
    const run = detail({
      status: 'completed',
      has_weights: true,
      message:
        'Stopped early after epoch 3: no improvement for 1 epochs; kept the weights of epoch 2. ' +
        'Validation accuracy 93.0%.',
    });
    run.state!.weights_epoch = 2;
    run.state!.stopped_early = true;
    run.state!.preprocessing = { kind: 'image', mean: [0.1307], std: [0.3081] };
    renderDrawer({ training: controller({ view: 'run', selectedRunId: run.id, detail: run }) });
    expect(screen.getByRole('button', { name: /Preprocessing \(\.json\)/ })).toBeInTheDocument();
    expect(
      screen.getByText(
        'Weights from epoch 2 (lowest validation loss) · stopped early after epoch 3'
      )
    ).toBeInTheDocument();
    expect(screen.getByText(/kept the weights of epoch 2/)).toBeInTheDocument();
  });

  it('starts a hyperparameter search with a test set', async () => {
    vi.mocked(api.training.check).mockResolvedValue({
      ok: true,
      errors: [],
      warnings: [],
      plan: null,
    });
    saveSettings({ ...DEFAULT_SETTINGS, search: true, test_enabled: true, test_split: 10 });
    vi.mocked(api.training.runs.create).mockResolvedValue(searchDetail());
    renderDrawer();
    await openSetupStep('review');
    const start = screen.getByRole('button', { name: 'Start search' });
    await waitFor(() => expect(start).toBeEnabled());
    await userEvent.click(start);
    expect(api.training.runs.create).toHaveBeenCalledWith(
      expect.objectContaining({
        config: expect.objectContaining({ test_split: 0.1, epochs: 10 }),
        tuning: {
          method: 'random',
          trials: 10,
          space: { learning_rate: { min: 0.0001, max: 0.01 }, batch_size: [32, 64, 128] },
        },
      })
    );
    const config = vi.mocked(api.training.runs.create).mock.calls[0][0].config;
    expect(config).not.toHaveProperty('learning_rate', expect.anything());
  });

  it('shows the trials of a running search', async () => {
    const run = searchDetail();
    renderDrawer({
      training: controller({ view: 'run', selectedRunId: run.id, detail: run, activeRun: run }),
    });
    expect(screen.getByText('Trial 4 of 4 · Epoch 3 of 5')).toBeInTheDocument();
    // 3 finished trials and half of the fourth one's third epoch: (3 + 2.5 / 5) / 4.
    expect(screen.getByText('87%')).toBeInTheDocument();
    expect(screen.getByText(/search · 4 trials/)).toBeInTheDocument();
    expect(screen.getByText('Best trial so far').nextSibling).toHaveTextContent('3');
    expect(
      screen.getByText(/Best so far: trial 3 \(learning rate 0.0011, batch size 32\)/)
    ).toBeInTheDocument();
    expect(screen.getByText('Curves of trial 4 (running)')).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Trials' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveTextContent('TrialLearning rateBatch sizeVal. lossVal. acc.Status');
    expect(rows[1]).toHaveTextContent('10.00312640.293.0%Done');
    expect(rows[3]).toHaveTextContent('Best');
    expect(rows[4]).toHaveTextContent('Epoch 3/5');
    await userEvent.hover(within(rows[2]).getByText('Failed'));
    expect(await screen.findByText(/The loss became NaN in epoch 2/)).toBeInTheDocument();
  });

  it('shows the test result and the best trial of a finished search', () => {
    const base = searchDetail();
    const run = searchDetail({
      status: 'completed',
      message: 'Finished 4 trials (1 failed). Best: trial 3 …',
      has_weights: true,
      trials_done: 4,
      metrics: {
        train_loss: 0.1,
        val_loss: 0.12,
        val_accuracy: 0.96,
        val_rmse: null,
        test_loss: 0.14,
        test_accuracy: 0.955,
        test_rmse: null,
      },
      state: {
        ...base.state!,
        status: 'completed',
        trial: null,
        progress: null,
        test_size: 10000,
        test: { loss: 0.14, accuracy: 0.955, rmse: null },
        trials: base.state!.trials!.map((t) =>
          t.trial === 4 ? { ...t, status: 'completed' as const } : t
        ),
      },
    });
    renderDrawer({ training: controller({ view: 'run', selectedRunId: run.id, detail: run }) });
    expect(screen.getByText('Test accuracy').nextSibling).toHaveTextContent('95.5%');
    expect(
      screen.getByText('loss 0.14 · 10,000 test samples, measured once after training')
    ).toBeInTheDocument();
    expect(screen.getByText('Best trial').nextSibling).toHaveTextContent('3');
    expect(screen.getByText(/Its weights are kept/)).toBeInTheDocument();
    expect(screen.getByText('Curves of the best trial (3)')).toBeInTheDocument();
  });

  it('says that the test set waits until the end', () => {
    const base = detail();
    const run = detail({
      config: { ...base.config, test_split: 0.1 },
      state: { ...base.state!, test_size: 6000 },
    });
    renderDrawer({ training: controller({ view: 'run', selectedRunId: run.id, detail: run }) });
    expect(screen.getByText('Test accuracy').nextSibling).toHaveTextContent('–');
    expect(
      screen.getByText('6,000 test samples are held out until training has finished.')
    ).toBeInTheDocument();
  });

  it('lists searches and test results', () => {
    const training = controller({
      view: 'history',
      runs: [
        summary({
          id: 'r3',
          name: 'Search',
          status: 'completed',
          tuning: TUNING,
          metrics: {
            train_loss: 0.1,
            val_loss: 0.1,
            val_accuracy: 0.97,
            val_rmse: null,
            test_loss: 0.12,
            test_accuracy: 0.961,
            test_rmse: null,
          },
        }),
      ],
    });
    renderDrawer({ training });
    expect(screen.getByText(/MNIST · search · 4 trials/)).toBeInTheDocument();
    expect(screen.getByText('96.1%')).toBeInTheDocument();
    expect(screen.getByText('Test accuracy')).toBeInTheDocument();
  });
});

describe('TrainingDrawer in a shared network', () => {
  const PLAN_OK = { ok: true, errors: [], warnings: [], plan: null };
  const network = (role: ProjectRole, shared = true): TrainingScope => ({
    username: 'ada',
    project: { id: 5, role, shared },
  });
  const RUNS = [
    summary({ id: 'mine', name: 'My try', status: 'completed', project: 5, started_by: 'ada' }),
    summary({ id: 'bob', name: 'Bob’s try', status: 'completed', project: 5, started_by: 'bob' }),
    summary({ id: 'solo', name: 'Solo run', status: 'completed', project: null }),
    summary({ id: 'other', name: 'Elsewhere', status: 'completed', project: 9, started_by: 'eve' }),
  ];

  beforeEach(() => {
    vi.spyOn(notifications, 'show').mockImplementation(() => 'id');
  });

  it('starts trainings in the network and says who sees them', async () => {
    vi.mocked(api.training.check).mockResolvedValue(PLAN_OK);
    vi.mocked(api.training.runs.create).mockResolvedValue(detail({ project: 5 }));
    renderDrawer({ training: controller({ scope: network('editor') }) });
    await openSetupStep('review');
    expect(screen.getByText('Visible to everyone in this network')).toBeInTheDocument();
    await waitFor(() => expect(startButton()).toBeEnabled());
    await userEvent.click(startButton());
    expect(api.training.runs.create).toHaveBeenCalledWith(expect.objectContaining({ project: 5 }));
  });

  it('does not mention the network while nobody else has access', async () => {
    vi.mocked(api.training.check).mockResolvedValue(PLAN_OK);
    vi.mocked(api.training.runs.create).mockResolvedValue(detail());
    renderDrawer({ training: controller({ scope: network('owner', false) }) });
    await openSetupStep('review');
    expect(screen.queryByText('Visible to everyone in this network')).not.toBeInTheDocument();
    await waitFor(() => expect(startButton()).toBeEnabled());
    await userEvent.click(startButton());
    // Still started in the network: people it is shared with later see it.
    expect(api.training.runs.create).toHaveBeenCalledWith(expect.objectContaining({ project: 5 }));
  });

  it('starts trainings outside of networks without a project', async () => {
    vi.mocked(api.training.check).mockResolvedValue(PLAN_OK);
    vi.mocked(api.training.runs.create).mockResolvedValue(detail());
    renderDrawer({ training: controller({ scope: { username: 'ada', project: null } }) });
    await openSetupStep('review');
    await waitFor(() => expect(startButton()).toBeEnabled());
    await userEvent.click(startButton());
    expect(vi.mocked(api.training.runs.create).mock.calls[0][0]).not.toHaveProperty('project');
  });

  it('lists the runs of the network from everyone, or all own runs', async () => {
    renderDrawer({
      training: controller({ view: 'history', runs: RUNS, scope: network('editor') }),
    });
    expect(screen.getByText('My try')).toBeInTheDocument();
    expect(screen.getByText('Bob’s try')).toBeInTheDocument();
    expect(screen.getByText(/^by bob · /)).toBeInTheDocument();
    expect(screen.queryByText('Solo run')).not.toBeInTheDocument();
    expect(screen.queryByText('Elsewhere')).not.toBeInTheDocument();
    // Editors delete their own runs; the owner of the network deletes everyone's.
    expect(screen.getByRole('button', { name: 'Delete My try' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Bob’s try' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByText('All my runs'));
    expect(screen.getByText('My try')).toBeInTheDocument();
    expect(screen.getByText('Solo run')).toBeInTheDocument();
    expect(screen.queryByText('Bob’s try')).not.toBeInTheDocument();
    expect(screen.queryByText('Elsewhere')).not.toBeInTheDocument();
  });

  it('lets the owner of the network delete runs of others', () => {
    renderDrawer({
      training: controller({ view: 'history', runs: RUNS, scope: network('owner') }),
    });
    expect(screen.getByRole('button', { name: 'Delete Bob’s try' })).toBeInTheDocument();
  });

  it('shows viewers the runs, but no way to train', async () => {
    const training = controller({ runs: RUNS, scope: network('viewer') });
    renderDrawer({ training });
    expect(screen.getByText('Trainings of this network')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'New training' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start training' })).not.toBeInTheDocument();
    expect(screen.getByText(/You can view this network/)).toBeInTheDocument();
    expect(screen.getByText('Bob’s try')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Delete Bob/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete My try' })).toBeInTheDocument();
  });

  it('tells viewers when nobody has trained the network yet', () => {
    renderDrawer({ training: controller({ runs: [], scope: network('viewer') }) });
    expect(screen.getByText('Nobody has trained this network yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Set up a training' })).not.toBeInTheDocument();
  });

  it('shows who started a run and only what the role allows', async () => {
    const run = detail({ started_by: 'bob', project: 5 });
    const show = (role: ProjectRole) =>
      renderDrawer({
        training: controller({
          view: 'run',
          selectedRunId: run.id,
          detail: run,
          scope: network(role),
        }),
      });
    show('viewer');
    expect(screen.getByText(/^by bob · MNIST/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Stop' })).not.toBeInTheDocument();
    // No menu of more actions: nothing in it would be allowed.
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'New training' })).not.toBeInTheDocument();
    cleanup();

    show('editor');
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More actions' })).not.toBeInTheDocument();
    cleanup();

    show('owner');
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(await screen.findByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
  });

  it('reports a refused deletion', async () => {
    vi.mocked(api.training.runs.remove).mockRejectedValue(
      new ApiError(403, null, 'Only who started it and the project’s owner can delete it.')
    );
    const run = detail({ status: 'completed', started_by: 'eve', project: 9 });
    const training = controller({
      view: 'run',
      selectedRunId: run.id,
      detail: run,
      scope: network('owner'),
    });
    renderDrawer({ training });
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: /^Delete/ });
    expect(within(confirm).getByText(/deleted for everyone in the network/)).toBeInTheDocument();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'You cannot delete this training' })
      )
    );
    expect(training.forgetRun).not.toHaveBeenCalled();
  });

  it('forgets a run that someone else deleted already', async () => {
    vi.mocked(api.training.runs.remove).mockRejectedValue(new ApiError(404, null, 'Not found.'));
    const run = detail({ status: 'completed', project: 5 });
    const training = controller({
      view: 'run',
      selectedRunId: run.id,
      detail: run,
      scope: network('editor'),
    });
    renderDrawer({ training });
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: /^Delete/ })).getByRole('button', {
        name: 'Delete',
      })
    );
    await waitFor(() => expect(training.forgetRun).toHaveBeenCalledWith('r1'));
    expect(notifications.show).not.toHaveBeenCalled();
  });

  it('marks datasets shared by others and offers to delete only own ones', async () => {
    vi.mocked(api.training.check).mockResolvedValue(PLAN_OK);
    const data = dataController({
      source: { ...DEFAULT_SOURCE, tab: 'upload' },
      datasets: [
        dataset({ id: 1, name: 'Mine', mine: true }),
        dataset({
          id: 2,
          name: 'Churn data',
          mine: false,
          owner: 'bob',
          shared_in: [{ id: 5, name: 'Churn net' }],
        }),
      ],
    });
    renderDrawer({ training: controller({ data, scope: network('editor') }) });
    expect(screen.getByText('Your datasets', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByText('Shared with you')).toBeInTheDocument();
    expect(screen.getByText('by bob · shared in “Churn net”')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Mine' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Churn data' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: /Churn data/ }));
    expect(data.setSource).toHaveBeenCalledWith(expect.objectContaining({ upload: 2 }));
  });

  describe('adapting the network to the data', () => {
    const MISFIT: Compatibility = {
      ok: false,
      errors: ['The Input expects shape (784), but the CSV file has 4 feature columns.'],
      warnings: [],
      plan: null,
      fixes: [
        {
          node: 'in',
          type: 'Input',
          params: { shape: [4] },
          previous: { shape: [784] },
          summary: 'Input shape 784 → 4',
        },
        {
          node: 'fc',
          type: 'Linear',
          params: { out_features: 3 },
          previous: { out_features: 10 },
          summary: 'Outputs of the last layer 10 → 3',
        },
      ],
    };
    const iris = () =>
      controller({
        data: dataController({
          source: { tab: 'upload', builtin: null, upload: 7 },
          datasets: [dataset({ id: 7, name: 'iris' })],
        }),
      });

    it('offers the suggested changes with one click', async () => {
      const adapt = vi.fn();
      renderDrawer({
        training: iris(),
        fit: {
          compatibility: { result: MISFIT, loading: false, error: null, fresh: true },
          adapt,
        },
      });
      expect(screen.getByText('Does not fit the data')).toBeInTheDocument();
      expect(screen.getByText('To fit “iris”, change:')).toBeInTheDocument();
      expect(screen.getByText('Input shape 784 → 4')).toBeInTheDocument();
      expect(screen.getByText('Outputs of the last layer 10 → 3')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Adapt network to “iris”' }));
      expect(adapt).toHaveBeenCalledTimes(1);
      // The builder checks the network: the view does not ask the server itself.
      expect(api.training.check).not.toHaveBeenCalled();
      expect(nextButton()).toBeDisabled();
    });

    it('waits for the check of the current network', () => {
      renderDrawer({
        training: iris(),
        fit: {
          compatibility: { result: MISFIT, loading: true, error: null, fresh: false },
          adapt: null,
        },
      });
      expect(screen.getByRole('button', { name: 'Adapt network to “iris”' })).toBeDisabled();
    });

    it('is not offered without the builder', async () => {
      vi.mocked(api.training.check).mockResolvedValue(MISFIT);
      renderDrawer({ training: iris() });
      expect(await screen.findByText('Does not fit the data')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Adapt network/ })).not.toBeInTheDocument();
    });
  });
});
