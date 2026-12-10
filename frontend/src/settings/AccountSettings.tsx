/**
 * The sections of the settings about the account itself: the profile (e-mail address, language
 * and theme), security (password, two-factor authentication), the account's data (what is
 * stored, the export) and deleting the account.
 */
import { useState, type ReactNode } from 'react';
import { IconDownload, IconTrash } from '@tabler/icons-react';
import { Button, List, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { DeleteDialog, EmailForm, PasswordForm, storedSummary } from '@/account/AccountForms';
import { TwoFactorSection } from '@/account/TwoFactorSection';
import { api, type Account } from '@/api';
import { downloadBlob } from '@/builder/download';
import { ColorSchemeSwitch } from '@/components/ColorSchemeSwitch';
import { SectionCard, type PageAction } from '@/components/layout';
import { i18n, useTranslation } from '@/i18n';
import { LanguageSwitch } from '@/i18n/LanguageSwitch';
import { useLegalInfo } from '@/legal/useLegalInfo';
import { formatBytes, formatDate } from '@/training/format';
import { sectionLabel } from './sections';
import { LeadCard, SettingsSection, useSettingsPhone } from './SettingsSection';
import classes from './AccountSettings.module.css';

interface AccountSectionProps {
  account: Account;
  onAccount: (account: Account) => void;
}

/** A setting in a row: its name and one sentence on the left, the control on the right. */
function SettingRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className={classes.row}>
      <div className={classes.rowText}>
        <Text size="sm" fw={550}>
          {label}
        </Text>
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      </div>
      <div className={classes.rowControl}>{children}</div>
    </div>
  );
}

/** "Signed up on 2 January 2026 · accepted the terms of use on …". */
function signedUp(account: Account): string {
  return i18n.t('ui.account.AccountPage.signedUp', {
    date_joined: formatDate(account.date_joined),
    value:
      account.terms_accepted_at &&
      i18n.t('ui.account.AccountPage.acceptedTheTermsOfUse', {
        terms_accepted_at: formatDate(account.terms_accepted_at),
      }),
  });
}

export function ProfileSettings({ account, onAccount }: AccountSectionProps) {
  useTranslation();
  return (
    <SettingsSection title={sectionLabel('profile')} sentence={signedUp(account)}>
      <LeadCard>
        <EmailForm account={account} onSaved={onAccount} />
      </LeadCard>
      <SectionCard
        title={i18n.t('settings.profile.appearance')}
        description={i18n.t('settings.profile.appearanceText')}
      >
        <div className={classes.rows}>
          <SettingRow
            label={i18n.t('settings.profile.language')}
            hint={i18n.t('settings.profile.languageHint')}
          >
            <LanguageSwitch size="sm" />
          </SettingRow>
          <SettingRow
            label={i18n.t('settings.profile.theme')}
            hint={i18n.t('settings.profile.themeHint')}
          >
            <ColorSchemeSwitch />
          </SettingRow>
        </div>
      </SectionCard>
    </SettingsSection>
  );
}

export function SecuritySettings({ account, onAccount }: AccountSectionProps) {
  useTranslation();
  return (
    <SettingsSection
      title={sectionLabel('security')}
      sentence={i18n.t('settings.security.sentence')}
    >
      <SectionCard title={i18n.t('ui.account.AccountPage.password')}>
        <PasswordForm />
      </SectionCard>
      <SectionCard title={i18n.t('ui.account.AccountPage.twoFactorAuthentication')}>
        <TwoFactorSection
          username={account.username}
          state={account.two_factor}
          onChange={(twoFactor) => onAccount({ ...account, two_factor: twoFactor })}
        />
      </SectionCard>
    </SettingsSection>
  );
}

