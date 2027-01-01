import { render, screen, userEvent, waitFor, within } from '@test-utils';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import { ModalsProvider } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { api, ApiError, type ApiToken, type NewApiToken, type OAuthConnection } from '@/api';
import {
  claudeCodeCommand,
  curlCommand,
  isLocalUrl,
  mcpJsonConfig,
  mcpUrl,
  tablesMcpUrl,
} from '@/tokens/setup';
import { AgentsSettings } from './AgentsSettings';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      apiTokens: { list: vi.fn(), create: vi.fn(), revoke: vi.fn(), setBudget: vi.fn() },
      connections: { list: vi.fn(), revoke: vi.fn(), setBudget: vi.fn() },
      agentActivity: { summary: vi.fn() },
      approvals: { rules: vi.fn(), setRule: vi.fn() },
    },
  };
});

const LAPTOP: ApiToken = {
  id: 2,
  name: 'Claude on my laptop',
  prefix: 'bdnn_Ab3dEf9h',
  read_only: false,
  created_at: '2026-11-01T10:00:00Z',
  last_used_at: '2026-11-07T18:30:00Z',
  expires_at: '2099-01-30T10:00:00Z',
};

const SCRIPT: ApiToken = {
  id: 1,
  name: 'Nightly report',
  prefix: 'bdnn_Zy8xWv7u',
  read_only: true,
  created_at: '2026-01-01T10:00:00Z',
  last_used_at: null,
  expires_at: '2026-02-01T10:00:00Z',
};

const CLAUDE: OAuthConnection = {
  id: 7,
  client_name: 'Claude',
  client_uri: 'https://claude.ai/',
  read_only: false,
  created_at: '2026-11-05T08:00:00Z',
  last_used_at: '2026-11-08T07:45:00Z',
};

const VIEWER: OAuthConnection = {
  id: 6,
  client_name: 'Network viewer',
  client_uri: null,
  read_only: true,
  created_at: '2026-10-01T08:00:00Z',
  last_used_at: null,
};

const SECRET = `bdnn_${'s'.repeat(43)}`;

const CREATED: NewApiToken = {
  id: 3,
  name: 'Cursor',
  prefix: 'bdnn_ssssssss',
  read_only: true,
  created_at: '2026-11-08T09:00:00Z',
  last_used_at: null,
  expires_at: '2026-12-08T09:00:00Z',
  token: SECRET,
};

const DEFAULT_RULE = { training_cpu_minutes: 15, publishing: true, deleting: false };
const OFF = { training_cpu_minutes: null, publishing: false, deleting: false };

const RULES = {
  default: DEFAULT_RULE,
  builtin_default: DEFAULT_RULE,
  agents: { 'token:2': DEFAULT_RULE, 'token:1': OFF, 'app:7': OFF },
  gated_tools: { training: [], publishing: [], deleting: [] },
  expiry_hours: 24,
};

function renderPage() {
  return render(
    <MemoryRouter>
      <ModalsProvider>
        <AgentsSettings />
      </ModalsProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(notifications, 'show').mockImplementation(() => 'id');
  vi.mocked(api.apiTokens.list).mockResolvedValue([LAPTOP, SCRIPT]);
  vi.mocked(api.connections.list).mockResolvedValue([]);
  vi.mocked(api.agentActivity.summary).mockResolvedValue({
    agents: [],
    tools: [],
    total: 0,
    latest_id: 0,
    latest_at: null,
    retention_days: 90,
  });
  vi.mocked(api.approvals.rules).mockResolvedValue(RULES);
});

