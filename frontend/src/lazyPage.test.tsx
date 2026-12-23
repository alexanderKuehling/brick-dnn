import { Suspense } from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { lazyPage } from './lazyPage';

function Page() {
  return <p>The page</p>;
}

describe('lazyPage', () => {
  it('shows the named export once its chunk is there', async () => {
    const Lazy = lazyPage(() => Promise.resolve({ Page }), 'Page');
    render(
      <Suspense fallback={<p>Loading</p>}>
        <Lazy />
      </Suspense>
    );
    expect(await screen.findByText('The page')).toBeInTheDocument();
  });

  it('shows a preloaded page right away, without the fallback', async () => {
    const Lazy = lazyPage(() => Promise.resolve({ Page }), 'Page');
    await Lazy.preload();
    render(
      <Suspense fallback={<p>Loading</p>}>
        <Lazy />
      </Suspense>
    );
    expect(screen.getByText('The page')).toBeInTheDocument();
  });

  it('keeps waiting when a missing chunk reloads the page (the import gives undefined)', async () => {
    const Lazy = lazyPage(
      () => Promise.resolve(undefined as unknown as { Page: typeof Page }),
      'Page'
    );
    render(
      <Suspense fallback={<p>Loading</p>}>
        <Lazy />
      </Suspense>
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.queryByText('The page')).not.toBeInTheDocument();
  });
});
