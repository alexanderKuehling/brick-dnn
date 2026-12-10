import { useMediaQuery } from '@mantine/hooks';

/**
 * Below Mantine's `sm` (768 px): the phone layout of the page templates (wireframe 1.2). The
 * same query as the `@media` rules of the layout modules, read on the first render, so that a
 * phone never shows the desktop layout for a moment.
 */
export const PHONE_QUERY = '(max-width: 47.99em)';

export function usePhone(): boolean {
  return useMediaQuery(PHONE_QUERY, false, { getInitialValueInEffect: false });
}
