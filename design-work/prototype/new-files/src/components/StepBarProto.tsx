/*
 * PROTOTYPE for the design concept (not for merging as it is): the step bar of
 * docs/design/wireframe.md (1.1 and 1.2), Data · Network · Training · Results, with the
 * network switcher next to it. The statuses are fixed here (data, network and a training done,
 * four results); the real bar reads them from the open network (migration plan, step 9).
 */
import type { ReactNode } from 'react';
import { IconChevronDown } from '@tabler/icons-react';
import { Link, useLocation } from 'react-router-dom';
import { Box, UnstyledButton } from '@mantine/core';
import { useLanguage } from '@/i18n';
import classes from './StepBarProto.module.css';

type StepKey = 'data' | 'net' | 'train' | 'results';

const STEPS: { key: StepKey; en: string; de: string; to: string; state?: object }[] = [
  { key: 'data', en: 'Data', de: 'Daten', to: '/data' },
  { key: 'net', en: 'Network', de: 'Netz', to: '/app' },
  { key: 'train', en: 'Training', de: 'Training', to: '/app', state: { openTraining: true } },
  { key: 'results', en: 'Results', de: 'Ergebnisse', to: '/runs' },
];

function useActiveStep(): StepKey | null {
  const { pathname, state } = useLocation();
  const usr = state as { openTraining?: boolean; run?: string } | null;
  if (pathname.startsWith('/data')) {
    return 'data';
  }
  if (pathname.startsWith('/runs') || pathname.startsWith('/compare')) {
    return 'results';
  }
  if (pathname.startsWith('/app')) {
    return usr?.run ? 'results' : usr?.openTraining ? 'train' : 'net';
  }
  return null;
}

/** A fine ring with a check: the step is done. */
function Done() {
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" fill="none" aria-hidden className={classes.done}>
      <circle cx="8" cy="8" r="6.4" stroke="currentColor" strokeWidth="1.25" />
      <path
        d="m5.2 8.2 1.9 1.9 3.8-4.1"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Numeral({ n, active }: { n: number; active: boolean }) {
  return (
    <span className={classes.numeral} data-active={active || undefined}>
      {n}
    </span>
  );
}

const PHONE_ICONS: Record<StepKey, ReactNode> = {
  data: <path d="M4 6.5h16v11H4zM4 10.500h16M9.500 6.500v11" />,
  net: (
    <>
      <rect x="3.500" y="5" width="8" height="5" rx="1.600" />
      <rect x="12.500" y="14" width="8" height="5" rx="1.600" />
      <path d="M7.500 10v2.500a2 2 0 0 0 2 2h3" />
    </>
  ),
  train: <path d="M8 5.500v13l10-6.500z" />,
  results: <path d="M4 19h16M5 15l4-5 4 3 6-8" />,
};

export function StepBar({ networkName = 'Small CNN (MNIST)' }: { networkName?: string }) {
  const language = useLanguage();
  const active = useActiveStep();
  return (
    <Box className={classes.wrap} visibleFrom="sm">
      <UnstyledButton component={Link} to="/projects" className={classes.switcher}>
        <span className={classes.switcherName}>{networkName}</span>
        <IconChevronDown size={14} />
      </UnstyledButton>
      <nav className={classes.steps} aria-label={language === 'de' ? 'Schritte' : 'Steps'}>
        {STEPS.map((step, index) => (
          <span key={step.key} className={classes.stepWrap}>
            {index > 0 && <span className={classes.link} data-done />}
            <Link
              to={step.to}
              state={step.state}
              className={classes.step}
              data-active={active === step.key || undefined}
              aria-current={active === step.key ? 'step' : undefined}
            >
              {active === step.key ? (
                <Numeral n={index + 1} active />
              ) : step.key === 'results' ? (
                <Numeral n={4} active={false} />
              ) : (
                <Done />
              )}
              {language === 'de' ? step.de : step.en}
              {step.key === 'results' && <small>4</small>}
            </Link>
          </span>
        ))}
      </nav>
    </Box>
  );
}

/** Phones: the four steps as the bottom navigation (wireframe.md 1.2). */
export function BottomSteps() {
  const language = useLanguage();
  const active = useActiveStep();
  if (active === null) {
    return null;
  }
  return (
    <Box
      component="nav"
      className={classes.bottom}
      hiddenFrom="sm"
      aria-label={language === 'de' ? 'Schritte' : 'Steps'}
    >
      {STEPS.map((step) => (
        <Link
          key={step.key}
          to={step.to}
          state={step.state}
          className={classes.bottomStep}
          data-active={active === step.key || undefined}
          aria-current={active === step.key ? 'step' : undefined}
        >
          <svg
            viewBox="0 0 24 24"
            width="21"
            height="21"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            {PHONE_ICONS[step.key]}
          </svg>
          {language === 'de' ? step.de : step.en}
          {step.key !== 'results' && active !== step.key && <i className={classes.bottomDone} />}
        </Link>
      ))}
    </Box>
  );
}
