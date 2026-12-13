/**
 * The pieces of the training setup as a wizard (docs/design/wireframe.md 2.4, design concept
 * 5.6): the stepper with the app's signs (Data · Settings · Review & start), a folding row with
 * its current choice on the right ("Advanced  Adam · Cross entropy"), the line of costs in the
 * fixed footer and the footer itself.
 */
import { Fragment, useId, useState, type ReactNode } from 'react';
import { IconChevronRight } from '@tabler/icons-react';
import { Text, VisuallyHidden } from '@mantine/core';
import flow from '@/components/flow/Flow.module.css';
import { StatusGlyph } from '@/components/status';
import { useTranslation } from '@/i18n';
import { formatCpu } from '@/usage/format';
import type { CostEstimateState } from '@/usage/useCostEstimate';
import classes from './Wizard.module.css';

export const WIZARD_STEPS = ['data', 'settings', 'review'] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

/**
 * Three points in the signs of the step bar (concept 4.4): the number in a ring while a step
 * is open, a filled dot with the number where the user is, a ring with a check once it is done;
 * the hairlines between them fill in the colour of success. Each step is a button: back to one
 * that is done, forward as far as the steps before allow.
 */
export function WizardStepper({
  step,
  done,
  reachable,
  onStep,
}: {
  step: WizardStep;
  /** The step is complete (its sign is a check unless the user is on it). */
  done: (step: WizardStep) => boolean;
  /** The step can be opened from here. */
  reachable: (step: WizardStep) => boolean;
  onStep: (step: WizardStep) => void;
}) {
  const { t } = useTranslation();
  const current = WIZARD_STEPS.indexOf(step);
  return (
    <nav aria-label={t('training.wizard.stepsLabel')} className={classes.stepperNav}>
      <ol className={classes.stepper}>
        {WIZARD_STEPS.map((key, index) => {
          const here = key === step;
          const complete = done(key);
          return (
            <Fragment key={key}>
              {index > 0 && (
                <li
                  className={classes.line}
                  data-filled={done(WIZARD_STEPS[index - 1]) && index <= current ? '' : undefined}
                  aria-hidden
                />
              )}
              <li className={classes.stepItem}>
                <button
                  type="button"
                  className={classes.step}
                  aria-current={here ? 'step' : undefined}
                  data-here={here || undefined}
                  disabled={!here && !reachable(key)}
                  onClick={() => onStep(key)}
                >
                  {complete && !here ? (
                    <StatusGlyph kind="done" size={18} />
                  ) : (
                    <span className={flow.numeral} data-here={here || undefined} aria-hidden>
                      {index + 1}
                    </span>
                  )}
                  <span className={classes.stepName}>{t(`training.wizard.steps.${key}`)}</span>
                  {complete && !here && (
                    <VisuallyHidden>, {t('training.wizard.stepDone')}</VisuallyHidden>
                  )}
                </button>
              </li>
            </Fragment>
          );
        })}
      </ol>
      {/* Phones: the names of the other steps give way to "Step 2 of 3". */}
      <Text className={classes.stepOf} aria-hidden>
        {t('training.wizard.stepOf', { step: current + 1, count: WIZARD_STEPS.length })}
      </Text>
    </nav>
  );
}

/**
 * A row that folds out a group of settings, with the current choice on the right in "meta"
 * (concept 5.6: "Advanced  Adam · Cross entropy · Early stopping after 3"). Its content appears
 * at once and fades in; the height does not move (concept 7.2). With problems inside it opens
 * by itself and says how many.
 */
export function Disclosure({
  label,
  summary,
  problems = 0,
  defaultOpened = false,
  children,
}: {
  label: string;
  summary?: ReactNode;
  /** Errors of fields inside: the row stays open and shows their number. */
  problems?: number;
  defaultOpened?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(defaultOpened);
  const id = useId();
  const summaryId = useId();
  const open = opened || problems > 0;
  return (
    <section className={classes.disclosure} aria-label={label}>
      <button
        type="button"
        className={classes.disclosureRow}
        aria-expanded={open}
        aria-controls={id}
        aria-describedby={summary || problems ? summaryId : undefined}
        // Open while it has problems: it cannot be folded away then.
        aria-disabled={problems > 0 || undefined}
        onClick={() => problems === 0 && setOpened(!opened)}
      >
        <IconChevronRight size={16} className={classes.chevron} data-open={open || undefined} />
        <span className={classes.disclosureLabel}>{label}</span>
        {/* Hidden from the button's name; it describes the button instead. */}
        <span
          id={summaryId}
          className={classes.disclosureSummary}
          data-problems={problems > 0 || undefined}
          aria-hidden
        >
          {problems > 0 ? t('training.wizard.problems', { count: problems }) : summary}
        </span>
      </button>
      {open && (
        <div id={id} className={classes.disclosureBody}>
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * The costs in the footer of every step (concept 5.6): "≈ 0.5 CPU min · 50 CPU min left this
 * month" from the estimate of the planned training and the budget of the account; a refusal
 * in the colour of errors. Nothing without an estimate (e.g. a server without budgets, or
 * while the network does not fit the data).
 */
export function CostLine({ state }: { state: CostEstimateState }) {
  const { t } = useTranslation();
  const { estimate, budget, loading } = state;
  if (budget && !budget.allowed) {
    return (
      <Text size="sm" className={classes.cost} data-refused>
        <StatusGlyph kind="failed" />
        <span>{t('training.wizard.cost.refused')}</span>
      </Text>
    );
  }
  if (!estimate) {
    return loading ? (
      <Text size="sm" c="dimmed" className={classes.cost}>
        {t('training.wizard.cost.estimating')}
      </Text>
    ) : null;
  }
  const remaining = budget?.remaining_cpu_minutes;
  return (
    <Text size="sm" className={classes.cost} data-loading={loading || undefined}>
      <b>{t('training.wizard.cost.estimate', { cpu: formatCpu(estimate.cpu_minutes) })}</b>
      {typeof remaining === 'number' && (
        <span className={classes.costLeft}>
          {' · '}
          {t('training.wizard.cost.left', { remaining: formatCpu(remaining) })}
        </span>
      )}
    </Text>
  );
}

/**
 * The fixed footer of the setup (concept 5.6): what it costs (or, for visitors, the offer of
 * an account) on the left, "Back", a tertiary action and the main action on the right. It
 * stays at the bottom of the panel while the step above it scrolls.
 */
export function WizardFooter({ left, children }: { left?: ReactNode; children: ReactNode }) {
  return (
    <div className={classes.footer}>
      <div className={classes.footerLeft}>{left}</div>
      <div className={classes.footerActions}>{children}</div>
    </div>
  );
}
