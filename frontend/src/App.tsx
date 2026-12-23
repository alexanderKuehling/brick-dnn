import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import '@xyflow/react/dist/style.css';
import './global.css';

import { lazy, Suspense } from 'react';
import { BrowserRouter, Route } from 'react-router-dom';
import { AppShell } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { AuthProvider } from './auth/AuthContext';
import { AppHeader, HEADER_HEIGHT } from './components/AppHeader';
import { DocumentTitle } from './components/DocumentTitle';
import { PageEntrance } from './components/flow/pageTransition';
import { RouteFallback } from './components/layout/RouteFallback';
import { EDITOR_PATH, RedirectToEditor } from './components/RedirectToEditor';
import { RequireAuth } from './components/RequireAuth';
import { MAIN_ID, SkipLink } from './components/SkipLink';
import { LocalizedMantineProvider, LocalizedModalsProvider } from './i18n/mantine';
import { lazyPage } from './lazyPage';
import { MonitoredRoutes } from './monitoring';
import { DURATION } from './motion';
import toastClasses from './components/theme/Notification.module.css';

// Every page is a chunk of its own, loaded when it is opened: the editor's first paint does not
// wait for the data page, the results, the settings and their charts, and theirs not for the
// editor. app.html starts loading the chunks of the page it opens with (landing/preload.ts).
const BuilderPage = lazyPage(() => import('./builder/BuilderPage'), 'BuilderPage');
const DataPage = lazyPage(() => import('./data/DataPage'), 'DataPage');
const ImageLabelingPage = lazyPage(
  () => import('./labeling/ImageLabelingPage'),
  'ImageLabelingPage'
);
const RunsPage = lazyPage(() => import('./experiments/RunsPage'), 'RunsPage');
const RunPage = lazyPage(() => import('./experiments/RunPage'), 'RunPage');
const SharedComparisonPage = lazyPage(
  () => import('./experiments/SharedComparisonPage'),
  'SharedComparisonPage'
);
const NetworksPage = lazyPage(() => import('./pages/NetworksPage'), 'NetworksPage');
const RedirectToNetworks = lazyPage(() => import('./pages/NetworksPage'), 'RedirectToNetworks');
const SettingsPage = lazyPage(() => import('./settings/SettingsPage'), 'SettingsPage');
const RedirectToSettings = lazyPage(() => import('./settings/SettingsPage'), 'RedirectToSettings');
const PricingPage = lazyPage(() => import('./billing/PricingPage'), 'PricingPage');
const LegalPage = lazyPage(() => import('./legal/LegalPage'), 'LegalPage');
const AuthorizePage = lazyPage(() => import('./oauth/AuthorizePage'), 'AuthorizePage');
const SharedNetworkPage = lazyPage(
  () => import('./sharing/SharedNetworkPage'),
  'SharedNetworkPage'
);
const LoginPage = lazyPage(() => import('./pages/LoginPage'), 'LoginPage');
const RegisterPage = lazyPage(() => import('./pages/RegisterPage'), 'RegisterPage');
const ForgotPasswordPage = lazyPage(
  () => import('./pages/ForgotPasswordPage'),
  'ForgotPasswordPage'
);
const ResetPasswordPage = lazyPage(() => import('./pages/ResetPasswordPage'), 'ResetPasswordPage');
const VerifyEmailPage = lazyPage(() => import('./pages/VerifyEmailPage'), 'VerifyEmailPage');
const NotFoundPage = lazyPage(() => import('./pages/NotFoundPage'), 'NotFoundPage');

/**
 * Every layout building block on one page (components/layout), during development only: the
 * build replaces `import.meta.env.DEV` with false and leaves the page out.
 */
const LayoutDemo = import.meta.env.DEV
  ? lazy(() => import('./components/layout/LayoutDemo').then((m) => ({ default: m.LayoutDemo })))
  : null;

