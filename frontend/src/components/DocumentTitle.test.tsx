/** The names of the pages for the window and for screen readers. */
import appSource from '@/App.tsx?raw';
import { pageTitle } from './DocumentTitle';

it('names every page of the app', () => {
  // Every <Route> with an element of its own; redirects lead to one of them, and
  // /__layout is a page for development.
  const routes = [...appSource.matchAll(/path="([^"*]+)"\s+element={\s*(?:\(\s*)?<(\w+)/g)].filter(
    ([, path, element]) => !element.startsWith('Redirect') && !path.startsWith('/__')
  );
  expect(routes.length).toBeGreaterThan(10);
  const unnamed = routes
    .map(([, path]) => path.replace(/\/:\w+\?/g, '').replace(/:\w+/g, '7'))
    .filter((path) => pageTitle(path) === 'Page not found · Brick DNN');
  expect(unnamed).toEqual([]);
  expect(pageTitle('/nowhere')).toBe('Page not found · Brick DNN');
});

it('names the page of a label set', () => {
  expect(pageTitle('/data/labels/5')).toBe('Label images · Brick DNN');
  expect(pageTitle('/data/5')).toBe('Data · Brick DNN');
});