describe('setup snippets', () => {
  it('point the assistant at the MCP endpoint with the token', () => {
    const url = mcpUrl('https://brick.example.com');
    expect(url).toBe('https://brick.example.com/api/mcp/');
    expect(claudeCodeCommand(url, 'T')).toBe(
      'claude mcp add --transport http brick-dnn https://brick.example.com/api/mcp/ ' +
        '--header "Authorization: Bearer T"'
    );
    // Without a token, Claude Code signs in with OAuth.
    expect(claudeCodeCommand(url)).toBe(
      'claude mcp add --transport http brick-dnn https://brick.example.com/api/mcp/'
    );
    // In quotes: some shells take the "?" for a file pattern.
    expect(claudeCodeCommand(tablesMcpUrl(url))).toBe(
      'claude mcp add --transport http brick-dnn "https://brick.example.com/api/mcp/?tools=tables"'
    );
    expect(JSON.parse(mcpJsonConfig(url, 'T'))).toEqual({
      mcpServers: {
        'brick-dnn': {
          type: 'http',
          url: 'https://brick.example.com/api/mcp/',
          headers: { Authorization: 'Bearer T' },
        },
      },
    });
    expect(curlCommand('https://brick.example.com', 'T')).toBe(
      'curl -H "Authorization: Bearer T" https://brick.example.com/api/projects/'
    );
  });

  it('know which servers apps on the internet cannot reach', () => {
    expect(isLocalUrl('http://localhost:8080/api/mcp/')).toBe(true);
    expect(isLocalUrl('http://127.0.0.1:8000/api/mcp/')).toBe(true);
    expect(isLocalUrl('http://[::1]:8000/api/mcp/')).toBe(true);
    expect(isLocalUrl('https://brick.example.com/api/mcp/')).toBe(false);
  });
});

