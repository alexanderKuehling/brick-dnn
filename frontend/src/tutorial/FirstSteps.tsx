/**
 * The first-steps tutorial after the first login of a new account: about ten short steps in
 * three sections (Data, Build model, Train) that point at the real parts of the editor and end
 * with a demo training played back from a recording (DemoTraining.tsx). Escape and clicks
 * beside it do not close it; "Skip section" goes to the start of the next section (after the
 * last one it ends), and "I only want to connect Claude" ends it and opens the API tokens.
 * Where it was is kept per account, so a reload goes on there (steps.ts). Its end is saved on
 * the account (POST /api/auth/account/tutorial/), so it does not start again anywhere.
 *
 * `replay`: opened again with the editor's "?" button (any account, staff included). Then it
 * starts at the first step, closes with its close button or Escape (a click beside the card,
 * for example on the highlighted canvas, does nothing, as in the tutorial that is due) and
 * keeps nothing: neither the step nor its end (the caller saves nothing either).
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { IconCircleCheck, IconLoader2, IconPlugConnected, IconX } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import {
  ActionIcon,
  Anchor,
  Button,
  FocusTrap,
  Group,
  Paper,
  Progress,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery, useReducedMotion } from '@mantine/hooks';
import { api, type GraphDocument, type TutorialExit, type Usage } from '@/api';
import { useBillingInfo } from '@/billing/useBillingInfo';
import { HEADER_HEIGHT } from '@/components/AppHeader';
import { currentLocale, i18n, useTranslation } from '@/i18n';
import { DURATION } from '@/motion';
import { DEMO_DURATION_MS, demoRun } from './demoRun';
import { DemoTraining, type DemoDataset } from './DemoTraining';
import {
  forgetProgress,
  loadProgress,
  nextSectionStart,
  positionInSection,
  saveProgress,
  SECTIONS,
  STEPS,
  TUTORIAL_Z_INDEX,
  type TutorialStep,
} from './steps';
import classes from './FirstSteps.module.css';

const GAP = 12;
const PAD = 6;

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function rectOf(name: string): Rect | null {
  const element = document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
  if (!element) {
    return null;
  }
  const box = element.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) {
    return null;
  }
  return { top: box.top, left: box.left, width: box.width, height: box.height };
}

const sameRects = (a: (Rect | null)[], b: (Rect | null)[]) =>
  a.length === b.length &&
  a.every(
    (r, i) =>
      r === b[i] ||
      (r &&
        b[i] &&
        Math.abs(r.top - b[i].top) < 1 &&
        Math.abs(r.left - b[i].left) < 1 &&
        Math.abs(r.width - b[i].width) < 1 &&
        Math.abs(r.height - b[i].height) < 1)
  );

/** Where the card goes next to `target` (null: centred), on a viewport of `vw` × `vh`. */
function placeCard(
  target: Rect | null,
  card: { width: number; height: number },
  vw: number,
  vh: number
): React.CSSProperties {
  const centred = {
    top: Math.max(GAP, (vh - card.height) / 2),
    left: Math.max(GAP, (vw - card.width) / 2),
  };
  if (!target) {
    return centred;
  }
  const left = Math.min(
    Math.max(GAP, target.left + target.width / 2 - card.width / 2),
    vw - card.width - GAP
  );
  const below = target.top + target.height + PAD + GAP;
  if (below + card.height <= vh - GAP) {
    return { top: below, left };
  }
  const above = target.top - PAD - GAP - card.height;
  if (above >= GAP) {
    return { top: above, left };
  }
  // A big target (the canvas): the corner, over it.
  return { top: vh - card.height - GAP * 2, left: vw - card.width - GAP * 2 };
}

export interface FirstStepsProps {
  userId: number;
  /** The open network (the demo run shows it) and its name. */
  doc: GraphDocument;
  networkName: string;
  /** The network checks out (the badge is green). */
  valid: boolean;
  analyzing: boolean;
  /** The example the tutorial loads; null if the server has none to offer. */
  exampleName: string | null;
  /** The example is on the canvas now. */
  exampleOnCanvas: boolean;
  onLoadExample: () => void;
  /** The tutorial ended (saved on the account by the caller). */
  onEnd: (exit: TutorialExit) => void;
  /** How long the demo run plays (tests make it short). */
  playbackMs?: number;
  /** Opened again on request: closable, starts at the beginning, remembers nothing. */
  replay?: boolean;
  /** Closing a replay (close button, Escape, a click beside it). */
  onClose?: () => void;
}

