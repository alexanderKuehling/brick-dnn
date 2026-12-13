import { filesFor, preloadScript, type ChunkInfo } from './preload.ts';

function chunk(fileName: string, imports: string[], moduleIds: string[], css: string[] = []) {
  return {
    type: 'chunk',
    fileName,
    isEntry: fileName === 'assets/index.js',
    imports,
    moduleIds,
    viteMetadata: { importedCss: new Set(css) },
  } satisfies ChunkInfo;
}

const CHUNKS = new Map(
  [
    chunk('assets/index.js', ['assets/base.js'], ['/app/src/main.tsx'], ['assets/index.css']),
    chunk('assets/base.js', [], ['/app/node_modules/@mantine/core/index.mjs'], ['assets/base.css']),
    chunk(
      'assets/BuilderPage.js',
      ['assets/base.js', 'assets/flow.js'],
      ['/app/src/builder/BuilderPage.tsx'],
      ['assets/BuilderPage.css', 'assets/base.css']
    ),
    chunk('assets/flow.js', [], ['/app/node_modules/@xyflow/react/index.js'], ['assets/flow.css']),
    chunk('assets/locale-de.js', [], ['/app/src/i18n/locales/de/index.ts']),
  ].map((c) => [c.fileName, c])
);

/** Run the script in this page (jsdom) at `path`; the links it added to the head. */
function run(script: string, path: string): string[] {
  document.head.querySelectorAll('link').forEach((link) => link.remove());
  window.history.replaceState(null, '', path);
  new Function(script.replace(/^<script>|<\/script>$/g, ''))();
  return [...document.head.querySelectorAll('link')].map(
    (link) =>
      `${link.rel}${link.getAttribute('as') ? `:${link.getAttribute('as')}` : ''} ${link.getAttribute('href')}`
  );
}

describe('preloading the chunks of the first page', () => {
  it('names the chunks of a page that the entry does not load anyway', () => {
    expect(filesFor('src/builder/BuilderPage.tsx', CHUNKS, '/')).toEqual({
      scripts: ['/assets/BuilderPage.js', '/assets/flow.js'],
      styles: ['/assets/BuilderPage.css', '/assets/flow.css'],
    });
    expect(filesFor('src/main.tsx', CHUNKS, '/')).toBeNull();
    expect(filesFor('src/nowhere.tsx', CHUNKS, '/')).toBeNull();
  });

  it('loads the page it is on and, in German, the German texts', () => {
    const script = preloadScript(
      [['^\\/app\\/?$', filesFor('src/builder/BuilderPage.tsx', CHUNKS, '/')!]],
      filesFor('src/i18n/locales/de/index.ts', CHUNKS, '/')
    );
    expect(run(script, '/app')).toEqual([
      'modulepreload /assets/BuilderPage.js',
      'modulepreload /assets/flow.js',
      'preload:style /assets/BuilderPage.css',
      'preload:style /assets/flow.css',
    ]);
    expect(run(script, '/runs')).toEqual([]);
    localStorage.setItem('brickdnn:language', 'de');
    expect(run(script, '/runs')).toEqual(['modulepreload /assets/locale-de.js']);
    localStorage.setItem('brickdnn:language', 'en');
    expect(run(script, '/runs')).toEqual([]);
    localStorage.removeItem('brickdnn:language');
    window.history.replaceState(null, '', '/');
  });
});
