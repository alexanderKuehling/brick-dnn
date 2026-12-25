/** Labeling on phones: the dock, swiping, the sheets; images, masks and rows of a table. */
import { fireEvent, render, screen, userEvent, waitFor, within } from '@test-utils';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, vi } from 'vitest';
import { ModalsProvider } from '@mantine/modals';
import { api, type DataPrep, type LabelItem, type LabelSet } from '@/api';
import { PHONE_QUERY } from '@/components/layout/usePhone';
import { dockColumns } from './ClassChips';
import { COUNTS, IMAGE_SET } from './fixtures';
import { ImageLabelingPage } from './ImageLabelingPage';
import { TableLabeling } from './TableLabeling';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      labeling: {
        sets: {
          list: vi.fn(),
          get: vi.fn(),
          items: vi.fn(),
          labels: vi.fn(),
          mask: vi.fn(() => Promise.resolve({ width: 4, height: 4, data: null })),
          saveMask: vi.fn(),
          insights: vi.fn(() => Promise.resolve({ groups: null })),
          acceptSuggestions: vi.fn(() => Promise.resolve({ confirmed: 0, counts: {} })),
        },
      },
    },
  };
});

const SUGGESTION = {
  value: 'scratch',
  state: 'suggested' as const,
  source: 'model' as const,
  confidence: 0.62,
  margin: 0.3,
  run: { id: 'r3', name: 'Training 3', with_suggestions: false },
  origin: '',
  note: '',
  suggested_value: null,
  has_mask: false,
  updated_at: null,
};

function picture(name: string, extra: Partial<LabelItem> = {}): LabelItem {
  return {
    item: name,
    position: 0,
    state: 'open',
    label: null,
    thumb: `/thumb/${name}`,
    image: `/image/${name}`,
    mask: null,
    ...extra,
  };
}

const PICTURES = [
  picture('a.jpg'),
  picture('b.jpg', { state: 'suggested', label: SUGGESTION }),
  picture('c.jpg'),
];

