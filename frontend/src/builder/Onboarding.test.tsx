/** The guide for a first visit (shown once, skippable, re-openable) and the empty canvas. */
import { EditorHeader, render, screen, userEvent, waitFor } from '@test-utils';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import type { Example, GraphDocument } from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { DEFAULT_SOURCE } from '@/training/settings';
import { useTraining, type TrainingController } from '@/training/useTraining';
import { BuilderPage } from './BuilderPage';
import { CLASSICAL_CATALOG } from './classicalFixtures';
import { loadDraft, saveDraft } from './draft';
import { GUIDE_KEY, GUIDE_STEPS, guideSeen, OnboardingGuide, startExamples } from './Onboarding';

vi.mock('@/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/training/useTraining', () => ({ useTraining: vi.fn() }));
const catalogState: { examples: Example[] } = { examples: [] };
vi.mock('./useCatalog', () => ({
  useCatalog: () => ({
    catalog: CLASSICAL_CATALOG,
    examples: catalogState.examples,
    error: null,
    reload: vi.fn(),
  }),
}));
vi.mock('./useAnalysis', () => ({
  useAnalysis: () => ({ analysis: null, loading: false, error: null }),
}));

const GRAPH: GraphDocument = {
  version: 1,
  nodes: [{ id: 'in', type: 'Input', params: { shape: [8] }, position: { x: 0, y: 0 } }],
  edges: [],
};

function example(id: string, name: string): Example {
  return { id, name, description: `About ${name}.`, order: 1, graph: GRAPH };
}

const EXAMPLES = [
  example('tabular_regression', 'Tabular regression'),
  example('mlp_mnist', 'MLP classifier (MNIST)'),
  example('cnn_mnist', 'Small CNN (MNIST)'),
  example('resnet_block', 'Residual block'),
  example('unet', 'U-Net (image segmentation)'),
  example('gp_regression', 'Gaussian process regression'),
];

function renderBuilder(graph: GraphDocument = GRAPH) {
  saveDraft({ doc: graph, name: 'Mine', projectId: null });
  return render(
    <MemoryRouter>
      <EditorHeader />
      <BuilderPage />
    </MemoryRouter>
  );
}

/** "Guide to the editor" in the header's help menu. */
async function showGuide() {
  await userEvent.click(screen.getByRole('button', { name: 'Help' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: 'Guide to the editor' }));
}

