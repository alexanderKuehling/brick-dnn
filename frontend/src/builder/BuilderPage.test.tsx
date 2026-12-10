/** Opening the training panel from the Data tab ("Train with this data"). */
import { act, render, screen, userEvent, waitFor } from '@test-utils';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import type { TrainingStatus } from '@/api';
import type { Analysis, GraphDocument, LayerCatalog, LayerSpec } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { ANALYSIS, DOC, STATUS } from '@/training/fixtures';
import {
  DEFAULT_SOURCE,
  loadNetworkSource,
  saveNetworkSource,
  type SourceChoice,
} from '@/training/settings';
import { useTraining, type TrainingController } from '@/training/useTraining';
import { BuilderPage } from './BuilderPage';
import { loadDraft, saveDraft } from './draft';

vi.mock('@/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/training/useTraining', () => ({ useTraining: vi.fn() }));
// Null: the page waits for the layer types (enough for the navigation tests).
const catalog = vi.hoisted(() => ({ current: null as LayerCatalog | null }));
vi.mock('./useCatalog', () => ({
  useCatalog: () => ({ catalog: catalog.current, examples: [], error: null, reload: vi.fn() }),
}));
const analysis = vi.hoisted(() => ({ current: null as Analysis | null }));
vi.mock('./useAnalysis', () => ({
  useAnalysis: () => ({ analysis: analysis.current, loading: false, error: null }),
}));

let navigate: NavigateFunction = () => undefined;

function Probe() {
  const location = useLocation();
  navigate = useNavigate();
  return (
    <output data-testid="location">
      {location.pathname}
      {location.state ? ` ${JSON.stringify(location.state)}` : ''}
    </output>
  );
}

function setup(
  initial: SourceChoice = { tab: 'builtin', builtin: 'iris', upload: 7 },
  status: TrainingStatus | null = null
) {
  let source = initial;
  let selection = 0;
  const apply = (update: SourceChoice | ((current: SourceChoice) => SourceChoice)) => {
    source = typeof update === 'function' ? update(source) : update;
  };
  const data = {
    get source() {
      return source;
    },
    get selection() {
      return selection;
    },
    setSource: vi.fn((update: SourceChoice | ((current: SourceChoice) => SourceChoice)) => {
      apply(update);
      selection += 1;
    }),
    preselect: vi.fn(apply),
    reloadDatasets: vi.fn(),
  };
  const training = {
    open: vi.fn(),
    opened: false,
    activeRun: null,
    status,
    data,
  } as unknown as TrainingController;
  vi.mocked(useTraining).mockReturnValue(training);
  render(
    <MemoryRouter initialEntries={['/']}>
      <BuilderPage />
      <Probe />
    </MemoryRouter>
  );
  return { training, data, source: () => source };
}

const layer = (type: string, category: string): LayerSpec => ({
  type,
  label: type,
  category,
  description: '',
  params: [],
  min_inputs: type === 'Input' ? 0 : 1,
  max_inputs: type === 'Input' ? 0 : 1,
});
/** A network for MNIST's images. */
const MNIST_DOC: GraphDocument = {
  ...DOC,
  nodes: [
    { ...DOC.nodes[0], params: { shape: [1, 28, 28] } },
    { ...DOC.nodes[1], params: { out_features: 10 } },
  ],
};
const CATALOG: LayerCatalog = {
  categories: ['Input', 'Basic'],
  layers: [layer('Input', 'Input'), layer('Linear', 'Basic')],
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  catalog.current = null;
  analysis.current = null;
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    ready: true,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  });
});

describe('BuilderPage', () => {
  it('opens the training panel with the dataset from the Data tab, also when it is open already', () => {
    const { training, data, source } = setup();
    expect(training.open).not.toHaveBeenCalled();

    // E.g. "Train with it" in a notification that outlived the Data tab.
    act(() => navigate('/', { state: { openTraining: true, dataset: 42 } }));
    expect(training.open).toHaveBeenCalledTimes(1);
    expect(source()).toEqual({ tab: 'upload', builtin: 'iris', upload: 42 });
    expect(data.reloadDatasets).toHaveBeenCalled();
    // The state is cleared, so reloading the page does not open the panel again.
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/);
  });

  it('has Train under the canvas on phones, which says that the data comes next', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 1, username: 'ada', email: '', date_joined: '2026-01-01T00:00:00Z' },
      ready: true,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });
    saveDraft({ doc: DOC, name: 'Iris MLP', projectId: null });
    catalog.current = CATALOG;
    analysis.current = ANALYSIS;
    const { training } = setup(DEFAULT_SOURCE);
    // jsdom's window is 1024 px wide, so the bar of phones is hidden: found by its target.
    const bar = document.querySelector<HTMLButtonElement>('[data-tour="train-icon"]')!;
    expect(bar).toHaveTextContent('Train Then choose the data');
    expect(bar).not.toBeVisible();
    // The toolbar's button says the same.
    const button = screen.getByRole('button', { name: 'Train Then choose the data' });
    await userEvent.click(button);
    expect(training.open).toHaveBeenCalledTimes(1);
  });

  it('preselects the built-in dataset that fits a network without a data choice of its own', () => {
    saveDraft({ doc: MNIST_DOC, name: 'Small CNN (MNIST)', projectId: null });
    const { data, source } = setup(DEFAULT_SOURCE, STATUS);
    expect(source()).toEqual({ tab: 'builtin', builtin: 'mnist', upload: null });
    // Not a choice of the user: the network is not adapted, nothing is remembered for it.
    expect(data.setSource).not.toHaveBeenCalled();
    expect(loadNetworkSource('name:Small CNN (MNIST)')).toBeNull();
  });

  it('brings back the data chosen for the network and remembers new choices', () => {
    saveDraft({ doc: MNIST_DOC, name: 'Small CNN (MNIST)', projectId: null });
    saveNetworkSource('name:Small CNN (MNIST)', { tab: 'random', builtin: null, upload: null });
    const { source } = setup({ tab: 'upload', builtin: null, upload: 3 }, STATUS);
    expect(source()).toEqual({ tab: 'random', builtin: null, upload: null });

    act(() => navigate('/', { state: { openTraining: true, dataset: 42 } }));
    expect(source()).toEqual({ tab: 'upload', builtin: null, upload: 42 });
    expect(loadNetworkSource('name:Small CNN (MNIST)')).toEqual(source());
  });

  it('keeps the last choice for a network that no built-in dataset fits', () => {
    saveDraft({ doc: DOC, name: 'Iris MLP', projectId: null });
    const { source } = setup({ tab: 'upload', builtin: null, upload: 7 }, STATUS);
    expect(source()).toEqual({ tab: 'upload', builtin: null, upload: 7 });
  });

  it('loads the network of a run from its results page ("Load into editor")', async () => {
    setup();
    act(() =>
      navigate('/', {
        state: { loadNetwork: { graph: MNIST_DOC, name: 'Small CNN (MNIST)' } },
      })
    );
    // An unsaved copy of the trained network; the state is cleared, so a reload keeps edits.
    await waitFor(() => expect(loadDraft()?.name).toBe('Small CNN (MNIST)'));
    expect(loadDraft()?.doc.nodes[0].params).toEqual({ shape: [1, 28, 28] });
    expect(loadDraft()?.projectId).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/);
  });

  it('only opens the panel without a dataset', () => {
    const { training, data } = setup();
    act(() => navigate('/', { state: { openTraining: true } }));
    expect(training.open).toHaveBeenCalledTimes(1);
    expect(data.setSource).not.toHaveBeenCalled();
  });
});
