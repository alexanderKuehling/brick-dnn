import { useState } from 'react';
import { IconFileZip } from '@tabler/icons-react';
import {
  Alert,
  Button,
  FileInput,
  Group,
  Modal,
  Progress,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { api, type LabelSet, type UploadedLabelSet } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';

/** Large uploads are added in parts: say how many images the server had no time for. */
function reportRemaining(answer: UploadedLabelSet) {
  const remaining = answer.added?.remaining ?? 0;
  if (remaining > 0) {
    notifications.show({
      color: 'yellow',
      autoClose: false,
      title: i18n.t('labeling.upload.partTitle'),
      message: i18n.t('labeling.upload.remaining', { count: remaining }),
    });
  }
}

export interface UploadImagesDialogProps {
  opened: boolean;
  onClose: () => void;
  onCreated: (labelSet: LabelSet) => void;
}

/**
 * Images to label (concept 5.1, 7.3): a ZIP file of images, sorted into class folders or not,
 * as a new label set. Says that only images one may use belong here.
 */
export function UploadImagesDialog({ opened, onClose, onCreated }: UploadImagesDialogProps) {
  useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'images' | 'segmentation'>('images');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = progress !== null;

  const upload = () => {
    if (!file) {
      return;
    }
    setError(null);
    setProgress(0);
    api.labeling.sets
      .upload(
        file,
        { name: name.trim() || undefined, kind },
        { onUploadProgress: (sent, total) => setProgress(total ? sent / total : 0) }
      )
      .then((created) => {
        setFile(null);
        setName('');
        reportRemaining(created);
        onCreated(created);
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setProgress(null));
  };

  return (
    <Modal
      opened={opened}
      onClose={busy ? () => undefined : onClose}
      title={i18n.t('labeling.upload.title')}
    >
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          {i18n.t('labeling.upload.text')}
        </Text>
        <FileInput
          label={i18n.t('labeling.upload.file')}
          description={i18n.t('labeling.upload.fileHelp')}
          accept=".zip,image/png,image/jpeg,image/webp,image/gif,image/bmp"
          leftSection={<IconFileZip size={16} />}
          value={file}
          onChange={setFile}
          clearable
        />
        <TextInput
          label={i18n.t('labeling.upload.name')}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
          placeholder={file ? file.name.replace(/\.[^.]+$/, '') : undefined}
        />
        <div>
          <Text size="sm" fw={500} mb={4} id="upload-kind">
            {i18n.t('labeling.upload.kind')}
          </Text>
          <SegmentedControl
            aria-labelledby="upload-kind"
            value={kind}
            onChange={(value) => setKind(value as typeof kind)}
            data={[
              { value: 'images', label: i18n.t('labeling.upload.classes') },
              { value: 'segmentation', label: i18n.t('labeling.upload.masks') },
            ]}
          />
        </div>
        <Alert
          color="gray"
          icon={<StatusGlyph kind="info" />}
          title={i18n.t('labeling.upload.rightsTitle')}
        >
          <Text size="sm">{i18n.t('labeling.upload.rights')}</Text>
        </Alert>
        {busy && (
          <Progress value={(progress ?? 0) * 100} aria-label={i18n.t('labeling.upload.progress')} />
        )}
        {error && (
          <Alert
            color="red"
            icon={<StatusGlyph kind="failed" />}
            title={i18n.t('labeling.upload.failed')}
          >
            <Text size="sm">{error}</Text>
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>
            {i18n.t('labeling.images.cancel')}
          </Button>
          <Button onClick={upload} disabled={!file} loading={busy}>
            {i18n.t('labeling.upload.submit')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export interface AddImagesDialogProps {
  opened: boolean;
  onClose: () => void;
  labelSet: LabelSet;
  onAdded: (labelSet: LabelSet) => void;
}

/** More images for a label set: ZIP files or image files. */
export function AddImagesDialog({ opened, onClose, labelSet, onAdded }: AddImagesDialogProps) {
  useTranslation();
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = progress !== null;
  const add = () => {
    setError(null);
    setProgress(0);
    api.labeling.sets
      .addFiles(labelSet.id, files, {
        onUploadProgress: (sent, total) => setProgress(total ? sent / total : 0),
      })
      .then((updated) => {
        setFiles([]);
        reportRemaining(updated);
        onAdded(updated);
        onClose();
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setProgress(null));
  };
  return (
    <Modal
      opened={opened}
      onClose={busy ? () => undefined : onClose}
      title={i18n.t('labeling.images.addImages')}
    >
      <Stack gap="sm">
        <FileInput
          multiple
          label={i18n.t('labeling.upload.file')}
          description={i18n.t('labeling.upload.fileHelp')}
          accept=".zip,image/png,image/jpeg,image/webp,image/gif,image/bmp"
          value={files}
          onChange={setFiles}
          clearable
        />
        <Text size="xs" c="dimmed">
          {i18n.t('labeling.upload.rights')}
        </Text>
        {busy && (
          <Progress value={(progress ?? 0) * 100} aria-label={i18n.t('labeling.upload.progress')} />
        )}
        {error && (
          <Alert color="red" icon={<StatusGlyph kind="failed" />}>
            <Text size="sm">{error}</Text>
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>
            {i18n.t('labeling.images.cancel')}
          </Button>
          <Button onClick={add} disabled={files.length === 0} loading={busy}>
            {i18n.t('labeling.upload.add')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
