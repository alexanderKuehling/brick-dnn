/**
 * The actions of a view in one row (wireframe 2.2 and 4.1, design concept 5.2): the primary
 * action first and filled, the secondary ones as default buttons, everything else (and anything
 * destructive) in ⋯ at the end of the row. There is one primary action per view.
 *
 * On phones the primary action fills the bar's width; next to it stand at most two icon
 * buttons: the first secondary action that has an icon, and ⋯ with the others. `sticky`: there
 * the bar floats above the bottom edge of the screen (a raised card, `--app-float` from the
 * edges, clear of the home indicator), and PageShell keeps room for it below the page's
 * content. On wider screens a sticky bar is an ordinary row in the page.
 */
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { IconDots } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ActionIcon, Button, Menu, Tooltip, type ButtonProps } from '@mantine/core';
import { i18n } from '@/i18n';
import { usePhone } from './usePhone';
import classes from './ActionBar.module.css';

/** An action of a page: a button, an icon button or an item of ⋯, wherever there is room. */
export interface PageAction {
  /** What it does, verb first ("Start training"); also the name of its icon button. */
  label: string;
  /** A 16 px icon (Tabler); icon buttons need one. */
  icon?: ReactNode;
  onClick?: () => void;
  /** A page of the app: the action is a link. */
  to?: string;
  /** Any other address (a download, a guide): the action is a link. */
  href?: string;
  disabled?: boolean;
  loading?: boolean;
  /** Destructive (deleting): red. Only for ⋯ (`more`), never next to downloads. */
  danger?: boolean;
  /** For an action that shows or hides a panel: whether it is open, and the panel's id. */
  expanded?: boolean;
  controls?: string;
}

/**
 * Link or button, and the ARIA state of an action, for Button, ActionIcon and Menu.Item (their
 * polymorphic props, which TypeScript cannot check as a union of components).
 */
function actionProps(action: PageAction): Record<string, unknown> {
  const link = action.to
    ? { component: Link, to: action.to }
    : action.href
      ? { component: 'a' as const, href: action.href }
      : { onClick: action.onClick };
  return {
    ...link,
    disabled: action.disabled,
    'aria-expanded': action.expanded,
    'aria-controls': action.controls,
  };
}

export interface ActionButtonProps extends Omit<ButtonProps, 'children' | 'leftSection'> {
  action: PageAction;
}

/** An action as a button with its icon and label. */
export function ActionButton({ action, ...others }: ActionButtonProps) {
  return (
    <Button
      {...others}
      {...actionProps(action)}
      leftSection={action.icon}
      loading={action.loading}
      color={action.danger ? 'red' : others.color}
    >
      {action.label}
    </Button>
  );
}

/** An action as an icon button, named by its label (also in its tooltip). */
function ActionIconButton({ action }: { action: PageAction }) {
  return (
    <Tooltip label={action.label}>
      <ActionIcon
        variant="default"
        size="input-md"
        aria-label={action.label}
        loading={action.loading}
        {...actionProps(action)}
      >
        {action.icon}
      </ActionIcon>
    </Tooltip>
  );
}

/** ⋯ with the actions that have no room of their own. */
function MoreMenu({ actions, up }: { actions: PageAction[]; up: boolean }) {
  useTranslation();
  const label = i18n.t('common.moreActions');
  return (
    // Without Mantine's focus placeholder, which axe counts as a child a menu may not have; the
    // first item gets the focus instead.
    <Menu position={up ? 'top-end' : 'bottom-end'} withInitialFocusPlaceholder={false}>
      <Menu.Target>
        <Tooltip label={label}>
          <ActionIcon size="input-md" aria-label={label} className={classes.more}>
            <IconDots size={18} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        {actions.map((action) => (
          <Menu.Item
            key={action.label}
            leftSection={action.icon}
            className={action.danger ? classes.danger : undefined}
            {...actionProps(action)}
          >
            {action.label}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}

/**
 * On a phone: which secondary actions keep an icon button next to the primary one, and what
 * goes into ⋯. Two places at most: both for icon buttons when that holds every action, else
 * one icon button and ⋯.
 */
export function phoneActions(
  secondary: PageAction[],
  more: PageAction[]
): { icons: PageAction[]; menu: PageAction[] } {
  if (more.length === 0 && secondary.length <= 2 && secondary.every((action) => action.icon)) {
    return { icons: secondary, menu: [] };
  }
  const icons = secondary.filter((action) => action.icon).slice(0, 1);
  return {
    icons,
    menu: [...secondary.filter((action) => !icons.includes(action)), ...more],
  };
}

export interface ActionBarProps extends Omit<ComponentPropsWithoutRef<'div'>, 'children'> {
  /**
   * The one primary action of the view: filled, first. A view without one (a training that is
   * still running) has only secondary actions and ⋯.
   */
  primary?: PageAction;
  /** Further actions as default buttons, in this order. */
  secondary?: PageAction[];
  /** Actions in ⋯: rarer ones, and destructive ones (with `danger`). */
  more?: PageAction[];
  /** On phones: float above the bottom edge of the screen. */
  sticky?: boolean;
}

export function ActionBar({
  primary,
  secondary = [],
  more = [],
  sticky = false,
  className,
  ...others
}: ActionBarProps) {
  const phone = usePhone();
  // On a phone without a primary action the first secondary one takes its place, with its text.
  const lead = !primary && phone ? secondary[0] : undefined;
  const rest = lead ? secondary.slice(1) : secondary;
  const { icons, menu } = phone ? phoneActions(rest, more) : { icons: [], menu: more };
  const buttons = phone ? [] : secondary;
  return (
    <div
      {...others}
      role={others['aria-label'] || others['aria-labelledby'] ? 'group' : undefined}
      className={className ? `${classes.root} ${className}` : classes.root}
      data-action-bar={sticky ? 'sticky' : 'inline'}
    >
      {primary && <ActionButton action={primary} size="md" className={classes.primary} />}
      {lead && (
        <ActionButton action={lead} size="md" variant="default" className={classes.primary} />
      )}
      {buttons.map((action) => (
        <ActionButton key={action.label} action={action} size="md" variant="default" />
      ))}
      {icons.map((action) => (
        <ActionIconButton key={action.label} action={action} />
      ))}
      {menu.length > 0 && <MoreMenu actions={menu} up={sticky && phone} />}
    </div>
  );
}
