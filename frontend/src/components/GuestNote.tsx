/**
 * The note of the guest demo (docs/design/wireframe.md 1.5): visitors without an account look
 * at examples, and an account lets them upload their own data, train and keep their results.
 * A note (wireframe 4.7): the sign "info", a key word, one sentence and one underlined link,
 * which leads to signing up and back to this page.
 */
import { Link, useLocation } from 'react-router-dom';
import { Alert, Anchor, type AlertProps } from '@mantine/core';
import { useTranslation } from '@/i18n';
import { EDITOR_PATH } from './RedirectToEditor';
import { StatusGlyph } from './status';

export function GuestNote({
  withLink = true,
  ...props
}: Omit<AlertProps, 'title' | 'children' | 'icon'> & {
  /** False where the view has its own way to an account (the training panel's footer). */
  withLink?: boolean;
}) {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  return (
    <Alert icon={<StatusGlyph kind="info" />} title={t('guest.note.title')} {...props}>
      {t('guest.note.text')}
      {withLink && (
        <>
          {' '}
          <Anchor component={Link} to="/register" state={{ from: `${pathname}${search}` }} inherit>
            {t('guest.note.action')}
          </Anchor>
        </>
      )}
    </Alert>
  );
}

/** Where "Sign in to train" leads: the login, then the editor with the training panel open
 * (the network on the canvas stays, it is the working copy in the browser). */
export const SIGN_IN_TO_TRAIN = {
  to: '/login',
  state: { from: EDITOR_PATH, returnState: { openTraining: true } },
} as const;
