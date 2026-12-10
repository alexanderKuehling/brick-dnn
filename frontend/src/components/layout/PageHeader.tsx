/**
 * The head of a page (wireframe 2.1 and 2.2, design concept 5.2): an optional way back, the
 * page's one h1 in the display face, its state on the right, a line of facts, one sentence on
 * what the page is for, and the page's primary action at the lower right. On phones the
 * primary action floats at the bottom of the screen instead (a sticky ActionBar), where the
 * thumb is; a page whose actions are an ActionBar of their own gives none here.
 */
import type { ReactNode } from 'react';
import { IconChevronLeft } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { Text, Title } from '@mantine/core';
import { ActionBar, ActionButton, type PageAction } from './ActionBar';
import { usePhone } from './usePhone';
import classes from './PageHeader.module.css';

export interface PageHeaderProps {
  /** The page's name: its only h1. */
  title: ReactNode;
  /** One sentence on what the page is for. */
  sentence?: ReactNode;
  /** The page's primary action (filled): at most one per view. */
  primary?: PageAction;
  /** The page one level up ("All trainings of …"). */
  back?: { label: string; to: string };
  /** Facts about the thing the page shows, joined with " · " ("MNIST · 6 epochs · 2 min"). */
  meta?: ReactNode;
  /** Its state, e.g. a StatusLabel, on the right of the title. */
  status?: ReactNode;
}

export function PageHeader({ title, sentence, primary, back, meta, status }: PageHeaderProps) {
  const phone = usePhone();
  return (
    <div className={classes.root}>
      {back && (
        <Link to={back.to} className={classes.back}>
          <IconChevronLeft size={14} stroke={2} aria-hidden />
          {back.label}
        </Link>
      )}
      <div className={classes.row}>
        <div className={classes.text}>
          <div className={classes.titleRow}>
            <Title order={1} className={classes.title}>
              {title}
            </Title>
            {status && <div className={classes.status}>{status}</div>}
          </div>
          {meta && <Text className={classes.meta}>{meta}</Text>}
          {sentence && <Text className={classes.sentence}>{sentence}</Text>}
        </div>
        {primary && !phone && (
          <ActionButton action={primary} size="md" className={classes.primary} />
        )}
      </div>
      {primary && phone && <ActionBar primary={primary} sticky />}
    </div>
  );
}
