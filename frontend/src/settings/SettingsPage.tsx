/**
 * /settings and /settings/<section> (wireframe 2.5, design concept 5.7): one page for the
 * account, the plan and the agents, on the settings template. Wider screens show the section
 * navigation on the left and the section on the right (/settings shows the first one); on
 * phones /settings is the list of the sections and each section a page of its own with
 * "‹ Settings". The old addresses /account, /tokens and /activity lead here.
 */
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { Button } from '@mantine/core';
import { ActivitySettings } from '@/activity/ActivitySettings';
import { api, type Account } from '@/api';
import { EmptyState, PageHeader, PageShell, RowSkeletons, usePhone } from '@/components/layout';
import { i18n, useTranslation } from '@/i18n';
import { LegalLinks } from '@/legal/LegalLinks';
import { DataSettings, DeleteSettings, ProfileSettings, SecuritySettings } from './AccountSettings';
import { AgentsSettings } from './AgentsSettings';
import { PlanSettings } from './PlanSettings';
import {
  ACCOUNT_SECTIONS,
  FIRST_SECTION,
  isSection,
  settingsPath,
  type SettingsSectionId,
} from './sections';
import { SettingsNav } from './SettingsNav';
import classes from './Settings.module.css';

interface AccountState {
  account: Account | null;
  error: string | null;
  setAccount: (account: Account) => void;
  retry: () => void;
}

/**
 * The own account, asked for once the first section that shows it opens, and kept while the
 * user moves between the sections.
 */
function useAccount(needed: boolean): AccountState {
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const loaded = account !== null;
  useEffect(() => {
    if (!needed || loaded) {
      return undefined;
    }
    let current = true;
    api.account
      .get()
      .then((result) => current && setAccount(result))
      .catch((err: Error) => current && setError(err.message));
    return () => {
      current = false;
    };
  }, [needed, loaded, attempt]);
  return {
    account,
    error,
    setAccount,
    retry: () => {
      setError(null);
      setAttempt((n) => n + 1);
    },
  };
}

function Section({ section, state }: { section: SettingsSectionId; state: AccountState }) {
  useTranslation();
  switch (section) {
    case 'plan':
      return <PlanSettings />;
    case 'agents':
      return <AgentsSettings />;
    case 'activity':
      return <ActivitySettings />;
    default:
      break;
  }
  const { account, error, setAccount, retry } = state;
  if (error) {
    return (
      <EmptyState
        art="error"
        withBorder
        title={i18n.t('settings.couldNotLoad')}
        text={error}
        action={
          <Button variant="default" onClick={retry}>
            {i18n.t('common.retry')}
          </Button>
        }
      />
    );
  }
  if (!account) {
    return <RowSkeletons label={i18n.t('common.loading')} rows={3} />;
  }
  switch (section) {
    case 'profile':
      return <ProfileSettings account={account} onAccount={setAccount} />;
    case 'security':
      return <SecuritySettings account={account} onAccount={setAccount} />;
    case 'data':
      return <DataSettings account={account} />;
    case 'delete':
      return <DeleteSettings account={account} />;
    default:
      return null;
  }
}

export function SettingsPage() {
  useTranslation();
  const { section: param } = useParams();
  const phone = usePhone();
  const known = param === undefined || isSection(param);
  const section = isSection(param) ? param : undefined;
  // Wider screens show the first section at /settings; phones the list of all of them.
  const shown = section ?? (phone ? undefined : FIRST_SECTION);
  const state = useAccount(shown !== undefined && ACCOUNT_SECTIONS.includes(shown));

  if (!known) {
    return <Navigate to={settingsPath()} replace />;
  }

  return (
    <PageShell template="settings">
      {phone ? (
        shown ? (
          <Section section={shown} state={state} />
        ) : (
          <>
            <PageHeader title={i18n.t('settings.title')} sentence={i18n.t('settings.sentence')} />
            <SettingsNav variant="list" />
          </>
        )
      ) : (
        <>
          <PageHeader title={i18n.t('settings.title')} />
          <div className={classes.layout}>
            <SettingsNav variant="side" current={shown} />
            <div className={classes.cards}>
              {shown && <Section section={shown} state={state} />}
            </div>
          </div>
        </>
      )}
      <div className={classes.legal}>
        <LegalLinks />
      </div>
    </PageShell>
  );
}

/**
 * The old addresses of the pages that are sections of the settings now (/account, /tokens,
 * /activity): bookmarks, links in e-mails and the return from the payment provider keep their
 * query and fragment.
 */
export function RedirectToSettings({ section }: { section?: SettingsSectionId }) {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: settingsPath(section), search, hash }} replace />;
}
