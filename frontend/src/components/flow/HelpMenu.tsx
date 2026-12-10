/**
 * "?" in the header (docs/design/wireframe.md 1.1): the guide to the editor, the guides and
 * examples on the website, the website itself, the source code, the legal pages; for visitors
 * also "Pricing" (design concept, decision 15.7) and, on phones, "Log in" and the language and
 * design, which wider screens show in the header. Links that leave the app open in a new tab.
 */
import type { ReactNode } from 'react';
import {
  IconAccessible,
  IconBook,
  IconBrandGithub,
  IconCheck,
  IconExternalLink,
  IconFileText,
  IconHelp,
  IconHome,
  IconId,
  IconLogin2,
  IconMoon,
  IconReceiptRefund,
  IconSchool,
  IconShieldLock,
  IconSparkles,
  IconSun,
  IconTag,
  IconWorld,
} from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ActionIcon,
  Box,
  Menu,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
  VisuallyHidden,
} from '@mantine/core';
import type { LegalPageName } from '@/api';
import { LANGUAGE_NAMES, LANGUAGES, setLanguage, useLanguage, useTranslation } from '@/i18n';
import { REPOSITORY_URL } from '@/links';
import { EDITOR_PATH } from '../RedirectToEditor';
import type { EditorStatus } from './editorStatus';

const LEGAL_ICONS: Record<LegalPageName, ReactNode> = {
  imprint: <IconId size={16} />,
  privacy: <IconShieldLock size={16} />,
  terms: <IconFileText size={16} />,
  refund: <IconReceiptRefund size={16} />,
  accessibility: <IconAccessible size={16} />,
};

/** The website's pages for the language of the app (frontend/landing/site.ts). */
const WEBSITE = {
  en: { home: '/', guides: '/guides/', examples: '/examples/' },
  de: { home: '/de/', guides: '/de/anleitungen/', examples: '/de/beispiele/' },
} as const;

export interface HelpMenuProps {
  /** The editor, when it is on the screen: the guide opens there at once. */
  editor: EditorStatus | null;
  /** A visitor without an account: "Log in" (phones) and "Pricing". */
  visitor: boolean;
  /** The server sells plans (a pricing page). */
  pricing: boolean;
  legal: LegalPageName[];
  /**
   * Language and design in the menu: always (`true`), or only on phones (`'phone'`), where the
   * header has no room for them.
   */
  preferences: boolean | 'phone';
}

export function HelpMenu({ editor, visitor, pricing, legal, preferences }: HelpMenuProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const language = useLanguage();
  const site = WEBSITE[language === 'de' ? 'de' : 'en'];
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme('light', { getInitialValueInEffect: true });
  const nextScheme = scheme === 'dark' ? 'light' : 'dark';

  const showGuide = () => {
    if (editor) {
      editor.actions.showGuide();
    } else {
      navigate(EDITOR_PATH, { state: { showGuide: true } });
    }
  };
  const external = (href: string, icon: ReactNode, label: string) => (
    <Menu.Item
      component="a"
      href={href}
      target="_blank"
      rel="noopener"
      leftSection={icon}
      rightSection={<IconExternalLink size={14} aria-hidden />}
    >
      {label}
      <VisuallyHidden>{` ${t('nav.help.newTab')}`}</VisuallyHidden>
    </Menu.Item>
  );

  return (
    // Without Mantine's focus placeholder, which axe counts as a child a menu may not have.
    <Menu position="bottom-end" withinPortal withInitialFocusPlaceholder={false}>
      <Menu.Target>
        <Tooltip label={t('nav.help.label')}>
          <ActionIcon variant="subtle" color="gray" size="lg" aria-label={t('nav.help.label')}>
            <IconHelp size={20} stroke={1.6} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown miw={240} mah="calc(100dvh - 5rem)" style={{ overflowY: 'auto' }}>
        {visitor && (
          <Box hiddenFrom="sm">
            <Menu.Item component={Link} to="/login" leftSection={<IconLogin2 size={16} />}>
              {t('nav.logIn')}
            </Menu.Item>
            <Menu.Divider />
          </Box>
        )}
        <Menu.Item leftSection={<IconSchool size={16} />} onClick={showGuide}>
          {t('nav.help.guide')}
        </Menu.Item>
        {external(site.guides, <IconBook size={16} />, t('nav.help.guides'))}
        {external(site.examples, <IconSparkles size={16} />, t('nav.help.examples'))}
        {visitor && pricing && (
          <Menu.Item component={Link} to="/pricing" leftSection={<IconTag size={16} />}>
            {t('nav.help.pricing')}
          </Menu.Item>
        )}
        <Menu.Divider />
        {external(site.home, <IconHome size={16} />, t('nav.help.website'))}
        {external(REPOSITORY_URL, <IconBrandGithub size={16} />, t('nav.sourceCode'))}
        {preferences && (
          <Box hiddenFrom={preferences === 'phone' ? 'sm' : undefined}>
            <Menu.Divider />
            <Menu.Label>{t('nav.help.display')}</Menu.Label>
            {/* The languages as items of the menu, the current one with a check. */}
            {LANGUAGES.map((code) => (
              <Menu.Item
                key={code}
                aria-current={language === code ? true : undefined}
                lang={code}
                closeMenuOnClick={false}
                leftSection={language === code ? <IconCheck size={16} /> : <IconWorld size={16} />}
                onClick={() => void setLanguage(code)}
              >
                {LANGUAGE_NAMES[code]}
              </Menu.Item>
            ))}
            <Menu.Item
              closeMenuOnClick={false}
              leftSection={nextScheme === 'dark' ? <IconMoon size={16} /> : <IconSun size={16} />}
              onClick={() => setColorScheme(nextScheme)}
            >
              {t(`common.colorScheme.${nextScheme}`)}
            </Menu.Item>
          </Box>
        )}
        {legal.length > 0 && (
          <>
            <Menu.Divider />
            <Menu.Label>{t('nav.help.legal')}</Menu.Label>
            {/* Real links, so that they can be opened in a new tab and are found as links. */}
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
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}
