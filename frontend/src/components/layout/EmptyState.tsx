/**
 * What a list or a page shows while there is nothing in it, or when it could not be loaded
 * (wireframe 4.3, design concept 4.9): a fine line drawing, a title in the display face, one
 * sentence, and the one action that leads to the next step; optionally a quieter link ("How
 * does it work?"). The drawing is decoration and hidden from screen readers.
 *
 * `art="bricks"` (default): two bricks, the second dashed with a "+", for "nothing here yet";
 * its action is the primary one (filled). `art="error"`: the sign of a failure, for a list that
 * could not be loaded; its action is a secondary "Try again".
 */
import type { ReactNode } from 'react';
import { Paper } from '@mantine/core';
import { StatusGlyph } from '@/components/status';
import classes from './EmptyState.module.css';

/** Two bricks joined by a line, the second one still to come: 1.25 px in the field line. */
function Bricks() {
  return (
    <svg
      className={classes.bricks}
      width="76"
      height="54"
      viewBox="0 0 76 54"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-art="bricks"
    >
      <rect x="4" y="5" width="38" height="17" rx="5" />
      <path d="M12 13.5h13" />
      <rect x="34" y="32" width="38" height="17" rx="5" strokeDasharray="3 3.6" />
      <path d="M23 22v12.5a6 6 0 0 0 6 6h5" />
      <path d="M53 37v7M49.5 40.5h7" className={classes.plus} />
    </svg>
  );
}

export interface EmptyStateProps {
  /** What is missing, or what went wrong ("No network saved yet"). */
  title: ReactNode;
  /** One sentence: what to do next, or what happened. */
  text: ReactNode;
  /** The one action: filled for "nothing yet", a default button for "Try again". */
  action: ReactNode;
  /** A quieter link next to it, e.g. to a guide. */
  secondary?: ReactNode;
  art?: 'bricks' | 'error';
  /** The level of the title: 2 right under the page title (default), 3 inside a section. */
  order?: 2 | 3 | 4;
  /** On a card of its own (white, hairline) instead of directly on the page. */
  withBorder?: boolean;
}

export function EmptyState({
  title,
  text,
  action,
  secondary,
  art = 'bricks',
  order = 2,
  withBorder = false,
}: EmptyStateProps) {
  const Heading = `h${order}` as 'h2' | 'h3' | 'h4';
  const content = (
    <div className={classes.root} data-art={art}>
      <div className={classes.art}>
        {art === 'error' ? <StatusGlyph kind="failed" size={26} /> : <Bricks />}
      </div>
      <Heading className={classes.title}>{title}</Heading>
      <p className={classes.text}>{text}</p>
      <div className={classes.actions}>
        {action}
        {secondary}
      </div>
    </div>
  );
  return withBorder ? (
    <Paper withBorder className={classes.card}>
      {content}
    </Paper>
  ) : (
    content
  );
}
