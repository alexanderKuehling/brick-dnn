/** Phase C of labeling: groups of similar items (L8), rules for table rows (L9), wrong labels (L10), spreading labels (L11). */
import { render, screen, userEvent, waitFor } from '@test-utils';
import { vi } from 'vitest';
import { api, type LabelGroups, type LabelJob } from '@/api';
import { IMAGE_SET } from './fixtures';
import { ErrorSearchPanel, GroupsPanel, RulesEditor, SpreadPanel } from './MorePanels';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return { ...actual, api: { labeling: { sets: { startJob: vi.fn(), rules: vi.fn() } } } };
});

const GROUPS: LabelGroups = {
  job: 4,
  finished_at: null,
  embedding: 'pixels',
  summary: [
    { group: 0, size: 120, confirmed: 30, majority: 'scratch', majority_share: 0.9 },
    { group: 1, size: 80, confirmed: 0, majority: null, majority_share: null },
  ],
};

it('makes groups and shows one of them', async () => {
  const job = { id: 7, kind: 'groups', status: 'queued' } as LabelJob;
  vi.mocked(api.labeling.sets.startJob).mockResolvedValue(job);
  const onStarted = vi.fn();
  const onShow = vi.fn();
  const user = userEvent.setup();
  render(
    <GroupsPanel
      labelSet={IMAGE_SET}
      onStarted={onStarted}
      busy={false}
      groups={GROUPS}
      current={null}
      onShow={onShow}
    />
  );
  await user.click(screen.getByRole('button', { name: 'Make groups' }));
  await waitFor(() => expect(onStarted).toHaveBeenCalledWith(job));
  expect(api.labeling.sets.startJob).toHaveBeenCalledWith(5, { kind: 'groups', count: undefined });
  await user.click(screen.getByRole('button', { name: /Group 1 · mostly scratch/ }));
  expect(onShow).toHaveBeenCalledWith(0);
  expect(screen.getByText('Similar by the colours and shapes of the small images.')).toBeVisible();
});

it('shows what rules would do and applies them', async () => {
  const report = {
    rules: [{ id: 'r1', name: 'Free', matches: 40, checked: 30, agrees: 27, accuracy: 0.9 }],
    covered: 12,
    contradictions: 2,
    contradiction_examples: [],
    saved: [],
  };
  vi.mocked(api.labeling.sets.rules).mockResolvedValue(report);
  const onApplied = vi.fn();
  const user = userEvent.setup();
  const table = {
    ...IMAGE_SET,
    kind: 'table' as const,
    target: 'churned',
    rules: [
      {
        id: 'r1',
        name: 'Free',
        value: 'true',
        conditions: [{ column: 'plan', op: '==' as const, value: 'free' }],
        enabled: true,
      },
    ],
  };
  render(<RulesEditor labelSet={table} columns={['plan', 'tickets']} onApplied={onApplied} />);
  expect(await screen.findByText('40 rows · agrees with 27 of 30 known')).toBeVisible();
  expect(screen.getByRole('table', { name: 'What the rules would do' })).toHaveTextContent('12');
  await user.click(screen.getByRole('button', { name: 'Suggest 12 labels' }));
  await waitFor(() => expect(onApplied).toHaveBeenCalled());
  expect(api.labeling.sets.rules).toHaveBeenLastCalledWith(5, { rules: table.rules, apply: true });
});

it('searches for wrong labels and shows the doubtful ones', async () => {
  vi.mocked(api.labeling.sets.startJob).mockResolvedValue({ id: 8 } as LabelJob);
  const onShow = vi.fn();
  const user = userEvent.setup();
  render(
    <ErrorSearchPanel
      labelSet={IMAGE_SET}
      onStarted={vi.fn()}
      busy={false}
      flagged={3}
      showing={false}
      onShow={onShow}
    />
  );
  await user.click(screen.getByRole('button', { name: 'Search' }));
  expect(api.labeling.sets.startJob).toHaveBeenCalledWith(5, { kind: 'errors' });
  await user.click(screen.getByRole('switch', { name: 'Show 3 doubtful items' }));
  expect(onShow).toHaveBeenCalledWith(true);
});

it('spreads the confirmed labels with the chosen method', async () => {
  vi.mocked(api.labeling.sets.startJob).mockResolvedValue({ id: 9 } as LabelJob);
  const user = userEvent.setup();
  render(<SpreadPanel labelSet={IMAGE_SET} onStarted={vi.fn()} busy={false} />);
  await user.click(screen.getByText('Self-training'));
  await user.click(screen.getByRole('button', { name: 'Suggest' }));
  expect(api.labeling.sets.startJob).toHaveBeenCalledWith(5, {
    kind: 'semi',
    method: 'self_training',
  });
});

it('groups photos by the pretrained model where the server has it', async () => {
  vi.mocked(api.labeling.sets.startJob).mockResolvedValue({ id: 10 } as LabelJob);
  const user = userEvent.setup();
  render(
    <GroupsPanel
      labelSet={IMAGE_SET}
      onStarted={vi.fn()}
      busy={false}
      groups={null}
      current={null}
      onShow={vi.fn()}
      pretrained
    />
  );
  expect(screen.getByRole('combobox', { name: 'Compare by' })).toHaveValue(
    'Pretrained model (photos)'
  );
  await user.click(screen.getByRole('button', { name: 'Make groups' }));
  expect(api.labeling.sets.startJob).toHaveBeenLastCalledWith(5, {
    kind: 'groups',
    count: undefined,
    embedding: 'pretrained',
  });
});
