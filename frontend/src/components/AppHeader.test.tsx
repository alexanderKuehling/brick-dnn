/**
 * The header's account menu shows the plan and this month's compute and leads to the settings;
 * the link to the project's donation page is in the footer row, not in the header. The step
 * bar, the network switcher and the help menu are tested in flow/Flow.test.tsx.
 */
import { render, screen, userEvent, waitFor, within } from '@test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, expect, test, vi } from 'vitest';
import { api, setTokens, type Usage } from '@/api';
import { AuthProvider } from '@/auth/AuthContext';
import { BILLING, FREE } from '@/billing/testData';
import { resetBillingInfo } from '@/billing/useBillingInfo';
import { i18n } from '@/i18n';
import { LegalLinks } from '@/legal/LegalLinks';
import { resetLegalInfo } from '@/legal/useLegalInfo';
import { SUPPORT_URL } from '@/links';
import { AppHeader } from './AppHeader';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      me: vi.fn(),
      logout: vi.fn(),
      legal: { info: vi.fn(), page: vi.fn() },
      billing: { info: vi.fn(), state: vi.fn() },
      account: { usage: vi.fn() },
      agentActivity: { summary: vi.fn() },
    },
  };
});
vi.mock('@/approvals/pending', () => ({ usePendingApprovals: () => 0 }));

const USAGE = {
  period: { start: '2026-11-01', resets_at: '2026-12-01T00:00:00Z' },
  plan: FREE,
  unlimited: false,
  compute: { used: 12, limit: 30, allowance: 30, own_budget: null },
  storage: { used_bytes: 0, limit_bytes: null },
} as unknown as Usage;

function renderHeader() {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/app']}>
        <AppHeader />
        <Routes>
          <Route path="/pricing" element={<p>Pricing page</p>} />
          <Route path="/settings/:section?" element={<p>Settings page</p>} />
          <Route path="*" element={<LegalLinks />} />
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
    date_joined: '2026-01-02T10:00:00Z',
  });
  vi.mocked(api.legal.info).mockResolvedValue({
    pages: { imprint: true, privacy: true, terms: true, refund: false, accessibility: false },
    terms_version: 'a',
    privacy_version: 'b',
    accept_terms_required: true,
    retention: { unused_uploads_days: 0, inactive_accounts_days: 0 },
  });
  vi.mocked(api.billing.info).mockResolvedValue(BILLING);
  vi.mocked(api.agentActivity.summary).mockResolvedValue({ latest_at: null } as never);
  vi.mocked(api.account.usage).mockResolvedValue(USAGE);
});

test('the account menu shows the plan and usage and leads to Plan & usage', async () => {
  renderHeader();
  await userEvent.click(await screen.findByRole('button', { name: /ada/ }));
  const item = await screen.findByRole('menuitem', {
    name: 'Your plan and usage: Free plan · 12 of 30 CPU min',
  });
  expect(item).toHaveTextContent('12 of 30 CPU min');
  expect(item).toHaveAttribute('href', '/settings/plan');
  expect(screen.getByRole('menu')).toHaveTextContent(/^ada · Free plan/);
  await userEvent.click(item);
  expect(await screen.findByText('Settings page')).toBeInTheDocument();
});

test('the account menu: real links to the settings, plans to compare, no pages twice', async () => {
  renderHeader();
  await userEvent.click(await screen.findByRole('button', { name: /ada/ }));
  const menu = within(await screen.findByRole('menu'));
  expect(menu.getByRole('menuitem', { name: 'Compare plans' })).toHaveAttribute('href', '/pricing');
  expect(menu.getByRole('menuitem', { name: 'Settings' })).toHaveAttribute('href', '/settings');
  expect(menu.getByRole('menuitem', { name: 'API & agents' })).toHaveAttribute(
    'href',
    '/settings/agents'
  );
  expect(menu.getByRole('menuitem', { name: /Agent activity/ })).toHaveAttribute(
    'href',
    '/settings/activity'
  );
  // The pages of the header are not repeated here.
  expect(menu.queryByRole('menuitem', { name: 'My networks' })).not.toBeInTheDocument();
  expect(menu.queryByRole('menuitem', { name: 'Data preparation' })).not.toBeInTheDocument();
  expect(menu.getByRole('menuitem', { name: 'Log out' })).toBeInTheDocument();
});

