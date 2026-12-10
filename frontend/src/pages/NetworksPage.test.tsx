import { axeViolations, render, screen, userEvent, waitFor, within } from '@test-utils';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { ModalsProvider } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { api, type Example, type GraphDocument, type Project, type RunSummary } from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { loadDraft } from '@/builder/draft';
import { PHONE_QUERY } from '@/components/layout';
import { i18n } from '@/i18n';
import { NetworksPage, RedirectToNetworks } from './NetworksPage';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      layers: vi.fn(),
      examples: vi.fn(),
      training: { runs: { list: vi.fn() } },
      projects: {
        list: vi.fn(),
        update: vi.fn(),
        remove: vi.fn(),
        duplicate: vi.fn(),
        members: { list: vi.fn(), remove: vi.fn() },
        data: { list: vi.fn() },
      },
    },
  };
});

vi.mock('@/auth/AuthContext', () => ({ useAuth: vi.fn() }));

const GRAPH = { version: 1 as const, nodes: [], edges: [] };
const CNN: GraphDocument = {
  version: 1,
  nodes: [
    { id: 'in', type: 'Input', params: { shape: [1, 28, 28] } },
    { id: 'conv', type: 'Conv2d', params: {} },
    { id: 'fc', type: 'Linear', params: {} },
  ],
  edges: [
    { source: 'in', target: 'conv' },
    { source: 'conv', target: 'fc' },
  ],
};

function project(over: Partial<Project> & Pick<Project, 'id' | 'name'>): Project {
  return {
    description: '',
    graph: GRAPH,
    num_layers: 3,
    created_at: '2026-10-01T09:00:00Z',
    updated_at: '2026-11-08T16:20:00Z',
    owner: { id: 1, username: 'alex' },
    role: 'owner',
    version: 1,
    updated_by: 'alex',
    shared: false,
    link_access: 'none',
    share_token: null,
    ...over,
  };
}

const MINE = project({ id: 1, name: 'Small CNN', shared: true, version: 4, graph: CNN });
const PRIVATE = project({
  id: 2,
  name: 'Tabular regression',
  created_at: '2026-11-01T09:00:00Z',
  updated_at: '2026-11-02T09:00:00Z',
});
const EDITING = project({
  id: 3,
  name: 'Residual CNN',
  owner: { id: 2, username: 'maria' },
  role: 'editor',
  shared: true,
  updated_by: 'maria',
  version: 9,
});
const VIEWING = project({
  id: 4,
  name: 'LSTM classifier',
  owner: { id: 3, username: 'jonas' },
  role: 'viewer',
  shared: true,
  updated_by: 'jonas',
});

function run(id: string, network: number | null, metrics: object, status = 'completed') {
  return { id, name: `Run ${id}`, project: network, status, metrics } as unknown as RunSummary;
}

const RUNS = [
  run('a', 1, { val_accuracy: 0.97, test_accuracy: 0.912 }),
  run('b', 1, { val_accuracy: 0.99, test_accuracy: 0.986 }),
  // Neither a failed run nor one without a test result counts against the test results.
  run('c', 1, { val_accuracy: 0.999, test_accuracy: 0.999 }, 'failed'),
  run('d', 1, { val_accuracy: 0.995 }),
  run('e', 3, { val_rmse: 4.2 }),
  run('f', 3, { val_rmse: 3.1 }),
];

const EXAMPLES: Example[] = [
  { id: 'mlp_mnist', name: 'MLP (MNIST)', description: 'Three layers.', order: 1, graph: CNN },
  { id: 'unet', name: 'U-Net', description: 'Segmentation.', order: 2, graph: GRAPH },
];

function renderPage(path = '/networks') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ModalsProvider>
        <NetworksPage />
      </ModalsProvider>
    </MemoryRouter>
  );
}

async function openMenu(name: string) {
  const card = await screen.findByRole('article', { name });
  await userEvent.click(within(card).getByRole('button', { name: 'Network actions' }));
  return screen.findByRole('menu');
}

/** Filled buttons in the primary colour (theme.ts): the primary actions on the screen. */
function primaryButtons() {
  return [...document.querySelectorAll('.bd-button-primary')];
}

/** The layout of a phone (below Mantine's `sm`) for the rest of the test. */
function onPhone(phone = true) {
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: phone && query === PHONE_QUERY,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.spyOn(notifications, 'show').mockImplementation(() => 'id');
  vi.mocked(useAuth).mockReturnValue({
    user: { id: 1, username: 'alex', email: '', date_joined: '2026-01-01T00:00:00Z' },
    ready: true,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  });
  vi.mocked(api.projects.list).mockResolvedValue([MINE, PRIVATE, EDITING, VIEWING]);
  vi.mocked(api.training.runs.list).mockResolvedValue(RUNS);
  vi.mocked(api.layers).mockResolvedValue({
    categories: ['Input', 'Convolution', 'Basic'],
    layers: [
      { type: 'Input', category: 'Input' },
      { type: 'Conv2d', category: 'Convolution' },
      { type: 'Linear', category: 'Basic' },
    ],
  } as never);
  vi.mocked(api.examples).mockResolvedValue(EXAMPLES);
});

