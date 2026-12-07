import { InfoHint } from '@/components/InfoHint';
import { i18n, useTranslation } from '@/i18n';

/**
 * An (i) beside a CPU time that explains why it grows faster than the clock: it counts every
 * processor core a training uses ("on 4 cores, a minute of training is up to 4 CPU minutes").
 */
export function CoresHint({ cores }: { cores: number }) {
  useTranslation();
  return (
    <span style={{ display: 'inline-block', verticalAlign: 'middle', lineHeight: 0 }}>
      <InfoHint topic={i18n.t('plans.cores.topic')}>
        {i18n.t('plans.cores.explain', { count: cores })}
      </InfoHint>
    </span>
  );
}