const firstStep = () =>
  screen.findByRole('dialog', { name: GUIDE_STEPS[0].title }, { timeout: 3000 });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  catalogState.examples = [];
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    ready: true,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  });
  vi.mocked(useTraining).mockReturnValue({
    open: vi.fn(),
    opened: false,
    data: { source: DEFAULT_SOURCE, setSource: vi.fn(), reloadDatasets: vi.fn() },
  } as unknown as TrainingController);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('The guide to the builder', () => {
  it('walks through the steps and is remembered when finished', async () => {
    const onClose = vi.fn();
    render(<OnboardingGuide opened onClose={onClose} />);
    expect(await firstStep()).toHaveTextContent('Drag a layer onto the canvas');
    expect(screen.getByText('1 of 5')).toBeInTheDocument();

    for (const step of GUIDE_STEPS.slice(1)) {
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByRole('dialog', { name: step.title })).toBeInTheDocument();
    }
    expect(screen.getByText(/The \? button shows this guide again/)).toBeInTheDocument();
    expect(guideSeen()).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalled();
    expect(guideSeen()).toBe(true);
  });

  it('can be skipped, also with Escape', async () => {
    const onClose = vi.fn();
    const { unmount } = render(<OnboardingGuide opened onClose={onClose} />);
    await firstStep();
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(GUIDE_KEY)).not.toBeNull();
    unmount();

    localStorage.clear();
    render(<OnboardingGuide opened onClose={onClose} />);
    await firstStep();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(guideSeen()).toBe(true);
  });

  it('is not shown in tests unless asked', async () => {
    renderBuilder();
    await screen.findByLabelText('Network name');
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('starts once on a first visit and opens again from the help menu', async () => {
    vi.stubEnv('MODE', 'development');
    const { unmount } = renderBuilder();
    await firstStep();
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    unmount();

    // The next visit in this browser: no guide …
    renderBuilder();
    await screen.findByLabelText('Network name');
    await new Promise((resolve) => setTimeout(resolve, 900));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // … until it is asked for.
    await showGuide();
    expect(await firstStep()).toBeInTheDocument();
  });

  it('gives way to the first-steps tutorial of a new account', async () => {
    vi.stubEnv('MODE', 'development');
    const endTutorial = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 3, username: 'grace', email: '', date_joined: '', tutorial_due: true },
      ready: true,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      endTutorial,
    });
    renderBuilder();
    expect(
      await screen.findByRole('heading', { name: 'Welcome to Brick DNN!' }, { timeout: 3000 })
    ).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 900));
    // Not the short guide besides.
    expect(screen.queryByText('1 of 5')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'I only want to connect Claude' }));
    expect(endTutorial).toHaveBeenCalledWith('connect_agent');
    // Nor afterwards: the guide counts as seen.
    expect(guideSeen()).toBe(true);
  });

  it('opens the first-steps tutorial again from the help menu for any account, staff included', async () => {
    vi.stubEnv('MODE', 'development');
    const endTutorial = vi.fn().mockResolvedValue(undefined);
    // An admin: the tutorial was never due for them.
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 1, username: 'admin', email: '', date_joined: '', tutorial_due: false },
      ready: true,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      endTutorial,
    });
    renderBuilder();
    await screen.findByLabelText('Network name');
    await new Promise((resolve) => setTimeout(resolve, 900));
    // Signed in: nothing starts by itself.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await showGuide();
    expect(
      await screen.findByRole('heading', { name: 'Welcome to Brick DNN!' }, { timeout: 3000 })
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Welcome to Brick DNN!' })
      ).not.toBeInTheDocument()
    );

    // Opened again it starts anew; Escape closes it too, and nothing is saved.
    await showGuide();
    await screen.findByRole('heading', { name: 'Welcome to Brick DNN!' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Welcome to Brick DNN!' })
      ).not.toBeInTheDocument()
    );
    expect(endTutorial).not.toHaveBeenCalled();
  });

  it('survives a browser without storage', async () => {
    const getItem = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(guideSeen()).toBe(true); // never, rather than on every visit
    const onClose = vi.fn();
    render(<OnboardingGuide opened onClose={onClose} />);
    await firstStep();
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(onClose).toHaveBeenCalled();
    getItem.mockRestore();
    setItem.mockRestore();
  });
});

describe('The empty canvas', () => {
  it('offers one example of each kind', () => {
    expect(startExamples(EXAMPLES).map((e) => e.id)).toEqual([
      'mlp_mnist',
      'cnn_mnist',
      'unet',
      'gp_regression',
    ]);
    // A server with other examples: the first four.
    expect(startExamples(EXAMPLES.slice(3, 4)).map((e) => e.id)).toEqual(['resnet_block']);
  });

  it('starts from an example card', async () => {
    catalogState.examples = EXAMPLES;
    renderBuilder({ version: 1, nodes: [], edges: [] });
    expect(await screen.findByText('Start building')).toBeInTheDocument();
    expect(screen.getByText('Or start from an example')).toBeInTheDocument();
    const cards = screen.getAllByRole('button', { name: /^Start from the example/ });
    expect(cards.map((card) => card.getAttribute('aria-label'))).toEqual([
      'Start from the example MLP classifier (MNIST)',
      'Start from the example Small CNN (MNIST)',
      'Start from the example U-Net (image segmentation)',
      'Start from the example Gaussian process regression',
    ]);
    await userEvent.click(cards[2]);
    await waitFor(() => expect(loadDraft()?.name).toBe('U-Net (image segmentation)'));
    expect(screen.queryByText('Start building')).not.toBeInTheDocument();
  });
});
