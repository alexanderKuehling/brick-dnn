import { useTranslation } from '@/i18n';
import classes from './RouteFallback.module.css';

/**
 * While the chunk of a page loads (App.tsx, `lazyPage`): nothing at first, so a fast load does
 * not flash, and after a second the word "Loading…" (design concept 4.9: never a full-page
 * spinner). Screen readers hear it as a status.
 */
export function RouteFallback() {
  const { t } = useTranslation();
  return (
    <div className={classes.root} role="status">
      <span className={classes.text}>{t('common.loading')}</span>
    </div>
  );
}
