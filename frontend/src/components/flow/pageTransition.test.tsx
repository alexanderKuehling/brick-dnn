import { render, screen, userEvent } from '@test-utils';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, vi } from 'vitest';
import { loadStepPage } from '@/stepPages';
import { PageEntrance, useStepNavigation } from './pageTransition';

vi.mock('@/stepPages', () => ({ loadStepPage: vi.fn(() => null) }));

function Where() {
  return <p>at {useLocation().pathname}</p>;
}

function StepLinks() {
  const go = useStepNavigation();
  return (
    <>
      <Link to="/runs" onClick={go('/runs', null, 'forward')}>
        Results
      </Link>
      <Link to="/data" onClick={go('/data', null, 'forward')}>
        Data
      </Link>
      <Link
        to="/app"
        onClick={go('/app', null, 'back', (event) => {
          event.preventDefault(); // the editor opens its panel instead
        })}
      >
        Training
      </Link>
    </>
  );
}

function renderSteps() {
  render(
    <MemoryRouter initialEntries={['/data']}>
      <main id="main" />
      <PageEntrance id="main" />
      <StepLinks />
      <Routes>
        <Route path="*" element={<Where />} />
      </Routes>
    </MemoryRouter>
  );
}

afterEach(() => {
  // @ts-expect-error: jsdom has none; a test may add one.
  delete document.startViewTransition;
  document.documentElement.removeAttribute('data-flow-direction');
});

describe('Changing the step', () => {
  it('navigates inside a view transition where the browser has them', async () => {
    const finished = Promise.resolve();
    const start = vi.fn((update: () => void) => {
      update();
      expect(document.documentElement).toHaveAttribute('data-flow-direction', 'forward');
      return { finished } as unknown as ViewTransition;
    });
    document.startViewTransition = start as unknown as typeof document.startViewTransition;
    renderSteps();
    await userEvent.click(screen.getByRole('link', { name: 'Results' }));
    expect(start).toHaveBeenCalledTimes(1);
    expect(screen.getByText('at /runs')).toBeInTheDocument();
    await finished;
    await Promise.resolve();
    expect(document.documentElement).not.toHaveAttribute('data-flow-direction');
  });

  it('waits for the chunk of a page that was not open yet', async () => {
    let loaded = () => {};
    vi.mocked(loadStepPage).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        loaded = resolve;
      })
    );
    const start = vi.fn((update: () => void) => {
      update();
      return { finished: Promise.resolve() } as unknown as ViewTransition;
    });
    document.startViewTransition = start as unknown as typeof document.startViewTransition;
    renderSteps();
    await userEvent.click(screen.getByRole('link', { name: 'Results' }));
    expect(loadStepPage).toHaveBeenLastCalledWith('/runs');
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByText('at /data')).toBeInTheDocument();
    loaded();
    expect(await screen.findByText('at /runs')).toBeInTheDocument();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('leaves a click that is taken before alone', async () => {
    const start = vi.fn();
    document.startViewTransition = start as unknown as typeof document.startViewTransition;
    renderSteps();
    await userEvent.click(screen.getByRole('link', { name: 'Training' }));
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByText('at /data')).toBeInTheDocument();
  });

  it('does not move the page of the step that is open', async () => {
    const start = vi.fn();
    document.startViewTransition = start as unknown as typeof document.startViewTransition;
    renderSteps();
    await userEvent.click(screen.getByRole('link', { name: 'Data' }));
    expect(start).not.toHaveBeenCalled();
    expect(screen.getByText('at /data')).toBeInTheDocument();
  });

  it('navigates as before without view transitions, and lets the new page come in', async () => {
    const animate = vi.fn();
    HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
    renderSteps();
    await userEvent.click(screen.getByRole('link', { name: 'Results' }));
    expect(screen.getByText('at /runs')).toBeInTheDocument();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0][0][0]).toEqual({ opacity: 0, transform: 'translateX(12px)' });
  });
});