function screenIs(phone: boolean) {
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: phone && query === PHONE_QUERY,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

beforeEach(() => {
  screenIs(true);
  vi.mocked(api.labeling.sets.get).mockResolvedValue(IMAGE_SET);
  vi.mocked(api.labeling.sets.items).mockResolvedValue({
    items: PICTURES,
    total: 3,
    next_cursor: null,
    counts: COUNTS,
    version: 1,
  });
  vi.mocked(api.labeling.sets.labels).mockResolvedValue({ counts: COUNTS, version: 2 });
});

afterEach(() => screenIs(false));

function showImages() {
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

function swipe(element: HTMLElement, dx: number, dy = 0) {
  const from = { clientX: 400, clientY: 300 };
  const to = { clientX: 400 + dx, clientY: 300 + dy };
  fireEvent.touchStart(element, { touches: [from], changedTouches: [from] });
  fireEvent.touchMove(element, { touches: [to], changedTouches: [to] });
  fireEvent.touchEnd(element, { touches: [], changedTouches: [to] });
}

it('arranges the classes so that they keep their places', () => {
  expect(dockColumns(['yes', 'no'])).toBe(2);
  expect(dockColumns(['good', 'scratch', 'dent'])).toBe(3);
  expect(dockColumns(['good', 'scratch', 'dent', 'blurred'])).toBe(2);
  expect(dockColumns('0123456789'.split(''))).toBe(5);
  expect(dockColumns(['good', 'a very long name'])).toBe(2);
  // More than three rows: two that scroll sideways.
  expect(dockColumns(Array.from({ length: 12 }, (_, i) => `species ${i}`))).toBeNull();
});

describe('images', () => {
  it('labels, undoes, skips and goes back with the buttons of the dock', async () => {
    const user = userEvent.setup();
    showImages();
    expect(await screen.findByRole('img', { name: 'a.jpg' })).toBeInTheDocument();
    expect(screen.getByText(/^1 of 3 · a\.jpg/)).toBeInTheDocument();
    expect(document.title).toBe('Parts · Brick DNN');
    await user.click(screen.getByRole('radio', { name: 'dent' }));
    expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(5, [
      { item: 'a.jpg', action: 'set', value: 'dent' },
    ]);
    expect(await screen.findByRole('img', { name: 'b.jpg' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('img', { name: 'a.jpg' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Skip' }));
    expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(5, [
      { item: 'a.jpg', action: 'skip' },
    ]);
    // The suggestion of the second image is accepted in the dock.
    expect(await screen.findByText('scratch · 62%')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Accept' }));
    expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(5, [
      { item: 'b.jpg', action: 'confirm' },
    ]);
    expect(await screen.findByRole('img', { name: 'c.jpg' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(await screen.findByRole('img', { name: 'b.jpg' })).toBeInTheDocument();
  });

  it('goes on by swiping, but not for scrolling or a short move', async () => {
    showImages();
    const stage = (await screen.findByRole('img', { name: 'a.jpg' })).closest('figure')!;
    swipe(stage, -30);
    swipe(stage, -100, 90);
    expect(screen.getByRole('img', { name: 'a.jpg' })).toBeInTheDocument();
    swipe(stage, -100);
    expect(await screen.findByRole('img', { name: 'b.jpg' })).toBeInTheDocument();
    swipe(stage, 100);
    expect(await screen.findByRole('img', { name: 'a.jpg' })).toBeInTheDocument();
    expect(api.labeling.sets.labels).not.toHaveBeenCalled();
  });

  it('says what is missing for a training, and has the button once nothing is', async () => {
    const { unmount } = showImages();
    expect(await screen.findByText(/Label 5 more per class/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Train/ })).not.toBeInTheDocument();
    unmount();
    vi.mocked(api.labeling.sets.get).mockResolvedValue({
      ...IMAGE_SET,
      class_counts: { good: 5, dent: 6 },
    });
    showImages();
    expect(await screen.findByRole('button', { name: 'Train' })).toBeEnabled();
  });

  it('has the filter, the order and the view in a sheet', async () => {
    const user = userEvent.setup();
    showImages();
    await user.click(await screen.findByRole('button', { name: 'Open: change filter and view' }));
    const sheet = await screen.findByRole('dialog', { name: 'View' });
    expect(within(sheet).getByRole('radio', { name: 'Uncertain first' })).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: /^Suggestion/ }));
    await waitFor(() =>
      expect(api.labeling.sets.items).toHaveBeenLastCalledWith(
        5,
        expect.objectContaining({ state: 'suggested' }),
        expect.anything()
      )
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('labels a selection in the grid', async () => {
    const user = userEvent.setup();
    showImages();
    await user.click(await screen.findByRole('button', { name: 'Show the grid' }));
    expect(await screen.findByText('Tap images, then a class.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
    const tiles = screen.getAllByRole('option');
    await user.click(tiles[0]);
    await user.click(tiles[2]);
    expect(screen.getByText('2 images selected')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'good' }));
    expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(5, [
      { item: 'a.jpg', action: 'set', value: 'good' },
      { item: 'c.jpg', action: 'set', value: 'good' },
    ]);
  });

  it('finds one of many classes in a sheet', async () => {
    const names = Array.from({ length: 14 }, (_, i) => `species ${i + 1}`);
    vi.mocked(api.labeling.sets.get).mockResolvedValue({
      ...IMAGE_SET,
      classes: names.map((name, id) => ({ id, name, color: '#2f9e44', key: null })),
    });
    const user = userEvent.setup();
    showImages();
    await user.click(await screen.findByRole('button', { name: 'Find a class' }));
    const sheet = await screen.findByRole('dialog', { name: 'Classes' });
    await user.type(within(sheet).getByRole('textbox', { name: 'Find a class' }), '13');
    await user.click(within(sheet).getByRole('radio', { name: 'species 13' }));
    expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(5, [
      { item: 'a.jpg', action: 'set', value: 'species 13' },
    ]);
  });
});

describe('masks', () => {
  const masks: LabelSet = { ...IMAGE_SET, kind: 'segmentation' };
  const suggested = { ...SUGGESTION, value: null, has_mask: true };

  beforeEach(() => {
    vi.mocked(api.labeling.sets.get).mockResolvedValue(masks);
  });

  it('go from image to image with buttons, name the colours and accept suggestions', async () => {
    vi.mocked(api.labeling.sets.items).mockResolvedValue({
      items: [picture('a.png'), picture('b.png', { state: 'suggested', label: suggested })],
      total: 2,
      next_cursor: null,
      counts: COUNTS,
      version: 1,
    });
    const user = userEvent.setup();
    showImages();
    expect(await screen.findByRole('img', { name: 'a.png' })).toBeInTheDocument();
    const legend = screen.getByRole('list', { name: 'Classes' });
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((entry) => entry.textContent)
    ).toEqual(['good', 'scratch', 'dent']);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('img', { name: 'b.png' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Accept the suggested mask' }));
    expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(5, [
      { item: 'b.png', action: 'confirm' },
    ]);
    expect(await screen.findByText('b.png: mask confirmed.')).toBeInTheDocument();
  });

  it('ask before unsaved strokes are lost (wider screens)', async () => {
    screenIs(false);
    const user = userEvent.setup();
    showImages();
    const canvas = await screen.findByRole('img', { name: /Mask of a\.jpg/ });
    fireEvent.pointerDown(canvas, { clientX: 1, clientY: 1, pointerId: 1 });
    fireEvent.pointerUp(canvas, { pointerId: 1 });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save mask' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Mask not saved')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'a.jpg', hidden: true })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Discard and go on' }));
    expect(await screen.findByRole('img', { name: 'b.jpg' })).toBeInTheDocument();
  });

  it('leave K and Enter to the tools while something is painted (wider screens)', async () => {
    screenIs(false);
    vi.mocked(api.labeling.sets.items).mockResolvedValue({
      items: [picture('a.png'), picture('b.png', { state: 'suggested', label: suggested })],
      total: 2,
      next_cursor: null,
      counts: COUNTS,
      version: 1,
    });
    const user = userEvent.setup();
    showImages();
    await screen.findByRole('img', { name: /Mask of a\.png/ });
    await user.click(screen.getByRole('button', { name: 'Next' }));
    const canvas = await screen.findByRole('img', { name: /Mask of b\.png/ });
    const editor = screen.getByRole('group', { name: 'Mask editor' });
    editor.focus();
    // K is the click tool, not the previous image.
    await user.keyboard('k');
    expect(screen.getByRole('radio', { name: /^Click/ })).toBeChecked();
    expect(screen.getByRole('img', { name: /Mask of b\.png/ })).toBeInTheDocument();
    // Enter with an open polygon closes it; it does not accept the suggestion over it.
    await user.keyboard('p');
    fireEvent.pointerDown(canvas, { clientX: 1, clientY: 1, pointerId: 1 });
    await user.keyboard('{Enter}');
    expect(api.labeling.sets.labels).not.toHaveBeenCalled();
    // Without open work Enter accepts it.
    await user.keyboard('{Enter}');
    expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(5, [
      { item: 'b.png', action: 'confirm' },
    ]);
  });
});

describe('rows of a table', () => {
  const TABLE: LabelSet = {
    ...IMAGE_SET,
    id: 11,
    kind: 'table',
    key_column: 'customer',
    target: 'churn',
    classes: IMAGE_SET.classes.slice(0, 2),
  };
  const ROWS: LabelItem[] = ['c1', 'c2'].map((item, position) => ({
    item,
    position,
    state: 'open',
    label: null,
    values: { customer: item, note: `A long note of ${item}`, churn: null },
  }));

  const showRows = (labelSet: LabelSet, onClose = vi.fn()) => {
    vi.mocked(api.labeling.sets.list).mockResolvedValue([labelSet]);
    vi.mocked(api.labeling.sets.get).mockResolvedValue(labelSet);
    vi.mocked(api.labeling.sets.items).mockResolvedValue({
      items: ROWS,
      total: 2,
      next_cursor: null,
      counts: COUNTS,
      version: 1,
    });
    render(
      <TableLabeling
        prep={{ id: 7, name: 'Churn', source: 3 } as DataPrep}
        settings={{
          target: 'churn',
          task: 'auto',
          split: { val: 0.15, test: 0.15, seed: 42, stratify: true },
        }}
        columns={[{ name: 'customer', kind: 'categorical' }]}
        onStarted={vi.fn()}
        onClose={onClose}
      />
    );
    return onClose;
  };

  it('show one row at a time, with the list in a sheet', async () => {
    const user = userEvent.setup();
    const onClose = showRows(TABLE);
    expect(await screen.findByText('A long note of c1')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'scratch' }));
    expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(11, [
      { item: 'c1', action: 'set', value: 'scratch' },
    ]);
    expect(await screen.findByText('A long note of c2')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /change filter and view/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Rows and filter' });
    await user.click(within(sheet).getByText('c1'));
    expect(await screen.findByRole('region', { name: 'Row c1' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Stop labeling' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('take a new value without a class before', async () => {
    const user = userEvent.setup();
    showRows({ ...TABLE, classes: [] });
    await user.type(await screen.findByRole('textbox', { name: 'New value' }), 'leaves');
    await user.click(screen.getByRole('button', { name: 'Set' }));
    expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(11, [
      { item: 'c1', action: 'set', value: 'leaves' },
    ]);
    // It is a class now: the next row has it as a button, and + for another one.
    expect(await screen.findByRole('radio', { name: 'leaves' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'New value' }));
    expect(screen.getByRole('textbox', { name: 'New value' })).toHaveFocus();
  });

  it('take numbers with a button: number keyboards have no Enter', async () => {
    const user = userEvent.setup();
    showRows({ ...TABLE, task: 'regression', classes: [] });
    await user.type(await screen.findByRole('textbox', { name: 'Value of churn' }), '3.5');
    await user.click(screen.getByRole('button', { name: 'Set' }));
    expect(api.labeling.sets.labels).toHaveBeenLastCalledWith(11, [
      { item: 'c1', action: 'set', value: '3.5' },
    ]);
  });
});
