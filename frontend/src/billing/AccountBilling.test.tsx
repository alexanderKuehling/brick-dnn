/** Plan & usage in the settings and the header with and without paid plans on the server. */
import { render, screen, within } from '@test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';
import { api, setTokens, type Account, type Usage } from '@/api';
import { AuthProvider } from '@/auth/AuthContext';
import { AppHeader } from '@/components/AppHeader';
import { resetLegalInfo } from '@/legal/useLegalInfo';
import { SettingsPage } from '@/settings/SettingsPage';
import { BILLING, FREE, STARTER, subscribed } from './testData';
import { resetBillingInfo } from './useBillingInfo';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      me: vi.fn(),
      logout: vi.fn(),
      legal: { info: vi.fn(), page: vi.fn() },
      account: { get: vi.fn(), usage: vi.fn() },
      billing: { info: vi.fn(), state: vi.fn() },
    },
  };
});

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
  terms_accepted_at: null,
  terms_version: null,
  privacy_version: null,
  stored: {
    projects: 0,
    memberships: 0,
    comments: 0,
    data_sources: 0,
    data_preps: 0,
    datasets: 0,
    training_runs: 0,
    api_tokens: 0,
    connected_apps: 0,
    agent_actions: 0,
    upload_bytes: 0,
  },
};

function renderSettings(path = '/settings/plan') {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <AppHeader />
        <Routes>
          <Route path="/settings/:section?" element={<SettingsPage />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetLegalInfo();
  resetBillingInfo();
  setTokens({ access: 'access', refresh: 'refresh' });
  vi.mocked(api.me).mockResolvedValue({
    id: 1,
    username: 'ada',
    email: 'ada@example.com',
    date_joined: ACCOUNT.date_joined,
  });
  vi.mocked(api.legal.info).mockRejectedValue(new Error('no legal pages'));
  vi.mocked(api.account.get).mockResolvedValue(ACCOUNT);
  // The usage section is not what these tests are about.
  vi.mocked(api.account.usage).mockReturnValue(new Promise(() => {}));
});

test('without paid plans the settings and the header are as before', async () => {
  vi.mocked(api.billing.info).mockResolvedValue({ enabled: false });
  renderSettings('/settings');
  expect(await screen.findByRole('region', { name: 'Profile' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Pricing' })).not.toBeInTheDocument();
  expect(api.billing.state).not.toHaveBeenCalled();
  expect(document.querySelectorAll('script[src*="paddle"]')).toHaveLength(0);
});

test('without paid plans "Plan & usage" has no billing and nothing to compare', async () => {
  vi.mocked(api.billing.info).mockResolvedValue({ enabled: false });
  renderSettings();
  expect(await screen.findByRole('region', { name: 'Plan & usage' })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Billing' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Compare plans' })).not.toBeInTheDocument();
  expect(api.billing.state).not.toHaveBeenCalled();
});

test('with paid plans "Plan & usage" has billing, and the plans to compare', async () => {
  vi.mocked(api.billing.info).mockResolvedValue(BILLING);
  vi.mocked(api.billing.state).mockResolvedValue(subscribed());
  renderSettings();
  const section = within(await screen.findByRole('region', { name: 'Billing' }));
  expect(await section.findByText('Plus plan')).toBeInTheDocument();
  expect(section.getByText(/Renews on 9 December 2026/)).toBeInTheDocument();
  // The section's one primary action.
  const compare = await screen.findByRole('link', { name: 'Compare plans' });
  expect(compare).toHaveAttribute('href', '/pricing');
  expect(compare.closest('section')).toHaveAccessibleName('Plan & usage');
  // Signed in, the header has no "Pricing" link: the plans are in the account menu (15.7).
  expect(screen.queryByRole('link', { name: 'Pricing' })).not.toBeInTheDocument();
  // The page shows the plan without loading anything from Paddle.
  expect(document.querySelectorAll('script[src*="paddle"]')).toHaveLength(0);
});

const USAGE: Usage = {
  period: { start: '2026-11-01', resets_at: '2026-12-01T00:00:00Z' },
  plan: FREE,
  unlimited: false,
  plans: [FREE, STARTER],
  compute: {
    unit: 'cpu_minutes',
    used: 30,
    limit: 30,
    remaining: 0,
    available: 0,
    allowance: 30,
    own_budget: null,
    run_limit: 15,
    reserved_by_active_runs: 0,
    by_kind: { training: 30, prediction: 0 },
    by_source: [],
  },
  storage: {
    used_bytes: 0,
    limit_bytes: 1024 ** 3,
    remaining_bytes: 1024 ** 3,
    by_kind: { data_sources: 0, datasets: 0, training_runs: 0 },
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

test('with paid plans the plans are compared on the pricing page, not listed', async () => {
  vi.mocked(api.billing.info).mockResolvedValue(BILLING);
  vi.mocked(api.billing.state).mockResolvedValue(subscribed());
  vi.mocked(api.account.usage).mockResolvedValue({ ...USAGE, upgrade_url: '/pricing' });
  renderSettings();
  const section = within(await screen.findByRole('region', { name: 'Plan & usage' }));
  expect(await section.findByRole('link', { name: 'Compare plans' })).toHaveAttribute(
    'href',
    '/pricing'
  );
  expect(await section.findByText(/Free plan \(no charge\)/)).toBeInTheDocument();
  expect(section.queryByText(/Other plans/)).not.toBeInTheDocument();
});

test('without paid plans the other plans are listed as before', async () => {
  vi.mocked(api.billing.info).mockResolvedValue({ enabled: false });
  vi.mocked(api.account.usage).mockResolvedValue({ ...USAGE, upgrade_url: null });
  renderSettings();
  const section = within(await screen.findByRole('region', { name: 'Plan & usage' }));
  expect(await section.findByText(/Other plans: Starter/)).toBeInTheDocument();
  expect(section.queryByRole('link', { name: /Compare plans/ })).not.toBeInTheDocument();
});
