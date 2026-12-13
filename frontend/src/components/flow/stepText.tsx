/**
 * What a step says: its name, a short visible addition ("Epoch 4/30", "1 problem", "4",
 * "1 new") and the state as words for screen readers, which are part of the link's name
 * ("Training, running, epoch 4 of 30"; design concept 5.1).
 */
import { useTranslation } from '@/i18n';
import type { FlowStep } from './useFlowStatus';

export interface StepText {
  name: string;
  /** Shown after the name; null: nothing. */
  detail: string | null;
  /** The colour of the addition: errors and new results stand out. */
  tone: 'dimmed' | 'error' | 'accent';
  /** The state in words, read after the name. */
  spoken: string;
}

export function useStepText(): (step: FlowStep) => StepText {
  const { t } = useTranslation();
  return (step) => {
    const name = t(`nav.steps.${step.key}`);
    switch (step.key) {
      case 'network':
        if (step.state === 'blocked') {
          const problems = t('nav.steps.problems', { count: step.problems ?? 0 });
          return { name, detail: problems, tone: 'error', spoken: problems };
        }
        return {
          name,
          detail: null,
          tone: 'dimmed',
          spoken: step.state === 'done' ? t('nav.steps.valid') : t('nav.steps.open'),
        };
      case 'training':
        if (step.state === 'running') {
          const epoch = step.epoch;
          const word = step.queued ? t('nav.steps.queued') : t('nav.steps.running');
          const other = step.progressText ?? (step.queued ? word : null);
          return {
            name,
            detail: epoch ? t('nav.steps.epoch', epoch) : other,
            tone: 'dimmed',
            spoken: epoch
              ? `${word}, ${t('nav.steps.epochSpoken', epoch)}`
              : other && other !== word
                ? `${word}, ${other}`
                : word,
          };
        }
        break;
      case 'results': {
        const count = step.count ?? 0;
        const fresh = step.fresh ?? 0;
        if (fresh > 0) {
          const text = t('nav.steps.fresh', { count: fresh });
          return {
            name,
            detail: text,
            tone: 'accent',
            spoken: `${t('nav.steps.trainings', { count })}, ${text}`,
          };
        }
        // A visitor's results are the examples of the guest demo: "3 examples".
        const counted = step.examples
          ? t('guest.examples', { count })
          : t('nav.steps.trainings', { count });
        return {
          name,
          detail: count > 0 ? String(count) : null,
          tone: 'dimmed',
          spoken: count > 0 ? counted : t('nav.steps.open'),
        };
      }
      default:
        break;
    }
    return {
      name,
      detail: null,
      tone: 'dimmed',
      spoken: step.state === 'done' ? t('nav.steps.done') : t('nav.steps.open'),
    };
  };
}
