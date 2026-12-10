import { useState } from 'react';
import {
  IconAccessible,
  IconActivity,
  IconBrandGithub,
  IconChartLine,
  IconChevronDown,
  IconFileText,
  IconFolder,
  IconGauge,
  IconId,
  IconInfoCircle,
  IconKey,
  IconLogin2,
  IconLogout,
  IconMenu2,
  IconReceiptRefund,
  IconShieldLock,
  IconTable,
  IconTag,
  IconTopologyStar3,
  IconUserCircle,
} from '@tabler/icons-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ActionIcon,
  Avatar,
  Box,
  Button,
  Group,
  Indicator,
  Menu,
  Text,
  Tooltip,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core';
import { api, type LegalPageName } from '@/api';
import { usePendingApprovals } from '@/approvals/pending';
import { useAuth } from '@/auth/AuthContext';
import { useBillingInfo } from '@/billing/useBillingInfo';
import { relativeTime } from '@/collab/time';
import { useTranslation } from '@/i18n';
import { LanguageSwitch } from '@/i18n/LanguageSwitch';
import { legalPages, useLegalInfo } from '@/legal/useLegalInfo';
import { REPOSITORY_URL } from '@/links';
import { computeText } from '@/usage/UsageIndicator';
import { useUsage } from '@/usage/useUsage';
import { ColorSchemeToggle } from './ColorSchemeToggle';
import { Logo } from './Logo';
import { EDITOR_PATH } from './RedirectToEditor';

export const HEADER_HEIGHT = 56;

const LEGAL_ICONS: Record<LegalPageName, React.ReactNode> = {
  imprint: <IconId size={16} />,
  privacy: <IconShieldLock size={16} />,
  terms: <IconFileText size={16} />,
  refund: <IconReceiptRefund size={16} />,
  accessibility: <IconAccessible size={16} />,
};

