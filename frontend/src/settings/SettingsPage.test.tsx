/**
 * The settings (/settings): the section navigation, a page per section on phones, the old
 * addresses that lead here, and the sections about the account and its plan and usage.
 */
import { render, screen, userEvent, waitFor, within } from '@test-utils';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { notifications } from '@mantine/notifications';
import { storedSummary } from '@/account/AccountForms';
import {
  api,
  ApiError,
  getTokens,
  setTokens,
  type Account,
  type Plan,
  type RunSummary,
  type Usage,
} from '@/api';
import { AuthProvider } from '@/auth/AuthContext';
import { PHONE_QUERY } from '@/components/layout';
import { RequireAuth } from '@/components/RequireAuth';
import { resetLegalInfo } from '@/legal/useLegalInfo';
import { RedirectToSettings, SettingsPage } from './SettingsPage';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      me: vi.fn(),
      logout: vi.fn(),
      legal: { info: vi.fn(), page: vi.fn() },
      account: {
        get: vi.fn(),
        changeEmail: vi.fn(),
        resendVerification: vi.fn(),
        changePassword: vi.fn(),
        exportData: vi.fn(),
        remove: vi.fn(),
        usage: vi.fn(),
        setBudget: vi.fn(),
        setOverage: vi.fn(),
      },
      twoFactor: { setup: vi.fn(), enable: vi.fn(), disable: vi.fn(), recoveryCodes: vi.fn() },
      training: { runs: { list: vi.fn() } },
      apiTokens: { list: vi.fn() },
      connections: { list: vi.fn() },
      agentActivity: { summary: vi.fn(), list: vi.fn() },
      approvals: { rules: vi.fn(), list: vi.fn() },
    },
  };
});

vi.mock('@/builder/download', () => ({ downloadBlob: vi.fn() }));

const ACCOUNT: Account = {
  id: 1,
  username: 'ada',
  email: 'ada@example.com',
  email_verified: true,
  email_verified_at: '2026-01-02T10:05:00Z',
  email_sending: true,
  password_reset_available: true,
  two_factor: { enabled: false, enabled_at: null, recovery_codes_left: 0 },
  date_joined: '2026-01-02T10:00:00Z',
  last_login: '2026-11-08T10:00:00Z',
  last_active_at: '2026-11-08T10:00:00Z',
  terms_accepted_at: '2026-01-02T10:00:00Z',
  terms_version: 'abc',
  privacy_version: 'def',
  stored: {
    projects: 3,
    memberships: 1,
    comments: 0,
    data_sources: 1,
    data_preps: 1,
    datasets: 2,
    training_runs: 5,
    api_tokens: 0,
    connected_apps: 0,
    agent_actions: 0,
    upload_bytes: 3 * 1024 * 1024,
  },
};

const USAGE: Usage = {
  period: { start: '2026-11-01', resets_at: '2026-12-01T00:00:00Z' },
  compute: {
    unit: 'cpu_minutes',
    used: 75,
    limit: 300,
    remaining: 225,
    available: 225,
    allowance: 300,
    own_budget: null,
    run_limit: 30,
    reserved_by_active_runs: 0,
    by_kind: { training: 74.5, prediction: 0.5 },
    by_source: [
      {
        source: 'token',
        id: 3,
        name: 'agent',
        deleted: false,
        used_cpu_minutes: 50,
        budget_cpu_minutes: 60,
        cost: null,
      },
      {
        source: 'web',
        id: null,
        name: 'Web app',
        deleted: false,
        used_cpu_minutes: 25,
        budget_cpu_minutes: null,
        cost: null,
      },
    ],
  },
  storage: {
    used_bytes: 512 * 1024 * 1024,
    limit_bytes: 1024 * 1024 * 1024,
    remaining_bytes: 512 * 1024 * 1024,
    by_kind: { data_sources: 0, datasets: 500 * 1024 * 1024, training_runs: 12 * 1024 * 1024 },
  },
  prices: {
    currency: null,
    per_cpu_hour: null,
    per_gb_month: null,
    compute_cost: null,
    compute_limit_cost: null,
    storage_cost_per_month: null,
  },
  caller: null,
};