describe('API & agents in the settings', () => {
  it('lists the tokens', async () => {
    renderPage();
    const laptop = await screen.findByRole('listitem', { name: 'Claude on my laptop' });
    expect(within(laptop).getByText('bdnn_Ab3dEf9h…')).toBeInTheDocument();
    expect(within(laptop).getByText('Full access')).toBeInTheDocument();
    expect(within(laptop).queryByText('Expired')).not.toBeInTheDocument();

    const script = screen.getByRole('listitem', { name: 'Nightly report' });
    expect(within(script).getByText('Read only')).toBeInTheDocument();
    expect(within(script).getByText('Never')).toBeInTheDocument();
    // The badge and the label of the date.
    expect(within(script).getAllByText('Expired')).toHaveLength(2);
  });

  it('links each token and app to what it did', async () => {
    vi.mocked(api.connections.list).mockResolvedValue([CLAUDE]);
    vi.mocked(api.agentActivity.summary).mockResolvedValue({
      agents: [
        {
          kind: 'token',
          id: LAPTOP.id,
          key: `token:${LAPTOP.id}`,
          name: LAPTOP.name,
          prefix: LAPTOP.prefix,
          active: true,
          actions: 42,
          errors: 2,
          last_at: new Date(Date.now() - 5 * 60_000).toISOString(),
          last_id: 99,
        },
      ],
      tools: [],
      total: 42,
      latest_id: 99,
      latest_at: null,
      retention_days: 90,
    });
    renderPage();
    const laptop = await screen.findByRole('listitem', { name: 'Claude on my laptop' });
    const link = await within(laptop).findByRole('link', { name: /42 actions · 5 min ago/ });
    expect(link).toHaveAttribute('href', `/settings/activity?agent=token:${LAPTOP.id}`);
    expect(link).toHaveTextContent('2 failed');
    const claude = await screen.findByRole('listitem', { name: 'Claude' });
    expect(within(claude).getByText('None yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Activity' })).toHaveAttribute(
      'href',
      '/settings/activity'
    );
  });

  it('shows how to connect an assistant, with a placeholder for the token', async () => {
    renderPage();
    await screen.findByRole('listitem', { name: 'Claude on my laptop' });
    const url = `${window.location.origin}/api/mcp/`;
    expect(screen.getByText(url)).toBeInTheDocument();
    // First, how to add it to the Claude apps, which sign in instead of using a token.
    expect(screen.getByRole('radio', { name: 'Claude app' })).toBeChecked();
    expect(screen.getByText(/Settings → Connectors → Add custom connector/)).toBeVisible();
    expect(screen.getByText(/no token needed/)).toBeVisible();

    await userEvent.click(screen.getByRole('radio', { name: 'Claude Code' }));
    expect(screen.getByText(claudeCodeCommand(url))).toBeVisible();
    expect(screen.getByText(claudeCodeCommand(url, '<YOUR_TOKEN>'))).toBeVisible();
    expect(
      screen.getByText(curlCommand(window.location.origin, '<YOUR_TOKEN>'))
    ).toBeInTheDocument();
  });

  it('offers to create the first token', async () => {
    vi.mocked(api.apiTokens.list).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText(/You have no API tokens yet/)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Your tokens' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create token' }));
    expect(await screen.findByRole('dialog', { name: 'Create an API token' })).toBeInTheDocument();
  });

  it('shows an error if the tokens cannot be loaded', async () => {
    vi.mocked(api.apiTokens.list).mockRejectedValue(new ApiError(500, null, 'Server error.'));
    renderPage();
    expect(await screen.findByText('Server error.')).toBeInTheDocument();
  });

  it('creates a token and shows it only once', async () => {
    vi.mocked(api.apiTokens.create).mockResolvedValue(CREATED);
    // With a stub of the clipboard.
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole('listitem', { name: 'Claude on my laptop' });

    await user.click(screen.getByRole('button', { name: 'Create token' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create an API token' });
    expect(within(dialog).getByRole('radio', { name: 'Full access' })).toBeChecked();
    expect(within(dialog).getByRole('combobox', { name: 'Expires after' })).toHaveValue('90 days');

    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), '  Cursor ');
    await user.click(within(dialog).getByRole('radio', { name: 'Read only' }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Expires after' }));
    await user.click(await screen.findByRole('option', { name: '30 days' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create token' }));

    expect(api.apiTokens.create).toHaveBeenCalledWith({
      name: 'Cursor',
      read_only: true,
      expires_in_days: 30,
    });
    const done = await screen.findByRole('dialog', { name: 'Token created' });
    expect(within(done).getByText(/It will not be shown again/)).toBeInTheDocument();
    expect(within(done).getByTestId('new-token')).toHaveTextContent(SECRET);
    // The snippets in the dialog use the new token.
    const url = `${window.location.origin}/api/mcp/`;
    expect(within(done).getByText(claudeCodeCommand(url, SECRET))).toBeInTheDocument();
    expect(within(done).queryByRole('radio', { name: 'Claude app' })).not.toBeInTheDocument();
    expect(within(done).queryByText(claudeCodeCommand(url))).not.toBeInTheDocument();

    await user.click(within(done).getByRole('button', { name: 'Copy token' }));
    expect(await navigator.clipboard.readText()).toBe(SECRET);
    expect(within(done).getByRole('button', { name: 'Copied' })).toBeInTheDocument();

    // The list has the new token, but not its secret.
    expect(screen.getByRole('listitem', { name: 'Cursor' })).toBeInTheDocument();
    await user.click(within(done).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText(new RegExp(SECRET))).not.toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.getAttribute('aria-label'))).toEqual([
      'Cursor',
      'Claude on my laptop',
      'Nightly report',
    ]);

    // The next token starts with an empty form.
    await user.click(screen.getByRole('button', { name: 'Create token' }));
    const again = await screen.findByRole('dialog', { name: 'Create an API token' });
    expect(within(again).getByRole('textbox', { name: 'Name' })).toHaveValue('');
    expect(within(again).getByRole('radio', { name: 'Full access' })).toBeChecked();
  });

  it('sends "never" expiring tokens without an expiry', async () => {
    vi.mocked(api.apiTokens.create).mockResolvedValue({ ...CREATED, expires_at: null });
    renderPage();
    await screen.findByRole('listitem', { name: 'Claude on my laptop' });
    await userEvent.click(screen.getByRole('button', { name: 'Create token' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create an API token' });
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Forever');
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Expires after' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Never' }));
    expect(within(dialog).getByText('The token works until you revoke it.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create token' }));
    expect(api.apiTokens.create).toHaveBeenCalledWith({
      name: 'Forever',
      read_only: false,
      expires_in_days: null,
    });
  });

  it('shows server errors on the fields or as a notification', async () => {
    vi.mocked(api.apiTokens.create)
      .mockRejectedValueOnce(
        new ApiError(400, { name: ['Ensure this field has no more than 100 characters.'] }, 'x')
      )
      .mockRejectedValueOnce(
        new ApiError(
          400,
          { detail: 'You can have at most 20 API tokens.' },
          'You can have at most 20 API tokens.'
        )
      );
    renderPage();
    await screen.findByRole('listitem', { name: 'Claude on my laptop' });
    await userEvent.click(screen.getByRole('button', { name: 'Create token' }));
    const dialog = await screen.findByRole('dialog', { name: 'Create an API token' });

    // Without a name, nothing is sent.
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), '   ');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create token' }));
    expect(within(dialog).getByText('Give the token a name.')).toBeInTheDocument();
    expect(api.apiTokens.create).not.toHaveBeenCalled();

    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'Too long');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Create token' }));
    expect(
      await within(dialog).findByText('Ensure this field has no more than 100 characters.')
    ).toBeInTheDocument();
    expect(notifications.show).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Create token' }));
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({ color: 'red', message: 'You can have at most 20 API tokens.' })
      )
    );
    expect(
      within(dialog).queryByText('Ensure this field has no more than 100 characters.')
    ).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Create an API token' })).toBeInTheDocument();
  });

  it('revokes a token after confirmation', async () => {
    vi.mocked(api.apiTokens.revoke).mockResolvedValue(undefined);
    renderPage();
    const laptop = await screen.findByRole('listitem', { name: 'Claude on my laptop' });

    await userEvent.click(
      within(laptop).getByRole('button', { name: 'Revoke “Claude on my laptop”' })
    );
    let confirm = await screen.findByRole('dialog', { name: 'Revoke “Claude on my laptop”?' });
    expect(within(confirm).getByText(/stop working immediately/)).toBeInTheDocument();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.apiTokens.revoke).not.toHaveBeenCalled();

    await userEvent.click(
      within(laptop).getByRole('button', { name: 'Revoke “Claude on my laptop”' })
    );
    confirm = await screen.findByRole('dialog', { name: 'Revoke “Claude on my laptop”?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Revoke' }));
    expect(api.apiTokens.revoke).toHaveBeenCalledWith(2);
    await waitFor(() =>
      expect(
        screen.queryByRole('listitem', { name: 'Claude on my laptop' })
      ).not.toBeInTheDocument()
    );
    expect(screen.getByRole('listitem', { name: 'Nightly report' })).toBeInTheDocument();
  });

  it('keeps the token if revoking fails', async () => {
    vi.mocked(api.apiTokens.revoke).mockRejectedValue(new ApiError(0, null, 'Cannot reach it.'));
    renderPage();
    const laptop = await screen.findByRole('listitem', { name: 'Claude on my laptop' });
    await userEvent.click(within(laptop).getByRole('button', { name: /Revoke/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Revoke “Claude on my laptop”?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Revoke' }));
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({ color: 'red', message: 'Cannot reach it.' })
      )
    );
    expect(screen.getByRole('listitem', { name: 'Claude on my laptop' })).toBeInTheDocument();
  });
});

