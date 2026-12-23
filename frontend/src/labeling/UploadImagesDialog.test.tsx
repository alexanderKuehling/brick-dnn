/** Uploading images to label: large uploads are added in parts. */
import { render, screen, userEvent } from '@test-utils';
import { vi } from 'vitest';
import { notifications } from '@mantine/notifications';
import { api } from '@/api';
import { IMAGE_SET } from './fixtures';
import { AddImagesDialog } from './UploadImagesDialog';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return { ...actual, api: { labeling: { sets: { upload: vi.fn(), addFiles: vi.fn() } } } };
});
vi.mock('@mantine/notifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mantine/notifications')>();
  return { ...actual, notifications: { ...actual.notifications, show: vi.fn() } };
});

it('says how many images are not added yet and how to add them', async () => {
  vi.mocked(api.labeling.sets.addFiles).mockResolvedValue({
    ...IMAGE_SET,
    added: { added: 400, skipped: 0, labeled: 0, bytes: 1000, remaining: 1600 },
  });
  const onAdded = vi.fn();
  render(<AddImagesDialog opened onClose={vi.fn()} labelSet={IMAGE_SET} onAdded={onAdded} />);
  const file = new File(['zip'], 'more.zip', { type: 'application/zip' });
  await userEvent.upload(document.querySelector('input[type=file]') as HTMLInputElement, file);
  await userEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(onAdded).toHaveBeenCalled();
  expect(notifications.show).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Part of the images added',
      message: expect.stringContaining('1600 images are not added yet'),
    })
  );
});
