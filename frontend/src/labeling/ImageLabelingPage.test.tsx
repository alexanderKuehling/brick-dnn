/** Labeling images (concept 5.3): the single view, the grid, classes and the keyboard. */
import { render, screen, userEvent, waitFor, within } from '@test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import { ModalsProvider } from '@mantine/modals';
import { api, type LabelItem, type LabelSet } from '@/api';
import { blockedReason, ImageLabelingPage } from './ImageLabelingPage';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      labeling: {
        sets: {
          get: vi.fn(),
          items: vi.fn(),
          labels: vi.fn(),
          update: vi.fn(),
          export: vi.fn(),
          remove: vi.fn(),
          addFiles: vi.fn(),
        },
      },
    },
  };
});

const COUNTS = { total: 3, open: 2, suggested: 1, confirmed: 0, skipped: 0, given: 0 };

export const IMAGE_SET: LabelSet = {
  id: 5,
  name: 'Parts',
  kind: 'images',
  prep: null,
  prep_name: null,
  key_column: '',
  target: '',
  task: 'classification',
  classes: [
    { id: 0, name: 'good', color: '#2f9e44', key: '1' },
    { id: 1, name: 'scratch', color: '#e8590c', key: '2' },
    { id: 2, name: 'dent', color: '#1c7ed6', key: '3' },
  ],
  guidelines: '',
  n_items: 3,
  size_bytes: 3000,
  version: 1,
  datasets: [],
  created_at: null,
  updated_at: null,
  last_used_at: null,
  counts: COUNTS,
  class_counts: {},
  suggested_class_counts: { scratch: 1 },
};

function item(name: string, extra: Partial<LabelItem> = {}): LabelItem {
  return {
    item: name,
    position: 0,
    state: 'open',
    label: null,
    width: 12,
    height: 10,
    thumb: `/thumb/${name}`,
    image: `/image/${name}`,
    mask: null,
    ...extra,
  };
}

const ITEMS = [
  item('IMG_0412.jpg'),
  item('IMG_0413.jpg', {
    state: 'suggested',
    label: {
      value: 'scratch',
      state: 'suggested',
      source: 'model',
      confidence: 0.62,
      margin: 0.3,
      run: { id: 'r3', name: 'Training 3', with_suggestions: false },
      origin: '',
      note: '',
      suggested_value: null,
      has_mask: false,
      updated_at: null,
    },
  }),
  item('IMG_0414.jpg'),
];

beforeEach(() => {
  vi.mocked(api.labeling.sets.get).mockResolvedValue(IMAGE_SET);
  vi.mocked(api.labeling.sets.items).mockResolvedValue({
    items: ITEMS,
    total: 3,
    next_cursor: null,
    counts: COUNTS,
    version: 1,
  });
  vi.mocked(api.labeling.sets.labels).mockResolvedValue({
    counts: { ...COUNTS, open: 1, confirmed: 1 },
    version: 2,
  });
});

function show() {
  return render(
    <ModalsProvider>
      <MemoryRouter initialEntries={['/data/labels/5']}>
        <Routes>
          <Route path="/data/labels/:id" element={<ImageLabelingPage />} />
        </Routes>
      </MemoryRouter>
    </ModalsProvider>
  );
}

it('shows one image with its name as text alternative, the classes and the training blocked', async () => {
  show();
  const image = await screen.findByRole('img', { name: 'IMG_0412.jpg' }, { timeout: 5000 });
  expect(image).toHaveAttribute('src', '/image/IMG_0412.jpg');
  expect(screen.getByRole('radiogroup', { name: 'Class of IMG_0412.jpg' })).toBeInTheDocument();
  const train = screen.getByRole('button', { name: 'Train with this data' });
  expect(train).toBeDisabled();
  expect(screen.getByText('Label 5 more per class')).toBeInTheDocument();
});

it('labels with number keys, accepts a suggestion with Enter and says so', async () => {
  const user = userEvent.setup();
  show();
  await screen.findByRole('img', { name: 'IMG_0412.jpg' }, { timeout: 5000 });
  const work = screen.getByLabelText('Labeling');
  work.focus();
  await user.keyboard('3');
  expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(5, [
    { item: 'IMG_0412.jpg', action: 'set', value: 'dent' },
  ]);
  expect(await screen.findByRole('img', { name: 'IMG_0413.jpg' })).toBeInTheDocument();
  expect(screen.getByText('IMG_0412.jpg: dent set.')).toBeInTheDocument();
  expect(screen.getAllByText(/scratch · 62/)[0]).toBeInTheDocument();
  work.focus();
  await user.keyboard('{Enter}');
  expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(5, [
    { item: 'IMG_0413.jpg', action: 'confirm' },
  ]);
});

it('labels a selection in the grid without dragging', async () => {
  const user = userEvent.setup();
  show();
  await screen.findByRole('img', { name: 'IMG_0412.jpg' }, { timeout: 5000 });
  await user.click(screen.getByRole('radio', { name: 'Grid' }));
  const grid = await screen.findByRole('listbox', { name: 'Images' });
  const options = within(grid).getAllByRole('option');
  options[0].focus();
  await user.keyboard(' ');
  await user.keyboard('{ArrowRight}{ArrowRight} ');
  expect(options[0]).toHaveAttribute('aria-selected', 'true');
  expect(options[2]).toHaveAttribute('aria-selected', 'true');
  await user.keyboard('1');
  expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(5, [
    { item: 'IMG_0412.jpg', action: 'set', value: 'good' },
    { item: 'IMG_0414.jpg', action: 'set', value: 'good' },
  ]);
});

it('says what a dataset still needs', () => {
  expect(blockedReason({ ...IMAGE_SET, classes: IMAGE_SET.classes.slice(0, 1) })).toBe(
    'Add at least two classes first.'
  );
  expect(blockedReason({ ...IMAGE_SET, class_counts: { good: 7, scratch: 3 } })).toBe(
    'Label 2 more per class'
  );
  expect(blockedReason({ ...IMAGE_SET, class_counts: { good: 7, scratch: 5 } })).toBeNull();
});

it('trains with the labeled images', async () => {
  vi.mocked(api.labeling.sets.get).mockResolvedValue({
    ...IMAGE_SET,
    class_counts: { good: 6, scratch: 5 },
  });
  vi.mocked(api.labeling.sets.export).mockResolvedValue({
    id: 99,
    name: 'Parts',
    reused: false,
  } as never);
  const user = userEvent.setup();
  show();
  const train = await screen.findByRole('button', { name: 'Train with this data' });
  await waitFor(() => expect(train).toBeEnabled());
  await user.click(train);
  expect(api.labeling.sets.export).toHaveBeenCalledWith(5);
});