export function FirstSteps({
  userId,
  doc,
  networkName,
  valid,
  analyzing,
  exampleName,
  exampleOnCanvas,
  onLoadExample,
  onEnd,
  playbackMs = DEMO_DURATION_MS,
  replay = false,
  onClose,
}: FirstStepsProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const panelTitleId = useId();
  const wide = useMediaQuery('(min-width: 48em)', true, { getInitialValueInEffect: false });
  const reduceMotion = useReducedMotion();
  const initial = useMemo(
    () => (replay ? { step: 0, example: false } : loadProgress(userId)),
    [userId, replay]
  );
  const [index, setIndex] = useState(initial.step);
  const [exampleDone, setExampleDone] = useState(initial.example);
  const step = STEPS[index];

  // ------------------------------------------------------------------ the demo training
  const [panelOpen, setPanelOpen] = useState(false);
  const [dataset, setDataset] = useState<DemoDataset | null>(null);
  // Share of the playback (null: not started); resumed on "results": the finished run.
  const [played, setPlayed] = useState<number | null>(step.id === 'results' ? 1 : null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const playing = played !== null && played < 1;
  useEffect(() => {
    if (!playing) {
      return undefined;
    }
    // Less motion: the result at once, after a moment.
    const tick = reduceMotion ? playbackMs / 6 : 200;
    const timer = window.setInterval(() => {
      setPlayed((share) =>
        share === null ? share : reduceMotion ? 1 : Math.min(1, share + tick / playbackMs)
      );
    }, tick);
    return () => window.clearInterval(timer);
  }, [playing, playbackMs, reduceMotion]);
  const runShown = step.id === 'results' || (step.id === 'train' && panelOpen);
  const run = useMemo(
    () => (played === null ? null : demoRun(played, { graph: doc, name: networkName, startedAt })),
    [played, doc, networkName, startedAt]
  );
  const runFinished = played !== null && played >= 1;
  const startDemo = () => {
    setStartedAt(Date.now());
    setPlayed(0);
  };

  // ------------------------------------------------------------------ the plan's numbers
  const [usage, setUsage] = useState<Usage | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve()
      .then(() => api.account.usage(controller.signal))
      .then((loaded) => !controller.signal.aborted && setUsage(loaded ?? null))
      .catch(() => undefined); // Then the step says it without numbers.
    return () => controller.abort();
  }, []);
  const pricing = Boolean(useBillingInfo());

  // ------------------------------------------------------------------ moving on
  useEffect(() => {
    // A replay leaves the progress of a tutorial that is due alone.
    if (!replay) {
      saveProgress(userId, { step: index, example: exampleDone });
    }
  }, [userId, index, exampleDone, replay]);
  useEffect(() => {
    if (exampleOnCanvas && step.id === 'example') {
      setExampleDone(true);
    }
  }, [exampleOnCanvas, step.id]);

  const end = useCallback(
    (exit: TutorialExit) => {
      if (!replay) {
        forgetProgress(userId);
      }
      onEnd(exit);
    },
    [userId, onEnd, replay]
  );
  const goTo = (next: number) => {
    const target = STEPS[next];
    if (target.id === 'results' && !runFinished) {
      setPlayed(1);
    }
    setPanelOpen(target.id === 'train' && played !== null);
    setIndex(next);
  };
  const isLast = index === STEPS.length - 1;
  const next = () => (isLast ? end('completed') : goTo(index + 1));
  const back = () => index > 0 && goTo(index - 1);
  const skipSection = () => {
    const start = nextSectionStart(index);
    if (start === null) {
      end('skipped');
    } else {
      goTo(start);
    }
  };
  const nextBlocked =
    (step.id === 'example' && exampleName !== null && !exampleDone) ||
    (step.id === 'train' && !runFinished);

  // ------------------------------------------------------------------ where it points
  const inPanel = runShown || (step.id === 'train' && panelOpen);
  const pointsAt: TutorialStep = useMemo(() => {
    if (step.id === 'train' && panelOpen) {
      if (!run) {
        return { ...step, targets: ['demo-dataset'], also: ['demo-start'], interactive: false };
      }
      return { ...step, targets: ['run-cores'], also: [], interactive: false };
    }
    return step;
  }, [step, panelOpen, run]);
  const [rects, setRects] = useState<{ main: Rect | null; also: (Rect | null)[] }>({
    main: null,
    also: [],
  });
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardSize, setCardSize] = useState({ width: 360, height: 220 });
  const [viewport, setViewport] = useState({
    width: window.innerWidth,
    height: window.innerHeight,
  });
  useEffect(() => {
    const measure = () => {
      const main = pointsAt.targets.map(rectOf).find(Boolean) ?? null;
      const also = (pointsAt.also ?? []).map(rectOf);
      setRects((current) =>
        sameRects([current.main, ...current.also], [main, ...also]) ? current : { main, also }
      );
      const card = cardRef.current;
      if (card) {
        const size = { width: card.offsetWidth, height: card.offsetHeight };
        setCardSize((current) =>
          Math.abs(current.width - size.width) < 1 && Math.abs(current.height - size.height) < 1
            ? current
            : size
        );
      }
      setViewport((current) =>
        current.width === window.innerWidth && current.height === window.innerHeight
          ? current
          : { width: window.innerWidth, height: window.innerHeight }
      );
    };
    measure();
    // Layouts move (the canvas fits the network, charts grow, panels scroll): look again.
    const timer = window.setInterval(measure, 250);
    window.addEventListener('resize', measure);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('resize', measure);
    };
  }, [pointsAt]);

  // Targets inside the panel are scrolled into view.
  useEffect(() => {
    if (!inPanel) {
      return;
    }
    const first = pointsAt.targets[0];
    const timer = window.setTimeout(() => {
      document
        .querySelector<HTMLElement>(`[data-tour="${first}"]`)
        ?.scrollIntoView?.({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [inPanel, pointsAt, reduceMotion]);

  // The step's title gets the focus, so screen readers read the new step.
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    titleRef.current?.focus({ preventScroll: true });
  }, [index]);

  // "Train" in the toolbar opens the demo instead of the real training panel.
  useEffect(() => {
    if (step.id !== 'train' || panelOpen) {
      return undefined;
    }
    const intercept = (event: MouseEvent) => {
      const element = event.target instanceof Element ? event.target : null;
      if (element?.closest('[data-tour="train"], [data-tour="train-icon"]')) {
        event.preventDefault();
        event.stopPropagation();
        setPanelOpen(true);
      }
    };
    window.addEventListener('click', intercept, true);
    return () => window.removeEventListener('click', intercept, true);
  }, [step.id, panelOpen]);

  // Escape does not close it (a replay it does), and the editor's shortcuts (save, train,
  // delete) wait.
  const close = replay ? onClose : undefined;
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName));
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close?.();
      } else if (event.ctrlKey || event.metaKey) {
        event.stopPropagation();
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && !typing) {
        event.stopPropagation();
      }
    };
    window.addEventListener('keydown', keys, true);
    return () => window.removeEventListener('keydown', keys, true);
  }, [close]);

  // ------------------------------------------------------------------ render
  const phone = !wide;
  const panelVisible = runShown || (step.id === 'train' && panelOpen);
  const holes = [rects.main, ...rects.also].filter((r): r is Rect => r !== null);
  const interactiveHole = pointsAt.interactive && !panelVisible ? rects.main : null;
  const cardStyle: React.CSSProperties = phone
    ? rects.main && !panelVisible && rects.main.top + rects.main.height / 2 > viewport.height * 0.55
      ? { top: HEADER_HEIGHT + GAP, left: GAP, right: GAP }
      : { bottom: GAP, left: GAP, right: GAP }
    : panelVisible
      ? { bottom: GAP * 2, left: GAP * 2 }
      : placeCard(rects.main, cardSize, viewport.width, viewport.height);
  const section = SECTIONS.indexOf(step.section);
  const position = positionInSection(index);
  const planText = usageText(usage);

  return (
    <div className={classes.root} style={{ zIndex: TUTORIAL_Z_INDEX }} data-testid="first-steps">
      <svg className={classes.overlay} width="100%" height="100%" aria-hidden>
        <defs>
          <mask id={`${titleId}-mask`}>
            <rect width="100%" height="100%" fill="white" />
            {!panelVisible &&
              holes.map((hole, i) => (
                <rect
                  key={i}
                  x={hole.left - PAD}
                  y={hole.top - PAD}
                  width={hole.width + PAD * 2}
                  height={hole.height + PAD * 2}
                  rx={8}
                  fill="black"
                />
              ))}
          </mask>
        </defs>
        <rect width="100%" height="100%" className={classes.dim} mask={`url(#${titleId}-mask)`} />
      </svg>
      {/* Clicks beside the card do nothing, in a replay too: they often land on the part a
          step points at (the canvas, say), and closing then would lose the place. Only an
          interactive target takes them. */}
      {interactiveHole ? (
        <Blockers hole={interactiveHole} />
      ) : (
        <div className={classes.blocker} role="presentation" />
      )}
      <FocusTrap active>
        <div>
          {panelVisible && (
            <DemoTraining
              dataset={dataset}
              onPick={setDataset}
              onStart={startDemo}
              run={run}
              doc={doc}
              bottomSpace={phone ? cardSize.height + GAP * 2 : 0}
              titleId={panelTitleId}
            />
          )}
          {holes.map((hole, i) => (
            <div
              key={i}
              className={classes.ring}
              style={{
                top: hole.top - PAD,
                left: hole.left - PAD,
                width: hole.width + PAD * 2,
                height: hole.height + PAD * 2,
              }}
              aria-hidden
            />
          ))}
          <Paper
            ref={cardRef}
            className={classes.card}
            style={cardStyle}
            data-phone={phone || undefined}
            shadow="xl"
            radius="lg"
            p="md"
            withBorder
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={`${titleId}-body`}
          >
            <Group justify="space-between" gap="xs" wrap="nowrap" mb={6}>
              <ol className={classes.sections} aria-label={t('tutorial.label')}>
                {SECTIONS.map((id, i) => (
                  <li
                    key={id}
                    className={classes.section}
                    data-state={i < section ? 'done' : i === section ? 'current' : 'next'}
                    aria-current={i === section ? 'step' : undefined}
                  >
                    {t(`tutorial.sections.${id}`)}
                  </li>
                ))}
              </ol>
              <Text
                size="xs"
                c="dimmed"
                aria-label={t('tutorial.progress', {
                  section: t(`tutorial.sections.${step.section}`),
                  step: position.step,
                  steps: position.steps,
                })}
              >
                {t('tutorial.stepOf', { step: position.step, steps: position.steps })}
              </Text>
              {close && (
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  onClick={close}
                  aria-label={t('common.close')}
                >
                  <IconX size={16} />
                </ActionIcon>
              )}
            </Group>
            <Progress
              value={((index + 1) / STEPS.length) * 100}
              size="xs"
              mb="sm"
              aria-hidden
              transitionDuration={reduceMotion ? 0 : DURATION.t2}
            />
            <Title
              order={2}
              size="h4"
              id={titleId}
              ref={titleRef}
              tabIndex={-1}
              mb={6}
              className={classes.title}
              data-autofocus
            >
              {t(`tutorial.steps.${step.id}.title`)}
            </Title>
            <div id={`${titleId}-body`}>
              {/* With the training panel open, the step says what to do in it instead. */}
              {!(step.id === 'train' && (panelOpen || played !== null)) && (
                <Text size="sm">{t(`tutorial.steps.${step.id}.body`)}</Text>
              )}
              <StepExtra
                stepId={step.id}
                exampleName={exampleName}
                exampleDone={exampleDone}
                onLoadExample={onLoadExample}
                valid={valid}
                analyzing={analyzing}
                panelOpen={panelOpen}
                onOpenPanel={() => setPanelOpen(true)}
                running={playing}
                started={played !== null}
                finished={runFinished}
                planText={planText}
                pricing={pricing}
              />
            </div>
            <Group justify="space-between" gap="xs" mt="md" wrap="wrap">
              {/* The last step: "Finish" ends it anyway. */}
              {!isLast && (
                <Button variant="subtle" color="gray" size="compact-sm" onClick={skipSection}>
                  {t('tutorial.skipSection')}
                </Button>
              )}
              <Group gap="xs" wrap="nowrap" ml="auto">
                {index > 0 && (
                  <Button variant="default" size="compact-sm" onClick={back}>
                    {t('common.back')}
                  </Button>
                )}
                <Button size="compact-sm" onClick={next} disabled={nextBlocked}>
                  {isLast ? t('tutorial.finish') : t('common.next')}
                </Button>
              </Group>
            </Group>
            <UnstyledButton
              className={classes.exit}
              mt="sm"
              onClick={() => end('connect_agent')}
              data-testid="tutorial-connect-agent"
            >
              <IconPlugConnected size={14} aria-hidden />
              {t('tutorial.connectAgent')}
            </UnstyledButton>
          </Paper>
        </div>
      </FocusTrap>
    </div>
  );
}

