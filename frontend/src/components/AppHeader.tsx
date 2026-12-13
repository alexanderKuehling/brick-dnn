import { Link, useLocation } from 'react-router-dom';
import { Box, Button, Group, UnstyledButton } from '@mantine/core';
import { useAuth } from '@/auth/AuthContext';
import { useBillingInfo } from '@/billing/useBillingInfo';
import { useTranslation } from '@/i18n';
import { LanguageSwitch } from '@/i18n/LanguageSwitch';
import { legalPages, useLegalInfo } from '@/legal/useLegalInfo';
import { AccountMenu } from './AccountMenu';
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
 * the same steps with the examples of the guest demo (wireframe 1.5), help, "Log in" and "Sign
 * up" (phones: "Sign up" only, design concept 15.6; outlined, so that the page's main action
 * stays the one filled button); in the editor also the name of their network. Their language
 * and design are in the help menu next to the steps (in the header where a page has none).
 */
export function AppHeader() {
  const { t } = useTranslation();
  const { user, ready } = useAuth();
  const legal = legalPages(useLegalInfo());
  // Only a server that sells plans has a pricing page.
  const pricing = Boolean(useBillingInfo());
  const flow = useFlowStatus();
  const editor = useEditorStatus();
  const phone = usePhone();
  const { pathname } = useLocation();
  // Visitors have a network only in the editor; accounts on every page with the steps.
  const switcher = user ? flow.visible : ready && pathname === EDITOR_PATH && editor !== null;
  // Visitors: language and design in the help menu where the steps take the room.
  const preferencesInMenu = flow.visible || phone;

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
          // Accounts find language and design in the account menu (wireframe 1.3); visitors
          // here next to the steps and on phones, in the header on the other pages.
          preferences={user ? false : flow.visible ? true : 'phone'}
        />
        {!user && !preferencesInMenu && (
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
            menu there. "Sign up" is secondary (outlined): the page's main action is the one
            filled button of the view (wireframe 4.1, decided by Alexander, December 2026). */}
        {ready && !user && (
          <>
            <Button component={Link} to="/login" variant="subtle" color="gray" visibleFrom="sm">
              {t('nav.logIn')}
            </Button>
            <Button component={Link} to="/register" variant="default">
              {t('nav.signUp')}
            </Button>
          </>
        )}
        {/* The account menu (its content: AccountMenu.tsx). */}
        {user && <AccountMenu />}
      </Group>
      {flow.visible && phone && <BottomSteps flow={flow} />}
    </Group>
  );
}
