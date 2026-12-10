import { useState } from 'react';
import {
  IconActivity,
  IconChevronDown,
  IconFolder,
  IconGauge,
  IconKey,
  IconLogout,
  IconTable,
  IconUserCircle,
} from '@tabler/icons-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Avatar,
  Box,
  Button,
  Group,
  Indicator,
  Menu,
  Text,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core';
import { api } from '@/api';
import { usePendingApprovals } from '@/approvals/pending';
import { useAuth } from '@/auth/AuthContext';
import { useBillingInfo } from '@/billing/useBillingInfo';
import { relativeTime } from '@/collab/time';
import { useTranslation } from '@/i18n';
import { LanguageSwitch } from '@/i18n/LanguageSwitch';
import { legalPages, useLegalInfo } from '@/legal/useLegalInfo';
import { computeText } from '@/usage/UsageIndicator';
import { useUsage } from '@/usage/useUsage';
import { ColorSchemeToggle } from './ColorSchemeToggle';
import {
  BottomSteps,
  HelpMenu,
  NetworkSwitcher,
  StepBar,
  useEditorStatus,
  useFlowStatus,
} from './flow';
import { usePhone } from './layout/usePhone';
import { Logo } from './Logo';
import { EDITOR_PATH } from './RedirectToEditor';

export const HEADER_HEIGHT = 56;

/**
 * The height of a page that fills the screen below the header (the editor, the data page):
 * on phones without the bottom navigation of the steps (global.css, `--app-bottom-nav-room`).
 */
export const PAGE_HEIGHT = `calc(100dvh - ${HEADER_HEIGHT}px - var(--app-bottom-nav-room, 0px))`;

/**
 * The header (docs/design/wireframe.md 1.1 and 1.2, design concept 5.1): the logo, the open
 * network with its switcher and the step bar Data · Network · Training · Results, then help and
 * the account. On phones the steps are the navigation at the bottom of the screen. Visitors see
 * the logo, help, language and design, "Log in" and "Sign up" (phones: "Sign up" only, design
 * concept 15.6); in the editor also the name of their network.
 */
export function AppHeader() {
  const { t } = useTranslation();
  const { user, ready, logout } = useAuth();
  const navigate = useNavigate();
  const legal = legalPages(useLegalInfo());
  // Only a server that sells plans has a pricing page.
  const pricing = Boolean(useBillingInfo());
  const flow = useFlowStatus();
  const editor = useEditorStatus();
  const phone = usePhone();
  const { pathname } = useLocation();
  // Visitors have a network only in the editor; accounts on every page with the steps.
  const switcher = flow.visible || (!user && pathname === EDITOR_PATH && editor !== null);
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
      <Group gap={phone ? 4 : 'md'} wrap="nowrap" miw={0} style={{ flex: '1 1 auto' }}>
        <UnstyledButton
          component={Link}
          to={EDITOR_PATH}
          aria-label={t('nav.home')}
          style={{ flex: 'none' }}
        >
          {/* Next to the steps the name gives way below 1200 px; next to the switcher on
              phones. */}
          <Logo nameVisibleFrom={flow.visible ? 'lg' : switcher ? 'sm' : undefined} />
        </UnstyledButton>
        {switcher && <NetworkSwitcher network={flow.network} />}
        {flow.visible && !phone && <StepBar flow={flow} />}
      </Group>

      <Group gap="xs" wrap="nowrap" style={{ flex: 'none' }}>
        <HelpMenu
          editor={editor}
          visitor={ready && !user}
          pricing={pricing}
          legal={legal}
          // Accounts find language and design here until the account menu has them
          // (wireframe 1.3); visitors in the header, on phones here.
          preferences={user ? true : 'phone'}
        />
        {!user && (
          <>
            <Box visibleFrom="sm">
              <LanguageSwitch />
            </Box>
            <Box visibleFrom="sm">
              <ColorSchemeToggle />
            </Box>
          </>
        )}
        {/* Phones show only "Sign up" (the way in for new visitors); "Log in" is in the help
            menu there. */}
        {ready && !user && (
          <>
            <Button component={Link} to="/login" variant="subtle" color="gray" visibleFrom="sm">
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
      {flow.visible && phone && <BottomSteps flow={flow} />}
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
