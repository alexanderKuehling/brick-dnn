import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Center, Loader, Stack } from '@mantine/core';
import { api, ApiError } from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { StatusGlyph } from '@/components/status';
import { useTranslation } from '@/i18n';
import { settingsPath } from '@/settings/sections';
import { AuthLayout } from './AuthLayout';
import { useLinkParams } from './linkParams';

type Result = { ok: true; email: string } | { ok: false; message: string; otherAccount: boolean };

/**
 * /verify-email#token=…: the link from the e-mail. Only the account the link was sent to can
 * confirm its address, so the page is shown after logging in (RequireAuth).
 */
export function VerifyEmailPage() {
  const { t } = useTranslation();
  const params = useLinkParams();
  const token = params.get('token') ?? '';
  const { user, logout } = useAuth();
  const [result, setResult] = useState<Result | null>(null);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) {
      return; // once, also in React's strict mode
    }
    sent.current = true;
    api.account
      .verifyEmail(token)
      .then((data) => setResult({ ok: true, email: data.email ?? '' }))
      .catch((err: unknown) => {
        const code =
          err instanceof ApiError ? (err.data as { code?: unknown } | null)?.code : undefined;
        setResult({
          ok: false,
          message: err instanceof Error ? err.message : t('auth.verify.failed'),
          otherAccount: code === 'other_account',
        });
      });
  }, [token]);

  let content: React.ReactNode;
  if (!result) {
    content = (
      <Center h={80}>
        <Loader size="sm" />
      </Center>
    );
  } else if (result.ok) {
    content = (
      <Stack>
        <Alert color="green" icon={<StatusGlyph kind="done" />} title={t('auth.verify.thanks')}>
          {result.email
            ? t('auth.verify.confirmedAddress', { email: result.email })
            : t('auth.verify.confirmed')}
        </Alert>
        <Button component={Link} to={settingsPath('profile')} fullWidth>
          {t('auth.verify.toAccount')}
        </Button>
      </Stack>
    );
  } else {
    content = (
      <Stack>
        <Alert
          color="red"
          icon={<StatusGlyph kind="failed" />}
          title={t('auth.verify.notConfirmed')}
        >
          {result.message}
        </Alert>
        {result.otherAccount ? (
          <Button variant="default" onClick={() => logout()} fullWidth>
            {t('auth.verify.logOutOf', {
              username: user?.username ?? t('auth.verify.thisAccount'),
            })}
          </Button>
        ) : (
          <Button component={Link} to={settingsPath('profile')} variant="default" fullWidth>
            {t('auth.verify.sendNew')}
          </Button>
        )}
      </Stack>
    );
  }

  return <AuthLayout title={t('auth.verify.title')}>{content}</AuthLayout>;
}
