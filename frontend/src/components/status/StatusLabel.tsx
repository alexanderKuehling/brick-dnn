/**
 * A state as a sign and a word (docs/design/design-concept.md, 4.4), in place of a tinted pill:
 * "◷ Waiting", "◔ Running Epoch 4/30", "✓ Completed", "! Failed", "■ Stopped". No container and
 * no fill; the colour is in the sign, and only for errors in the word too. The word is the
 * accessible text, the sign is hidden from screen readers.
 */
import type { ComponentPropsWithRef, ReactNode } from 'react';
import { StatusGlyph, type StatusKind } from './StatusGlyph';
import classes from './Status.module.css';

export interface StatusLabelProps extends Omit<ComponentPropsWithRef<'span'>, 'children'> {
  kind: StatusKind;
  /** The word: "Completed", "Valid", "Ready". */
  children: ReactNode;
  /** Quieter text after the word, e.g. "Epoch 4/30" or "421.6k parameters". */
  detail?: ReactNode;
  /** Running: the share done (0 to 1), drawn as the arc of the ring. */
  progress?: number | null;
  /** `md` for the title of a result, `sm` (default) in lists, bars and tables. */
  size?: 'sm' | 'md';
}

export function StatusLabel({
  kind,
  children,
  detail,
  progress,
  size = 'sm',
  className,
  ...others
}: StatusLabelProps) {
  return (
    <span
      className={className ? `${classes.label} ${className}` : classes.label}
      data-kind={kind}
      data-size={size}
      {...others}
    >
      <StatusGlyph kind={kind} progress={progress} />
      <span className={classes.word}>{children}</span>
      {detail !== undefined && detail !== null && detail !== false && (
        <span className={classes.detail}>{detail}</span>
      )}
    </span>
  );
}
