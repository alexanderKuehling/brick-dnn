import { useState } from 'react';
import { render, screen, userEvent, within } from '@test-utils';
import { vi } from 'vitest';
import type { RunDetail } from '@/api/types';
import { settingColumn } from '@/experiments/columns';
import { DOC, detail as runDetail } from './fixtures';
import { augmentText, formatSetting, scheduleText } from './format';
import { RunView } from './RunView';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  toConfig,
  type SettingsValues,
} from './settings';
import { SettingsForm } from './SettingsForm';

function Harness({
  images = true,
  initial = DEFAULT_SETTINGS,
  frozen = false,
}: {
  images?: boolean;
  initial?: SettingsValues;
  frozen?: boolean;
}) {
  const [values, setValues] = useState<SettingsValues>(
    frozen ? { ...initial, feature_training: 'frozen' } : initial
  );
  return (
    <>
      <SettingsForm
        values={values}
        onChange={setValues}
        errors={{}}
        devices={[]}
        defaultDevice={null}
        builtin={false}
        hybrid={frozen ? { model: 'SVC', features: 32, maxRows: null } : null}
        images={images}
      />
      <output>{JSON.stringify(toConfig(values, { images, hybrid: frozen }))}</output>
    </>
  );
}

const config = () => JSON.parse(screen.getByRole('status').textContent ?? '{}');
const advanced = () => screen.getByRole('button', { name: /^Advanced settings/ });
const changes = () => screen.getByRole('group', { name: 'Change the training images' });

afterEach(() => localStorage.clear());

describe('the changes of the training images', () => {
  it('are offered for images, off at first, and sent by their names', async () => {
    render(<Harness />);
    await userEvent.click(advanced());
    const chips = within(changes()).getAllByRole('checkbox');
    expect(chips).toHaveLength(6);
    chips.forEach((chip) => expect(chip).not.toBeChecked());
    expect(config()).not.toHaveProperty('augment');

    await userEvent.click(within(changes()).getByRole('checkbox', { name: 'Rotate (±15°)' }));
    await userEvent.click(within(changes()).getByRole('checkbox', { name: 'Flip left-right' }));
    expect(config().augment).toEqual(['flip_horizontal', 'rotate']);
    await userEvent.click(advanced()); // folded, the summary says so
    expect(screen.getByText(/2 image changes/)).toBeInTheDocument();
  });

  it('are left out for other data and for features that are not trained', async () => {
    const initial: SettingsValues = { ...DEFAULT_SETTINGS, augment: ['zoom'] };
    const { unmount } = render(<Harness images={false} initial={initial} />);
    await userEvent.click(advanced());
    expect(
      screen.queryByRole('group', { name: 'Change the training images' })
    ).not.toBeInTheDocument();
    expect(config()).not.toHaveProperty('augment');
    unmount();

    render(<Harness initial={{ ...initial, lr_schedule: 'cosine' }} frozen />);
    await userEvent.click(advanced());
    expect(
      screen.queryByRole('group', { name: 'Change the training images' })
    ).not.toBeInTheDocument();
    expect(config()).not.toHaveProperty('augment');
    expect(config()).not.toHaveProperty('lr_schedule');
  });
});

describe('the schedule of the learning rate', () => {
  it('is constant at first and sent when it is another one', async () => {
    render(<Harness images={false} />);
    await userEvent.click(advanced());
    const select = screen.getByRole('combobox', { name: 'Learning rate schedule' });
    expect(select).toHaveValue('Constant');
    expect(config()).not.toHaveProperty('lr_schedule');
    await userEvent.click(select);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Constant',
      'Cosine',
      'One cycle',
      'Step decay',
    ]);
    await userEvent.click(screen.getByRole('option', { name: 'One cycle' }));
    expect(config()).toMatchObject({ lr_schedule: 'one_cycle' });
  });

  it('is remembered, and unknown values are not', () => {
    saveSettings({ ...DEFAULT_SETTINGS, lr_schedule: 'step', augment: ['shift', 'rotate'] });
    expect(loadSettings()).toMatchObject({ lr_schedule: 'step', augment: ['rotate', 'shift'] });
    const wrong = { lr_schedule: 'linear', augment: ['mirror'] };
    saveSettings({ ...DEFAULT_SETTINGS, ...wrong } as unknown as SettingsValues);
    expect(loadSettings()).toMatchObject({ lr_schedule: 'constant', augment: [] });
  });
});

describe('a run with both', () => {
  const plain = runDetail();
  const run: RunDetail = {
    ...plain,
    config: { ...plain.config, lr_schedule: 'cosine', augment: { flip_vertical: true, zoom: 0.2 } },
    state: plain.state && {
      ...plain.state,
      history: plain.state.history.map((entry, index) => ({
        ...entry,
        learning_rate: 0.001 / 10 ** index,
      })),
    },
  };

  const view = (shown: RunDetail) => (
    <RunView
      run={shown}
      doc={DOC}
      onBack={vi.fn()}
      onNewTraining={vi.fn()}
      onUpdate={vi.fn()}
      onDeleted={vi.fn()}
      onLoadNetwork={vi.fn()}
    />
  );

  it('says what it was trained with', () => {
    expect(scheduleText(run)).toBe('Cosine');
    expect(augmentText(run)).toBe('Flip upside down, Zoom');
    expect(scheduleText(plain)).toBeNull();
    expect(augmentText(plain)).toBeNull();
    expect(formatSetting('loss', 'dice')).toBe('Dice loss');
    const row = { settings: { augment: 'flip_vertical, zoom', lr_schedule: 'one_cycle' } };
    const text = (key: string) => settingColumn(key).text(row as never);
    expect(text('augment')).toBe('Flip upside down, Zoom');
    expect(text('lr_schedule')).toBe('One cycle');
  });

  it('shows the learning rate of every epoch', async () => {
    const { unmount } = render(view(run));
    await userEvent.click(screen.getByRole('button', { name: 'Values per epoch' }));
    expect(screen.getByRole('columnheader', { name: 'Learning rate' })).toBeInTheDocument();
    expect(screen.getAllByRole('cell', { name: '0.001' }).length).toBeGreaterThan(0);
    unmount();
    render(view(plain));
    await userEvent.click(screen.getByRole('button', { name: 'Values per epoch' }));
    expect(screen.queryByRole('columnheader', { name: 'Learning rate' })).not.toBeInTheDocument();
  });
});
