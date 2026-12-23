/**
 * The sign of a state (docs/design/design-concept.md, 4.4): a fine ring with a mark in it, so
 * that the states differ by their shape, not only by their colour (WCAG 1.4.1). It is always
 * next to a word that says the state (StatusLabel, a note's lead, a toast's title) and is hidden
 * from screen readers.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import classes from './Status.module.css';

export type StatusKind =
  /** Waits (in the queue): a dotted ring with the hands of a clock. */
  | 'waiting'
  /** Runs: an arc that grows with the progress; without a progress it turns (loading). */
  | 'running'
  /** Finished, valid, ready: a ring with a check. */
  | 'done'
  /** Failed, a problem: a ring with an exclamation mark. */
  | 'failed'
  /** Stopped: a ring with a square. */
  | 'stopped'
  /** A hint: a ring with an "i". */
  | 'info'
  /** A warning (a limit is near): a triangle with an exclamation mark. */
  | 'warning';

export interface StatusGlyphProps {
  kind: StatusKind;
  /** Running: the share done, 0 to 1. Without it the arc turns. */
  progress?: number | null;
  /** In pixels (16: next to text of 12–14 px). */
  size?: number;
  /** On a filled surface (the primary button): in the colour of its text. */
  inverse?: boolean;
  className?: string;
}

/** The circumference of the ring (radius 6.4 in a 16 × 16 box). */
const RING = 2 * Math.PI * 6.4;

function Ring({ dashed = false }: { dashed?: boolean }) {
  return <circle cx="8" cy="8" r="6.4" strokeDasharray={dashed ? '1.3 2.05' : undefined} />;
}

function Dot({ cx = 8, cy, r }: { cx?: number; cy: number; r: number }) {
  return <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;
}

function Marks({
  kind,
  share,
  closing,
}: {
  kind: StatusKind;
  share: number | null;
  /** Done right after running: the arc closes from this share and the check draws itself. */
  closing: number | null;
}) {
  switch (kind) {
    case 'done':
      return closing === null ? (
        <>
          <Ring />
          <path d="m5.2 8.2 1.9 1.9 3.8-4.1" strokeWidth="1.5" />
        </>
      ) : (
        <>
          <circle
            cx="8"
            cy="8"
            r="6.4"
            pathLength={1}
            transform="rotate(-90 8 8)"
            className={classes.close}
            style={{ '--glyph-from': 1 - closing } as CSSProperties}
          />
          <path
            d="m5.2 8.2 1.9 1.9 3.8-4.1"
            strokeWidth="1.5"
            pathLength={1}
            className={classes.tick}
          />
        </>
      );
    case 'failed':
      return (
        <>
          <Ring />
          <path d="M8 4.7v3.9" strokeWidth="1.5" />
          <Dot cy={11} r={0.9} />
        </>
      );
    case 'warning':
      return (
        <>
          <path d="M8 2.2 14.3 13.2H1.7z" />
          <path d="M8 6.4v3.1" strokeWidth="1.4" />
          <Dot cy={11.3} r={0.8} />
        </>
      );
    case 'waiting':
      return (
        <>
          <Ring dashed />
          <path d="M8 5v3.2l2 1.2" className={classes.hands} />
        </>
      );
    case 'stopped':
      return (
        <>
          <Ring />
          <rect
            x="5.3"
            y="5.3"
            width="5.4"
            height="5.4"
            rx="0.6"
            fill="currentColor"
            stroke="none"
          />
        </>
      );
    case 'info':
      return (
        <>
          <Ring />
          <path d="M8 7.3v3.7" strokeWidth="1.4" />
          <Dot cy={5} r={0.85} />
        </>
      );
    case 'running': {
      // A little of the arc shows from the start, so that it reads as "begun". The arc is a
      // dash as long as the ring, pushed back by what is still to do: so it can grow smoothly
      // from one epoch to the next (Status.module.css).
      const arc = RING * Math.min(1, Math.max(0.04, share ?? 0.25));
      return (
        <>
          <circle cx="8" cy="8" r="6.4" className={classes.track} />
          <g className={share === null ? classes.spin : undefined}>
            <circle
              className={share === null ? undefined : classes.arc}
              cx="8"
              cy="8"
              r="6.4"
              strokeWidth="1.6"
              strokeDasharray={`${RING.toFixed(2)} ${RING.toFixed(2)}`}
              strokeDashoffset={(RING - arc).toFixed(2)}
              transform="rotate(-90 8 8)"
            />
          </g>
        </>
      );
    }
  }
}

/**
 * Success (design concept 7.3): when a sign that was running turns done, the arc closes from
 * where it was to the full ring and the check draws itself (520 ms together). Returns the share
 * the arc had, or null when there is nothing to show. Measured before the browser paints, so
 * the finished ring does not flash first.
 */
function useSuccess(kind: StatusKind, share: number | null): number | null {
  const last = useRef<{ kind: StatusKind; share: number | null }>({ kind, share });
  const [closing, setClosing] = useState<number | null>(null);
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { kind, share };
    if (kind !== 'done') {
      setClosing(null);
    } else if (before.kind === 'running') {
      setClosing(Math.min(1, Math.max(0, before.share ?? 0)));
    }
  }, [kind, share]);
  return kind === 'done' ? closing : null;
}

export function StatusGlyph({
  kind,
  progress = null,
  size = 16,
  inverse = false,
  className,
}: StatusGlyphProps) {
  const share = typeof progress === 'number' && Number.isFinite(progress) ? progress : null;
  const closing = useSuccess(kind, share);
  return (
    <svg
      className={className ? `${classes.glyph} ${className}` : classes.glyph}
      data-kind={kind}
      data-success={closing !== null || undefined}
      data-inverse={inverse || undefined}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <Marks kind={kind} share={share} closing={closing} />
    </svg>
  );
}
