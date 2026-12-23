/**
 * Phones: the four steps as the navigation at the bottom of the screen (wireframe 1.2, design
 * concept 5.1), in place of a menu of pages. Each with a symbol and its name; the current step
 * on a light accent surface, a finished one with a dot in the colour of success, a running
 * training with a small arc, a network with problems with "!". The pages keep room for it:
 * `data-bottom-nav` on the root element sets `--app-bottom-nav-h` (global.css), which the
 * main area, the floating action bar and the full-height pages take into account.
 */
import { useEffect, type ReactNode } from 'react';
import { IconChartLine, IconPlayerPlay, IconTable, IconTopologyStar3 } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { VisuallyHidden } from '@mantine/core';
import { StatusGlyph } from '@/components/status';
import { useTranslation } from '@/i18n';
import { useStepNavigation } from './pageTransition';
import { stepClick } from './StepBar';
import { useStepText } from './stepText';
import type { FlowStatus, FlowStep, StepKey } from './useFlowStatus';
import classes from './Flow.module.css';

const ICONS: Record<StepKey, ReactNode> = {
  data: <IconTable size={20} stroke={1.6} />,
  network: <IconTopologyStar3 size={20} stroke={1.6} />,
  training: <IconPlayerPlay size={20} stroke={1.6} />,
  results: <IconChartLine size={20} stroke={1.6} />,
};

function Mark({ step }: { step: FlowStep }) {
  if (step.state === 'running') {
    return (
      <span className={classes.bottomMark}>
        <StatusGlyph
          kind={step.queued ? 'waiting' : 'running'}
          progress={step.progress ?? null}
          size={11}
        />
      </span>
    );
  }
  if (step.state === 'blocked') {
    return (
      <span className={classes.bottomMark}>
        <StatusGlyph kind="failed" size={11} />
      </span>
    );
  }
  if (step.state === 'done' || (step.fresh ?? 0) > 0) {
    return <i className={classes.bottomDot} data-fresh={(step.fresh ?? 0) > 0 || undefined} />;
  }
  return null;
}

export function BottomSteps({ flow }: { flow: FlowStatus }) {
  const { t } = useTranslation();
  const text = useStepText();
  const go = useStepNavigation();
  const activeIndex = flow.steps.findIndex((step) => step.key === flow.active);

  // Room for it at the bottom of every page (global.css), while it is there.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-bottom-nav', '');
    return () => root.removeAttribute('data-bottom-nav');
  }, []);

  return (
    <nav aria-label={t('nav.steps.label')} className={classes.bottom}>
      {flow.steps.map((step, index) => {
        const here = flow.active === step.key;
        const words = text(step);
        return (
          <Link
            key={step.key}
            to={step.to}
            state={step.linkState}
            className={classes.bottomStep}
            data-here={here || undefined}
            aria-current={here ? 'step' : undefined}
            onClick={go(
              step.to,
              step.linkState,
              index < activeIndex ? 'back' : 'forward',
              stepClick(step.key, flow.editor)
            )}
            data-tour={step.key === 'data' ? 'nav-data-phone' : undefined}
          >
            <span className={classes.bottomIcon} aria-hidden>
              {ICONS[step.key]}
              <Mark step={step} />
            </span>
            <span className={classes.bottomName}>{words.name}</span>
            <VisuallyHidden>, {words.spoken}</VisuallyHidden>
          </Link>
        );
      })}
    </nav>
  );
}
