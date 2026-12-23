/** Labeling table rows: start, the form, the keyboard (concept 5.4, 5.6) and undo. */
import { render, screen, userEvent, waitFor, within } from '@test-utils';
import { beforeEach, vi } from 'vitest';
import { notifications } from '@mantine/notifications';
import { api, type DataPrep, type LabelItem, type LabelSet } from '@/api';
import { TableLabeling } from './TableLabeling';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      labeling: {
        sets: {
          list: vi.fn(),
          get: vi.fn(() => new Promise(() => undefined)),
          insights: vi.fn(() => Promise.resolve({ groups: null })),
          createForTable: vi.fn(),
          items: vi.fn(),
          labels: vi.fn(),
          review: vi.fn(),
        },
      },
    },
  };
});

const PREP = { id: 7, name: 'Churn', source: 3 } as DataPrep;
const COUNTS = { total: 30, open: 2, suggested: 1, confirmed: 0, skipped: 0, given: 27 };

export const LABEL_SET: LabelSet = {
  id: 11,
  name: 'Churn: churn',
  kind: 'table',
  prep: 7,
  prep_name: 'Churn',
  key_column: 'customer',
  target: 'churn',
  task: 'classification',
  classes: [
    { id: 0, name: 'leave', color: '#e8590c', key: '1' },
    { id: 1, name: 'stay', color: '#1c7ed6', key: '2' },
  ],
  guidelines: '',
  n_items: 30,
  size_bytes: 0,
  version: 3,
  datasets: [],
  created_at: null,
  updated_at: null,
  last_used_at: null,
  counts: COUNTS,
  class_counts: {},
  suggested_class_counts: {},
};

const ITEMS: LabelItem[] = [
  {
    item: 'c1',
    position: 0,
    state: 'open',
    label: null,
    values: { customer: 'c1', age: 20, note: 'How do I cancel?', churn: null },
  },
  {
    item: 'c4',
    position: 1,
    state: 'suggested',
    label: {
      value: 'leave',
      state: 'suggested',
      source: 'model',
      confidence: 0.81,
      margin: 0.62,
      run: { id: 'r1', name: 'Training 3', with_suggestions: false },
      origin: '',
      note: '',
      suggested_value: null,
      has_mask: false,
      updated_at: null,
    },
    values: { customer: 'c4', age: 41, note: 'Thanks', churn: null },
  },
];

beforeEach(() => {
  vi.mocked(api.labeling.sets.list).mockResolvedValue([LABEL_SET]);
  vi.mocked(api.labeling.sets.items).mockResolvedValue({
    items: ITEMS,
    total: 2,
    next_cursor: null,
    counts: COUNTS,
    version: 3,
  });
  vi.mocked(api.labeling.sets.labels).mockResolvedValue({
    counts: { ...COUNTS, open: 1, confirmed: 1 },
    version: 4,
  });
});

function show() {
  return render(
    <TableLabeling
      prep={PREP}
      settings={{
        target: 'churn',
        task: 'auto',
        split: { val: 0.15, test: 0.15, seed: 42, stratify: true },
      }}
      columns={[
        { name: 'customer', kind: 'categorical' },
        { name: 'churn', kind: 'categorical' },
      ]}
      onStarted={vi.fn()}
    />
  );
}

it('shows the open row as a form with the classes as a radio group', async () => {
  show();
  const form = await screen.findByRole('region', { name: 'Row c1' });
  expect(within(form).getByText('How do I cancel?')).toBeInTheDocument();
  const group = within(form).getByRole('radiogroup', { name: 'churn' });
  expect(within(group).getAllByRole('radio')).toHaveLength(2);
  expect(screen.getByText(/27 of 30 confirmed/)).toBeInTheDocument();
});

it('labels with the number keys, accepts suggestions with Enter and undoes', async () => {
  const user = userEvent.setup();
  show();
  const form = await screen.findByRole('region', { name: 'Row c1' });
  within(form).getAllByRole('radio')[0].focus();
  await user.keyboard('2');
  expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(11, [
    { item: 'c1', action: 'set', value: 'stay' },
  ]);
  // The next row has a suggestion: Enter accepts it.
  const next = await screen.findByRole('region', { name: 'Row c4' });
  expect(within(next).getByText(/leave · 81/)).toBeInTheDocument();
  within(next).getAllByRole('radio')[0].focus();
  await user.keyboard('{Enter}');
  // Enter on a chip chooses it: that is the same value as the suggestion.
  await waitFor(() => expect(api.labeling.sets.labels).toHaveBeenCalledTimes(2));
  await user.keyboard('{Control>}z{/Control}');
  await waitFor(() =>
    expect(vi.mocked(api.labeling.sets.labels).mock.lastCall?.[1][0]).toMatchObject({
      item: 'c4',
      action: 'restore',
      label: { state: 'suggested', value: 'leave' },
    })
  );
  expect(screen.getByText('c4: suggestion leave.', { exact: false })).toBeInTheDocument();
});

