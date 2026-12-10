/**
 * The frame of a page (wireframe 2, design concept 5.2): the width of its template, the page's
 * side margin (`--app-page-pad`, 32 px, 16 px on phones), 32 px above the content and 64 px
 * below it. Every template starts at the same left edge. On phones it keeps room below the
 * content for a floating ActionBar, so that the bar never covers the end of the page.
 *
 * The editor and the data preparation are edge to edge and do not use it.
 */
import type { ReactNode } from 'react';
import { Container, type ContainerProps } from '@mantine/core';
import { PAGE_WIDTHS } from '@/theme';
import classes from './PageShell.module.css';

export type PageTemplate = keyof typeof PAGE_WIDTHS;

export interface PageShellProps extends Omit<ContainerProps, 'size' | 'fluid'> {
  /**
   * `list` (1140 px: my networks, trainings, agent activity), `detail` (1320 px: a result, a
   * comparison), `settings` (1140 px) or `flow` (720 px: a wizard on a page of its own).
   */
  template?: PageTemplate;
  children: ReactNode;
}

export function PageShell({ template = 'list', className, children, ...others }: PageShellProps) {
  return (
    <Container
      {...others}
      size={PAGE_WIDTHS[template]}
      className={className ? `${classes.root} ${className}` : classes.root}
      data-template={template}
    >
      {children}
    </Container>
  );
}
