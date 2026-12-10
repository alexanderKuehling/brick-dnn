/**
 * The forms of the own account, for the settings (src/settings): the e-mail address and whether
 * it is confirmed, the password, and deleting the account; and what the server keeps for it.
 */
import { useEffect, useRef, useState } from 'react';
import { IconTrash } from '@tabler/icons-react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Button,
  Group,
  List,
  Modal,
  PasswordInput,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { api, setTokens, type Account } from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { StatusGlyph, StatusLabel } from '@/components/status';
import { currentLocale, i18n, useTranslation } from '@/i18n';
import { formatDate } from '@/training/format';
import { fieldError } from './fieldError';

type Stored =
  | 'storedNetworks'
  | 'storedSharedNetworks'
  | 'storedComments'
  | 'storedImportedTables'
  | 'storedDataPreparations'
  | 'storedTrainingDatasets'
  | 'storedTrainingRuns'
  | 'storedApiTokens'
  | 'storedConnectedApps'
  | 'storedActivityEntries';

function plural(count: number, what: Stored): string {
  return i18n.t(`ui.account.AccountPage.${what}`, {
    count,
    n: count.toLocaleString(currentLocale()),
  });
}

/** "3 networks, 2 comments, 1 dataset …": what the server keeps for the account. */
export function storedSummary(stored: Account['stored']): string[] {
  const lines = [
    stored.projects > 0 && plural(stored.projects, 'storedNetworks'),
    stored.memberships > 0 && plural(stored.memberships, 'storedSharedNetworks'),
    stored.comments > 0 && plural(stored.comments, 'storedComments'),
    stored.data_sources > 0 && plural(stored.data_sources, 'storedImportedTables'),
    stored.data_preps > 0 && plural(stored.data_preps, 'storedDataPreparations'),
    stored.datasets > 0 && plural(stored.datasets, 'storedTrainingDatasets'),
    stored.training_runs > 0 && plural(stored.training_runs, 'storedTrainingRuns'),
    stored.api_tokens > 0 && plural(stored.api_tokens, 'storedApiTokens'),
    stored.connected_apps > 0 && plural(stored.connected_apps, 'storedConnectedApps'),
    stored.agent_actions > 0 && plural(stored.agent_actions, 'storedActivityEntries'),
  ];
  return lines.filter((line): line is string => Boolean(line));
}