it('skips with S and moves with the arrow keys', async () => {
  const user = userEvent.setup();
  show();
  const form = await screen.findByRole('region', { name: 'Row c1' });
  within(form).getAllByRole('radio')[0].focus();
  await user.keyboard('{ArrowRight}');
  // Arrow keys inside the radio group move between the chips, not the rows.
  expect(screen.getByRole('region', { name: 'Row c1' })).toBeInTheDocument();
  screen.getByRole('button', { name: 'Skip' }).focus();
  await user.keyboard('s');
  expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(11, [{ item: 'c1', action: 'skip' }]);
  expect(await screen.findByRole('region', { name: 'Row c4' })).toBeInTheDocument();
  await user.keyboard('{ArrowLeft}');
  expect(await screen.findByRole('region', { name: 'Row c1' })).toBeInTheDocument();
});

it('starts labeling: target, key column, then the step is added', async () => {
  vi.mocked(api.labeling.sets.list).mockResolvedValue([]);
  vi.mocked(api.labeling.sets.createForTable).mockResolvedValue(LABEL_SET);
  const onStarted = vi.fn();
  const user = userEvent.setup();
  render(
    <TableLabeling
      prep={PREP}
      settings={{
        target: null,
        task: 'auto',
        split: { val: 0.15, test: 0.15, seed: 42, stratify: true },
      }}
      columns={[{ name: 'customer', kind: 'categorical' }]}
      onStarted={onStarted}
    />
  );
  const name = await screen.findByLabelText(/Name of a new target column/);
  await user.type(name, 'risk');
  await user.click(screen.getByRole('radio', { name: 'Numbers (regression)' }));
  await user.click(screen.getByRole('button', { name: 'Start labeling' }));
  await waitFor(() => expect(onStarted).toHaveBeenCalledWith(LABEL_SET));
  expect(api.labeling.sets.createForTable).toHaveBeenCalledWith({
    prep_id: 7,
    target: 'risk',
    key_column: undefined,
    task: 'regression',
  });
});

it('gives second opinions on rows of others without showing their value', async () => {
  const notify = vi.spyOn(notifications, 'show').mockImplementation(() => 'id');
  const shared = { ...LABEL_SET, role: 'editor' as const, shared_in: [{ id: 4, name: 'Team' }] };
  vi.mocked(api.labeling.sets.list).mockResolvedValue([shared]);
  const confirmed: LabelItem = {
    ...ITEMS[1],
    state: 'confirmed',
    label: { ...ITEMS[1].label!, state: 'confirmed', source: 'human', confidence: null },
  };
  vi.mocked(api.labeling.sets.review).mockResolvedValue({ agrees: true });
  show();
  await screen.findByRole('region', { name: 'Row c1' });
  vi.mocked(api.labeling.sets.items).mockResolvedValue({
    items: [confirmed],
    total: 1,
    next_cursor: null,
    counts: COUNTS,
    version: 3,
  });
  await userEvent.click(screen.getByRole('button', { name: 'Label faster' }));
  const toggle = await screen.findByRole('switch', { name: /^Second opinion/ });
  await userEvent.click(toggle);
  await waitFor(() =>
    expect(api.labeling.sets.items).toHaveBeenLastCalledWith(
      11,
      expect.objectContaining({ review: 'pending', state: 'all' }),
      expect.anything()
    )
  );
  const form = await screen.findByRole('region', { name: 'Row c4' });
  const group = within(form).getByRole('radiogroup', { name: 'churn' });
  expect(within(group).getByRole('radio', { name: /leave/ })).not.toBeChecked();
  expect(screen.queryByRole('textbox', { name: /new value/i })).not.toBeInTheDocument();
  await userEvent.click(within(group).getByRole('radio', { name: /stay/ }));
  expect(api.labeling.sets.review).toHaveBeenCalledWith(11, 'c4', 'stay');
  expect(notify).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'Second opinion saved.' })
  );
});
