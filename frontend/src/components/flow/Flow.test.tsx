/**
 * The way in the header (docs/design/wireframe.md 1.1, 1.2): the step bar with the state of
 * each step, the network switcher, the help menu, and the steps at the bottom of phones.
 */
import { axeViolations, render, screen, userEvent, waitFor, within } from '@test-utils';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { api, setTokens, type Project, type RunSummary } from '@/api';
import { AuthProvider } from '@/auth/AuthContext';
import { resetBillingInfo } from '@/billing/useBillingInfo';
import { saveDraft } from '@/builder/draft';
import { resetLegalInfo } from '@/legal/useLegalInfo';
import { AppHeader } from '../AppHeader';
import { PHONE_QUERY } from '../layout/usePhone';
import { resetExampleRuns } from './exampleRuns';
import {
  publishEditorStatus,
  resetEditorStatus,
  resetFlowCaches,
  resetRunsFeed,
  type EditorStatus,
} from './index';
import { markResultsSeen } from './useFlowStatus';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      me: vi.fn(),
      logout: vi.fn(),
      analyze: vi.fn(),
      legal: { info: vi.fn(), page: vi.fn() },
      billing: { info: vi.fn(), state: vi.fn() },
      account: { usage: vi.fn() },
      agentActivity: { summary: vi.fn() },
      projects: { list: vi.fn() },
      training: { status: vi.fn(), runs: { list: vi.fn() } },
      examples: vi.fn(),
      exampleRuns: { list: vi.fn() },
    },
  };
});
vi.mock('@/approvals/pending', () => ({ usePendingApprovals: () => 0 }));

const GRAPH = {
  version: 1 as const,
  nodes: [{ id: 'in', type: 'Input', params: { shape: [4] }, position: { x: 0, y: 0 } }],
  edges: [],
};

function run(over: Partial<RunSummary> & Pick<RunSummary, 'id'>): RunSummary {
  return {
    name: 'Small CNN',
    status: 'completed',
    message: '',
    dataset: { kind: 'builtin', id: 'mnist', name: 'MNIST' },
    config: {} as RunSummary['config'],
    task: 'classification',
    epochs: 30,
    epochs_done: 30,
    metrics: null,
    best: null,
    tuning: null,
    trials_done: 0,
    best_trial: null,
    has_weights: true,
    stop_requested: false,
    total_params: 100,
    created_at: '2026-12-10T08:00:00Z',
    finished_at: '2026-12-10T08:10:00Z',
    project: 7,
    started_by: 'ada',
    family: 'neural',
    ...over,
  };
}

function project(id: number, name: string, updated: string): Project {
  return {
    id,
    name,
    description: '',
    graph: GRAPH,
    num_layers: 1,
    created_at: '2026-11-01T09:00:00Z',
    updated_at: updated,
    owner: { id: 1, username: 'ada' },
    role: 'owner',
    version: 1,
    updated_by: 'ada',
    shared: false,
    link_access: 'none',
    share_token: null,
  };
}

/** The current address and navigation state, for the links of the header. */
function Where() {
  const location = useLocation();
  return (
    <output data-testid="where">
      {location.pathname}
      {location.search}
      {location.state ? ` ${JSON.stringify(location.state)}` : ''}
    </output>
  );
}

