/**
 * What the app's page (app.html) starts loading before its own script runs. Each page of the
 * app is a chunk of its own (src/App.tsx, `lazyPage`), and so are the German texts
 * (src/i18n/index.ts). Found only by the app's script, they would load one after the other:
 * first the app's chunk, then the page's. A small script in the page's head asks for the
 * chunks of the page it is on (its JavaScript, the chunks that imports and its stylesheets)
 * and, for German visitors, for the German texts, all together with the app's own chunk.
 */
import type { Plugin } from 'vite';

/** The pages that start with chunks of their own: address pattern and module. */
export const PAGE_MODULES: [RegExp, string][] = [
  [/^\/app\/?$/, 'src/builder/BuilderPage.tsx'],
  [/^\/data\/labels\/[^/]+\/?$/, 'src/labeling/ImageLabelingPage.tsx'],
  [/^\/data(\/|$)/, 'src/data/DataPage.tsx'],
  [/^\/runs\/?$/, 'src/experiments/RunsPage.tsx'],
  [/^\/runs\/[^/]+\/?$/, 'src/experiments/RunPage.tsx'],
  [/^\/networks\/?$/, 'src/pages/NetworksPage.tsx'],
  [/^\/settings(\/|$)/, 'src/settings/SettingsPage.tsx'],
  [/^\/share\//, 'src/sharing/SharedNetworkPage.tsx'],
  [/^\/compare\//, 'src/experiments/SharedComparisonPage.tsx'],
  [/^\/pricing\/?$/, 'src/billing/PricingPage.tsx'],
  [/^\/login\/?$/, 'src/pages/LoginPage.tsx'],
  [/^\/register\/?$/, 'src/pages/RegisterPage.tsx'],
];

/** The module of the German texts (a chunk loaded only in German). */
export const GERMAN_MODULE = 'src/i18n/locales/de/index.ts';

/** What a page needs: its JavaScript files (the chunk and what it imports) and stylesheets. */
export interface Preload {
  scripts: string[];
  styles: string[];
}

/**
 * The script for the head of app.html. `pages` are address patterns (as source) with their
 * files, `german` the files of the German texts. The language follows `initialLanguage` in
 * src/i18n/index.ts: a saved choice, else the browser's first language.
 */
export function preloadScript(pages: [string, Preload][], german: Preload | null): string {
  const body = [
    'var h=document.head;',
    'function a(u,s){var l=document.createElement("link");',
    'l.rel=s?"preload":"modulepreload";if(s)l.setAttribute("as","style");l.crossOrigin="";l.href=u;h.appendChild(l)}',
    'function g(f){f.scripts.forEach(function(u){a(u)});f.styles.forEach(function(u){a(u,1)})}',
    `var P=${JSON.stringify(pages)};`,
    'for(var i=0;i<P.length;i++)if(new RegExp(P[i][0]).test(location.pathname)){g(P[i][1]);break}',
  ];
  if (german) {
    body.push(
      `try{var l=localStorage.getItem("brickdnn:language");`,
      'if(l==="de"||(l!=="en"&&/^de/i.test((navigator.languages&&navigator.languages[0])||navigator.language||"")))',
      `g(${JSON.stringify(german)})}catch(e){}`
    );
  }
  return `<script>(function(){${body.join('')}})()</script>`;
}

/** The parts of an output chunk this plugin reads (Rollup's and Rolldown's are alike). */
export interface ChunkInfo {
  type: 'chunk';
  fileName: string;
  isEntry: boolean;
  imports: string[];
  moduleIds: string[];
  viteMetadata?: { importedCss: Set<string> };
}

/** A chunk with every chunk it imports, directly or not (file names). */
function closure(start: string, chunks: Map<string, ChunkInfo>, into = new Set<string>()) {
  if (!into.has(start)) {
    into.add(start);
    chunks.get(start)?.imports.forEach((file) => closure(file, chunks, into));
  }
  return into;
}

/** The files a module needs beyond those the entry loads anyway; null if it has no chunk. */
export function filesFor(
  module: string,
  chunks: Map<string, ChunkInfo>,
  base: string
): Preload | null {
  const entry = [...chunks.values()].find((chunk) => chunk.isEntry);
  const loaded = entry ? closure(entry.fileName, chunks) : new Set<string>();
  const own = [...chunks.values()].find((chunk) =>
    chunk.moduleIds.some((id) => id.replaceAll('\\', '/').endsWith(`/${module}`))
  );
  if (!own || loaded.has(own.fileName)) {
    return null;
  }
  const files = [...closure(own.fileName, chunks)].filter((file) => !loaded.has(file));
  const styles = new Set<string>();
  files.forEach((file) =>
    chunks.get(file)?.viteMetadata?.importedCss.forEach((css) => styles.add(css))
  );
  const loadedStyles = new Set<string>();
  loaded.forEach((file) =>
    chunks.get(file)?.viteMetadata?.importedCss.forEach((css) => loadedStyles.add(css))
  );
  return {
    scripts: files.map((file) => base + file),
    styles: [...styles].filter((css) => !loadedStyles.has(css)).map((css) => base + css),
  };
}

/** Vite plugin: the script into the head of the app's page (index.html, later app.html). */
export function preloadChunks(): Plugin {
  return {
    name: 'brickdnn:preload-chunks',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) {
          return html;
        }
        const chunks = new Map<string, ChunkInfo>();
        for (const file of Object.values(bundle)) {
          if (file.type === 'chunk') {
            chunks.set(file.fileName, file as unknown as ChunkInfo);
          }
        }
        const pages: [string, Preload][] = [];
        for (const [pattern, module] of PAGE_MODULES) {
          const files = filesFor(module, chunks, '/');
          if (files) {
            pages.push([pattern.source, files]);
          }
        }
        const script = preloadScript(pages, filesFor(GERMAN_MODULE, chunks, '/'));
        return html.replace('</head>', `    ${script}\n  </head>`);
      },
    },
  };
}
