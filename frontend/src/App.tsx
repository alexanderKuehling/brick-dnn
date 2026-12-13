import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import '@xyflow/react/dist/style.css';
import './global.css';

import { lazy, Suspense } from 'react';
import { BrowserRouter, Route } from 'react-router-dom';
import { AppShell } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { AuthProvider } from './auth/AuthContext';
import { PricingPage } from './billing/PricingPage';
import { BuilderPage } from './builder/BuilderPage';
import { AppHeader, HEADER_HEIGHT } from './components/AppHeader';
import { DocumentTitle } from './components/DocumentTitle';
import { EDITOR_PATH, RedirectToEditor } from './components/RedirectToEditor';
import { RequireAuth } from './components/RequireAuth';
import { MAIN_ID, SkipLink } from './components/SkipLink';
import { DataPage } from './data/DataPage';
import { RunPage } from './experiments/RunPage';
import { RunsPage } from './experiments/RunsPage';
import { SharedComparisonPage } from './experiments/SharedComparisonPage';
import { LocalizedMantineProvider, LocalizedModalsProvider } from './i18n/mantine';
import { ImageLabelingPage } from './labeling/ImageLabelingPage';
import { LegalPage } from './legal/LegalPage';
import { MonitoredRoutes } from './monitoring';
import { DURATION } from './motion';
import { AuthorizePage } from './oauth/AuthorizePage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { LoginPage } from './pages/LoginPage';
import { NetworksPage, RedirectToNetworks } from './pages/NetworksPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RegisterPage } from './pages/RegisterPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';
import { RedirectToSettings, SettingsPage } from './settings/SettingsPage';
import { SharedNetworkPage } from './sharing/SharedNetworkPage';
import toastClasses from './components/theme/Notification.module.css';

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
            <AppShell header={{ height: HEADER_HEIGHT }} padding={0}>
              <AppShell.Header>
                <AppHeader />
              </AppShell.Header>
              <AppShell.Main id={MAIN_ID} tabIndex={-1}>
                <MonitoredRoutes>
                  <Route path={EDITOR_PATH} element={<BuilderPage />} />
                  {/* `/` is the landing page (frontend/landing/); in the app it leads to the editor. */}
                  <Route path="/" element={<RedirectToEditor />} />
                  {/* One route, so switching preparations keeps the page (and its state). */}
                  {/* Labeling images (docs/labeling.md): before /data/:prepId, own data only. */}
                  <Route
                    path="/data/labels/:id"
                    element={
                      <RequireAuth>
                        <ImageLabelingPage />
                      </RequireAuth>
                    }
                  />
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
                  {LayoutDemo && (
                    <Route
                      path="/__layout"
                      element={
                        <Suspense fallback={null}>
                          <LayoutDemo />
                        </Suspense>
                      }
                    />
                  )}
                  <Route path="*" element={<NotFoundPage />} />
                </MonitoredRoutes>
              </AppShell.Main>
            </AppShell>
          </BrowserRouter>
        </AuthProvider>
      </LocalizedModalsProvider>
    </LocalizedMantineProvider>
  );
}
