import { axeViolations, render, screen, userEvent, waitFor, within } from '@test-utils';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import { ModalsProvider } from '@mantine/modals';
import { api, ApiError, type RunDetail } from '@/api';
import { detail, ensembleDetail, searchDetail, STATUS } from '@/training/fixtures';
import { RunPage } from './RunPage';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      generate: vi.fn(),
      projects: { get: vi.fn() },
      training: {
        status: vi.fn(),
        runs: {
          get: vi.fn(),
          create: vi.fn(),
          remove: vi.fn(),
          stop: vi.fn(),
          downloadWeights: vi.fn(),
          predictForm: vi.fn(),
          previews: vi.fn(),
        },
      },
      exampleRuns: { get: vi.fn(), previews: vi.fn() },
    },
  };
});

/** Who looks: Ada, or (user null) a visitor without an account. */
const auth = vi.hoisted(() => ({
  value: { user: { username: 'ada' } as { username: string } | null, ready: true },
}));
vi.mock('@/auth/AuthContext', () => ({ useAuth: () => auth.value }));

const RUN_ID = '2c21f491-44ee-4e0e-8d00-6cfbedf15cbd';

/** A finished run of a CNN on MNIST: tested on 3,000 images. */
function finished(overrides: Partial<RunDetail> = {}): RunDetail {
  const run = detail({
    id: RUN_ID,
    name: 'Small CNN (MNIST)',
    status: 'completed',
    message: 'Finished 6 epochs.',
    has_weights: true,
    finished_at: '2026-10-28T10:02:00Z',
    metrics: {
      train_loss: 0.059,
      val_loss: 0.076,
      val_accuracy: 0.977,
      val_rmse: null,
      test_loss: 0.047,
      test_accuracy: 0.986,
      test_rmse: null,
    },
    ...overrides,
  });
  return {
    ...run,
    state: { ...run.state!, test_size: 3000, progress: null, weights_epoch: 3 },
    ...overrides,
  };
}

/** Where the app went, for the assertions. */
function Location() {
  const location = useLocation();
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>;
}

function renderPage(path = `/runs/${RUN_ID}`) {
  return render(
    <ModalsProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/runs/:id" element={<RunPage />} />
          <Route path="*" element={null} />
        </Routes>
        <Location />
      </MemoryRouter>
    </ModalsProvider>
  );
}

const location = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  vi.clearAllMocks();
  auth.value = { user: { username: 'ada' }, ready: true };
  vi.mocked(api.exampleRuns.get).mockRejectedValue(new ApiError(404, null, 'Not found.'));
  vi.mocked(api.training.status).mockResolvedValue(STATUS);
  vi.mocked(api.training.runs.get).mockResolvedValue(finished());
  vi.mocked(api.training.runs.predictForm).mockReturnValue(new Promise(() => undefined));
});

