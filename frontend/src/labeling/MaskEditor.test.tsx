/** The mask editor (L12): its painting tools and keys. */
import { render, screen, userEvent, waitFor } from '@test-utils';
import { vi } from 'vitest';
import { api, type LabelItem } from '@/api';
import { IMAGE_SET } from './fixtures';
import {
  fillPolygon,
  floodFill,
  MaskEditor,
  OPEN,
  paintDisc,
  paintRegion,
  type MaskPixels,
} from './MaskEditor';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: { labeling: { sets: { mask: vi.fn(), saveMask: vi.fn(), clickMask: vi.fn() } } },
  };
});

function blank(width = 8, height = 6): MaskPixels {
  return { width, height, data: new Uint8Array(width * height).fill(OPEN) };
}

it('paints a region found at a smaller size onto the whole mask', () => {
  const mask = blank(8, 6);
  // The server worked at half the size: 4 × 3, the region is its right half.
  const region = {
    width: 4,
    height: 3,
    data: new Uint8Array([0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1, 1]),
  };
  const next = paintRegion(mask, mask.data, region, 3);
  expect(Array.from(next.slice(0, 8))).toEqual([OPEN, OPEN, OPEN, OPEN, 3, 3, 3, 3]);
  expect(next[5 * 8 + 7]).toBe(3);
  expect(next[5 * 8 + 3]).toBe(OPEN);
  // The same size: pixel for pixel.
  const same = paintRegion(
    blank(2, 1),
    new Uint8Array([7, 7]),
    { width: 2, height: 1, data: new Uint8Array([1, 0]) },
    1
  );
  expect(Array.from(same)).toEqual([1, 7]);
});

it('paints discs, fills areas and polygons, and leaves the rest open', () => {
  const mask = blank();
  paintDisc(mask, 1, 1, 1, 2);
  expect(mask.data[1 * 8 + 1]).toBe(2);
  expect(mask.data[5 * 8 + 7]).toBe(OPEN);
  floodFill(mask, 7, 5, 0);
  expect(mask.data[5 * 8 + 7]).toBe(0);
  expect(mask.data[1 * 8 + 1]).toBe(2);
  const other = blank();
  fillPolygon(
    other,
    [
      [0, 0],
      [4, 0],
      [4, 4],
      [0, 4],
    ],
    1
  );
  expect(other.data[2 * 8 + 2]).toBe(1);
  expect(other.data[5 * 8 + 6]).toBe(OPEN);
});

const SEGMENTS = {
  ...IMAGE_SET,
  kind: 'segmentation' as const,
  classes: [
    { id: 0, name: 'background', color: '#222222', key: '1' },
    { id: 1, name: 'cell', color: '#e8590c', key: '2' },
  ],
};

const ITEM: LabelItem = {
  item: 'cell_1.png',
  position: 0,
  state: 'suggested',
  image: '/image/cell_1.png',
  label: {
    value: null,
    state: 'suggested',
    source: 'model',
    confidence: null,
    margin: null,
    run: { id: 'r', name: 'U-Net', with_suggestions: false },
    origin: 'U-Net',
    note: '',
    suggested_value: null,
    has_mask: true,
    updated_at: null,
  },
};

it('chooses tools and classes by key and accepts a suggested mask', async () => {
  vi.mocked(api.labeling.sets.mask).mockResolvedValue({ width: 8, height: 6, data: null });
  const onAccept = vi.fn();
  const user = userEvent.setup();
  render(<MaskEditor labelSet={SEGMENTS} item={ITEM} onSaved={vi.fn()} onAccept={onAccept} />);
  await screen.findByRole('img', { name: /Mask of cell_1.png: Brush, class background/ });
  expect(screen.getByRole('button', { name: 'Save mask' })).toBeDisabled();
  screen.getByRole('group', { name: 'Mask editor' }).focus();
  await user.keyboard('e2');
  await waitFor(() =>
    expect(screen.getByRole('img', { name: /Eraser, class cell/ })).toBeInTheDocument()
  );
  await user.click(screen.getByRole('button', { name: 'Accept the suggested mask' }));
  expect(onAccept).toHaveBeenCalled();
});

it('only shows the mask on phones', async () => {
  vi.mocked(api.labeling.sets.mask).mockResolvedValue({ width: 8, height: 6, data: null });
  render(
    <MaskEditor labelSet={SEGMENTS} item={ITEM} readOnly onSaved={vi.fn()} onAccept={vi.fn()} />
  );
  await screen.findByRole('img', { name: /Mask of cell_1.png/ });
  expect(screen.queryByRole('button', { name: 'Save mask' })).toBeNull();
  // Suggested masks are accepted in the dock of the page (Phone.test.tsx).
  expect(screen.queryByRole('button', { name: 'Accept the suggested mask' })).toBeNull();
  expect(screen.getByText(/^Masks are painted on a larger screen/)).toBeVisible();
});

it('has the click tool for whole objects', async () => {
  vi.mocked(api.labeling.sets.mask).mockResolvedValue({ width: 8, height: 6, data: null });
  const user = userEvent.setup();
  render(<MaskEditor labelSet={SEGMENTS} item={ITEM} onSaved={vi.fn()} onAccept={vi.fn()} />);
  await screen.findByRole('img', { name: /Brush/ });
  screen.getByRole('group', { name: 'Mask editor' }).focus();
  await user.keyboard('k');
  expect(await screen.findByRole('img', { name: /Click, class background/ })).toBeInTheDocument();
  expect(screen.getByText(/Click inside the object/)).toBeVisible();
});
