/**
 * Motion (docs/design/design-concept.md, 3.8 and 7): four durations and three curves, as CSS
 * variables for the app's stylesheets (`--bd-t1` … `--bd-t4`, `--bd-ease`, `--bd-ease-in`,
 * `--bd-ease-inout`; theme.ts puts them on :root) and as numbers for Mantine's transitions,
 * whose durations are milliseconds in JavaScript.
 *
 * The rules: only `transform` and `opacity` move; what appears comes in with `--bd-ease`, what
 * leaves goes with `--bd-ease-in` in 0.7 of the time; what moves from one place to another uses
 * `--bd-ease-inout`. Nothing springs, nothing runs endlessly except the loading ring. With less
 * motion asked for by the system, Mantine leaves its transitions out (`respectReducedMotion`)
 * and global.css those of the app.
 */
import { useEffect, useState } from 'react';
import type { MantineTransition } from '@mantine/core';

/** In milliseconds. */
export const DURATION = {
  /** Hover, press, focus. */
  t1: 120,
  /** Menus, tooltips, the register's stroke, toasts. */
  t2: 200,
  /** Drawers, dialogs, sheets, pages; the progress arc of a running training. */
  t3: 320,
  /** Success, a figure counting up. */
  t4: 520,
} as const;

/** Content after skeletons comes in one after the other, this far apart (at most six). */
export const STAGGER = 40;

/** A dot of the data flow along one connection of the canvas (design concept 7.3). */
export const FLOW_DOT_MS = 900;

/** Leaving takes 0.7 of the time of coming, to the nearest 10 ms (200 → 140, 320 → 220). */
export function exitDuration(duration: number): number {
  return Math.round((duration * 0.7) / 10) * 10;
}

export const EASE = {
  /** Everything that appears or answers. */
  out: 'cubic-bezier(0.22, 0.8, 0.24, 1)',
  /** Closing, leaving. */
  in: 'cubic-bezier(0.5, 0, 0.9, 0.4)',
  /** Moving from one place to another (the register's stroke, a segment's thumb). */
  inOut: 'cubic-bezier(0.6, 0, 0.2, 1)',
} as const;

/** The tokens as CSS variables (theme.ts, `cssVariablesResolver`). */
export const MOTION_VARIABLES: Record<string, string> = {
  '--bd-ease': EASE.out,
  '--bd-ease-in': EASE.in,
  '--bd-ease-inout': EASE.inOut,
  '--bd-t1': `${DURATION.t1}ms`,
  '--bd-t2': `${DURATION.t2}ms`,
  '--bd-t3': `${DURATION.t3}ms`,
  '--bd-t4': `${DURATION.t4}ms`,
  '--bd-stagger': `${STAGGER}ms`,
};

/** A transition as Mantine takes it: the styles in and out (not one of its named ones). */
type Transition = Exclude<MantineTransition, string>;

/** Leaving uses the closing curve; coming the curve Mantine is given (`var(--bd-ease)`). */
const LEAVE = { transitionTimingFunction: 'var(--bd-ease-in)' };

/**
 * Dialogs, menus, popovers and tooltips: they grow 2 % and fade in. A dialog grows from its
 * centre, a menu from the corner of its trigger (global.css sets the origin from the side
 * Mantine placed it on).
 */
export const growIn: Transition = {
  in: { opacity: 1, transform: 'scale(1)' },
  out: { opacity: 0, transform: 'scale(0.98)', ...LEAVE },
  transitionProperty: 'transform, opacity',
};

/**
 * Drawers come 24 px from the side they hang on and fade in, instead of travelling the whole
 * width; the sheet on phones comes up from the bottom edge. The distance is the variable
 * `--bd-drawer-from`, which theme.ts sets per side.
 */
export const slideIn: Transition = {
  in: { opacity: 1, transform: 'translate(0, 0)' },
  out: { opacity: 0, transform: 'var(--bd-drawer-from, translate(0, 0))', ...LEAVE },
  transitionProperty: 'transform, opacity',
};

/** Where a drawer comes from, per side (design concept 7.2). */
export const DRAWER_FROM = {
  left: 'translate(-24px, 0)',
  right: 'translate(24px, 0)',
  top: 'translate(0, -24px)',
  bottom: 'translate(0, 100%)',
} as const;

/** Mantine's `transitionProps` for an element that comes in `duration` and leaves in 0.7 of it. */
export function transitionProps(transition: Transition, duration: number) {
  return {
    transition,
    duration,
    exitDuration: exitDuration(duration),
    timingFunction: 'var(--bd-ease)',
  };
}

/**
 * A dialog or drawer that is loaded on first use mounts already open, and Mantine then shows it
 * at once instead of letting it come in. Passed through this, it opens from its second render
 * on, so its first opening moves like every later one.
 */
export function useOpenedAfterMount(opened: boolean): boolean {
  // Two passes of effects: in the first one Mantine's portal and transition come into being
  // (closed), in the second one they open.
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (stage < 2) {
      setStage(stage + 1);
    }
  }, [stage]);
  return stage === 2 && opened;
}
