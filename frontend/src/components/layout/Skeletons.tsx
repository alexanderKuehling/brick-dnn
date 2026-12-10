/**
 * What a list shows while it loads (wireframe 4.3, design concept 4.9): grey shapes of what is
 * coming, cards for cards and rows for rows, on the sunk surface, pulsing by opacity. They
 * appear after 150 ms, so that a fast answer does not flicker. Screen readers hear one line
 * ("Loading the runs") instead of the shapes.
 */
import { Paper, Skeleton, VisuallyHidden } from '@mantine/core';
import classes from './Skeletons.module.css';

interface SkeletonsProps {
  /** What is loading, for screen readers ("Loading your networks"). */
  label: string;
}

/** Cards in a grid: a preview, a title and a line of facts, and a foot with a button. */
export function CardSkeletons({
  label,
  count = 3,
  preview = true,
}: SkeletonsProps & { count?: number; preview?: boolean }) {
  return (
    <div className={classes.root} role="status">
      <VisuallyHidden>{label}</VisuallyHidden>
      <div className={classes.grid} aria-hidden>
        {Array.from({ length: count }, (_, index) => (
          <Paper key={index} withBorder className={classes.card}>
            {preview && <Skeleton height={118} radius="md" />}
            <div className={classes.cardBody}>
              <Skeleton height={14} width="58%" radius="sm" />
              <Skeleton height={10} width="80%" radius="sm" mt={10} />
            </div>
            <Skeleton height={30} width={76} radius="md" mt={14} />
          </Paper>
        ))}
      </div>
    </div>
  );
}

/** Rows: a title and a line of facts each, in a card or (`bare`) straight on the page. */
export function RowSkeletons({
  label,
  rows = 5,
  bare = false,
  lead = false,
}: SkeletonsProps & { rows?: number; bare?: boolean; lead?: boolean }) {
  const content = Array.from({ length: rows }, (_, index) => (
    <div key={index} className={classes.row}>
      {lead && <Skeleton height={18} width={18} radius="sm" className={classes.lead} />}
      <div className={classes.rowText}>
        <Skeleton height={12} width={`${48 - (index % 3) * 9}%`} radius="sm" />
        <Skeleton height={9} width={`${30 + (index % 2) * 14}%`} radius="sm" mt={9} />
      </div>
      <Skeleton height={12} width={56} radius="sm" />
    </div>
  ));
  return (
    <div className={classes.root} role="status">
      <VisuallyHidden>{label}</VisuallyHidden>
      {bare ? (
        <div aria-hidden>{content}</div>
      ) : (
        <Paper withBorder className={classes.rows} aria-hidden>
          {content}
        </Paper>
      )}
    </div>
  );
}
