// Before everything else, Sentry included: functions that older browsers lack (polyfills.ts).
import './polyfills';

// Errors while the app loads are reported too (docs/monitoring.md).
import ReactDOM from 'react-dom/client';
import App from './App';
// The language (browser, saved choice) before the first render.
import './i18n';

import { rememberSignupSource } from './auth/signupSource';
import { rootErrorHandlers } from './monitoring';

// A sign-up link of the website (`?src=agents`): kept for the sign-up only (signupSource.ts).
rememberSignupSource(window.location.search);

ReactDOM.createRoot(document.getElementById('root')!, rootErrorHandlers).render(<App />);
