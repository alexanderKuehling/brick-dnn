/**
 * A section of the settings page (wireframe 2.5, design concept 5.7). On wider screens the page
 * is titled "Settings" and the section's lead card carries its name, its sentence and its one
 * primary action in the head; further cards follow with names of their own. On phones each
 * section is a page of its own: "‹ Settings" above its name as the page's title and the sentence
 * below it, the primary action in the floating action bar, and the lead card without a head.
 */
import { createContext, useContext, type ReactNode } from 'react';
import {
  ActionButton,
  PageHeader,
  SectionCard,
  usePhone,
  type PageAction,
  type SectionCardProps,
} from '@/components/layout';
import { i18n, useTranslation } from '@/i18n';
import { settingsPath } from './sections';
import classes from './Settings.module.css';

interface SectionHead {
  title: string;
  sentence?: ReactNode;
  primary?: PageAction;
  phone: boolean;
}

const SectionContext = createContext<SectionHead>({ title: '', phone: false });

/** Whether the settings show their phone layout (sections as pages of their own). */
export function useSettingsPhone(): boolean {
  return useContext(SectionContext).phone;
}

export function SettingsSection({
  title,
  sentence,
  primary,
  children,
}: {
  /** The section's name: the page's title on phones, the lead card's elsewhere. */
  title: string;
  /** One sentence on what the section is for. */
  sentence?: ReactNode;
  /** The section's one primary action (filled). */
  primary?: PageAction;
  children: ReactNode;
}) {
  useTranslation();
  const phone = usePhone();
  return (
    <SectionContext.Provider value={{ title, sentence, primary, phone }}>
      {phone && (
        <PageHeader
          back={{ label: i18n.t('settings.title'), to: settingsPath() }}
          title={title}
          sentence={sentence}
          primary={primary}
        />
      )}
      <div className={classes.cards}>{children}</div>
    </SectionContext.Provider>
  );
}

/**
 * The first card of a section: its head is the section's (name, sentence, primary action),
 * except on phones, where the page's head says all of it already. `action` replaces the
 * primary action in the head (a danger zone's outline button).
 */
export function LeadCard({
  action,
  ...others
}: Omit<SectionCardProps, 'title' | 'description'> & { action?: ReactNode }) {
  const { title, sentence, primary, phone } = useContext(SectionContext);
  if (phone) {
    return <SectionCard {...others} />;
  }
  return (
    <SectionCard
      {...others}
      title={title}
      description={sentence}
      action={action ?? (primary && <ActionButton action={primary} size="sm" />)}
    />
  );
}