/** What the server keeps for the account, how long, and a ZIP file of all of it. */
export function DataSettings({ account }: { account: Account }) {
  useTranslation();
  const legal = useLegalInfo();
  const [exporting, setExporting] = useState(false);
  const stored = storedSummary(account.stored);
  const uploadDays = legal?.retention.unused_uploads_days ?? 0;
  const accountDays = legal?.retention.inactive_accounts_days ?? 0;

  const exportData = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await api.account.exportData();
      downloadBlob(filename ?? 'brick-dnn-data.zip', blob);
    } catch (err) {
      notifications.show({
        color: 'red',
        title: i18n.t('ui.account.AccountPage.couldNotExportYourData'),
        message: (err as Error).message,
      });
    } finally {
      setExporting(false);
    }
  };
  const download: PageAction = {
    label: i18n.t('ui.account.AccountPage.downloadMyData'),
    icon: <IconDownload size={16} />,
    onClick: () => void exportData(),
    loading: exporting,
  };

  return (
    <SettingsSection
      title={sectionLabel('data')}
      sentence={i18n.t('settings.data.sentence')}
      primary={download}
    >
      <LeadCard>
        <Stack gap="sm">
          <Text size="sm">
            {stored.length > 0
              ? i18n.t('ui.account.AccountPage.besidesYourUsernameAndE')
              : i18n.t('ui.account.AccountPage.thisServerStoresYourUsername')}
          </Text>
          {stored.length > 0 && (
            <List size="sm" spacing={2}>
              {stored.map((line) => (
                <List.Item key={line}>{line}</List.Item>
              ))}
              {account.stored.upload_bytes > 0 && (
                <List.Item>
                  {i18n.t('ui.account.AccountPage.ofUploadedFiles', {
                    upload_bytes: formatBytes(account.stored.upload_bytes),
                  })}
                </List.Item>
              )}
            </List>
          )}
          {(uploadDays > 0 || accountDays > 0) && (
            <Text size="sm" c="dimmed">
              {uploadDays > 0 &&
                i18n.t('ui.account.AccountPage.uploadsAndFinishedTrainingsNobody', {
                  uploadDays,
                })}
              {accountDays > 0 &&
                i18n.t('ui.account.AccountPage.accountsNobodyHasLoggedIn', { accountDays })}
            </Text>
          )}
          <Text size="xs" c="dimmed">
            {i18n.t('ui.account.AccountPage.aZipFileWithYour')}
          </Text>
        </Stack>
      </LeadCard>
    </SettingsSection>
  );
}

/**
 * Deleting the account: a danger zone whose outline button opens the confirmation; the
 * deleting button itself is in that dialog (wireframe 4.1).
 */
export function DeleteSettings({ account }: { account: Account }) {
  useTranslation();
  const phone = useSettingsPhone();
  const [deleting, setDeleting] = useState(false);
  const button = (
    <Button
      color="red"
      variant="outline"
      size="sm"
      leftSection={<IconTrash size={16} />}
      onClick={() => setDeleting(true)}
    >
      {i18n.t('ui.account.AccountPage.deleteAccount2')}
    </Button>
  );
  return (
    <SettingsSection
      title={sectionLabel('delete')}
      sentence={i18n.t('ui.account.AccountPage.deleteYourAccountAndEverything')}
    >
      <LeadCard tone="danger" action={button}>
        <Stack gap="sm">
          <Text size="sm">{i18n.t('ui.account.AccountPage.thisDeletesYourAccountAnd')}</Text>
          <List size="sm" spacing={2}>
            <List.Item>{i18n.t('ui.account.AccountPage.yourNetworksWithTheirHistory')}</List.Item>
            <List.Item>
              {i18n.t('ui.account.AccountPage.yourImportedTablesDataPreparations')}
            </List.Item>
            <List.Item>{i18n.t('ui.account.AccountPage.yourCommentsApiTokensConnected')}</List.Item>
          </List>
          <Text size="sm" c="dimmed">
            {i18n.t('ui.account.AccountPage.networksOfOtherPeopleYou')}
          </Text>
          {phone && <div className={classes.phoneAction}>{button}</div>}
        </Stack>
      </LeadCard>
      {deleting && (
        <DeleteDialog account={account} opened={deleting} onClose={() => setDeleting(false)} />
      )}
    </SettingsSection>
  );
}