export function AppHeader() {
  const { t } = useTranslation();
  const { user, ready, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const legal = legalPages(useLegalInfo());
  // Only a server that sells plans has a pricing page.
  const pricing = Boolean(useBillingInfo());
  const navVariant = (path: string) =>
    pathname === path || pathname.startsWith(`${path}/`) ? 'light' : 'subtle';
  // Requests of agents that wait for the user's approval (a badge on the account menu).
  const pending = usePendingApprovals(Boolean(user));
  // When an agent last did something: asked for when the account menu opens.
  const [latestActivity, setLatestActivity] = useState<string | null>(null);
  // The plan and this month's compute, asked for when the account menu opens the first
  // time (and again when the tab gets the focus back).
  const [menuSeen, setMenuSeen] = useState(false);
  const { usage } = useUsage(Boolean(user) && menuSeen);
  const compute = usage && !usage.unlimited ? usage.compute : null;
  const used = compute && compute.limit !== null ? computeText(compute.used, compute.limit) : null;
  const planUsage = !used
    ? null
    : usage?.plan && usage.plan.key !== 'default'
      ? t('plans.usage.menu', { plan: usage.plan.name, usage: used })
      : t('plans.usage.menuNoPlan', { usage: used });
  const checkActivity = () => {
    setMenuSeen(true);
    api.agentActivity
      .summary()
      .then((summary) => setLatestActivity(summary.latest_at))
      .catch(() => undefined); // Then the menu shows no time.
  };

  return (
    <Group h="100%" px={{ base: 'xs', xs: 'md' }} gap="xs" justify="space-between" wrap="nowrap">
      <Group gap="lg" wrap="nowrap">
        <UnstyledButton component={Link} to={EDITOR_PATH} aria-label={t('nav.home')}>
          <Logo />
        </UnstyledButton>
        <Group gap={4} visibleFrom="sm" component="nav" aria-label={t('a11y.mainNav')}>
          <Button
            component={Link}
            to={EDITOR_PATH}
            aria-current={navVariant(EDITOR_PATH) === 'light' ? 'page' : undefined}
            variant={navVariant(EDITOR_PATH)}
            size="compact-md"
            color="gray"
          >
            {t('nav.builder')}
          </Button>
          <Button
            component={Link}
            to="/data"
            data-tour="nav-data"
            variant={navVariant('/data')}
            aria-current={navVariant('/data') === 'light' ? 'page' : undefined}
            size="compact-md"
            color="gray"
          >
            {t('nav.data')}
          </Button>
          {user && (
            <Button
              component={Link}
              to="/networks"
              variant={navVariant('/networks')}
              aria-current={navVariant('/networks') === 'light' ? 'page' : undefined}
              size="compact-md"
              color="gray"
            >
              {t('nav.myNetworks')}
            </Button>
          )}
          {user && (
            <Button
              component={Link}
              to="/runs"
              variant={navVariant('/runs')}
              aria-current={navVariant('/runs') === 'light' ? 'page' : undefined}
              size="compact-md"
              color="gray"
            >
              {t('nav.runs')}
            </Button>
          )}
          {pricing && (
            <Button
              component={Link}
              to="/pricing"
              variant={navVariant('/pricing')}
              aria-current={navVariant('/pricing') === 'light' ? 'page' : undefined}
              size="compact-md"
              color="gray"
            >
              {t('nav.pricing')}
            </Button>
          )}
        </Group>
      </Group>

      <Group gap="xs" wrap="nowrap">
        <PhoneMenu
          loggedIn={Boolean(user)}
          offerLogin={ready && !user}
          pricing={pricing}
          legal={legal}
          isActive={(path) => navVariant(path) === 'light'}
        />
        <Tooltip label={t('nav.sourceCode')}>
          <ActionIcon
            component="a"
            href={REPOSITORY_URL}
            target="_blank"
            rel="noreferrer"
            variant="default"
            size="lg"
            aria-label={t('nav.githubRepository')}
            visibleFrom="sm"
          >
            <IconBrandGithub size={18} />
          </ActionIcon>
        </Tooltip>
        {legal.length > 0 && (
          <Box visibleFrom="sm">
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <Tooltip label={t('nav.legalTooltip')}>
                  <ActionIcon variant="default" size="lg" aria-label={t('nav.legalInfo')}>
                    <IconInfoCircle size={18} />
                  </ActionIcon>
                </Tooltip>
              </Menu.Target>
              <Menu.Dropdown>
                {/* Real links (imprint, privacy, terms, refunds, accessibility), so that they
                    can be opened in a new tab and are found as links. */}
                {legal.map((page) => (
                  <Menu.Item
                    key={page}
                    component={Link}
                    to={`/${page}`}
                    leftSection={LEGAL_ICONS[page]}
                  >
                    {t(`legal.labels.${page}`)}
                  </Menu.Item>
                ))}
              </Menu.Dropdown>
            </Menu>
          </Box>
        )}
        <Box visibleFrom="xs">
          <LanguageSwitch />
        </Box>
        <ColorSchemeToggle />
        {/* Phones show only "Sign up" (the way in for new visitors); "Log in" is in the menu. */}
        {ready && !user && (
          <>
            <Button component={Link} to="/login" variant="default" visibleFrom="xs">
              {t('nav.logIn')}
            </Button>
            <Button component={Link} to="/register">
              {t('nav.signUp')}
            </Button>
          </>
        )}
        {user && (
          <Menu position="bottom-end" withinPortal onOpen={checkActivity}>
            <Menu.Target>
              <Button
                variant="default"
                data-tour="account-menu"
                leftSection={
                  <Indicator
                    label={pending}
                    size={16}
                    color="yellow"
                    disabled={pending === 0}
                    offset={2}
                    data-testid="approvals-indicator"
                    // The count is part of the button's text below.
                    aria-hidden
                  >
                    <Avatar size={22} color="brick" radius="xl">
                      {user.username.slice(0, 1).toUpperCase()}
                    </Avatar>
                  </Indicator>
                }
                rightSection={<IconChevronDown size={14} />}
              >
                {/* Phones show only the avatar; the name stays the button's text, so that
                    what is shown is part of what is read out (WCAG 2.5.3). */}
                <span className="sr-only-below-xs">{user.username}</span>
                {pending > 0 && (
                  <VisuallyHidden>
                    {t('nav.userWaiting', { user: '', count: pending })}
                  </VisuallyHidden>
                )}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {planUsage && (
                <>
                  <Menu.Item
                    leftSection={<IconGauge size={16} />}
                    onClick={() => navigate(pricing ? '/pricing' : '/account')}
                    aria-label={`${t('plans.usage.menuLabel')}: ${planUsage}`}
                    data-testid="menu-plan-usage"
                  >
                    {planUsage}
                  </Menu.Item>
                  <Menu.Divider />
                </>
              )}
              <Menu.Item
                leftSection={<IconFolder size={16} />}
                onClick={() => navigate('/networks')}
              >
                {t('nav.myNetworks')}
              </Menu.Item>
              <Menu.Item leftSection={<IconTable size={16} />} onClick={() => navigate('/data')}>
                {t('nav.dataPreparation')}
              </Menu.Item>
              <Menu.Item leftSection={<IconKey size={16} />} onClick={() => navigate('/tokens')}>
                {t('nav.apiTokens')}
              </Menu.Item>
              <Menu.Item
                leftSection={<IconActivity size={16} />}
                rightSection={
                  pending > 0 ? (
                    <Text span size="xs" fw={600} c="var(--mantine-color-anchor)">
                      {t('nav.waiting', { count: pending })}
                    </Text>
                  ) : (
                    <RecentActivity at={latestActivity} />
                  )
                }
                onClick={() => navigate('/activity')}
              >
                {t('nav.agentActivity')}
              </Menu.Item>
              <Menu.Item
                leftSection={<IconUserCircle size={16} />}
                onClick={() => navigate('/account')}
              >
                {t('nav.account')}
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item
                leftSection={<IconLogout size={16} />}
                onClick={() => {
                  logout();
                  navigate('/');
                }}
              >
                {t('nav.logOut')}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        )}
      </Group>
    </Group>
  );
}

const RECENT = 24 * 60 * 60 * 1000;
const JUST_NOW = 10 * 60 * 1000;

/** "5 min ago" next to "Agent activity" when an agent acted today; a dot while it is busy. */
function RecentActivity({ at }: { at: string | null }) {
  if (!at) {
    return null;
  }
  const age = Date.now() - new Date(at).getTime();
  if (age > RECENT) {
    return null;
  }
  return (
    <Group gap={4} wrap="nowrap" c="dimmed" fz="xs">
      {age < JUST_NOW && (
        <Box component="span" w={6} h={6} bg="green" style={{ borderRadius: '50%' }} aria-hidden />
      )}
      {relativeTime(at)}
    </Group>
  );
}

/** Below `sm` the page links and the GitHub and support links move into a menu. */
function PhoneMenu({
  loggedIn,
  offerLogin,
  pricing,
  legal,
  isActive,
}: {
  loggedIn: boolean;
  /** Visitors: "Log in", which the header leaves out on phones. */
  offerLogin: boolean;
  pricing: boolean;
  legal: LegalPageName[];
  isActive: (path: string) => boolean;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const item = (path: string, label: string, icon: React.ReactNode) => (
    <Menu.Item
      leftSection={icon}
      onClick={() => navigate(path)}
      fw={isActive(path) ? 600 : undefined}
      aria-current={isActive(path) ? 'page' : undefined}
    >
      {label}
    </Menu.Item>
  );

  return (
    <Box hiddenFrom="sm">
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <ActionIcon variant="default" size="lg" aria-label={t('nav.pages')} data-tour="nav-menu">
            <IconMenu2 size={18} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {offerLogin && (
            <Box hiddenFrom="xs">
              <Menu.Item component={Link} to="/login" leftSection={<IconLogin2 size={16} />}>
                {t('nav.logIn')}
              </Menu.Item>
              <Menu.Divider />
            </Box>
          )}
          {item(EDITOR_PATH, t('nav.builder'), <IconTopologyStar3 size={16} />)}
          {item('/data', t('nav.data'), <IconTable size={16} />)}
          {loggedIn && item('/networks', t('nav.myNetworks'), <IconFolder size={16} />)}
          {loggedIn && item('/runs', t('nav.runs'), <IconChartLine size={16} />)}
          {pricing && item('/pricing', t('nav.pricing'), <IconTag size={16} />)}
          <Menu.Divider />
          <Menu.Item
            component="a"
            href={REPOSITORY_URL}
            target="_blank"
            rel="noreferrer"
            leftSection={<IconBrandGithub size={16} />}
          >
            {t('nav.sourceCode')}
          </Menu.Item>
          <Menu.Divider />
          <Box px="sm" py={6} hiddenFrom="xs">
            <LanguageSwitch />
          </Box>
          {legal.length > 0 && <Menu.Divider />}
          {legal.map((page) => (
            <Menu.Item
              key={page}
              component={Link}
              to={`/${page}`}
              leftSection={LEGAL_ICONS[page]}
              fw={isActive(`/${page}`) ? 600 : undefined}
              aria-current={isActive(`/${page}`) ? 'page' : undefined}
            >
              {t(`legal.labels.${page}`)}
            </Menu.Item>
          ))}
        </Menu.Dropdown>
      </Menu>
    </Box>
  );
}