test('the account menu switches the language and the theme and stays open', async () => {
  renderHeader();
  await userEvent.click(await screen.findByRole('button', { name: /ada/ }));
  const menu = within(await screen.findByRole('menu'));
  const language = within(menu.getByRole('group', { name: 'Language' }));
  expect(language.getByRole('menuitemradio', { name: 'EN' })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  const theme = within(menu.getByRole('group', { name: 'Theme' }));
  await userEvent.click(theme.getByRole('menuitemradio', { name: 'Dark' }));
  expect(theme.getByRole('menuitemradio', { name: 'Dark' })).toHaveAttribute(
    'aria-checked',
    'true'
  );
  await userEvent.click(theme.getByRole('menuitemradio', { name: 'Auto' }));
  try {
    await userEvent.click(language.getByRole('menuitemradio', { name: 'DE' }));
    await waitFor(() => expect(i18n.language).toBe('de'));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Sprache' })).getByRole('menuitemradio', {
        name: 'DE',
      })
    ).toHaveAttribute('aria-checked', 'true');
  } finally {
    await i18n.changeLanguage('en');
  }
});

test('the arrow keys move between the items and the choices of the menu', async () => {
  renderHeader();
  await userEvent.click(await screen.findByRole('button', { name: /ada/ }));
  const menu = within(await screen.findByRole('menu'));
  menu.getByRole('menuitem', { name: /Agent activity/ }).focus();
  await userEvent.keyboard('{ArrowDown}');
  expect(menu.getByRole('menuitemradio', { name: 'EN' })).toHaveFocus();
  await userEvent.keyboard('{ArrowDown}{ArrowDown}');
  expect(menu.getByRole('menuitemradio', { name: 'Light' })).toHaveFocus();
  await userEvent.keyboard('{ArrowUp}');
  expect(menu.getByRole('menuitemradio', { name: 'DE' })).toHaveFocus();
});

test('the usage is only asked for when the menu is opened', async () => {
  renderHeader();
  await screen.findByRole('button', { name: /ada/ });
  expect(api.account.usage).not.toHaveBeenCalled();
});

test('on a server that sells no plans the line leads to the settings too', async () => {
  vi.mocked(api.billing.info).mockResolvedValue({ enabled: false });
  vi.mocked(api.account.usage).mockResolvedValue({
    ...USAGE,
    plan: { ...FREE, key: 'default', name: 'Default' },
  });
  renderHeader();
  await userEvent.click(await screen.findByRole('button', { name: /ada/ }));
  const item = await screen.findByRole('menuitem', {
    name: 'Your plan and usage: Compute this month: 12 of 30 CPU min',
  });
  await userEvent.click(item);
  expect(await screen.findByText('Settings page')).toBeInTheDocument();
  expect(screen.queryByRole('menuitem', { name: 'Compare plans' })).not.toBeInTheDocument();
});

test('accounts without limits have no such line', async () => {
  vi.mocked(api.account.usage).mockResolvedValue({ ...USAGE, unlimited: true });
  renderHeader();
  await userEvent.click(await screen.findByRole('button', { name: /ada/ }));
  await screen.findByRole('menuitem', { name: 'Settings' });
  await waitFor(() => expect(api.account.usage).toHaveBeenCalled());
  expect(screen.queryByTestId('menu-plan-usage')).not.toBeInTheDocument();
});

test('visitors see "Sign up" on phones too, with "Log in" in the help menu there', async () => {
  setTokens(null);
  renderHeader();
  const signUp = await screen.findByRole('link', { name: 'Sign up' });
  expect(signUp).toHaveAttribute('href', '/register');
  expect(signUp).not.toHaveClass('mantine-visible-from-sm');
  // Secondary (outlined), not filled: the page's main action is the one filled button
  // (wireframe 4.1).
  expect(signUp).toHaveAttribute('data-variant', 'default');
  // Wider screens show both; phones only "Sign up" (design concept, decision 15.6; Mantine
  // hides it with this class).
  expect(screen.getByRole('link', { name: 'Log in' })).toHaveClass('mantine-visible-from-sm');
  await userEvent.click(screen.getByRole('button', { name: 'Help' }));
  // (Hidden at jsdom's width of 1024 px.)
  const login = await screen.findByRole('menuitem', { name: 'Log in', hidden: true });
  expect(login).toHaveAttribute('href', '/login');
  expect(login.parentElement).toHaveClass('mantine-hidden-from-sm');
  // The steps of the guest demo, as for an account (Flow.test.tsx).
  expect(screen.getByRole('navigation', { name: 'Steps' })).toBeInTheDocument();
});

test('the donation link is in the footer row, not in the header', async () => {
  renderHeader();
  const support = await screen.findByRole('link', { name: 'Support this project' });
  expect(support).toHaveAttribute('href', SUPPORT_URL);
  expect(support.closest('nav')).toHaveAccessibleName('Legal');
  expect(screen.queryByRole('link', { name: 'Buy me a coffee' })).not.toBeInTheDocument();
  // Nor is "Pricing" a link of the header any more: the account menu leads to the plans.
  expect(screen.queryByRole('link', { name: 'Pricing' })).not.toBeInTheDocument();
});