afterEach(() => onPhone(false));

describe('NetworksPage', () => {
  it('lists own networks as cards with their facts and a picture of their layers', async () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'My networks' })).toBeInTheDocument();
    const mine = await screen.findByRole('article', { name: 'Small CNN' });
    expect(within(mine).getByText(/^3 layers · shared · updated /)).toBeInTheDocument();
    // The picture: one tile per layer, in the colour of its category, hidden from readers.
    const tiles = mine.querySelector('svg[data-layers]');
    expect(tiles).toHaveAttribute('data-layers', '3');
    expect(tiles?.closest('[aria-hidden]')).not.toBeNull();
    const other = screen.getByRole('article', { name: 'Tabular regression' });
    expect(within(other).getByText(/^3 layers · updated /)).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Residual CNN' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Mine/ })).toHaveAttribute('aria-selected', 'true');
    // One primary action: New network.
    expect(primaryButtons()).toHaveLength(1);
    expect(primaryButtons()[0]).toHaveTextContent('New network');
  });

  it('shows the best finished run of each network', async () => {
    renderPage();
    const mine = await screen.findByRole('article', { name: 'Small CNN' });
    // The best test accuracy of the finished runs (not the failed one, not a validation one).
    expect(await within(mine).findByText('98.6%')).toBeInTheDocument();
    expect(within(mine).getByText('Best run: 98.6% Test accuracy')).toBeInTheDocument();
    // The figure is not in the display face, and the name of its metric stands under it.
    const figure = within(mine).getByText('98.6%');
    expect(figure.nextElementSibling).toHaveTextContent('Test accuracy');
    const other = screen.getByRole('article', { name: 'Tabular regression' });
    expect(within(other).getByText('not trained yet')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: /Shared with me/ }));
    // For an error, the lowest one.
    const editing = screen.getByRole('article', { name: 'Residual CNN' });
    expect(within(editing).getByText('3.1')).toBeInTheDocument();
    expect(within(editing).getByText('RMSE (validation)')).toBeInTheDocument();
  });

  it('leaves the best run out while the runs are not known', async () => {
    vi.mocked(api.training.runs.list).mockRejectedValue(new Error('offline'));
    renderPage();
    const mine = await screen.findByRole('article', { name: 'Small CNN' });
    expect(within(mine).queryByText('not trained yet')).not.toBeInTheDocument();
    expect(within(mine).queryByText('98.6%')).not.toBeInTheDocument();
  });

  it('lists networks shared with the user, with owner and role', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('tab', { name: /Shared with me/ }));
    const editing = screen.getByRole('article', { name: 'Residual CNN' });
    expect(within(editing).getByText(/^by maria · 3 layers · updated .* by maria$/)).toBeVisible();
    expect(within(editing).getByText('Can edit')).toBeInTheDocument();
    const viewing = screen.getByRole('article', { name: 'LSTM classifier' });
    expect(within(viewing).getByText(/^by jonas · /)).toBeInTheDocument();
    expect(within(viewing).getByText('Can view')).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Small CNN' })).not.toBeInTheDocument();
  });

  it('opens the shared tab from the address', async () => {
    renderPage('/networks?tab=shared');
    expect(await screen.findByRole('article', { name: 'Residual CNN' })).toBeInTheDocument();
  });

  it('searches the networks and orders them', async () => {
    renderPage();
    await screen.findByRole('article', { name: 'Small CNN' });
    // Newest change first: Small CNN (8 Nov), Tabular regression (2 Nov).
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Small CNN',
      'Tabular regression',
    ]);
    await userEvent.click(screen.getByRole('button', { name: 'Order: Last changed' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Last created' }));
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Tabular regression',
      'Small CNN',
    ]);

    // "/" goes to the search field.
    await userEvent.keyboard('/');
    const search = screen.getByRole('textbox', { name: 'Search networks' });
    expect(search).toHaveFocus();
    await userEvent.keyboard('tabular');
    expect(screen.getAllByRole('article')).toHaveLength(1);
    expect(screen.getByRole('article', { name: 'Tabular regression' })).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.type(search, 'nothing like it');
    const none = screen.getByText('No network matches “nothing like it”.');
    await userEvent.click(
      within(none.parentElement!).getByRole('button', { name: 'Clear the search' })
    );
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });

  it('keeps the search in the address, and starts with the one there', async () => {
    function Where() {
      return <p data-testid="where">{useLocation().search}</p>;
    }
    render(
      <MemoryRouter initialEntries={['/networks?q=small']}>
        <ModalsProvider>
          <NetworksPage />
          <Where />
        </ModalsProvider>
      </MemoryRouter>
    );
    expect(await screen.findByRole('article', { name: 'Small CNN' })).toBeInTheDocument();
    expect(screen.queryByRole('article', { name: 'Tabular regression' })).not.toBeInTheDocument();
    const search = screen.getByRole('textbox', { name: 'Search networks' });
    expect(search).toHaveValue('small');
    await userEvent.clear(search);
    await userEvent.type(search, 'tab');
    expect(screen.getByRole('article', { name: 'Tabular regression' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('?q=tab'));
  });

  it('only offers deleting to the owner and leaving to members', async () => {
    renderPage();
    let menu = await openMenu('Small CNN');
    expect(within(menu).getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: 'Leave' })).not.toBeInTheDocument();
    await userEvent.keyboard('{Escape}');

    await userEvent.click(screen.getByRole('tab', { name: /Shared with me/ }));
    menu = await openMenu('LSTM classifier');
    expect(within(menu).getByRole('menuitem', { name: 'Leave' })).toBeInTheDocument();
    expect(within(menu).queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument();
    // Viewers cannot rename.
    expect(within(menu).queryByRole('menuitem', { name: 'Rename' })).not.toBeInTheDocument();
  });

  it('links a trained network to its runs', async () => {
    renderPage();
    await screen.findByText('98.6%');
    let menu = await openMenu('Small CNN');
    expect(within(menu).getByRole('menuitem', { name: 'Show runs' })).toHaveAttribute(
      'href',
      '/runs?project=1'
    );
    await userEvent.keyboard('{Escape}');
    menu = await openMenu('Tabular regression');
    expect(within(menu).queryByRole('menuitem', { name: 'Show runs' })).not.toBeInTheDocument();
  });

  it('leaves a shared network after a confirmation', async () => {
    vi.mocked(api.projects.members.list).mockResolvedValue({
      owner: { id: 2, username: 'maria' },
      members: [
        { id: 30, user: { id: 3, username: 'jonas' }, role: 'viewer', created_at: '' },
        { id: 31, user: { id: 1, username: 'alex' }, role: 'editor', created_at: '' },
      ],
    });
    vi.mocked(api.projects.members.remove).mockResolvedValue(undefined);
    renderPage('/networks?tab=shared');

    const menu = await openMenu('Residual CNN');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Leave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Leave “Residual CNN”?' });
    expect(within(dialog).getByText(/Only maria can invite you again/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Leave' }));

    expect(api.projects.members.list).toHaveBeenCalledWith(3);
    await waitFor(() => expect(api.projects.members.remove).toHaveBeenCalledWith(3, 31));
    await waitFor(() =>
      expect(screen.queryByRole('article', { name: 'Residual CNN' })).not.toBeInTheDocument()
    );
    expect(screen.getByRole('article', { name: 'LSTM classifier' })).toBeInTheDocument();
  });

  it('duplicates a shared network into the own networks', async () => {
    const copy = project({ id: 7, name: 'LSTM classifier (copy)' });
    vi.mocked(api.projects.duplicate).mockResolvedValue(copy);
    renderPage('/networks?tab=shared');

    const menu = await openMenu('LSTM classifier');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Duplicate' }));
    expect(api.projects.duplicate).toHaveBeenCalledWith(4);
    await userEvent.click(screen.getByRole('tab', { name: /Mine/ }));
    expect(await screen.findByRole('article', { name: 'LSTM classifier (copy)' })).toBeVisible();
  });

  it('opens a network in the editor with its version and role', async () => {
    renderPage('/networks?tab=shared');
    const card = await screen.findByRole('article', { name: 'Residual CNN' });
    await userEvent.click(within(card).getByRole('button', { name: 'Open' }));
    expect(loadDraft()).toEqual({
      doc: GRAPH,
      name: 'Residual CNN',
      projectId: 3,
      version: 9,
      role: 'editor',
      saved: true,
    });
  });

  it('opens the share dialog from the menu', async () => {
    vi.mocked(api.projects.members.list).mockResolvedValue({
      owner: { id: 1, username: 'alex' },
      members: [],
    });
    renderPage();
    const menu = await openMenu('Tabular regression');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Share…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share “Tabular regression”' });
    expect(await within(dialog).findByText(/Only you can open this network/)).toBeInTheDocument();
  });

  it('shows the data shared in a network from the menu', async () => {
    vi.mocked(api.projects.data.list).mockResolvedValue({
      datasets: [],
      preps: [{ id: 10, name: 'Churn', owner: 'jonas', created_at: '2026-11-01T10:00:00Z' }],
    });
    renderPage('/networks?tab=shared');
    const menu = await openMenu('LSTM classifier');
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Shared data…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Share “LSTM classifier”' });
    expect(within(dialog).getByRole('tab', { name: 'Data' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    const preps = await within(dialog).findByRole('list', { name: 'Data preparations' });
    expect(within(preps).getByRole('link', { name: 'Churn' })).toHaveAttribute('href', '/data/10');
    expect(api.projects.data.list).toHaveBeenCalledWith(4, expect.any(AbortSignal));
  });

  it('starts from an example, from the last card', async () => {
    renderPage();
    await screen.findByRole('article', { name: 'Small CNN' });
    await userEvent.click(await screen.findByRole('button', { name: /^Start from an example/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Start from an example' });
    expect(within(dialog).getByRole('link', { name: /^MLP \(MNIST\)/ })).toHaveAttribute(
      'href',
      '/app?example=mlp_mnist'
    );
    expect(within(dialog).getByRole('link', { name: /^U-Net/ })).toHaveAttribute(
      'href',
      '/app?example=unet'
    );
  });

  it('leads to an example while no network is saved, with one primary action', async () => {
    vi.mocked(api.projects.list).mockResolvedValue([EDITING]);
    renderPage();
    expect(
      await screen.findByRole('heading', { level: 2, name: 'No network saved yet' })
    ).toBeInTheDocument();
    expect(primaryButtons()).toHaveLength(1);
    expect(primaryButtons()[0]).toHaveTextContent('Start from an example');
    expect(screen.getByRole('button', { name: 'New network' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Start from an example' }));
    expect(await screen.findByRole('dialog', { name: 'Start from an example' })).toBeVisible();
  });

  it('says so when nothing is shared, and keeps New network as the primary action', async () => {
    vi.mocked(api.projects.list).mockResolvedValue([MINE]);
    renderPage('/networks?tab=shared');
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Nothing shared with you yet' })
    ).toBeInTheDocument();
    expect(primaryButtons()).toHaveLength(1);
    expect(primaryButtons()[0]).toHaveTextContent('New network');
  });

  it('offers to try again when the networks cannot be loaded', async () => {
    vi.mocked(api.projects.list).mockRejectedValueOnce(new Error('Bad gateway'));
    renderPage();
    expect(
      await screen.findByRole('heading', { name: 'Could not load your networks' })
    ).toBeInTheDocument();
    expect(screen.getByText('Bad gateway')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('article', { name: 'Small CNN' })).toBeInTheDocument();
  });

  it('shows stacked rows on a phone, with New network in the floating bar', async () => {
    onPhone();
    renderPage();
    const row = await screen.findByRole('article', { name: 'Small CNN' });
    expect(within(row).getByText(/^3 layers · shared · updated /)).toBeInTheDocument();
    expect(await within(row).findByText('98.6%')).toBeInTheDocument();
    expect(row.querySelector('svg[data-layers]')).toBeNull(); // no picture on a phone
    expect(screen.getByRole('tab', { name: /Shared/ })).toHaveTextContent(/^Shared/);
    // The name opens the network.
    await userEvent.click(within(row).getByRole('button', { name: 'Small CNN' }));
    expect(loadDraft()?.projectId).toBe(1);
    const bar = document.querySelector('[data-action-bar="sticky"]');
    expect(bar).toHaveTextContent('New network');
  });
});

describe('the old address', () => {
  it('leads from /projects to /networks, with the tab', async () => {
    function Where() {
      const location = useLocation();
      return <p>{`${location.pathname}${location.search}`}</p>;
    }
    render(
      <MemoryRouter initialEntries={['/projects?tab=shared']}>
        <Routes>
          <Route path="/projects" element={<RedirectToNetworks />} />
          <Route path="/networks" element={<Where />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByText('/networks?tab=shared')).toBeInTheDocument();
  });
});

describe.each(['en', 'de'] as const)('in %s', (language) => {
  beforeEach(async () => {
    await i18n.changeLanguage(language);
  });
  afterEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('finds nothing serious with axe, with networks and when empty', async () => {
    const view = renderPage();
    await screen.findByRole('article', { name: 'Small CNN' });
    await screen.findAllByText(language === 'de' ? '98,6 %' : '98.6%');
    expect(await axeViolations()).toEqual([]);
    if (language === 'de') {
      expect(screen.getByRole('heading', { level: 1, name: 'Meine Netze' })).toBeVisible();
      expect(screen.getByText('bestes Training')).toBeInTheDocument();
      expect(screen.getByText('noch nicht trainiert')).toBeInTheDocument();
    }
    view.unmount();

    vi.mocked(api.projects.list).mockResolvedValue([]);
    renderPage();
    await screen.findByRole('heading', { level: 2 });
    expect(await axeViolations()).toEqual([]);
  });
});
