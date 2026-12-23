/** Opening the training panel from the Data tab ("Train with this data"). */
import { act, cleanup, render, screen, userEvent, waitFor } from '@test-utils';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import type { TrainingStatus } from '@/api';
import type { Analysis, Example, GraphDocument, LayerCatalog, LayerSpec } from '@/api/types';
import { useAuth } from '@/auth/AuthContext';
import { PHONE_QUERY } from '@/components/layout/usePhone';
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
const examples = vi.hoisted(() => ({ current: [] as Example[] }));
vi.mock('./useCatalog', () => ({
  useCatalog: () => ({
    catalog: catalog.current,
    examples: examples.current,
    error: null,
    reload: vi.fn(),
  }),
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
  status: TrainingStatus | null = null,
  state: unknown = null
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
    <MemoryRouter initialEntries={[{ pathname: '/', state }]}>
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
  examples.current = [];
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

  it('leaves out the first example on a first visit with a dataset: the data comes first', async () => {
    examples.current = [
      { id: 'cnn_mnist', name: 'Small CNN (MNIST)', description: '', order: 1, graph: MNIST_DOC },
    ];
    const first = setup(DEFAULT_SOURCE, STATUS);
    await waitFor(() => expect(loadDraft()?.name).toBe('Small CNN (MNIST)'));
    expect(first.source()).toEqual({ tab: 'builtin', builtin: 'mnist', upload: null });
    cleanup();

    localStorage.clear();
    const { source } = setup(DEFAULT_SOURCE, STATUS, { openTraining: true, dataset: 42 });
    // The canvas stays empty for the network made for the data (useDatasetFit).
    await waitFor(() => expect(loadDraft()?.doc.nodes).toEqual([]));
    expect(source()).toEqual({ tab: 'upload', builtin: null, upload: 42 });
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
    // A phone: the action bar under the canvas instead of the buttons in the toolbar.
    vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
      matches: query === PHONE_QUERY,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    try {
      const { training } = setup(DEFAULT_SOURCE);
      const bar = document.querySelector<HTMLButtonElement>('[data-tour="train-icon"]')!;
      expect(bar).toHaveTextContent('Train Then choose the data');
      await userEvent.click(bar);
      expect(training.open).toHaveBeenCalledTimes(1);
      // The layers and the properties open as sheets from below.
      await userEvent.click(screen.getByRole('button', { name: 'Add a layer' }));
      expect(await screen.findByRole('dialog', { name: 'Layers' })).toBeInTheDocument();
      // The layers are drawn one below the other, as wide as the canvas.
      const layers = [...document.querySelectorAll('[data-vertical]')];
      expect(layers.length).toBeGreaterThan(0);
    } finally {
      vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    }
  });

  it('has no action bar from tablets on: Train is in the toolbar', () => {
    saveDraft({ doc: DOC, name: 'Iris MLP', projectId: null });
    catalog.current = CATALOG;
    analysis.current = ANALYSIS;
    setup(DEFAULT_SOURCE);
    expect(document.querySelector('[data-tour="train-icon"]')).toBeNull();
    expect(document.querySelector('[data-tour="train"]')).toBeInTheDocument();
    expect(document.querySelector('[data-vertical]')).toBeNull();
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