describe('connected apps', () => {
  it('lists the apps the user allowed', async () => {
    vi.mocked(api.connections.list).mockResolvedValue([CLAUDE, VIEWER]);
    renderPage();
    const list = await screen.findByRole('list', { name: 'Connected apps' });
    const claude = within(list).getByRole('listitem', { name: 'Claude' });
    expect(within(claude).getByText('Full access')).toBeInTheDocument();
    expect(within(claude).getByText('claude.ai')).toBeInTheDocument();
    expect(within(claude).getByText('Connected')).toBeInTheDocument();

    const viewer = within(list).getByRole('listitem', { name: 'Network viewer' });
    expect(within(viewer).getByText('Read only')).toBeInTheDocument();
    expect(within(viewer).getByText('Never')).toBeInTheDocument();
  });

  it('says when no app is connected', async () => {
    renderPage();
    expect(await screen.findByText(/No apps connected yet/)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Connected apps' })).not.toBeInTheDocument();
  });

  it('shows an error if the apps cannot be loaded', async () => {
    vi.mocked(api.connections.list).mockRejectedValue(new ApiError(500, null, 'Server down.'));
    renderPage();
    expect(await screen.findByText('Server down.')).toBeInTheDocument();
    // The tokens still load.
    expect(await screen.findByRole('listitem', { name: 'Claude on my laptop' })).toBeVisible();
  });

  it('disconnects an app after confirmation', async () => {
    vi.mocked(api.connections.list).mockResolvedValue([CLAUDE, VIEWER]);
    vi.mocked(api.connections.revoke).mockResolvedValue(undefined);
    renderPage();
    const claude = await screen.findByRole('listitem', { name: 'Claude' });

    await userEvent.click(within(claude).getByRole('button', { name: 'Disconnect “Claude”' }));
    let confirm = await screen.findByRole('dialog', { name: 'Disconnect “Claude”?' });
    expect(within(confirm).getByText(/Claude loses access immediately/)).toBeInTheDocument();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.connections.revoke).not.toHaveBeenCalled();

    await userEvent.click(within(claude).getByRole('button', { name: 'Disconnect “Claude”' }));
    confirm = await screen.findByRole('dialog', { name: 'Disconnect “Claude”?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    expect(api.connections.revoke).toHaveBeenCalledWith(7);
    await waitFor(() =>
      expect(screen.queryByRole('listitem', { name: 'Claude' })).not.toBeInTheDocument()
    );
    expect(screen.getByRole('listitem', { name: 'Network viewer' })).toBeInTheDocument();
  });

  it('keeps the app if disconnecting fails', async () => {
    vi.mocked(api.connections.list).mockResolvedValue([CLAUDE]);
    vi.mocked(api.connections.revoke).mockRejectedValue(new ApiError(0, null, 'Cannot reach it.'));
    renderPage();
    const claude = await screen.findByRole('listitem', { name: 'Claude' });
    await userEvent.click(within(claude).getByRole('button', { name: /Disconnect/ }));
    const confirm = await screen.findByRole('dialog', { name: 'Disconnect “Claude”?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Disconnect' }));
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({ color: 'red', message: 'Cannot reach it.' })
      )
    );
    expect(screen.getByRole('listitem', { name: 'Claude' })).toBeInTheDocument();
  });
});

