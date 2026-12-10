/**
 * A section of a page as a card (design concept 4.7, wireframe 2.5): a head with the section's
 * title, one sentence and its one action on the right, the body, and an optional foot on a
 * slightly sunk surface. White on paper, hairline, radius 16, the first level of depth. A
 * danger zone (`tone="danger"`, e.g. deleting the account) has its title in the colour of
 * errors; its action is an outline button in red.
 *
 * Without a title the card has no head (a settings section on phones, whose title, sentence and
 * action are the page's own): only the body and the foot, and it is not a region of its own.
 */
import { useId, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { Paper } from '@mantine/core';
import classes from './SectionCard.module.css';

export interface SectionCardProps extends Omit<ComponentPropsWithoutRef<'section'>, 'title'> {
  /** The section's name: an h2 under the page's h1. None: a card without a head. */
  title?: ReactNode;
  /** One sentence on what the section is for. */
  description?: ReactNode;
  /** The section's one action (at most one filled button per section). */
  action?: ReactNode;
  /** A foot below the body: a single child sits on the right, two on both sides. */
  footer?: ReactNode;
  tone?: 'danger';
  /** The level of the title: 2 under the page title (default), 3 inside another section. */
  order?: 2 | 3;
  children?: ReactNode;
}

export function SectionCard({
  title,
  description,
  action,
  footer,
  tone,
  order = 2,
  children,
  className,
  ...others
}: SectionCardProps) {
  const id = useId();
  const Heading = order === 3 ? 'h3' : 'h2';
  const headless = title === undefined || title === null;
  return (
    <Paper
      component={headless ? 'div' : 'section'}
      withBorder
      {...others}
      aria-labelledby={headless ? undefined : (others['aria-labelledby'] ?? `${id}-title`)}
      className={className ? `${classes.root} ${className}` : classes.root}
      data-tone={tone}
      data-headless={headless || undefined}
    >
      {!headless && (
        <div className={classes.header}>
          <div className={classes.heading}>
            <Heading id={`${id}-title`} className={classes.title}>
              {title}
            </Heading>
            {description && <p className={classes.description}>{description}</p>}
          </div>
          {action && <div className={classes.action}>{action}</div>}
        </div>
      )}
      {children !== undefined && children !== null && (
        <div className={classes.body}>{children}</div>
      )}
      {footer && <div className={classes.footer}>{footer}</div>}
    </Paper>
  );
}
