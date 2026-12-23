/**
 * The step bar in the header (docs/design/wireframe.md 1.1, design concept 5.1): Data · Network
 * · Training · Results as links in a sunk track, each with its state, the step of the open page
 * on a light marker. The marker is one element of its own that glides to the step that becomes
 * current (concept 7.2, 320 ms); with less motion it jumps. Below 1100 px the other steps show
 * only their sign (the name in a tooltip and for screen readers).
 *
 * A `nav` named "Steps" with links; the current one has `aria-current="step"`, and each link's
 * name says the step's state ("Training, running, epoch 4 of 30").
 */
import { Fragment, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { Tooltip, VisuallyHidden } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useTranslation } from '@/i18n';
import type { EditorStatus } from './editorStatus';
import { useStepNavigation } from './pageTransition';
import { StepGlyph } from './StepGlyph';
import { useStepText } from './stepText';
import type { FlowStatus, FlowStep, StepKey } from './useFlowStatus';
import classes from './Flow.module.css';

/** Where the other steps give way to their signs (Flow.module.css). */
export const COLLAPSED_QUERY = '(max-width: 68.74em)';

const plainClick = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

/**
 * In the editor, Network and Training open and close the training panel there instead of
 * navigating (the page is the same).
 */
export function stepClick(step: StepKey, editor: EditorStatus | null) {
  return (event: MouseEvent) => {
    if (!editor || !plainClick(event)) {
      return;
    }
    if (step === 'training') {
      event.preventDefault();
      editor.actions.openTraining();
    } else if (step === 'network') {
      event.preventDefault();
      editor.actions.closeTraining();
    }
  };
}

export function StepBar({ flow }: { flow: FlowStatus }) {
  const { t } = useTranslation();
  const text = useStepText();
  const collapsed = useMediaQuery(COLLAPSED_QUERY, false, { getInitialValueInEffect: false });
  const trackRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLSpanElement>(null);
  const active = flow.active;
  const activeIndex = flow.steps.findIndex((step) => step.key === active);
  const go = useStepNavigation();

  // The marker: under the current step, placed with a translation and as wide as the step.
  useLayoutEffect(() => {
    const track = trackRef.current;
    const marker = markerRef.current;
    if (!track || !marker) {
      return undefined;
    }
    let frame = 0;
    const place = () => {
      const step = track.querySelector<HTMLElement>('[aria-current="step"]');
      if (!step || step.offsetWidth === 0) {
        marker.removeAttribute('data-shown');
        // Appearing again, it comes in where it is, without gliding there.
        marker.removeAttribute('data-ready');
        return;
      }
      marker.style.width = `${step.offsetWidth}px`;
      marker.style.transform = `translateX(${step.offsetLeft}px)`;
      if (!marker.hasAttribute('data-shown')) {
        marker.setAttribute('data-shown', '');
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => marker.setAttribute('data-ready', ''));
      }
    };
    place();
    // A step's width changes with its text (the epoch, the language, the font arriving).
    const resize = new ResizeObserver(place);
    resize.observe(track);
    track.querySelectorAll('a').forEach((link) => resize.observe(link));
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [active, collapsed]);

  return (
    <nav aria-label={t('nav.steps.label')} className={classes.bar}>
      <div ref={trackRef} className={classes.track}>
        <span ref={markerRef} className={classes.marker} aria-hidden />
        {flow.steps.map((step, index) => (
          <Fragment key={step.key}>
            {index > 0 && (
              <span
                className={classes.joint}
                data-done={flow.steps[index - 1].state === 'done' || undefined}
                aria-hidden
              />
            )}
            <StepLink
              step={step}
              here={active === step.key}
              collapsed={collapsed}
              text={text(step)}
              onClick={go(
                step.to,
                step.linkState,
                index < activeIndex ? 'back' : 'forward',
                stepClick(step.key, flow.editor)
              )}
            />
          </Fragment>
        ))}
      </div>
    </nav>
  );
}

function StepLink({
  step,
  here,
  collapsed,
  text,
  onClick,
}: {
  step: FlowStep;
  here: boolean;
  collapsed: boolean;
  text: ReturnType<ReturnType<typeof useStepText>>;
  onClick: (event: MouseEvent) => void;
}) {
  return (
    <Tooltip
      label={text.detail ? `${text.name} · ${text.detail}` : text.name}
      disabled={!collapsed || here}
    >
      <Link
        to={step.to}
        state={step.linkState}
        className={classes.step}
        data-here={here || undefined}
        data-state={step.state}
        aria-current={here ? 'step' : undefined}
        onClick={onClick}
        data-tour={step.key === 'data' ? 'nav-data' : undefined}
      >
        <StepGlyph step={step} here={here} />
        <span className={classes.name}>{text.name}</span>
        {text.detail && (
          <span className={classes.detail} data-tone={text.tone} aria-hidden>
            {text.detail}
          </span>
        )}
        <VisuallyHidden>, {text.spoken}</VisuallyHidden>
      </Link>
    </Tooltip>
  );
}
