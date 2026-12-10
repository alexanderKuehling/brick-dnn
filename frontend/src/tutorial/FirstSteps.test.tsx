/**
 * The first-steps tutorial: it cannot be closed (Escape, clicks beside it), "Skip section"
 * goes exactly one section ahead and ends it after the last one, "I only want to connect
 * Claude" leaves it, the demo training plays back without any request to the training API,
 * and a reload goes on where it was.
 */
import { act, fireEvent, render, screen, userEvent, waitFor } from '@test-utils';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { GraphDocument } from '@/api';
import { resetBillingInfo } from '@/billing/useBillingInfo';
import { DEMO_EPOCHS, DEMO_RUN_ID, demoRun } from './demoRun';
import { FirstSteps, type FirstStepsProps } from './FirstSteps';
import { loadProgress, saveProgress, stepIndex, STEPS } from './steps';

const DOC: GraphDocument = {
  version: 1,
  nodes: [{ id: 'in', type: 'Input', params: { shape: [1, 28, 28] }, position: { x: 0, y: 0 } }],
  edges: [],
};

const requests: string[] = [];

beforeEach(() => {
  localStorage.clear();
  requests.length = 0;
  resetBillingInfo();
  // Every request the tutorial makes is recorded; none may go to the training API.
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      requests.push(String(url));
      return new Response(JSON.stringify({ detail: 'Not found.' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    })
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderTutorial(props: Partial<FirstStepsProps> = {}) {
  const onEnd = vi.fn();
  const onLoadExample = vi.fn();
  const view = render(
    <MemoryRouter>
      <FirstSteps
        userId={7}
        doc={DOC}
        networkName="Small CNN (MNIST)"
        valid
        analyzing={false}
        exampleName="Small CNN (MNIST)"
        exampleOnCanvas={false}
        onLoadExample={onLoadExample}
        onEnd={onEnd}
        playbackMs={300}
        {...props}
      />
    </MemoryRouter>
  );
  return { ...view, onEnd, onLoadExample };
}

const card = () => screen.getByRole('dialog');
const title = (name: string) => screen.findByRole('heading', { name });
const next = () => userEvent.click(screen.getByRole('button', { name: 'Next' }));
const skip = () => userEvent.click(screen.getByRole('button', { name: 'Skip section' }));
const currentSection = () =>
  screen.getByRole('list', { name: 'First steps with Brick DNN' }).querySelector('[aria-current]')
    ?.textContent;

test('cannot be closed: no close button, Escape and clicks beside it do nothing', async () => {
  const { onEnd } = renderTutorial();
  expect(await title('Welcome to Brick DNN!')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /close/i })).not.toBeInTheDocument();
  expect(currentSection()).toBe('Data');
  expect(card()).toHaveTextContent('1/2');

  fireEvent.keyDown(window, { key: 'Escape' });
  await userEvent.keyboard('{Escape}');
  await userEvent.click(document.body);
  fireEvent.click(screen.getByTestId('first-steps').querySelector('div')!);

  expect(screen.getByRole('heading', { name: 'Welcome to Brick DNN!' })).toBeInTheDocument();
  expect(onEnd).not.toHaveBeenCalled();
});

test('skipping goes exactly one section ahead, and after the last one ends the tutorial', async () => {
  const { onEnd } = renderTutorial({ exampleOnCanvas: true });
  await title('Welcome to Brick DNN!');

  await skip();
  expect(await title('A network on the canvas')).toBeInTheDocument();
  expect(currentSection()).toBe('Build model');
  expect(card()).toHaveTextContent('1/3');

  // From the middle of a section: the start of the next one, not further.
  await next();
  expect(await title('Shapes are checked as you build')).toBeInTheDocument();
  expect(card()).toHaveTextContent('2/3');
  await skip();
  expect(await title('Train it')).toBeInTheDocument();
  expect(currentSection()).toBe('Train');
  expect(onEnd).not.toHaveBeenCalled();

  await skip();
  expect(onEnd).toHaveBeenCalledWith('skipped');
  expect(loadProgress(7).step).toBe(0); // Nothing left to resume.
});

test('"I only want to connect Claude" ends it on any step', async () => {
  const { onEnd } = renderTutorial();
  await title('Welcome to Brick DNN!');
  await next();
  await userEvent.click(screen.getByRole('button', { name: 'I only want to connect Claude' }));
  expect(onEnd).toHaveBeenCalledWith('connect_agent');
});

test('goes through every step, plays the demo run back and completes', async () => {
  const { onEnd, onLoadExample, rerender } = renderTutorial();
  await title('Welcome to Brick DNN!');
  await next();
  await title('Where the data comes from');
  await next();

  // The example step waits for the example on the canvas.
  await title('A network on the canvas');
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Load the small CNN' }));
  expect(onLoadExample).toHaveBeenCalled();
  rerender(
    <MemoryRouter>
      <FirstSteps
        userId={7}
        doc={DOC}
        networkName="Small CNN (MNIST)"
        valid
        analyzing={false}
        exampleName="Small CNN (MNIST)"
        exampleOnCanvas
        onLoadExample={onLoadExample}
        onEnd={onEnd}
        playbackMs={300}
      />
    </MemoryRouter>
  );
  expect(await screen.findByText('Loaded: “Small CNN (MNIST)”')).toBeInTheDocument();
  await next();
  await title('Shapes are checked as you build');
  expect(screen.getByText('All shapes fit.')).toBeInTheDocument();
  await next();
  await title('Your network as code');
  await next();

  // Training: the demo panel, the built-in dataset, then the playback.
  await title('Train it');
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Open training' }));
  const panel = await screen.findByTestId('demo-training');
  expect(panel).toHaveTextContent('Demo run: no compute used');
  const start = screen.getByRole('button', { name: 'Train (demo)' });
  expect(start).toBeDisabled();
  await userEvent.click(screen.getByRole('radio', { name: /MNIST/ }));
  await userEvent.click(start);
  expect(
    await screen.findByText('Done! Next: what the result tells you.', {}, { timeout: 3000 })
  ).toBeInTheDocument();
  expect(panel).toHaveTextContent('Completed');
  expect(panel).toHaveTextContent('4 cores');
  await next();
  await title('The result');
  await next();
  await title('Compute and plans');
  await next();
  await title('Work together with AI agents');
  await next();
  await title('You are all set');
  expect(screen.queryByRole('button', { name: 'Skip section' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Finish' }));

  expect(onEnd).toHaveBeenCalledWith('completed');
  // The demo run never reached the server.
  expect(requests.filter((url) => url.includes('/api/training'))).toEqual([]);
});

test('a reload goes on where it was', async () => {
  saveProgress(7, { step: stepIndex('results'), example: true });
  renderTutorial();
  expect(await title('The result')).toBeInTheDocument();
  // The finished demo run is shown again.
  expect(await screen.findByTestId('demo-training')).toHaveTextContent('Completed');
  await next();
  await waitFor(() => expect(loadProgress(7).step).toBe(stepIndex('usage')));
});

test('the editor shortcuts wait while it is open', async () => {
  renderTutorial();
  await title('Welcome to Brick DNN!');
  const outside = vi.fn();
  document.addEventListener('keydown', outside);
  act(() => {
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true })
    );
  });
  document.removeEventListener('keydown', outside);
  expect(outside).not.toHaveBeenCalled();
});

test('the demo run is played back from the recording', () => {
  const options = { graph: DOC, name: 'Small CNN', startedAt: 0 };
  expect(demoRun(0, options).status).toBe('preparing');
  const half = demoRun(0.5, options);
  expect(half.status).toBe('running');
  expect(half.id).toBe(DEMO_RUN_ID);
  expect(half.state?.history.length).toBeGreaterThan(0);
  expect(half.state?.history.length).toBeLessThan(DEMO_EPOCHS);
  expect(half.has_weights).toBe(false);
  const done = demoRun(1, options);
  expect(done.status).toBe('completed');
  expect(done.state?.history).toHaveLength(DEMO_EPOCHS);
  expect(done.metrics?.test_accuracy).toBeGreaterThan(0.95);
  expect(done.usage?.cores).toBe(4);
  expect(STEPS).toHaveLength(10);
});

test('a replay starts at the beginning, can be closed and keeps nothing', async () => {
  saveProgress(7, { step: stepIndex('code'), example: true });
  const onClose = vi.fn();
  const { onEnd } = renderTutorial({ replay: true, onClose });
  // From the start, not where the tutorial that is due stopped.
  expect(await title('Welcome to Brick DNN!')).toBeInTheDocument();
  await next();
  await title('Where the data comes from');
  expect(loadProgress(7).step).toBe(stepIndex('code'));

  await userEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  await userEvent.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledTimes(2);
  // A click beside the card (on the highlighted canvas, say) does not close it.
  fireEvent.click(screen.getByTestId('first-steps').querySelector('[role="presentation"]')!);
  expect(onClose).toHaveBeenCalledTimes(2);
  expect(screen.getByTestId('first-steps')).toBeInTheDocument();

  // Skipping still works section by section; the end only tells the caller.
  await skip();
  await title('A network on the canvas');
  await userEvent.click(screen.getByRole('button', { name: 'I only want to connect Claude' }));
  expect(onEnd).toHaveBeenCalledWith('connect_agent');
  expect(loadProgress(7).step).toBe(stepIndex('code'));
  expect(requests.filter((url) => url.includes('/tutorial/'))).toEqual([]);
});

test('the tutorial that is due has no close button', async () => {
  renderTutorial();
  await title('Welcome to Brick DNN!');
  expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
});
