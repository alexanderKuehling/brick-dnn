// Before everything else, Sentry included: functions that older browsers lack (polyfills.ts).
import './polyfills';

// Errors while the app loads are reported too (docs/monitoring.md).
import ReactDOM from 'react-dom/client';
import App from './App';
import { rememberSignupSource } from './auth/signupSource';
// The language (browser, saved choice) before the first render.
import { i18nReady } from './i18n';
import { rootErrorHandlers } from './monitoring';

// A sign-up link of the website (`?src=agents`): kept for the sign-up only (signupSource.ts).
rememberSignupSource(window.location.search);

// After a deploy, an open page may ask for chunks that are gone (their names change with their
// content): load the page again instead of failing to open a page or a dialog, but not again
// within a minute, so that a chunk that is really missing cannot reload the page in a loop.
window.addEventListener('vite:preloadError', (event) => {
  const key = 'brickdnn:reloaded-for-chunk';
  try {
    if (Date.now() - Number(sessionStorage.getItem(key) ?? 0) < 60_000) {
      return;
    }
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

// German texts are a chunk of their own: render once the start language is there.
void i18nReady.then(() => {
  ReactDOM.createRoot(document.getElementById('root')!, rootErrorHandlers).render(<App />);
});
