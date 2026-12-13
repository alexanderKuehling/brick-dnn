/** Phase C of labeling: groups of similar items (L8). */
import { render, screen, userEvent, waitFor } from '@test-utils';
import { vi } from 'vitest';
import { api, type LabelGroups, type LabelJob } from '@/api';
import { IMAGE_SET } from './fixtures';
import { GroupsPanel } from './MorePanels';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return { ...actual, api: { labeling: { sets: { startJob: vi.fn() } } } };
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