/** Four blocks around `hole`: everything but it stays unclickable. */
function Blockers({ hole }: { hole: Rect }) {
  const top = hole.top - PAD;
  const left = hole.left - PAD;
  const right = hole.left + hole.width + PAD;
  const bottom = hole.top + hole.height + PAD;
  const block = (style: React.CSSProperties, key: string) => (
    <div key={key} className={classes.block} style={style} role="presentation" />
  );
  return (
    <>
      {block({ top: 0, left: 0, right: 0, height: Math.max(0, top) }, 'top')}
      {block({ top: bottom, left: 0, right: 0, bottom: 0 }, 'bottom')}
      {block({ top, left: 0, width: Math.max(0, left), height: bottom - top }, 'left')}
      {block({ top, left: right, right: 0, height: bottom - top }, 'right')}
    </>
  );
}

/** The plan's compute in a sentence or two (null: no numbers to tell). */
function usageText(usage: Usage | null): string | null {
  const plan = usage?.plan;
  if (!usage || usage.unlimited || !plan?.cpu_hours_per_month) {
    return null;
  }
  const hours = plan.cpu_hours_per_month.toLocaleString(currentLocale(), {
    maximumFractionDigits: 1,
  });
  const parts = [
    i18n.t('tutorial.steps.usage.plan', {
      plan: plan.name,
      hours,
      count: plan.cpu_hours_per_month,
    }),
  ];
  if (plan.cpu_minutes_unconfirmed) {
    parts.push(
      i18n.t('tutorial.steps.usage.unconfirmed', {
        minutes: plan.cpu_minutes_unconfirmed.toLocaleString(currentLocale(), {
          maximumFractionDigits: 1,
        }),
      })
    );
  }
  return parts.join(' ');
}

