/**
 * The navigation of the settings (design concept 5.7): on wider screens a column next to the
 * section, without a box on the paper; on phones the first level of the page, a list of the
 * sections, each leading to a page of its own. Groups "Account" and "Agents", then the
 * account's data and deleting it after a line. Requests that wait for the user's approval show
 * as a number next to "Activity", where they are decided.
 */
import { IconChevronRight } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { usePendingCount } from '@/approvals/pending';
import { i18n, useTranslation } from '@/i18n';
import {
  SECTION_GROUPS,
  SECTION_ICONS,
  sectionLabel,
  settingsPath,
  type SettingsSectionId,
} from './sections';
import classes from './Settings.module.css';

export function SettingsNav({
  current,
  variant,
}: {
  /** The section shown now (none: the list of a phone). */
  current?: SettingsSectionId;
  variant: 'side' | 'list';
}) {
  useTranslation();
  const pending = usePendingCount();
  return (
    <nav
      aria-label={i18n.t('settings.nav.label')}
      className={variant === 'side' ? classes.side : classes.list}
    >
      {SECTION_GROUPS.map(({ group, sections }) => {
        const labelId = `settings-group-${group}`;
        const named = group !== 'data';
        return (
          <div key={group} className={classes.group} data-group={group}>
            {named && (
              <p id={labelId} className={classes.groupLabel}>
                {i18n.t(`settings.nav.${group}`)}
              </p>
            )}
            <ul className={classes.entries} aria-labelledby={named ? labelId : undefined}>
              {sections.map((section) => {
                const Icon = SECTION_ICONS[section];
                const waiting = section === 'activity' && pending > 0;
                return (
                  <li key={section}>
                    <Link
                      to={settingsPath(section)}
                      className={classes.entry}
                      aria-current={section === current ? 'page' : undefined}
                      data-danger={section === 'delete' || undefined}
                    >
                      <Icon
                        size={variant === 'list' ? 18 : 16}
                        stroke={1.75}
                        className={classes.icon}
                        aria-hidden
                      />
                      <span className={classes.label}>{sectionLabel(section)}</span>
                      {waiting && (
                        <span className={classes.count}>
                          {i18n.t('nav.waiting', { count: pending })}
                        </span>
                      )}
                      {variant === 'list' && (
                        <IconChevronRight size={16} className={classes.chevron} aria-hidden />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}
