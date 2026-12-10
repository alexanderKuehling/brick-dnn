/**
 * The sections of the settings page (wireframe 2.5, design concept 5.7), each with an address
 * of its own: /settings/<id>. The navigation groups them: the account, the agents, and the
 * account's data with deleting it after a line.
 */
import {
  IconActivity,
  IconCreditCard,
  IconDatabase,
  IconKey,
  IconShieldLock,
  IconTrash,
  IconUser,
  type Icon,
} from '@tabler/icons-react';
import { i18n } from '@/i18n';

export const SETTINGS_PATH = '/settings';

export const SECTIONS = [
  'profile',
  'security',
  'plan',
  'agents',
  'activity',
  'data',
  'delete',
] as const;

export type SettingsSectionId = (typeof SECTIONS)[number];

/** What /settings shows on wider screens; phones list the sections there instead. */
export const FIRST_SECTION: SettingsSectionId = 'profile';

export type SectionGroup = 'account' | 'agents' | 'data';

export const SECTION_GROUPS: { group: SectionGroup; sections: SettingsSectionId[] }[] = [
  { group: 'account', sections: ['profile', 'security', 'plan'] },
  { group: 'agents', sections: ['agents', 'activity'] },
  { group: 'data', sections: ['data', 'delete'] },
];

export const SECTION_ICONS: Record<SettingsSectionId, Icon> = {
  profile: IconUser,
  security: IconShieldLock,
  plan: IconCreditCard,
  agents: IconKey,
  activity: IconActivity,
  data: IconDatabase,
  delete: IconTrash,
};

/** The sections that show the account itself (they share one request for it). */
export const ACCOUNT_SECTIONS: readonly SettingsSectionId[] = [
  'profile',
  'security',
  'data',
  'delete',
];

export function isSection(value: string | undefined): value is SettingsSectionId {
  return (SECTIONS as readonly string[]).includes(value ?? '');
}

/** "/settings/plan"; "/settings" without a section. */
export function settingsPath(section?: SettingsSectionId): string {
  return section ? `${SETTINGS_PATH}/${section}` : SETTINGS_PATH;
}

/** The name of a section, as the navigation and the window title say it. */
export function sectionLabel(section: SettingsSectionId): string {
  return i18n.t(`settings.sections.${section}`);
}