it('shows a finished run with one main figure, its actions and its results', async () => {
  renderPage();
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Small CNN (MNIST)' })
  ).toBeInTheDocument();
  expect(api.training.runs.get).toHaveBeenCalledWith(RUN_ID, expect.anything());
  expect(screen.getByText('Completed')).toBeInTheDocument();
  // The facts: data, epochs trained, device, start.
  expect(screen.getByText(/MNIST · 3 epochs · Apple GPU \(MPS\) · started/)).toBeInTheDocument();
  // The main figure, how it was measured, and the figures next to it.
  expect(screen.getByText('98.6%')).toBeInTheDocument();
  expect(screen.getByText('Test accuracy')).toBeInTheDocument();
  expect(screen.getByText('2,958 of 3,000 test samples classified correctly.')).toBeInTheDocument();
  expect(screen.getByText('Best epoch').nextElementSibling).toHaveTextContent('3 of 3');
  // One filled action: Predict; the weights next to it; the rest in ⋯.
  expect(screen.getByRole('button', { name: 'Predict' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Weights (.pt)' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
  expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
    'Script (.py)',
    'Load into editor',
    'Delete',
  ]);
  // The register: curves first.
  const tabs = screen.getByRole('tablist', { name: 'Results' });
  expect(
    within(tabs)
      .getAllByRole('tab')
      .map((tab) => tab.textContent)
  ).toEqual(['Curves', 'Explanation', 'Files(2)', 'Log']);
  expect(screen.getByRole('tab', { name: 'Curves' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('heading', { name: 'Training curves' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Figures' })).toBeInTheDocument();
  expect(await axeViolations()).toEqual([]);
});

it('keeps the section of the register in the address', async () => {
  renderPage(`/runs/${RUN_ID}?tab=files`);
  expect(await screen.findByRole('tab', { name: /^Files/ })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  expect(screen.getByText('small_cnn_mnist.pt')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Download small_cnn_mnist.py' })).toBeInTheDocument();
  await userEvent.click(screen.getByRole('tab', { name: 'Log' }));
  expect(location()).toBe(`/runs/${RUN_ID}?tab=log`);
  expect(screen.getByRole('region', { name: 'Log (2 lines)' })).toHaveTextContent(
    'Downloading MNIST'
  );
  await userEvent.click(screen.getByRole('tab', { name: 'Curves' }));
  expect(location()).toBe(`/runs/${RUN_ID}`);
});

it('opens the predictions in a panel', async () => {
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: 'Predict' }));
  const panel = await screen.findByRole('dialog', { name: 'Predict' });
  expect(within(panel).getByText('With “Small CNN (MNIST)”')).toBeInTheDocument();
  expect(api.training.runs.predictForm).toHaveBeenCalledWith(RUN_ID, expect.anything());
});

it('loads the network of the run into the editor', async () => {
  let state: unknown = null;
  function Editor() {
    state = useLocation().state;
    return null;
  }
  render(
    <MemoryRouter initialEntries={[`/runs/${RUN_ID}`]}>
      <Routes>
        <Route path="/runs/:id" element={<RunPage />} />
        <Route path="/app" element={<Editor />} />
      </Routes>
    </MemoryRouter>
  );
  await userEvent.click(await screen.findByRole('button', { name: 'More actions' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Load into editor' }));
  await waitFor(() =>
    expect(state).toEqual({
      loadNetwork: {
        graph: expect.objectContaining({ nodes: expect.any(Array) }),
        name: 'Small CNN (MNIST)',
      },
    })
  );
});

it('goes back to the trainings after deleting the run', async () => {
  vi.mocked(api.training.runs.remove).mockResolvedValue(undefined);
  renderPage();
  await userEvent.click(await screen.findByRole('button', { name: 'More actions' }));
  await userEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(location()).toBe('/runs'));
  expect(api.training.runs.remove).toHaveBeenCalledWith(RUN_ID);
});

it('names the network of a run in the way back', async () => {
  vi.mocked(api.training.runs.get).mockResolvedValue(finished({ project: 7 }));
  vi.mocked(api.projects.get).mockResolvedValue({
    id: 7,
    name: 'Digits',
    role: 'owner',
    shared: false,
  } as never);
  renderPage();
  const back = await screen.findByRole('link', { name: 'All runs of “Digits”' });
  expect(back).toHaveAttribute('href', '/runs?project=7');
});

it('follows a run while it trains, without a main figure', async () => {
  vi.mocked(api.training.runs.get).mockResolvedValue(detail({ id: RUN_ID }));
  renderPage();
  expect(await screen.findByText('Epoch 4 of 10')).toBeInTheDocument();
  expect(screen.queryByText('Test accuracy')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Predict' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument();
  expect(
    within(screen.getByRole('tablist'))
      .getAllByRole('tab')
      .map((tab) => tab.textContent)
  ).toEqual(['Curves', 'Log']);
  // Asked for again a second later.
  await waitFor(() => expect(api.training.runs.get).toHaveBeenCalledTimes(2), { timeout: 2500 });
});

it('starts a failed run again, with its network, data and settings', async () => {
  const failed = detail({
    id: RUN_ID,
    status: 'failed',
    message: 'The training process stopped unexpectedly.',
    finished_at: '2026-10-28T10:02:00Z',
  });
  vi.mocked(api.training.runs.get).mockResolvedValue(failed);
  vi.mocked(api.training.runs.create).mockResolvedValue(
    detail({ id: '11111111-2222-4333-8444-555555555555' })
  );
  renderPage();
  expect(await screen.findByText('Training failed')).toBeInTheDocument();
  expect(screen.queryByText('Test accuracy')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'View the error' }));
  expect(screen.getByRole('tab', { name: 'Log' })).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
  expect(api.training.runs.create).toHaveBeenCalledWith({
    name: 'Small CNN',
    graph: failed.graph,
    dataset: { kind: 'builtin', id: 'mnist' },
    config: failed.config,
  });
  await waitFor(() => expect(location()).toBe('/runs/11111111-2222-4333-8444-555555555555'));
});

it('does not offer to start the run of someone else again', async () => {
  vi.mocked(api.training.runs.get).mockResolvedValue(
    detail({ id: RUN_ID, status: 'failed', started_by: 'grace', project: 7 })
  );
  vi.mocked(api.projects.get).mockResolvedValue({
    id: 7,
    name: 'Digits',
    role: 'viewer',
    shared: true,
  } as never);
  renderPage();
  expect(await screen.findByText('Training failed')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Start again' })).not.toBeInTheDocument();
});

it('shows the best trial of a search, and its trials above the curves', async () => {
  const run = searchDetail({ id: RUN_ID, status: 'completed', has_weights: true });
  vi.mocked(api.training.runs.get).mockResolvedValue(run);
  renderPage();
  expect(await screen.findByText('Trial 3, the best of 4.', { exact: false })).toBeInTheDocument();
  expect(screen.getByText('Best trial').nextElementSibling).toHaveTextContent('3 of 4');
  const trials = screen.getByRole('table', { name: 'Trials' });
  expect(
    trials.compareDocumentPosition(screen.getByRole('heading', { name: 'Training curves' }))
  ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  // The table scrolls in a box of its own, which the keyboard reaches.
  expect(screen.getByRole('region', { name: 'Trials' })).toHaveAttribute('tabindex', '0');
});

it('says when a run is not there or not shared', async () => {
  vi.mocked(api.training.runs.get).mockRejectedValue(new ApiError(404, null, 'Not found.'));
  renderPage();
  expect(
    await screen.findByRole('heading', { level: 2, name: 'Run not found' })
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'All runs' })).toHaveAttribute('href', '/runs');
  expect(await axeViolations()).toEqual([]);
});

it('does not ask the server for something that is not a run id', async () => {
  renderPage('/runs/foo');
  expect(
    await screen.findByRole('heading', { level: 2, name: 'Run not found' })
  ).toBeInTheDocument();
  expect(api.training.runs.get).not.toHaveBeenCalled();
});

it('offers to try again when the run cannot be loaded', async () => {
  vi.mocked(api.training.runs.get).mockRejectedValueOnce(new Error('Server unavailable'));
  renderPage();
  expect(await screen.findByText('Cannot load the run')).toBeInTheDocument();
  expect(screen.getByText('Server unavailable')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Small CNN (MNIST)' })
  ).toBeInTheDocument();
});

it('shows an ensemble with its members, and opens their pages', async () => {
  vi.mocked(api.training.runs.get).mockResolvedValue(ensembleDetail({ id: RUN_ID }));
  renderPage();
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Fraud ensemble' })
  ).toBeInTheDocument();
  expect(screen.getByText(/^Ensemble · /)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Predict' })).toBeInTheDocument();
  const members = screen.getByRole('table', { name: 'Members of the ensemble' });
  await userEvent.click(within(members).getByRole('button', { name: /MLP/ }));
  expect(location()).toBe('/runs/m1');
});

describe('The examples of the guest demo', () => {
  const example = () =>
    finished({ example: 'cnn_mnist', started_by: 'brickdnn-examples', project: null });

  it('shows visitors an example, read only, with the note and "Sign in to predict"', async () => {
    auth.value = { user: null, ready: true };
    vi.mocked(api.exampleRuns.get).mockResolvedValue(example());
    renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Small CNN (MNIST)' })
    ).toBeInTheDocument();
    // Only the examples are asked for: a visitor has no runs of their own.
    expect(api.exampleRuns.get).toHaveBeenCalledWith(RUN_ID, expect.anything());
    expect(api.training.runs.get).not.toHaveBeenCalled();
    expect(screen.getByText('You are looking at examples.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All examples' })).toHaveAttribute('href', '/runs');
    expect(screen.getByText('98.6%')).toBeInTheDocument();
    // One filled action, which asks to sign in; no predictions, weights or deleting.
    const signIn = screen.getByRole('button', { name: 'Sign in to predict' });
    expect(screen.queryByRole('button', { name: 'Predict' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Weights (.pt)' })).not.toBeInTheDocument();
    // The code and its network for the editor in ⋯, as on the page of a run of one's own.
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Script (.py)',
      'Load into editor',
    ]);
    await userEvent.keyboard('{Escape}');
    // Who started it is nobody's business: no "by brickdnn-examples".
    expect(screen.queryByText(/brickdnn-examples/)).not.toBeInTheDocument();
    expect(await axeViolations()).toEqual([]);
    await userEvent.click(signIn);
    expect(location()).toBe('/login');
  });

  it('keeps the weights of an example on the server', async () => {
    auth.value = { user: null, ready: true };
    vi.mocked(api.exampleRuns.get).mockResolvedValue(example());
    renderPage(`/runs/${RUN_ID}?tab=files`);
    expect(await screen.findByRole('tab', { name: /^Files/ })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.queryByText('small_cnn_mnist.pt')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download small_cnn_mnist.py' })).toBeInTheDocument();
    expect(screen.getByText(/The weights of an example stay on the server/)).toBeInTheDocument();
  });

  it('opens an example for a signed-in user, without the note', async () => {
    vi.mocked(api.training.runs.get).mockRejectedValue(new ApiError(404, null, 'Not found.'));
    vi.mocked(api.exampleRuns.get).mockResolvedValue(example());
    renderPage();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Small CNN (MNIST)' })
    ).toBeInTheDocument();
    expect(api.training.runs.get).toHaveBeenCalled();
    expect(screen.queryByText('You are looking at examples.')).not.toBeInTheDocument();
    // Nothing of it is theirs: they load its network and train it themselves.
    expect(screen.getByRole('button', { name: 'Load into editor' })).toHaveClass(
      'bd-button-primary'
    );
    expect(screen.queryByRole('button', { name: 'Predict' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign in to predict' })).not.toBeInTheDocument();
  });
});
