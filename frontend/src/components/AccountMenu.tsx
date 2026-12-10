/**
 * The account menu in the header (wireframe 1.3, design concept 4.10): the name and the plan,
 * this month's compute as a thin meter (to Settings › Plan & usage), "Compare plans" where the
 * server sells plans (design concept 15.7), then Settings, API & agents and Agent activity (with
 * the requests that wait for approval, as a number in the accent's text colour), the language
 * and the colour scheme, and Log out. Every page in it is a real link, so that it opens in a
 * new tab too.
 */
import { useState } from 'react';
import {
  IconActivity,
  IconChevronDown,
  IconGauge,
  IconKey,
  IconLogout,
  IconSettings,
  IconTag,
} from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Avatar,
  Box,
  Button,
  createScopedKeydownHandler,
  Group,
  Indicator,
  Menu,
  Progress,
  Text,
  UnstyledButton,
  useMantineColorScheme,
  VisuallyHidden,
  type MantineColorScheme,
} from '@mantine/core';
import { api } from '@/api';
import { usePendingApprovals } from '@/approvals/pending';
import { useAuth } from '@/auth/AuthContext';
import { useBillingInfo } from '@/billing/useBillingInfo';
import { relativeTime } from '@/collab/time';
import {
  LANGUAGE_NAMES,
  LANGUAGES,
  setLanguage,
  useLanguage,
  useTranslation,
  type Language,
} from '@/i18n';
import { settingsPath } from '@/settings/sections';
import { usageColor, usagePercent } from '@/usage/format';
import { computeText } from '@/usage/UsageIndicator';
import { useUsage } from '@/usage/useUsage';
import { COLOR_SCHEMES, colorSchemeLabel } from './ColorSchemeSwitch';
import classes from './AccountMenu.module.css';

/** Arrow keys move between these choices and the menu's items, as between items. */
const moveInMenu = createScopedKeydownHandler({
  siblingSelector: '[data-menu-item]:not([data-disabled])',
  parentSelector: '[data-menu-dropdown]',
  activateOnFocus: false,
  loop: true,
  orientation: 'vertical',
});

/**
 * A choice in the menu ("Language EN | DE"): a group of radio items that keep the menu open,
 * reached with the arrow keys like the other items.
 */
function MenuChoice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  /** `title`: the whole name of a short label ("Deutsch" for "DE"); `lang` its language. */
  options: { value: T; label: string; title?: string; lang?: string }[];
  onChange: (value: T) => void;
}) {
  const labelId = `account-menu-${label.toLowerCase().replace(/\W+/g, '-')}`;
  return (
    <div role="group" aria-labelledby={labelId} className={classes.choice}>
      <span id={labelId} className={classes.choiceLabel}>
        {label}
      </span>
      <div className={classes.choiceOptions}>
        {options.map((option) => (
          <UnstyledButton
            key={option.value}
            role="menuitemradio"
            aria-checked={option.value === value}
            tabIndex={-1}
            data-menu-item
            lang={option.lang}
            title={option.title}
            className={classes.option}
            onClick={() => onChange(option.value)}
            onKeyDown={moveInMenu}
          >
            {option.label}
          </UnstyledButton>
        ))}
      </div>
    </div>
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

export function AccountMenu() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const language = useLanguage();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  // Only a server that sells plans has plans to compare.
  const selling = Boolean(useBillingInfo());
  // Requests of agents that wait for the user's approval (a badge on the account menu).
  const pending = usePendingApprovals(Boolean(user));
  // When an agent last did something: asked for when the account menu opens.
  const [latestActivity, setLatestActivity] = useState<string | null>(null);
  // The plan and this month's compute, asked for when the account menu opens the first
  // time (and again when the tab gets the focus back).
  const [menuSeen, setMenuSeen] = useState(false);
  const { usage } = useUsage(Boolean(user) && menuSeen);
  if (!user) {
    return null;
  }

  const compute = usage && !usage.unlimited ? usage.compute : null;
  const used = compute && compute.limit !== null ? computeText(compute.used, compute.limit) : null;
  const percent = compute && compute.limit !== null ? usagePercent(compute.used, compute.limit) : 0;
  const plan =
    usage?.plan && usage.plan.key !== 'default' && !usage.unlimited ? usage.plan.name : null;
  const planUsage = !used
    ? null
    : plan
      ? t('plans.usage.menu', { plan, usage: used })
      : t('plans.usage.menuNoPlan', { usage: used });
  const checkActivity = () => {
    setMenuSeen(true);
    api.agentActivity
      .summary()
      .then((summary) => setLatestActivity(summary.latest_at))
      .catch(() => undefined); // Then the menu shows no time.
  };

  return (
    <Menu
      position="bottom-end"
      withinPortal
      onOpen={checkActivity}
      withInitialFocusPlaceholder={false}
    >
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
            <VisuallyHidden>{t('nav.userWaiting', { user: '', count: pending })}</VisuallyHidden>
          )}
        </Button>
      </Menu.Target>
      <Menu.Dropdown className={classes.dropdown}>
        {/* Who is logged in, and on which plan. */}
        <div className={classes.who}>
          <Text span fw={600} size="sm" className={classes.name}>
            {user.username}
          </Text>
          {plan && (
            <Text span size="sm" c="dimmed">
              {' · '}
              {t('ui.usage.UsageSection.plan', { name: plan })}
            </Text>
          )}
        </div>
        {planUsage && used && (
          <Menu.Item
            component={Link}
            to={settingsPath('plan')}
            leftSection={<IconGauge size={16} />}
            aria-label={`${t('plans.usage.menuLabel')}: ${planUsage}`}
            data-testid="menu-plan-usage"
            className={classes.usage}
          >
            <span className={classes.usageText}>{used}</span>
            <Progress
              value={percent}
              color={usageColor(percent)}
              size={4}
              className={classes.meter}
              aria-hidden
            />
          </Menu.Item>
        )}
        {selling && !usage?.unlimited && (
          <Menu.Item component={Link} to="/pricing" leftSection={<IconTag size={16} />}>
            {t('settings.menu.comparePlans')}
          </Menu.Item>
        )}
        <Menu.Divider />
        <Menu.Item component={Link} to={settingsPath()} leftSection={<IconSettings size={16} />}>
          {t('settings.menu.settings')}
        </Menu.Item>
        <Menu.Item component={Link} to={settingsPath('agents')} leftSection={<IconKey size={16} />}>
          {t('settings.menu.agents')}
        </Menu.Item>
        <Menu.Item
          component={Link}
          to={settingsPath('activity')}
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
        >
          {t('nav.agentActivity')}
        </Menu.Item>
        <Menu.Divider />
        <MenuChoice<Language>
          label={t('common.language.label')}
          value={language}
          options={LANGUAGES.map((code) => ({
            value: code,
            label: code.toUpperCase(),
            title: LANGUAGE_NAMES[code],
            lang: code,
          }))}
          onChange={(code) => void setLanguage(code)}
        />
        <MenuChoice<MantineColorScheme>
          label={t('settings.menu.theme')}
          value={colorScheme}
          options={COLOR_SCHEMES.map((scheme) => ({
            value: scheme,
            label: colorSchemeLabel(scheme),
          }))}
          onChange={setColorScheme}
        />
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
  );
}