function renderHeader(path: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppHeader />
        <Routes>
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

const steps = async () => within(await screen.findByRole('navigation', { name: 'Steps' }));
const where = () => screen.getByTestId('where');

function editorStatus(over: Partial<EditorStatus> = {}): EditorStatus {
  return {
    name: 'Small CNN',
    projectId: 7,
    readOnly: false,
    check: { state: 'valid' },
    saved: true,
    dataChosen: true,
    trainingOpen: false,
    runs: [],
    activeRun: null,
    examples: [],
    actions: {
      rename: vi.fn(),
      newNetwork: vi.fn(),
      importJson: vi.fn(),
      loadExample: vi.fn(),
      openProject: vi.fn(),
      openTraining: vi.fn(),
      closeTraining: vi.fn(),
      showGuide: vi.fn(),
    },
    ...over,
  };
}

function mockMatchMedia(phone: boolean) {
  vi.mocked(window.matchMedia).mockImplementation(
    (query: string) =>
      ({
        matches: phone && query === PHONE_QUERY,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }) as unknown as MediaQueryList
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetLegalInfo();
  resetBillingInfo();
  resetEditorStatus();
  resetRunsFeed();
  resetFlowCaches();
  resetExampleRuns();
  mockMatchMedia(false);
  setTokens({ access: 'access', refresh: 'refresh' });
  vi.mocked(api.me).mockResolvedValue({
    id: 1,
    username: 'ada',
    email: 'ada@example.com',
    date_joined: '2026-01-02T10:00:00Z',
  });
  vi.mocked(api.legal.info).mockResolvedValue({
    pages: { imprint: true, privacy: true, terms: false, refund: false, accessibility: false },
    terms_version: 'a',
    privacy_version: 'b',
    accept_terms_required: true,
    retention: { unused_uploads_days: 0, inactive_accounts_days: 0 },
  });
  vi.mocked(api.billing.info).mockResolvedValue({ enabled: false });
  vi.mocked(api.analyze).mockResolvedValue({ valid: true, errors: [], warnings: [] } as never);
  vi.mocked(api.training.status).mockResolvedValue({ builtin_datasets: [] } as never);
  vi.mocked(api.training.runs.list).mockResolvedValue([]);
  vi.mocked(api.projects.list).mockResolvedValue([]);
  vi.mocked(api.exampleRuns.list).mockResolvedValue([]);
  vi.mocked(api.examples).mockResolvedValue([]);
  saveDraft({ doc: GRAPH, name: 'Small CNN', projectId: 7, saved: true });
});

afterEach(() => {
  document.documentElement.removeAttribute('data-bottom-nav');
});

describe('The step bar', () => {
  it('shows the way of the open network, its state in the names, the page as current', async () => {
    vi.mocked(api.training.runs.list).mockResolvedValue([
      run({ id: 'live', status: 'running', epochs_done: 3, finished_at: null }),
      run({ id: 'r2' }),
      run({ id: 'r1', finished_at: '2026-12-09T08:00:00Z' }),
      run({ id: 'other', project: 9 }),
    ]);
    renderHeader('/runs');
    const training = await (
      await steps()
    ).findByRole('link', {
      name: 'Training, running, epoch 4 of 30',
    });
    expect(training).toHaveTextContent('Epoch 4/30');
    // Training opens the panel in the editor.
    expect(training).toHaveAttribute('href', '/app');
    expect(await (await steps()).findByRole('link', { name: 'Network, valid' })).toHaveAttribute(
      'href',
      '/app'
    );
    expect((await steps()).getByRole('link', { name: 'Data, not done yet' })).toHaveAttribute(
      'href',
      '/data'
    );
    // Results: the network's finished trainings; it leads to the latest one.
    const results = (await steps()).getByRole('link', { name: 'Results, 2 trainings' });
    expect(results).toHaveAttribute('aria-current', 'step');
    expect(results).toHaveAttribute('href', '/runs/r2');
    expect((await steps()).getAllByRole('link')).toHaveLength(4);
    expect(
      (await steps()).getAllByRole('link').filter((link) => link.hasAttribute('aria-current'))
    ).toHaveLength(1);
    expect(await axeViolations()).toEqual([]);
  });

  it('follows a training on every page, also as it goes on', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.mocked(api.training.runs.list).mockResolvedValue([
        run({ id: 'live', status: 'running', epochs_done: 3, finished_at: null }),
      ]);
      renderHeader('/networks');
      await (await steps()).findByRole('link', { name: /Training, running, epoch 4 of 30/ });
      // No step is current on My networks.
      expect(
        (await steps()).getAllByRole('link').some((link) => link.hasAttribute('aria-current'))
      ).toBe(false);
      vi.mocked(api.training.runs.list).mockResolvedValue([
        run({ id: 'live', status: 'running', epochs_done: 9, finished_at: null }),
      ]);
      await vi.advanceTimersByTimeAsync(5100);
      expect(
        await (await steps()).findByRole('link', { name: /Training, running, epoch 10 of 30/ })
      ).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('says how many problems the network has, and that results are new until seen', async () => {
    vi.mocked(api.analyze).mockResolvedValue({
      valid: false,
      errors: [{}, {}],
      warnings: [],
    } as never);
    markResultsSeen('project:7');
    vi.mocked(api.training.runs.list).mockResolvedValue([
      run({ id: 'new', finished_at: '2999-01-01T00:00:00Z' }),
    ]);
    const { unmount } = renderHeader('/data');
    const network = await (await steps()).findByRole('link', { name: 'Network, 2 problems' });
    expect(network).toHaveTextContent('2 problems');
    expect(
      await (await steps()).findByRole('link', { name: 'Results, 1 training, 1 new' })
    ).toHaveTextContent('1 new');
    expect((await steps()).getByRole('link', { name: /^Data/ })).toHaveAttribute(
      'aria-current',
      'step'
    );
    unmount();

    // Looking at the results counts as having seen them.
    renderHeader('/runs/new');
    expect(
      await (await steps()).findByRole('link', { name: 'Results, 1 training' })
    ).toHaveAttribute('aria-current', 'step');
  });

  it('takes the state from the editor and opens its training panel there', async () => {
    const status = editorStatus({
      check: { state: 'invalid', problems: 1 },
      dataChosen: true,
    });
    publishEditorStatus(status);
    renderHeader('/app');
    const network = await (await steps()).findByRole('link', { name: 'Network, 1 problem' });
    expect(network).toHaveAttribute('aria-current', 'step');
    expect((await steps()).getByRole('link', { name: 'Data, done' })).toBeInTheDocument();
    await userEvent.click((await steps()).getByRole('link', { name: /^Training/ }));
    expect(status.actions.openTraining).toHaveBeenCalled();
    expect(where()).toHaveTextContent(/^\/app$/);

    // With the panel open, Training is the current step and Network closes the panel.
    publishEditorStatus({ ...status, trainingOpen: true });
    expect(await (await steps()).findByRole('link', { name: /^Training/ })).toHaveAttribute(
      'aria-current',
      'step'
    );
    await userEvent.click((await steps()).getByRole('link', { name: /^Network/ }));
    expect(status.actions.closeTraining).toHaveBeenCalled();
    // The editor's list of runs is used: no list of its own.
    expect(api.training.runs.list).not.toHaveBeenCalled();
  });

  it('leads elsewhere to the editor with the training panel open', async () => {
    renderHeader('/networks');
    await userEvent.click(await (await steps()).findByRole('link', { name: /^Training/ }));
    expect(where()).toHaveTextContent('/app {"openTraining":true}');
  });
});

describe('Phones', () => {
  it('show the steps at the bottom of the screen instead of the bar, and keep room for them', async () => {
    mockMatchMedia(true);
    vi.mocked(api.training.runs.list).mockResolvedValue([run({ id: 'r1' })]);
    renderHeader('/runs/r1');
    const nav = await screen.findByRole('navigation', { name: 'Steps' });
    expect(await within(nav).findByRole('link', { name: 'Results, 1 training' })).toHaveAttribute(
      'aria-current',
      'step'
    );
    expect(within(nav).getByRole('link', { name: 'Training, done' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('data-bottom-nav');
    // Without a menu of pages.
    expect(screen.queryByRole('button', { name: 'Pages' })).not.toBeInTheDocument();
  });
});

describe('Visitors', () => {
  const EXAMPLES = [
    run({ id: 'e1', name: 'Gradient boosting classifier', project: null, example: 'boosting' }),
    run({ id: 'e2', name: 'U-Net (image segmentation)', project: null, example: 'unet_shapes' }),
    run({ id: 'e3', name: 'Small CNN (MNIST)', project: null, example: 'cnn_mnist' }),
  ];

  beforeEach(() => {
    setTokens(null);
    vi.mocked(api.exampleRuns.list).mockResolvedValue(EXAMPLES);
    saveDraft({ doc: GRAPH, name: 'Small CNN (MNIST)', projectId: null });
  });

  it('see the steps with the examples of the guest demo', async () => {
    renderHeader('/data');
    const nav = await steps();
    // Results: the examples, leading to the one of the network on the canvas.
    expect(await nav.findByRole('link', { name: 'Results, 3 examples' })).toHaveAttribute(
      'href',
      '/runs/e3'
    );
    expect(nav.getByRole('link', { name: 'Training, done' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: /^Data,/ })).toHaveAttribute('aria-current', 'step');
    // Their own runs are never asked for: they have none.
    expect(api.training.runs.list).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Sign up' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log in' })).toBeInTheDocument();
    // No network switcher outside the editor.
    expect(screen.queryByRole('button', { name: /Switch network$/ })).not.toBeInTheDocument();
  });

  it('who have not opened the editor yet see the network it opens first', async () => {
    localStorage.clear();
    vi.mocked(api.examples).mockResolvedValue([
      { id: 'cnn_mnist', name: 'Small CNN (MNIST)', description: '', graph: GRAPH } as never,
    ]);
    renderHeader('/runs');
    const nav = await steps();
    expect(await nav.findByRole('link', { name: 'Network, valid' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Results, 3 examples' })).toHaveAttribute(
      'href',
      '/runs/e3'
    );
  });

  it('have the prices, the guides, the legal pages, language and design in help', async () => {
    vi.mocked(api.billing.info).mockResolvedValue({ enabled: true } as never);
    renderHeader('/pricing');
    expect(await screen.findByRole('link', { name: 'Sign up' })).toBeInTheDocument();
    await steps();
    await userEvent.click(screen.getByRole('button', { name: 'Help' }));
    expect(await screen.findByRole('menuitem', { name: 'Pricing' })).toHaveAttribute(
      'href',
      '/pricing'
    );
    expect(
      screen.getByRole('menuitem', { name: /^Guides ?\(opens in a new tab\)$/ })
    ).toHaveAttribute('href', '/guides/');
    expect(screen.getByRole('menuitem', { name: 'Imprint' })).toHaveAttribute('href', '/imprint');
    expect(
      screen.getByRole('menuitem', { name: /^Source code on GitHub ?\(opens in a new tab\)$/ })
    ).toHaveAttribute('target', '_blank');
    // Next to the steps the header has no room for them: language and design are here.
    expect(screen.getByRole('menuitem', { name: 'Deutsch' })).toBeInTheDocument();
  });

  it('name their network in the editor', async () => {
    publishEditorStatus(editorStatus({ projectId: null, name: 'Mine' }));
    renderHeader('/app');
    expect(await screen.findByRole('textbox', { name: 'Network name' })).toHaveValue('Mine');
    expect(await steps()).toBeTruthy();
  });
});

describe('The help menu', () => {
  it('opens the guide in the editor, from any page', async () => {
    renderHeader('/networks');
    await userEvent.click(await screen.findByRole('button', { name: 'Help' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Guide to the editor' }));
    expect(where()).toHaveTextContent('/app {"showGuide":true}');
  });

  it('has no prices for accounts: the account menu leads to the plans', async () => {
    vi.mocked(api.billing.info).mockResolvedValue({ enabled: true } as never);
    renderHeader('/networks');
    await userEvent.click(await screen.findByRole('button', { name: 'Help' }));
    await screen.findByRole('menuitem', { name: 'Guide to the editor' });
    expect(screen.queryByRole('menuitem', { name: 'Pricing' })).not.toBeInTheDocument();
  });
});

describe('The network switcher', () => {
  it('names the open network and lists the others changed last', async () => {
    vi.mocked(api.projects.list).mockResolvedValue([
      project(7, 'Small CNN', '2026-12-10T09:00:00Z'),
      project(8, 'Older MLP', '2026-12-01T09:00:00Z'),
      project(9, 'Newer U-Net', '2026-12-09T09:00:00Z'),
    ]);
    renderHeader('/runs');
    await userEvent.click(await screen.findByRole('button', { name: 'Small CNN, Switch network' }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(
      expect.arrayContaining(['Newer U-Net', 'Older MLP', 'All networks…', 'New network'])
    );
    expect(items.findIndex((item) => item.textContent === 'Newer U-Net')).toBeLessThan(
      items.findIndex((item) => item.textContent === 'Older MLP')
    );
    expect(screen.queryByRole('menuitem', { name: 'Small CNN' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'All networks…' })).toHaveAttribute(
      'href',
      '/networks'
    );
    // A network opens in the editor.
    await userEvent.click(screen.getByRole('menuitem', { name: 'Older MLP' }));
    // (`/` leads on to the editor in the app.)
    await waitFor(() => expect(where()).toHaveTextContent(/^\/$/));
  });

  it('renames the network in the editor, and Escape brings the name back', async () => {
    const status = editorStatus();
    publishEditorStatus(status);
    renderHeader('/app');
    const name = await screen.findByRole('textbox', { name: 'Network name' });
    await userEvent.type(name, '!');
    expect(status.actions.rename).toHaveBeenLastCalledWith('Small CNN!');
    await userEvent.keyboard('{Escape}');
    expect(status.actions.rename).toHaveBeenLastCalledWith('Small CNN');
    expect(name).toHaveValue('Small CNN');
    // The menu asks the editor for another network.
    await userEvent.click(screen.getByRole('button', { name: 'Switch network' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'New network' }));
    expect(status.actions.newNetwork).toHaveBeenCalled();
  });
});