/** Where the app is: the path with its query and fragment. */
function Where() {
  const { pathname, search, hash } = useLocation();
  return <p data-testid="where">{`${pathname}${search}${hash}`}</p>;
}

function renderPage(path = '/settings') {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/settings/:section?"
            element={
              <RequireAuth>
                <SettingsPage />
              </RequireAuth>
            }
          />
          <Route path="/account" element={<RedirectToSettings />} />
          <Route path="/tokens" element={<RedirectToSettings section="agents" />} />
          <Route path="/activity" element={<RedirectToSettings section="activity" />} />
          <Route path="/" element={<p>Home page</p>} />
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
        <Where />
      </MemoryRouter>
    </AuthProvider>
  );
}

function setPhone(phone: boolean) {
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

const RUN: RunSummary = {
  id: 'r1',
  name: 'Small CNN (MNIST)',
  status: 'completed',
  started_by: 'ada',
  created_at: '2026-11-07T09:00:00Z',
  finished_at: '2026-11-07T09:02:00Z',
  usage: {
    cpu_minutes: 5,
    limit_cpu_minutes: 30,
    estimated_cpu_minutes: 4,
    stop_reason: null,
  },
} as RunSummary;

beforeEach(() => {
  vi.clearAllMocks();
  resetLegalInfo();
  setTokens({ access: 'old-access', refresh: 'old-refresh' });
  vi.mocked(api.me).mockResolvedValue({
    id: 1,
    username: 'ada',
    email: 'ada@example.com',
    date_joined: ACCOUNT.date_joined,
  });
  vi.mocked(api.logout).mockResolvedValue(undefined);
  vi.mocked(api.legal.info).mockResolvedValue({
    pages: { imprint: true, privacy: true, terms: false, refund: false, accessibility: false },
    terms_version: null,
    privacy_version: 'def',
    accept_terms_required: false,
    retention: { unused_uploads_days: 90, inactive_accounts_days: 0 },
  });
  vi.mocked(api.account.get).mockResolvedValue(ACCOUNT);
  vi.mocked(api.account.usage).mockResolvedValue(USAGE);
  vi.mocked(api.training.runs.list).mockResolvedValue([]);
  vi.mocked(api.apiTokens.list).mockResolvedValue([]);
  vi.mocked(api.connections.list).mockResolvedValue([]);
  vi.mocked(api.agentActivity.summary).mockRejectedValue(new Error('offline'));
  vi.mocked(api.agentActivity.list).mockReturnValue(new Promise(() => {}));
  vi.mocked(api.approvals.rules).mockRejectedValue(new Error('offline'));
  vi.mocked(api.approvals.list).mockReturnValue(new Promise(() => {}));
  vi.spyOn(notifications, 'show').mockImplementation(() => '');
});

afterEach(() => {
  setTokens(null);
  setPhone(false);
});

test('storedSummary', () => {
  expect(storedSummary(ACCOUNT.stored)).toEqual([
    '3 networks',
    'access to 1 network of other people',
    '1 imported table',
    '1 data preparation',
    '2 training datasets',
    '5 training runs',
  ]);
  expect(storedSummary({ ...ACCOUNT.stored, agent_actions: 1234 })).toContain(
    '1,234 entries in the agent activity log'
  );
});

test('shows the navigation and the profile on wider screens', async () => {
  renderPage();
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  const nav = screen.getByRole('navigation', { name: 'Sections of the settings' });
  const links = within(nav).getAllByRole('link');
  expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
    ['Profile', '/settings/profile'],
    ['Security', '/settings/security'],
    ['Plan & usage', '/settings/plan'],
    ['API & agents', '/settings/agents'],
    ['Activity', '/settings/activity'],
    ['Your data', '/settings/data'],
    ['Delete account', '/settings/delete'],
  ]);
  expect(within(nav).getByRole('list', { name: 'Account' })).toBeInTheDocument();
  expect(within(nav).getByRole('list', { name: 'Agents' })).toBeInTheDocument();
  // /settings shows the first section.
  expect(within(nav).getByRole('link', { name: 'Profile' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  const profile = await screen.findByRole('region', { name: 'Profile' });
  expect(within(profile).getByText(/^Signed up /)).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Language and theme' })).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'Legal' })).toBeInTheDocument();
  expect(api.account.get).toHaveBeenCalledTimes(1);

  // Another section: the account is not asked for again.
  await userEvent.click(within(nav).getByRole('link', { name: 'Security' }));
  expect(await screen.findByRole('region', { name: 'Password' })).toBeInTheDocument();
  expect(within(nav).getByRole('link', { name: 'Security' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  expect(api.account.get).toHaveBeenCalledTimes(1);
});

test.each([
  ['/account', '/settings'],
  ['/account?checkout=done#plan', '/settings?checkout=done#plan'],
  ['/tokens', '/settings/agents'],
  ['/activity?agent=token:5&errors=1', '/settings/activity?agent=token:5&errors=1'],
  ['/settings/nothing', '/settings'],
])('%s leads to %s', async (from, to) => {
  renderPage(from);
  await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(to));
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
});

test('logged out, the settings lead to the login', async () => {
  setTokens(null);
  renderPage('/account');
  expect(await screen.findByText('Login page')).toBeInTheDocument();
});

describe('on a phone', () => {
  beforeEach(() => setPhone(true));

  it('lists the sections, each a page of its own with the way back', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    const nav = screen.getByRole('navigation', { name: 'Sections of the settings' });
    expect(within(nav).getAllByRole('link')).toHaveLength(7);
    // The list asks for nothing it does not show.
    expect(api.account.get).not.toHaveBeenCalled();

    await userEvent.click(within(nav).getByRole('link', { name: 'Your data' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Your data' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
    expect(screen.queryByRole('navigation', { name: 'Sections of the settings' })).toBeNull();
    // The section's one action floats at the bottom of the screen.
    expect(await screen.findByRole('button', { name: 'Download my data' })).toBeInTheDocument();
    expect(document.querySelector('[data-action-bar="sticky"]')).not.toBeNull();
  });
});

test('shows the account and what is stored', async () => {
  renderPage('/settings/data');
  const data = await screen.findByRole('region', { name: 'Your data' });
  expect(within(data).getByText('3 networks')).toBeInTheDocument();
  expect(within(data).getByText('3.0 MB of uploaded files')).toBeInTheDocument();
  expect(
    await within(data).findByText(/nobody has used for 90 days are deleted automatically/)
  ).toBeInTheDocument();
  expect(screen.getByRole('navigation', { name: 'Legal' })).toBeInTheDocument();
});

test('changes the e-mail address', async () => {
  vi.mocked(api.account.changeEmail)
    .mockRejectedValueOnce(
      new ApiError(400, { email: ['An account with this e-mail address exists already.'] }, 'x')
    )
    .mockResolvedValueOnce({ ...ACCOUNT, email: 'new@example.com' });
  renderPage();
  const input = await screen.findByLabelText(/E-mail address/);
  const save = screen.getByRole('button', { name: 'Save e-mail address' });
  expect(save).toBeDisabled();
  await userEvent.clear(input);
  await userEvent.type(input, 'taken@example.com');
  await userEvent.click(save);
  expect(
    await screen.findByText('An account with this e-mail address exists already.')
  ).toBeInTheDocument();
  await userEvent.clear(input);
  await userEvent.type(input, 'new@example.com');
  await userEvent.click(save);
  await waitFor(() => expect(api.account.changeEmail).toHaveBeenLastCalledWith('new@example.com'));
  await waitFor(() => expect(save).toBeDisabled());
  expect(input).toHaveValue('new@example.com');
});

test('asks accounts without an e-mail address for one', async () => {
  vi.mocked(api.account.get).mockResolvedValue({ ...ACCOUNT, email: '' });
  renderPage();
  expect(await screen.findByText(/Your account has no e-mail address yet/)).toBeInTheDocument();
  expect(screen.getByText(/and you can reset a forgotten password/)).toBeInTheDocument();
});

test('shows a confirmed address', async () => {
  renderPage();
  const profile = await screen.findByRole('region', { name: 'Profile' });
  expect(within(profile).getByText('Confirmed')).toBeInTheDocument();
  expect(within(profile).queryByText('Not confirmed yet')).not.toBeInTheDocument();
});

test('an unconfirmed address can get a new link', async () => {
  vi.mocked(api.account.get).mockResolvedValue({
    ...ACCOUNT,
    email_verified: false,
    email_verified_at: null,
    password_reset_available: false,
  });
  vi.mocked(api.account.resendVerification).mockResolvedValue({
    detail: 'We sent a link to ada@example.com.',
  });
  renderPage();
  expect(await screen.findByText('Not confirmed yet')).toBeInTheDocument();
  expect(screen.getByText(/a forgotten password cannot be reset by e-mail/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Send me a new link' }));
  await waitFor(() =>
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'We sent a link to ada@example.com.' })
    )
  );
  expect(screen.getByRole('button', { name: 'Send the link again' })).toBeInTheDocument();
});

test('says nothing about confirming on a server without e-mail', async () => {
  vi.mocked(api.account.get).mockResolvedValue({
    ...ACCOUNT,
    email_verified: false,
    email_sending: false,
    password_reset_available: false,
  });
  renderPage();
  await screen.findByRole('region', { name: 'Profile' });
  expect(screen.queryByText('Not confirmed yet')).not.toBeInTheDocument();
  expect(screen.queryByText('Confirmed')).not.toBeInTheDocument();
});

test('has a section for two-factor authentication', async () => {
  vi.mocked(api.account.get).mockResolvedValue({
    ...ACCOUNT,
    two_factor: { enabled: true, enabled_at: '2026-11-01T10:00:00Z', recovery_codes_left: 8 },
  });
  renderPage('/settings/security');
  const section = await screen.findByRole('region', { name: 'Two-factor authentication' });
  expect(within(section).getByText('On')).toBeInTheDocument();
  expect(within(section).getByText(/8 recovery codes left/)).toBeInTheDocument();
});

test('changes the password and keeps the new login', async () => {
  vi.mocked(api.account.changePassword)
    .mockRejectedValueOnce(
      new ApiError(400, { current_password: ['The current password is wrong.'] }, 'x')
    )
    .mockResolvedValueOnce({ access: 'new-access', refresh: 'new-refresh' });
  renderPage('/settings/security');
  const current = await screen.findByLabelText(/Current password/);
  await userEvent.type(current, 'wrong');
  await userEvent.type(screen.getByLabelText(/New password/), 'a-new-long-password');
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
  expect(await screen.findByText('The current password is wrong.')).toBeInTheDocument();
  expect(getTokens()?.refresh).toBe('old-refresh');

  await userEvent.clear(current);
  await userEvent.type(current, 'right');
  await userEvent.click(screen.getByRole('button', { name: 'Change password' }));
  await waitFor(() => expect(getTokens()?.refresh).toBe('new-refresh'));
  expect(api.account.changePassword).toHaveBeenLastCalledWith('right', 'a-new-long-password');
  expect(current).toHaveValue('');
});

test('downloads the data', async () => {
  const { downloadBlob } = await import('@/builder/download');
  const blob = new Blob(['zip']);
  vi.mocked(api.account.exportData).mockResolvedValue({ blob, filename: 'brick-dnn-ada.zip' });
  renderPage('/settings/data');
  await userEvent.click(await screen.findByRole('button', { name: 'Download my data' }));
  await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith('brick-dnn-ada.zip', blob));
});

test('deletes the account after confirming with password and username', async () => {
  vi.mocked(api.account.remove)
    .mockRejectedValueOnce(new ApiError(400, { password: ['The password is wrong.'] }, 'x'))
    .mockResolvedValueOnce(undefined);
  renderPage('/settings/delete');
  await userEvent.click(await screen.findByRole('button', { name: 'Delete account…' }));
  const dialog = await screen.findByRole('dialog', { name: 'Delete your account?' });
  const confirm = within(dialog).getByRole('button', { name: 'Delete my account' });
  expect(confirm).toBeDisabled();

  await userEvent.type(within(dialog).getByLabelText(/Your password/), 'guess');
  const username = within(dialog).getByLabelText(/Type your username/);
  await userEvent.type(username, 'Ada');
  expect(confirm).toBeDisabled(); // the username must match exactly
  await userEvent.clear(username);
  await userEvent.type(username, 'ada');
  await userEvent.click(confirm);
  expect(await within(dialog).findByText('The password is wrong.')).toBeInTheDocument();
  expect(getTokens()).not.toBeNull();

  await userEvent.click(confirm);
  // To the home page, not to the login page RequireAuth sends logged-out visitors to.
  expect(await screen.findByText('Home page')).toBeInTheDocument();
  expect(screen.queryByText('Login page')).toBeNull();
  expect(api.account.remove).toHaveBeenLastCalledWith('guess', 'ada');
  expect(getTokens()).toBeNull();
  // The server ended the logins already: no logout request.
  expect(api.logout).not.toHaveBeenCalled();
});

/** The section "Plan & usage" (its lead card). */
async function planSection() {
  return within(await screen.findByRole('region', { name: 'Plan & usage' }));
}

test('shows the usage this month and sets the own budget', async () => {
  vi.mocked(api.account.setBudget).mockResolvedValue({
    ...USAGE,
    compute: { ...USAGE.compute, own_budget: 100, limit: 100, remaining: 25 },
  });
  renderPage('/settings/plan');
  const section = await planSection();
  expect(
    await section.findByText('Compute and storage this month · resets on 1 December 2026')
  ).toBeInTheDocument();
  // From two hours on in hours, as in the account menu.
  expect(section.getByText('1.3').parentElement).toHaveTextContent('1.3 of 5 CPU h');
  expect(section.getByRole('progressbar', { name: 'Compute: 25% used' })).toBeInTheDocument();
  expect(section.getByText(/“agent” 50 CPU min/)).toBeInTheDocument();
  expect(section.getByText(/up to 30 CPU minutes per training/)).toBeInTheDocument();
  // The unit of the used storage where it differs from the limit's.
  expect(section.getByText('512').parentElement).toHaveTextContent('512 MB of 1.0 GB');
  expect(section.getByText('No monthly budget of your own.', { exact: false })).toBeVisible();
  // No plans on sale: nothing to compare.
  expect(section.queryByRole('link', { name: 'Compare plans' })).not.toBeInTheDocument();

  await userEvent.click(section.getByRole('button', { name: 'Set budget: Your account' }));
  const input = await screen.findByLabelText('Monthly budget');
  await userEvent.type(input, '100');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.account.setBudget).toHaveBeenCalledWith(100));
  expect(await section.findByText(/Your monthly budget: 100 CPU min/)).toBeInTheDocument();
  expect(section.getByText('75').parentElement).toHaveTextContent('75 of 100 CPU min');
});

test('usage without limits and with prices', async () => {
  vi.mocked(api.account.usage).mockResolvedValue({
    ...USAGE,
    compute: { ...USAGE.compute, limit: null, remaining: null, allowance: null, run_limit: null },
    storage: { ...USAGE.storage, limit_bytes: null, remaining_bytes: null },
    prices: { ...USAGE.prices, currency: 'EUR', per_cpu_hour: 0.6, compute_cost: 0.75 },
  });
  renderPage('/settings/plan');
  const section = await planSection();
  expect((await section.findByText('75')).parentElement).toHaveTextContent(
    '75 CPU min · no limit (€0.75)'
  );
  expect(section.queryByRole('progressbar')).not.toBeInTheDocument();
});

test("how many more runs like the last one fit, and this month's runs", async () => {
  vi.mocked(api.training.runs.list).mockResolvedValue([
    { ...RUN, id: 'r2', name: 'Still running', status: 'running', usage: undefined },
    RUN,
    // Someone else's run of a shared network, and one of last month.
    { ...RUN, id: 'r3', name: 'By grace', started_by: 'grace' },
    { ...RUN, id: 'r0', name: 'October', created_at: '2026-10-30T09:00:00Z' },
  ]);
  renderPage('/settings/plan');
  const section = await planSection();
  // 225 CPU min are left, the last finished run used 5.
  expect(await section.findByText('About 45 more runs')).toBeInTheDocument();
  expect(
    section.getByText('like “Small CNN (MNIST)” (5 CPU min each) this month.')
  ).toBeInTheDocument();
  const runs = within(screen.getByRole('region', { name: 'Runs this month' }));
  expect(runs.getAllByRole('row').map((row) => row.textContent)).toEqual([
    'RunStatusStartedCompute',
    expect.stringMatching(/^Still running/),
    expect.stringMatching(/^Small CNN \(MNIST\)Completed.*5 CPU min$/),
  ]);
  expect(runs.getByRole('link', { name: 'Small CNN (MNIST)' })).toHaveAttribute('href', '/runs/r1');
  expect(runs.getByRole('link', { name: 'All runs' })).toHaveAttribute('href', '/runs');
});

const FREE: Plan = {
  key: 'free',
  name: 'Free',
  price: 0,
  currency: 'EUR',
  cpu_hours_per_month: 0.5,
  storage_gb: 1,
  cpu_minutes_per_run: 15,
  concurrent_trainings: 1,
  priority: 0,
  overage_price_per_cpu_hour: null,
};
const STARTER: Plan = {
  ...FREE,
  key: 'starter',
  name: 'Starter',
  price: 5,
  cpu_hours_per_month: 10,
  storage_gb: 5,
  cpu_minutes_per_run: 60,
  priority: 1,
  overage_price_per_cpu_hour: 0.4,
};
const OVERAGE = {
  available: false,
  enabled: false,
  price_per_cpu_hour: null,
  currency: 'EUR',
  cap_cpu_hours: null,
  used_cpu_minutes: 0,
  cost: null,
};

test('shows the plan and the other plans, without buying them', async () => {
  vi.mocked(api.account.usage).mockResolvedValue({
    ...USAGE,
    plan: FREE,
    unlimited: false,
    plans: [FREE, STARTER],
    overage: OVERAGE,
  });
  renderPage('/settings/plan');
  const section = await planSection();
  expect(await section.findByText('Free plan · resets on 1 December 2026')).toBeInTheDocument();
  expect(
    section.getByText(
      'Free plan (no charge): 0.5 CPU hours per month · 1 GB of storage · up to 15 CPU minutes per training · 1 training at a time'
    )
  ).toBeInTheDocument();
  expect(
    section.getByText(
      'Other plans: Starter (€5.00 per month): 10 CPU hours per month, 5 GB of storage, and up to 1 CPU hour per training.'
    )
  ).toBeInTheDocument();
  expect(section.queryByRole('button', { name: /upgrade|buy/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Beyond the allowance' })).not.toBeInTheDocument();
});

test('unlimited accounts', async () => {
  vi.mocked(api.account.usage).mockResolvedValue({
    ...USAGE,
    compute: { ...USAGE.compute, limit: null, remaining: null, allowance: null, run_limit: null },
    plan: FREE,
    unlimited: true,
    plans: [FREE, STARTER],
    overage: OVERAGE,
  });
  renderPage('/settings/plan');
  const section = await planSection();
  expect(await section.findByText('Unlimited')).toBeInTheDocument();
  expect(section.getByText(/No limits apply to your account/)).toBeInTheDocument();
  expect(section.queryByText(/Other plans/)).not.toBeInTheDocument();
  expect(section.getByText('75').parentElement).toHaveTextContent('75 CPU min · no limit');
});

test('switches compute beyond the allowance on, with a cap', async () => {
  const usage: Usage = {
    ...USAGE,
    plan: STARTER,
    unlimited: false,
    plans: [FREE, STARTER],
    overage: { ...OVERAGE, available: true, price_per_cpu_hour: 0.4 },
  };
  vi.mocked(api.account.usage).mockResolvedValue(usage);
  vi.mocked(api.account.setOverage).mockResolvedValue({
    ...usage,
    overage: { ...usage.overage!, enabled: true, cap_cpu_hours: 2 },
  });
  renderPage('/settings/plan');
  const section = within(await screen.findByRole('region', { name: 'Beyond the allowance' }));
  expect(section.getByText('Allow compute beyond the monthly allowance')).toBeInTheDocument();
  const toggle = section.getByRole('switch');
  expect(section.getByText(/Billed at €0\.40 per CPU hour/)).toBeInTheDocument();
  await userEvent.click(toggle);
  await userEvent.type(section.getByLabelText('Most beyond the allowance'), '2');
  await userEvent.click(section.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.account.setOverage).toHaveBeenCalledWith(true, 2));
  await waitFor(() => expect(screen.getByRole('switch')).toBeChecked());
});