/** What a step shows below its text: an action, or how far it got. */
function StepExtra(props: {
  stepId: TutorialStep['id'];
  exampleName: string | null;
  exampleDone: boolean;
  onLoadExample: () => void;
  valid: boolean;
  analyzing: boolean;
  panelOpen: boolean;
  onOpenPanel: () => void;
  running: boolean;
  started: boolean;
  finished: boolean;
  planText: string | null;
  pricing: boolean;
}) {
  const { t } = useTranslation();
  switch (props.stepId) {
    case 'example':
      if (props.exampleName === null) {
        return null;
      }
      return props.exampleDone ? (
        <Status ok>{t('tutorial.steps.example.loaded', { name: props.exampleName })}</Status>
      ) : (
        <Button mt="sm" size="xs" onClick={props.onLoadExample}>
          {t('tutorial.steps.example.load')}
        </Button>
      );
    case 'check':
      return props.analyzing ? (
        <Status>{t('tutorial.steps.check.waiting')}</Status>
      ) : props.valid ? (
        <Status ok>{t('tutorial.steps.check.valid')}</Status>
      ) : (
        <Text size="sm" c="dimmed" mt={6}>
          {t('tutorial.steps.check.invalid')}
        </Text>
      );
    case 'train':
      if (!props.panelOpen && !props.started) {
        return (
          <Button mt="sm" size="xs" variant="default" onClick={props.onOpenPanel}>
            {t('tutorial.steps.train.open')}
          </Button>
        );
      }
      return props.finished ? (
        <Status ok>{t('tutorial.steps.train.done')}</Status>
      ) : (
        <Text size="sm" aria-live="polite">
          {props.running ? t('tutorial.steps.train.running') : t('tutorial.steps.train.pick')}
        </Text>
      );
    case 'usage':
      return (
        <>
          {props.planText && (
            <Text size="sm" mt={6}>
              {props.planText}
            </Text>
          )}
          {props.pricing && (
            <Anchor component={Link} to="/pricing" target="_blank" size="sm" mt={6} display="block">
              {t('tutorial.steps.usage.pricing')}
            </Anchor>
          )}
        </>
      );
    default:
      return null;
  }
}

function Status({ ok = false, children }: { ok?: boolean; children: React.ReactNode }) {
  return (
    <Group gap={6} mt={8} wrap="nowrap" aria-live="polite">
      {ok ? (
        <IconCircleCheck size={18} color="var(--mantine-color-green-6)" aria-hidden />
      ) : (
        <IconLoader2 size={18} aria-hidden />
      )}
      <Text size="sm" fw={500}>
        {children}
      </Text>
    </Group>
  );
}
