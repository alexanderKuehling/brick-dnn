import { sentryVitePlugin } from '@sentry/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { landingPages } from './landing/plugin.ts';

// The oldest browsers the app supports (README.md, "Supported browsers"): the first versions
// with everything its code and styles use, e.g. structuredClone, Array.at and CSS :has().
// Vite rewrites newer syntax for them (JavaScript, and CSS such as range media queries, which
// Safari only knows from 16.4), but adds no missing functions: src/polyfills.ts has those that
// dependencies need.
const BROWSERS = ['chrome105', 'edge105', 'firefox121', 'safari15.4', 'ios15.4'];

// Sentry (docs/monitoring.md, "Readable stack traces in the browser"): Brick DNN's Sentry
// organisation in the EU region and its project for the browser app.
const SENTRY = { org: 'brickdnn', project: 'brickdnn-frontend', url: 'https://de.sentry.io' };

/**
 * The German texts are a chunk of their own, which the app loads before its first render when
 * it starts in German (src/i18n/index.ts). So that this does not wait for the app's own chunk,
 * the page starts loading it at once for the same visitors: a saved choice of German, else a
 * browser whose first language is German (`initialLanguage`).
 */
function preloadGerman() {
  return {
    name: 'brickdnn:preload-german',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        const chunk = bundle && Object.values(bundle).find((file) => file.name === 'locale-de');
        if (!chunk) {
          return html;
        }
        const script =
          '<script>try{var l=localStorage.getItem("brickdnn:language");' +
          'if(l==="de"||(l!=="en"&&/^de/i.test((navigator.languages&&navigator.languages[0])||navigator.language||""))){' +
          'var p=document.createElement("link");p.rel="modulepreload";p.crossOrigin="";' +
          `p.href="/${chunk.fileName}";document.head.appendChild(p)}}catch(e){}</script>`;
        return html.replace('</head>', `    ${script}\n  </head>`);
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  // During development, API calls go to the Django dev server via this proxy. It keeps the
  // Host header (like nginx in production), so that Django builds URLs for this address,
  // e.g. the OAuth endpoints MCP clients sign in with.
  const backend = { target: env.BACKEND_URL || 'http://127.0.0.1:8000', changeOrigin: false };

  // Source maps go to Sentry only when a build has an auth token and a release (the server's
  // image build: frontend/Dockerfile). Without them the build makes no source maps at all, and
  // local builds and CI need no token. The maps are hidden (no sourceMappingURL comment in
  // the bundles) and are not left in dist after the upload, so the site never serves them.
  const release = env.VITE_SENTRY_RELEASE;
  const uploadSourceMaps = Boolean(env.SENTRY_AUTH_TOKEN && release);

  return {
    plugins: [
      react(),
      preloadGerman(),
      // The static landing pages at / and /de/; the app itself is app.html (landing/plugin.ts).
      landingPages(),
      uploadSourceMaps &&
        sentryVitePlugin({
          ...SENTRY,
          authToken: env.SENTRY_AUTH_TOKEN,
          // The release the app reports its errors with (src/monitoring.ts).
          release: { name: release, inject: false, setCommits: false },
          sourcemaps: {
            // The maps never reach dist (deleteSourcemapsAfterUpload), and whatever .map file
            // might be there is deleted after the upload.
            filesToDeleteAfterUpload: ['./dist/**/*.map'],
            deleteSourcemapsAfterUpload: true,
          },
          // No data about this build to Sentry's own telemetry project.
          telemetry: false,
          // A failed upload costs readable stack traces, not the deploy.
          errorHandler: (error) => {
            console.warn(`Sentry: source maps not uploaded: ${error.message}`);
          },
        }),
    ],
    resolve: {
      tsconfigPaths: true,
    },
    server: {
      port: 5173,
      proxy: {
        // Live editing (WebSockets); `manage.py runserver` serves them too.
        '/api/ws': { ...backend, ws: true },
        '/api': backend,
        '/admin': backend,
        '/static': backend,
        // OAuth metadata for MCP clients (docs/mcp.md).
        '/.well-known/oauth-protected-resource': backend,
        '/.well-known/oauth-authorization-server': backend,
      },
    },
    build: {
      target: BROWSERS,
      sourcemap: uploadSourceMaps ? 'hidden' : false,
      chunkSizeWarningLimit: 1500,
      rolldownOptions: {
        output: {
          codeSplitting: {
            // The polyfills in a chunk of their own, which main.tsx's chunk imports first. Inside
            // it they would run only after the chunks it imports (Mantine, React, ...).
            groups: [
              { name: 'polyfills', test: /[\\/]src[\\/]polyfills\.ts$/, priority: 100 },
              // Mantine, with the base stylesheets (Mantine's, React Flow's, global.css), in a
              // chunk that every chunk with components imports: its stylesheet comes first, so
              // the styles of the theme and the components win over the base styles of the same
              // specificity in whichever chunk they end up, as when all were in one file.
              {
                name: 'base',
                test: /[\\/]node_modules[\\/](@mantine[\\/]|@xyflow[\\/]react[\\/]dist[\\/]style\.css)|[\\/]src[\\/]global\.css$/,
                priority: 90,
              },
              // The German texts, loaded only in German (src/i18n/index.ts) and preloaded by
              // app.html for German visitors (preloadGerman below).
              {
                name: 'locale-de',
                test: /[\\/]src[\\/]i18n[\\/]locales[\\/]de[\\/]/,
                priority: 80,
              },
            ],
          },
        },
      },
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: './vitest.setup.mjs',
      // Tests that click through whole forms take about a second alone, but several times
      // longer when all files run in parallel on a small machine (or CI runner).
      testTimeout: 15000,
    },
  };
});
