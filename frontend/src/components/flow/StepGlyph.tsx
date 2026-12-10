/**
 * The sign of a step (design concept 5.1, image 19): its number in a ring while it is open, a
 * filled accent dot with the number where the user is, a ring with a check once it is done, the
 * arc of the progress while a training runs, a ring with "!" while the network has problems
 * (also where the user is). Hidden from screen readers: the link says the state in words.
 */
import { StatusGlyph } from '@/components/status';
import type { FlowStep } from './useFlowStatus';
import classes from './Flow.module.css';

export function StepGlyph({
  step,
  here,
  size = 18,
}: {
  step: FlowStep;
  here: boolean;
  size?: number;
}) {
  if (step.state === 'blocked') {
    return <StatusGlyph kind="failed" size={size} />;
  }
  if (step.state === 'running') {
    return step.queued ? (
      <StatusGlyph kind="waiting" size={size} />
    ) : (
      <StatusGlyph kind="running" progress={step.progress ?? null} size={size} />
    );
  }
  if (!here && step.state === 'done') {
    return <StatusGlyph kind="done" size={size} />;
  }
  return (
    <span className={classes.numeral} data-here={here || undefined} aria-hidden>
      {step.number}
    </span>
  );
}