export default function App() {
  return (
    <LocalizedMantineProvider defaultColorScheme="auto">
      <LocalizedModalsProvider>
        {/* Toasts: at the bottom right, clear of the editor's toolbar and its Train button; on
            phones at the bottom above the bar there. They close after 4 s (wireframe 4.4) and
            rise and fade in 200 ms (Notification.module.css). */}
        <Notifications
          position="bottom-right"
          autoClose={4000}
          transitionDuration={DURATION.t2}
          classNames={{ root: toastClasses.container, notification: toastClasses.motion }}
        />
        <AuthProvider>
          <BrowserRouter>
            <SkipLink />
            <DocumentTitle />
            <PageEntrance id={MAIN_ID} />
            <AppShell header={{ height: HEADER_HEIGHT }} padding={0}>
              <AppShell.Header>
                <AppHeader />
              </AppShell.Header>
              <AppShell.Main id={MAIN_ID} tabIndex={-1}>
                <Suspense fallback={<RouteFallback />}>
                  <MonitoredRoutes>
                    <Route path={EDITOR_PATH} element={<BuilderPage />} />
                    {/* `/` is the landing page (frontend/landing/); in the app it leads to the editor. */}
                    <Route path="/" element={<RedirectToEditor />} />
                    {/* Labeling images (docs/labeling.md): before /data/:prepId, own data only. */}
                    <Route
                      path="/data/labels/:id"
                      element={
                        <RequireAuth>
                          <ImageLabelingPage />
                        </RequireAuth>
                      }
                    />
                    {/* One route, so switching preparations keeps the page (and its state). */}
                    <Route path="/data/:prepId?" element={<DataPage />} />
                    <Route
                      path="/networks"
                      element={
                        <RequireAuth>
                          <NetworksPage />
                        </RequireAuth>
                      }
                    />
                    {/* The old address of my networks, from bookmarks and links. */}
                    <Route path="/projects" element={<RedirectToNetworks />} />
                    {/* Every run side by side: the experiment tracker (docs/experiments.md).
                      Visitors see the examples of the guest demo there, read only. */}
                    <Route path="/runs" element={<RunsPage />} />
                    {/* A training's results on a page of its own: it can be reloaded and shared
                      (an example of the guest demo also without an account). */}
                    <Route path="/runs/:id" element={<RunPage />} />
                    {/* Runs compared and shared with a read-only link: no account needed. */}
                    <Route path="/compare/:token" element={<SharedComparisonPage />} />
                    {/* The account, the plan and the agents: one page with a section each. */}
                    <Route
                      path="/settings/:section?"
                      element={
                        <RequireAuth>
                          <SettingsPage />
                        </RequireAuth>
                      }
                    />
                    {/* The old addresses of these sections, from bookmarks, e-mails and the return
                      from the payment provider (with their query and fragment). */}
                    <Route path="/account" element={<RedirectToSettings />} />
                    <Route path="/tokens" element={<RedirectToSettings section="agents" />} />
                    <Route path="/activity" element={<RedirectToSettings section="activity" />} />
                    {/* Plans and prices, on a server that sells some (docs/billing.md). */}
                    <Route path="/pricing" element={<PricingPage />} />
                    {/* Markdown files the operator puts on the server (docs/privacy.md). */}
                    <Route path="/imprint" element={<LegalPage page="imprint" />} />
                    <Route path="/privacy" element={<LegalPage page="privacy" />} />
                    <Route path="/terms" element={<LegalPage page="terms" />} />
                    <Route path="/refund" element={<LegalPage page="refund" />} />
                    {/* How accessible the app is (docs/accessibility.md). */}
                    <Route path="/accessibility" element={<LegalPage page="accessibility" />} />
                    {/* Apps (e.g. Claude) send the browser here to connect to the MCP server. */}
                    <Route
                      path="/oauth/authorize"
                      element={
                        <RequireAuth>
                          <AuthorizePage />
                        </RequireAuth>
                      }
                    />
                    {/* A network shared with a link: viewing needs no account. */}
                    <Route path="/share/:token" element={<SharedNetworkPage />} />
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/register" element={<RegisterPage />} />
                    {/* Links from e-mails: a forgotten password, confirming the address. */}
                    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                    <Route path="/reset-password" element={<ResetPasswordPage />} />
                    <Route
                      path="/verify-email"
                      element={
                        <RequireAuth>
                          <VerifyEmailPage />
                        </RequireAuth>
                      }
                    />
                    {LayoutDemo && <Route path="/__layout" element={<LayoutDemo />} />}
                    <Route path="*" element={<NotFoundPage />} />
                  </MonitoredRoutes>
                </Suspense>
              </AppShell.Main>
            </AppShell>
          </BrowserRouter>
        </AuthProvider>
      </LocalizedModalsProvider>
    </LocalizedMantineProvider>
  );
}
