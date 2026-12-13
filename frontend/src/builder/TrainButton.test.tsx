/** "Train": whether the network can be trained, what comes next, how far a training is. */
import { act, render, screen, userEvent } from '@test-utils';
import { afterEach, vi } from 'vitest';
import type { Analysis } from '@/api/types';
import { setLanguage } from '@/i18n';
import { ANALYSIS, queuedSummary, summary } from '@/training/fixtures';
import { PhoneActionBar, TrainButton, trainState, type TrainState } from './TrainButton';

const PROBLEMS: Analysis = {
  ...ANALYSIS,
  valid: false,
  errors: [
    { node: 'conv', message: 'Conv2d expects a 3-D (channels, height, width) input.' },
    { node: 'fc', message: 'Linear has no incoming connection.' },
  ],
};

function renderButton(state: TrainState) {
  const onClick = vi.fn();
  render(<TrainButton state={state} onClick={onClick} tour="train" />);
  return onClick;
}

afterEach(async () => {
  await act(() => setLanguage('en', { save: false }));
});

describe('trainState', () => {
  const ready = { run: null, empty: false, analysis: ANALYSIS, dataChosen: true };

  it('tells what stands in the way, in this order: a running training, no layers, problems', () => {
    const run = summary();
    expect(trainState({ ...ready, run, analysis: PROBLEMS })).toEqual({ kind: 'running', run });
    expect(trainState({ ...ready, empty: true, analysis: null })).toEqual({ kind: 'empty' });
    expect(trainState({ ...ready, analysis: PROBLEMS })).toEqual({ kind: 'problems', count: 2 });
  });

  it('points to the data next while the demo data is chosen', () => {
    expect(trainState({ ...ready, dataChosen: false })).toEqual({ kind: 'chooseData' });
    expect(trainState(ready)).toEqual({ kind: 'ready' });
  });

  it('lets the training panel tell more while the network is checked or cannot be', () => {
    expect(trainState({ ...ready, analysis: null, dataChosen: false })).toEqual({ kind: 'ready' });
  });
});

describe('TrainButton', () => {
  it('trains a network that checks out', async () => {
    const onClick = renderButton({ kind: 'ready' });
    const button = screen.getByRole('button', { name: 'Train' });
    expect(button).toHaveAttribute('data-variant', 'filled');
    expect(button).toHaveAttribute('data-tour', 'train');
    await userEvent.hover(button);
    expect(
      await screen.findByText('Train this network on the server (Ctrl+Enter)')
    ).toBeInTheDocument();
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('says that the data is chosen next', async () => {
    const onClick = renderButton({ kind: 'chooseData' });
    const button = screen.getByRole('button', { name: 'Train Then choose the data' });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('cannot train before the problems are fixed, and says so on the button', () => {
    renderButton({ kind: 'problems', count: 2 });
    expect(screen.getByRole('button', { name: 'Train Fix 2 problems first' })).toBeDisabled();
  });

  it('cannot train an empty canvas', () => {
    renderButton({ kind: 'empty' });
    expect(screen.getByRole('button', { name: 'Train Add layers first' })).toBeDisabled();
  });

  it('shows how far the running training is and opens it', async () => {
    const run = summary({ epochs: 20, epochs_done: 9 });
    const onClick = renderButton({ kind: 'running', run });
    const button = screen.getByRole('button', { name: 'Training… 45% Epoch 10/20' });
    await userEvent.hover(button);
    expect(await screen.findByText('Training “Small CNN”: Epoch 10/20')).toBeInTheDocument();
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('shows the place of a queued training', () => {
    renderButton({ kind: 'running', run: queuedSummary() });
    expect(screen.getByRole('button', { name: 'Queued #3' })).toBeEnabled();
  });

  it('speaks German', async () => {
    await act(() => setLanguage('de', { save: false }));
    const { unmount } = render(
      <TrainButton state={{ kind: 'problems', count: 1 }} onClick={vi.fn()} tour="train" />
    );
    expect(screen.getByRole('button', { name: 'Trainieren 1 Problem beheben' })).toBeDisabled();
    unmount();
    const run = summary({ epochs: 20, epochs_done: 9 });
    render(<TrainButton state={{ kind: 'running', run }} onClick={vi.fn()} tour="train" />);
    // German puts a (narrow, non-breaking) space before the percent sign.
    expect(screen.getByRole('button', { name: /^Training … 45\s% Epoche 10\/20$/ })).toBeEnabled();
  });
});

describe('PhoneActionBar', () => {
  it('has "Add a layer", "Show properties" and Train, the guides’ target on phones', async () => {
    const onAddLayer = vi.fn();
    const onShowProperties = vi.fn();
    render(
      <PhoneActionBar
        state={{ kind: 'chooseData' }}
        onTrain={vi.fn()}
        onAddLayer={onAddLayer}
        onShowProperties={onShowProperties}
        layersOpen={false}
        propertiesOpen
      />
    );
    expect(document.querySelector('[data-tour="train-icon"]')).toHaveTextContent(
      'Train Then choose the data'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add a layer' }));
    expect(onAddLayer).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Add a layer' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show properties' }));
    expect(onShowProperties).toHaveBeenCalled();
  });

  it('only shows the properties to viewers', () => {
    render(
      <PhoneActionBar
        state={{ kind: 'ready' }}
        onTrain={vi.fn()}
        onAddLayer={vi.fn()}
        onShowProperties={vi.fn()}
        layersOpen={false}
        propertiesOpen={false}
        readOnly
      />
    );
    expect(screen.getByRole('button', { name: 'Properties' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a layer' })).not.toBeInTheDocument();
    expect(document.querySelector('[data-tour="train-icon"]')).toBeNull();
  });
});
