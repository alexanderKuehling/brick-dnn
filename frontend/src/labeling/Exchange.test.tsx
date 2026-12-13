/** Labels in and out (L4, L7): the export menu and the import dialog. */
import { render, screen, userEvent, waitFor } from '@test-utils';
import { vi } from 'vitest';
import { api } from '@/api';
import { downloadBlob } from '@/builder/download';
import { ExportMenu, ImportLabelsDialog } from './Exchange';
import { IMAGE_SET } from './fixtures';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: { labeling: { sets: { download: vi.fn(), importLabels: vi.fn() } } },
  };
});
vi.mock('@/builder/download', () => ({ downloadBlob: vi.fn() }));

it('downloads the labels as CSV or the class folders', async () => {
  const blob = new Blob(['item,value\n']);
  vi.mocked(api.labeling.sets.download).mockResolvedValue({ blob, filename: 'parts-labels.csv' });
  const user = userEvent.setup();
  render(<ExportMenu labelSet={IMAGE_SET} />);
  await user.click(screen.getByRole('button', { name: 'Export' }));
  expect(screen.getByRole('menuitem', { name: 'Images in class folders (ZIP)' })).toBeVisible();
  await user.click(screen.getByRole('menuitem', { name: 'Labels as CSV' }));
  await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith('parts-labels.csv', blob));
  expect(api.labeling.sets.download).toHaveBeenCalledWith(5, 'csv');
});

it('downloads the labels for Label Studio', async () => {
  const blob = new Blob(['[]']);
  vi.mocked(api.labeling.sets.download).mockResolvedValue({ blob, filename: null });
  const user = userEvent.setup();
  render(<ExportMenu labelSet={IMAGE_SET} />);
  await user.click(screen.getByRole('button', { name: 'Export' }));
  await user.click(screen.getByRole('menuitem', { name: 'Label Studio (JSON)' }));
  await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith('label-studio.json', blob));
  expect(api.labeling.sets.download).toHaveBeenCalledWith(5, 'label-studio');
});

it('downloads images and masks of a segmentation set', async () => {
  const blob = new Blob(['zip']);
  vi.mocked(api.labeling.sets.download).mockResolvedValue({ blob, filename: null });
  const user = userEvent.setup();
  render(<ExportMenu labelSet={{ ...IMAGE_SET, kind: 'segmentation' }} />);
  await user.click(screen.getByRole('button', { name: 'Export' }));
  expect(screen.queryByRole('menuitem', { name: 'Images in class folders (ZIP)' })).toBeNull();
  await user.click(screen.getByRole('menuitem', { name: 'Images and masks (ZIP)' }));
  await waitFor(() => expect(downloadBlob).toHaveBeenCalledWith('masks.zip', blob));
  expect(api.labeling.sets.download).toHaveBeenCalledWith(5, 'masks');
});

it('imports a CSV file as suggestions unless chosen otherwise', async () => {
  vi.mocked(api.labeling.sets.importLabels).mockResolvedValue({
    imported: 2,
    unknown_items: 0,
    without_value: 0,
    kept_confirmed: 1,
    new_classes: [],
    counts: IMAGE_SET.counts,
  });
  const onImported = vi.fn();
  const user = userEvent.setup();
  render(
    <ImportLabelsDialog opened onClose={vi.fn()} labelSet={IMAGE_SET} onImported={onImported} />
  );
  const file = new File(['item,value\nIMG_0412.jpg,good\n'], 'labels.csv', { type: 'text/csv' });
  await user.upload(document.querySelector('input[type=file]') as HTMLInputElement, file);
  await user.click(screen.getByRole('button', { name: 'Import' }));
  await waitFor(() => expect(onImported).toHaveBeenCalled());
  expect(api.labeling.sets.importLabels).toHaveBeenCalledWith(5, file, 'suggested');
});