test('shows the compute of tokens and apps this month and sets their budgets', async () => {
  vi.mocked(api.apiTokens.list).mockResolvedValue([
    { ...LAPTOP, budget_cpu_minutes: 10, used_cpu_minutes: 12.5 },
    { ...SCRIPT, budget_cpu_minutes: null, used_cpu_minutes: 0 },
  ]);
  vi.mocked(api.connections.list).mockResolvedValue([
    { ...CLAUDE, budget_cpu_minutes: null, used_cpu_minutes: 3.25 },
  ]);
  vi.mocked(api.apiTokens.setBudget).mockResolvedValue({
    ...SCRIPT,
    budget_cpu_minutes: 5,
    used_cpu_minutes: 0,
  });
  vi.mocked(api.connections.setBudget).mockResolvedValue({
    ...CLAUDE,
    budget_cpu_minutes: 20,
    used_cpu_minutes: 3.25,
  });
  renderPage();

  const laptop = await screen.findByRole('listitem', { name: LAPTOP.name });
  // Used up: shown in red.
  expect(within(laptop).getByText('12.5 of 10 CPU min')).toBeInTheDocument();
  const script = screen.getByRole('listitem', { name: SCRIPT.name });
  expect(within(script).getByText('0 CPU min')).toBeInTheDocument();
  await userEvent.click(
    within(script).getByRole('button', { name: `Set budget: “${SCRIPT.name}”` })
  );
  await userEvent.type(await screen.findByLabelText('Monthly budget'), '5');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.apiTokens.setBudget).toHaveBeenCalledWith(SCRIPT.id, 5));
  expect(await within(script).findByText('0 of 5 CPU min')).toBeInTheDocument();

  const claude = await screen.findByRole('listitem', { name: 'Claude' });
  expect(within(claude).getByText('3.25 CPU min')).toBeInTheDocument();
  await userEvent.click(within(claude).getByRole('button', { name: 'Set budget: “Claude”' }));
  await userEvent.type(await screen.findByLabelText('Monthly budget'), '20');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.connections.setBudget).toHaveBeenCalledWith(CLAUDE.id, 20));
  expect(await within(claude).findByText('3.25 of 20 CPU min')).toBeInTheDocument();
});

