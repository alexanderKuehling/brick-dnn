import {
  IconAccessible,
  IconBrandGithub,
  IconChartLine,
  IconFileText,
  IconFolder,
  IconId,
  IconInfoCircle,
  IconLogin2,
  IconMenu2,
  IconReceiptRefund,
  IconShieldLock,
  IconTable,
  IconTag,
  IconTopologyStar3,
} from '@tabler/icons-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ActionIcon, Box, Button, Group, Menu, Tooltip, UnstyledButton } from '@mantine/core';
import type { LegalPageName } from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { useBillingInfo } from '@/billing/useBillingInfo';
import { useTranslation } from '@/i18n';
import { LanguageSwitch } from '@/i18n/LanguageSwitch';
import { legalPages, useLegalInfo } from '@/legal/useLegalInfo';
import { REPOSITORY_URL } from '@/links';
import { AccountMenu } from './AccountMenu';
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
  const { user, ready } = useAuth();
  const { pathname } = useLocation();
  const legal = legalPages(useLegalInfo());
  // Only a server that sells plans has a pricing page.
  const pricing = Boolean(useBillingInfo());
  const navVariant = (path: string) =>
    pathname === path || pathname.startsWith(`${path}/`) ? 'light' : 'subtle';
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
        {/* The account menu (its content: AccountMenu.tsx). */}
        {user && <AccountMenu />}
      </Group>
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
