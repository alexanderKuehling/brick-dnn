/**
 * Vite plugin for the static pages: the landing pages `/` (English) and `/de/` (German) and the
 * content pages (pages.ts: examples, guides, the German pricing page) are plain HTML made at
 * build time, without the React app; the editor and every other page of the app are served
 * from app.html.
 *
 * - Build: index.html (the app's page) is written as app.html; the static pages, their
 *   stylesheet, fonts and images (hashed, under assets/), robots.txt, sitemap.xml and llms.txt
 *   are added, and so are the app's pages with their text in them (appPages.ts: app.html with
 *   /pricing or a legal page in it, under prerendered/). The result is checked (check.ts): a
 *   broken page fails the build.
 * - `vite` (development) and `vite preview` serve the same addresses as nginx.conf does in
 *   production: the static pages at their paths (a path without its trailing slash redirected
 *   to the one with it), /?example=… redirected to /app?…, the app everywhere else. `vite preview`
 *   serves the app's pages of appPages.ts too, but cannot include the legal texts (nginx does
 *   that with SSI), so they show without them, as without the backend.
 */
import { readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { appShellPages, renderAppShell } from './appPages.ts';
import { checkDist } from './check.ts';
import { IMAGE_DIR, LOGO, OG_IMAGE, readImage, shotFiles } from './images.ts';
import { allPages, contentShotIds, renderContentPage, type PageMeta } from './pages.ts';
import {
  CONTENT,
  renderLlms,
  renderPage,
  renderRobots,
  renderSecurityTxt,
  renderSitemap,
  shotIds,
  type Assets,
} from './render.ts';
import { EDITOR_PARAM, EDITOR_PATH, SECURITY_TXT_PATH, SITE_URL, type Lang } from './site.ts';

const CSS_FILE = join(import.meta.dirname, 'landing.css');
/** The app's self-hosted fonts (src/fonts/, docs/design/design-concept.md section 10). */
export const FONT_DIR = join(import.meta.dirname, '..', 'src', 'fonts');
/** The fonts every page needs for its first screen (preloaded): Inter and Fraunces. */
export const PRELOADED_FONTS = ['inter-var-latin.woff2', 'fraunces-display-500-latin.woff2'];
/** Where development serves the stylesheet, fonts and images (the build hashes them instead). */
const DEV_PREFIX = '/@landing/';

/**
 * Comments and needless white space out of the stylesheet. Its only strings are font names
 * and the url() of its fonts, which have no white space or characters it touches.
 */
export function minifyCss(css: string): string {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{};,>])\s*/g, '$1')
    .replace(/:\s+/g, ':')
    .replace(/;}/g, '}')
    .replace(/\(\s+/g, '(')
    .replace(/\s+\)/g, ')')
    .trim();
}

/**
 * The stylesheet with the address of each font it names: `url('inter-var-latin.woff2')` in
 * landing.css is a file of src/fonts/, which `url` gives its address (hashed in the build).
 */
export function landingCss(
  url: (name: string, data: Buffer) => string,
  css = readFileSync(CSS_FILE, 'utf8')
): string {
  return css.replace(
    /url\('([\w.-]+\.woff2)'\)/g,
    (_, name: string) => `url('${url(name, readFileSync(join(FONT_DIR, name)))}')`
  );
}

function assets(lang: Lang, url: (name: string, data: Buffer | string) => string): Assets {
  const og = readImage(OG_IMAGE);
  const logo = readImage(LOGO);
  const css = landingCss(url);
  const images: Assets['images'] = {};
  for (const id of new Set([...shotIds(CONTENT[lang]), ...contentShotIds(lang)])) {
    images[id] = {
      sources: shotFiles(id, lang).map((file) => ({
        src: url(file.name, readImage(file.name).data),
        width: file.width,
        height: file.height,
      })),
    };
  }
  return {
    css: url('landing.css', css),
    fonts: PRELOADED_FONTS.map((name) => url(name, readFileSync(join(FONT_DIR, name)))),
    favicon: '/favicon.svg',
    logo: { src: url(LOGO, logo.data), ...logo.size },
    images,
    ogImage: { src: url(OG_IMAGE, og.data), ...og.size },
  };
}

const TEXT_FILES: Record<string, { type: string; render: () => string }> = {
  'robots.txt': { type: 'text/plain', render: renderRobots },
  'sitemap.xml': { type: 'application/xml', render: renderSitemap },
  'llms.txt': { type: 'text/plain', render: renderLlms },
  [SECURITY_TXT_PATH.slice(1)]: { type: 'text/plain', render: () => renderSecurityTxt() },
};

const CONTENT_TYPES: Record<string, string> = {
  css: 'text/css',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  woff2: 'font/woff2',
};

function send(res: ServerResponse, type: string, body: string | Buffer): void {
  res.statusCode = 200;
  const binary = type.startsWith('image/') || type.startsWith('font/');
  res.setHeader('Content-Type', binary ? type : `${type}; charset=utf-8`);
  res.setHeader('Cache-Control', 'no-cache');
  res.end(body);
}

function redirect(res: ServerResponse, status: number, location: string): void {
  res.statusCode = status;
  res.setHeader('Location', location);
  res.end();
}

