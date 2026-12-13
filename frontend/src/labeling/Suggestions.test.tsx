/** Phase B of labeling: suggestions of a training and the link on the results page. */
import { render, screen, userEvent, waitFor } from '@test-utils';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import { api, ApiError, type LabelJob } from '@/api';
import { IMAGE_SET } from './fixtures';
import { JobNote } from './JobNote';
import { SuggestDialog } from './SuggestDialog';
import { useSuggestTarget } from './useSuggestTarget';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      labeling: {
        sets: {
          list: vi.fn(),
          suggestOptions: vi.fn(),
          suggest: vi.fn(),
        },
      },
    },
  };
});

const JOB: LabelJob = {
  id: 3,
  label_set: 5,
  kind: 'suggest',
  run: { id: 'r3', name: 'Training 3' },
  status: 'queued',
  message: '',
  items: 2000,
  result: null,
  cpu_seconds: 0,
  created_at: '2026-12-13T10:00:00Z',
  started_at: null,
  finished_at: null,
};

beforeEach(() => {
  vi.mocked(api.labeling.sets.suggestOptions).mockResolvedValue({
    runs: [
      { id: 'r3', name: 'Training 3', finished_at: '2026-12-12T10:00:00Z', dataset: 'Parts' },
      { id: 'r2', name: 'Training 2', finished_at: null, dataset: 'Parts' },
    ],
    estimate: { items: 4800, waiting: 4800, plan_limit: 2000, cpu_minutes: 0.8 },
    jobs: [],
  });
  vi.mocked(api.labeling.sets.suggest).mockResolvedValue(JOB);
});

it('suggests with the newest training, at most what the plan allows', async () => {
  const onStarted = vi.fn();
  const user = userEvent.setup();
  render(<SuggestDialog opened onClose={vi.fn()} labelSet={IMAGE_SET} onStarted={onStarted} />);
  expect(await screen.findByRole('radio', { name: /Training 3/ })).toBeChecked();
  expect(screen.getByText(/your plan suggests up to 2000 per run/)).toBeInTheDocument();
  expect(screen.getByLabelText('Items')).toHaveValue('2000');
  await user.click(screen.getByRole('button', { name: 'Get suggestions' }));
  await waitFor(() => expect(onStarted).toHaveBeenCalledWith(JOB));
  expect(api.labeling.sets.suggest).toHaveBeenCalledWith(5, 'r3', 2000);
});

it('says why when a limit refuses', async () => {
  vi.mocked(api.labeling.sets.suggest).mockRejectedValue(
    new ApiError(
      403,
      { detail: 'Your plan (Free) suggests at most 2,000 items per run.' },
      'Your plan (Free) suggests at most 2,000 items per run.'
    )
  );
  const user = userEvent.setup();
  render(<SuggestDialog opened onClose={vi.fn()} labelSet={IMAGE_SET} onStarted={vi.fn()} />);
  await user.click(await screen.findByRole('button', { name: 'Get suggestions' }));
  expect(await screen.findByText(/at most 2,000 items per run/)).toBeInTheDocument();
});

it('shows a finished job with a way to its suggestions', async () => {
  const onShow = vi.fn();
  const user = userEvent.setup();
  render(
    <JobNote
      job={{ ...JOB, status: 'completed', result: { suggested: 41 } }}
      onShow={onShow}
      onClose={vi.fn()}
    />
  );
  expect(screen.getByText('41 suggestions from “Training 3”.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Show suggestions' }));
  expect(onShow).toHaveBeenCalled();
});

function Target({ id }: { id: string }) {
  const action = useSuggestTarget({ id, status: 'completed', has_weights: true }, true);
  return <p>{action ? `${action.label} → ${action.to}` : 'none'}</p>;
}

it('offers the data a training learned from on its results page', async () => {
  vi.mocked(api.labeling.sets.list).mockResolvedValue([IMAGE_SET]);
  render(
    <MemoryRouter>
      <Target id="r3" />
    </MemoryRouter>
  );
  expect(
    await screen.findByText('Suggest open data → /data/labels/5?suggest=1&run=r3')
  ).toBeInTheDocument();
  expect(api.labeling.sets.list).toHaveBeenCalledWith({ run: 'r3' }, expect.anything());
});
