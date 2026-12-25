import { useEffect, useRef, useState } from 'react';
import { matchPath, useLocation } from 'react-router-dom';
import { VisuallyHidden } from '@mantine/core';
import { i18n, useLanguage } from '@/i18n';
import { isSection, sectionLabel } from '@/settings/sections';

/** The page each address shows, for the window title ("Data · Brick DNN"). */
const PAGES: [pattern: string, title: (params: Record<string, string | undefined>) => string][] = [
  ['/app', () => i18n.t('nav.builder')],
  // The page names the window after the label set once it is loaded.
  ['/data/labels/:id', () => i18n.t('a11y.titles.labeling')],
  ['/data/:prepId?', () => i18n.t('nav.data')],
  ['/networks', () => i18n.t('nav.myNetworks')],
  ['/runs', () => i18n.t('nav.runs')],
  // The page names the window after the run once it is loaded.
  ['/runs/:id', () => i18n.t('training.page.title')],
  ['/compare/:token', () => i18n.t('a11y.titles.comparison')],
  // A section of the settings by its name ("Plan & usage"), the list by the page's.
  [
    '/settings/:section?',
    ({ section }) => (isSection(section) ? sectionLabel(section) : i18n.t('settings.title')),
  ],
  ['/pricing', () => i18n.t('nav.pricing')],
  ['/imprint', () => i18n.t('legal.labels.imprint')],
  ['/privacy', () => i18n.t('legal.labels.privacy')],
  ['/terms', () => i18n.t('legal.labels.terms')],
  ['/refund', () => i18n.t('legal.labels.refund')],
  ['/accessibility', () => i18n.t('legal.labels.accessibility')],
  ['/oauth/authorize', () => i18n.t('a11y.titles.authorize')],
  ['/share/:token', () => i18n.t('a11y.titles.shared')],
  ['/login', () => i18n.t('nav.logIn')],
  ['/register', () => i18n.t('nav.signUp')],
  ['/forgot-password', () => i18n.t('auth.forgot.title')],
  ['/reset-password', () => i18n.t('auth.reset.title')],
  ['/verify-email', () => i18n.t('auth.verify.title')],
  ['/', () => i18n.t('nav.builder')],
];

/** The window title of a page of the app. */
export function pageTitle(pathname: string): string {
  for (const [pattern, title] of PAGES) {
    const match = matchPath(pattern, pathname);
    if (match) {
      return i18n.t('a11y.titles.format', { page: title(match.params) });
    }
  }
  const page = i18n.t('auth.notFound.title');
  return i18n.t('a11y.titles.format', { page });
}

/**
 * Names the window after the page (WCAG 2.4.2) and, after a navigation inside the app, says
 * the new page's name politely: screen readers announce a page load, not a route change.
 */
export function DocumentTitle() {
  const { pathname } = useLocation();
  const language = useLanguage();
  const [announced, setAnnounced] = useState('');
  const first = useRef(true);
  useEffect(() => {
    const title = pageTitle(pathname);
    document.title = title;
    if (first.current) {
      first.current = false;
    } else {
      setAnnounced(title);
    }
  }, [pathname, language]);
  return (
    <VisuallyHidden aria-live="polite" aria-atomic="true">
      {announced}
    </VisuallyHidden>
  );
}