/** Whether the address is confirmed, and sending the link again. */
function EmailStatus({ account }: { account: Account }) {
  useTranslation();
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  if (!account.email || !account.email_sending) {
    return null;
  }
  if (account.email_verified) {
    return (
      <Group gap={6}>
        <StatusLabel kind="done">{i18n.t('ui.account.AccountPage.confirmed')}</StatusLabel>
        {account.email_verified_at && (
          <Text size="xs" c="dimmed">
            {formatDate(account.email_verified_at)}
          </Text>
        )}
      </Group>
    );
  }

  const resend = async () => {
    setBusy(true);
    try {
      const { detail } = await api.account.resendVerification();
      setSent(true);
      notifications.show({ color: 'green', message: detail });
    } catch (err) {
      notifications.show({
        color: 'red',
        title: i18n.t('ui.account.AccountPage.couldNotSendTheLink'),
        message: (err as Error).message,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Alert
      color="yellow"
      icon={<StatusGlyph kind="warning" />}
      title={i18n.t('ui.account.AccountPage.notConfirmedYet')}
    >
      <Stack gap="xs">
        <Text size="sm">
          {account.password_reset_available
            ? i18n.t('ui.account.AccountPage.openTheLinkWeSent')
            : i18n.t('ui.account.AccountPage.openTheLinkWeSent2')}
        </Text>
        <Group>
          <Button size="xs" variant="light" color="yellow" loading={busy} onClick={resend}>
            {sent
              ? i18n.t('ui.account.AccountPage.sendTheLinkAgain')
              : i18n.t('ui.account.AccountPage.sendMeANewLink')}
          </Button>
        </Group>
      </Stack>
    </Alert>
  );
}

export function EmailForm({
  account,
  onSaved,
}: {
  account: Account;
  onSaved: (a: Account) => void;
}) {
  useTranslation();
  const [email, setEmail] = useState(account.email);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = email.trim() !== account.email;

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const updated = await api.account.changeEmail(email.trim());
      onSaved(updated);
      setEmail(updated.email);
      notifications.show({
        color: 'green',
        message: updated.email_sending
          ? i18n.t('ui.account.AccountPage.yourEMailAddressWas', { email: updated.email })
          : i18n.t('ui.account.AccountPage.yourEMailAddressWas2'),
      });
    } catch (err) {
      setError(fieldError(err, 'email') ?? (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save}>
      <Stack gap="sm">
        {!account.email && (
          <Alert color="yellow" icon={<StatusGlyph kind="warning" />}>
            {i18n.t('ui.account.AccountPage.yourAccountHasNoE')}
            {account.email_sending && i18n.t('ui.account.AccountPage.andYouCanResetA')}.
          </Alert>
        )}
        <TextInput
          label={i18n.t('ui.account.AccountPage.username')}
          value={account.username}
          readOnly
          description={i18n.t('ui.account.AccountPage.usernamesCannotBeChanged')}
        />
        <TextInput
          label={i18n.t('ui.account.AccountPage.eMailAddress')}
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.currentTarget.value)}
          error={error}
        />
        {!changed && <EmailStatus account={account} />}
        <Group justify="flex-end">
          <Button type="submit" loading={busy} disabled={!changed}>
            {i18n.t('ui.account.AccountPage.saveEMailAddress')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function PasswordForm() {
  useTranslation();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<{ current?: string; next?: string; other?: string }>({});
  const [busy, setBusy] = useState(false);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      // The other sessions end; this one goes on with the new tokens.
      setTokens(await api.account.changePassword(current, next));
      setCurrent('');
      setNext('');
      notifications.show({
        color: 'green',
        message: i18n.t('ui.account.AccountPage.yourPasswordWasChangedYou'),
      });
    } catch (err) {
      const fields = {
        current: fieldError(err, 'current_password') ?? undefined,
        next: fieldError(err, 'new_password') ?? undefined,
      };
      setErrors(
        fields.current || fields.next ? fields : { other: (err as Error).message ?? 'Failed.' }
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save}>
      <Stack gap="sm">
        {errors.other && (
          <Alert color="red" icon={<StatusGlyph kind="failed" />}>
            {errors.other}
          </Alert>
        )}
        <PasswordInput
          label={i18n.t('ui.account.AccountPage.currentPassword')}
          autoComplete="current-password"
          required
          value={current}
          onChange={(e) => setCurrent(e.currentTarget.value)}
          error={errors.current}
        />
        <PasswordInput
          label={i18n.t('ui.account.AccountPage.newPassword')}
          description={i18n.t('ui.account.AccountPage.atLeast8CharactersNot')}
          autoComplete="new-password"
          required
          value={next}
          onChange={(e) => setNext(e.currentTarget.value)}
          error={errors.next}
        />
        <Group justify="space-between" align="center" gap="sm">
          <Text size="xs" c="dimmed" style={{ flex: '1 1 12rem' }}>
            {i18n.t('ui.account.AccountPage.youStayLoggedInHere')}
          </Text>
          <Button type="submit" loading={busy} disabled={!current || !next}>
            {i18n.t('ui.account.AccountPage.changePassword')}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function DeleteDialog({
  account,
  opened,
  onClose,
}: {
  account: Account;
  opened: boolean;
  onClose: () => void;
}) {
  useTranslation();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [errors, setErrors] = useState<{ password?: string; username?: string; other?: string }>(
    {}
  );
  const [busy, setBusy] = useState(false);
  const confirmed = username === account.username && password !== '';
  const deleted = useRef(false);

  // Forget the login only once this page is gone: logged out on the settings, the login page
  // would be shown instead of the home page.
  useEffect(
    () => () => {
      if (deleted.current) {
        logout(false); // the server ended every login already
      }
    },
    [logout]
  );

  const remove = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!confirmed) {
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      await api.account.remove(password, username);
    } catch (err) {
      const fields = {
        password: fieldError(err, 'password') ?? undefined,
        username: fieldError(err, 'username') ?? undefined,
      };
      setErrors(fields.password || fields.username ? fields : { other: (err as Error).message });
      setBusy(false);
      return;
    }
    deleted.current = true;
    notifications.show({
      color: 'green',
      title: i18n.t('ui.account.AccountPage.yourAccountWasDeleted'),
      message: i18n.t('ui.account.AccountPage.everythingYouStoredOnThis'),
    });
    navigate('/', { replace: true });
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={i18n.t('ui.account.AccountPage.deleteYourAccount')}
      closeOnClickOutside={!busy}
    >
      <form onSubmit={remove}>
        <Stack gap="sm">
          <Text size="sm">{i18n.t('ui.account.AccountPage.thisDeletesYourAccountAnd')}</Text>
          <List size="sm" spacing={4}>
            <List.Item>{i18n.t('ui.account.AccountPage.yourNetworksWithTheirHistory')}</List.Item>
            <List.Item>
              {i18n.t('ui.account.AccountPage.yourImportedTablesDataPreparations')}
            </List.Item>
            <List.Item>{i18n.t('ui.account.AccountPage.yourCommentsApiTokensConnected')}</List.Item>
          </List>
          <Text size="sm">{i18n.t('ui.account.AccountPage.networksOfOtherPeopleYou')}</Text>
          {errors.other && (
            <Alert color="red" icon={<StatusGlyph kind="failed" />}>
              {errors.other}
            </Alert>
          )}
          <PasswordInput
            label={i18n.t('ui.account.AccountPage.yourPassword')}
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
            error={errors.password}
            data-autofocus
          />
          <TextInput
            label={i18n.t('ui.account.AccountPage.typeYourUsernameToConfirm', {
              username: account.username,
            })}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={username}
            onChange={(e) => setUsername(e.currentTarget.value)}
            error={errors.username}
          />
          <Group justify="flex-end" gap="sm">
            <Button variant="default" onClick={onClose} disabled={busy}>
              {i18n.t('ui.account.AccountPage.cancel')}
            </Button>
            <Button
              type="submit"
              color="red"
              loading={busy}
              disabled={!confirmed}
              leftSection={<IconTrash size={16} />}
            >
              {i18n.t('ui.account.AccountPage.deleteMyAccount')}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