const PAGES = new Map(allPages().map((page) => [page.path, page]));
const APP_SHELLS = new Map(appShellPages().map((page) => [page.path, page]));

/** The static page at a path, if any. */
export function staticPage(path: string): PageMeta | null {
  return PAGES.get(path) ?? null;
}

/** The HTML of a static page. */
export function renderStatic(page: PageMeta, pageAssets: Assets): string {
  return page.kind === 'home'
    ? renderPage(page.lang, pageAssets)
    : renderContentPage(page, pageAssets);
}

/**
 * The redirects of nginx.conf: `/?example=…` → `/app?…` (links into the editor; any other
 * query shows the landing page), a static page's
 * path without its trailing slash → with it (`/de` → `/de/`, `/examples/unet` →
 * `/examples/unet/`, keeping the query). Returns whether it answered.
 */
function redirects(req: IncomingMessage, res: ServerResponse): boolean {
  const [path, query] = (req.url ?? '/').split(/\?(.*)/s);
  if (path === '/' && query && new URLSearchParams(query).get(EDITOR_PARAM)) {
    redirect(res, 302, `${EDITOR_PATH}?${query}`);
    return true;
  }
  if (!path.endsWith('/') && PAGES.has(`${path}/`)) {
    redirect(res, 301, `${path}/${query ? `?${query}` : ''}`);
    return true;
  }
  return false;
}

/** Requests for a page (not a file, the API or Vite's own modules). */
function isPageRequest(req: IncomingMessage, path: string): boolean {
  return (
    (req.method === 'GET' || req.method === 'HEAD') &&
    !/\.[a-z0-9]+$/i.test(path) &&
    !/^\/(api|admin|static|\.well-known|@|node_modules|src)(\/|$)/.test(path)
  );
}

export function landingPages(): Plugin {
  return {
    name: 'brickdnn:landing',
    enforce: 'post',

    // The app's page (index.html) names its preview image with the address of the site.
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', SITE_URL),

    configureServer(server) {
      // Before Vite's own middlewares, so that / is not the app's index.html.
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '/').split('?')[0];
        if (path.startsWith(DEV_PREFIX)) {
          const name = path.slice(DEV_PREFIX.length);
          const extension = name.split('.').pop() ?? '';
          try {
            const body =
              name === 'landing.css'
                ? landingCss((font) => `${DEV_PREFIX}${font}`)
                : readFileSync(join(extension === 'woff2' ? FONT_DIR : IMAGE_DIR, name));
            send(res, CONTENT_TYPES[extension] ?? 'application/octet-stream', body);
          } catch {
            next();
          }
          return;
        }
        if (redirects(req, res)) {
          return;
        }
        const page = staticPage(path);
        if (page) {
          send(
            res,
            'text/html',
            renderStatic(
              page,
              assets(page.lang, (name) => `${DEV_PREFIX}${name}`)
            )
          );
          return;
        }
        const text = TEXT_FILES[path.slice(1)];
        if (text) {
          send(res, text.type, text.render());
          return;
        }
        next(); // Everything else is the app (Vite serves index.html for its pages).
      });
    },

    configurePreviewServer(server) {
      // dist/ as nginx serves it: the app's pages from app.html.
      server.middlewares.use((req, res, next) => {
        const [path, query] = (req.url ?? '/').split(/\?(.*)/s);
        if (redirects(req, res)) {
          return;
        }
        const page = staticPage(path) ?? APP_SHELLS.get(path);
        if (page) {
          // The file of the page, as nginx serves it (try_files …/index.html).
          req.url = `/${page.file}${query ? `?${query}` : ''}`;
        } else if (isPageRequest(req, path)) {
          req.url = `/app.html${query ? `?${query}` : ''}`;
        }
        next();
      });
    },

    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const app = bundle['index.html'];
        if (!app || app.type !== 'asset') {
          this.error('index.html (the app) is not in the build');
        }
        delete bundle['index.html'];
        this.emitFile({ type: 'asset', fileName: 'app.html', source: app.source });

        // Every file once, also when both pages use it.
        const emitted = new Map<string, string>();
        const url = (name: string, data: Buffer | string) => {
          if (!emitted.has(name)) {
            const source = name.endsWith('.css') ? minifyCss(String(data)) : data;
            const ref = this.emitFile({ type: 'asset', name, source });
            emitted.set(name, `/${this.getFileName(ref)}`);
          }
          return emitted.get(name)!;
        };
        for (const page of allPages()) {
          this.emitFile({
            type: 'asset',
            fileName: page.file,
            source: renderStatic(page, assets(page.lang, url)),
          });
        }
        for (const page of appShellPages()) {
          this.emitFile({
            type: 'asset',
            fileName: page.file,
            source: renderAppShell(String(app.source), page, assets(page.lang, url)),
          });
        }
        for (const [fileName, text] of Object.entries(TEXT_FILES)) {
          this.emitFile({ type: 'asset', fileName, source: text.render() });
        }
      },
    },

    writeBundle(options) {
      const problems = options.dir ? checkDist(options.dir) : ['no output directory'];
      if (problems.length) {
        this.error(`Landing pages: ${problems.join('; ')}`);
      }
    },
  };
}
