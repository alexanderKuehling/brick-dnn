/** Labeling together (phase E): sharing, assigning and the agreement. */
import { render, screen, userEvent, waitFor } from '@test-utils';
import { vi } from 'vitest';
import { api, type LabelTeam, type Project } from '@/api';
import { IMAGE_SET } from './fixtures';
import { TeamDialog } from './TeamDialog';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      projects: { list: vi.fn() },
      labeling: { sets: { team: vi.fn(), share: vi.fn(), assign: vi.fn() } },
    },
  };
});

const TEAM: LabelTeam = {
  shared_in: [{ id: 3, name: 'Parts team' }],
  people: [
    { id: 1, username: 'ada', role: 'owner', assigned: 0, done: 0 },
    { id: 2, username: 'bob', role: 'editor', assigned: 40, done: 12 },
  ],
  unassigned_open: 160,
  agreement: {
    reviewed: 8,
    agreement: 0.875,
    kappa: 0.75,
    pairs: [{ labeler: 'ada', reviewer: 'bob', items: 8, agreement: 0.875, kappa: 0.75 }],
    disagreements: [
      { item: 'img_07.png', label: 'scratch', by: 'ada', review: 'good', reviewer: 'bob' },
    ],
  },
};

it('shows who labels, gives items and the agreement', async () => {
  vi.mocked(api.labeling.sets.team).mockResolvedValue(TEAM);
  vi.mocked(api.labeling.sets.assign).mockResolvedValue(TEAM);
  vi.mocked(api.projects.list).mockResolvedValue([
    { id: 3, name: 'Parts team', role: 'owner' } as Project,
  ]);
  const user = userEvent.setup();
  render(<TeamDialog opened onClose={vi.fn()} labelSet={IMAGE_SET} onChanged={vi.fn()} />);
  expect(await screen.findByText('Parts team')).toBeVisible();
  expect(screen.getByRole('table', { name: 'Who labels' })).toHaveTextContent('bob');
  expect(
    screen.getByText(/^8 labels with a second opinion: 8\d(\.\d)? ?% agree, Cohen’s κ 0\.75\.$/)
  ).toBeVisible();
  expect(screen.getByText('img_07.png: scratch (ada), good (bob)')).toBeVisible();
  await user.click(screen.getByRole('combobox', { name: 'Give open items to' }));
  await user.click(await screen.findByRole('option', { name: 'bob' }));
  await user.click(screen.getByRole('button', { name: 'Give' }));
  await waitFor(() =>
    expect(api.labeling.sets.assign).toHaveBeenCalledWith(5, { username: 'bob', count: 50 })
  );
});

it('lets members look without sharing or giving items', async () => {
  vi.mocked(api.labeling.sets.team).mockResolvedValue(TEAM);
  render(
    <TeamDialog
      opened
      onClose={vi.fn()}
      labelSet={{ ...IMAGE_SET, role: 'editor' }}
      onChanged={vi.fn()}
    />
  );
  expect(await screen.findByText('Parts team')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Give' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Stop sharing' })).toBeNull();
});