test('removing a budget and errors', async () => {
  vi.mocked(api.apiTokens.list).mockResolvedValue([
    { ...LAPTOP, budget_cpu_minutes: 10, used_cpu_minutes: 1 },
  ]);
  vi.mocked(api.connections.list).mockResolvedValue([]);
  vi.mocked(api.apiTokens.setBudget)
    .mockRejectedValueOnce(new ApiError(403, null, 'Change budgets after logging in.'))
    .mockResolvedValueOnce({ ...LAPTOP, budget_cpu_minutes: null, used_cpu_minutes: 1 });
  renderPage();
  const laptop = await screen.findByRole('listitem', { name: LAPTOP.name });
  await userEvent.click(
    within(laptop).getByRole('button', { name: `Change budget: “${LAPTOP.name}”` })
  );
  await userEvent.click(await screen.findByRole('button', { name: 'Remove budget' }));
  expect(await screen.findByText('Change budgets after logging in.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Remove budget' }));
  await waitFor(() => expect(api.apiTokens.setBudget).toHaveBeenLastCalledWith(LAPTOP.id, null));
  expect(await within(laptop).findByText('1 CPU min')).toBeInTheDocument();
});

describe('approvals on the tokens page', () => {
  it('shows and changes what each token and app may do without asking', async () => {
    vi.mocked(api.connections.list).mockResolvedValue([CLAUDE]);
    const changed = { training_cpu_minutes: 1, publishing: true, deleting: false };
    vi.mocked(api.approvals.setRule).mockResolvedValue(changed);
    renderPage();
    const laptop = await screen.findByRole('listitem', { name: 'Claude on my laptop' });
    expect(
      await within(laptop).findByText('Asks before trainings above 15 CPU min and publishing')
    ).toBeInTheDocument();
    const script = screen.getByRole('listitem', { name: 'Nightly report' });
    expect(within(script).getByText('Never asks')).toBeInTheDocument();
    const app = screen.getByRole('listitem', { name: 'Claude' });
    expect(within(app).getByText('Never asks')).toBeInTheDocument();

    await userEvent.click(
      within(laptop).getByRole('button', {
        name: 'Change what “Claude on my laptop” may do without asking',
      })
    );
    const minutes = screen.getByLabelText('CPU minutes a training may use without asking');
    await userEvent.clear(minutes);
    await userEvent.type(minutes, '1');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.approvals.setRule).toHaveBeenCalledWith({ kind: 'token', id: 2 }, changed)
    );
    expect(
      await within(laptop).findByText('Asks before trainings above 1 CPU min and publishing')
    ).toBeInTheDocument();
  });

  it('sets the default for new tokens and apps', async () => {
    vi.mocked(api.approvals.setRule).mockResolvedValue(OFF);
    renderPage();
    const section = await screen.findByRole('region', { name: 'Approvals' });
    await userEvent.click(
      within(section).getByRole('button', {
        name: 'Change what new tokens and apps may do without asking',
      })
    );
    await userEvent.click(screen.getByLabelText('Trainings above'));
    await userEvent.click(screen.getByLabelText('Publishing'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.approvals.setRule).toHaveBeenCalledWith(null, OFF));
    expect(await within(section).findByText('Never asks')).toBeInTheDocument();
  });
});
